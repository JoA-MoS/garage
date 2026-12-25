import json
import re
from itertools import combinations

import numpy as np
import pytest
from pydantic import ValidationError
from scipy.spatial.transform import Rotation

from film_core.field_fit import FieldFit, FieldFitError, PanoFrame, PanoMeta, fit_field
from film_core.settings import FieldSettings

L, W, GOAL = 72.0, 48.0, 5.6
CAMERA = (0.0, -30.0, 4.0)
WHERE = {
    "c_nl": (-L / 2, -W / 2),
    "c_nr": (L / 2, -W / 2),
    "c_fl": (-L / 2, W / 2),
    "c_fr": (L / 2, W / 2),
    "h_n": (0, -W / 2),
    "h_f": (0, W / 2),
    "spot": (0, 0),
    "gl_n": (-L / 2, -GOAL / 2),
    "gl_f": (-L / 2, GOAL / 2),
    "gr_n": (L / 2, -GOAL / 2),
    "gr_f": (L / 2, GOAL / 2),
}
NINE = [k for k in WHERE if k not in ("gl_f", "gr_f")]
LEVEL = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
TURN = Rotation.from_euler("yxz", [6, 4, 3], degrees=True).as_matrix() @ LEVEL
SIX = ["c_nl", "c_nr", "c_fl", "c_fr", "h_n", "h_f"]
PANO = PanoMeta(yaw0=-2.0, pitch0=-0.6, step=0.0013, width=3077, height=1300, frames=[])


def pixels(names, camera=CAMERA):
    rays = (np.array([(*WHERE[k], 0.0) for k in names]).reshape(-1, 3) - camera) @ TURN.T
    return dict(zip(names, PANO.ray_to_pixel(rays), strict=True))


def field(px, length=L):
    marks = {k: {"x": float(x), "y": float(y)} for k, (x, y) in px.items()}
    return FieldSettings(
        length_m=length, width_m=W, boxes={"goal_w": GOAL}, snap_lines=[], marks=marks
    )


def moved(px, name, right_deg=0.0, down_deg=0.0):
    shift = np.radians([right_deg, down_deg]) / PANO.step
    return px | {name: px[name] + shift}


def test_pano_pixels_and_rays():
    assert PANO.pixel_to_ray([2.0 / 0.0013, 0.6 / 0.0013]) == pytest.approx([0, 0, 1])
    right, down = PANO.pixel_to_ray([[2000, 461.54], [1538.46, 900]])
    assert right[0] > 0
    assert down[1] > 0
    xy = np.array([[0.0, 0], [2615, 999], [1200, 300]])
    rays = PANO.pixel_to_ray(xy)
    assert np.linalg.norm(rays, axis=1) == pytest.approx(1)
    np.testing.assert_allclose(PANO.ray_to_pixel(5 * rays), xy, atol=1e-8)


def test_pano_pixels_across_the_back():
    back = PanoMeta(yaw0=2.0, pitch0=-0.6, step=0.002, width=1500, height=600, frames=[])
    xy = np.array([[100.0, 300], [1400, 300]])  # yaw 2.2 and 4.8
    np.testing.assert_allclose(back.ray_to_pixel(back.pixel_to_ray(xy)), xy, atol=1e-8)


def test_pano_loads_the_saved_json_and_ignores_other_keys():
    text = json.dumps(
        {"src": "x", "yaw0": -1.5, "pitch0": -0.5, "step": 0.001, "width": 10, "height": 5}
        | {"frames": [{"t": 60.0, "f": 537.1, "R": np.eye(3).tolist()}]}
    )
    pano = PanoMeta.model_validate_json(text)
    assert pano.frames[0].f == 537.1
    assert np.array_equal(pano.frames[0].R, np.eye(3))
    assert not hasattr(pano, "src")


@pytest.mark.parametrize("wrong", [{"f": np.inf}, {"f": 0}, {"f": -1}, {"t": np.nan}])
def test_pano_frames_need_real_numbers(wrong):
    frame = {"t": 60.0, "f": 537.1, "R": np.eye(3).tolist()}
    PanoFrame(**frame)
    with pytest.raises(ValidationError):
        PanoFrame(**frame | wrong)


@pytest.mark.parametrize("camera", [CAMERA, (12.0, -40.0, 9.0), (-20.0, -26.0, 1.8)])
def test_recovers_the_camera_from_nine_exact_marks(camera):
    fit = fit_field(field(pixels(NINE, camera)), PANO)
    assert np.abs(fit.camera_m - camera).max() < 0.05
    np.testing.assert_allclose(fit.R_world_to_pano, TURN, atol=1e-3)
    assert set(fit.error_deg) == set(NINE)
    assert max(fit.error_deg.values()) < 0.01


def test_small_marking_errors_are_accepted():
    rng = np.random.default_rng(1)
    px = {k: xy + rng.normal(0, 3, 2) for k, xy in pixels(list(WHERE)).items()}
    fit = fit_field(field(px), PANO)
    assert np.abs(fit.camera_m - CAMERA).max() < 1.0
    assert 0 < max(fit.error_deg.values()) < 1


@pytest.mark.parametrize("count", [0, 1, 3, 5])
def test_too_few_marks(count):
    with pytest.raises(FieldFitError) as error:
        fit_field(field(pixels(NINE[:count])), PANO)
    was = "was" if count == 1 else "were"
    assert str(error.value) == f"Mark at least 6 field points; {count} {was} given"


