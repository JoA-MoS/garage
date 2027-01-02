import functools
import json
import logging
import os
import signal

import httpx
import pandas as pd
import pytest
from fake_api import TOKEN, FakeApi, FakeClock
from fakes import GAME, settings, step, write
from typer.testing import CliRunner

from video_worker import api as api_module
from video_worker import cli as cli_module
from video_worker import pipeline as pipeline_module
from video_worker import serve as serve_module
from video_worker.cli import app
from video_worker.steps import NeedsInput, Question, StepError


@pytest.fixture
def film(storage, tmp_path, monkeypatch):
    """Call the command line with a pipeline of fake steps."""
    path = tmp_path / "settings.json"
    path.write_text(settings(clips=[clip("first"), clip("second")]).model_dump_json())

    def call(command, *args, pipeline=(), file=path):
        monkeypatch.setattr(pipeline_module, "PIPELINE", tuple(pipeline))
        given = [] if command in ("manifest", "schema") else [str(file)]
        return CliRunner().invoke(app, [command, *given, *map(str, args)])

    call.path = path
    return call


def clip(id):
    return {"id": id, "label": id, "start_s": 0, "length_s": 1}


def raises(error):
    def run_step(ctx):
        raise error

    return run_step


QUESTION = NeedsInput(Question("name_groups", "ask", (), None, "groups"))


def test_run_prints_each_change_and_exits_0(film):
    result = film("run", pipeline=[step("a")])
    assert result.exit_code == 0
    lines = [line.split()[:2] for line in result.stdout.splitlines()]
    assert lines == [["a", "READY"], ["a", "RUNNING"], ["a", "DONE"]]
    assert "REUSED" in film("run", pipeline=[step("a")]).stdout


def test_run_exits_2_when_input_is_needed(film):
    result = film("run", pipeline=[step("ask", run=raises(QUESTION)), step("b")])
    assert result.exit_code == 2
    assert "name_groups" in result.stdout and "ask/question" in result.stdout


def test_run_exits_1_on_failure_even_with_a_question(film):
    steps = [step("ask", run=raises(QUESTION)), step("bad", run=raises(StepError("one\ntwo")))]
    result = film("run", pipeline=steps)
    assert result.exit_code == 1
    assert "StepError: one" in result.stdout and "two" not in result.stdout
    assert "bad/error.txt" in result.stdout


def test_run_exits_130_when_cancelled(film):
    def interrupted(ctx):
        os.kill(os.getpid(), signal.SIGINT)
        while True:
            ctx.check_cancelled()

    result = film("run", pipeline=[step("a", run=interrupted)])
    assert result.exit_code == 130
    assert "CANCELLED" in result.stdout


def test_until_and_force(film):
    steps = [step("a"), step("b", ["a"]), step("c", ["b"])]
    assert " c " not in film("run", "--until", "b", pipeline=steps).stdout
    out = film("run", "--force", "a", "--force", "b", pipeline=steps).stdout
    assert out.count("RUNNING") == 3
    bad = film("run", "--until", "nope", pipeline=steps)
    assert bad.exit_code == 1 and "nope" in bad.stderr


def test_a_reserved_clip_id_is_explained(film, tmp_path):
    bad = tmp_path / "bad.json"
    data = settings().model_dump(mode="json") | {"clips": [clip("done")]}
    bad.write_text(json.dumps(data))
    result = film("run", file=bad)
    assert result.exit_code == 1
    assert "clips.0.id: " in result.stderr and "keeps files of its own" in result.stderr


def test_bad_settings_are_explained_without_quoting_them(film, tmp_path):
    bad = tmp_path / "bad.json"
    data = settings().model_dump(mode="json")
    data["them"] = {"display_name": "Yaks", "numbers": ["Yolanda"], "Yusuf": 1}
    data["sources"] = ["Yaks/game.mp4"]
    bad.write_text(json.dumps(data))
    result = film("run", file=bad)
    assert result.exit_code == 1
    assert "them.numbers" in result.stderr and "sources" in result.stderr
    assert not any(word in result.output for word in ("Yaks", "Yolanda", "Yusuf"))
    missing = film("run", file=tmp_path / "none.json")
    assert missing.exit_code == 1 and "No such file" in missing.stderr


