"""Pictures for the coach, and what can be read from the panorama once the field is known."""

from pathlib import Path

import cv2
import numpy as np

from film_core.field import Field
from film_core.field_fit import FieldFit, PanoMeta
from film_core.settings import FieldSettings, LineColour, Mark

JPEG_QUALITY = 92
LINE = (255, 0, 255)  # BGR; no field is painted in it
MARK = (0, 0, 255)

NEAR_LINE_PX = 4
AROUND_PX = 61  # the colour around a line is the median of a square this large
LEAST_CONTRAST = 20  # with that colour, as a distance in OpenCV's 8-bit Lab
FEWEST_PIXELS = 300
LEAST_SHARE = 0.05  # of the pixels beside the fitted lines
HUE_SLACK, SLACK = 4, 30

PERSON_PX, LABEL_PX, GAP_PX = 200, 40, 6  # on the sheet of colour groups


def write_picture(path: Path, picture: np.ndarray) -> None:
    """As a PNG or JPEG, by the name's ending. Raises an OSError, unlike OpenCV, if it cannot."""
    _, data = cv2.imencode(path.suffix, picture, [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
    path.write_bytes(data.tobytes())


def read_picture(path: Path) -> np.ndarray:
    """BGR."""
    picture = cv2.imdecode(np.frombuffer(path.read_bytes(), np.uint8), cv2.IMREAD_COLOR)
    if picture is None:
        raise ValueError("the file is not a picture")
    return picture


def read_mask(path: Path) -> np.ndarray:
    """A picture of one channel, such as `find_overlay`'s mask."""
    return cv2.cvtColor(read_picture(path), cv2.COLOR_BGR2GRAY)


def draw_groups(rows: list[tuple[str, list[np.ndarray]]]) -> np.ndarray:
    """One row for each group of people: its label, then its pictures at one height.

    The film page cuts the sheet into its rows, so all of them are equally high.
    """
    lines = []
    for label, pictures in rows:
        width = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.8, 2)[0][0] + 2 * GAP_PX
        title = np.full((LABEL_PX, width, 3), 255, np.uint8)
        at = GAP_PX, LABEL_PX - 12
        cv2.putText(title, label, at, cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 2, cv2.LINE_AA)
        gap = np.full((PERSON_PX, GAP_PX, 3), 255, np.uint8)
        people = [gap]
        for picture in pictures:
            wide = max(1, round(picture.shape[1] * PERSON_PX / picture.shape[0]))
            people += [cv2.resize(picture, (wide, PERSON_PX), interpolation=cv2.INTER_CUBIC), gap]
        lines += [title, np.hstack(people)]
    width = max((line.shape[1] for line in lines), default=1)
    white = (255, 255, 255)
    return np.vstack(
        [
            cv2.copyMakeBorder(
                line, 0, 0, 0, width - line.shape[1], cv2.BORDER_CONSTANT, value=white
            )
            for line in lines
        ]
        or [np.full((1, 1, 3), 255, np.uint8)]
    )


def draw_check(
    panorama: np.ndarray, pano: PanoMeta, settings: FieldSettings, fit: FieldFit | None = None
) -> np.ndarray:
    """The panorama with the marks, and with the field's lines where the fit puts them."""
    picture = panorama.copy()
    if fit is not None:
        kinds = dict.fromkeys(["touchlines", "goal_lines", "halfway", *settings.snap_lines])
        _draw_lines(picture, pano, fit, Field.of(settings), list(kinds), LINE, 2)
    for name, mark in settings.marks.items():
        _draw_mark(picture, name, mark)
    return picture


def _draw_mark(picture: np.ndarray, name: str, mark: Mark) -> None:
    height, width = picture.shape[:2]
    if not (0 <= mark.x <= width and 0 <= mark.y <= height):
        return
    at = round(mark.x), round(mark.y)
    cv2.circle(picture, at, 8, MARK, 2, cv2.LINE_AA)
    beside = min(at[0] + 12, width - 60), max(at[1] - 8, 16)
    cv2.putText(picture, name, beside, cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0), 4, cv2.LINE_AA)
    cv2.putText(picture, name, beside, cv2.FONT_HERSHEY_SIMPLEX, 0.6, MARK, 1, cv2.LINE_AA)


def _draw_lines(
    canvas: np.ndarray, pano: PanoMeta, fit: FieldFit, field: Field, kinds, colour, thickness: int
) -> None:
    points = field.line_points(kinds)
    starts, ends = points[:-1], points[1:]
    on_one_line = np.linalg.norm(ends - starts, axis=1) < 1.0  # else the jump to the next line
    share = np.linspace(0, 1, 9)[:, None, None]  # a straight line is a curve in the panorama
    pieces = (starts * (1 - share) + ends * share)[:, on_one_line].swapaxes(0, 1)
    ground = np.concatenate([pieces, np.zeros((*pieces.shape[:2], 1))], axis=-1)
    at = pano.ray_to_pixel((ground - fit.camera_m) @ fit.R_world_to_pano.T)
    whole = np.abs(np.diff(at[..., 0], axis=1)).max(axis=1) < pano.width / 4  # not cut in two
    lines = np.round(np.clip(at[whole], -1e4, 1e4)).astype(np.int32)
    cv2.polylines(canvas, list(lines), False, colour, thickness, cv2.LINE_AA if colour else 8)


def sample_line_colour(
    panorama: np.ndarray, pano: PanoMeta, fit: FieldFit, settings: FieldSettings
) -> LineColour | None:
    """The colour of the painted `snap_lines`, or None if there is hardly any paint there.

    Looks within a few pixels of the fitted lines, at what is brighter or more colourful than its
    surroundings and clearly another colour. The range holds 90% of it with some slack for light
    and shadow. A red whose hue passes 179 gives a range of nearly all hues, as LineColour cannot
    wrap around.
    """
    beside = np.zeros(panorama.shape[:2], np.uint8)
    field = Field.of(settings)
    _draw_lines(beside, pano, fit, field, settings.snap_lines, 255, 2 * NEAR_LINE_PX + 1)
    near = beside > 0
    if np.count_nonzero(near) < FEWEST_PIXELS:
        return None
    around = cv2.medianBlur(panorama, AROUND_PX)
    lab, lab_around = (cv2.cvtColor(p, cv2.COLOR_BGR2LAB)[near] for p in (panorama, around))
    hsv, hsv_around = (cv2.cvtColor(p, cv2.COLOR_BGR2HSV)[near] for p in (panorama, around))
    contrast = np.linalg.norm(lab.astype(float) - lab_around, axis=1)
    contrast = np.minimum(contrast, 255).astype(np.uint8)
    # The pixels are of two kinds, paint and grass; Otsu's threshold is the best cut between them.
    cut, _ = cv2.threshold(contrast, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    more = (hsv[:, 1:] > hsv_around[:, 1:]).any(axis=1)
    paint = hsv[(contrast > max(cut, LEAST_CONTRAST)) & more]
    if len(paint) < max(FEWEST_PIXELS, LEAST_SHARE * len(hsv)):
        return None
    low, high = np.percentile(paint, [5, 95], axis=0)
    slack = np.array([HUE_SLACK, SLACK, SLACK])
    low = np.maximum(np.floor(low) - slack, 0).astype(int).tolist()
    high = np.minimum(np.ceil(high) + [HUE_SLACK, 0, 0], [179, 255, 255]).astype(int).tolist()
    return LineColour(hue=(low[0], high[0]), sat=(low[1], high[1]), val=(low[2], high[2]))
