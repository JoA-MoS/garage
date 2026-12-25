"""Panoramas of a made-up world painted on a sphere, photographed by a made-up camera."""

from dataclasses import replace

import cv2
import numpy as np
import pytest
from scipy.spatial.transform import Rotation

from film_core.field_fit import PanoFrame, PanoMeta
from film_core.turning import Turning, solve_turning
from film_vision import panorama as panorama_module
from film_vision.panorama import (
    PanoramaError,
    Views,
    _check,
    _check_links,
    _render,
    _solve_ahead,
    build_panorama,
    sample_views,
)

CLEAR = np.full((540, 960), 255, np.uint8)


@pytest.fixture(scope="module")
def world():
    """Yaw -100 to 100 and pitch -40 to 40 degrees, with detail at several sizes."""
    rng = np.random.default_rng(1)
    width, height, picture = 3600, 1440, 0
    for size in (3, 8, 25):
        noise = rng.normal(size=(height // size + 1, width // size + 1, 3)).astype(np.float32)
        picture = picture + cv2.resize(noise, (width, height), interpolation=cv2.INTER_CUBIC)
    return np.clip(128 + 45 * picture, 0, 255).astype(np.uint8)


def camera(angles, f, centre=(480.0, 270.0), lens=(0.0, 0.0)):
    """`angles` are yaw, pitch and roll in degrees."""
    R = Rotation.from_euler("YXZ", angles, degrees=True).as_matrix()
    frames = [
        PanoFrame(t=k, f=np.broadcast_to(f, len(R))[k], R=R[k].tolist(), centre=centre)
        for k in range(len(R))
    ]
    step = np.radians(200) / 3600
    return PanoMeta(
        yaw0=-np.radians(100), pitch0=-np.radians(40), step=step, width=3600, height=1440,
        frames=frames, lens=lens,
    )  # fmt: skip


def photograph(world, truth, ahead=0.0):
    """What the camera sees. With `ahead`, its lens is that many metres before the turning axis.

    Then everything below the horizon is flat ground, 2.7 m under the axis and painted as seen
    from there, and everything above it is far away.
    """
    xy = np.stack(np.meshgrid(np.arange(960), np.arange(540)), axis=-1)
    pictures = []
    for k, frame in enumerate(truth.frames):
        rays = truth.frame_to_ray(k, xy)
        if ahead:
            lens = ahead * np.array(frame.R)[:, 2]
            rays = rays + lens * np.maximum(rays[..., 1:2], 0) / (2.7 - lens[1])
            rays /= np.linalg.norm(rays, axis=-1, keepdims=True)
        at = truth.ray_to_pixel(rays).astype(np.float32)
        pictures.append(cv2.remap(world, at[..., 0], at[..., 1], cv2.INTER_LINEAR))
    return Views([30 * k for k in range(len(pictures))], pictures)


def sweep(count):
    yaw = np.linspace(-45, 45, count)
    return np.c_[yaw, -4 + 4 * np.cos(np.arange(count) * 2.0), yaw / 10]


def between(meta):
    R = np.array([frame.R for frame in meta.frames])
    return Rotation.from_matrix(np.swapaxes(R[:-1], 1, 2) @ R[1:]), Rotation.from_matrix(
        R[0].T @ R[-1]
    )


@pytest.mark.parametrize(
    ("f", "centre", "lens"),
    [
        (550.0, (480.0, 270.0), (0.0, 0.0)),
        (740.0, (480.0, 270.0), (0.0, 0.0)),
        (600.0, (486.0, 310.0), (0.12, -0.15)),
    ],
)
def test_recovers_the_turns_between_twelve_pictures(world, f, centre, lens):
    truth = camera(sweep(12), f, centre, lens)
    _, meta, _ = build_panorama(photograph(world, truth), CLEAR, workers=2)
    assert [frame.t for frame in meta.frames] == list(range(12))
    for got, want in zip(between(meta), between(truth), strict=True):
        assert np.degrees((got.inv() * want).magnitude()).max() < 0.1
    assert [frame.f for frame in meta.frames] == pytest.approx([f] * 12, rel=0.005)


def test_the_picture_shows_what_its_pixels_look_at(world):
    truth = camera(sweep(12), 550.0)
    views = photograph(world, truth)
    mask = CLEAR.copy()
    mask[:80, :300] = 0
    for k, picture in enumerate(views.pictures):
        picture[:80, :300] = 0  # a panel
        picture[300:420, 100 + 60 * k : 150 + 60 * k] = 255  # somebody who walks by
    panorama, meta, _ = build_panorama(views, mask, workers=2)
    assert panorama.shape == (meta.height, meta.width, 3)

    xy = np.stack(np.meshgrid(np.arange(200, 760, 5), np.arange(100, 440, 5)), axis=-1)
    at = truth.ray_to_pixel(truth.frame_to_ray(6, xy)).astype(np.float32)
    want = cv2.remap(world, at[..., 0], at[..., 1], cv2.INTER_LINEAR).astype(int)
    at = meta.ray_to_pixel(meta.frame_to_ray(6, xy)).astype(np.float32)
    got = cv2.remap(panorama, at[..., 0], at[..., 1], cv2.INTER_LINEAR).astype(int)
    assert np.median(np.abs(got - want)) < 8


def test_the_same_views_give_the_same_id_and_others_another(world):
    views = photograph(world, camera(sweep(12), 550.0))
    first, again = (build_panorama(views, CLEAR, workers=w)[1] for w in (1, 4))
    assert first == again
    assert len(first.id) == 16
    fewer = build_panorama(Views(views.frames[1:], views.pictures[1:]), CLEAR, workers=2)[1]
    assert fewer.id != first.id


def test_views_are_chosen_from_both_ends(world):
    # Mostly the middle, and a look at each end.
    yaw = np.r_[np.linspace(-6, 6, 30), -45, -30, -15, 15, 30, 45]
    truth = camera(np.c_[yaw, np.full(36, -3.0), yaw / 10], 550.0)
    _, meta, _ = build_panorama(photograph(world, truth), CLEAR, n=14, workers=4)
    assert len(meta.frames) == 14
    assert {30, 31, 32, 33, 34, 35} <= {round(frame.t) for frame in meta.frames}


def test_pictures_that_do_not_fit_together_are_an_error():
    rng = np.random.default_rng(0)
    pictures = [
        cv2.GaussianBlur(rng.integers(0, 256, (540, 960, 3), np.uint8), (0, 0), 2) for _ in range(8)
    ]
    with pytest.raises(PanoramaError, match="fit together"):
        build_panorama(Views(list(range(8)), pictures), CLEAR, workers=2)


def test_a_lens_ahead_of_its_axis_does_not_change_zoom_and_directions(world):
    # The lowest pixels see the ground 3 to 4 m away. No roll: the axis it turns around is upright.
    truth = camera((sweep(12) - [0, 4, 0]) * [1, 1, 0], 530.0)
    views = photograph(world, truth, ahead=0.05)
    _, meta, got = build_panorama(views, CLEAR, workers=8)
    assert got["lens_ahead"] == pytest.approx(0.05 / 2.7, abs=0.004)
    assert [frame.f for frame in meta.frames] == pytest.approx([530.0] * 12, rel=0.005)
    for turn, want in zip(between(meta), between(truth), strict=True):
        assert np.degrees((turn.inv() * want).magnitude()).max() < 0.2


def nod(count, pan):
    """A camera that pans by `pan` degrees to each side and hardly tilts."""
    yaw = pan * np.sin(np.arange(count) * 1.3)
    return np.c_[yaw, -3 + 0.5 * np.cos(np.arange(count) * 2.0), np.zeros(count)]


@pytest.mark.parametrize("pan", [1, 3, 5, 8])
@pytest.mark.parametrize("bend", [(0.0, 0.0), (0.12, -0.15)])
def test_a_camera_that_hardly_turns_is_an_error_or_right(world, pan, bend):
    truth = camera(nod(10, pan), 550.0, lens=bend)
    try:
        picture, meta, _ = build_panorama(photograph(world, truth), CLEAR, workers=4)
    except PanoramaError as error:
        assert "turn" in str(error)  # a coach can act on that
    else:
        assert [frame.f for frame in meta.frames] == pytest.approx([550.0] * 10, rel=0.03)
        assert picture.shape[1] > 900


def test_a_camera_that_stands_still_is_an_error(world):
    views = photograph(world, camera(nod(10, 0.2), 550.0))
    with pytest.raises(PanoramaError, match="hardly turns"):
        build_panorama(views, CLEAR, workers=4)


def test_a_camera_moved_at_half_time_is_an_error_that_says_when(world):
    first = photograph(world, camera(sweep(12), 550.0)).pictures
    second = photograph(world[:, ::-1].copy(), camera(sweep(10), 550.0)).pictures
    views = Views([1800 * k for k in range(22)], first + second)
    # Also when only some of the views are used: then the choice must not hide it.
    for n in (80, 11):
        with pytest.raises(PanoramaError, match=r"moved.*minute 1[2-4] to 21"):
            build_panorama(views, CLEAR, n=n, workers=4)


def two_places(world, moved, count=60):
    """A picture a minute; those numbered in `moved` show another place."""
    here = photograph(world, camera(sweep(count), 550.0)).pictures
    there = photograph(world[:, ::-1].copy(), camera(sweep(count), 550.0)).pictures
    pictures = [there[k] if k in moved else here[k] for k in range(count)]
    return Views([1800 * k for k in range(count)], pictures)


def test_a_last_part_filmed_from_elsewhere_is_an_error_though_enough_views_fit(world):
    views = two_places(world, range(48, 60))
    with pytest.raises(PanoramaError, match=r"probably moved.*minute 48 to 59"):
        build_panorama(views, CLEAR, n=20, workers=8)


def test_single_views_that_fit_nowhere_are_counted_but_no_error(world):
    views = two_places(world, (7, 8, 30, 52))
    _, meta, got = build_panorama(views, CLEAR, n=20, workers=8)
    assert len(meta.frames) == got["pictures"] == got["linked"] == 20
    assert (got["views"], got["views_linked"], got["unlinked_in_a_row"]) == (60, 56, 2)
    assert (got["first_unlinked_min"], got["last_unlinked_min"]) == (7, 52)


@pytest.mark.parametrize(
    ("views", "out", "moved"),
    [
        (60, range(5, 10), True),
        (60, range(5, 9), False),  # four in a row
        (60, range(0, 60, 6), False),  # many, but none beside another
        (240, range(100, 111), False),  # less than a twentieth of the game
        (240, range(100, 112), True),
    ],
)
def test_only_a_long_stretch_without_links_means_a_moved_camera(views, out, moved):
    linked = np.isin(np.arange(views), list(out), invert=True)
    minutes = np.arange(views, dtype=float)
    if not moved:
        assert _check_links(minutes, linked, 80, 80)["views_linked"] == views - len(out)
        return
    with pytest.raises(PanoramaError, match=f"minute {out[0]} to {out[-1]}"):
        _check_links(minutes, linked, 80, 80)


def weak(monkeypatch, *names, first=True):
    """The solver has no idea of the zoom of these pictures; it is the real one otherwise.

    With `first` False that is so only once it knows where down is.
    """

    def solve(matches, down=None, start=None):
        got = solve_turning(matches, down, start)
        if down is None and not first:
            return got
        return replace(got, f_doubt=np.where(np.isin(got.pictures, names), 0.5, got.f_doubt))

    monkeypatch.setattr(panorama_module, "solve_turning", solve)


def test_one_weak_picture_is_left_out_and_counted(world, monkeypatch):
    weak(monkeypatch, 3)
    views = photograph(world, camera(sweep(12), 550.0))
    _, meta, got = build_panorama(views, CLEAR, workers=8)
    assert [round(frame.t) for frame in meta.frames] == [0, 1, 2, *range(4, 12)]
    assert (got["pictures"], got["linked"], got["views_linked"]) == (12, 11, 11)
    assert got["f_doubt"] < 0.02


def test_pictures_lost_only_by_the_second_solution_are_no_moved_camera(world, monkeypatch):
    weak(monkeypatch, *range(5, 10), first=False)
    views = photograph(world, camera(sweep(20), 550.0))
    _, meta, got = build_panorama(views, CLEAR, workers=6)
    assert [round(frame.t) for frame in meta.frames] == [*range(5), *range(10, 20)]
    assert (got["pictures"], got["linked"], got["views_linked"]) == (20, 15, 20)
    assert got["unlinked_in_a_row"] == 0


def test_too_many_weak_pictures_are_an_error(world, monkeypatch):
    weak(monkeypatch, 1, 3, 5, 7)
    with pytest.raises(PanoramaError, match="zoom cannot be told"):
        build_panorama(photograph(world, camera(sweep(12), 550.0)), CLEAR, workers=8)


@pytest.mark.parametrize("count", [0, 1, 5])
def test_too_few_views_are_an_error(world, count):
    views = photograph(world, camera(sweep(5), 550.0))
    with pytest.raises(PanoramaError, match=f"{count} usable pictures"):
        build_panorama(Views(views.frames[:count], views.pictures[:count]), CLEAR, workers=2)


def solution(**changes):
    R = Rotation.from_euler("YXZ", sweep(12), degrees=True).as_matrix()
    good = Turning(
        pictures=np.arange(12), R=R, f=np.full(12, 550.0), centre=np.tile([480.0, 270.0], (12, 1)),
        lens=(0.12, -0.15), error_px=np.full(500, 0.5), f_doubt=np.full(12, 0.003), settled=True,
    )  # fmt: skip
    return replace(good, **changes)


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"error_px": np.full(500, 2.2)}, "do not fit together"),
        ({"error_px": np.full(500, np.nan)}, "do not fit together"),
        ({"settled": False}, "did not settle"),
        ({"f": np.full(12, 5.0)}, "zoom"),
        ({"f": np.r_[np.full(11, 550.0), 9000.0]}, "zoom"),
        ({"f_doubt": np.r_[np.full(11, 0.003), 0.2]}, "zoom"),
        ({"R": np.tile(np.eye(3), (12, 1, 1))}, "hardly turns"),
        ({"lens": (1.3, 0.0)}, "lens"),
    ],
)
def test_a_bad_solution_is_refused(changes, message):
    _check(solution())
    with pytest.raises(PanoramaError, match=message):
        _check(solution(**changes))


