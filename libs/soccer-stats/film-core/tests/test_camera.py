import numpy as np
import pandas as pd
import pytest
from pandas.testing import assert_frame_equal
from scipy.spatial.transform import Rotation

from film_core.camera import Camera, place, place_error
from film_core.lens import rays_to_pixels

FPS = 30.0
LEVEL = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)  # looks along +Y, image right is +X


def pose(pan_deg, tilt_deg=8.0):
    """World to camera: turned `pan_deg` to the right and `tilt_deg` down."""
    return Rotation.from_euler("yx", [-pan_deg, tilt_deg], degrees=True).as_matrix() @ LEVEL


def camera(pans, f=500.0, flag=None, t=None):
    n = len(pans)
    return Camera(
        t=np.arange(n) / FPS if t is None else t,
        R=np.array([pose(pan) for pan in pans]),
        f=np.broadcast_to(np.asarray(f, float), n),
        flag=np.zeros(n, int) if flag is None else flag,
        C=[0.0, -30.0, 4.0],
    )


def angle_deg(a, b):
    return np.degrees(Rotation.from_matrix(a @ np.swapaxes(b, -1, -2)).magnitude())


def test_the_middle_pixel_is_where_the_camera_points():
    cam = camera([0.0])
    assert cam.to_field(0, [960, 540]) == pytest.approx([0, -30 + 4 / np.tan(np.radians(8))])


def test_image_right_is_plus_x_and_lower_is_nearer():
    cam = camera([0.0])
    left, right, low = cam.to_field(0, [[800, 600], [1100, 600], [960, 900]])
    assert left[0] < 0 < right[0]
    assert low[1] < left[1]


def test_focal_length_is_for_the_960_wide_picture():
    cam = camera([0.0], f=480.0)  # so the half width, 960 px at full size, is 45 degrees
    ground = cam.to_field(0, [1920, 540])
    ray = pose(0) @ (np.r_[ground, 0] - cam.C)
    assert ray[0] / ray[2] == pytest.approx(1)


@pytest.mark.parametrize("t", [0.0, 0.5 / FPS, 1.3 / FPS, -5, 99])
def test_field_to_image_and_back(t):
    cam = camera([-20, -19, -17.5], f=[500, 510, 530])
    XY = np.array([[-15.0, 10], [-8, 20], [-12, -5], [-30, 24]])
    uv = cam.to_image(t, XY)
    assert np.isfinite(uv).all()
    assert np.abs(cam.to_field(t, uv) - XY).max() < 1e-6


def test_scalar_and_array_times_agree():
    cam = camera([0, 1, 2, 3])
    t = np.array([0.0, 0.05, 0.1])
    uv = np.array([[500.0, 700], [900, 800], [1200, 600]])
    each = np.array([cam.to_field(a, b) for a, b in zip(t, uv, strict=True)])
    assert cam.to_field(0.05, uv[1]).shape == (2,)
    np.testing.assert_allclose(cam.to_field(t, uv), each)
    np.testing.assert_allclose(cam.to_field(t, uv[0])[0], each[0])
    assert cam.to_image(t, [0, 0]).shape == (3, 2)
    assert cam.to_field([], np.empty((0, 2))).shape == (0, 2)


def test_samples_are_sorted_by_time():
    pans = [0.0, 1, 2, 3]
    order = [2, 0, 3, 1]
    mixed = camera([pans[i] for i in order], flag=order, t=np.array(order) / FPS)
    assert mixed.t.tolist() == sorted(mixed.t)
    assert mixed.flag.tolist() == [0, 1, 2, 3]
    np.testing.assert_allclose(mixed.R, camera(pans).R)


def test_times_outside_the_track_use_the_nearest_end():
    cam = camera([0.0, 5, 10])
    uv = [1000, 700]
    np.testing.assert_allclose(cam.to_field(-3, uv), cam.to_field(0, uv))
    np.testing.assert_allclose(cam.to_field(100, uv), cam.to_field(2 / FPS, uv))


