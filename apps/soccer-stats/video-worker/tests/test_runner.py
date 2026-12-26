import json
import os
import signal
import subprocess
import sys
import threading
import time

import pytest
from fakes import GAME, go, settings, step, write
from pydantic import ValidationError

from video_worker import runner
from video_worker.runner import status
from video_worker.steps import NeedsInput, Question, State, StepError
from video_worker.storage import GameBusy

WAITING, READY, RUNNING = State.WAITING, State.READY, State.RUNNING
NEEDS_INPUT, DONE, REUSED = State.NEEDS_INPUT, State.DONE, State.REUSED
FAILED, CANCELLED = State.FAILED, State.CANCELLED
WAIT = 10  # seconds before a stuck test gives up


def done(storage, step_id):
    return json.loads(storage.path(f"{step_id}/done.json").read_text())


def ask(ctx):
    ctx.output("out.txt").write_text("half")
    ctx.question_picture("groups.jpg").write_text("picture")
    raise NeedsInput(
        Question("name_groups", "ask", ("groups.jpg",), {"0": "us"}, settings_path="groups")
    )


def fail(ctx):
    ctx.output("out.txt").write_text("half")
    raise RuntimeError("broken pipe")


# --- reuse


def test_second_run_reuses_everything(storage):
    steps = [step("a"), step("b", ["a"])]
    first, seen = go(steps, storage)
    assert first.states == {"a": DONE, "b": DONE}
    assert seen.changes() == [
        ("a", "READY"),
        ("a", "RUNNING"),
        ("a", "DONE"),
        ("b", "READY"),
        ("b", "RUNNING"),
        ("b", "DONE"),
    ]
    again, seen = go(steps, storage)
    assert again.states == {"a": REUSED, "b": REUSED}
    assert seen.started() == []


def test_changing_one_section_reruns_only_users_and_what_follows(storage):
    def copy_field(ctx):
        ctx.output("out.txt").write_text(str(ctx.settings.players_on_field))

    steps = [
        step("video"),
        step("uses", ["video"], copy_field, settings=("players_on_field",)),
        step("after", ["uses"]),
        step("other", ["video"], settings=("halves",)),
    ]
    go(steps, storage)
    result, _ = go(steps, storage, settings(players_on_field=7))
    assert result.states == {"video": REUSED, "uses": DONE, "after": DONE, "other": REUSED}


def test_same_output_lets_later_steps_be_reused(storage):
    go([step("a"), step("b", ["a"])], storage)
    result, _ = go([step("a", version=2), step("b", ["a"])], storage)
    assert result.states == {"a": DONE, "b": REUSED}


def test_version_bump_reruns_step(storage):
    go([step("a"), step("b", ["a"])], storage)
    result, _ = go([step("a", version=2, run=write("new")), step("b", ["a"])], storage)
    assert result.states == {"a": DONE, "b": DONE}


def test_tuning_reruns_only_steps_that_declare_it(storage):
    steps = [step("tuned", settings=("tuning",)), step("plain")]
    go(steps, storage)
    result, _ = go(steps, storage, settings(tuning={"gate": 2}))
    assert result.states == {"tuned": DONE, "plain": REUSED}


def test_force_reruns_a_step_and_does_not_hide_a_failure(storage):
    go([step("a"), step("b")], storage)
    result, _ = go([step("a"), step("b")], storage, force=["a"])
    assert result.states == {"a": DONE, "b": REUSED}
    go([step("a", run=fail)], storage, force=["a"])
    assert not storage.exists("a/out.txt")
    result, _ = go([step("a")], storage)
    assert result.states == {"a": DONE}


def test_force_must_name_a_step_of_this_run(storage):
    with pytest.raises(ValueError, match="nope"):
        go([step("a")], storage, force=["nope"])
    with pytest.raises(ValueError, match="b"):
        go([step("a"), step("b")], storage, until="a", force=["b"])


def test_until_leaves_later_steps_out(storage):
    result, _ = go([step("a"), step("b", ["a"]), step("c", ["b"])], storage, until="b")
    assert result.states == {"a": DONE, "b": DONE}