@pytest.mark.parametrize(
    ("changes", "kept"),
    [
        ({}, "second"),
        ({"settled": False}, "first"),
        ({"error_px": np.full(500, 2.2)}, "first"),
        ({"f_doubt": np.r_[np.full(11, 0.003), 0.2]}, "second"),  # solved again without that one
        ({"f_doubt": np.full(12, 0.2)}, "first"),
        ({"lens": (1.3, 0.0)}, "first"),
        ({"pictures": np.arange(8), "few": True}, "first"),
    ],
)
def test_the_first_solution_stays_if_the_one_with_an_offset_is_bad(monkeypatch, changes, kept):
    changes = dict(changes)
    few = changes.pop("few", False)
    second = solution(ahead=0.03, **changes)
    if few:
        second = replace(second, R=second.R[:8], f=second.f[:8], f_doubt=second.f_doubt[:8])
    good = solution(ahead=0.03)
    seconds = iter([second, good])
    monkeypatch.setattr(
        panorama_module,
        "solve_turning",
        lambda matches, down=None, start=None: solution() if down is None else next(seconds),
    )
    turning, first_linked = _solve_ahead([], 12)
    assert turning.ahead == (0.03 if kept == "second" else 0)
    assert first_linked.tolist() == list(range(12))


def test_measurements_say_how_good_it_is(world):
    _, _, got = build_panorama(photograph(world, camera(sweep(12), 550.0)), CLEAR, workers=4)
    assert got["pictures"] == got["linked"] == 12
    assert 0 < got["median_error_px"] < 0.6
    assert got["pan_deg"] == pytest.approx(90, abs=1)
    assert got["least_f"] == pytest.approx(550, rel=0.01)
    assert got["most_f"] == pytest.approx(550, rel=0.01)
    assert 0 < got["f_doubt"] < 0.02
    assert got["lens_ahead"] == pytest.approx(0, abs=0.002)
    assert got["even_sample"] == 0
    assert got["views"] == got["views_linked"] == 12
    assert got["unlinked_in_a_row"] == 0
    assert "first_unlinked_min" not in got


