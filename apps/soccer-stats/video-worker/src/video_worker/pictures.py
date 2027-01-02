"""Pictures of what each step made, for the film page.

They are made from a finished result and kept beside it, in `<step>/pictures`, never among its
outputs. So no result has to be made again for them, and one that cannot be drawn is as good as
before. They show children: they stay in the game's folder.
"""

import json
import logging
import shutil
import threading
import uuid
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from film_core.camera import Camera
from film_core.field import Field
from film_core.numbers import clear_numbers
from film_core.schema import DET, FPS
from film_core.settings import GameSettings
from film_vision.colours import cut_out
from film_vision.decode import frame_count
from film_vision.pictures import write_picture
from film_vision.result_pictures import (
    FOUND,
    OTHER,
    SIDE_COLOURS,
    draw_boxes,
    draw_lines,
    draw_map,
    draw_shirts,
    frames_at,
)
from video_worker.cache import Record
from video_worker.steps import Step
from video_worker.storage import Storage

PICTURES_VERSION = 1  # raise it when the same result would be drawn differently
DRAW_S = 30.0
NO_PICTURE = "No picture could be made of this result."

MOMENTS = 6  # of the film, evenly spread
MOST_SHIRTS = 24
APART_S = 60  # between two pictures of the ball
MINUTE = 60 * FPS  # frames
LONGEST_GAP = FPS // 2  # frames; a path is not drawn across a longer one
VIDEO = "prepare/video.mp4"
WEARER = {
    "us": "us",
    "us_gk": "us keeper",
    "them": "them",
    "them_gk": "them keeper",
    "official": "official",
}

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Source:
    """The finished results to draw from."""

    storage: Storage
    settings: GameSettings

    def table(self, key: str) -> pd.DataFrame:
        return pd.read_parquet(self.storage.path(key))

    @property
    def video(self) -> Path:
        return self.storage.path(VIDEO)

    @property
    def field(self) -> Field:
        return Field.of(self.settings.field)

    def moments(self) -> list[int]:
        frames = frame_count(self.video)
        return sorted({int((i + 0.5) / MOMENTS * frames) for i in range(MOMENTS)})


def _film(source: Source) -> Iterable[np.ndarray]:
    return frames_at(source.video, source.moments())


def _boxes(key: str, side: str | None = None) -> Callable[[Source], Iterable[np.ndarray]]:
    """Every other moment with the people in it, coloured by the side in this column."""

    def draw(source: Source) -> Iterable[np.ndarray]:
        people = source.table(key)
        return frames_at(source.video, source.moments()[1::2], _around(people, side))

    return draw


def _around(table: pd.DataFrame, side: str | None = None):
    def draw(frame: int, picture: np.ndarray, scale: float) -> np.ndarray:
        rows = table[table.frame == frame]
        return draw_boxes(picture, rows, scale, None if side is None else rows[side])

    return draw


def _ball(source: Source) -> Iterable[np.ndarray]:
    found = source.table("ball/candidates.parquet")
    frames: list[int] = []
    for frame in found.sort_values("conf", ascending=False, kind="stable").frame:
        if all(abs(frame - other) >= APART_S * FPS for other in frames):
            frames.append(int(frame))
        if len(frames) == MOMENTS // 2:
            break
    return frames_at(source.video, sorted(frames), _around(found))


def _field_lines(source: Source) -> Iterable[np.ndarray]:
    camera = Camera.load(source.storage.path("camera/camera.npz"))
    lines = source.field.lines(["touchlines", "goal_lines", "halfway"])

    def draw(frame: int, picture: np.ndarray, scale: float) -> np.ndarray:
        pixels = camera.to_image(frame / FPS, lines.points) * scale
        each = [pixels[lines.number == number] for number in np.unique(lines.number)]
        return draw_lines(picture, each, SIDE_COLOURS["official"])

    return frames_at(source.video, source.moments()[1::2], draw)


def _numbers_read(source: Source) -> Iterable[np.ndarray]:
    people = source.table("people/people.parquet")
    read = clear_numbers(source.table("read_numbers/digits.parquet")).dropna(subset="num")
    read = read.merge(people[[DET, "track_id"]], on=DET)
    surest = read.sort_values(["conf", DET], ascending=[False, True]).drop_duplicates("track_id")
    return _shirts(source, people, surest.head(MOST_SHIRTS), lambda row: f"{row.num}")


def _numbers_matched(source: Source) -> Iterable[np.ndarray]:
    people = source.table("people/people.parquet")
    reads = source.table("score_numbers/reads.parquet").dropna(subset="num")
    surest = reads.sort_values(["conf", DET], ascending=[False, True])
    surest = surest.drop_duplicates(["side", "num"]).head(MOST_SHIRTS)
    surest = surest.assign(team=surest.side.str.removesuffix("_gk")).sort_values(
        ["team", "num"], ascending=[False, True]
    )
    return _shirts(
        source, people, surest, lambda row: f"{WEARER.get(row.side, row.side)} {row.num}"
    )


def _shirts(source: Source, people: pd.DataFrame, rows: pd.DataFrame, label):
    if rows.empty:
        return []
    shirts = cut_out(source.video, people, rows[DET].tolist(), workers=2)
    shown = [(label(row), shirts[getattr(row, DET)]) for row in rows.itertuples()]
    return [draw_shirts(shown)]