@pytest.mark.parametrize("damage", ["missing", "size", "record", "not a record"])
def test_a_damaged_result_is_not_finished(storage, damage):
    go([step("a")], storage)
    if damage == "missing":
        storage.path("a/out.txt").unlink()
    elif damage == "size":
        storage.path("a/out.txt").write_text("longer than before")
    elif damage == "record":
        storage.path("a/done.json").write_text('{"key": ')
    else:
        storage.path("a/done.json").write_text("[]")
    result, _ = go([step("a")], storage)
    assert result.states == {"a": DONE}


def test_done_json_records_the_run(storage):
    def measured(ctx):
        ctx.output("out.txt").write_text("four")
        ctx.measure(boxes=3, share=float("nan"))
        ctx.measure(seconds=1.5)

    result, _ = go([step("a", run=measured, version=4)], storage)
    record = done(storage, "a")
    assert record["outputs"]["out.txt"]["size"] == 4
    assert len(record["outputs"]["out.txt"]["sha256"]) == len(record["key"]) == 64
    assert record["version"] == 4
    assert record["measurements"] == {"boxes": 3, "share": None, "seconds": 1.5}
    assert record["started"] <= record["finished"]
    assert result.records["a"].key == record["key"]


def test_file_patterns_record_what_was_written(storage):
    def clips(*names):
        def run_step(ctx):
            for name in names:
                ctx.output(f"{name}.json").write_text(name)

        return run_step

    def read_one(ctx):
        ctx.output("out.txt").write_text(ctx.input("clips/one.json").read_text())

    after = step("after", ["clips"], read_one)
    go([step("clips", outputs=("*.json",), run=clips("one", "two")), after], storage)
    assert set(done(storage, "clips")["outputs"]) == {"one.json", "two.json"}
    assert storage.path("after/out.txt").read_text() == "one"
    go([step("clips", outputs=("*.json",), run=clips("one"), version=2)], storage)
    assert not storage.exists("clips/two.json")


# --- source videos


def test_source_video_is_part_of_the_key_only_where_declared(storage):
    def read(ctx):
        ctx.output("out.txt").write_bytes(b"".join(p.read_bytes() for p in ctx.sources()))

    steps = [step("video", run=read, settings=("sources",)), step("plain")]
    go(steps, storage)
    assert storage.path("video/out.txt").read_bytes() == b"video"
    (storage.root.parent / "game.mp4").write_bytes(b"other")
    result, _ = go(steps, storage)
    assert result.states == {"video": DONE, "plain": REUSED}


def test_a_missing_video_fails_only_the_step_that_reads_it(storage):
    (storage.root.parent / "game.mp4").unlink()
    result, _ = go([step("video", settings=("sources",)), step("plain")], storage)
    assert result.states == {"video": FAILED, "plain": DONE}
    assert "source video 1 of 1" in result.errors["video"]


# --- what a step may touch


def error_of(storage, **changes):
    """The message and the saved details of a step that has to fail."""
    steps = [step("a"), step("b"), step("c", ["a"], **changes)]
    result, _ = go(steps, storage)
    assert result.states["c"] == FAILED
    return result.errors["c"], storage.path("c/error.txt").read_text()


def test_inputs_by_short_and_full_name(storage):
    def read(ctx):
        text = ctx.input("out.txt").read_text() + ctx.input("a/out.txt").read_text()
        ctx.output("out.txt").write_text(text)

    go([step("a"), step("b", ["a"], read)], storage)
    assert storage.path("b/out.txt").read_text() == "aa"


def test_a_short_name_made_by_two_steps_is_an_error(storage):
    steps = [step("a"), step("b"), step("c", ["a", "b"], lambda ctx: ctx.input("out.txt"))]
    result, _ = go(steps, storage)
    assert result.errors["c"].startswith("UndeclaredError: ")
    details = storage.path("c/error.txt").read_text()
    assert "a/out.txt" in details and "b/out.txt" in details


