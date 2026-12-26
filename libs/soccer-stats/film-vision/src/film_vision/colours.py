"""What people wear: the colours of shirt and socks, read from the boxes `find_people` made."""

import threading
from collections.abc import Callable
from pathlib import Path

import cv2
import numpy as np
import pandas as pd

from film_core.schema import COLOURS, DET, HUES
from film_vision.decode import sample_frames

# Parts of a box, as shares of its width and height: left, top, right, bottom.
SHIRT = (0.25, 0.18, 0.75, 0.50)
SOCKS = (0.10, 0.72, 0.90, 0.93)
AROUND = (-0.25, -0.08, 1.25, 1.08)
BESIDE = 0.4  # of the box's width is looked at on both sides for the ground's colour
FEWEST_PIXELS = 6
SOCK_HEIGHT = 50  # a smaller box has too few pixels of sock
FEET_MARGIN = 10  # a box that ends this close to the picture's edge may be cut off
GROUND_AB, GROUND_L = 10, 45  # how far a pixel of the ground may be from its usual colour
DARK, PALE, BRIGHT = 60, 50, 170  # OpenCV value, saturation and value

CORNERS = ["x1", "y1", "x2", "y2"]


def sample_colours(
    video: Path,
    people: pd.DataFrame,
    every: int = 10,
    workers: int = 8,
    on_progress: Callable[[int, int], None] | None = None,
) -> pd.DataFrame:
    """The colours of everybody in every `every`-th frame (the columns of `schema.COLOURS`).

    Shirts and socks are median colours in OpenCV's 8-bit Lab, without the pixels that look like
    the ground beside the person. The shares say how much of the shirt has each hue, or is dark,
    light or grey; they add up to 1. `sock_ok` is false, and the socks are missing, where too
    little of them is seen. Boxes without a readable shirt are left out.
    """
    wanted = people[people.frame % every == 0].sort_values(["frame", DET])
    by_frame = {
        frame: (rows[DET].to_numpy(), rows.track_id.to_numpy(), rows[CORNERS].to_numpy())
        for frame, rows in wanted.groupby("frame")
    }
    done = 0
    # Reading is many small steps in Python. Threads that take turns at every one of them lose
    # more time than the reading takes; the decoding beside it needs no turn.
    one_at_a_time = threading.Lock()

    def read(frame: int, image: np.ndarray) -> list[tuple]:
        nonlocal done
        dets, tracks, boxes = by_frame[frame]
        with one_at_a_time:
            found = _read_people(image, boxes)
            done += 1
        if on_progress is not None:
            on_progress(done, len(by_frame))
        return [
            (det, frame, track, *colours)
            for det, track, colours in zip(dets, tracks, found, strict=True)
            if colours is not None
        ]

    rows = [row for part in sample_frames(video, by_frame, read, workers) for row in part]
    return pd.DataFrame(rows, columns=list(COLOURS)).astype(COLOURS)


def cut_out(
    video: Path, people: pd.DataFrame, dets: list[int], workers: int = 8
) -> dict[int, np.ndarray]:
    """A picture of each of the boxes, with a little of what is around it."""
    rows = people[people[DET].isin(dets)]
    by_frame = {
        int(frame): list(zip(some[DET], some[CORNERS].to_numpy(), strict=True))
        for frame, some in rows.groupby("frame")
    }

    def cut(frame: int, image: np.ndarray) -> dict[int, np.ndarray]:
        return {int(det): _part(image, box, AROUND).copy() for det, box in by_frame[frame]}

    found = {}
    for part in sample_frames(video, by_frame, cut, workers):
        found |= part
    return found


def _part(image: np.ndarray, box: np.ndarray, part: tuple[float, float, float, float]):
    x1, y1, x2, y2 = box
    width, height = x2 - x1, y2 - y1
    left, top = max(0, int(x1 + part[0] * width)), max(0, int(y1 + part[1] * height))
    right, bottom = max(0, int(x1 + part[2] * width)), max(0, int(y1 + part[3] * height))
    return image[top:bottom, left:right]


def _lab(pixels: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(pixels.reshape(-1, 1, 3), cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(float)


def _ground(image: np.ndarray, boxes: np.ndarray) -> np.ndarray:
    """The colour of the ground beside each box's lower half (Lab)."""
    colours = np.full((len(boxes), 3), np.nan)
    for i, box in enumerate(boxes):
        sides = [
            _part(image, box, (-BESIDE, 0.5, 0, 1)),
            _part(image, box, (1, 0.5, 1 + BESIDE, 1)),
        ]
        pixels = np.concatenate([side.reshape(-1, 3) for side in sides])
        if len(pixels) >= FEWEST_PIXELS:
            colours[i] = np.median(_lab(pixels), axis=0)
    if np.isnan(colours).all():
        return colours
    # Somebody close by may fill the space beside a box: then what the others stand on counts.
    usual = np.nanmedian(colours, axis=0)
    odd = ~(np.linalg.norm(colours[:, 1:] - usual[1:], axis=1) <= GROUND_AB)
    colours[odd] = usual
    return colours


def _without_ground(pixels: np.ndarray, ground: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The pixels that are not ground, as BGR and Lab."""
    pixels = pixels.reshape(-1, 3)
    if not len(pixels):
        return pixels, pixels.astype(float)
    lab = _lab(pixels)
    is_ground = (np.linalg.norm(lab[:, 1:] - ground[1:], axis=1) < GROUND_AB) & (
        np.abs(lab[:, 0] - ground[0]) < GROUND_L
    )
    return pixels[~is_ground], lab[~is_ground]


def _shares(pixels: np.ndarray) -> np.ndarray:
    """How much of the pixels is of each hue, dark, light and grey."""
    hsv = cv2.cvtColor(pixels.reshape(-1, 1, 3), cv2.COLOR_BGR2HSV).reshape(-1, 3).astype(float)
    hue, saturation, value = hsv.T
    dark = value < DARK
    pale = ~dark & (saturation < PALE)
    light = pale & (value >= BRIGHT)
    coloured = ~dark & ~pale
    # A hue between two bins counts for both, so a small change never moves a whole shirt.
    place = hue[coloured] / 180 * HUES
    low = place.astype(int)
    part = place - low
    hues = np.bincount(low % HUES, 1 - part, HUES) + np.bincount((low + 1) % HUES, part, HUES)
    return np.array([*hues, dark.sum(), light.sum(), (pale & ~light).sum()]) / len(pixels)


def _read_people(image: np.ndarray, boxes: np.ndarray) -> list[tuple | None]:
    found = []
    for box, ground in zip(boxes, _ground(image, boxes), strict=True):
        shirt = _part(image, box, SHIRT)
        kept, lab = _without_ground(shirt, ground)
        if len(kept) < FEWEST_PIXELS:  # a shirt of the ground's own colour
            kept = shirt.reshape(-1, 3)
            if len(kept) < FEWEST_PIXELS:
                found.append(None)
                continue
            lab = _lab(kept)
        socks = np.full(3, np.nan)
        if box[3] - box[1] >= SOCK_HEIGHT and box[3] < image.shape[0] - FEET_MARGIN:
            _, sock_lab = _without_ground(_part(image, box, SOCKS), ground)
            if len(sock_lab) >= 2 * FEWEST_PIXELS:
                socks = np.median(sock_lab, axis=0)
        found.append((*np.median(lab, axis=0), *socks, not np.isnan(socks[0]), *_shares(kept)))
    return found