def test_a_repeated_time_or_a_single_sample_still_works():
    twice = camera([0.0, 0, 5], t=np.array([0, 0, 1.0]))
    assert np.isfinite(twice.to_field([0, 0.5, 1], [960, 700])).all()
    assert np.isfinite(camera([0.0]).to_field([-1, 0, 1], [960, 700])).all()


def test_an_unknown_time_gives_no_position():
    assert np.isnan(camera([0.0, 1]).to_field(np.nan, [960, 700])).all()


def test_pixels_at_or_above_the_horizon_have_no_field_position():
    cam = camera([0.0])
    horizon = 540 - 1000 * np.tan(np.radians(8))
    out = cam.to_field(0, [[960, horizon + 1], [960, horizon - 1], [960, 0]])
    assert np.isfinite(out[0]).all()
    assert np.isnan(out[1:]).all()


def test_pixels_stay_right_while_the_horizon_crosses_the_picture_corner():
    # The top left pixel goes from below the horizon to above it between these two samples.
    cam = Camera(
        t=[0, 1], R=[pose(0, 28.0), pose(0, 28.8)], f=[500, 500], flag=[0, 0], C=[0, -30, 4]
    )
    want = Camera(t=[0], R=[pose(0, 28.4)], f=[500], flag=[0], C=[0, -30, 4])
    assert cam.to_field(0.5, [960, 900]) == pytest.approx(want.to_field(0, [960, 900]), abs=0.01)


def test_field_points_behind_the_camera_have_no_pixel():
    uv = camera([0.0]).to_image(0, [[0, 0], [0, -60]])
    assert np.isfinite(uv[0]).all()
    assert np.isnan(uv[1]).all()


def test_bad_tracks_are_refused():
    with pytest.raises(ValueError, match="no samples"):
        Camera(t=[], R=np.empty((0, 3, 3)), f=[], flag=[], C=[0, -30, 4])
    with pytest.raises(ValueError, match="above the ground"):
        Camera(t=[0], R=[LEVEL], f=[500], flag=[0], C=[0, -30, -4])


@pytest.mark.parametrize("f", [0.0, -500.0, np.nan, np.inf])
def test_a_focal_length_must_be_a_positive_number(f):
    with pytest.raises(ValueError, match="focal length"):
        camera([0.0, 1], f=[500, f])


def test_save_and_load(tmp_path):
    cam = camera([0.0, 1, 2], f=[500, 510, 520], flag=[0, 1, 3])
    cam.save(tmp_path / "camera.npz")
    back = Camera.load(tmp_path / "camera.npz")
    for name in ("t", "R", "f", "flag", "C"):
        np.testing.assert_array_equal(getattr(back, name), getattr(cam, name))
    with np.load(tmp_path / "camera.npz") as saved:
        assert set(saved.files) == {"t", "R", "f", "flag", "C", "work"}
        assert saved["work"].tolist() == [960, 540]


def test_load_refuses_another_picture_size(tmp_path):
    cam = camera([0.0])
    np.savez(tmp_path / "c.npz", t=cam.t, R=cam.R, f=cam.f, flag=cam.flag, C=cam.C, work=(640, 360))
    with pytest.raises(ValueError, match="960"):
        Camera.load(tmp_path / "c.npz")


def test_load_warns_about_a_dropped_ground_scale(tmp_path):
    cam = camera([0.0])
    np.savez(
        tmp_path / "c.npz", t=cam.t, R=cam.R, f=cam.f, flag=cam.flag, C=cam.C, ground_scale=(1, 2)
    )
    with pytest.warns(UserWarning, match="ground_scale"):
        Camera.load(tmp_path / "c.npz")


def test_smoothed_removes_a_one_sample_spike():
    pans = np.zeros(61)
    pans[30] = 0.5
    cam = camera(pans)
    smooth = cam.smoothed()
    assert angle_deg(smooth.R, np.broadcast_to(pose(0), smooth.R.shape)).max() < 0.02
    assert angle_deg(cam.R[30], pose(0)) == pytest.approx(0.5)  # the input is not changed