@pytest.mark.parametrize("name", ["b/out.txt", "a/other.txt", "other.txt", "a/done.json"])
def test_undeclared_input_is_an_error(storage, name):
    message, details = error_of(storage, run=lambda ctx: ctx.input(name))
    assert message.startswith("UndeclaredError: ")
    assert name not in message and name in details  # a file name may come from a clip id


def test_undeclared_output_is_an_error(storage):
    message, details = error_of(storage, run=lambda ctx: ctx.output("other.txt"))
    assert message.startswith("UndeclaredError: ")
    assert "other.txt" not in message and "other.txt" in details


def test_undeclared_sources_and_settings_are_errors(storage):
    assert "'sources'" in error_of(storage, run=lambda ctx: ctx.sources())[0]
    assert "'groups'" in error_of(storage, run=lambda ctx: ctx.settings.groups)[0]


@pytest.mark.parametrize("read", [lambda s: getattr(s, "groups", None), lambda s: hasattr(s, "us")])
def test_an_undeclared_section_cannot_be_read_as_missing(storage, read):
    assert error_of(storage, run=lambda ctx: read(ctx.settings))[0].startswith("UndeclaredError: ")


def test_a_step_that_forgets_an_output_fails(storage):
    assert "out.txt" in error_of(storage, run=lambda ctx: None)[0]


@pytest.mark.parametrize("scratch", ["scratch.bin", "never-written.bin"])
def test_an_output_that_is_a_link_is_refused(storage, scratch):
    def link(ctx):
        target = ctx.output("out.txt").with_name("scratch.bin")
        target.write_text("x")
        ctx.output("out.txt").symlink_to(target.with_name(scratch))

    assert "link" in error_of(storage, run=link)[0]
    assert not os.path.lexists(storage.root / "c/out.txt")


def test_steps_cannot_change_each_others_settings(storage):
    def change(ctx):
        ctx.settings.them.numbers.append(1)
        ctx.output("out.txt").write_text(str(ctx.settings.them.numbers))

    using = settings()
    go([step("a", run=change, settings=("them",))], storage, using)
    assert using.them.numbers == [87]


# --- failures


def test_crash_leaves_no_output(storage):
    result, _ = go([step("a", run=fail), step("b", ["a"]), step("other")], storage)
    assert result.states == {"a": FAILED, "b": WAITING, "other": DONE}
    assert not storage.exists("a/out.txt") and not storage.exists("a/done.json")
    assert result.errors["a"] == "RuntimeError"
    details = storage.path("a/error.txt").read_text()
    assert "Traceback" in details and "broken pipe" in details
    result, _ = go([step("a")], storage)
    assert result.states["a"] == DONE
    assert not storage.exists("a/error.txt")


def test_a_full_disk_while_saving_fails_the_step(storage, monkeypatch):
    real = storage.put

    def put(key, src):
        if key == "a/two.txt":
            raise OSError(28, "No space left on device")
        real(key, src)

    def both(ctx):
        ctx.output("one.txt").write_text("1")
        ctx.output("two.txt").write_text("2")

    monkeypatch.setattr(storage, "put", put)
    result, _ = go([step("a", run=both, outputs=("one.txt", "two.txt"))], storage)
    assert result.states == {"a": FAILED}
    assert not storage.exists("a/one.txt") and not storage.exists("a/done.json")


def test_failure_lets_a_running_sibling_finish(storage):
    both_running = threading.Barrier(2, timeout=WAIT)
    failed = threading.Event()

    def fails(ctx):
        both_running.wait()
        raise RuntimeError("no")

    def finishes(ctx):
        both_running.wait()
        assert failed.wait(WAIT)
        ctx.check_cancelled()
        ctx.output("out.txt").write_text("ok")

    def on_event(event):
        if event.state == FAILED:
            failed.set()

    steps = [step("a", run=fails), step("b", run=finishes, resource="gpu"), step("c", ["a", "b"])]
    result = runner.run(steps, settings(), storage, on_event)
    assert result.states == {"a": FAILED, "b": DONE, "c": WAITING}


