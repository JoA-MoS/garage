"""Finding graphics burned into the video: scoreboard, clock, logo."""

import cv2
import numpy as np

VIEWS = 80  # most different views compared
MIN_VIEWS = 8
NEW_VIEW = 0.15  # how different a view must be, as a part of the largest difference
STEADY_EDGE = 5.0  # grey levels a pixel; edges of the scene cancel out as the camera turns
STEADY_PART = 0.7  # of the slope usually seen at a pixel, or it is chance
SPECK_PX = 10
CLOSE_PX = 9
MIN_AREA_PX = 400
GROW_PX = 6
MAX_COVER = 0.15  # of the picture


class OverlayError(ValueError):
    """The graphics cannot be told from the scene. The message is written for people."""


def find_overlay(frames: list[np.ndarray]) -> np.ndarray:
    """A mask of the frames' size (uint8): 0 where graphics are burned in, 255 elsewhere.

    Looks for edges that stay in place while the camera turns. Brightness that stays would not
    do: plain grass and grey sky look the same in every view. Text that changes, such as a clock,
    still has steady edges around it, and the middle of a panel lies between its edges.

    Later steps ignore everything under the mask, so one that swallows the field does more harm
    than a missed logo. Too large a mask means the camera did not turn enough, and then no part of
    it can be trusted: that is an OverlayError, not a smaller guess.
    """
    views = _different_views(frames)
    if len(views) < MIN_VIEWS:
        raise OverlayError("The camera hardly moves in this video, so graphics cannot be found")
    grey = [cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) for frame in views]
    # A Sobel filter's weights add up to 8 for a slope of 1.
    right, down = (
        np.stack([cv2.Sobel(g, cv2.CV_16S, *axis) for g in grey]) / np.float32(8)
        for axis in ((1, 0), (0, 1))
    )
    lasting = np.hypot(np.median(right, axis=0), np.median(down, axis=0))
    usual = np.median(np.hypot(right, down), axis=0)
    steady = ((lasting > STEADY_EDGE) & (lasting > STEADY_PART * usual)).astype(np.uint8)
    steady = _closed(_without_specks(steady))
    mask = np.zeros_like(steady)
    contours, _ = cv2.findContours(steady, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    for contour in contours:
        # The whole rectangle: the middle of a panel is plain, and one in the picture's corner
        # shows only two of its sides.
        x, y, width, height = cv2.boundingRect(contour)
        if width * height >= MIN_AREA_PX:
            mask[y : y + height, x : x + width] = 1
    mask = cv2.dilate(mask, _square(2 * GROW_PX + 1))
    if mask.mean() > MAX_COVER:
        raise OverlayError(
            f"Graphics seem to cover {mask.mean():.0%} of the picture. The camera probably does "
            "not turn enough in this video to tell them from the field"
        )
    return np.where(mask > 0, 0, 255).astype(np.uint8)


def _different_views(frames: list[np.ndarray]) -> list[np.ndarray]:
    """Up to VIEWS frames that differ most, so a long still stretch counts as one view."""
    small = np.stack(
        [cv2.resize(f, (64, 36), interpolation=cv2.INTER_AREA).ravel() for f in frames]
    ).astype(np.float32)
    away = np.stack([np.abs(small - one).mean(axis=1) for one in small])
    chosen = [0]
    nearest = away[0].copy()
    while len(chosen) < min(VIEWS, len(frames)):
        new = int(nearest.argmax())
        if nearest[new] <= NEW_VIEW * away.max():
            break
        chosen.append(new)
        nearest = np.minimum(nearest, away[new])
    return [frames[i] for i in sorted(chosen)]


def _without_specks(image: np.ndarray) -> np.ndarray:
    _, labels, stats, _ = cv2.connectedComponentsWithStats(image, connectivity=8)
    large = stats[:, cv2.CC_STAT_AREA] >= SPECK_PX
    large[0] = False
    return large[labels].astype(np.uint8)


def _closed(image: np.ndarray) -> np.ndarray:
    # With a border, or closing would join everything near the picture's edge to it.
    framed = cv2.copyMakeBorder(image, *[CLOSE_PX] * 4, cv2.BORDER_CONSTANT, value=0)
    framed = cv2.morphologyEx(framed, cv2.MORPH_CLOSE, _square(CLOSE_PX))
    return framed[CLOSE_PX:-CLOSE_PX, CLOSE_PX:-CLOSE_PX].copy()


def _square(size: int) -> np.ndarray:
    return np.ones((size, size), np.uint8)
