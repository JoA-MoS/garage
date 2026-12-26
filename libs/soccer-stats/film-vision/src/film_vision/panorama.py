"""One picture of everything the turning camera sees, without the players.

Frames from the whole game are matched with each other, which gives each frame's direction, zoom
and lens (`film_core.turning`). The panorama is then the median of all frames that see a
direction, and each of its pixels is an exact viewing direction.
"""

import hashlib
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from film_core.camera import WORK_SIZE
from film_core.field_fit import PanoFrame, PanoMeta
from film_core.lens import pixels_to_rays
from film_core.schema import FPS
from film_core.turning import Match, Turning, rough_directions, solve_turning
from film_vision.decode import frame_count, sample_frames

SAMPLED = 240
BLACK = 8  # mean brightness under which a frame is the fill between files
MIN_LINKED = 6
MIN_LINKED_PART = 0.75
# Views without a link that follow each other: this many, and this part of the game, are another
# place, such as after half-time. Single ones are bad luck, such as somebody before the lens.
MOVED_VIEWS = 5
MOVED_PART = 0.05
MAX_ERROR_PX = 1.0  # good solutions reach 0.5; the wrong kind of lens or camera gives 2
MAX_F_DOUBT = 0.02
LEAST_F, MOST_F = 0.25 * WORK_SIZE[0], 5 * WORK_SIZE[0]  # sees 127 degrees, and 11
MIN_TURN = 0.1  # of the angle that one picture sees

ANCHORS = 24  # frames that all others are compared with to see where they look
SMALL = 0.5  # picture size for that
FINER = 0.8  # panorama pixels are this much smaller than those of a typical frame's middle
STRIP = 32  # rows
STACK_BYTES = 1_000_000_000  # rows are drawn in parts if all pictures would need more
EDGE_PX = 3  # of each picture left out: scaling darkens it, and masks may stop just short of it

Report = Callable[[int, int], None]  # work done and in total


class PanoramaError(ValueError):
    """No panorama can be made. The message is written for people."""


@dataclass(frozen=True)
class Views:
    frames: list[int]  # their numbers in the video
    pictures: list[np.ndarray]  # 960x540 BGR


def _nothing(done: int, total: int) -> None:
    pass


def sample_views(video: Path, count: int = SAMPLED, workers: int = 8) -> Views:
    """Small pictures spread evenly over the video, without the black fill between files."""
    total = frame_count(video)
    wanted = sorted({int((i + 0.5) * total / count) for i in range(count)})

    def small(_, image: np.ndarray) -> np.ndarray:
        return cv2.resize(image, WORK_SIZE, interpolation=cv2.INTER_AREA)

    pictures = sample_frames(video, wanted, small, workers)
    seen = [i for i, picture in enumerate(pictures) if picture.mean() >= BLACK]
    return Views([wanted[i] for i in seen], [pictures[i] for i in seen])