def open_missing(ctx):
    ctx.sources()[0].with_name("yaks-away.mp4").read_bytes()


def look_up(ctx):
    {}[ctx.settings.them.display_name]


@pytest.mark.parametrize(
    ("wrong", "expected"),
    [(open_missing, "FileNotFoundError: No such file or directory"), (look_up, "KeyError")],
)
def test_error_text_from_libraries_is_not_shown(storage, wrong, expected):
    result, seen = go([step("a", run=wrong, settings=("sources", "them"))], storage)
    assert result.errors == {"a": expected}
    for word in (GAME, "yaks-away", "Yaks"):
        assert word not in repr(seen.events)
    assert "Traceback" in storage.path("a/error.txt").read_text()


def test_text_of_a_step_error_is_shown(storage):
    def explain(ctx):
        raise StepError("mark at least 4 field points")

    result, _ = go([step("a", run=explain)], storage)
    assert result.errors["a"] == "StepError: mark at least 4 field points"


def test_a_video_that_was_away_costs_nothing(storage, tmp_path):
    steps = [step("video", settings=("sources",)), step("after", ["video"])]
    go(steps, storage)
    video = storage.root.parent / "game.mp4"
    away = video.rename(tmp_path / "away.mp4")
    for force in ([], ["video"]):
        result, _ = go(steps, storage, force=force)
        assert result.states == {"video": FAILED, "after": WAITING}
        assert status(steps, settings(), storage) == {"video": FAILED, "after": WAITING}
    away.rename(video)
    result, _ = go(steps, storage)
    assert result.states == {"video": REUSED, "after": REUSED}
    assert not storage.exists("video/error.txt")


def test_a_thread_that_cannot_start_fails_the_step(storage, monkeypatch):
    real = threading.Thread.start

    def start(thread):
        if thread.name == "a":
            raise RuntimeError("can't start new thread")
        real(thread)

    monkeypatch.setattr(threading.Thread, "start", start)
    result, _ = go([step("a"), step("b", ["a"]), step("other")], storage)
    assert result.states == {"a": FAILED, "b": WAITING, "other": DONE}


def test_settings_never_reach_messages(storage):
    def invalid(ctx):
        settings(them={"display_name": "Yaks", "numbers": ["Yolanda"]})

    result, seen = go([step("a", run=invalid)], storage)
    assert result.errors["a"].startswith(ValidationError.__name__)
    assert "them.numbers" in result.errors["a"]
    for text in (repr(seen.events), repr(result.errors)):
        assert "Yolanda" not in text and "Yaks" not in text


# --- questions


def test_question_pauses_branch_but_not_siblings(storage):
    steps = [step("ask", run=ask), step("after_ask", ["ask"]), step("other")]
    result, _ = go(steps, storage)
    assert result.states == {"ask": NEEDS_INPUT, "after_ask": WAITING, "other": DONE}
    assert result.questions["ask"].kind == "name_groups"
    assert not storage.exists("ask/out.txt") and not storage.exists("ask/done.json")
    assert storage.path("ask/question/groups.jpg").read_text() == "picture"
    saved = json.loads(storage.path("ask/question/question.json").read_text())
    assert saved["pictures"] == ["groups.jpg"]
    assert saved["proposed"] == {"0": "us"}
    assert saved["settings_path"] == "groups"
    assert status(steps, settings(), storage)["ask"] == NEEDS_INPUT

    result, _ = go([step("ask"), step("after_ask", ["ask"])], storage)
    assert result.states == {"ask": DONE, "after_ask": DONE}
    assert not storage.exists("ask/question")


