"""What the pages that show a game need: players, ball and camera, frame by frame.

The format is the one the first version's player page reads: `t0`, `fps`, `n`, `field`, `teams`,
`colors_rgb`, `attack` and `frames`. A frame holds

- `p`: players and officials `[X, Y, code, num, track_id, vX, vY, frag_id]`, `num` 0 if not known,
- `b`: the ball `[X, Y]`, or null where it was not found; nothing is filled in here,
- `b_src`: how that position was found, one of `schema.BALL_SOURCES`, or null,
- `g`: where players off the picture were last seen, `[X, Y, code, seconds ago, track_id]`,
- `H`: the way from field metres to pixels of the video, 3x3 row by row, or null where the camera's
  place was lost.
"""

import math
from collections.abc import Iterable, Iterator
from itertools import pairwise

import numpy as np
import pandas as pd
from scipy.ndimage import gaussian_filter1d

from film_core.camera import FULL_SCALE, Camera
from film_core.field import Field
from film_core.halves import HalvesGuess
from film_core.numbers import TEAM
from film_core.off_camera import OffCamera, Player
from film_core.schema import DET, FPS, HEIGHT, WIDTH
from film_core.settings import GameSettings

CODES = {"us": 0, "them": 1, "us_gk": 2, "them_gk": 3, "official": 4, "unknown": 5}

FILLED = 9  # frames between two boxes of one stretch, across which a straight line is drawn
STEP, STEP_FUZZ = 0.8, 4.0  # metres, and times `_fuzz`; a longer step in one frame is a new start
SHORTEST = 6  # frames; what is seen for a shorter time is noise and no player
LIGHT, STRONG = 3, 12  # frames, the sigma of the smoothing
FUZZY = 0.5  # metres a pixel, from which the smoothing is strongest
OUTSIDE = 8.0  # metres from the lines that players may be
SPEED_OVER = 9  # frames
FASTEST = 8.0  # metres a second along each axis, for drawing
WINDOW_S = 30  # of the whole game in one file
WARM_UP = 60  # seconds before the window, to know who had left the picture

USED = ["frame", "X", "Y", "role", "num", "track_id", "frag_id"]
COLUMNS = [*USED, "vX", "vY"]


def players_shown(tracks: pd.DataFrame, cam: Camera, field: Field, per_side: int) -> pd.DataFrame:
    """The players of `tracks` (`schema.TRACKS`) as they are drawn, with speeds: `COLUMNS`.

    Everything is done for each stretch that was followed without a break, never for a
    `track_id`: that is only a guess at who is who. Short holes are filled, and places are
    smoothed before any speed is taken. A pixel is centimetres sideways, but at the far side
    metres away from the camera, so that direction is smoothed more. At most `per_side` players
    of a team are shown at once: the keeper, and the ones followed longest.
    """
    rows = tracks[USED].dropna(subset=["X", "Y"])
    rows = rows.sort_values(["frag_id", "frame"], kind="stable").reset_index(drop=True)
    unsure = rows.role == "uncertain"
    rows["role"] = rows.role.mask(unsure, "unknown")
    keep = rows.role.isin(list(CODES))
    keep &= field.contains(rows.X, rows.Y, OUTSIDE) | (rows.role == "official")
    keep &= ~unsure | field.contains(rows.X, rows.Y)
    rows = _smooth(_fill(rows[keep].reset_index(drop=True)), cam)
    return _at_most(rows, per_side)[COLUMNS].sort_values(["frame", "frag_id"], ignore_index=True)


def _fill(rows: pd.DataFrame) -> pd.DataFrame:
    frame, stretch = rows.frame.to_numpy(), rows.frag_id.to_numpy()
    step = np.diff(frame, append=0)
    goes_on = np.r_[stretch[1:] == stretch[:-1], np.zeros(min(len(rows), 1), bool)]
    count = np.where(goes_on & (step <= FILLED), step, 1)
    at = np.repeat(np.arange(len(rows)), count)
    done = np.arange(len(at)) - np.repeat(np.cumsum(count) - count, count)
    share = done / count[at]
    after = np.minimum(at + 1, len(rows) - 1)
    filled = rows.iloc[at].reset_index(drop=True)
    filled["frame"] += done
    for axis in ("X", "Y"):
        place = rows[axis].to_numpy(float)
        filled[axis] = place[at] * (1 - share) + place[after] * share
    return filled