def test_keys_of_a_bad_settings_file_are_not_quoted(film, tmp_path):
    data = settings().model_dump(mode="json")
    mark = {"x": 1, "y": 2}
    data["field"] = {"length_m": 70, "width_m": 45, "snap_lines": []}
    data["field"]["marks"] = {"Yusuf": mark, "Yann": {"x": "no", "y": 2}, "spot": {"x": "no"}}
    data["tuning"] = {"Yolanda": "fast"}
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps(data))
    result = film("run", file=bad)
    assert result.exit_code == 1
    for where in ("field.marks:", "field.marks.spot.x:", "tuning:"):
        assert where in result.stderr
    assert not any(word in result.output for word in ("Yusuf", "Yann", "Yolanda"))


def test_a_folder_that_cannot_be_used_is_reported_without_its_name(film, storage):
    storage.root.write_text("a file where the folder should be")
    result = film("run", pipeline=[step("a")])
    assert result.exit_code == 1
    assert "File exists" in result.stderr and GAME not in result.output


def test_a_busy_game_is_refused(film, storage):
    with storage.workspace():
        result = film("run", pipeline=[step("a")])
        assert result.exit_code == 1 and str(os.getpid()) in result.stderr
        assert str(os.getpid()) in film("status", pipeline=[step("a")]).stdout


def test_status_shows_states_without_running(film, storage):
    result = film("status", pipeline=[step("a"), step("b", ["a"])])
    assert result.exit_code == 0
    assert [line.split() for line in result.stdout.splitlines()] == [
        ["a", "READY"],
        ["b", "WAITING"],
    ]
    assert not storage.root.exists()


def test_manifest_and_schema_are_json(film):
    assert json.loads(film("manifest", pipeline=[step("a")]).stdout)["steps"][0]["id"] == "a"
    assert "game_id" in json.loads(film("schema").stdout)["properties"]


# --- score

CLIP = {
    "fps": 30,
    "frames": [
        {"p": [[0, 0, 0, 7, 1, 0, 0, 1], [5, 5, 1, 0, 2, 0, 0, 2]], "b": [0, 0]},
        {"p": [[0, 0, 0, 7, 1, 0, 0, 1], [5, 5, 1, 0, 2, 0, 0, 2]], "b": None},
    ],
}


def last_step(ctx):
    ctx.output("clip-first.json").write_text(json.dumps(CLIP))
    ctx.output("clip-second.json").write_text("{}")
    boxes = {"frame": [1, 1], "x1": [0, 50], "y1": [0, 0], "x2": [10, 60], "y2": [20, 20]}
    people = pd.DataFrame(boxes | {"role": ["us", "them"], "num": [7, 0]})
    people.to_parquet(ctx.output("people.parquet"))


@pytest.fixture
def scored(film):
    made = step("replay", outputs=("clip-*.json", "people.parquet"), run=last_step)
    assert film("run", pipeline=[made]).exit_code == 0
    return functools.partial(film, pipeline=[made])


def values(result) -> dict[str, str]:
    return dict(line.split()[:2] for line in result.stdout.splitlines())


def test_score_prints_the_six_measures_of_the_first_clip(scored):
    result = scored("score")
    assert result.exit_code == 0
    got = values(result)
    assert list(got) == [
        "jump_pct",
        "follow_s",
        "ball_pct",
        "ball_jump_pct",
        "num_us_pct",
        "num_them_pct",
    ]
    assert got["num_us_pct"] == "100" and got["ball_pct"] == "50" and got["ball_jump_pct"] == "n/a"


def test_score_against_a_baseline(scored, tmp_path):
    baseline = tmp_path / "base.json"
    baseline.write_text(json.dumps({"game": GAME, "scores": {"ball_pct": 52, "num_us_pct": 95}}))
    assert scored("score", "--baseline", baseline).exit_code == 0
    baseline.write_text(json.dumps({"scores": {"ball_pct": 90, "num_us_pct": 95}}))
    result = scored("score", "--baseline", baseline)
    assert result.exit_code == 1
    assert "ball_pct 50 vs 90" in result.stdout and "num_us_pct 100 vs" not in result.stdout


@pytest.mark.parametrize("text", ["{}", "[]", '{"scores": {}}', "{"])
def test_a_baseline_without_scores_is_an_error(scored, tmp_path, text):
    baseline = tmp_path / "base.json"
    baseline.write_text(text)
    result = scored("score", "--baseline", baseline)
    assert result.exit_code == 1 and "scores" in result.stderr


