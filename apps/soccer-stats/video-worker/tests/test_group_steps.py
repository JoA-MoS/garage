"""The colours and groups steps, and `film answer`, with made-up shirts."""

import json
import os

import cv2
import numpy as np
import pandas as pd
import pytest
from fakes import go, settings, step
from typer.testing import CliRunner

from film_core.schema import COLOURS, PEOPLE, SHARES
from film_core.settings import GameSettings
from video_worker import pipeline
from video_worker.cli import app
from video_worker.pipeline import COLOURS as COLOURS_STEP
from video_worker.pipeline import GROUPS
from video_worker.steps import State

# Shirt in Lab, its main share, how many tracks. The last is seen for under 1% of the time.
KITS = [
    ((170, 138, 185), "h1", 30, 600),
    ((50, 130, 112), "dark", 25, 600),
    ((150, 85, 170), "h3", 6, 600),
    ((160, 170, 125), "h7", 3, 60),
]


def tables(extra=0):
    rng = np.random.default_rng(extra)
    samples, people, det, track = [], [], 0, 0
    for shirt, share, count, boxes in KITS:
        for k in range(count + (extra if share == "dark" else 0)):
            frames = 600 * k + np.arange(boxes)
            for i in range(0, boxes, 10):
                lab = np.array(shirt) + rng.normal(0, 1.5, 3)
                parts = [0.9 if name == share else 0.01 for name in SHARES]
                samples.append((det + i, frames[i], track, *lab, 60, 128, 128, True, *parts))
            people.append(
                pd.DataFrame({"det": det + np.arange(boxes), "frame": frames}).assign(
                    t=frames / 30, track_id=track, x1=500, y1=400, x2=550, y2=500, conf=0.9,
                    interpolated=False,
                )
            )  # fmt: skip
            det, track = det + boxes, track + 1
    samples = pd.DataFrame(samples, columns=list(COLOURS)).astype(COLOURS)
    return samples, pd.concat(people)[list(PEOPLE)].astype(PEOPLE)


def steps(extra=0):
    samples, people = tables(extra)
    return [
        step("prepare", outputs=("video.mp4",), run=lambda c: c.output("video.mp4").touch()),
        step(
            "people",
            outputs=("people.parquet",),
            version=1 + extra,
            run=lambda c: people.to_parquet(c.output("people.parquet")),
        ),
        step(
            "colours",
            outputs=("colours.parquet",),
            version=1 + extra,
            run=lambda c: samples.to_parquet(c.output("colours.parquet")),
        ),
        GROUPS,
    ]


@pytest.fixture(autouse=True)
def crops(monkeypatch):
    def cut_out(video, people, dets, workers):
        assert set(dets) <= set(people.det)
        return {det: np.full((90, 45, 3), 90, np.uint8) for det in dets}

    monkeypatch.setattr(pipeline, "cut_out", cut_out)


@pytest.fixture
def film(storage, tmp_path):
    """Runs the steps with the settings file, and the command line on that file."""
    path = tmp_path / "settings.json"
    path.write_text(json.dumps(settings().model_dump(mode="json") | {"tuning": {"a": 0.1}}))

    class Film:
        file = path

        def run(self, extra=0):
            using = GameSettings.model_validate_json(path.read_bytes())
            return go(steps(extra), storage, using)[0]

        def answer(self, *args):
            return CliRunner().invoke(app, ["answer", str(path), *map(str, args)])

        def saved(self):
            return json.loads(path.read_text())

        def asked(self):
            return json.loads(storage.path("groups/question/question.json").read_text())

    return Film()


def test_asks_with_a_sheet_until_every_common_group_is_named(film, storage):
    first = film.run()
    assert first.states["groups"] == State.NEEDS_INPUT, first.errors
    asked = film.asked()
    assert asked["kind"] == "name_groups" and asked["settings_path"] == "groups"
    assert asked["pictures"] == ["groups.jpg"]
    assert [g["id"] for g in asked["details"]["groups"]] == [0, 1, 2, 3]
    assert asked["details"]["missing"] == [0, 1, 2]  # the fourth is rare
    assert cv2.imread(str(storage.path("groups/question/groups.jpg"))).shape[0] > 800

    assert film.answer("groups", "0=us", "1=them").exit_code == 0
    assert film.run().states["groups"] == State.NEEDS_INPUT
    assert film.asked()["details"]["missing"] == [2]
    assert film.asked()["proposed"] == {"0": "us", "1": "them"}
    assert film.answer("groups", "2=mixed").exit_code == 0
    result = film.run()
    assert result.states["groups"] == State.DONE, result.errors

    sides = pd.read_parquet(storage.path("groups/sides.parquet"))
    assert sides.means.fillna("none").value_counts().to_dict() == {
        "us": 1800,
        "them": 1500,
        "none": 378,
    }
    assert json.loads(storage.path("groups/groups.json").read_text())["missing"] == []


def test_answers_can_be_changed_after_the_step_is_done(film):
    film.run()
    film.answer("groups", "0=us", "1=them", "2=official")
    assert film.run().states["groups"] == State.DONE
    assert film.answer("groups", "3=them_gk", "2=ignore").exit_code == 0
    assert [g["means"] for g in film.saved()["groups"]] == ["us", "them", "ignore", "them_gk"]
    assert film.run().states["groups"] == State.DONE


def test_names_are_not_used_for_other_groups(film):
    film.run()
    film.answer("groups", "0=us", "1=them", "2=official")
    result = film.run(extra=12)  # now the dark shirts are seen most, so 0 is another group
    assert result.states["groups"] == State.NEEDS_INPUT
    assert "changed" in film.asked()["message"]
    assert film.asked()["details"]["missing"] == [0, 1, 2]
    assert film.answer("groups", "0=them").exit_code == 0
    [only] = film.saved()["groups"]
    assert (only["id"], only["means"], only["active"]) == (0, "them", [])


