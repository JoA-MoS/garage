"""Rings where players were last seen."""

import numpy as np
import pytest

from film_core.field import Field
from film_core.off_camera import OffCamera, Player, depth_inside
from film_core.settings import FieldSettings

FIELD = Field.of(FieldSettings(length_m=70, width_m=50, snap_lines=[]))
LEFT = np.array([[-41.0, -31], [0, -31], [0, 31], [-41, 31]])  # the left half is in the picture
RIGHT = LEFT + [41, 0]


def player(X, Y=0.0, track=1, team="us", keeper=False, vX=0.0):
    return Player(track, X, Y, vX, 0.0, team, keeper)


def rings(*script, per_side=7, ball_y=0.0):
    """`script`: (seconds, players, view). Gives the rings at the end."""
    off, t, found = OffCamera(FIELD, per_side), 0.0, []
    for seconds, players, view in script:
        for _ in range(round(seconds * 30)):
            found = off.update(t, players, view, ball_y)
            t += 1 / 30
    return found


def test_who_walks_out_of_the_picture_leaves_a_ring_for_long():
    [ring] = rings((1, [player(-1)], LEFT), (80, [], LEFT - [5, 0]))
    assert (ring.X, ring.player.track_id) == (-1, 1)
    assert rings((1, [player(-1)], LEFT), (91, [], LEFT - [5, 0])) == []


def test_who_is_lost_inside_the_picture_is_soon_forgotten():
    assert rings((1, [player(-20)], LEFT), (0.5, [], LEFT))
    assert rings((1, [player(-20)], LEFT), (1.5, [], LEFT)) == []


def test_a_ring_goes_when_its_place_is_seen_empty():
    seen = (1, [player(-1)], LEFT)
    away = LEFT - [5, 0]
    assert rings(seen, (5, [], away), (0.9, [], RIGHT - [10, 0]))
    assert rings(seen, (5, [], away), (1.2, [], RIGHT - [10, 0])) == []


def test_somebody_new_of_the_team_close_by_takes_the_ring():
    before = [(1, [player(-1)], LEFT), (2, [], LEFT - [5, 0])]
    assert rings(*before, (0.1, [player(2, track=2)], RIGHT)) == []
    assert len(rings(*before, (0.1, [player(2, track=2, team="them")], RIGHT))) == 1
    assert len(rings(*before, (0.1, [player(20, track=2)], RIGHT + [5, 0]))) == 1


def test_a_keeper_goes_back_to_the_goal_and_stays():
    [ring] = rings((1, [player(-15, 9, keeper=True)], LEFT), (120, [], RIGHT + [5, 0]), ball_y=20)
    assert ring.X == pytest.approx(-32, abs=0.1)
    assert ring.Y == pytest.approx(5, abs=0.1)


def test_a_runner_goes_on_for_a_moment():
    [ring] = rings((1, [player(-1, vX=6.0)], LEFT), (10, [], LEFT - [5, 0]))
    assert ring.X == pytest.approx(2, abs=0.2)


def test_rings_and_players_are_never_more_than_can_play():
    team = [player(-1 - 0.1 * k, 5 * k - 10, track=k) for k in range(5)]
    left = rings((1, team, LEFT), (1, team[:2], LEFT - [6, 0]), per_side=4)
    assert len(left) == 2


def test_depth_inside():
    square = np.array([[0.0, 0], [10, 0], [10, 10], [0, 10]])
    assert depth_inside(square, 5, 4) == pytest.approx(4)
    assert depth_inside(square, 13, 14) == pytest.approx(-5)
    assert depth_inside(square[:2], 5, 0) == -1
