"""The real steps, run by the real runner on small made-up videos."""

import ast
import json
import shutil
import subprocess
import sys
import types
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fakes import go, settings

from film_core.schema import PEOPLE as COLUMNS
from video_worker import pipeline, questions
from video_worker.pipeline import PEOPLE, PIPELINE, PREPARE
from video_worker.steps import State, manifest


def test_the_real_pipeline_is_well_formed():
    assert [s["id"] for s in manifest(PIPELINE)["steps"]][:2] == ["prepare", "people"]


def test_manifest_lists_pictures():
    found = {s["id"]: s["pictures"] for s in manifest(PIPELINE)["steps"] if s["pictures"]}
    assert found == {"panorama": ["panorama.jpg"], "field": ["check.jpg"], "groups": ["groups.jpg"]}


# What finished results are kept by: another value throws away over an hour of work per game
RESULTS = {
    "prepare": (("video.mp4", "video.json"), 1),
    "people": (("people.parquet",), 2),
    "panorama": (("panorama.jpg", "panorama.json", "overlay.png"), 5),
    "field": (("fit.json", "check.jpg", "line_colour.json"), 1),
    "camera": (("camera.npz",), 1),
    "colours": (("colours.parquet",), 1),
    "groups": (("groups.json", "groups.jpg", "sides.parquet"), 2),
    "teams": (("teams.parquet",), 1),
    "halves": (("roles.parquet", "halves.json"), 3),
    "read_numbers": (("digits.parquet",), 1),
    "score_numbers": (("reads.parquet",), 2),
    "tracks": (("tracks.parquet",), 4),
    "ball": (("candidates.parquet",), 2),
    "ball_path": (("ball_path.parquet",), 2),
    "replay": (("replay.json", "window-*.json.gz", "people.parquet", "clip-*.json"), 1),
}


def test_outputs_and_versions_are_unchanged():
    assert {step.id: (step.outputs, step.version) for step in PIPELINE} == RESULTS


def test_messages_name_no_command():
    """They are shown on a page, where nobody has a terminal."""
    for module in (pipeline, questions):
        tree = ast.parse(Path(module.__file__).read_text(encoding="utf-8"))
        docs = {
            id(node.body[0].value)
            for node in ast.walk(tree)
            if isinstance(node, ast.Module | ast.FunctionDef | ast.ClassDef)
            and isinstance(node.body[0], ast.Expr)
        }
        texts = [n for n in ast.walk(tree) if isinstance(n, ast.Constant) and id(n) not in docs]
        said = [n.value for n in texts if isinstance(n.value, str) and "`" in n.value]
        assert said == []


def test_the_worker_starts_without_the_gpu_packages():
    code = (
        "import sys, video_worker.cli;"
        "heavy = {'torch', 'ultralytics', 'trackers', 'supervision', 'sklearn'};"
        "sys.exit(bool(heavy & set(sys.modules)))"
    )
    assert subprocess.run([sys.executable, "-c", code], check=False).returncode == 0


@pytest.fixture
def game(storage):
    """A game whose video lasts one second."""
    if shutil.which("ffmpeg") is None:
        pytest.skip("ffmpeg is not installed")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
         "color=black:size=320x180:rate=25:duration=1", str(storage.source("game.mp4"))],
        check=True,
    )  # fmt: skip
    return storage


@pytest.mark.ffmpeg
def test_prepare_writes_the_video_and_its_facts(game):
    result, seen = go([PREPARE], game)
    assert result.states == {"prepare": State.DONE}
    info = json.loads(game.path("prepare/video.json").read_text())
    assert info == {
        "frames": 30,
        "duration_s": 1.0,
        "fps": 30,
        "sources": [{"number": 1, "start_s": 0.0, "duration_s": 1.0}],
        "gaps": [],
    }
    assert [e.progress.total for e in seen.events if e.progress][-1] == 30
    assert go([PREPARE], game)[0].states == {"prepare": State.REUSED}


@pytest.mark.ffmpeg
def test_a_bad_source_is_explained_without_its_name(storage):
    result, _ = go([PREPARE], storage, settings(sources=["game.mp4"]))
    text = "StepError: source 1 of 1: the file cannot be read as a video"
    assert result.errors == {"prepare": text}


@pytest.fixture
def gpu_packages(monkeypatch):
    """Pretends the packages of the gpu dependency group are installed."""
    for name in ("ultralytics", "film_vision.tracking"):
        monkeypatch.setitem(sys.modules, name, types.ModuleType(name))


@pytest.mark.ffmpeg
def test_people_writes_the_table(game, monkeypatch, gpu_packages):
    def fake_find(video, detector, on_progress):
        assert video.name == "video.mp4"
        on_progress(30, 30)
        rows = np.zeros((2, len(COLUMNS)))
        return pd.DataFrame(rows, columns=list(COLUMNS)).astype(COLUMNS)

    monkeypatch.setattr(pipeline, "find_people", fake_find)
    result, _ = go([PREPARE, PEOPLE], game)
    assert result.states["people"] == State.DONE
    table = pd.read_parquet(game.path("people/people.parquet"))
    assert dict(table.dtypes.astype(str)) == COLUMNS
    assert result.records["people"].measurements == {"boxes": 2, "tracks": 1}


@pytest.mark.ffmpeg
def test_people_tells_when_the_fast_engine_is_missing(game, monkeypatch, gpu_packages):
    class Detector:
        slow = False

    def fake_find(video, detector, on_progress):
        detector.slow = True
        on_progress(30, 30)
        return pd.DataFrame(np.zeros((0, len(COLUMNS))), columns=list(COLUMNS)).astype(COLUMNS)

    monkeypatch.setattr(pipeline, "PersonDetector", Detector)
    monkeypatch.setattr(pipeline, "find_people", fake_find)
    result, _ = go([PREPARE, PEOPLE], game)
    [warning] = result.records["people"].warnings
    assert "TensorRT" in warning and "slow" in warning and "people" in warning


@pytest.mark.ffmpeg
def test_people_says_when_the_gpu_packages_are_missing(game, monkeypatch):
    monkeypatch.setitem(sys.modules, "ultralytics", None)  # importing it now fails
    result, _ = go([PREPARE, PEOPLE], game)
    assert "gpu dependency group" in result.errors["people"]


@pytest.mark.ffmpeg
def test_a_later_import_problem_is_not_blamed_on_the_gpu_packages(game, monkeypatch, gpu_packages):
    def broken(*args):
        raise ImportError("something else")

    monkeypatch.setattr(pipeline, "find_people", broken)
    result, _ = go([PREPARE, PEOPLE], game)
    assert result.errors["people"] == "ImportError"
