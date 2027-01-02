"""The step that writes the files of the player page, and the pipeline as a whole."""

import hashlib
import json
from dataclasses import replace

import numpy as np
import pandas as pd
import pytest
from fakes import go, settings, step

from film_core import scoring
from film_core.camera import Camera
from film_core.schema import BALL_PATH, COLOURS, TRACKS
from video_worker.pipeline import PIPELINE, VIEWER
from video_worker.steps import State, manifest

DOWN = np.array([[1.0, 0, 0], [0, -1, 0], [0, 0, -1]])  # a camera 40 m above the centre spot
FIELD = {"length_m": 70, "width_m": 50, "snap_lines": []}
SECONDS = 10


def clip(id, start_s=1.0, length_s=2.0):
    return {"id": id, "label": f"Goal {id}", "start_s": start_s, "length_s": length_s}


def tracks():
    frames = np.arange(SECONDS * 30)
    parts = []
    for k, (role, num) in enumerate([("us", 25), ("them", None), ("official", None)]):
        part = pd.DataFrame({"frame": frames, "t": frames / 30, "X": 3.0 * k, "Y": 1.0})
        part["num"] = pd.array([num] * len(frames), dtype="Int64")
        parts.append(part.assign(role=role, means=role, track_id=k, track0=k, frag_id=k))
    table = pd.concat(parts, ignore_index=True)
    middle, feet = 960 + 24 * table.X, 540 - 24 * table.Y
    return table.assign(
        det=np.arange(len(table)), x1=middle - 5, x2=middle + 5, y1=feet - 40, y2=feet, conf=0.9,
        interpolated=False, distance=1.0, lost=False,
    )[list(TRACKS)].astype(TRACKS)  # fmt: skip


def before(warned=()):
    """Stands for every earlier step; those the viewer does not read write a line of text."""
    people = tracks()
    seen = people[people.frame % 10 == 0]
    colours = seen.reindex(columns=list(COLOURS), fill_value=0).assign(L=136.0, a=208.0, b=195.0)
    ball = pd.DataFrame({"frame": [30, 31, 35], "t": [1, 1.03, 1.17], "X": 1.0, "Y": 2.0})
    ball = ball.assign(src=["det", "interp", "det"])[list(BALL_PATH)].astype(BALL_PATH)
    camera = Camera([0, 100], [DOWN, DOWN], [480, 480], [1, 1], (0, 0, 40))
    halves = {"halftime_s": None, "us_defends_first": "left", "agreement": 1.0}
    files = {
        "tracks.parquet": people.to_parquet,
        "colours.parquet": colours.astype(COLOURS).to_parquet,
        "ball_path.parquet": ball.to_parquet,
        "camera.npz": camera.save,
        "halves.json": lambda path: path.write_text(json.dumps(halves)),
        "video.json": lambda path: path.write_text(json.dumps({"frames": SECONDS * 30})),
    }

    def fake(real):
        def run(ctx):
            for name in real.outputs:
                files.get(name, lambda path: path.write_text("same"))(ctx.output(name))
            for text in dict(warned).get(real.id, ()):
                ctx.warn(text)

        return step(real.id, real.needs, run, outputs=real.outputs, label=real.label)

    return [fake(real) for real in PIPELINE if real is not VIEWER]


def view(storage, using, warned=()):
    result, seen = go([*before(warned), VIEWER], storage, using)
    assert result.states["viewer"] in (State.DONE, State.REUSED), result.errors
    return result, seen


def test_one_file_for_each_clip_and_the_boxes_of_the_whole_game(storage):
    using = settings(field=FIELD, clips=[clip("first"), clip("goal-1", 5)])
    result, seen = view(storage, using)
    assert set(result.records["viewer"].outputs) == {"first.json", "goal-1.json", "people.parquet"}
    first = json.loads(storage.path("viewer/first.json").read_text())
    assert (first["t0"], first["n"], len(first["frames"])) == (1, 60, 60)
    assert first["teams"] == {"us": "Zebras", "them": "Yaks"}
    assert [p[:4] for p in first["frames"][0]["p"]] == [[0, 1, 0, 25], [3, 1, 1, 0], [6, 1, 4, 0]]
    assert [f["b"] for f in first["frames"][:3]] == [[1, 2], [1, 2], None]
    assert [f["b_src"] for f in first["frames"][:3]] == ["det", "interp", None]
    np.testing.assert_allclose(first["colors_rgb"]["us"], [255, 0, 0], atol=6)
    assert not any(np.isnan(value) for value in scoring.score(first).values())
    boxes = pd.read_parquet(storage.path("viewer/people.parquet"))
    assert list(boxes) == ["frame", "x1", "y1", "x2", "y2", "role", "num"]
    assert len(boxes) == len(tracks())
    truth = boxes[boxes.frame == 200].reset_index(drop=True)
    accuracy = scoring.role_accuracy(boxes, truth)
    assert (accuracy["role_pct"], accuracy["num_pct"]) == (100, 100)
    assert any(e.step == "viewer" and e.progress for e in seen.events)