def _fuzz(cam: Camera, frame: np.ndarray, away: np.ndarray) -> np.ndarray:
    """Metres away from the camera that a pixel is, for ground at `away` metres."""
    f = FULL_SCALE * np.interp(frame / FPS, cam.t, cam.f)
    return away**2 / (f * cam.C[2])


def _smooth(rows: pd.DataFrame, cam: Camera) -> pd.DataFrame:
    """Places without jitter, and speeds. Runs shorter than SHORTEST are left out."""
    at, foot = rows[["X", "Y"]].to_numpy(float, copy=True), cam.C[:2]
    frame, stretch = rows.frame.to_numpy(), rows.frag_id.to_numpy()
    # As seen from the camera's foot: how far away, and in which direction.
    away, angle = np.linalg.norm(at - foot, axis=1), np.arctan2(*(at - foot).T)
    fuzz = _fuzz(cam, frame, away)
    starts = np.ones(len(rows), bool)
    starts[1:] = (np.diff(stretch) != 0) | (np.diff(frame) != 1)
    starts[1:] |= np.linalg.norm(np.diff(at, axis=0), axis=1) > STEP + STEP_FUZZ * fuzz[1:]
    ends = np.r_[np.flatnonzero(starts), len(rows)]
    keep, speed = np.zeros(len(rows), bool), np.zeros((len(rows), 2))
    for start, end in pairwise(ends):
        if end - start < SHORTEST:
            continue
        run = slice(start, end)
        keep[run] = True
        strong = np.clip(fuzz[run] / FUZZY, 0, 1)
        far = _blur(away[run], LIGHT) * (1 - strong) + _blur(away[run], STRONG) * strong
        turned = _blur(np.unwrap(angle[run]), LIGHT)
        place = foot + np.c_[far * np.sin(turned), far * np.cos(turned)]
        at[run] = place
        if end - start > SPEED_OVER:
            speed[start + SPEED_OVER : end] = (place[SPEED_OVER:] - place[:-SPEED_OVER]) * (
                FPS / SPEED_OVER
            )
    vX, vY = speed.clip(-FASTEST, FASTEST).T
    return rows.assign(X=at[:, 0], Y=at[:, 1], vX=vX, vY=vY)[keep]


def _blur(values: np.ndarray, sigma: float) -> np.ndarray:
    return gaussian_filter1d(values, sigma, mode="nearest")


def _at_most(rows: pd.DataFrame, per_side: int) -> pd.DataFrame:
    team = rows.role.map(TEAM)
    length = rows.groupby("frag_id").frame.transform("size")
    order = rows.assign(team=team, length=length, keeper=rows.role.str.endswith("_gk"))
    order = order.sort_values(["keeper", "length", "frag_id"], ascending=[False, False, True])
    place = order.groupby(["frame", "team"]).cumcount().reindex(rows.index)
    return rows[team.isna() | (place < per_side)]


# Colours to draw with, RGB, for those whose own cannot be told or looks like another's.
DRAWN = {
    "us": (255, 215, 0), "them": (40, 40, 40), "us_gk": (255, 140, 0), "them_gk": (160, 60, 160),
    "official": (60, 220, 60), "unknown": (150, 150, 150),
}  # fmt: skip
APART = 90  # distance in RGB
FEWEST_SAMPLES = 20
COLOURED, DARK, BRIGHT = 0.3, 60, 220  # saturation, and the strongest channel of dark and of bright


def kit_colours(tracks: pd.DataFrame, samples: pd.DataFrame) -> dict[str, list[int]]:
    """The colour each role is drawn in: that of the shirts, from `schema.COLOURS`.

    Teams come first: who wears nearly the same as those before gets another colour.
    """
    worn = samples[[DET, "L", "a", "b"]].merge(tracks[[DET, "role"]], on=DET).groupby("role")
    count, middle = worn.size(), worn[["L", "a", "b"]].median()
    colours: dict[str, list[int]] = {}
    for role in CODES:
        choices = [list(DRAWN[role]), *(list(DRAWN[other]) for other in ("us", "them", "official"))]
        if role == "unknown":
            colours[role] = choices[0]
            continue
        if count.get(role, 0) >= FEWEST_SAMPLES:
            choices.insert(0, _in_the_sun(_rgb(middle.loc[role].to_numpy(float))))
        taken = [np.array(colour) for colour in colours.values()]
        apart = [
            choice
            for choice in choices
            if all(np.linalg.norm(choice - other) >= APART for other in taken)
        ]
        colours[role] = (apart or choices)[0]
    return colours


