from dataclasses import replace

import numpy as np
import pytest
from scipy.spatial.transform import Rotation

from film_core.field import Field
from film_core.field_fit import FieldFit, PanoFrame, PanoMeta, mark_positions
from film_core.settings import FieldSettings
from film_core.view_fit import Paint, View, fit_view, lines_in_view, refine_fit

LEVEL = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)  # looks along +Y
LENS = (0.13, -0.16)
CAMERA = np.array([0.2, -29.0, 3.6])
MIDDLE = np.array([480.0, 270.0])


def view(pan=0.0, tilt=8.0, f=600.0, centre=(484.0, 300.0)):
    R = Rotation.from_euler("yx", [-pan, tilt], degrees=True).as_matrix() @ LEVEL
    return View(R, f, np.array(centre))


def angle(a, b):
    return np.degrees(Rotation.from_matrix(a.R @ b.R.T).magnitude())


def shared_points(truth, count, rng, low=20, high=520):
    xy = np.c_[rng.uniform(20, 940, count), rng.uniform(low, high, count)]
    return truth.rays(xy, LENS), xy


def test_there_and_back():
    one = view(20)
    xy = np.array([[10.0, 10], [480, 270], [900, 500]])
    np.testing.assert_allclose(one.pixels(7 * one.rays(xy, LENS), LENS), xy, atol=1e-4)


def test_finds_the_view_with_wrong_points_among_the_right_ones():
    rng = np.random.default_rng(0)
    truth = view(12, 9, 735, (490, 341))
    rays, xy = shared_points(truth, 300, rng)
    xy = xy + rng.normal(0, 0.4, xy.shape)
    xy[:45] += rng.uniform(-40, 40, (45, 2))
    got, error = fit_view(view(9, 7, 640, (485, 310)), rays, xy, LENS, np.array([485.0, 310]))
    assert angle(got, truth) < 0.4  # tilt and centre are hard to tell apart, but
    ground = np.array([[0.0, 0, 0], [8, -10, 0]]) - CAMERA
    np.testing.assert_allclose(got.pixels(ground, LENS), truth.pixels(ground, LENS), atol=0.5)
    assert got.f == pytest.approx(735, rel=0.005)
    assert np.linalg.norm(got.centre - truth.centre) < 6
    assert np.median(error) < 0.7


def test_few_points_in_one_corner_leave_the_centre_where_it_likely_is():
    rng = np.random.default_rng(1)
    truth = view(3)
    xy = np.c_[rng.uniform(100, 300, 30), rng.uniform(100, 200, 30)]
    rays = truth.rays(xy, LENS)
    noisy = xy + rng.normal(0, 0.5, xy.shape)
    got, _ = fit_view(view(1), rays, noisy, LENS, truth.centre)
    assert np.linalg.norm(got.centre - truth.centre) < 5
    assert angle(got, truth) < 0.6


def paint_in(truth, guess, lines, camera, guessed_camera, rng=None):
    """What a picture taken by `truth` shows beside where `guess` puts the lines."""
    expected = lines_in_view(lines, guess, guessed_camera, LENS, (960, 540))
    n = expected.number
    # The paint near the guessed point, by the picture's own line through the true one.
    true = truth.pixels(np.c_[lines.points[n], np.zeros(len(n))] - camera, LENS)
    off = ((true - expected.at) * expected.across).sum(axis=1)
    if rng is not None:
        off = off + rng.normal(0, 0.3, len(off))
    return Paint(
        lines.points[n], lines.along[n], lines.number[n], expected.at, expected.across, off
    )


def test_paint_holds_a_view_that_shares_few_points():
    rng = np.random.default_rng(2)
    lines = Field.of(settings()).lines(["touchlines", "football_yards"])
    truth = view(5, 14)
    xy = np.c_[rng.uniform(100, 500, 30), rng.uniform(30, 90, 30)]
    rays = truth.rays(xy, LENS)
    noisy = xy + rng.normal(0, 0.8, xy.shape)
    start = view(5.3, 14.2)
    alone, _ = fit_view(start, rays, noisy, LENS, start.centre)
    held = alone
    for _ in range(3):
        paint = paint_in(truth, held, lines, CAMERA, CAMERA, rng)
        held, _ = fit_view(held, rays, noisy, LENS, start.centre, CAMERA, paint)

    def off(one):
        paint = paint_in(truth, one, lines, CAMERA, CAMERA)
        return np.median(np.abs(paint.off))

    assert off(held) < 0.3
    assert off(held) < off(alone) / 3


