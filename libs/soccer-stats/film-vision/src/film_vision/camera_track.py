"""Where the camera points during a whole game.

The camera stands still and only turns and zooms, so whatever the panorama's frames show lies in
a known direction. Every sample is compared with the few panorama frames that look the same way,
and the points they share give its direction, zoom and optical centre. Such a sample does not
depend on the one before, so nothing drifts and the game can be tracked in parts at the same time.
Where too few points are shared, the sample is followed from the one before instead, and pulled
to the painted lines if it shows enough of them.
"""

import itertools
import multiprocessing
import os
import signal
import tempfile
import threading
from collections.abc import Callable, Iterator
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from contextlib import closing, contextmanager
from dataclasses import dataclass, replace
from pathlib import Path
from typing import get_args

import cv2
import numpy as np

from film_core.camera import ANCHORED, LOST, SNAPPED, WORK_SIZE, Camera
from film_core.field import Field, FieldLines
from film_core.field_fit import FieldFit, PanoMeta
from film_core.schema import FPS
from film_core.settings import FieldSettings, LineColour
from film_core.view_fit import Paint, Refinement, View, fit_view, refine_fit
from film_vision.decode import frame_count, read_every, sample_frames
from film_vision.lines import line_distance, see_paint, visible_points
from film_vision.track_quality import Check, Quality, judge

FOLLOWED = 0  # `Camera.flag` of a sample fitted to the one before
BLACK = 8  # mean brightness under which a picture is the fill between files

POINTS = 1500  # SIFT points of a picture
FEWEST = 25  # points two pictures must share to be compared at all
NEAREST = 3  # panorama frames a sample is compared with
WIDER = 12  # and as many while its place is not known
SEARCH_ALL_S = 1.0  # how often all panorama frames are tried then
ENOUGH = 60  # points shared with the panorama that place a sample without the one before
MAX_ERROR_PX = 1.5  # median, of a sample whose place is known

REACH_M = (1.0, 0.7, 0.5, 0.5)  # how far from the lines paint is looked for, round by round
MIN_PAINT = 40  # line points that show enough paint to pull a sample to
# For `Camera.smoothed`, of 10 samples a second. Light, because samples do not depend on each other
# and hardly jitter, while more would cut the corners of fast pans by several pixels.
SMOOTHING = (3, 0.7)
MEASURE_S = 5.0  # how often the lines are compared with the paint
CHECK_REACH_M = 1.0

Points = tuple[np.ndarray, np.ndarray]  # pixels (n, 2) and descriptions (n, 128)


class CameraTrackError(ValueError):
    """The camera cannot be followed. The message is written for people."""


@dataclass(frozen=True)
class CameraSetup:
    """What is known about a game's camera and field before it is tracked."""

    pano: PanoMeta
    fit: FieldFit
    field: FieldSettings
    colour: LineColour
    mask: np.ndarray  # `find_overlay`'s

    def lines(self) -> FieldLines:
        return Field.of(self.field).lines(self.field.snap_lines)


@dataclass(frozen=True)
class Keyframe:
    points: Points
    view: View