def build_panorama(
    views: Views, mask: np.ndarray, n: int = 80, workers: int = 8, report: Report = _nothing
) -> tuple[np.ndarray, PanoMeta, dict[str, float]]:
    """The panorama (BGR) from about `n` of the views, which way its pixels look, and how good it is.

    `mask` is `find_overlay`'s. Raises PanoramaError if the frames do not fit one turning camera.
    """
    if len(views.frames) < MIN_LINKED:
        raise PanoramaError(
            f"This video has only {len(views.frames)} usable pictures, and a panorama needs at "
            f"least {MIN_LINKED}. It is too short or mostly black"
        )
    chosen, linked, even = _spread(views, mask, n, workers)
    frames = [views.frames[i] for i in chosen]
    pictures = [views.pictures[i] for i in chosen]
    pairs = [(a, b) for a in range(len(chosen)) for b in range(a + 1, len(chosen))]
    total = len(pairs) + 2 * len(chosen)

    points = _each(lambda p: _find_points(p, mask, 3000), pictures, workers)
    matches = _match(points, pairs, workers, lambda done: report(done, total))
    turning, first_linked = _solve_ahead(matches, len(chosen))
    # By the first solution: a picture that only the second one loses is no sign of another place.
    linked[np.delete(chosen, first_linked)] = False
    known = np.array(chosen) if even else np.arange(len(linked))
    minutes = np.array(views.frames)[known] / FPS / 60
    links = _check_links(minutes, linked[known], len(first_linked), len(chosen))
    _check(turning)
    report(len(pairs) + len(chosen), total)

    meta = _layout(turning, frames)
    used = [pictures[k] for k in turning.pictures]
    picture = _render(
        used, mask, meta, workers, lambda done: report(len(pairs) + len(chosen) + done, total)
    )
    report(total, total)
    name = hashlib.sha256(picture.tobytes()).hexdigest()[:16]
    quality = {
        "pictures": len(chosen),
        "linked": len(used),
        "median_error_px": float(np.median(turning.error_px)),
        "pan_deg": float(np.degrees(_turned(turning.R))),
        "least_f": float(turning.f.min()),
        "most_f": float(turning.f.max()),
        "f_doubt": float(turning.f_doubt.max()),
        "lens_ahead": turning.ahead,
        "even_sample": float(even),
        **links,
    }
    return picture, meta.model_copy(update={"id": name}), quality


def _each[T, U](
    function: Callable[[T], U],
    items: Iterable[T],
    workers: int,
    report: Callable[[int], None] = lambda done: None,
) -> list[U]:
    """`function` of every item, in several threads. An error in `report` stops it too."""
    results = []
    with ThreadPoolExecutor(workers) as pool:
        jobs = [pool.submit(function, item) for item in items]
        try:
            for job in jobs:
                results.append(job.result())
                report(len(results))
        finally:
            pool.shutdown(wait=False, cancel_futures=True)
    return results


# Matching


def _find_points(picture: np.ndarray, mask: np.ndarray, most: int):
    """SIFT points (n, 2) and their descriptions."""
    grey = cv2.cvtColor(picture, cv2.COLOR_BGR2GRAY)
    keys, described = cv2.SIFT_create(most).detectAndCompute(grey, mask)
    return np.array([key.pt for key in keys], np.float32).reshape(-1, 2), described


def _match(points, pairs, workers: int, report=lambda done: None, fewest: int = 40) -> list[Match]:
    def match(pair: tuple[int, int]) -> Match | None:
        (xy_a, about_a), (xy_b, about_b) = points[pair[0]], points[pair[1]]
        if min(len(xy_a), len(xy_b)) < fewest:
            return None
        two = cv2.BFMatcher(cv2.NORM_L2).knnMatch(about_a, about_b, k=2)
        good = [first for first, second in two if first.distance < 0.7 * second.distance]
        if len(good) < fewest:
            return None
        xy_a, xy_b = xy_a[[m.queryIdx for m in good]], xy_b[[m.trainIdx for m in good]]
        # Wide enough for a bent lens, which a homography does not know.
        H, agree = cv2.findHomography(xy_a, xy_b, cv2.RANSAC, 4.0)
        if H is None or agree.sum() < fewest or abs(np.linalg.det(H)) < 1e-9:
            return None
        agreeing = np.flatnonzero(agree)
        # Spread over all of them: OpenCV's order follows the pyramid level and the place.
        few = agreeing[np.linspace(0, len(agreeing) - 1, min(len(agreeing), 100)).astype(int)]
        return Match(*pair, xy_a[few].astype(float), xy_b[few].astype(float), H)

    return [m for m in _each(match, pairs, workers, report) if m]