# Where the camera stands


def settings(**changes):
    values = {"length_m": 72, "width_m": 48, "snap_lines": ["touchlines", "football_yards"]}
    return FieldSettings(**values | changes)


def marked_game(rng, wrong=0.0):
    """A panorama of 24 frames, marks `wrong` degrees off, and the fit such marks could give."""
    R_world_to_pano = Rotation.from_euler("xy", [2, -3], degrees=True).as_matrix() @ LEVEL
    pans = np.linspace(-45, 45, 24)
    frames = []
    for k, pan in enumerate(pans):
        R = view(pan, 10 + 3 * (k % 2)).R
        R_pano = R_world_to_pano @ R.T
        frames.append(PanoFrame(t=k, f=600, R=R_pano.tolist(), centre=(484, 300)))
    pano = PanoMeta(
        yaw0=-1.6, pitch0=-0.5, step=0.001, width=3200, height=1200, frames=frames, lens=LENS
    )
    where = mark_positions(settings())
    points = np.array([(*p, 0.0) for p in where.values()])
    seen = (points - CAMERA) @ R_world_to_pano.T
    seen = seen / np.linalg.norm(seen, axis=1)[:, None]
    seen += np.radians(wrong) * rng.normal(size=seen.shape)
    marks = {
        name: {"x": x, "y": y}
        for name, (x, y) in zip(where, pano.ray_to_pixel(seen).tolist(), strict=True)
    }
    tilted = R_world_to_pano @ Rotation.from_euler("x", 0.4, degrees=True).as_matrix()
    fit = FieldFit(CAMERA + [0.1, 0.3, -0.2], tilted, dict.fromkeys(where, 0.2))
    return settings(marks=marks), pano, R_world_to_pano, fit


def paints_of(pano, fit, R_world_to_pano, rng, numbers=range(24)):
    lines = Field.of(settings()).lines(["touchlines", "football_yards"])
    found = []
    for k in numbers:
        frame = pano.frames[k]
        centre = np.array(frame.centre)
        truth = View(np.array(frame.R).T @ R_world_to_pano, frame.f, centre)
        guess = View(np.array(frame.R).T @ fit.R_world_to_pano, frame.f, centre)
        found.append((k, paint_in(truth, guess, lines, CAMERA, fit.camera_m, rng)))
    return found


def test_paint_puts_the_camera_right():
    rng = np.random.default_rng(4)
    using, pano, R, fit = marked_game(rng, wrong=0.2)
    for _ in range(3):
        fit, outcome = refine_fit(fit, using, pano, paints_of(pano, fit, R, rng))
        assert outcome == "applied"
    np.testing.assert_allclose(fit.camera_m, CAMERA, atol=0.04)
    assert np.degrees(Rotation.from_matrix(fit.R_world_to_pano @ R.T).magnitude()) < 0.05
    assert fit.error_deg.keys() == using.marks.keys()


def test_too_little_paint_changes_nothing():
    rng = np.random.default_rng(5)
    using, pano, R, fit = marked_game(rng)
    for paints in ([], paints_of(pano, fit, R, rng, range(5))):
        kept, outcome = refine_fit(fit, using, pano, paints)
        assert kept is fit
        assert outcome == "without_paint"


def test_paint_that_breaks_with_the_marks_changes_nothing():
    rng = np.random.default_rng(6)
    using, pano, R, fit = marked_game(rng)
    # As if every line seen were the next one, five metres to the side.
    paints = [
        (k, replace(paint, ground=paint.ground + [5.0, 5.0]))
        for k, paint in paints_of(pano, fit, R, rng)
    ]
    kept, outcome = refine_fit(fit, using, pano, paints)
    assert kept is fit
    assert outcome == "rejected"
