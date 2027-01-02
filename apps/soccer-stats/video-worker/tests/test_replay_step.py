"""The step that writes what Replay shows, and the pipeline as a whole."""

import gzip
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
from video_worker.pipeline import PIPELINE, REPLAY
from video_worker.steps import State, manifest

DOWN = np.array([[1.0, 0, 0], [0, -1, 0], [0, 0, -1]])  # a camera 40 m above the centre spot
FIELD = {"length_m": 70, "width_m": 50, "snap_lines": []}
SECONDS = 10
WHOLE = {"replay.json", "window-0000.json.gz", "people.parquet"}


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


def before_steps(warned=()):
    """Stands for every earlier step; those Replay does not read write a line of text."""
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

    return [fake(real) for real in PIPELINE if real is not REPLAY]


def view(storage, using, warned=()):
    result, seen = go([*before_steps(warned), REPLAY], storage, using)
    assert result.states["replay"] in (State.DONE, State.REUSED), result.errors
    return result, seen


def test_one_file_for_each_clip_and_the_boxes_of_the_whole_game(storage):
    using = settings(field=FIELD, clips=[clip("first"), clip("goal-1", 5)])
    result, seen = view(storage, using)
    assert set(result.records["replay"].outputs) == WHOLE | {"clip-first.json", "clip-goal-1.json"}
    first = json.loads(storage.path("replay/clip-first.json").read_text())
    assert (first["t0"], first["n"], len(first["frames"])) == (1, 60, 60)
    assert first["teams"] == {"us": "Zebras", "them": "Yaks"}
    assert [p[:4] for p in first["frames"][0]["p"]] == [[0, 1, 0, 25], [3, 1, 1, 0], [6, 1, 4, 0]]
    assert [f["b"] for f in first["frames"][:3]] == [[1, 2], [1, 2], None]
    assert [f["b_src"] for f in first["frames"][:3]] == ["det", "interp", None]
    np.testing.assert_allclose(first["colors_rgb"]["us"], [255, 0, 0], atol=6)
    assert not any(np.isnan(value) for value in scoring.score(first).values())
    boxes = pd.read_parquet(storage.path("replay/people.parquet"))
    assert list(boxes) == ["frame", "x1", "y1", "x2", "y2", "role", "num"]
    assert len(boxes) == len(tracks())
    truth = boxes[boxes.frame == 200].reset_index(drop=True)
    accuracy = scoring.role_accuracy(boxes, truth)
    assert (accuracy["role_pct"], accuracy["num_pct"]) == (100, 100)
    assert any(e.step == "replay" and e.progress for e in seen.events)


def test_what_earlier_steps_warned_of_reaches_every_file(storage):
    using = settings(field=FIELD, clips=[clip("first"), clip("second")])
    view(storage, using, {"camera": ["Look at minute 3."], "ball": ["Slow.", "Late."]})
    for name in ("first", "second"):
        found = json.loads(storage.path(f"replay/clip-{name}.json").read_text())["warnings"]
        assert {"step": "Follow the camera", "text": "Look at minute 3."} in found
        assert [w["text"] for w in found if w["step"] == "Look for the ball"] == ["Slow.", "Late."]
        assert len(found) == 3


def test_another_warning_with_the_same_result_makes_the_files_again(storage):
    using = settings(field=FIELD, clips=[clip("first")])
    view(storage, using, {"camera": ["Look at minute 3."]})
    result, _ = go([*before_steps({"camera": ["Look at minute 4."]}), REPLAY], storage, using,
                   force=["camera"])  # fmt: skip
    assert result.states["tracks"] == State.REUSED
    assert result.states["replay"] == State.DONE
    [found] = json.loads(storage.path("replay/clip-first.json").read_text())["warnings"]
    assert found["text"] == "Look at minute 4."


def info_of(storage):
    return json.loads(storage.path("replay/replay.json").read_text())


def window_of(storage, index):
    return json.loads(
        gzip.decompress(storage.path(f"replay/window-{index:04}.json.gz").read_bytes())
    )


def test_the_whole_game_is_there_without_any_clip(storage):
    result, _ = view(storage, settings(field=FIELD))
    assert set(result.records["replay"].outputs) == WHOLE
    assert result.records["replay"].warnings == []
    info, window = info_of(storage), window_of(storage, 0)
    assert (info["n"], info["windows"], info["teams"]["us"]) == (SECONDS * 30, 1, "Zebras")
    assert (window["made"], window["index"]) == (info["made"], 0)
    assert len(window["frames"]) == SECONDS * 30
    assert [p[:4] for p in window["frames"][0]["p"]] == [[0, 1, 0, 25], [3, 1, 1, 0], [6, 1, 4, 0]]


def test_a_longer_game_comes_in_windows_of_30_seconds(storage, monkeypatch):
    monkeypatch.setitem(globals(), "SECONDS", 65)
    _, seen = view(storage, settings(field=FIELD, clips=[clip("middle", 29, 3)]))
    windows = [window_of(storage, index) for index in range(3)]
    assert [len(window["frames"]) for window in windows] == [900, 900, 150]
    assert {window["made"] for window in windows} == {info_of(storage)["made"]}
    frames = [frame for window in windows for frame in window["frames"]]
    middle = json.loads(storage.path("replay/clip-middle.json").read_text())["frames"]
    assert frames[870:960] == middle
    told = [e.progress.done for e in seen.events if e.step == "replay" and e.progress]
    assert len(set(told)) >= 3


def test_each_making_can_be_told_from_another(storage):
    view(storage, settings(field=FIELD))
    before = info_of(storage)["made"]
    go([*before_steps(), REPLAY], storage, settings(field=FIELD), force=["replay"])
    assert info_of(storage)["made"] != before


def test_a_clip_may_have_any_name(storage):
    view(storage, settings(field=FIELD, clips=[clip("replay")]))
    assert info_of(storage)["n"] == SECONDS * 30
    assert json.loads(storage.path("replay/clip-replay.json").read_text())["n"] == 60


def test_clips_past_the_end_are_cut_or_left_out_and_told_without_their_name(storage):
    using = settings(field=FIELD, clips=[clip("in"), clip("over", 7, 30), clip("late", 11)])
    result, _ = view(storage, using)
    assert set(result.records["replay"].outputs) == WHOLE | {"clip-in.json", "clip-over.json"}
    assert json.loads(storage.path("replay/clip-over.json").read_text())["n"] == 90
    over, late = result.records["replay"].warnings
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
    "replay",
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
        "groups", "teams", "halves", "score_numbers", "tracks", "ball_path", "replay",
    }  # fmt: skip


def test_a_film_processed_before_replay_needs_only_the_last_step(storage):
    """Its last step had another name and wrote other files."""
    *earlier, last = digest_steps()
    old = replace(last, id="viewer", outputs=("people.parquet", "*.json"))
    go([*earlier, old], storage)
    states = go([*earlier, last], storage)[0].states
    assert states.pop("replay") == State.DONE
    assert set(states.values()) == {State.REUSED}


@pytest.mark.parametrize("changed", [{"us": {"display_name": "Lynxes"}}, {"clips": [clip("x")]}])
def test_a_name_or_a_clip_changes_only_the_last_step_or_the_numbers(storage, changed):
    go(digest_steps(), storage)
    states = go(digest_steps(), storage, settings(**changed))[0].states
    again = {name for name, state in states.items() if state == State.DONE}
    assert "replay" in again and not again & {"groups", "halves", "read_numbers", "ball"}