def _spread(
    views: Views, mask: np.ndarray, n: int, workers: int
) -> tuple[list[int], np.ndarray, bool]:
    """Which views to use: those that look in the most different directions.

    Directions come from a quick comparison of small pictures with a few of them. Views that match
    none are not chosen; the second value says of every view whether it is linked. If many are not,
    an even sample is used (then the last value is True), and only its own links will be known.
    """
    count = len(views.pictures)
    if count <= n:
        return list(range(count)), np.ones(count, bool), False
    small_mask = cv2.resize(mask, None, fx=SMALL, fy=SMALL, interpolation=cv2.INTER_NEAREST)

    def small_points(picture: np.ndarray):
        picture = cv2.resize(picture, None, fx=SMALL, fy=SMALL, interpolation=cv2.INTER_AREA)
        xy, about = _find_points(picture, small_mask, 600)
        return xy / SMALL, about

    points = _each(small_points, views.pictures, workers)
    anchors = np.linspace(0, count - 1, ANCHORS).astype(int).tolist()
    pairs = [(a, b) for a in anchors for b in range(count) if b not in anchors or a < b]
    rough = rough_directions(_match(points, pairs, workers, fewest=20))
    if len(rough.pictures) < max(n, MIN_LINKED_PART * count):
        return np.linspace(0, count - 1, n).astype(int).tolist(), np.ones(count, bool), True
    ahead = rough.R[:, :, 2]
    chosen = [0]
    nearest = np.linalg.norm(ahead - ahead[0], axis=1)
    while len(chosen) < n:
        chosen.append(int(nearest.argmax()))
        nearest = np.minimum(nearest, np.linalg.norm(ahead - ahead[chosen[-1]], axis=1))
        nearest[chosen] = -1
    linked = np.isin(np.arange(count), rough.pictures)
    return sorted(rough.pictures[chosen].tolist()), linked, False


def _fewest(count: int) -> float:
    return max(MIN_LINKED, MIN_LINKED_PART * count)


def _solve(
    matches: list[Match],
    count: int,
    down: np.ndarray | None = None,
    start: Turning | None = None,
) -> Turning:
    """Like `solve_turning`, without pictures whose zoom stays open, as long as enough remain."""
    while True:
        turning = solve_turning(matches, down, start)
        clear = _clear_zoom(turning)
        if clear.all() or clear.sum() < _fewest(count):
            return turning
        kept = set(turning.pictures[clear].tolist())
        matches = [m for m in matches if m.a in kept and m.b in kept]


def _solve_ahead(matches: list[Match], count: int) -> tuple[Turning, np.ndarray]:
    """Solve, and again with the lens ahead of the axis it turns around.

    The first solution says where down is, which the second needs. It also stays if the second is
    not one to build on. The second value is the pictures that the first one links.

    Down is the axis the camera turns around, not gravity (after a small pan, the mean of the
    pictures' own down). If that axis is tilted, `ahead` comes out wrong, mostly too small, and the
    result is nearer to the first solution's.
    """
    first = _solve(matches, count)
    if len(first.pictures) < _fewest(count):
        return first, first.pictures
    matches = [m for m in matches if np.isin([m.a, m.b], first.pictures).all()]
    second = _solve(matches, count, _level(first.R)[1], first)
    if len(second.pictures) < _fewest(count):
        return first, first.pictures
    try:
        _check(second)
    except PanoramaError:
        return first, first.pictures
    return second, first.pictures


def _clear_zoom(turning: Turning) -> np.ndarray:
    f = turning.f
    return (f >= LEAST_F) & (f <= MOST_F) & (turning.f_doubt <= MAX_F_DOUBT)