def _in_the_sun(rgb: list[int]) -> list[int]:
    """The colour without the shade that dulls it on film. Dark and grey shirts stay as they are."""
    strongest = max(rgb)
    if strongest < DARK or strongest - min(rgb) < COLOURED * strongest:
        return rgb
    return [round(value * max(1, BRIGHT / strongest)) for value in rgb]


def _rgb(lab: np.ndarray) -> list[int]:
    """sRGB of a colour in OpenCV's 8-bit Lab."""
    lightness, a, b = lab[0] * 100 / 255, lab[1] - 128, lab[2] - 128
    y = (lightness + 16) / 116
    xyz = np.array([y + a / 500, y, y - b / 200])
    xyz = np.where(xyz > 6 / 29, xyz**3, (xyz - 4 / 29) * 3 * (6 / 29) ** 2)
    xyz *= (0.950456, 1, 1.088754)
    linear = np.clip(
        [
            [3.240479, -1.53715, -0.498535],
            [-0.969256, 1.875991, 0.041556],
            [0.055648, -0.204043, 1.057311],
        ]
        @ xyz,
        0,
        1,
    )
    share = np.where(linear > 0.0031308, 1.055 * linear ** (1 / 2.4) - 0.055, 12.92 * linear)
    return np.round(255 * share).astype(int).tolist()


CHUNK = WINDOW_S * FPS  # frames worked out at a time; a whole game has millions of places


def frames_of(
    shown: pd.DataFrame,
    ball: pd.DataFrame,
    cam: Camera,
    settings: GameSettings,
    first: int,
    count: int,
) -> Iterator[dict]:
    """`count` frames from `first` on, JSON-ready, one after another.

    `shown` is what `players_shown` gives. Of the settings it uses the field and
    `players_on_field`.
    """
    if count <= 0:
        return
    field = Field.of(settings.field)
    off_camera = OffCamera(field, settings.players_on_field)
    warm, end = max(0, first - WARM_UP * FPS), first + count
    players = shown.sort_values("frame", kind="stable")
    balls = ball.sort_values("frame", kind="stable")
    for start in range(warm, end, CHUNK):
        frames = np.arange(start, min(start + CHUNK, end))
        made_here = _frames(
            _between(players, frames), _between(balls, frames), cam, field, off_camera, frames
        )
        for frame, made in zip(frames, made_here, strict=True):
            if frame >= first:
                yield made


def _between(table: pd.DataFrame, frames: np.ndarray) -> pd.DataFrame:
    """The rows of these frames. The table is in the order of its frames."""
    start, end = np.searchsorted(table.frame, [frames[0], frames[-1] + 1])
    return table.iloc[start:end]


def _frames(
    players: pd.DataFrame,
    ball: pd.DataFrame,
    cam: Camera,
    field: Field,
    off_camera: OffCamera,
    frames: np.ndarray,
) -> Iterator[dict]:
    at = np.searchsorted(players.frame, np.r_[frames, frames[-1] + 1])
    rows = [_row(player) for player in players.itertuples()]
    seen = [
        Player(p.track_id, p.X, p.Y, p.vX, p.vY, TEAM.get(p.role, ""), p.role.endswith("_gk"))
        for p in players.itertuples()
    ]
    balls = {row.frame: row for row in ball.itertuples()}
    times = frames / FPS
    views, lost = _ground_seen(cam, times, field), cam.lost_at(times)
    to_picture = cam.homographies(times)
    for i, frame in enumerate(frames):
        now, found, t = slice(at[i], at[i + 1]), balls.get(frame), times[i]
        teams = [player for player in seen[now] if player.team]
        rings = off_camera.update(t, teams, views[i], found.Y if found else 0.0)
        yield {
            "p": rows[now],
            "b": [round(found.X, 2), round(found.Y, 2)] if found else None,
            "b_src": found.src if found else None,
            "g": [
                [
                    round(ring.X, 2),
                    round(ring.Y, 2),
                    CODES[ring.player.team + ("_gk" if ring.player.keeper else "")],
                    round(t - ring.since, 1),
                    ring.player.track_id,
                ]
                for ring in rings
            ],
            "H": None if lost[i] else [float(f"{value:.9g}") for value in to_picture[i].ravel()],
        }


