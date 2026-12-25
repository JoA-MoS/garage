"""The steps that find the ball, with a made-up detector."""

import sys
import types

import numpy as np
import pandas as pd
import pytest
from fakes import go, settings, step

from film_core.camera import Camera
from film_core.schema import BALL_CANDIDATES, BALL_PATH, TRACKS
from film_vision.detect import DetectorError
from film_vision.media import MediaError
from video_worker import pipeline
from video_worker.pipeline import BALL, BALL_PATH_STEP, PIPELINE
from video_worker.steps import State


def candidates(*rows) -> pd.DataFrame:
    """`rows`: (frame, x, y, conf), x and y the middle of the ball."""
    table = [(f, f / 30, x - 5, y - 5, x + 5, y + 5, conf) for f, x, y, conf in rows]
    return pd.DataFrame(table, columns=list(BALL_CANDIDATES)).astype(BALL_CANDIDATES)


class Detector:
    slow = False


@pytest.fixture
def find(monkeypatch):
    """Runs the step `ball` with something else in the place of `find_ball`."""
    monkeypatch.setitem(sys.modules, "ultralytics", types.ModuleType("ultralytics"))
    monkeypatch.setattr(pipeline, "BallDetector", Detector)

    def run(storage, found):
        monkeypatch.setattr(pipeline, "find_ball", found)
        video = step("prepare", outputs=("video.mp4",),
                     run=lambda ctx: ctx.output("video.mp4").write_text("a video"))  # fmt: skip
        return go([video, BALL], storage)

    return run


def test_the_gpu_work_depends_on_the_video_only():
    assert BALL in PIPELINE and BALL.resource == "gpu"
    assert BALL.needs == ("prepare",) and BALL.settings == ()


def test_every_candidate_reaches_the_file_unchanged(storage, find):
    # A ball that never moves, one nobody would believe, one at the top of the picture.
    still = [(frame, 300, 700, 0.9) for frame in range(0, 6000, 2)]
    table = candidates(*still, (6000, 900, 500, 0.03), (6000, 1900, 157, 0.05))

    def found(video, detector, on_progress):
        assert video.name == "video.mp4"
        on_progress(10, 20)
        return table

    result, seen = find(storage, found)
    assert result.states["ball"] == State.DONE, result.errors
    pd.testing.assert_frame_equal(pd.read_parquet(storage.path("ball/candidates.parquet")), table)
    record = result.records["ball"]
    assert record.warnings == [] and record.measurements["candidates"] == len(table)
    assert (10, 20) in [(e.progress.done, e.progress.total) for e in seen.events if e.progress]


def test_people_are_told_when_the_fast_engine_is_missing(storage, find):
    def found(video, detector, on_progress):
        detector.slow = True
        on_progress(1, 1)
        return candidates()

    result, _ = find(storage, found)
    [warning] = result.records["ball"].warnings
    assert "TensorRT" in warning and "slow" in warning


@pytest.mark.parametrize("error", [MediaError("frame 7 is bad"), DetectorError("frame 7 is bad")])
def test_problems_are_explained(storage, find, error):
    def found(*args, **options):
        raise error

    result, _ = find(storage, found)
    assert result.errors["ball"] == "StepError: frame 7 is bad"


def test_missing_gpu_packages_are_explained(storage, find, monkeypatch):
    monkeypatch.setitem(sys.modules, "ultralytics", None)
    result, _ = find(storage, None)
    assert "gpu dependency group" in result.errors["ball"]


FIELD = {"length_m": 70, "width_m": 50, "snap_lines": []}
DOWN = np.array([[1.0, 0, 0], [0, -1, 0], [0, 0, -1]])  # a camera 40 m above the centre spot


def choose(storage, table):
    """Runs the step `ball_path`. 24 pixels are a metre, and nobody is on the field."""
    camera = Camera([0, 100], [DOWN, DOWN], [480, 480], [1, 1], (0, 0, 40))
    nobody = pd.DataFrame(columns=list(TRACKS)).astype(TRACKS)
    steps = [
        step("ball", outputs=("candidates.parquet",),
             run=lambda ctx: table.to_parquet(ctx.output("candidates.parquet"))),
        step("tracks", outputs=("tracks.parquet",),
             run=lambda ctx: nobody.to_parquet(ctx.output("tracks.parquet"))),
        step("camera", outputs=("camera.npz",),
             run=lambda ctx: camera.save(ctx.output("camera.npz"))),
        BALL_PATH_STEP,
    ]  # fmt: skip
    return go(steps, storage, settings(field=FIELD))


def test_choosing_the_path_leaves_out_what_is_still_but_not_from_the_file(storage):
    assert BALL_PATH_STEP in PIPELINE and BALL_PATH_STEP.resource == "cpu"
    frames = range(0, 1800, 2)
    moving = [(f, 960 + 600 * np.sin(f / 150), 700, 0.3) for f in frames]
    table = candidates(*moving, *[(f, 300, 300, 0.9) for f in frames])
    result, seen = choose(storage, table)
    assert result.states["ball_path"] == State.DONE, result.errors
    path = pd.read_parquet(storage.path("ball_path/ball_path.parquet"))
    assert dict(path.dtypes.astype(str)) == BALL_PATH
    assert len(path) == 1799 and np.abs(path.Y + 160 / 24).max() < 0.01
    raw = pd.read_parquet(storage.path("ball/candidates.parquet"))
    pd.testing.assert_frame_equal(raw, table)
    record = result.records["ball_path"]
    [warning] = record.warnings
    assert "too short" in warning
    assert record.measurements["det_min"] == pytest.approx(0.5)
    assert any(e.step == "ball_path" and e.progress for e in seen.events)


def test_ten_minutes_of_film_are_enough(storage):
    frames = range(0, 600 * 30, 6)
    at = [(960 + 600 * np.sin(f / 150), 540 + 300 * np.sin(f / 1700)) for f in frames]
    table = candidates(*[(f, x, y, 0.3) for f, (x, y) in zip(frames, at, strict=True)])
    result, _ = choose(storage, table)
    assert result.records["ball_path"].warnings == [], result.errors


def test_a_game_without_a_ball_gives_an_empty_path_and_says_so(storage):
    result, _ = choose(storage, candidates())
    assert result.states["ball_path"] == State.DONE, result.errors
    assert pd.read_parquet(storage.path("ball_path/ball_path.parquet")).empty
    [warning] = result.records["ball_path"].warnings
    assert "ball" in warning
