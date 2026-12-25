"""The panorama and field steps, with a made-up panorama whose field is known exactly."""

import json
from itertools import pairwise

import cv2
import numpy as np
import pytest
from fakes import go, settings, step

from film_core.field_fit import FieldFit, PanoFrame, PanoMeta, mark_positions
from film_core.settings import MARKS, FieldSettings
from film_vision.overlay import OverlayError
from film_vision.panorama import PanoramaError, Views
from video_worker import pipeline
from video_worker.pipeline import FIELD, PANORAMA
from video_worker.steps import State

CAMERA = np.array([0.0, -30, 4])
LEVEL = np.array([[1.0, 0, 0], [0, 0, -1], [0, 1, 0]])
FRAME = PanoFrame(t=0, f=500, R=np.eye(3).tolist())
PANO = PanoMeta(
    yaw0=-1.5, pitch0=-0.4, step=0.0015, width=2000, height=900, frames=[FRAME], id="this-one"
)
SIX = ("c_nl", "c_nr", "c_fl", "c_fr", "h_n", "h_f")


def on_panorama(ground):
    return PANO.ray_to_pixel((np.asarray(ground, float) - CAMERA) @ LEVEL.T)


def picture(paint=(40, 190, 230)):
    image = np.full((900, 2000, 3), (60, 130, 70), np.uint8)
    corners = np.array([(-36, -24), (36, -24), (36, 24), (-36, 24), (-36, -24)])
    along = np.concatenate([np.linspace(a, b, 2000) for a, b in pairwise(corners)])
    at = on_panorama(np.c_[along, np.zeros(len(along))])
    if paint:
        cv2.polylines(image, [np.round(at).astype(np.int32)], False, paint, 5)
    return image


def make_panorama(image):
    def run(ctx):
        cv2.imwrite(str(ctx.output("panorama.jpg")), image)
        ctx.output("panorama.json").write_text(PANO.model_dump_json())

    return step("panorama", run=run, outputs=("panorama.jpg", "panorama.json"))


def marked(names=SIX, moved=None, **changes):
    values = {"length_m": 72, "width_m": 48, "snap_lines": ["touchlines", "goal_lines"]}
    where = mark_positions(FieldSettings(**values))
    marks = {}
    for name in names:
        x, y = on_panorama([*where[name], 0]) + (moved or {}).get(name, (0, 0))
        marks[name] = {"x": float(x), "y": float(y)}
    values |= {"marks": marks, "marks_panorama": "this-one"} | changes
    return settings(field=values)


def ask(storage, using, image=None):
    steps = [make_panorama(picture() if image is None else image), FIELD]
    result, _ = go(steps, storage, using)
    assert result.states["field"] == State.NEEDS_INPUT, result.errors
    saved = json.loads(storage.path("field/question/question.json").read_text())
    assert saved["kind"] == "field_marks"
    assert saved["settings_path"] == "field"
    assert saved["details"]["panorama"] == "this-one"
    [name] = saved["pictures"]
    shown = cv2.imread(str(storage.path(f"field/question/{name}")))
    assert shown.shape == (900, 2000, 3)
    return saved


def test_field_writes_the_fit_the_colour_and_a_picture(storage):
    result, _ = go([make_panorama(picture()), FIELD], storage, marked())
    assert result.states["field"] == State.DONE, result.errors
    fit = FieldFit.load(storage.path("field/fit.json"))
    np.testing.assert_allclose(fit.camera_m, CAMERA, atol=0.05)
    colour = json.loads(storage.path("field/line_colour.json").read_text())
    assert 18 <= colour["hue"][0] <= colour["hue"][1] <= 38
    assert cv2.imread(str(storage.path("field/check.jpg"))).shape == (900, 2000, 3)
    assert result.records["field"].measurements["max_error_deg"] < 0.1


def test_a_colour_in_the_settings_wins(storage):
    colour = {"hue": [0, 179], "sat": [0, 50], "val": [140, 255]}
    # No paint at all, so sampling would fail.
    go([make_panorama(picture(paint=None)), FIELD], storage, marked(line_colour=colour))
    assert json.loads(storage.path("field/line_colour.json").read_text()) == colour