@pytest.mark.parametrize("force", [[], ["ask"]])
def test_a_failure_keeps_the_pending_question(storage, force):
    go([step("ask", run=ask)], storage)
    broken = [step("ask", run=fail)]
    result, _ = go(broken, storage, force=force)
    assert result.states == {"ask": FAILED}
    assert storage.path("ask/question/groups.jpg").read_text() == "picture"
    assert storage.exists("ask/question/question.json")
    assert status(broken, settings(), storage) == {"ask": FAILED}  # how the last try ended
    go([step("ask", run=ask)], storage)
    assert status(broken, settings(), storage) == {"ask": NEEDS_INPUT}
    go([step("ask")], storage)
    assert storage.names("ask") == ["done.json", "out.txt"]


def test_a_cancelled_forced_step_keeps_the_pending_question(storage):
    def interrupted(ctx):
        os.kill(os.getpid(), signal.SIGINT)

    go([step("ask", run=ask)], storage)
    go([step("ask", run=interrupted)], storage, force=["ask"])
    assert storage.exists("ask/question/question.json")


def test_a_badly_asked_question_keeps_the_pending_one(storage):
    def no_picture(ctx):
        raise NeedsInput(Question("halves", "ask", ("none.jpg",), None, "halves"))

    go([step("ask", run=ask)], storage)
    result, _ = go([step("ask", run=no_picture)], storage)
    assert result.states == {"ask": FAILED}
    assert storage.exists("ask/question/groups.jpg")


def test_a_question_with_a_missing_picture_is_a_failure(storage):
    def no_picture(ctx):
        raise NeedsInput(Question("halves", "ask", ("none.jpg",), None, "halves"))

    result, _ = go([step("ask", run=no_picture)], storage)
    assert result.states == {"ask": FAILED}


# --- running side by side


def test_cpu_and_gpu_overlap_but_two_gpu_steps_do_not(storage):
    overlap = threading.Barrier(2, timeout=WAIT)
    second_started = threading.Event()

    def meet(ctx):
        overlap.wait()  # passes only while the other step is running too
        assert not second_started.is_set()
        ctx.output("out.txt").write_text("met")

    def second(ctx):
        second_started.set()
        ctx.output("out.txt").write_text("second")

    steps = [
        step("gpu1", run=meet, resource="gpu"),
        step("gpu2", run=second, resource="gpu"),
        step("cpu1", run=meet),
    ]
    result, seen = go(steps, storage)
    assert set(result.states.values()) == {DONE}
    changes = seen.changes()
    assert changes.index(("gpu1", "DONE")) < changes.index(("gpu2", "RUNNING"))


def test_progress_reaches_the_caller_in_order(storage):
    def counts(ctx):
        ctx.progress(1, 2, "half")
        ctx.progress(2, None)
        ctx.output("out.txt").write_text("x")

    _, seen = go([step("a", run=counts)], storage)
    got = [e.progress for e in seen.events if e.progress]
    assert [(p.done, p.total, p.note) for p in got] == [(1, 2, "half"), (2, None, "")]
    assert seen.events[-1].state == DONE


def test_workers_are_shared_with_a_step_that_is_already_running(storage):
    together = threading.Barrier(2, timeout=WAIT)
    seen = {}

    def note(name, wait=lambda: None):
        def run_step(ctx):
            wait()
            seen[name] = ctx.workers
            ctx.output("out.txt").write_text(name)

        return run_step

    steps = [
        step("first", run=note("first", together.wait)),
        step("second", run=note("second", together.wait), resource="gpu"),
        step("alone", ["first", "second"], note("alone")),
    ]
    go(steps, storage)
    assert seen == {"first": 8, "second": 4, "alone": 8}


# --- interruptions


def test_killed_run_resumes(storage):
    go([step("a")], storage)
    # What a killed run leaves: a temp file, half-moved outputs without a record, its lock.
    half = storage.root / ".tmp/gone/b/out.txt"
    half.parent.mkdir(parents=True)
    half.write_text("half")
    (storage.root / "b").mkdir()
    (storage.root / "b/out.txt").write_text("half")
    (storage.root / "run.lock").write_text("999999999 1")
    steps = [step("a"), step("b", ["a"])]
    assert status(steps, settings(), storage) == {"a": DONE, "b": READY}
    result, _ = go(steps, storage)
    assert result.states == {"a": REUSED, "b": DONE}
    assert storage.path("b/out.txt").read_text() == "b"
    assert not half.exists()