def test_smoothed_leaves_a_steady_pan():
    pans = np.arange(300) * 0.2  # 6 degrees a second
    cam = camera(pans)
    away = angle_deg(cam.smoothed().R, cam.R)
    # The filter windows run past the first and last samples, so those are pulled inward.
    assert away[10:-10].max() < 0.02


def test_smoothed_removes_a_zoom_spike():
    f = np.full(61, 500.0)
    f[30] = 520
    assert camera(np.zeros(61), f=f).smoothed().f == pytest.approx(500, abs=0.1)


def test_smoothed_spreads_drift_back_from_a_reset():
    # The frame-to-frame fit drifts 0.02 degrees a sample until the reset at 40 puts it right.
    pans = np.r_[np.arange(40) * 0.02, np.zeros(41)]
    flag = np.zeros(81, int)
    flag[[0, 40]] = 1
    drifted = camera(pans, flag=flag)
    fixed = drifted.smoothed()
    steps = angle_deg(fixed.R[1:], fixed.R[:-1])
    assert angle_deg(fixed.R[35], pose(0)) < 0.1 < angle_deg(drifted.R[35], pose(0))
    assert steps.max() < 0.05


def test_smoothed_leaves_lost_samples_alone():
    pans = np.zeros(61)
    pans[20:30] = 40.0
    flag = np.zeros(61, int)
    flag[20:30] = 3
    cam = camera(pans, flag=flag)
    smooth = cam.smoothed()
    np.testing.assert_allclose(smooth.R[20:30], cam.R[20:30], atol=1e-12)
    assert angle_deg(smooth.R[15:20], np.broadcast_to(pose(0), (5, 3, 3))).max() < 1e-4


def boxes(**columns):
    return pd.DataFrame(
        {
            "t": [0.0, 0.0],
            "x1": [900.0, 900.0],
            "y1": [600.0, 600.0],
            "x2": [940.0, 940.0],
            "y2": [700.0, 700.0],
        }
        | columns
    )


def test_place_uses_feet_for_people_and_the_centre_for_the_ball():
    cam = camera([0.0, 1])
    out = place(boxes(track_id=[1, 2], role=["us", "ball"]), cam)
    np.testing.assert_allclose(out.loc[0, ["X", "Y"]].astype(float), cam.to_field(0, [920, 700]))
    np.testing.assert_allclose(out.loc[1, ["X", "Y"]].astype(float), cam.to_field(0, [920, 650]))


def test_place_without_roles_tells_people_by_their_track_id():
    cam = camera([0.0, 1])
    people, ball = place(boxes(track_id=[1, 2]), cam), place(boxes(), cam)
    assert people.Y[0] == pytest.approx(cam.to_field(0, [920, 700])[1])
    assert ball.Y[0] == pytest.approx(cam.to_field(0, [920, 650])[1])


def test_place_reads_a_missing_role_as_not_the_ball():
    cam = camera([0.0, 1])
    role = pd.array([None, "ball"], dtype="string")
    out = place(boxes(track_id=[1, 2], role=role), cam)
    assert out.Y[0] == pytest.approx(cam.to_field(0, [920, 700])[1])
    assert out.Y[1] == pytest.approx(cam.to_field(0, [920, 650])[1])


def test_place_keeps_the_input_and_its_index():
    given = boxes(track_id=[1, 2])
    given.index = [7, 3]
    before = given.copy(deep=True)
    out = place(given, camera([0.0]))
    assert_frame_equal(given, before)
    assert_frame_equal(out[before.columns], before)
    assert out.dtypes[["X", "Y", "lost"]].astype(str).tolist() == ["float64", "float64", "bool"]


def test_place_marks_rows_nearest_a_lost_sample():
    cam = camera([0.0, 0, 0], flag=[0, 3, 0], t=[0, 1, 2])
    given = pd.concat([boxes(track_id=[1, 2])] * 3, ignore_index=True)
    given["t"] = [0.0, 0.4, 0.6, 1.4, 1.6, 9]
    assert place(given, cam).lost.tolist() == [False, False, True, True, False, False]


