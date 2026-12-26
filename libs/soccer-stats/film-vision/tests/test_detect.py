import hashlib
import json
import os
import subprocess
import sys
import types

import numpy as np
import pytest

from film_vision import detect
from film_vision.detect import (
    BallDetector,
    Detection,
    DetectorError,
    PersonDetector,
    engine_path,
    letterbox_shape,
)

FRAME = np.zeros((1080, 1920, 3), np.uint8)
FRAME_HW = (1080, 1920)


def fake_ultralytics(monkeypatch, model):
    """Puts `model` in the place of YOLO; returns what stands for the usage reports."""
    reports = types.SimpleNamespace(enabled=True)
    monkeypatch.setitem(sys.modules, "ultralytics", types.SimpleNamespace(YOLO=model))
    monkeypatch.setitem(sys.modules, "ultralytics.utils", types.SimpleNamespace())
    events = types.SimpleNamespace(events=reports)
    monkeypatch.setitem(sys.modules, "ultralytics.utils.events", events)
    return reports


class Values:
    def __init__(self, values):
        self.values = np.asarray(values, dtype=np.float32)

    def cpu(self):
        return self

    def numpy(self):
        return self.values


class FakeYOLO:
    """Stands in for `ultralytics.YOLO`; a file with "stale" in it does not load."""

    def __init__(self, weights, task=None):
        if weights.endswith(".engine"):
            with open(weights, "rb") as file:
                if b"stale" in file.read():
                    raise RuntimeError("engine deserialization failed")
        self.weights = weights
        self.calls = []

    def predict(self, frames, **options):
        self.calls.append((len(frames), options))
        boxes = types.SimpleNamespace(xyxy=Values([[0, 0, 10, 20]]), conf=Values([0.5]))
        return [types.SimpleNamespace(boxes=boxes) for _ in frames]


@pytest.fixture
def exports(monkeypatch, tmp_path):
    """Fakes Ultralytics, TensorRT and the export; gives the list of exports made."""
    made = []

    def export(imgsz, batch, frame_hw):
        made.append((imgsz, batch, frame_hw))
        write_engine(batch)

    folder, weights = tmp_path / "weights", b"weights"
    folder.mkdir()

    def download(path):
        path.write_bytes(weights)

    fake_ultralytics(monkeypatch, FakeYOLO)
    downloads = types.SimpleNamespace(attempt_download_asset=download)
    monkeypatch.setitem(sys.modules, "ultralytics.utils.downloads", downloads)
    monkeypatch.setattr(detect, "WEIGHTS_DIR", folder)
    monkeypatch.setattr(detect, "WEIGHTS_SHA256", hashlib.sha256(weights).hexdigest())
    monkeypatch.setattr(detect, "tensorrt_version", lambda: "10.16")
    monkeypatch.setattr(detect, "export_engine", export)
    return made


def write_engine(batch, body=b"engine"):
    header = json.dumps({"imgsz": [736, 1280], "batch": batch}).encode()
    path = engine_path(1280, batch, FRAME_HW)
    path.write_bytes(len(header).to_bytes(4, "little") + header + body)
    return path


def test_letterbox_shape():
    assert letterbox_shape(1280, (1080, 1920)) == (736, 1280)
    assert letterbox_shape(1920, (1080, 1920)) == (1088, 1920)
    assert letterbox_shape(640, (640, 640)) == (640, 640)


def test_an_engine_is_named_after_all_it_depends_on(monkeypatch):
    monkeypatch.setattr(detect, "tensorrt_version", lambda: "10.16")
    name = engine_path(1280, 16, FRAME_HW).name
    assert name == "yolo26x-9fdd44a3-fp16-b16-736x1280-trt10.16.engine"
    monkeypatch.setattr(detect, "WEIGHTS_SHA256", "0" * 64)
    assert engine_path(1280, 16, FRAME_HW).name != name


def test_ultralytics_may_not_install_packages():
    code = "import os, film_vision.detect; print(os.environ['YOLO_AUTOINSTALL'])"
    env = {k: v for k, v in os.environ.items() if k != "YOLO_AUTOINSTALL"}
    told = subprocess.run([sys.executable, "-c", code], env=env, check=True, capture_output=True)
    assert told.stdout.strip() == b"false"


def test_an_engine_is_built_without_the_packages_that_simplify_it(monkeypatch, tmp_path):
    asked = []

    class Exporter(FakeYOLO):
        def export(self, **options):
            asked.append(options)
            (tmp_path / "built.engine").write_bytes(b"engine")
            return str(tmp_path / "built.engine")

    reports = fake_ultralytics(monkeypatch, Exporter)
    monkeypatch.setattr(detect, "WEIGHTS_DIR", tmp_path)
    monkeypatch.setattr(detect, "checked_weights", lambda: tmp_path / "yolo26x.pt")
    detect.export_engine(1920, 8, FRAME_HW)
    assert asked[0]["simplify"] is False and asked[0]["imgsz"] == [1088, 1920]
    assert engine_path(1920, 8, FRAME_HW).read_bytes() == b"engine"
    assert not reports.enabled


