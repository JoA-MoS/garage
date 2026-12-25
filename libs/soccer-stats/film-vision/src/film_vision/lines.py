"""Finding the painted lines of the field in a video picture."""

import cv2
import numpy as np

from film_core.field import FieldLines
from film_core.settings import LineColour
from film_core.view_fit import Paint, View, lines_in_view

WHITE_SAT = 60  # paint that is never more colourful than this is white
WHITER = 25  # white paint is this much brighter than what is within TOPHAT_PX of it
TOPHAT_PX = 9

LONG_PX = 25  # a near line, a curve or the corner of a box fills little of its rectangle
MOST_FILLED = 0.35
DASH_PX, DASH_STRETCH = 8, 3  # a far line may come in short pieces, all of them stretched

STEP_PX = 0.25
AGREE_PX = 1.2  # between neighbours on a line
LEAST_PX = 3.0  # the search never looks less far than this
MOST_PX = 14.0
PX_PER_M = 1.8  # where a metre is smaller, other paint beside the line cannot be told apart


def line_paint(img: np.ndarray, colour: LineColour, mask: np.ndarray) -> np.ndarray:
    """1 where a 960x540 BGR picture shows line paint of this colour, else 0 (uint8).

    `mask` is `find_overlay`'s: nothing is paint where it is 0.
    """
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    low, high = np.array([colour.hue, colour.sat, colour.val], float).T
    paint = cv2.inRange(hsv, low, high) // 255
    if colour.sat[1] < WHITE_SAT:
        # Sky, walls and bright grass are just as white, but not brighter than what is around.
        around = np.ones((TOPHAT_PX, TOPHAT_PX), np.uint8)
        paint[cv2.morphologyEx(hsv[..., 2], cv2.MORPH_TOPHAT, around) <= WHITER] = 0
        paint[mask == 0] = 0
        return paint
    paint[mask == 0] = 0
    return _line_shapes(paint)


def _line_shapes(paint: np.ndarray) -> np.ndarray:
    """Only long thin shapes; compact ones are shirts of the same colour, or leaves."""
    paint = cv2.morphologyEx(paint, cv2.MORPH_CLOSE, np.ones((1, 5), np.uint8))
    _, labels, stats, _ = cv2.connectedComponentsWithStats(paint, connectivity=8)
    width, height, area = stats[:, 2], stats[:, 3], stats[:, 4]
    longer, shorter = np.maximum(width, height), np.minimum(width, height)
    thin = (longer >= LONG_PX) & (area < MOST_FILLED * width * height)
    stretched = (longer >= DASH_PX) & (longer >= DASH_STRETCH * shorter)
    keep = thin | stretched
    keep[0] = False
    return keep[labels].astype(np.uint8)


def line_distance(img: np.ndarray, colour: LineColour, mask: np.ndarray) -> np.ndarray:
    """Pixels from every pixel of a 960x540 picture to the nearest line paint (float32)."""
    return cv2.distanceTransform(1 - line_paint(img, colour, mask), cv2.DIST_L2, 5)


def see_paint(
    distance: np.ndarray, lines: FieldLines, view: View, camera: np.ndarray, lens, reach_m: float
) -> Paint:
    """The paint beside each point where `view` should show the field's lines.

    `distance` is `line_distance`'s. The paint is looked for up to `reach_m` metres to each side
    on the ground. A point is left out if there is none, or if its neighbours on the line see it
    somewhere else, which is then a shirt or another line.
    """
    size = distance.shape[1], distance.shape[0]
    expected = lines_in_view(lines, view, camera, lens, size)
    steps = np.arange(-MOST_PX, MOST_PX + STEP_PX / 2, STEP_PX)
    xy = (expected.at[:, None] + expected.across[:, None] * steps[None, :, None]).astype(np.float32)
    on = np.zeros(xy.shape[:2], bool)
    if len(xy):
        near = cv2.remap(distance, xy[..., 0], xy[..., 1], cv2.INTER_LINEAR, borderValue=MOST_PX)
        on = near < 0.5
    off = _middle_of_nearest_run(on, steps)
    off[np.abs(off) > np.clip(reach_m * expected.px_per_m, LEAST_PX, MOST_PX)] = np.nan
    off[expected.px_per_m < PX_PER_M] = np.nan

    everywhere = np.full(len(lines.points), np.nan)
    everywhere[expected.number] = off
    agreeing = np.zeros(len(everywhere), int)
    for shift in (1, 2):
        same = lines.number[shift:] == lines.number[:-shift]
        close = same & (np.abs(everywhere[shift:] - everywhere[:-shift]) < AGREE_PX)
        agreeing[shift:] += close
        agreeing[:-shift] += close
    good = np.isfinite(off) & (agreeing[expected.number] >= 2)
    number = expected.number[good]
    return Paint(
        lines.points[number], lines.along[number], lines.number[number],
        expected.at[good], expected.across[good], off[good],
    )  # fmt: skip


def visible_points(
    lines: FieldLines, view: View, camera: np.ndarray, lens, mask: np.ndarray
) -> int:
    """How many points of the lines `see_paint` could find paint for if the view is right.

    That leaves out what is under the overlay and what is too far away. Players in front of a
    line and worn paint are not known, so even a perfect view does not find all of them.
    """
    expected = lines_in_view(lines, view, camera, lens, mask.shape[::-1])
    x, y = np.round(expected.at).astype(int).T
    return int(((mask[y, x] > 0) & (expected.px_per_m >= PX_PER_M)).sum())


def _middle_of_nearest_run(on: np.ndarray, steps: np.ndarray) -> np.ndarray:
    """In each row the middle of the run of True nearest to step 0; NaN if none, or if it is cut."""
    middle = np.full(len(on), np.nan)
    nearest = np.where(on, np.abs(steps), np.inf).argmin(axis=1)
    for row in np.flatnonzero(on.any(axis=1)):
        off = np.flatnonzero(~on[row])
        after = np.searchsorted(off, nearest[row])
        if after == 0 or after == len(off):
            continue  # the run touches an end of the row
        low, high = off[after - 1] + 1, off[after] - 1
        middle[row] = (steps[low] + steps[high]) / 2
    return middle
