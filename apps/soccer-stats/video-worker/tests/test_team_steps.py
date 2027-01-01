"""The teams and halves steps, and `film answer SETTINGS halves`, with a made-up game."""

import json

import numpy as np
import pandas as pd
import pytest
from fakes import go, settings, step
from typer.testing import CliRunner

from film_core.camera import Camera
from film_core.schema import PEOPLE, ROLES, TEAMS
from film_core.settings import GameSettings
from video_worker.cli import app
from video_worker.pipeline import HALVES, TEAMS_STEP
from video_worker.steps import State

SECONDS, SWAP = 1000, 500
FIELD = {"length_m": 70, "width_m": 50, "snap_lines": []}


def camera():
    """Looks at the middle of the field from behind the near touchline."""
    down = np.array([0, 40, -12]) / np.hypot(40, 12)
    right = np.array([1.0, 0, 0])
    R = np.stack([right, np.cross(down, right), down])
    t = np.arange(0, SECONDS + 1, 1.0)
    n = len(t)
    return Camera(t, np.tile(R, (n, 1, 1)), np.full(n, 400.0), np.zeros(n), [0, -40, 12])


def tables(swap, keepers):
    """Seven a side and two keepers; tracks of 50 s, a box every 10th frame."""
    rng = np.random.default_rng(0)
    t = np.arange(0, SECONDS, 1 / 3)
    play = 10 * np.sin(t / 30)
    end = np.where(t < swap, -1, 1)
    people = []
    for team, sign in (("us", 1), ("them", -1)):
        for k in range(8 if keepers else 7):
            X = play + 5 * end * sign + 4 * np.sin(t / 5 + 2 * k)
            Y = -12 + 4 * k + 3 * np.cos(t / 7 + k)
            if k == 7:
                X, Y = 31 * end * sign + np.sin(t), np.cos(t)
            means = f"{team}_gk" if k == 7 else team
            people.append(pd.DataFrame({"t": t, "X": X, "Y": Y, "means": means}))
    people = pd.concat(people, ignore_index=True)
    people["track_id"] = (people.index // 150).astype(int)
    feet = camera().to_image(people.t, people[["X", "Y"]].to_numpy())
    people = people.assign(
        det=np.arange(len(people)), frame=(people.t * 30).round().astype(int),
        x1=feet[:, 0] - 10, x2=feet[:, 0] + 10, y1=feet[:, 1] - 60, y2=feet[:, 1],
        conf=0.9, interpolated=False,
    )  # fmt: skip
    sides = people[["det", "frame", "track_id", "means"]].assign(
        margin=1.0, distance=rng.uniform(0.5, 1, len(people))
    )
    return people[list(PEOPLE)].astype(PEOPLE), sides


def steps(swap=SWAP, keepers=True):
    people, sides = tables(swap, keepers)

    def save(table, name):
        return lambda ctx: table.to_parquet(ctx.output(name))

    return [
        step("people", outputs=("people.parquet",), run=save(people, "people.parquet")),
        step("colours"),
        step("groups", outputs=("sides.parquet",), run=save(sides, "sides.parquet")),
        step(
            "camera",
            outputs=("camera.npz",),
            run=lambda ctx: camera().save(ctx.output("camera.npz")),
        ),
        step("field"),
        TEAMS_STEP,
        HALVES,
    ]


def run(storage, made=None, **halves):
    result, _ = go(made or steps(), storage, settings(field=FIELD, halves=halves))
    return result


def test_half_time_and_keepers_are_found_without_settings(storage):
    result = run(storage)
    assert result.states["halves"] == State.DONE, result.errors
    assert result.records["halves"].warnings == []
    teams = pd.read_parquet(storage.path("teams/teams.parquet"))
    roles = pd.read_parquet(storage.path("halves/roles.parquet"))
    assert list(teams) == list(TEAMS) and list(roles) == list(ROLES)
    assert roles.det.tolist() == teams.det.tolist()
    found = json.loads(storage.path("halves/halves.json").read_text())
    assert found["halftime_s"] == pytest.approx(SWAP, abs=30)
    assert found["us_defends_first"] == "left"
    keeper = roles[(roles.role == "us_gk") & (roles.t < SWAP - 60)]
    assert len(keeper) > 1000 and keeper.X.max() < -25


def test_settings_win_over_the_guess(storage):
    result = run(storage, halftime_s=850, us_defends_first="left")
    found = json.loads(storage.path("halves/halves.json").read_text())
    assert (found["halftime_s"], found["us_defends_first"]) == (850, "left")
    assert any("another time" in text for text in result.records["halves"].warnings)


def test_halves_are_measured(storage):
    measured = run(storage, halftime_s=1900, us_defends_first="left").records["halves"].measurements
    assert (measured["halftime_s"], measured["us_defends_left"]) == (1900, 1)


def test_one_half_has_no_half_time_to_measure(storage):
    measured = run(storage, one_half=True, us_defends_first="right").records["halves"].measurements
    assert "halftime_s" not in measured and measured["us_defends_left"] == 0


def test_settings_that_do_not_fit_are_reported(storage):
    result = run(storage, us_defends_first="right", one_half=True)
    warnings = result.records["halves"].warnings
    assert any("other ends" in text for text in warnings)
    assert any("two halves" in text for text in warnings)
    found = json.loads(storage.path("halves/halves.json").read_text())
    assert (found["halftime_s"], found["us_defends_first"]) == (None, "right")


def test_without_a_half_time_the_guessed_one_is_used_and_told(storage):
    result = run(storage, us_defends_first="left")
    assert any("Half-time is not set" in text for text in result.records["halves"].warnings)
    found = json.loads(storage.path("halves/halves.json").read_text())
    assert found["halftime_s"] == pytest.approx(SWAP, abs=30)
    roles = pd.read_parquet(storage.path("halves/roles.parquet"))
    keeper = roles[(roles.role == "us_gk") & (roles.t > SWAP + 60)]
    assert len(keeper) > 1000 and keeper.X.min() > 25


def test_two_halves_given_for_a_film_of_one_are_reported(storage):
    result = run(storage, steps(swap=10_000), halftime_s=500, us_defends_first="left")
    assert any("one half" in text for text in result.records["halves"].warnings)


def test_one_half_without_an_end_needs_only_a_guess_of_the_end(storage):
    result = run(storage, steps(swap=10_000), one_half=True)
    assert result.records["halves"].warnings == []
    found = json.loads(storage.path("halves/halves.json").read_text())
    assert (found["halftime_s"], found["us_defends_first"]) == (None, "left")


def test_missing_keepers_are_reported(storage):
    made = steps()
    _, sides = tables(SWAP, True)
    sides["means"] = sides.means.str[:-3].where(sides.means.str.endswith("_gk"), sides.means)
    made[2] = step(
        "groups",
        outputs=("sides.parquet",),
        run=lambda ctx: sides.to_parquet(ctx.output("sides.parquet")),
    )
    warnings = run(storage, made).records["halves"].warnings
    assert "The keeper at the left goal is not found for most of the first half" in warnings


def test_one_half_needs_no_answer(storage):
    result = run(storage, steps(swap=10_000))
    assert result.states["halves"] == State.DONE, result.errors
    assert json.loads(storage.path("halves/halves.json").read_text())["halftime_s"] is None


@pytest.fixture
def unclear():
    """Steps in which the shirts say nothing about the ends."""
    made = steps()
    people, sides = tables(SWAP, False)
    order = np.random.default_rng(1).permutation(sides.track_id.unique())
    sides["means"] = np.where(sides.track_id.map(dict(enumerate(order))) % 2, "us", "them")
    for i, (name, table) in enumerate((("people", people), ("", None), ("sides", sides))):
        if name:
            made[i] = step(
                made[i].id,
                outputs=(f"{name}.parquet",),
                run=lambda ctx, table=table, name=name: table.to_parquet(
                    ctx.output(f"{name}.parquet")
                ),
            )
    return made


def test_half_time_is_asked_for_when_only_the_end_is_known(storage, unclear):
    assert run(storage, unclear, us_defends_first="left").states["halves"] == State.NEEDS_INPUT


def test_an_unclear_guess_is_asked_about_and_answered(storage, tmp_path, unclear):
    path = tmp_path / "settings.json"
    path.write_text(json.dumps(settings(field=FIELD).model_dump(mode="json")))
    result = run(storage, unclear)
    assert result.states["halves"] == State.NEEDS_INPUT, result.errors
    asked = json.loads(storage.path("halves/question/question.json").read_text())
    assert (asked["kind"], asked["settings_path"], asked["pictures"]) == ("halves", "halves", [])
    assert set(asked["proposed"]) == {"halftime_s", "one_half", "us_defends_first"}
    assert asked["details"]["agreement"] < 0.8

    answer = CliRunner().invoke(app, ["answer", str(path), "halves", "8:20", "left"])
    assert answer.exit_code == 0, answer.stderr
    using = GameSettings.model_validate_json(path.read_bytes())
    assert (using.halves.halftime_s, using.halves.us_defends_first) == (500, "left")
    assert go(unclear, storage, using)[0].states["halves"] == State.DONE


@pytest.mark.parametrize(
    ("time", "seconds"), [("none", None), ("2070", 2070), ("34:30", 2070), ("0:05.5", 5.5)]
)
def test_times_can_be_written_in_several_ways(tmp_path, time, seconds):
    path = tmp_path / "settings.json"
    path.write_text(json.dumps(settings().model_dump(mode="json")))
    assert CliRunner().invoke(app, ["answer", str(path), "halves", time, "right"]).exit_code == 0
    assert json.loads(path.read_text())["halves"] == {
        "halftime_s": seconds,
        "one_half": seconds is None,
        "us_defends_first": "right",
    }


@pytest.mark.parametrize(
    "words",
    [[], ["34:30"], ["34:30", "north"], ["34:75", "left"], ["half", "left"], ["1", "left", "--split", "1"]],
)  # fmt: skip
def test_a_wrong_answer_changes_nothing(tmp_path, words):
    path = tmp_path / "settings.json"
    path.write_text(json.dumps(settings().model_dump(mode="json")))
    before = path.read_bytes()
    result = CliRunner().invoke(app, ["answer", str(path), "halves", *words])
    assert result.exit_code == 1 and "film:" in result.stderr
    assert path.read_bytes() == before