def test_place_an_empty_table():
    out = place(boxes(track_id=[1, 2]).iloc[:0], camera([0.0]))
    assert len(out) == 0
    assert {"X", "Y", "lost"} <= set(out.columns)


BENT = (0.13, -0.16)


def bent_camera(pans, centres=(480.0, 320.0), f=600.0, flag=None):
    """Like `camera`, with a bent lens and the optical centre off the picture's middle."""
    n = len(pans)
    plain = camera(pans, f=f, flag=flag)
    centre = np.broadcast_to(np.asarray(centres, float), (n, 2))
    return Camera(plain.t, plain.R, plain.f, plain.flag, plain.C, centre=centre, lens=BENT)


def test_centre_and_lens_agree_with_the_lens_module():
    cam = bent_camera([5.0], centres=(490.0, 330.0))
    XY = np.array([[0.0, -5], [10, 15], [-6, 3]])
    rays = (np.c_[XY, np.zeros(3)] - cam.C) @ pose(5.0).T
    want = 2 * rays_to_pixels(rays, 600.0, (490.0, 330.0), BENT)
    np.testing.assert_allclose(cam.to_image(0, XY), want, atol=1e-4)
    np.testing.assert_allclose(cam.to_field(0, want), XY, atol=1e-4)


@pytest.mark.parametrize("t", [0.0, 0.5 / FPS, 1.3 / FPS, -5, 99])
def test_there_and_back_with_a_centre_that_moves(t):
    cam = bent_camera(
        [-20, -19, -17.5], centres=[(480, 270), (486, 300), (490, 341)], f=[540, 600, 735]
    )
    XY = np.array([[-15.0, 10], [-8, 20], [-12, -5], [-30, 24]])
    uv = cam.to_image(t, XY)
    assert np.isfinite(uv).all()
    assert np.abs(cam.to_field(t, uv) - XY).max() < 1e-4


def test_many_times_agree_with_one_at_a_time_through_a_lens():
    cam = bent_camera([0, 1, 2, 3], centres=[(480, 270 + 10 * k) for k in range(4)])
    t = np.array([0.0, 0.05, 0.1])
    uv = np.array([[500.0, 700], [900, 800], [1200, 700]])
    each = np.array([cam.to_field(a, b) for a, b in zip(t, uv, strict=True)])
    np.testing.assert_allclose(cam.to_field(t, uv), each)
    back = np.array([cam.to_image(a, b) for a, b in zip(t, each, strict=True)])
    np.testing.assert_allclose(cam.to_image(t, each), back)


def test_a_lens_keeps_the_rules_for_positions_that_do_not_exist():
    cam = bent_camera([0.0, 1])
    assert np.isnan(cam.to_field(0, [[960, 0]])).all()  # above the horizon
    assert np.isnan(cam.to_image(0, [[0, -60]])).all()  # behind the camera
    assert np.isnan(cam.to_field(np.nan, [960, 900])).all()
    assert np.isnan(cam.to_field(0, [9000, 9000])).all()  # beyond what the lens can show


def test_place_uses_the_lens_and_the_centre():
    cam = bent_camera([0.0, 1])
    out = place(boxes(track_id=[1, 2]), cam)
    np.testing.assert_allclose(out.loc[0, ["X", "Y"]].astype(float), cam.to_field(0, [920, 700]))


def test_save_and_load_a_lens_and_centres(tmp_path):
    cam = bent_camera([0.0, 1], centres=[(480, 270), (486, 300)])
    cam.save(tmp_path / "camera.npz")
    back = Camera.load(tmp_path / "camera.npz")
    np.testing.assert_array_equal(back.centre, cam.centre)
    assert back.lens == BENT


def test_samples_with_centres_are_sorted_by_time_too():
    mixed = Camera(
        [1, 0], [pose(1), pose(0)], [500, 500], [0, 0], [0, -30, 4], centre=[(1, 1), (0, 0)]
    )
    assert mixed.centre.tolist() == [[0, 0], [1, 1]]