def test_the_picture_does_not_depend_on_how_many_rows_fit_in_memory(world, monkeypatch):
    views = photograph(world, camera(sweep(12), 550.0))
    whole = build_panorama(views, CLEAR, workers=4)[1]
    monkeypatch.setattr(panorama_module, "STACK_BYTES", 20_000_000)
    assert build_panorama(views, CLEAR, workers=4)[1] == whole


def test_more_than_255_pictures_of_one_place():
    # Counted in 8 bits, 300 would look like 44 and the darkest pictures would win.
    pictures = [np.full((540, 960, 3), 50 if k < 100 else 200, np.uint8) for k in range(300)]
    meta = PanoMeta(
        yaw0=-0.1, pitch0=-0.05, step=0.01, width=20, height=10,
        frames=[PanoFrame(t=k, f=550, R=np.eye(3).tolist()) for k in range(300)],
    )  # fmt: skip
    assert (_render(pictures, CLEAR, meta, 4, lambda done: None) == 200).all()


@pytest.mark.ffmpeg
def test_views_skip_the_black_between_files(make_video):
    # White for the first second, then black.
    video = make_video("v.mp4", draw=",drawbox=color=white:t=fill:enable='lt(t,1)'")
    views = sample_views(video, count=12, workers=2)
    assert views.frames == [2, 7, 12, 17, 22, 27]
    assert views.pictures[0].shape == (540, 960, 3)
