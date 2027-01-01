"""Pictures that show people what a step has made, drawn from its tables."""

from collections.abc import Callable
from pathlib import Path

import cv2
import numpy as np
import pandas as pd

from film_core.field import Field
from film_vision.decode import sample_frames

WIDTH = 960
# BGR
SIDE_COLOURS = {
    "us": (255, 150, 0),
    "us_gk": (255, 255, 0),
    "them": (0, 80, 255),
    "them_gk": (0, 210, 255),
    "official": (255, 0, 255),
}
OTHER = (170, 170, 170)
FOUND = (0, 255, 255)  # a box whose side is not known yet
GRASS, CHALK = (70, 120, 60), (225, 235, 225)

FAR = 20_000  # pixels; OpenCV cannot draw to a point much further outside
AROUND_M = 3.0
CELL_W, CELL_H, LABEL_H = 110, 150, 28
FONT = cv2.FONT_HERSHEY_SIMPLEX


def frames_at(
    video: Path,
    frames: list[int],
    draw: Callable[[int, np.ndarray, float], np.ndarray] | None = None,
    width: int = WIDTH,
) -> list[np.ndarray]:
    """These frames at a smaller size, each after `draw(frame, picture, scale)`.

    Frames past the end of the video are left out.
    """

    def handle(frame: int, image: np.ndarray) -> np.ndarray:
        scale = width / image.shape[1]
        size = width, round(image.shape[0] * scale)
        picture = cv2.resize(image, size, interpolation=cv2.INTER_AREA)
        return picture if draw is None else draw(frame, picture, scale)

    return sample_frames(video, frames, handle, workers=2)


def draw_boxes(
    picture: np.ndarray, boxes: pd.DataFrame, scale: float, sides: pd.Series | None = None
) -> np.ndarray:
    """The boxes of one frame, coloured by side if the sides are given. Changes the picture."""
    corners = np.round(boxes[["x1", "y1", "x2", "y2"]].to_numpy(float) * scale).astype(int)
    for i, (x1, y1, x2, y2) in enumerate(corners.tolist()):
        colour = FOUND if sides is None else SIDE_COLOURS.get(sides.iloc[i], OTHER)
        cv2.rectangle(picture, (x1, y1), (x2, y2), colour, 2)
    return picture


def draw_lines(
    picture: np.ndarray, lines: list[np.ndarray], colour: tuple[int, int, int], thickness: int = 2
) -> np.ndarray:
    """Lines through (n, 2) pixels, broken where a point is NaN or far away. Changes the picture."""
    for line in lines:
        for piece in _pieces(line):
            points = np.round(piece).astype(np.int32)
            cv2.polylines(picture, [points], False, colour, thickness, cv2.LINE_AA)
    return picture


def _pieces(line: np.ndarray) -> list[np.ndarray]:
    line = np.asarray(line, float).reshape(-1, 2)
    good = (np.abs(line) < FAR).all(axis=1)  # False for NaN
    cuts = np.flatnonzero(np.diff(good)) + 1
    return [piece for piece in np.split(line, cuts) if len(piece) and abs(piece[0]).max() < FAR]


def draw_map(
    field: Field,
    paths: list[tuple[np.ndarray, tuple[int, int, int], str]],
    width: int = WIDTH,
) -> np.ndarray:
    """The field from above, as the camera looks at it, with (n, 2) field metres as paths."""
    scale = width / (2 * (field.half_length + AROUND_M))
    height = round(2 * (field.half_width + AROUND_M) * scale)
    picture = np.full((height, width, 3), GRASS, np.uint8)

    def pixels(metres) -> np.ndarray:
        return np.asarray(metres, float).reshape(-1, 2) * (scale, -scale) + (width / 2, height / 2)

    draw_lines(picture, [pixels(line) for line in _chalk(field)], CHALK)
    for metres, colour, _ in paths:
        draw_lines(picture, [pixels(metres)], colour, 3)
    for metres, colour, label in paths:  # over every path
        line = pixels(metres)
        seen = line[np.isfinite(line).all(axis=1)]
        if len(seen) and label:
            _write(picture, label, seen[-1], colour)
    return picture


def _chalk(field: Field) -> list[np.ndarray]:
    x, y, boxes = field.half_length, field.half_width, field.boxes
    round_ = np.linspace(0, 2 * np.pi, 60)
    lines = [
        [(-x, -y), (x, -y), (x, y), (-x, y), (-x, -y)],
        [(0, -y), (0, y)],
        boxes.circle_r * np.c_[np.cos(round_), np.sin(round_)],
    ]
    for end in (-1, 1):
        for wide, deep in (
            (boxes.penalty_w, boxes.penalty_d),
            (boxes.goal_area_w, boxes.goal_area_d),
        ):
            inner = end * (x - deep)
            lines.append(
                [(end * x, -wide / 2), (inner, -wide / 2), (inner, wide / 2), (end * x, wide / 2)]
            )
    return [np.asarray(line, float) for line in lines]


def _write(picture: np.ndarray, text: str, at: np.ndarray, colour: tuple[int, int, int]) -> None:
    """Beside the point, but always inside the picture."""
    (wide, high), below = cv2.getTextSize(text, FONT, 0.7, 2)
    x = int(np.clip(at[0] + 8, 2, max(2, picture.shape[1] - wide - 4)))
    y = int(np.clip(at[1] - 8, high + 2, picture.shape[0] - below - 2))
    cv2.putText(picture, text, (x, y), FONT, 0.7, (0, 0, 0), 5, cv2.LINE_AA)
    cv2.putText(picture, text, (x, y), FONT, 0.7, colour, 2, cv2.LINE_AA)


def draw_shirts(shirts: list[tuple[str, np.ndarray]], columns: int = 8) -> np.ndarray:
    """A sheet of small pictures, each over its label."""
    columns = max(1, min(columns, len(shirts)))
    rows = max(1, -(-len(shirts) // columns))
    sheet = np.full((rows * (CELL_H + LABEL_H), columns * CELL_W, 3), 255, np.uint8)
    for i, (label, shirt) in enumerate(shirts):
        top, left = (i // columns) * (CELL_H + LABEL_H), (i % columns) * CELL_W
        if shirt.size:
            share = min((CELL_W - 6) / shirt.shape[1], (CELL_H - 6) / shirt.shape[0])
            size = [max(1, round(side * share)) for side in (shirt.shape[1], shirt.shape[0])]
            small = cv2.resize(shirt, size, interpolation=cv2.INTER_CUBIC)
            x, y = left + (CELL_W - size[0]) // 2, top + (CELL_H - size[1]) // 2
            sheet[y : y + size[1], x : x + size[0]] = small
        wide = cv2.getTextSize(label, FONT, 0.5, 1)[0][0]
        at = left + max(2, (CELL_W - wide) // 2), top + CELL_H + 18
        cv2.putText(sheet, label, at, FONT, 0.5, (0, 0, 0), 1, cv2.LINE_AA)
    return sheet