@pytest.mark.parametrize("name", list(WHERE))
@pytest.mark.parametrize("shift", [{"right_deg": 15}, {"right_deg": -15}, {"down_deg": 15}])
def test_a_moved_mark_is_named(name, shift):
    with pytest.raises(FieldFitError) as error:
        fit_field(field(moved(pixels(list(WHERE)), name, **shift)), PANO)
    message = str(error.value)
    assert [k for k in WHERE if f'"{k}"' in message] == [name]
    off = float(re.search(r"([\d.]+) degrees", message).group(1))
    assert 10 < off < 17


@pytest.mark.parametrize("name", ["c_nl", "h_n", "spot", "gr_n"])
def test_a_moved_mark_among_nine_with_marking_errors_is_named(name):
    rng = np.random.default_rng(2)
    px = {k: xy + rng.normal(0, 3, 2) for k, xy in pixels(NINE).items()}
    with pytest.raises(FieldFitError, match=f'"{name}"'):
        fit_field(field(moved(px, name, right_deg=6)), PANO)


def test_the_message_holds_only_the_mark_and_its_error():
    px = moved(pixels(list(WHERE)), "c_fr", right_deg=15)
    with pytest.raises(FieldFitError) as error:
        fit_field(field(px), PANO)
    assert len(re.findall(r"\d+(?:\.\d+)?", str(error.value))) == 1


def test_a_wrong_field_size_is_an_error():
    with pytest.raises(FieldFitError, match="as a whole do not fit the field size"):
        fit_field(field(pixels(list(WHERE)), length=110), PANO)


def test_six_marks_give_the_right_camera():
    for names in list(combinations(WHERE, 6))[::10]:
        fit = fit_field(field(pixels(list(names))), PANO)
        assert np.abs(fit.camera_m - CAMERA).max() < 0.05, names


@pytest.mark.parametrize("name", SIX)
@pytest.mark.parametrize(
    "shift", [{"right_deg": 15}, {"right_deg": -15}, {"down_deg": 15}, {"down_deg": -15}]
)
def test_a_moved_mark_among_six_is_named(name, shift):
    with pytest.raises(FieldFitError, match=f'Mark "{name}" is'):
        fit_field(field(moved(pixels(SIX), name, **shift)), PANO)


def test_marks_far_from_the_camera_that_do_not_fix_it_are_refused():
    names = ["c_fl", "c_fr", "h_f", "gl_f", "gr_f", "spot"]
    with pytest.raises(FieldFitError, match="do not fix the camera"):
        fit_field(field(pixels(names, (0.0, -300.0, 4.0))), PANO)


def test_a_stretched_panorama_is_not_blamed_on_one_mark():
    # Focal lengths estimated too short make every angle too wide.
    middle = PANO.ray_to_pixel([0, 0, 1])
    px = pixels(list(WHERE), (0.0, -30.4, 4.05))
    px = {k: middle + (xy - middle) * (1.11, 1.28) for k, xy in px.items()}
    with pytest.raises(FieldFitError) as error:
        fit_field(field(px), PANO)
    message = str(error.value)
    assert message.startswith("The marks as a whole do not fit the field size")
    assert "panorama" in message
    assert "fits worst" in message


def test_two_wrong_marks_are_not_put_down_to_the_field_size_alone():
    px = moved(moved(pixels(list(WHERE)), "c_nl", right_deg=15), "c_fr", down_deg=15)
    with pytest.raises(FieldFitError, match="as a whole .* or more than one mark is wrong"):
        fit_field(field(px), PANO)


@pytest.mark.parametrize("xy", [(-1, 300), (3078, 300), (900, -1), (900, 1301)])
def test_a_mark_outside_the_panorama_is_named(xy):
    with pytest.raises(FieldFitError) as error:
        fit_field(field(pixels(NINE) | {"spot": xy}), PANO)
    assert str(error.value) == 'Mark "spot" is outside the panorama. Mark it again'


def test_save_and_load(tmp_path):
    fit = fit_field(field(pixels(NINE)), PANO)
    fit.save(tmp_path / "field_fit.json")
    back = FieldFit.load(tmp_path / "field_fit.json")
    np.testing.assert_array_equal(back.camera_m, fit.camera_m)
    np.testing.assert_array_equal(back.R_world_to_pano, fit.R_world_to_pano)
    assert back.error_deg == fit.error_deg


def zooms(*frames):
    """A panorama whose frames have these (focal length, centre)."""
    turn = np.eye(3).tolist()
    return PanoMeta(
        yaw0=0, pitch0=0, step=0.001, width=10, height=10,
        frames=[PanoFrame(t=0, f=f, R=turn, centre=centre) for f, centre in frames],
    )  # fmt: skip


def test_the_centre_follows_the_zoom():
    level = [(540, (485, 264)), (541, (484, 262)), (539, (486, 266)), (740, (488, 342))]
    pano = zooms(*level, (541, (500, 300)))  # one frame that is off does not count
    assert pano.centre_at(540) == pytest.approx([485.5, 265])
    assert pano.centre_at(740) == pytest.approx([488, 342])
    between = pano.centre_at(640)
    assert 290 < between[1] < 315
    # Nothing is known beyond the zooms seen, so the nearest is used.
    assert pano.centre_at(300) == pytest.approx(pano.centre_at(540))
    assert pano.centre_at(2000) == pytest.approx([488, 342])
    many = pano.centre_at(np.array([300, 640, 2000]))
    np.testing.assert_allclose(many[1], between)


def test_a_panorama_with_one_zoom_has_one_centre():
    assert zooms((540, (485, 264))).centre_at(900) == pytest.approx([485, 264])