@pytest.mark.parametrize("kind", ["csv", "parquet"])
def test_score_against_truth(scored, tmp_path, kind):
    boxes = {"frame": [1, 1], "x1": [0, 50], "y1": [0, 0], "x2": [10, 60], "y2": [20, 20]}
    truth = pd.DataFrame(boxes | {"role": ["us", "official"], "num": [7, 0]})
    path = tmp_path / f"truth.{kind}"
    truth.to_csv(path, index=False) if kind == "csv" else truth.to_parquet(path)
    result = scored("score", "--truth", path)
    assert result.exit_code == 0
    assert values(result)["role_pct"] == "50" and values(result)["num_pct"] == "100"


def test_truth_is_compared_with_the_accuracy_of_the_baseline(scored, tmp_path):
    boxes = {"frame": [1, 1], "x1": [0, 50], "y1": [0, 0], "x2": [10, 60], "y2": [20, 20]}
    truth, baseline = tmp_path / "truth.csv", tmp_path / "base.json"
    pd.DataFrame(boxes | {"role": ["us", "official"], "num": [7, 0]}).to_csv(truth, index=False)

    def against(accuracy):
        blocks = {"scores": {"ball_pct": 52}, "accuracy": {"all": accuracy}}
        baseline.write_text(json.dumps(blocks))
        return scored("score", "--truth", truth, "--baseline", baseline)

    # The measures of a clip have some slack (50 against 52 passes); accuracy has none.
    assert against({"role_pct": 50, "num_pct": 100, "n": 9, "num_visible": 4}).exit_code == 0
    result = against({"role_pct": 51, "num_pct": 100})
    assert result.exit_code == 1 and "worse: role_pct 50 vs 51" in result.stdout
    assert "ball_pct 50 vs" not in result.stdout
    result = against({})
    assert result.exit_code == 1 and "accuracy" in result.stderr
    # Without --truth nothing was measured, so the block is not needed.
    assert scored("score", "--baseline", baseline).exit_code == 0


def test_score_without_a_clip_file_says_so(film, storage):
    result = film("score")
    assert result.exit_code == 1
    assert "replay step has not finished" in result.stderr
    assert not storage.root.exists()


def test_score_refuses_files_made_with_other_settings(film):
    made = step(
        "replay", outputs=("clip-*.json", "people.parquet"), run=last_step, settings=["clips"]
    )
    assert film("run", pipeline=[made]).exit_code == 0
    assert film("score", pipeline=[made]).exit_code == 0
    longer = clip("first") | {"length_s": 2}
    film.path.write_text(settings(clips=[longer, clip("second")]).model_dump_json())
    result = film("score", pipeline=[made])
    assert result.exit_code == 1 and "out of date" in result.stderr
    assert result.stdout == ""


def test_score_needs_a_clip(film, tmp_path):
    path = tmp_path / "no-clips.json"
    path.write_text(settings().model_dump_json())
    result = film("score", file=path)
    assert result.exit_code == 1 and "clip" in result.stderr


def test_score_truth_needs_the_people_table(film, tmp_path):
    only_clip = step(
        "replay",
        outputs=("clip-*.json",),
        run=lambda ctx: ctx.output("clip-first.json").write_text(json.dumps(CLIP)),
    )
    film("run", pipeline=[only_clip])
    result = film("score", "--truth", tmp_path / "t.csv", pipeline=[only_clip])
    assert result.exit_code == 1 and "people.parquet" in result.stderr


def test_a_step_writes_what_the_next_one_reads(film):
    result = film("run", pipeline=[step("a", run=write("1")), step("b", ["a"])])
    assert result.exit_code == 0


def test_warnings_are_shown_by_run_and_status(film):
    def warned(ctx):
        ctx.output("out.txt").write_text("a")
        ctx.warn("Minutes 3 to 9 look odd.")

    steps = [step("a", run=warned), step("b", ["a"])]
    for command in ("run", "run", "status"):
        result = film(command, pipeline=steps)
        assert result.exit_code == 0
        lines = [line.split(maxsplit=2) for line in result.stdout.splitlines()]
        assert lines.count(["a", "WARNING", "Minutes 3 to 9 look odd."]) == 1
        assert not any(line[:2] == ["b", "WARNING"] for line in lines)
    # A result that no longer applies says nothing about the next one.
    out_of_date = film("status", pipeline=[step("a", run=warned, version=2)])
    assert "WARNING" not in out_of_date.stdout


# --- film work


class Ended(BaseException):
    """In place of os._exit."""


