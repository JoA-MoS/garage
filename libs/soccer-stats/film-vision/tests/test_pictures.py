from itertools import pairwise

import cv2
import numpy as np
import pytest

from film_core.field_fit import FieldFit, PanoMeta
from film_core.settings import FieldSettings
from film_vision.pictures import (
    draw_check,
    draw_groups,
    read_picture,
    sample_line_colour,
    write_picture,
)

PANO = PanoMeta(yaw0=-1.5, pitch0=-0.4, step=0.0015, width=2000, height=900, frames=[])
FIT = FieldFit(
    np.array([0.0, -30, 4]), np.array([[1.0, 0, 0], [0, 0, -1], [0, 1, 0]]), {"spot": 0.1}
)
GREEN, YELLOW, WHITE = (60, 130, 70), (40, 190, 230), (235, 235, 235)  # BGR


def settings(**changes):
    values = {"length_m": 72, "width_m": 48, "snap_lines": ["touchlines", "goal_lines"]}
    return FieldSettings(**values | changes)


def painted(colour, shift=0, noise=6):
    """Grass with the outline of the field, drawn point by point."""
    picture = np.full((PANO.height, PANO.width, 3), GREEN, np.uint8)
    corners = [(-36, -24), (36, -24), (36, 24), (-36, 24), (-36, -24)]
    for (x1, y1), (x2, y2) in pairwise(corners):
        s = np.linspace(0, 1, 3000)[:, None]
        ground = np.c_[np.array([x1, y1]) * (1 - s) + np.array([x2, y2]) * s, np.zeros(3000)]
        at = PANO.ray_to_pixel((ground - FIT.camera_m) @ FIT.R_world_to_pano.T)
        cv2.polylines(picture, [np.round(at + shift).astype(np.int32)], False, colour, 5)
    grain = np.random.default_rng(0).integers(-noise, noise + 1, picture.shape)
    return np.clip(picture + grain, 0, 255).astype(np.uint8)


def test_yellow_lines():
    colour = sample_line_colour(painted(YELLOW), PANO, FIT, settings())
    assert 18 <= colour.hue[0] < 24 < colour.hue[1] <= 38
    assert colour.sat[0] > 100
    assert colour.val[0] > 150


def test_white_lines():
    colour = sample_line_colour(painted(WHITE), PANO, FIT, settings())
    assert colour.sat[1] < 60
    assert colour.val[0] > 150


def test_no_guess_without_paint_where_the_lines_should_be():
    assert sample_line_colour(painted(GREEN), PANO, FIT, settings()) is None
    assert sample_line_colour(painted(YELLOW, shift=60), PANO, FIT, settings()) is None
    assert sample_line_colour(painted(YELLOW), PANO, FIT, settings(snap_lines=[])) is None


def test_the_check_picture_shows_lines_and_marks():
    grass = painted(GREEN)
    marks = {"spot": {"x": 1000, "y": 356}, "c_fl": {"x": 9999, "y": 0}}
    only_marks = draw_check(grass, PANO, settings(marks=marks))
    changed = np.argwhere((only_marks != grass).any(axis=-1))
    assert 0 < len(changed) < 3000
    assert np.abs(changed - [356, 1000]).max() < 90
    both = draw_check(grass, PANO, settings(marks=marks), FIT)
    at = PANO.ray_to_pixel(FIT.R_world_to_pano @ ([36.0, -24, 0] - FIT.camera_m))
    x, y = np.round(at).astype(int)
    assert (both[y - 2 : y + 3, x - 2 : x + 3] == (255, 0, 255)).all(axis=-1).any()


def test_pictures_are_written_and_read(tmp_path):
    picture = painted(WHITE, noise=0)
    write_picture(tmp_path / "a.png", picture)
    write_picture(tmp_path / "a.jpg", picture)
    assert np.array_equal(read_picture(tmp_path / "a.png"), picture)
    assert np.abs(read_picture(tmp_path / "a.jpg").astype(int) - picture).mean() < 3
    (tmp_path / "b.jpg").write_text("no picture")
    with pytest.raises(ValueError, match="not a picture"):
        read_picture(tmp_path / "b.jpg")


@pytest.mark.parametrize("yaw0", [-1.5, 2.0])
def test_a_field_behind_the_seam_is_not_drawn_across_the_picture(yaw0):
    pano = PANO.model_copy(update={"yaw0": yaw0})
    draw_check(np.zeros((900, 2000, 3), np.uint8), pano, settings(), FIT)


def test_groups_are_drawn_one_below_the_other():
    small, wide = np.zeros((50, 25, 3), np.uint8), np.zeros((40, 80, 3), np.uint8)
    sheet = draw_groups([("Group 0", [small]), ("Group 1", [wide, wide])])
    assert sheet.shape[0] == 2 * (200 + 40)
    assert sheet.shape[1] > 2 * 400
    assert (sheet[-1, -1] == 255).all() and (sheet[100, -1] == 255).all()
    assert (sheet[100, 50] == 0).all()