KILLED = """
import sys, time
sys.path.insert(0, sys.argv[1])
from fakes import GAME, go, step
from video_worker.storage import LocalStorage

def stuck(ctx):
    ctx.output("out.txt").write_text("half")
    print("started", flush=True)
    time.sleep(60)

go([step("a"), step("b", ["a"], stuck)], LocalStorage.for_game(GAME))
"""


def test_a_run_killed_for_real_resumes(storage):
    command = [sys.executable, "-c", KILLED, os.path.dirname(__file__)]
    with subprocess.Popen(command, stdout=subprocess.PIPE, text=True) as child:
        assert child.stdout.readline() == "started\n"
        assert storage.busy() == child.pid
        with pytest.raises(GameBusy):
            go([step("a")], storage)
        child.kill()
    assert list(storage.root.glob(".tmp/*/b/out.txt"))
    result, _ = go([step("a"), step("b", ["a"])], storage)
    assert result.states == {"a": REUSED, "b": DONE}
    assert not (storage.root / ".tmp").exists()


def test_runs_of_one_game_do_not_overlap(storage):
    def nested(ctx):
        with pytest.raises(GameBusy):
            go([step("b")], storage)
        ctx.output("out.txt").write_text("x")

    result, _ = go([step("a", run=nested)], storage)
    assert result.states == {"a": DONE}


def test_ctrl_c_cancels_running_steps(storage):
    stopped = threading.Event()

    def long(ctx):
        ctx.output("out.txt").write_text("half")
        os.kill(os.getpid(), signal.SIGINT)
        end = time.monotonic() + WAIT
        try:
            while time.monotonic() < end:
                ctx.check_cancelled()
                time.sleep(0.01)
        finally:
            stopped.set()

    steps = [step("first"), step("long", ["first"], long), step("after", ["long"])]
    result, seen = go(steps, storage)
    assert result.cancelled
    assert result.states == {"first": DONE, "long": CANCELLED, "after": WAITING}
    assert stopped.is_set()  # the run waited for it
    assert seen.changes()[-1] == ("long", "CANCELLED")
    assert not storage.exists("long/out.txt") and not storage.exists("long/done.json")
    assert storage.busy() is None
    assert not (storage.root / ".tmp").exists()
    result, _ = go([step("first"), step("long", ["first"])], storage)
    assert result.states == {"first": REUSED, "long": DONE}


def test_a_step_that_ignores_cancel_is_left_behind(storage, monkeypatch):
    monkeypatch.setattr(runner, "CANCEL_WAIT_S", 0.05)
    release = threading.Event()

    def stubborn(ctx):
        os.kill(os.getpid(), signal.SIGINT)
        release.wait(WAIT)

    result, _ = go([step("a", run=stubborn)], storage)
    assert result.states == {"a": CANCELLED}
    release.set()


def test_ctrl_c_with_a_broken_listener_still_cancels_everything(storage, monkeypatch):
    both_running = threading.Barrier(2, timeout=WAIT)

    def wait(ctx):
        if both_running.wait() == 0:
            os.kill(os.getpid(), signal.SIGINT)
        end = time.monotonic() + WAIT
        while time.monotonic() < end:
            ctx.check_cancelled()
            time.sleep(0.01)

    def on_event(event):
        if event.state == CANCELLED:
            raise BrokenPipeError

    steps = [step("a", run=wait), step("b", run=wait, resource="gpu")]
    result = runner.run(steps, settings(), storage, on_event)
    assert result.cancelled
    assert result.states == {"a": CANCELLED, "b": CANCELLED}


def test_ctrl_c_while_saving_leaves_no_partial_output(storage, monkeypatch):
    real = storage.put

    def put(key, src):
        if key.endswith("done.json"):
            raise KeyboardInterrupt
        real(key, src)

    monkeypatch.setattr(storage, "put", put)
    result, _ = go([step("a")], storage)
    assert result.states == {"a": CANCELLED}
    assert not storage.exists("a/out.txt")