@pytest.mark.parametrize("using", [settings(), marked(names=())])
def test_missing_marks_ask_with_the_panorama(storage, using):
    saved = ask(storage, using)
    assert saved["pictures"] == ["panorama.jpg"]
    assert saved["details"]["marks"][:6] == list(SIX)
    assert saved["details"]["meanings"] == MARKS
    assert saved["details"]["missing"] == saved["details"]["marks"]
    assert saved["message"]


def test_too_few_marks_ask_for_the_missing_ones(storage):
    saved = ask(storage, marked(names=SIX[:4]))
    assert "at least 6" in saved["message"]
    assert saved["details"]["missing"][:2] == ["h_n", "h_f"]


@pytest.mark.parametrize("other", [None, "another"])
def test_marks_made_on_another_panorama_are_asked_for_again(storage, other):
    # They would even fit; only the id tells.
    saved = ask(storage, marked(marks_panorama=other))
    assert "another panorama" in saved["message"]
    assert saved["pictures"] == ["panorama.jpg"]
    assert saved["details"]["missing"] == saved["details"]["marks"]


def test_a_wrong_mark_asks_with_the_check_picture(storage):
    saved = ask(storage, marked(moved={"c_fl": (180, 0)}))
    assert '"c_fl"' in saved["message"]
    assert saved["pictures"] == ["check.jpg"]


def test_no_paint_where_the_lines_should_be_asks_too(storage):
    saved = ask(storage, marked(), picture(paint=None))
    assert "line" in saved["message"]
    assert saved["pictures"] == ["check.jpg"]


def test_no_kinds_of_lines_chosen_says_so(storage):
    # The marks and the paint are fine, so the message must not blame them.
    saved = ask(storage, marked(snap_lines=[]))
    assert "no kinds of lines are chosen" in saved["message"].lower()
    assert "marks" not in saved["message"]


def test_no_kinds_of_lines_are_needed_with_a_colour(storage):
    colour = {"hue": [0, 179], "sat": [0, 50], "val": [140, 255]}
    using = marked(snap_lines=[], line_colour=colour)
    result, _ = go([make_panorama(picture()), FIELD], storage, using)
    assert result.states["field"] == State.DONE, result.errors


def video(ctx):
    ctx.output("video.mp4").write_text("video")


VIDEO = step("prepare", run=video, outputs=("video.mp4",))


@pytest.fixture
def seen(monkeypatch):
    """Replaces the slow parts; collects what they were given."""
    got = {}

    def sample_views(path, workers):
        got.update(video=path.name, workers=workers)
        return Views([0, 30], ["a", "b"])

    def build(views, mask, workers, report):
        got.update(views=views, mask=mask)
        report(5, 10)
        return np.zeros((90, 200, 3), np.uint8), PANO, {"linked": 11, "pictures": 12}

    monkeypatch.setattr(pipeline, "sample_views", sample_views)
    monkeypatch.setattr(pipeline, "find_overlay", lambda frames: np.zeros((540, 960), np.uint8))
    monkeypatch.setattr(pipeline, "build_panorama", build)
    return got


def test_panorama_writes_its_files(storage, seen):
    result, events = go([VIDEO, PANORAMA], storage)
    assert result.states["panorama"] == State.DONE, result.errors
    assert seen["video"] == "video.mp4"
    assert seen["workers"] == 8
    assert (seen["mask"] == 0).all()
    assert cv2.imread(str(storage.path("panorama/panorama.jpg"))).shape == (90, 200, 3)
    assert cv2.imread(str(storage.path("panorama/overlay.png")), 0).shape == (540, 960)
    saved = PanoMeta.model_validate_json(storage.path("panorama/panorama.json").read_text())
    assert saved == PANO
    kept = result.records["panorama"].measurements
    assert kept == {"linked": 11, "pictures": 12, "masked": 1}
    assert [(e.progress.done, e.progress.total) for e in events.events if e.progress] == [(5, 10)]


@pytest.mark.parametrize(
    ("name", "error"),
    [("find_overlay", OverlayError("hardly moves")), ("build_panorama", PanoramaError("no fit"))],
)
def test_panorama_explains_why_it_cannot(storage, seen, monkeypatch, name, error):
    def fail(*args, **kwargs):
        raise error

    monkeypatch.setattr(pipeline, name, fail)
    result, _ = go([VIDEO, PANORAMA], storage)
    assert result.errors == {"panorama": f"StepError: {error}"}
