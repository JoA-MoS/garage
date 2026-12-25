"""Points on a far sphere, seen by a made-up camera that turns, zooms and bends."""

from dataclasses import replace

import numpy as np
import pytest
from scipy.spatial.transform import Rotation

from film_core.lens import STRAIGHT, rays_to_pixels
from film_core.turning import Match, rough_directions, solve_turning

BEND = (0.13, -0.16)
MIDDLE = (480.0, 270.0)


def camera(count=14, zooms=((540.0, MIDDLE),), pan=55.0):
    """R (camera to world), f and centre of pictures that sweep from left to right and back."""
    yaw = pan * np.sin(np.linspace(-np.pi / 2, np.pi / 2, count))
    pitch = 5 * np.cos(np.arange(count) * 1.7)
    R = Rotation.from_euler("YXZ", np.c_[yaw, -pitch, yaw / 9], degrees=True).as_matrix()
    chosen = [zooms[k % len(zooms)] for k in range(count)]
    return R, np.array([z[0] for z in chosen]), np.array([z[1] for z in chosen], float)


def matches(R, f, centre, lens=STRAIGHT, noise=0.0, wrong=0.0, seed=0, ahead=0.0, people=0.0):
    """Points on a far sky and, below the horizon, on the ground: from 1.2 camera heights on.

    The optical centre is `ahead` camera heights before the turning axis. `people` is the part of
    the points below the horizon that are up to three times nearer than the ground behind them.
    """
    rng = np.random.default_rng(seed)
    yaw, pitch = rng.uniform(-2, 2, 6000), rng.uniform(-0.7, 0.7, 6000)
    world = np.stack([np.sin(yaw) * np.cos(pitch), np.sin(pitch), np.cos(yaw) * np.cos(pitch)], 1)
    nearness = np.maximum(world[:, 1:2], 0)  # one over the distance
    if people:
        standing = rng.random(len(world)) < people
        nearness[standing] *= rng.uniform(1, 3, (standing.sum(), 1))
    seen = [
        rays_to_pixels((world - ahead * nearness * R[k][:, 2]) @ R[k], f[k], centre[k], lens)
        for k in range(len(R))
    ]
    inside = [((p > 0) & (p < [960, 540])).all(axis=1) for p in seen]
    found = []
    for a in range(len(R)):
        for b in range(a + 1, len(R)):
            both = np.flatnonzero(inside[a] & inside[b])[:80]
            if len(both) < 30:
                continue
            Ka, Kb = (
                np.array([[f[k], 0, centre[k][0]], [0, f[k], centre[k][1]], [0, 0, 1]])
                for k in (a, b)
            )
            H = Kb @ R[b].T @ R[a] @ np.linalg.inv(Ka)
            xy = [seen[k][both] + rng.normal(0, noise, (len(both), 2)) for k in (a, b)]
            bad = rng.random(len(both)) < wrong
            xy[1][bad] += rng.uniform(-40, 40, (bad.sum(), 2))
            found.append(Match(a, b, *xy, H))
    return found


def turn_errors(R, got):
    """Degrees each picture is off, after the best common turn."""
    common = Rotation.from_matrix(R[got.pictures] @ np.swapaxes(got.R, 1, 2)).mean()
    left = Rotation.from_matrix(R[got.pictures]).inv() * common * Rotation.from_matrix(got.R)
    return np.degrees(left.magnitude())


@pytest.mark.parametrize("f", [420.0, 540.0, 900.0])
def test_finds_the_focal_length_without_being_told(f):
    R, fs, centre = camera(zooms=((f, MIDDLE),))
    got = solve_turning(matches(R, fs, centre, noise=0.3))
    assert got.f == pytest.approx(fs, rel=0.01)
    assert turn_errors(R, got).max() < 0.15
    assert np.median(got.error_px) < 0.8


def test_finds_a_bent_lens_and_zooms_that_crop_off_centre():
    zooms = ((540.0, (485.0, 264.0)), (740.0, (488.0, 342.0)), (630.0, (488.0, 307.0)))
    R, f, centre = camera(24, zooms)
    got = solve_turning(matches(R, f, centre, BEND, noise=0.3, wrong=0.05))
    assert got.f == pytest.approx(f, rel=0.01)
    np.testing.assert_allclose(got.centre, centre, atol=6)
    assert got.lens == pytest.approx(BEND, abs=0.02)
    assert turn_errors(R, got).max() < 0.25


DOWN = np.array([0.0, 1.0, 0.0])


def solve_twice(found, R):
    """Without the ground's direction and with it, as the first solution sees that direction."""
    first = solve_turning(found)
    k = first.pictures[0]
    down = first.R[0] @ R[k].T @ DOWN
    return first, solve_turning(found, down, first)


@pytest.mark.parametrize("lens", [STRAIGHT, BEND])
def test_finds_how_far_the_lens_is_ahead_of_the_axis(lens):
    R, f, centre = camera(24, ((530.0, MIDDLE), (700.0, MIDDLE)))
    first, got = solve_twice(matches(R, f, centre, lens, noise=0.3, ahead=0.03), R)
    assert got.settled
    assert got.ahead == pytest.approx(0.03, abs=0.005)
    assert got.f == pytest.approx(f, rel=0.005)
    assert first.ahead == 0
    assert np.abs(first.f / f - 1).max() > 0.01
    assert turn_errors(R, got).max() < turn_errors(R, first).max() / 2