def _check_links(minutes: np.ndarray, linked: np.ndarray, used: int, chosen: int) -> dict:
    """Measurements of the views without a link; PanoramaError if there are too many.

    `minutes` and `linked` are of every view, `used` of the `chosen` ones are in the solution.
    A stretch without links is an error and not a remark, because the panorama would be right but
    everything measured during that stretch would be wrong.
    """
    out = np.flatnonzero(~linked)
    stretches = np.split(out, np.flatnonzero(np.diff(out) > 1) + 1)
    longest = max(stretches, key=len)
    if used >= MIN_LINKED and len(longest) >= max(MOVED_VIEWS, MOVED_PART * len(linked)):
        first, last = minutes[longest[[0, -1]]]
        raise PanoramaError(
            "The camera was probably moved during the game, or something else was filmed: the "
            f"pictures from minute {first:.0f} to {last:.0f} do not fit the others. Leave that "
            "part out of the game's video"
        )
    if used < _fewest(chosen):
        raise PanoramaError(
            f"Only {used} of {chosen} pictures of this game fit together. The camera may have "
            "been moved during the game, or something else was filmed. The others are from minute "
            f"{minutes[out[0]]:.0f} to {minutes[out[-1]]:.0f}"
        )
    links = {
        "views": len(linked),
        "views_linked": int(linked.sum()),
        "unlinked_in_a_row": len(longest),
    }
    if len(out):
        links |= {
            "first_unlinked_min": float(minutes[out[0]]),
            "last_unlinked_min": float(minutes[out[-1]]),
        }
    return links


def _check(turning: Turning) -> None:
    """Raise PanoramaError unless the solution is one to build on."""
    if not turning.settled:
        raise PanoramaError(
            "The search for the camera's directions and zoom did not settle on an answer. This "
            "says nothing certain about the video, but it is most likely when the camera turns "
            "little or is zoomed in far"
        )
    f = turning.f
    if not np.median(turning.error_px) <= MAX_ERROR_PX:
        raise PanoramaError(
            "The pictures of this game do not fit together well enough. The camera has to stay in "
            "one place and only turn and zoom"
        )
    if _turned(turning.R) < MIN_TURN * 2 * np.arctan(WORK_SIZE[0] / 2 / np.median(f)):
        raise PanoramaError(
            "The camera hardly turns in this game, so its zoom and the field's shape cannot be "
            "told from the pictures. It has to follow the play from side to side"
        )
    if not _clear_zoom(turning).all():
        raise PanoramaError(
            "The camera's zoom cannot be told from the pictures of this game. That needs a camera "
            "that turns far enough from side to side, and a clear view of things that stay still"
        )
    width, height = WORK_SIZE
    corners = [[(x, y)] for x in (0, width - 1) for y in (0, height - 1)]
    if np.isnan(pixels_to_rays(corners, f, turning.centre, turning.lens)).any():
        raise PanoramaError(
            "The bend of the camera's lens cannot be told from the pictures of this game. That "
            "needs a clear view of things that stay still, also near the pictures' edges"
        )


def _turned(R: np.ndarray) -> float:
    """The largest angle between the directions of two pictures, in radians."""
    ahead = R[:, :, 2]
    return float(np.arccos(np.clip(ahead @ ahead.T, -1, 1).min()))


# Drawing


def _layout(turning: Turning, frames: list[int]) -> PanoMeta:
    """Turn the panorama level and make it just large enough for every frame."""
    # Rounded, so the last digits of the solution, which may differ from run to run, do not
    # change the picture and its id.
    R = np.round(_level(turning.R) @ turning.R, 7)
    f, centre = np.round(turning.f, 4), np.round(turning.centre, 3)
    lens = tuple(np.round(turning.lens, 6).tolist())
    step = round(FINER / float(np.median(f)), 8)
    meta = PanoMeta(
        yaw0=0,
        pitch0=0,
        step=step,
        width=1,
        height=1,
        lens=lens,
        frames=[
            PanoFrame(t=frames[k] / FPS, f=f[i], R=R[i].tolist(), centre=tuple(centre[i]))
            for i, k in enumerate(turning.pictures)
        ],
    )
    width, height = WORK_SIZE
    x, y = np.linspace(0, width - 1, 33), np.linspace(0, height - 1, 19)
    edge = [(u, v) for u in x for v in (0, height - 1)] + [
        (u, v) for v in y for u in (0, width - 1)
    ]
    rays = np.stack([meta.frame_to_ray(i, edge) for i in range(len(meta.frames))]).reshape(-1, 3)
    yaw, pitch = np.arctan2(rays[:, 0], rays[:, 2]), np.arcsin(np.clip(rays[:, 1], -1, 1))
    size = {
        "yaw0": round(float(yaw.min()), 6),
        "pitch0": round(float(pitch.min()), 6),
        "width": int(np.ptp(yaw) / step) + 1,
        "height": int(np.ptp(pitch) / step) + 1,
    }
    return meta.model_copy(update=size)