def test_what_earlier_steps_warned_of_reaches_every_file(storage):
    using = settings(field=FIELD, clips=[clip("first"), clip("second")])
    view(storage, using, {"camera": ["Look at minute 3."], "ball": ["Slow.", "Late."]})
    for name in ("first", "second"):
        found = json.loads(storage.path(f"viewer/{name}.json").read_text())["warnings"]
        assert {"step": "Follow the camera", "text": "Look at minute 3."} in found
        assert [w["text"] for w in found if w["step"] == "Look for the ball"] == ["Slow.", "Late."]
        assert len(found) == 3


def test_another_warning_with_the_same_result_makes_the_files_again(storage):
    using = settings(field=FIELD, clips=[clip("first")])
    view(storage, using, {"camera": ["Look at minute 3."]})
    result, _ = go([*before({"camera": ["Look at minute 4."]}), VIEWER], storage, using,
                   force=["camera"])  # fmt: skip
    assert result.states["tracks"] == State.REUSED
    assert result.states["viewer"] == State.DONE
    [found] = json.loads(storage.path("viewer/first.json").read_text())["warnings"]
    assert found["text"] == "Look at minute 4."


def test_without_clips_there_are_only_the_boxes_and_a_warning(storage):
    result, _ = view(storage, settings(field=FIELD))
    assert set(result.records["viewer"].outputs) == {"people.parquet"}
    [warning] = result.records["viewer"].warnings
    assert "no clips" in warning


def test_clips_past_the_end_are_cut_or_left_out_and_told_without_their_name(storage):
    using = settings(field=FIELD, clips=[clip("in"), clip("over", 7, 30), clip("late", 11)])
    result, _ = view(storage, using)
    assert set(result.records["viewer"].outputs) == {"in.json", "over.json", "people.parquet"}
    assert json.loads(storage.path("viewer/over.json").read_text())["n"] == 90
    over, late = result.records["viewer"].warnings
    assert "Clip 2" in over and "Clip 3" in late
    assert "over" not in over and "Goal" not in over + late


ORDER = [
    "prepare",
    "panorama",
    "field",
    "camera",
    "people",
    "ball",
    "colours",
    "groups",
    "teams",
    "halves",
    "read_numbers",
    "score_numbers",
    "tracks",
    "ball_path",
    "viewer",
]


def test_the_pipeline_is_complete_and_in_order():
    ids = [s["id"] for s in manifest(PIPELINE)["steps"]]
    assert sorted(ids) == sorted(ORDER)
    for listed in (ids, ORDER, [s.id for s in PIPELINE]):
        assert all(listed.index(n) < listed.index(s.id) for s in PIPELINE for n in s.needs)


def digest_steps():
    """The real steps, each writing a digest of everything it is given."""

    def fake(real):
        def run(ctx):
            given = [str(getattr(ctx.settings, name)) for name in real.settings]
            for need in PIPELINE:
                for name in need.outputs if need.id in real.needs else ():
                    if "*" not in name:
                        given.append(ctx.input(f"{need.id}/{name}").read_text())
            text = hashlib.sha256("\n".join([real.id, *given]).encode()).hexdigest()
            for name in real.outputs:
                ctx.output(name.replace("*", "clip")).write_text(text)

        return replace(real, run=run)

    return [fake(real) for real in PIPELINE]


def test_another_meaning_for_a_group_keeps_all_the_slow_work(storage):
    groups = [{"id": 0, "means": "us"}, {"id": 1, "means": "them"}]
    first, _ = go(digest_steps(), storage, settings(groups=groups))
    assert set(first.states.values()) == {State.DONE}, first.errors
    groups[1]["means"] = "official"
    states = go(digest_steps(), storage, settings(groups=groups))[0].states
    again = {name for name, state in states.items() if state == State.DONE}
    assert again == {
        "groups", "teams", "halves", "score_numbers", "tracks", "ball_path", "viewer",
    }  # fmt: skip


@pytest.mark.parametrize("changed", [{"us": {"display_name": "Lynxes"}}, {"clips": [clip("x")]}])
def test_a_name_or_a_clip_changes_only_the_last_step_or_the_numbers(storage, changed):
    go(digest_steps(), storage)
    states = go(digest_steps(), storage, settings(**changed))[0].states
    again = {name for name, state in states.items() if state == State.DONE}
    assert "viewer" in again and not again & {"groups", "halves", "read_numbers", "ball"}