@pytest.mark.parametrize("version", [None, "10.16"])  # PyTorch and an engine
def test_no_usage_is_reported(exports, monkeypatch, version):
    monkeypatch.setattr(detect, "tensorrt_version", lambda: version)
    PersonDetector().detect_batch([FRAME])
    assert not sys.modules["ultralytics.utils.events"].events.enabled


def test_the_engine_is_built_once_and_reused(exports):
    detector = PersonDetector()
    assert detector.model is None  # nothing is loaded before the first batch
    found = detector.detect_batch([FRAME] * 2)
    assert found == [[Detection((0, 0, 10, 20), 0.5)]] * 2
    detector.detect_batch([FRAME] * 2)
    PersonDetector().detect_batch([FRAME] * 2)
    assert exports == [(1280, 2, FRAME_HW)]
    _, options = detector.model.calls[0]
    assert options["imgsz"] == [736, 1280] and options["conf"] == 0.3
    assert options["classes"] == [0] and options["quantize"] == 16
    assert not detector.slow


def test_the_ball_is_looked_for_at_full_size_and_doubtful_ones_are_given_too(exports):
    detector = BallDetector()
    detector.detect_batch([FRAME] * 8)
    assert exports == [(1920, 8, FRAME_HW)]
    _, options = detector.model.calls[0]
    assert options["classes"] == [32] and options["conf"] == 0.03 and options["max_det"] == 8


@pytest.mark.parametrize("version", [None, "10.16"])
def test_weights_that_are_not_the_right_file_are_never_used(exports, monkeypatch, version):
    monkeypatch.setattr(detect, "tensorrt_version", lambda: version)
    monkeypatch.setattr(detect, "export_engine", lambda *args: detect.checked_weights())
    (detect.WEIGHTS_DIR / "yolo26x.pt").write_bytes(b"something else")
    with pytest.raises(DetectorError, match="not the right one"):
        BallDetector().detect_batch([FRAME])


def test_weights_that_cannot_be_downloaded_are_explained(exports, monkeypatch):
    def fail(path):
        raise ConnectionError("no network")

    monkeypatch.setattr(sys.modules["ultralytics.utils.downloads"], "attempt_download_asset", fail)
    with pytest.raises(DetectorError, match="internet"):
        detect.checked_weights()


def test_batches_are_filled_up_or_cut_to_the_size_of_the_engine(exports):
    detector = PersonDetector()
    for size in (4, 3, 6):
        assert len(detector.detect_batch([FRAME] * size)) == size
    assert [size for size, _ in detector.model.calls] == [4, 4, 4, 4]
    assert detector.detect_batch([]) == []


@pytest.mark.parametrize("damage", ["stale", "garbage"])
def test_an_engine_that_does_not_load_is_built_again(exports, damage):
    detector = PersonDetector()
    path = write_engine(1, b"stale")
    if damage == "garbage":
        path.write_bytes(b"\xff\xff\xff\x7fnot an engine")
    assert len(detector.detect_batch([FRAME])) == 1
    assert len(exports) == 1 and detector.model.weights == str(path)


def test_pytorch_is_used_when_the_new_engine_does_not_load(exports, monkeypatch, caplog):
    monkeypatch.setattr(detect, "export_engine", lambda *args: write_engine(1, b"stale"))
    detector = PersonDetector()
    assert len(detector.detect_batch([FRAME])) == 1
    assert detector.model.weights.endswith("yolo26x.pt") and detector.engine_batch is None
    assert detector.model.calls[0][1]["imgsz"] == 1280
    assert not engine_path(1280, 1, FRAME_HW).exists()
    assert "using PyTorch" in caplog.text


def test_pytorch_is_used_when_the_export_fails(exports, monkeypatch, caplog):
    def fail(*args):
        raise RuntimeError("out of memory")

    monkeypatch.setattr(detect, "export_engine", fail)
    detector = PersonDetector()
    detector.detect_batch([FRAME])
    assert detector.model.weights.endswith("yolo26x.pt")
    assert "out of memory" in caplog.text


def test_nothing_is_exported_without_tensorrt(exports, monkeypatch, caplog):
    monkeypatch.setattr(detect, "tensorrt_version", lambda: None)
    detector = PersonDetector()
    detector.detect_batch([FRAME])
    assert exports == [] and detector.model.weights.endswith("yolo26x.pt")
    assert detector.slow
    assert "TensorRT is not installed" in caplog.text


@pytest.mark.gpu
def test_the_real_detector_runs():
    """At the pipeline's own batch and frame size, so it uses the engine the pipeline uses."""
    detector = PersonDetector()
    assert detector.detect_batch([FRAME] * 16) == [[]] * 16 and not detector.slow
    from ultralytics.utils import AUTOINSTALL
    from ultralytics.utils.events import events

    assert not AUTOINSTALL and not events.enabled