def track_camera(
    video: Path,
    setup: CameraSetup,
    fps: int = 10,
    parts: int = 8,
    on_progress: Callable[[int, int], None] | None = None,
) -> tuple[Camera, Quality]:
    """The camera `fps` times a second (a divisor of 30), and how good it is.

    Each part is a process of its own.

    An error in `on_progress` or in any part stops them all. Samples without a place, such as
    those in black fill, are flagged LOST and keep the last view known before them in their part.
    Those before the first known view of a part take the nearest one of the game.

    `film_vision.track_quality` says what the quality can tell and what it cannot. The numbers
    `position_rounds_...` say what became of each round of `place_on_paint`: applied, without
    enough paint, or rejected by the marks.
    """
    if FPS % fps or parts < 1:
        raise ValueError("fps must divide 30, and there must be a part")
    report = on_progress or (lambda done, total: None)
    pictures = _keyframe_pictures(video, setup, parts)
    setup, moved = place_on_paint(setup, pictures)
    total = len(range(0, frame_count(video), FPS // fps))
    edges = np.linspace(0, total, min(parts, total) + 1).astype(int)
    stretches = [range(a, b) for a, b in itertools.pairwise(edges)]
    with tempfile.TemporaryDirectory() as folder:
        shared = Path(folder) / "keyframes.npz"
        _save_keyframes(shared, _keyframes(setup, pictures))
        samples = _in_processes(
            video, setup, shared, stretches, FPS // fps, lambda done: report(done, total)
        )
    camera = _joined(samples, setup, fps)
    return camera, _quality(samples, fps, moved)


# The panorama's frames


def _keyframe_pictures(video: Path, setup: CameraSetup, workers: int) -> list[np.ndarray]:
    def small(_, image: np.ndarray) -> np.ndarray:
        return cv2.resize(image, WORK_SIZE, interpolation=cv2.INTER_AREA)

    wanted = [round(frame.t * FPS) for frame in setup.pano.frames]
    return sample_frames(video, wanted, small, workers)


def _keyframe_view(setup: CameraSetup, number: int) -> View:
    frame = setup.pano.frames[number]
    return View(np.array(frame.R).T @ setup.fit.R_world_to_pano, frame.f, np.array(frame.centre))


def place_on_paint(
    setup: CameraSetup, pictures: list[np.ndarray]
) -> tuple[CameraSetup, dict[str, float]]:
    """The setup with the camera placed by the paint in the panorama's frames.

    Marks are clicked by hand on a picture where the near lines are far apart, so they leave the
    camera some decimetres off. All the paint of a game says it to a few centimetres. The marks
    are where the search starts, and they reject a result they cannot agree with (`refine_fit`).
    """
    lines = setup.lines()
    distances = [line_distance(picture, setup.colour, setup.mask) for picture in pictures]
    marked = setup.fit
    rounds = dict.fromkeys(get_args(Refinement), 0)
    for reach in REACH_M:
        paints = [
            (k, _see_lines(distance, lines, _keyframe_view(setup, k), setup, reach))
            for k, distance in enumerate(distances)
        ]
        fit, outcome = refine_fit(setup.fit, setup.field, setup.pano, paints)
        setup = replace(setup, fit=fit)
        rounds[outcome] += 1
    moved = float(np.linalg.norm(setup.fit.camera_m - marked.camera_m))
    return setup, {
        "camera_moved_m": moved,
        **{f"position_rounds_{outcome}": count for outcome, count in rounds.items()},
    }


def _see_lines(
    distance, lines: FieldLines, view: View, setup: CameraSetup, reach_m: float
) -> Paint:
    return see_paint(distance, lines, view, setup.fit.camera_m, setup.pano.lens, reach_m)


def _keyframes(setup: CameraSetup, pictures: list[np.ndarray]) -> list[Keyframe]:
    return [
        Keyframe(_find_points(picture, setup.mask), _keyframe_view(setup, k))
        for k, picture in enumerate(pictures)
    ]


def _save_keyframes(path: Path, keyframes: list[Keyframe]) -> None:
    np.savez(
        path,
        count=[len(k.points[0]) for k in keyframes],
        xy=np.concatenate([k.points[0] for k in keyframes]),
        about=np.concatenate([k.points[1] for k in keyframes]).astype(np.uint8),
        R=[k.view.R for k in keyframes],
        f=[k.view.f for k in keyframes],
        centre=[k.view.centre for k in keyframes],
    )


def _load_keyframes(path: Path) -> list[Keyframe]:
    with np.load(path) as z:
        ends = np.cumsum(z["count"])[:-1]
        points = zip(
            np.split(z["xy"], ends), np.split(z["about"].astype(np.float32), ends), strict=True
        )
        views = zip(z["R"], z["f"], z["centre"], strict=True)
        return [
            Keyframe(two, View(R, float(f), centre))
            for two, (R, f, centre) in zip(points, views, strict=True)
        ]


# Points


def _find_points(picture: np.ndarray, mask: np.ndarray) -> Points:
    grey = cv2.cvtColor(picture, cv2.COLOR_BGR2GRAY)
    keys, about = cv2.SIFT_create(POINTS).detectAndCompute(grey, mask)
    xy = np.array([key.pt for key in keys], np.float32).reshape(-1, 2)
    return xy, about if len(xy) else np.empty((0, 128), np.float32)


def _shared_points(a: Points, b: Points) -> tuple[np.ndarray, np.ndarray] | None:
    """Pixels in a and in b of what both show; None if that is too little to rely on."""
    if min(len(a[0]), len(b[0])) < FEWEST:
        return None
    two = cv2.BFMatcher(cv2.NORM_L2).knnMatch(a[1], b[1], k=2)
    good = [first for first, second in two if first.distance < 0.75 * second.distance]
    if len(good) < FEWEST:
        return None
    xy_a, xy_b = a[0][[m.queryIdx for m in good]], b[0][[m.trainIdx for m in good]]
    # Wide enough for a bent lens, which a homography does not know.
    H, agree = cv2.findHomography(xy_a, xy_b, cv2.RANSAC, 4.0)
    if H is None or agree.sum() < FEWEST:
        return None
    agree = agree.ravel() == 1
    return xy_a[agree].astype(float), xy_b[agree].astype(float)


# One stretch of the game


@dataclass
class _Samples:
    """One entry per sample. Views are NaN where the place was never known."""

    number: np.ndarray  # of the sample in the game
    R: np.ndarray
    f: np.ndarray
    centre: np.ndarray
    flag: np.ndarray
    shared: np.ndarray  # points shared with the panorama
    checks: list[Check]  # of the samples compared with the paint


class _Tracker:
    def __init__(self, setup: CameraSetup, keyframes: list[Keyframe], fps: int):
        self.setup = setup
        self.lens = setup.pano.lens
        self.lines = setup.lines()
        self.keyframes = keyframes
        self.ahead = np.array([k.view.R[2] for k in keyframes])
        self.zoom = np.log([k.view.f for k in keyframes])
        self.search_every = max(round(SEARCH_ALL_S * fps), 1)
        self.view: View | None = None  # the last one known
        self.before: Points | None = None  # of the sample before, if its place was known
        self.tries = 0  # pictures in a row that could not be placed
        self.shared = 0

    def next(self, picture: np.ndarray) -> int:
        """Take the next sample; returns its flag. `self.view` is then its view, unless LOST."""
        self.shared = 0
        flag = LOST
        if picture.mean() >= BLACK:
            points = _find_points(picture, self.setup.mask)
            flag = self._place(points, picture)
            self.tries = self.tries + 1 if flag == LOST else 0
        self.before = points if flag != LOST else None
        return flag

    def _place(self, points: Points, picture: np.ndarray) -> int:
        found = []
        for k in self._candidates():
            both = _shared_points(self.keyframes[k].points, points)
            if both is not None:
                found.append((len(both[0]), self.keyframes[k].view, *both))
        found = sorted(found, key=lambda one: -one[0])[:NEAREST]
        self.shared = sum(count for count, *_ in found)
        if self.shared >= ENOUGH and self._fit(found, found[0][1]):
            return ANCHORED
        if self.before is None:
            return LOST
        both = _shared_points(self.before, points)
        if both is None:
            return LOST
        before = self.view
        found.append((len(both[0]), before, *both))
        if not self._fit(found, before):
            return LOST
        return SNAPPED if self._pull_to_paint(found, picture) else FOLLOWED

    def _candidates(self) -> np.ndarray:
        """The panorama frames to compare with, those that look most alike first."""
        lost = self.before is None
        if lost and self.tries % self.search_every == 0:
            return np.arange(len(self.keyframes))
        if self.view is None:
            return np.empty(0, int)
        apart = np.arccos(np.clip(self.ahead @ self.view.R[2], -1, 1))
        # Twice as much zoom makes as much of a difference as half a picture to the side.
        apart = apart + np.abs(self.zoom - np.log(self.view.f)) / 2
        return np.argsort(apart)[: WIDER if lost else NEAREST]

    def _fit(self, found: list, start: View, paint: Paint | None = None) -> bool:
        rays = np.concatenate([view.rays(a, self.lens) for _, view, a, _ in found])
        xy = np.concatenate([b for *_, b in found])
        view, error = fit_view(
            start, rays, xy, self.lens, start.centre, self.setup.fit.camera_m, paint
        )
        good = (
            bool(np.median(error) <= MAX_ERROR_PX) and WORK_SIZE[0] / 4 < view.f < 5 * WORK_SIZE[0]
        )
        if good:
            self.view = view
        return good

    def _pull_to_paint(self, found: list, picture: np.ndarray) -> bool:
        paint = self.see_paint(picture, REACH_M[-1])
        return len(paint.off) >= MIN_PAINT and self._fit(found, self.view, paint)

    def check(self, picture: np.ndarray, t: float) -> Check:
        paint = self.see_paint(picture, CHECK_REACH_M)
        visible = visible_points(
            self.lines, self.view, self.setup.fit.camera_m, self.lens, self.setup.mask
        )
        return Check(t, visible, np.abs(paint.off), _metres_off(paint, self.view, self.setup))

    def see_paint(self, picture: np.ndarray, reach_m: float) -> Paint:
        distance = line_distance(picture, self.setup.colour, self.setup.mask)
        return _see_lines(distance, self.lines, self.view, self.setup, reach_m)


def _track(
    video: Path, setup: CameraSetup, shared: Path, stretch: range, step: int, tell
) -> _Samples:
    """Follow the camera through some samples of the game. `tell` hears of every sample."""
    fps = FPS // step
    tracker = _Tracker(setup, _load_keyframes(shared), fps)
    count = len(stretch)
    result = _Samples(
        np.array(stretch), np.full((count, 3, 3), np.nan), np.full(count, np.nan),
        np.full((count, 2), np.nan), np.full(count, LOST), np.zeros(count, int), [],
    )  # fmt: skip
    frames = range(stretch.start * step, stretch.stop * step, step)
    with closing(read_every(video, frames, WORK_SIZE)) as pictures:
        for i, picture in enumerate(pictures):
            result.flag[i] = tracker.next(picture)
            result.shared[i] = tracker.shared
            if tracker.view is not None:
                view = tracker.view
                result.R[i], result.f[i], result.centre[i] = view.R, view.f, view.centre
            if result.flag[i] != LOST and stretch[i] % round(MEASURE_S * fps) == 0:
                result.checks.append(tracker.check(picture, stretch[i] / fps))
            tell()
    return result


def _metres_off(paint: Paint, view: View, setup: CameraSetup) -> np.ndarray:
    ray = view.rays(paint.at + paint.across * paint.off[:, None], setup.pano.lens)
    camera = setup.fit.camera_m
    ground = camera[:2] - ray[:, :2] * (camera[2] / ray[:, 2:])
    sideways = np.c_[-paint.along[:, 1], paint.along[:, 0]]
    off = np.abs(((ground - paint.ground) * sideways).sum(axis=1))
    return np.where(ray[:, 2] < 0, off, np.nan)


def _joined(parts: list[_Samples], setup: CameraSetup, fps: int) -> Camera:
    def all_of(name: str) -> np.ndarray:
        return np.concatenate([getattr(part, name) for part in parts])

    number, f = all_of("number"), all_of("f")
    known = np.flatnonzero(np.isfinite(f))
    if not len(known):
        raise CameraTrackError(
            "The camera's direction could not be found at any moment of the video. The panorama "
            "may be of another game"
        )
    there = number[known]
    after = np.clip(np.searchsorted(there, number), 0, len(known) - 1)
    before = np.maximum(after - 1, 0)
    closer = np.where(number - there[before] < np.abs(there[after] - number), before, after)
    use = known[closer]
    # Pixel x of the small picture is at 2x + 0.5 of the video, and Camera only doubles.
    centre = all_of("centre")[use] + 0.25
    return Camera(
        number / fps, all_of("R")[use], f[use], all_of("flag"), setup.fit.camera_m,
        centre, setup.pano.lens,
    )  # fmt: skip


def _quality(parts: list[_Samples], fps: int, moved: dict[str, float]) -> Quality:
    flag = np.concatenate([part.flag for part in parts])
    t = np.concatenate([part.number for part in parts]) / fps
    judged = judge(t, flag == LOST, [check for part in parts for check in part.checks])
    more = {
        "anchored": float(np.mean(flag == ANCHORED)),
        "followed": float(np.mean(flag == FOLLOWED)),
        "snapped": float(np.mean(flag == SNAPPED)),
        "shared_points": float(np.median(np.concatenate([part.shared for part in parts]))),
    }
    return replace(judged, numbers=moved | judged.numbers | more)


# Processes

_shared_state: tuple | None = None  # of a worker process: samples done by each part, and the stop


class _Stopped(Exception):
    """Another part failed, or the whole run was cancelled."""


def _in_processes(
    video: Path,
    setup: CameraSetup,
    shared: Path,
    stretches: list[range],
    step: int,
    report: Callable[[int], None],
) -> list[_Samples]:
    # Not "fork": OpenCV and ffmpeg readers may hold locks in other threads of this process.
    context = multiprocessing.get_context("spawn")
    done, stop = context.Array("q", len(stretches)), context.Event()
    pool = ProcessPoolExecutor(
        len(stretches), context, initializer=_start_worker, initargs=(done, stop)
    )
    try:
        with _one_math_thread():
            jobs = [
                pool.submit(_run_part, number, video, setup, shared, stretch, step)
                for number, stretch in enumerate(stretches)
            ]
        left = set(jobs)
        while left:
            finished, left = wait(left, timeout=0.5, return_when=FIRST_COMPLETED)
            for job in finished:
                job.result()  # raises what went wrong there
            report(sum(done))
        return [job.result() for job in jobs]
    finally:
        stop.set()
        pool.shutdown(cancel_futures=True)  # waits; every part looks at `stop` at each sample


def _start_worker(done, stop) -> None:
    global _shared_state
    _shared_state = done, stop
    signal.signal(signal.SIGINT, signal.SIG_IGN)  # Ctrl-C reaches the parent, which sets `stop`
    cv2.setNumThreads(1)
    threading.Thread(target=_exit_with_parent, daemon=True).start()


def _exit_with_parent() -> None:
    """A killed parent cannot set `stop`, and this process would wait for its next job for ever.

    ffmpeg ends by itself once nobody reads its pictures.
    """
    multiprocessing.parent_process().join()
    os._exit(1)


def _run_part(number: int, video, setup, shared, stretch: range, step: int) -> _Samples:
    done, stop = _shared_state

    def tell() -> None:
        done[number] += 1
        if stop.is_set():
            raise _Stopped

    return _track(video, setup, shared, stretch, step, tell)


_environment = threading.Lock()


@contextmanager
def _one_math_thread() -> Iterator[None]:
    """Processes started inside get one thread for numpy; it reads this only when it is loaded."""
    names = ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS")
    with _environment:
        before = {name: os.environ.get(name) for name in names}
        os.environ.update(dict.fromkeys(names, "1"))
        try:
            yield
        finally:
            for name, value in before.items():
                if value is None:
                    del os.environ[name]
                else:
                    os.environ[name] = value