def _level(R: np.ndarray) -> np.ndarray:
    """The turn that puts the average view straight ahead and the axis of the pan upright."""
    down = R[:, :, 1].mean(axis=0)
    # The camera's x axis stays at right angles to the axis it pans around, however it tilts.
    spread, axes = np.linalg.eigh(R[:, :, 0].T @ R[:, :, 0] / len(R))
    if spread[1] > 0.02:  # it pans enough to tell
        down = axes[:, 0] * np.sign(axes[:, 0] @ down)
    ahead = R[:, :, 2].mean(axis=0)
    down = down / np.linalg.norm(down)
    ahead = ahead - down * (ahead @ down)
    ahead /= np.linalg.norm(ahead)
    return np.stack([np.cross(down, ahead), down, ahead])


def _render(
    pictures: list[np.ndarray], mask: np.ndarray, meta: PanoMeta, workers: int, report
) -> np.ndarray:
    """The median of all pictures that see each direction; black where none does."""
    rows = max(STACK_BYTES // (len(pictures) * meta.width * 3), 1)
    parts = [range(top, min(top + rows, meta.height)) for top in range(0, meta.height, rows)]
    return np.concatenate(
        [
            _render_rows(
                pictures, mask, meta, part, workers,
                lambda done, before=k: report((before * len(pictures) + done) // len(parts)),
            )
            for k, part in enumerate(parts)
        ]
    )  # fmt: skip


def _render_rows(pictures, mask, meta: PanoMeta, rows: range, workers: int, report) -> np.ndarray:
    xy = np.stack(np.meshgrid(np.arange(meta.width), np.array(rows)), axis=-1)
    rays = meta.pixel_to_ray(xy)
    count = len(pictures)
    # 255 where a picture sees nothing: sorted last, together with real white.
    stack = np.full((count, len(rows), meta.width, 3), 255, np.uint8)
    seen = np.zeros((len(rows), meta.width), np.int32)
    low, high = np.full(2, EDGE_PX), np.array(WORK_SIZE) - 1 - EDGE_PX

    def place(k: int) -> np.ndarray:
        with np.errstate(invalid="ignore"):
            at = meta.ray_to_frame(k, rays).astype(np.float32)
            inside = ((at >= low) & (at <= high)).all(axis=-1)
        at[~inside] = -10
        x, y = at[..., 0], at[..., 1]
        clear = cv2.remap(mask, x, y, cv2.INTER_NEAREST, borderValue=0) > 0
        stack[k][clear] = cv2.remap(pictures[k], x, y, cv2.INTER_LINEAR)[clear]
        return clear

    for first in range(0, count, workers):  # few at a time: each needs large arrays
        batch = range(first, min(first + workers, count))
        for clear in _each(place, batch, workers):
            seen += clear
        report(batch.stop)

    def middle(top: int) -> np.ndarray:
        strip = slice(top, top + STRIP)
        ordered = np.sort(stack[:, strip], axis=0)
        at = (np.maximum(seen[strip], 1) - 1) // 2
        return np.take_along_axis(ordered, at[None, ..., None], axis=0)[0]

    picture = np.concatenate(_each(middle, range(0, len(rows), STRIP), workers))
    picture[seen == 0] = 0
    return picture