def test_a_broken_listener_stops_the_run(storage):
    def on_event(event):
        if event.state == RUNNING:
            raise RuntimeError("listener")

    with pytest.raises(RuntimeError, match="listener"):
        runner.run([step("a")], settings(), storage, on_event)
    assert storage.busy() is None
    assert not storage.exists("a/done.json")


def test_a_listener_that_fails_does_not_cost_a_finished_result(storage):
    def on_event(event):
        if event.state == DONE:
            raise BrokenPipeError

    with pytest.raises(BrokenPipeError):
        runner.run([step("a"), step("b", ["a"])], settings(), storage, on_event)
    assert status([step("a")], settings(), storage) == {"a": DONE}


def test_a_step_folder_that_leads_elsewhere_fails_and_is_left_alone(storage, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "done.json").write_text("mine")
    storage.root.mkdir()
    (storage.root / "a").symlink_to(outside)
    result, _ = go([step("a"), step("b")], storage)
    assert result.states == {"a": FAILED, "b": DONE}
    assert (outside / "done.json").read_text() == "mine"


# --- status


def test_status_changes_nothing(storage, tmp_path):
    steps = [step("a"), step("b", ["a"])]
    assert status(steps, settings(), storage) == {"a": READY, "b": WAITING}
    assert os.listdir(tmp_path / GAME) == ["game.mp4"]
    go([step("a"), step("b", ["a"], fail)], storage)

    def snapshot():
        return {p: p.stat().st_mtime_ns for p in sorted(tmp_path.rglob("*"))}

    before = snapshot()
    assert status(steps, settings(), storage) == {"a": DONE, "b": FAILED}
    assert snapshot() == before


def test_status_after_an_answer_is_ready_not_asking(storage):
    steps = [step("ask", run=ask, settings=("groups",))]
    go(steps, storage)
    answered = settings(groups=[{"id": 0, "means": "us"}])
    assert status(steps, answered, storage) == {"ask": READY}


def warned(ctx):
    ctx.output("out.txt").write_text("a")
    ctx.warn("Minutes 3 to 9 look odd.")
    ctx.warn("Few lines were seen.")
    ctx.warn("Few lines were seen.")


WARNINGS = ("Minutes 3 to 9 look odd.", "Few lines were seen.")


def test_warnings_are_kept_with_the_result_and_shown_again(storage):
    for state in (State.DONE, State.REUSED):
        result, seen = go([step("a", run=warned)], storage)
        assert result.states["a"] == state
        assert tuple(result.records["a"].warnings) == WARNINGS
        assert seen.events[-1].warnings == WARNINGS
    assert json.loads(storage.path("a/done.json").read_text())["warnings"] == list(WARNINGS)
    assert "RUNNING" not in [state for _, state in seen.changes()]


def test_a_result_from_before_there_were_warnings_is_reused(storage):
    go([step("a")], storage)
    path = storage.path("a/done.json")
    record = json.loads(path.read_text())
    assert record.pop("warnings") == []
    path.write_text(json.dumps(record))
    result, seen = go([step("a")], storage)
    assert result.states["a"] == State.REUSED
    assert seen.events[-1].warnings == ()


def test_a_step_that_reads_warnings_must_say_so(storage):
    def warn(ctx):
        ctx.warn("Look at minute 3.")
        write()(ctx)

    def read(ctx):
        write(json.dumps(ctx.earlier_warnings()))(ctx)

    said = [step("a", run=warn), step("b"), step("c", ["a", "b"], read, reads_warnings=True)]
    result, _ = go(said, storage)
    assert result.states["c"] == State.DONE, result.errors
    text = storage.path("c/out.txt").read_text()
    assert json.loads(text) == {"a": ["Look at minute 3."], "b": []}
    result, _ = go([*said[:2], step("d", ["a", "b"], read)], storage)
    assert "UndeclaredError" in result.errors["d"]
