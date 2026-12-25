import cv2
import numpy as np
import pytest

from film_core.field import FieldLines
from film_core.settings import LineColour
from film_core.view_fit import View
from film_vision.lines import line_distance, line_paint, see_paint, visible_points

YELLOW = LineColour(hue=(18, 38), sat=(91, 255), val=(111, 255))
WHITE = LineColour(hue=(0, 179), sat=(0, 59), val=(141, 255))
GRASS, YELLOW_BGR, WHITE_BGR = (60, 130, 70), (40, 190, 230), (225, 225, 225)
CLEAR = np.full((540, 960), 255, np.uint8)


def grass():
    noise = np.random.default_rng(0).integers(-12, 13, (540, 960, 1))
    return np.clip(np.full((540, 960, 3), GRASS) + noise, 0, 255).astype(np.uint8)


def with_line(paint, thickness=4):
    return cv2.line(grass(), (100, 300), (860, 360), paint, thickness, cv2.LINE_AA)


@pytest.mark.parametrize(("colour", "paint"), [(YELLOW, YELLOW_BGR), (WHITE, WHITE_BGR)])
def test_distance_is_zero_on_a_line_and_grows_beside_it(colour, paint):
    distance = line_distance(with_line(paint), colour, CLEAR)
    assert distance.shape == (540, 960)
    assert distance[330, 480] == 0
    assert distance[320, 480] > 5
    assert distance[340, 480] > 5


@pytest.mark.parametrize(("colour", "paint"), [(YELLOW, WHITE_BGR), (WHITE, YELLOW_BGR)])
def test_a_line_of_another_colour_does_not_count(colour, paint):
    assert not line_paint(with_line(paint), colour, CLEAR).any()


def test_a_yellow_shirt_is_not_a_line():
    picture = with_line(YELLOW_BGR)
    cv2.rectangle(picture, (400, 150), (425, 195), YELLOW_BGR, -1)
    distance = line_distance(picture, YELLOW, CLEAR)
    assert distance[170, 412] > 100
    assert distance[330, 480] == 0


def test_a_white_wall_is_not_a_line():
    picture = with_line(WHITE_BGR)
    cv2.rectangle(picture, (400, 100), (600, 200), WHITE_BGR, -1)
    assert line_distance(picture, WHITE, CLEAR)[150, 500] > 40


def test_nothing_under_the_mask_is_paint():
    mask = CLEAR.copy()
    mask[:, 400:] = 0
    paint = line_paint(with_line(YELLOW_BGR), YELLOW, mask)
    assert paint[:, :400].any()
    assert not paint[:, 400:].any()


# A camera 4 m above the ground that looks along +Y, a little down.
CAMERA = np.array([0.0, -30, 4])
TILT = np.radians(12)
VIEW = View(
    np.array(
        [[1, 0, 0], [0, -np.sin(TILT), -np.cos(TILT)], [0, np.cos(TILT), -np.sin(TILT)]], float
    ),
    600.0,
    np.array([480.0, 270.0]),
)
NO_BEND = (0.0, 0.0)


def across_the_view(y=-15.0):
    x = np.arange(-8, 8.1, 0.5)
    along = np.tile([1.0, 0], (len(x), 1))
    return FieldLines(np.c_[x, np.full(len(x), y)], along, np.zeros(len(x), int))


def painted(y):
    ends = np.array([[-20.0, y, 0], [20, y, 0]]) - CAMERA
    a, b = np.round(VIEW.pixels(ends, NO_BEND)).astype(int).tolist()
    return cv2.line(grass(), a, b, YELLOW_BGR, 5, cv2.LINE_AA)


def test_paint_is_seen_where_it_is():
    lines = across_the_view()
    distance = line_distance(painted(-14.8), YELLOW, CLEAR)
    paint = see_paint(distance, lines, VIEW, CAMERA, NO_BEND, 1.0)
    assert len(paint.off) == len(lines.points)
    at = paint.at + paint.across * paint.off[:, None]
    want = VIEW.pixels(np.array([0, -14.8, 0]) - CAMERA, NO_BEND)[1]
    np.testing.assert_allclose(at[:, 1], want, atol=0.8)
    np.testing.assert_array_equal(paint.ground, lines.points)


def test_paint_farther_than_the_reach_is_not_seen():
    distance = line_distance(painted(-14.4), YELLOW, CLEAR)
    assert len(see_paint(distance, across_the_view(), VIEW, CAMERA, NO_BEND, 0.4).off) == 0
    assert len(see_paint(distance, across_the_view(), VIEW, CAMERA, NO_BEND, 1.0).off) > 20


def test_a_lone_spot_beside_the_line_is_not_paint_of_it():
    distance = np.full((540, 960), 50, np.float32)
    at = VIEW.pixels(np.array([0, -15, 0]) - CAMERA, NO_BEND)
    distance[int(at[1]) - 1 : int(at[1]) + 2, 478:483] = 0
    assert len(see_paint(distance, across_the_view(), VIEW, CAMERA, NO_BEND, 1.0).off) == 0


def test_no_lines_in_view_is_no_paint():
    behind = across_the_view(y=-50.0)
    assert (
        len(see_paint(np.zeros((540, 960), np.float32), behind, VIEW, CAMERA, NO_BEND, 1).off) == 0
    )


def test_visible_points_are_those_whose_paint_could_be_seen():
    lines = across_the_view()
    assert visible_points(lines, VIEW, CAMERA, NO_BEND, CLEAR) == len(lines.points)
    covered = CLEAR.copy()
    covered[:, :480] = 0  # the point in the middle is just clear of it
    assert visible_points(lines, VIEW, CAMERA, NO_BEND, covered) == len(lines.points) // 2 + 1
    assert visible_points(across_the_view(-50), VIEW, CAMERA, NO_BEND, CLEAR) == 0
    # At 300 metres a metre across the line is a fraction of a pixel.
    assert visible_points(across_the_view(300), VIEW, CAMERA, NO_BEND, CLEAR) == 0