@pytest.mark.parametrize("tilt", [(6.0, 0.0), (-6.0, 0.0), (0.0, 6.0)])  # forward, back, aside
def test_a_tilted_axis_taken_for_down_is_still_better_than_no_offset(tilt):
    _, f, centre = camera(24)
    angles = np.c_[np.linspace(-55, 55, 24), -5 * np.cos(np.arange(24) * 1.7)]
    lean = Rotation.from_euler("XZ", tilt, degrees=True).as_matrix()
    R = lean @ Rotation.from_euler("YX", angles, degrees=True).as_matrix()
    found = matches(R, f, centre, noise=0.3, ahead=0.03)
    first = solve_turning(found)
    k = first.pictures[0]
    got = solve_turning(found, first.R[0] @ R[k].T @ lean @ DOWN, first)
    assert np.abs(got.f / f - 1).max() < np.abs(first.f / f - 1).max() / 2
    assert turn_errors(R, got).max() < turn_errors(R, first).max()


def test_a_lens_on_the_axis_is_found_to_be_there():
    R, f, centre = camera(24)
    first, got = solve_twice(matches(R, f, centre, BEND, noise=0.3), R)
    assert got.ahead == pytest.approx(0, abs=0.002)
    assert got.f == pytest.approx(f, rel=0.005)
    assert got.f == pytest.approx(first.f, rel=0.002)


def test_points_above_the_horizon_say_nothing_about_the_offset():
    R, f, centre = camera()
    found = matches(R, f, centre, noise=0.3, ahead=0.03)
    K = [np.array([[f[k], 0, 480], [0, f[k], 270], [0, 0, 1]]) for k in range(len(R))]
    above = []
    for m in found:
        a, b = (
            np.c_[xy, np.ones(len(xy))] @ np.linalg.inv(K[k]).T @ R[k].T @ DOWN < -0.05
            for k, xy in ((m.a, m.xy_a), (m.b, m.xy_b))
        )
        above.append(replace(m, xy_a=m.xy_a[a & b], xy_b=m.xy_b[a & b]))
    first, got = solve_twice([m for m in above if len(m.xy_a)], R)
    assert got.ahead == pytest.approx(0, abs=1e-6)
    assert got.f == pytest.approx(first.f, rel=1e-3)


@pytest.mark.parametrize("seed", range(3))
def test_people_who_stand_off_the_ground_hardly_matter(seed):
    R, f, centre = camera(24)
    found = matches(R, f, centre, noise=0.3, seed=seed, ahead=0.03, people=0.15)
    _, got = solve_twice(found, R)
    assert got.f == pytest.approx(f, rel=0.01)


def test_a_picture_that_lost_its_links_is_left_out_of_a_second_solution_too():
    R, f, centre = camera(8)
    found = matches(R, f, centre)
    first = solve_turning(found)
    fewer = [m for m in found if 3 not in (m.a, m.b)]
    assert solve_turning(fewer, DOWN, first).pictures.tolist() == [0, 1, 2, 4, 5, 6, 7]


def test_a_picture_linked_to_no_other_is_left_out():
    R, f, centre = camera(8)
    found = matches(R, f, centre)
    lonely = [Match(20, 21, *([np.random.default_rng(0).uniform(0, 500, (40, 2))] * 2), np.eye(3))]
    assert solve_turning(found + lonely).pictures.tolist() == list(range(8))


def test_nothing_to_go_on():
    assert len(solve_turning([]).pictures) == 0


def test_rough_directions_are_near():
    R, f, centre = camera(16, ((540.0, MIDDLE), (850.0, MIDDLE)))
    got = rough_directions(matches(R, f, centre))
    assert turn_errors(R, got).max() < 5
    assert got.f == pytest.approx(f, rel=0.1)


@pytest.mark.parametrize("pan", [0.0, 1.0, 3.0, 5.0, 8.0])
@pytest.mark.parametrize("seed", range(3))
def test_a_camera_that_hardly_turns_stays_sensible(pan, seed):
    # Wrong points once made a focal length of 0 look perfect: there every error is 0.
    R, f, centre = camera(pan=pan)
    got = solve_turning(matches(R, f, centre, noise=0.3, wrong=0.05, seed=seed))
    assert got.settled
    assert np.abs(got.centre - MIDDLE).max() < 100
    assert np.median(got.error_px) > 0.3  # not better than the points are
    off = np.abs(np.log(got.f / f))
    assert off.max() < 0.25
    assert off.max() < max(5 * got.f_doubt.max(), 0.01)  # and it knows how sure it is


@pytest.mark.parametrize("pan", [10.0, 12.0, 15.0])
def test_wrong_points_do_not_make_the_focal_length_longer(pan):
    R, f, centre = camera(pan=pan)
    solved = [solve_turning(matches(R, f, centre, noise=0.3, wrong=0.05, seed=s)) for s in range(4)]
    assert np.mean([np.median(got.f) for got in solved]) == pytest.approx(540, rel=0.003)


def test_a_wide_turn_leaves_less_doubt_about_the_focal_length():
    narrow, wide = (
        solve_turning(matches(*camera(pan=pan), noise=0.3)).f_doubt.max() for pan in (1, 50)
    )
    assert wide < 0.01
    assert narrow > 3 * wide


def test_perfect_points_are_no_trouble():
    R, f, centre = camera()
    got = solve_turning(matches(R, f, centre))
    assert got.settled
    assert got.f == pytest.approx(f, rel=1e-4)


def test_says_when_it_ran_out_of_rounds(monkeypatch):
    monkeypatch.setattr("film_core.turning.ROUNDS", 1)
    assert not solve_turning(matches(*camera(), noise=0.3)).settled


@pytest.mark.parametrize("seed", range(6))
def test_a_long_lens_that_turns_little_gets_the_rounds_it_needs(seed):
    R, f, centre = camera(6, pan=1.0, zooms=((1200.0, MIDDLE),))
    assert solve_turning(matches(R, f, centre, BEND, noise=0.3, wrong=0.05, seed=seed)).settled
