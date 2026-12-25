"""The camera step: what it hands to the tracker and what it keeps. The tracker has its own tests."""

import cv2
import numpy as np
import pytest
from fakes import go, settings, step

from film_core.camera import Camera
from film_core.field_fit import FieldFit, PanoFrame, PanoMeta
from film_core.settings import LineColour
from film_vision.camera_track import CameraTrackError
from film_vision.media import MediaError
from film_vision.track_quality import Quality
from video_worker import pipeline
from video_worker.pipeline import CAMERA, PIPELINE
from video_worker.steps import State

LEVEL = np.array([[1.0, 0, 0], [0, 0, -1], [0, 1, 0]])
PANO = PanoMeta(
    yaw0=-1.5, pitch0=-0.4, step=0.0015, width=2000, height=900, lens=(0.1, -0.1),
    frames=[PanoFrame(t=0, f=500, R=np.eye(3).tolist())],
)  # fmt: skip
FIT = FieldFit(np.array([0.0, -30, 4]), LEVEL, {"spot": 0.1})
COLOUR = LineColour(hue=(18, 38), sat=(91, 255), val=(111, 255))
MASK = np.full((540, 960), 255, np.uint8)
FIELD = settings(field={"length_m": 72, "width_m": 48, "snap_lines": ["touchlines"]})


def _write(ctx, files):
    for name, data in files.items():
        ctx.output(name).write_bytes(data if isinstance(data, bytes) else data.encode())


def before(tmp_path):
    FIT.save(tmp_path / "fit.json")
    made = {
        "prepare": ((), {"video.mp4": b"video"}),
        "panorama": (
            ("prepare",),
            {
                "panorama.json": PANO.model_dump_json(),
                "overlay.png": cv2.imencode(".png", MASK)[1].tobytes(),
            },
        ),
        "field": (
            ("panorama",),
            {
                "fit.json": (tmp_path / "fit.json").read_bytes(),
                "line_colour.json": COLOUR.model_dump_json(),
            },
        ),
    }
    return [
        step(name, needs, lambda ctx, files=files: _write(ctx, files), outputs=tuple(files))
        for name, (needs, files) in made.items()
    ]


def track(spike=0.0, n=20):
    turned = np.deg2rad(np.where(np.arange(n) == 10, spike, 0))
    R = [
        np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]) for a in turned
    ]
    centre = np.tile([484.0, 300], (n, 1))
    return Camera(np.arange(n) / 10, LEVEL @ R, np.full(n, 600.0), np.ones(n), FIT.camera_m, centre)


def test_camera_is_in_the_pipeline():
    assert CAMERA in PIPELINE
    assert set(CAMERA.needs) == {"prepare", "panorama", "field"}


def test_hands_everything_to_the_tracker_and_saves_a_smoothed_track(storage, tmp_path, monkeypatch):
    given = {}

    def fake(video, setup, parts, on_progress):
        given.update(video=video.read_bytes(), setup=setup, parts=parts)
        on_progress(3, 20)
        return track(spike=0.5), Quality({"lost": 0.25}, ("Look at minute 3.",))

    monkeypatch.setattr(pipeline, "track_camera", fake)
    result, seen = go([*before(tmp_path), CAMERA], storage, FIELD)
    assert result.states["camera"] == State.DONE, result.errors
    assert given["video"] == b"video"
    assert given["parts"] == 8
    setup = given["setup"]
    assert setup.pano == PANO
    assert setup.colour == COLOUR
    assert setup.field.snap_lines == ["touchlines"]
    np.testing.assert_array_equal(setup.mask, MASK)
    np.testing.assert_allclose(setup.fit.camera_m, FIT.camera_m)
    saved = Camera.load(storage.path("camera/camera.npz"))
    assert np.abs(saved.R - track().R).max() < 1e-6  # the spike is gone
    np.testing.assert_allclose(saved.centre, track().centre)
    assert result.records["camera"].measurements == {"lost": 0.25}
    assert result.records["camera"].warnings == ["Look at minute 3."]
    assert any(e.progress and e.progress.done == 3 for e in seen.events)


@pytest.mark.parametrize("error", [CameraTrackError("no place"), MediaError("frame 3 is bad")])
def test_the_trackers_own_errors_are_explained(storage, tmp_path, monkeypatch, error):
    def fail(*args, **kwargs):
        raise error

    monkeypatch.setattr(pipeline, "track_camera", fail)
    result, _ = go([*before(tmp_path), CAMERA], storage, FIELD)
    assert result.states["camera"] == State.FAILED
    assert str(error) in str(result.errors["camera"])