@pytest.fixture
def worker(storage, monkeypatch):
    """Call `film work` with an API in memory and a clock that never waits."""
    clock = FakeClock()
    fake = FakeApi(clock)
    monkeypatch.setenv("VIDEO_WORKER_TOKEN", TOKEN)
    monkeypatch.delenv("VIDEO_API_URL", raising=False)
    real_client, real_serve = api_module.VideoApi, serve_module.serve
    addresses = []

    def client(url, token):
        addresses.append(url)
        real_client(url, token).close()  # what is wrong with these is for the real one to say
        return fake.client(token)

    def end(code):
        raise Ended(code)

    monkeypatch.setattr(os, "_exit", end)
    monkeypatch.setattr(api_module, "VideoApi", client)
    monkeypatch.setattr(serve_module, "serve", functools.partial(real_serve, clock=clock))

    def call(*pipeline):
        monkeypatch.setattr(pipeline_module, "PIPELINE", pipeline)
        before = {number: signal.getsignal(number) for number in (signal.SIGINT, signal.SIGTERM)}
        try:
            return CliRunner().invoke(app, ["work"])
        finally:
            for number, handler in before.items():
                signal.signal(number, handler)

    call.api, call.clock, call.addresses = fake, clock, addresses
    yield call
    clock.let_go()


@pytest.mark.parametrize("number", [signal.SIGINT, signal.SIGTERM])
def test_ctrl_c_releases(worker, storage, number):
    run = worker.api.start(settings())
    worker.clock.at(20, lambda: os.kill(os.getpid(), number))
    result = worker(step("a", run=lambda ctx: worker.clock.work(ctx, 500)))
    assert result.exit_code == 0, result.output
    assert run.states() == {"a": "READY"}
    assert run["a"].tries == 0
    assert storage.busy() is None
    assert "Started a of run" in result.stderr and "Stopped" in result.stderr
    assert worker.addresses == ["http://localhost:3334/api/graphql"]


def test_a_second_ctrl_c_ends_at_once(worker, monkeypatch):
    monkeypatch.setattr(cli_module, "time", worker.clock)
    worker.api.start(settings())
    interrupt = functools.partial(os.kill, os.getpid(), signal.SIGINT)
    worker.clock.at(20, interrupt)
    worker.clock.at(22, functools.partial(os.kill, os.getpid(), signal.SIGTERM))
    worker.clock.at(24, interrupt)
    deaf = functools.partial(worker.clock.work, seconds=500, deaf=True)
    with pytest.raises(Ended, match="130"):
        worker(step("a", run=deaf))
    assert worker.clock.now < 1026


def test_one_ctrl_c_that_arrives_twice_still_releases(worker):
    run = worker.api.start(settings())
    interrupt = functools.partial(os.kill, os.getpid(), signal.SIGINT)
    worker.clock.at(20, interrupt)
    worker.clock.at(20, interrupt)
    result = worker(step("a", run=lambda ctx: worker.clock.work(ctx, 500)))
    assert result.exit_code == 0
    assert run.states() == {"a": "READY"}


def test_work_needs_a_token(worker, monkeypatch):
    monkeypatch.setenv("VIDEO_WORKER_TOKEN", " ")
    result = worker()
    assert result.exit_code == 1
    assert "VIDEO_WORKER_TOKEN is not set" in result.stderr


def test_work_with_a_wrong_token_names_the_variable_only(worker, monkeypatch):
    monkeypatch.setenv("VIDEO_WORKER_TOKEN", "not-the-right-one")
    result = worker(step("a"))
    assert result.exit_code == 1
    assert "VIDEO_WORKER_TOKEN" in result.stderr
    assert "not-the-right-one" not in result.output


def test_work_takes_the_address_from_the_environment(worker, monkeypatch):
    monkeypatch.setenv("VIDEO_API_URL", "nowhere")
    result = worker(step("a"))
    assert result.exit_code == 1
    assert "VIDEO_API_URL" in result.stderr
    assert worker.addresses == ["nowhere"]


def test_the_address_is_not_logged(worker, caplog):
    caplog.set_level(logging.INFO)  # as if a library had set up the root logger
    worker.clock.at(5, functools.partial(os.kill, os.getpid(), signal.SIGINT))
    assert worker(step("a")).exit_code == 0
    assert "Ready for work" in caplog.text
    assert "api.test" not in caplog.text


def test_work_says_so_when_the_api_refuses_the_worker(worker):
    refusal = {"errors": [{"extensions": {"code": "BAD_USER_INPUT"}}]}
    worker.api.instead["registerWorker"] = lambda request: httpx.Response(200, json=refusal)
    result = worker(step("a"))
    assert result.exit_code == 1
    assert "does not accept this worker (BAD_USER_INPUT)" in result.stderr