def test_a_centre_must_be_a_number():
    with pytest.raises(ValueError, match="centre"):
        bent_camera([0.0], centres=(np.nan, 270))


def test_smoothing_does_not_tear_the_centre_from_the_tilt():
    # A centre 20 pixels lower with the camera tilted down as much shows nearly the same picture.
    # The tracker cannot tell the two apart well, so it jumps between them, here while the
    # camera also turns down steadily.
    rng = np.random.default_rng(3)
    n = 41
    down = np.where(rng.random(n) < 0.4, 20.0, 0.0)
    t = np.arange(n) / 10
    truth, away = 6 + t * 10 / 4, np.degrees(np.arctan((down + 30) / 600) - np.arctan(30 / 600))
    smooth = Camera(
        t, [pose(0, tilt) for tilt in truth + away], np.full(n, 600.0), np.ones(n, int),
        [0, -30, 4], centre=np.c_[np.full(n, 480.0), 300 + down], lens=BENT,
    ).smoothed(3, 0.7)  # fmt: skip
    want = Camera(
        t, [pose(0, tilt) for tilt in truth], np.full(n, 600.0), np.ones(n, int), [0, -30, 4],
        centre=(480, 300) * np.ones((n, 2)), lens=BENT,
    )  # fmt: skip
    seen = smooth.to_image(t, want.to_field(t, [960, 540]))
    assert np.abs(seen - [960, 540])[3:-3].max() < 1.0


def test_smoothed_removes_a_spike_of_the_centre():
    centres = np.tile([480.0, 300.0], (61, 1))
    centres[30] += 15
    smooth = bent_camera(np.zeros(61), centres=centres).smoothed()
    np.testing.assert_allclose(smooth.centre, np.tile([480.0, 300.0], (61, 1)), atol=0.1)
    assert smooth.lens == BENT


def test_the_error_of_a_place_grows_with_the_distance_and_is_mostly_in_depth():
    cam = camera([0.0], f=800.0)
    feet = cam.to_image(0, [[0.0, -10], [0, 25], [10, 25]])
    boxes = pd.DataFrame(feet, columns=["x2", "y2"]).assign(t=0.0)
    boxes = boxes.assign(x1=boxes.x2, y1=boxes.y2 - 50)
    error = place_error(boxes, cam, pixels=1)
    # Depth changes by distance squared over height and focal length for each pixel.
    assert error.err_y[1] == pytest.approx(55**2 / 4 / 1600, rel=0.1)
    assert error.err_y[0] < 0.1 and error.err_x[1] < 0.01 < error.err_x[2] < error.err_y[2]
    high = boxes.assign(y2=100.0)
    assert place_error(high, cam).isna().all(axis=None)


@pytest.mark.parametrize("lens", [(0.0, 0.0), (0.12, -0.15)])
def test_homographies_put_the_field_where_the_camera_shows_it(lens):
    level = np.array([[1.0, 0, 0], [0, 0, -1], [0, 1, 0]])
    R = [Rotation.from_euler("yx", [pan, 10], degrees=True).as_matrix() @ level for pan in (0, 25)]
    cam = Camera([0, 1], R, [600, 900], [1, 1], (0, -30, 4), [(486, 300), (480, 280)], lens)
    pixels = np.stack(np.meshgrid(np.arange(100, 1900, 100), np.arange(500, 1080, 60)), axis=-1)
    for t, H in zip((0.0, 0.5, 1.0), cam.homographies([0.0, 0.5, 1.0]), strict=True):
        ground = cam.to_field(t, pixels.reshape(-1, 2).astype(float))
        at = np.c_[ground, np.ones(len(ground))] @ H.T
        assert (at[:, 2] > 0).all()
        off = np.linalg.norm(at[:, :2] / at[:, 2:] - pixels.reshape(-1, 2), axis=1)
        assert off.max() < (12 if any(lens) else 1e-6), off.max()
