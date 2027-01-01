import numpy as np
import pandas as pd
import pytest

from film_core.field import Field
from film_core.settings import BoxSizes
from film_vision.result_pictures import (
    GRASS,
    SIDE_COLOURS,
    draw_boxes,
    draw_lines,
    draw_map,
    draw_shirts,
)

FIELD = Field(36, 24, BoxSizes())
RED = (0, 0, 255)


def boxes(*rows):
    return pd.DataFrame(rows, columns=["x1", "y1", "x2", "y2"], dtype=float)


def black(height=540, width=960):
    return np.zeros((height, width, 3), np.uint8)


def has(picture, colour):
    return (np.abs(picture.astype(int) - colour).max(axis=-1) < 40).any()


def where(picture, colour):
    """The middle of what has this colour, as x, y."""
    ys, xs = np.nonzero(np.abs(picture.astype(int) - colour).max(axis=-1) < 40)
    return xs.mean(), ys.mean()


def test_draws_a_box_where_the_table_says_at_the_size_of_the_picture():
    picture = draw_boxes(black(), boxes((200, 100, 300, 400)), 0.5)
    ys, xs = np.nonzero(picture.any(axis=-1))
    assert (xs.min(), xs.max()) == pytest.approx((100, 150), abs=2)
    assert (ys.min(), ys.max()) == pytest.approx((50, 200), abs=2)
    assert not picture[125, 125].any(), "only its edge is drawn"


def test_colours_each_box_by_its_side():
    table = boxes((100, 100, 200, 300), (500, 100, 600, 300), (900, 100, 990, 300))
    picture = draw_boxes(black(), table, 0.5, pd.Series(["us", "them", None]))
    assert where(picture, SIDE_COLOURS["us"])[0] == pytest.approx(75, abs=3)
    assert where(picture, SIDE_COLOURS["them"])[0] == pytest.approx(275, abs=3)
    assert picture[:, 440:].any(), "one of no side is drawn too"


def test_a_picture_without_boxes_stays_as_it_was():
    assert not draw_boxes(black(), boxes(), 0.5).any()


def test_a_line_has_a_gap_where_a_point_is_missing_or_far_outside():
    points = np.array([[10, 50], [40, 50], [np.nan, np.nan], [60, 50], [90, 50], [1e7, 50]])
    picture = draw_lines(black(100, 200), [points], RED)
    assert picture[50, 25].any() and picture[50, 75].any()
    assert not picture[50, 47:53].any()
    assert not picture[50, 100:].any()


def test_the_map_has_the_centre_spot_in_its_middle_x_right_and_y_up():
    def spot(x, y):
        path = np.array([[x, y], [x + 0.5, y]])
        return where(draw_map(FIELD, [(path, RED, "")]), RED)

    picture = draw_map(FIELD, [])
    middle = picture.shape[1] / 2, picture.shape[0] / 2
    assert picture.shape[1] == 960
    assert spot(0, 0) == pytest.approx(middle, abs=6)
    assert spot(20, 0)[0] > middle[0] + 100
    assert spot(0, 15)[1] < middle[1] - 100


def test_a_path_on_the_map_is_not_drawn_across_a_gap():
    path = np.array([[-20, 5], [-10, 5], [np.nan, np.nan], [10, 5], [20, 5]])
    picture = draw_map(FIELD, [(path, RED, "")])
    row = round(where(picture, RED)[1])
    middle = picture.shape[1] // 2
    assert not has(picture[row - 3 : row + 4, middle - 60 : middle + 60], RED)


@pytest.mark.parametrize("at", [(39, 27), (-39, -27), (0, 26.9)])
def test_a_label_never_leaves_the_map(at):
    def ink(label):
        path = np.array([at, at], float)
        return np.count_nonzero((draw_map(FIELD, [(path, RED, label)]) != plain).any(axis=-1))

    plain = draw_map(FIELD, [])
    whole = np.array([(0, 10), (0, 10)], float)
    in_the_open = np.count_nonzero(
        (draw_map(FIELD, [(whole, RED, "88")]) != plain).any(axis=-1)
    )
    assert ink("88") > ink("") + 0.6 * (in_the_open - 20)


def test_no_path_covers_a_label():
    blue = (255, 0, 0)
    labelled = (np.array([[0, 5], [0.5, 5]]), RED, "88")
    across = (np.array([[x, 5 + y] for x in (0, 4) for y in (0, 0.5, 1, 1.5)]), blue, "")
    picture = draw_map(FIELD, [labelled, across])
    alone = draw_map(FIELD, [labelled])
    label = (np.abs(alone.astype(int) - RED).max(axis=-1) < 40).sum()
    assert (np.abs(picture.astype(int) - RED).max(axis=-1) < 40).sum() > 0.8 * label


def test_an_empty_map_shows_the_field_only():
    picture = draw_map(FIELD, [(np.empty((0, 2)), RED, "7")])
    assert not has(picture, RED)
    assert has(picture, GRASS)


def test_the_sheet_has_a_cell_for_each_shirt():
    shirt = np.full((90, 40, 3), RED, np.uint8)
    one, nine = draw_shirts([("7", shirt)]), draw_shirts([("7", shirt)] * 9)
    assert has(one, RED)
    assert nine.shape[1] > 4 * one.shape[1]
    assert nine.shape[0] == 2 * one.shape[0]


def test_a_shirt_without_pixels_or_no_shirts_at_all_still_give_a_sheet():
    nothing = np.empty((0, 12, 3), np.uint8)
    assert draw_shirts([("7", nothing)]).size
    assert draw_shirts([]).size