def test_old_names_are_offered_when_the_groups_change(film):
    film.run()
    film.answer("groups", "0=us", "1=them", "2=official")
    film.run(extra=12)
    assert film.asked()["proposed"] == {"0": "them", "1": "us", "2": "official"}
    assert film.asked()["details"]["missing"] == [0, 1, 2]


def test_names_without_a_proposal_are_asked_for_again(film):
    film.file.write_text(json.dumps(film.saved() | {"groups": [{"id": 0, "means": "us"}]}))
    assert film.run().states["groups"] == State.NEEDS_INPUT
    assert film.asked()["details"]["missing"] == [0, 1, 2]


def test_splitting_a_group_keeps_the_other_names(film):
    film.run()
    film.answer("groups", "0=us", "1=them", "2=official")
    film.run()
    assert film.answer("groups", "--split", 1).exit_code == 0
    assert film.saved()["group_splits"] == [1]
    assert [g["id"] for g in film.saved()["groups"]] == [0, 2]
    early = film.answer("groups", "1=them")
    assert early.exit_code == 1 and "film run" in early.stderr
    assert film.run().states["groups"] == State.NEEDS_INPUT
    assert film.asked()["details"]["missing"] == [1, 4]
    assert film.answer("groups", "1=them", "4=them").exit_code == 0
    assert film.run().states["groups"] == State.DONE


def test_a_split_can_be_undone(film):
    film.run()
    film.answer("groups", "0=us", "1=them", "2=official")
    film.run()
    film.answer("groups", "--split", 1)
    pending = film.answer("groups", "--unsplit", 1)
    assert pending.exit_code == 1 and "film run" in pending.stderr
    film.run()
    film.answer("groups", "1=them", "4=ignore")
    film.answer("groups", "--split", 0)
    film.run()
    first = film.answer("groups", "--unsplit", 1)
    assert first.exit_code == 1 and "group 0 first" in first.stderr
    assert film.answer("groups", "--unsplit", 0).exit_code == 0
    assert [g["id"] for g in film.saved()["groups"]] == [1, 2, 4]
    film.run()
    assert film.answer("groups", "--unsplit", 1).exit_code == 0
    assert film.saved()["group_splits"] == []
    assert film.run().states["groups"] == State.NEEDS_INPUT
    assert [g["id"] for g in film.asked()["details"]["groups"]] == [0, 1, 2, 3]
    assert film.asked()["details"]["missing"] == [0, 1]
    assert film.asked()["proposed"] == {"2": "official"}


def test_the_rest_of_the_settings_file_is_kept(film):
    film.run()
    before = film.saved()
    os.chmod(film.file, 0o640)
    film.answer("groups", "0=us")
    after = film.saved()
    changed = {"groups", "group_splits", "groups_proposal"}
    assert {k: v for k, v in after.items() if k not in changed} == {
        k: v for k, v in before.items() if k not in changed
    }
    assert film.file.stat().st_mode & 0o777 == 0o640
    assert not list(film.file.parent.glob(".settings*"))


@pytest.mark.parametrize(
    ("args", "says"),
    [
        (["groups", "9=us"], "no group 9"),
        (["groups", "0=us", "1=referee"], "'referee'"),
        (["groups", "0"], "GROUP=MEANING"),
        (["groups", "=us"], "GROUP=MEANING"),
        (["groups", "-1=us"], ""),
        (["groups", "0=us", "0=them"], "twice"),
        (["groups"], "give names"),
        (["groups", "--split", "9"], "no group 9"),
        (["groups", "0=us", "--split", "0"], "at once"),
        (["groups", "--unsplit", "0"], "was not split"),
        (["groups", "--split", "0", "--unsplit", "0"], "one at a time"),
        (["field", "0=us"], "groups"),
    ],
)
def test_a_wrong_answer_changes_nothing(film, args, says):
    film.run()
    before = film.file.read_bytes()
    result = film.answer(*args)
    assert result.exit_code != 0
    assert says in result.stderr
    assert film.file.read_bytes() == before


def test_a_failed_write_leaves_the_old_file(film, monkeypatch):
    film.run()
    before = film.file.read_bytes()

    def full(*args):
        raise OSError(28, "No space left on device")

    monkeypatch.setattr("video_worker.answers.os.replace", full)
    result = film.answer("groups", "0=us")
    assert result.exit_code == 1 and "No space left" in result.stderr
    assert film.file.read_bytes() == before
    assert not list(film.file.parent.glob(".settings*"))


def test_nothing_to_answer_before_the_first_run(film):
    result = film.answer("groups", "0=us")
    assert result.exit_code == 1 and "film run" in result.stderr


def test_nobody_seen_well_is_explained(storage, monkeypatch):
    monkeypatch.setattr("test_group_steps.KITS", [((170, 138, 185), "h1", 2, 10)])
    result, _ = go(steps(), storage)
    assert "seen well enough" in result.errors["groups"]


def test_colours_reads_every_tenth_frame_of_the_video(storage, monkeypatch):
    def sample(video, people, workers, on_progress):
        assert video.name == "video.mp4" and workers == 8
        on_progress(1, 2)
        return tables()[0].head(5)

    monkeypatch.setattr(pipeline, "sample_colours", sample)
    result, seen = go([*steps()[:2], COLOURS_STEP], storage)
    assert result.states["colours"] == State.DONE, result.errors
    assert result.records["colours"].measurements == {"samples": 5}
    assert len(pd.read_parquet(storage.path("colours/colours.parquet"))) == 5
    assert [e.progress.total for e in seen.events if e.progress] == [2]
