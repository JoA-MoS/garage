import numpy as np
import pandas as pd
import pytest

from film_core.halves import find_halves


def game(length=4500, swap=2300.0, us_end=-1, pause=0, noise=8.0, seed=0, step=2):
    """Seven a side around the middle, each team 6 m towards its own end, seen every 2 s.

    `swap` is when the teams change ends, None for never. In the `pause` around it hardly
    anybody is on the field.
    """
    rng = np.random.default_rng(seed)
    t = np.arange(0, length, step, dtype=float)
    play = 15 * np.sin(t / 40)  # where the ball is; both teams follow it
    side = np.where(t < (length if swap is None else swap), us_end, -us_end)
    rows = []
    for role, sign in (("us", 1), ("them", -1)):
        for player in range(7):
            X = play + 6 * side * sign + rng.normal(0, noise, len(t))
            rows.append(pd.DataFrame({"t": t, "role": role, "X": X, "track_id": player}))
    placed = pd.concat(rows, ignore_index=True)
    if swap is not None and pause:
        gone = (placed.t - swap).abs() < pause / 2
        placed = placed[~gone | (rng.random(len(placed)) < 0.02)]
    return placed


@pytest.mark.parametrize("us_end", [-1, 1])
def test_finds_when_the_teams_change_ends(us_end):
    guess = find_halves(game(us_end=us_end))
    assert guess.halftime_s == pytest.approx(2300, abs=30)
    assert guess.us_defends_first == ("left" if us_end < 0 else "right")
    assert guess.agreement > 0.9


def test_halftime_is_inside_the_break():
    guess = find_halves(game(pause=400))
    assert guess.halftime_s == pytest.approx(2300, abs=150)


def test_a_recording_of_one_half_has_no_halftime():
    guess = find_halves(game(length=2000, swap=None))
    assert guess.halftime_s is None
    assert (guess.us_defends_first, guess.agreement > 0.9) == ("left", True)


def test_a_late_start_still_shows_both_halves():
    assert find_halves(game(length=2700, swap=400.0)).halftime_s == pytest.approx(400, abs=30)


def test_teams_that_keep_no_side_give_low_agreement():
    placed = game()
    placed["role"] = np.random.default_rng(1).permutation(placed.role.to_numpy())
    assert find_halves(placed).agreement < 0.8


def test_positions_may_be_missing():
    placed = game()
    placed.loc[placed.index[::3], "X"] = np.nan
    assert find_halves(placed).halftime_s == pytest.approx(2300, abs=30)


def test_a_known_halftime_is_kept():
    guess = find_halves(game(), halftime_s=2200.0)
    assert (guess.halftime_s, guess.us_defends_first) == (2200.0, "left")


@pytest.mark.parametrize("roles", [[], ["us"], ["official", "uncertain"]])
def test_nothing_to_go_by(roles):
    placed = pd.DataFrame({"t": 1.0, "role": roles, "X": 3.0})
    guess = find_halves(placed)
    assert (guess.halftime_s, guess.us_defends_first, guess.agreement) == (None, None, 0.0)
