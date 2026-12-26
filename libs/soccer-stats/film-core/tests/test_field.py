import numpy as np
import pytest

from film_core.field import Field
from film_core.settings import YD, BoxSizes, FieldSettings

FIELD = Field(half_length=36.0, half_width=24.0, boxes=BoxSizes())


def test_of_takes_half_the_measured_size():
    settings = FieldSettings(length_m=70, width_m=48, boxes={"goal_w": 6.0}, snap_lines=[])
    field = Field.of(settings)
    assert (field.half_length, field.half_width, field.boxes.goal_w) == (35, 24, 6)


def test_contains_uses_the_margin_and_leaves_out_unknown_positions():
    X, Y = [0, 36.5, 0, np.nan], [0, 0, -24.5, 0]
    assert FIELD.contains(X, Y).tolist() == [True, False, False, False]
    assert FIELD.contains(X, Y, margin=1).tolist() == [True, True, True, False]


def test_football_yards_are_every_5_yards_without_the_50():
    points = FIELD.line_points(["football_yards"])
    lines = np.unique(points[:, 0].round(6))
    assert lines == pytest.approx([n * 5 * YD for n in range(-7, 8) if n != 0])
    assert (points[:, 1].min(), points[:, 1].max()) == (-24, 24)


def test_football_yards_stop_at_the_football_goal_line():
    long = Field(half_length=60.0, half_width=24.0, boxes=BoxSizes())
    assert long.line_points(["football_yards"])[:, 0].max() == pytest.approx(50 * YD)


def test_halfway_is_x_zero_across_the_field():
    points = FIELD.line_points(["halfway"])
    assert (points[:, 0] == 0).all()
    assert (points[:, 1].min(), points[:, 1].max()) == (-24, 24)


def test_touchlines_and_goal_lines():
    touch, goal = FIELD.line_points(["touchlines"]), FIELD.line_points(["goal_lines"])
    assert set(touch[:, 1]) == {-24, 24}
    assert (touch[:, 0].min(), touch[:, 0].max()) == (-36, 36)
    assert set(goal[:, 0]) == {-36, 36}
    assert (goal[:, 1].min(), goal[:, 1].max()) == (-24, 24)


def test_line_points_are_close_together_and_join_the_kinds():
    points = FIELD.line_points(["halfway", "touchlines"])
    assert len(points) == len(FIELD.line_points(["halfway"])) + len(
        FIELD.line_points(["touchlines"])
    )
    steps = np.diff(np.sort(FIELD.line_points(["halfway"])[:, 1]))
    assert steps.max() <= 0.75
    assert FIELD.line_points([]).shape == (0, 2)


def test_an_unknown_line_kind_is_an_error():
    with pytest.raises(ValueError, match="hash_marks"):
        FIELD.line_points(["hash_marks"])


def test_lines_say_which_line_a_point_is_on_and_its_direction():
    lines = FIELD.lines(["halfway", "touchlines"])
    assert np.unique(lines.number).tolist() == [0, 1, 2]
    assert (lines.points[lines.number == 0][:, 0] == 0).all()
    assert (lines.along[lines.number == 0] == [0, 1]).all()
    assert (lines.along[lines.number == 2] == [1, 0]).all()
    assert FIELD.lines([]).along.shape == (0, 2)