def _players_map(source: Source) -> Iterable[np.ndarray]:
    tracks = source.table("tracks/tracks.parquet")
    some = _busiest_minute(tracks[~tracks.lost], source)
    paths = []
    for _, rows in some.groupby("track_id"):
        number = rows.num.dropna()
        side = rows.role.mode().iloc[0]
        label = str(number.iloc[-1]) if len(number) else ""
        paths.append((_path(rows), SIDE_COLOURS.get(side, OTHER), label))
    return [draw_map(source.field, paths)] if paths else []


def _ball_map(source: Source) -> Iterable[np.ndarray]:
    path = source.table("ball_path/ball_path.parquet")
    some = _busiest_minute(path, source, counts=path.src == "det")
    return [draw_map(source.field, [(_path(some), FOUND, "")])] if len(some) else []


def _busiest_minute(
    rows: pd.DataFrame, source: Source, counts: pd.Series | None = None
) -> pd.DataFrame:
    """The rows of the whole minute of the film with the most of them, the first if equal."""
    whole = max(1, frame_count(source.video) // MINUTE)
    minute = rows.frame // MINUTE
    counted = minute if counts is None else minute[counts]
    found = counted[counted < whole].value_counts().sort_index()
    return rows[minute == found.idxmax()] if len(found) else rows.iloc[:0]


def _path(rows: pd.DataFrame) -> np.ndarray:
    """Places in order of time, with a NaN where one was not seen for a while."""
    rows = rows.sort_values("frame")
    places = rows[["X", "Y"]].to_numpy(float)
    gaps = np.flatnonzero(np.diff(rows.frame.to_numpy()) > LONGEST_GAP) + 1
    return np.insert(places, gaps, np.nan, axis=0)


DRAWERS: dict[str, Callable[[Source], Iterable[np.ndarray]]] = {
    "prepare": _film,
    "people": _boxes("people/people.parquet"),
    "ball": _ball,
    "teams": _boxes("teams/teams.parquet", "role"),
    "halves": _boxes("halves/roles.parquet", "role"),
    "camera": _field_lines,
    "read_numbers": _numbers_read,
    "score_numbers": _numbers_matched,
    "tracks": _players_map,
    "ball_path": _ball_map,
}
# The first three have pictures among their outputs, and the groups show what the colours are
WITHOUT = {"panorama", "field", "groups", "colours", "replay"}


class Drawing:
    """The pictures of one result: `kept`, then if that returns None `work`, then `publish`.

    `work` is for a thread the caller makes, and changes nothing but its own folder. The others
    are for the thread that may change storage. None of them raises an Exception.
    """

    def __init__(
        self, step: Step, record: Record, storage: Storage, settings: GameSettings, folder: Path
    ):
        self._step_id = step.id
        self._about = {"key": record.key, "version": PICTURES_VERSION}
        self._storage = storage
        self._source = Source(storage, settings)
        # No step can have this id. And its own, for one that was given up may still be at work
        self._folder = folder / f"{step.id}-pictures-{uuid.uuid4().hex}"
        self._is_given_up = threading.Event()
        self._files: list[Path] | None = None
        self._error: BaseException | None = None

    def kept(self) -> list[str] | None:
        """The names of the pictures there are of this result, or None: make them."""
        if self._step_id not in DRAWERS:
            return []
        try:
            made = json.loads(self._storage.path(self._key("made.json")).read_text())
            names = made.pop("names")
            if made == self._about and all(
                self._storage.exists(f"{self._step_id}/{name}") for name in names
            ):
                return names
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            pass
        return None

    def work(self) -> None:
        try:
            if self._is_given_up.is_set():
                return
            self._folder.mkdir()
            files = []
            for i, picture in enumerate(DRAWERS[self._step_id](self._source), start=1):
                files.append(self._folder / f"{i}.jpg")
                if self._is_given_up.is_set():
                    return
                write_picture(files[-1], picture)
            self._files = files
        except BaseException as error:  # noqa: BLE001 - the caller has to hear of any
            self._error = error

    def publish(self) -> tuple[list[str], str | None]:
        """Keep what came of work(): the names, and a warning if there is none because of an error."""
        try:
            self._storage.delete(f"{self._step_id}/pictures")
            if self._files is None:
                return self._none(self._error)
            names = []
            for file in self._files:
                self._storage.put(self._key(file.name), file)
                names.append(f"pictures/{file.name}")
            about = self._folder / "made.json"
            about.write_text(json.dumps(self._about | {"names": names}))
            self._storage.put(self._key("made.json"), about)  # last: without it none count
        except Exception as error:  # noqa: BLE001 - the result is good without pictures
            return self._none(error)
        finally:
            self._error = None
            shutil.rmtree(self._folder, ignore_errors=True)
        return names, None

    def _none(self, error: BaseException | None) -> tuple[list[str], str]:
        # Only the type, for the text may hold a path
        log.warning("No pictures of %s (%s)", self._step_id, type(error).__name__)
        return [], NO_PICTURE

    def give_up(self) -> tuple[list[str], str]:
        """In place of publish(), while work() goes on. That ends at its next picture."""
        log.warning("No pictures of %s: it took too long, or had to stop", self._step_id)
        self._is_given_up.set()
        shutil.rmtree(self._folder, ignore_errors=True)
        return [], NO_PICTURE

    def _key(self, name: str) -> str:
        return f"{self._step_id}/pictures/{name}"