def _about(
    settings: GameSettings,
    colours: dict[str, list[int]],
    halves: HalvesGuess,
    warnings: Iterable[dict[str, str]],
) -> dict:
    """What is the same in every frame."""
    field = Field.of(settings.field)
    boxes = field.boxes
    return {
        "field": {
            "HX": field.half_length, "HY": field.half_width, "CIRCLE_R": boxes.circle_r,
            "PEN_W": boxes.penalty_w, "PEN_D": boxes.penalty_d, "GOAL_W": boxes.goal_w,
            "GA_W": boxes.goal_area_w, "GA_D": boxes.goal_area_d,
        },
        "teams": {"us": settings.us.display_name, "them": settings.them.display_name},
        "colors_rgb": colours,
        "attack": _attack(halves),
        "warnings": list(warnings),
    }  # fmt: skip


def game_info(
    settings: GameSettings,
    *,
    colours: dict[str, list[int]],
    halves: HalvesGuess,
    count: int,
    made: str,
    warnings: Iterable[dict[str, str]] = (),
) -> dict:
    """What Replay needs once for a whole game of `count` frames, JSON-ready.

    `made` tells one making from another: the windows of this one have the same.
    """
    return {
        "made": made,
        "fps": FPS,
        "n": count,
        "window_s": WINDOW_S,
        "windows": math.ceil(count / CHUNK),
        **_about(settings, colours, halves, warnings),
    }


def clip_data(
    shown: pd.DataFrame,
    ball: pd.DataFrame,
    cam: Camera,
    settings: GameSettings,
    start_s: float,
    length_s: float,
    *,
    colours: dict[str, list[int]],
    halves: HalvesGuess,
    warnings: Iterable[dict[str, str]] = (),
) -> dict:
    """One piece of the game with all that is needed to show or score it, JSON-ready."""
    first, count = round(start_s * FPS), round(length_s * FPS)
    return {
        "t0": first / FPS,
        "fps": FPS,
        "n": count,
        **_about(settings, colours, halves, warnings),
        "suggest": [],  # joins for the coach to look at; the first version's page expects the key
        "applied": 0,
        "nums": {},
        "frames": list(frames_of(shown, ball, cam, settings, first, count)),
    }


def _row(player) -> list:
    num = 0 if pd.isna(player.num) else int(player.num)
    place = round(player.X, 2), round(player.Y, 2)
    speed = round(player.vX, 2), round(player.vY, 2)
    return [*place, CODES[player.role], num, player.track_id, *speed, player.frag_id]


def _attack(halves: HalvesGuess) -> dict[str, list[list[float]]]:
    """`[time, side]` for each half, side 1 if the goal attacked is the right one.

    The page takes the entry whose time, plus 60 s, is nearest. So the two halves' entries are
    put a moment before and after half-time.
    """
    if halves.us_defends_first is None:
        return {"us": [], "them": []}
    side = 1 if halves.us_defends_first == "left" else -1
    if halves.halftime_s is None:
        us = [[0.0, side]]
    else:
        change = halves.halftime_s - 60
        us = [[change - 1, side], [change + 1, -side]]
    return {"us": us, "them": [[time, -end] for time, end in us]}


SKY = 300  # rows at the top of the picture that are not counted as a view of the ground
AROUND = 6.0  # metres outside the lines to which the view is cut


def _ground_seen(cam: Camera, t: np.ndarray, field: Field) -> list[np.ndarray]:
    """The outline of the ground in the picture at each time, in field metres."""
    x, y = np.linspace(0, WIDTH, 30), np.linspace(SKY, HEIGHT, 20)
    outline = np.concatenate(
        [
            np.c_[x, np.full(30, HEIGHT)],
            np.c_[np.full(20, WIDTH), y[::-1]],
            np.c_[x[::-1], np.full(30, SKY)],
            np.c_[np.zeros(20), y],
        ]
    )
    ground = cam.to_field(t[:, None], outline[None])
    limit = np.array([field.half_length, field.half_width]) + AROUND
    return [np.clip(points[np.isfinite(points).all(axis=1)], -limit, limit) for points in ground]
