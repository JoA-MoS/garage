"""What the numbers and warnings of a tracked camera say, for made-up games of 100 minutes."""

import numpy as np
import pytest

from film_vision.track_quality import Check, judge

FPS = 2
T = np.arange(100 * 60 * FPS) / FPS


def checks(share, off=1.0, visible=100):
    """One every 5 seconds; `share`, `off` and `visible` are numbers, or functions of the minute."""

    def at(value, minute):
        return value(minute) if callable(value) else value

    made = []
    for t in range(0, 6000, 5):
        found = round(at(share, t / 60) * at(visible, t / 60))
        px = np.full(found, float(at(off, t / 60)))
        made.append(Check(t, at(visible, t / 60), px, px / 50))
    return made


def between(low, high, inside, outside):
    return lambda minute: inside if low <= minute < high else outside


def lost(low=0, high=0):
    return (T / 60 >= low) & (T / 60 < high)


def test_the_paint_share_counts_what_was_not_found():
    numbers = judge(T, lost(), checks(0.4)).numbers
    assert numbers["paint_share"] == pytest.approx(0.4)
    assert numbers["line_error_px"] == 2.0  # in pixels of the video
    assert numbers["line_error_m"] == pytest.approx(0.02)
    assert numbers["lost"] == 0


def test_the_worst_five_minutes_are_named():
    quality = judge(
        T, lost(80, 82), checks(between(30, 35, 0.3, 0.5), off=between(60, 65, 3.0, 1.0))
    )
    numbers = quality.numbers
    assert numbers["worst_paint_share"] == pytest.approx(0.3)
    assert numbers["worst_paint_share_from_min"] == pytest.approx(30)
    assert numbers["worst_paint_share_to_min"] == pytest.approx(35)
    assert numbers["worst_line_error_px"] == 6.0
    assert 57 < numbers["worst_line_error_px_from_min"] < 63  # half of the stretch is enough
    assert numbers["worst_lost"] == pytest.approx(0.4)
    assert 76.9 < numbers["worst_lost_from_min"] <= 80
    assert quality.warnings == ()


@pytest.mark.parametrize("moved", [(40, 46), (20, 100), (0, 80)])
def test_a_stretch_with_hardly_any_paint_is_told_with_its_minutes(moved):
    (warning,) = judge(T, lost(), checks(between(*moved, 0.05, 0.5))).warnings
    assert "may have been moved" in warning
    first, last = (int(word) for word in warning.split() if word.isdigit())
    assert abs(first - moved[0]) <= 2 and abs(last - moved[1]) <= 2


def test_two_stretches_are_told_together():
    share = lambda minute: 0.05 if 20 <= minute < 28 or 60 <= minute < 70 else 0.5
    (warning,) = judge(T, lost(), checks(share)).warnings
    assert warning.count(" to ") == 2


@pytest.mark.parametrize(
    "game",
    [
        {"share": between(40, 60, 0.25, 0.5)},  # a worse view, not a wrong camera
        {"share": between(40, 42, 0.0, 0.5)},  # too short
        {"share": between(40, 60, 0.0, 0.5), "visible": between(40, 60, 2, 100)},  # hardly a line
        {"share": 0.0, "visible": 0},
        {"share": 0.0},
    ],
)
def test_no_warning_without_good_reason(game):
    assert judge(T, lost(), checks(**game)).warnings == ()


def test_much_of_the_game_lost_is_told():
    assert judge(T, lost(0, 9), checks(0.5)).warnings == ()
    (warning,) = judge(T, lost(0, 20), checks(0.5)).warnings
    assert "20%" in warning


def test_a_game_never_compared_with_paint_still_has_numbers():
    numbers = judge(T, lost(0, 100), []).numbers
    assert numbers["lost"] == 1
    assert "paint_share" not in numbers


def test_a_game_shorter_than_five_minutes_is_one_stretch():
    t = np.arange(90)
    short = [Check(s, 100, np.ones(50), np.ones(50)) for s in range(0, 90, 5)]
    numbers = judge(t, t < 0, short).numbers
    assert numbers["worst_paint_share"] == 0.5
    assert numbers["worst_paint_share_to_min"] == pytest.approx(1.5)
