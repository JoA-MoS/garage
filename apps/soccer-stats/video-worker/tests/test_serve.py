import json
import logging
import os
import threading
from itertools import pairwise
from pathlib import Path

import httpx
import numpy as np
import pytest
from fake_api import TOKEN, FakeApi, FakeClock, Refused
from fakes import GAME, settings, step, write

from video_worker import pictures
from video_worker import serve as serve_module
from video_worker.api import WrongToken
from video_worker.execute import StepJob
from video_worker.serve import serve
from video_worker.steps import NeedsInput, Question, StepError
from video_worker.storage import LocalStorage, _start_time

FAULT = httpx.Response(
    200, json={"errors": [{"extensions": {"code": "INTERNAL_SERVER_ERROR"}}], "data": None}
)
REFUSAL = httpx.Response(200, json={"errors": [{"extensions": {"code": "BAD_USER_INPUT"}}]})
HALVES = {"halftime_s": 2070, "one_half": False, "us_defends_first": "left"}
QUESTION = Question(
    "halves", "", ("sheet.jpg",), {"halftime_s": 1800}, "halves", "When was it?", {"agreement": 0.5}
)


class World:
    def __init__(self, storage):
        self.storage = storage
        self.data = storage.root.parents[1]
        self.clock = FakeClock()
        self.api = FakeApi(self.clock)

    def serve(self, *steps, until=None, token=TOKEN):
        """Run the worker until this is so; by default until every run has ended."""
        self.clock.until = until or self.all_ended
        self.clock.stop.clear()
        serve(self.api.client(token), steps, self.data, self.clock.stop, self.clock)

    def all_ended(self):
        ended = {"DONE", "REUSED", "FAILED", "CANCELLED"}
        steps = [step for run in self.api.runs for step in run.steps or ()]
        return bool(steps) and all(s.state in ended and s.lease is None for s in steps)

    def takes(self, seconds, text="same", **options):
        """What a step does: work this long, then write its file."""

        def run_step(ctx):
            self.clock.work(ctx, seconds, **options)
            ctx.output("out.txt").write_text(text)

        return run_step

    def fails_at_first(self, name, times):
        """The first of these calls meet an error inside the API."""
        real, faults = getattr(self.api, f"_{name}"), iter(range(times))

        def answer(**given):
            if next(faults, None) is not None:
                raise Refused("INTERNAL_SERVER_ERROR")
            return real(**given)

        setattr(self.api, f"_{name}", answer)

    def go_away(self):
        self.api.away = True

    def come_back(self):
        self.api.away = False

    def always(self, answer, name, step=None):
        """The API gives this answer to these calls; with a step, only to those about it."""
        real = getattr(self.api, f"_{name}")

        def answer_instead(**given):
            about = next(
                (s.id for r in self.api.runs for s in r.steps or () if s.lease == given["lease"]),
                None,
            )
            if about != step:
                return real(**given)
            raise Refused(answer.json()["errors"][0]["extensions"]["code"])

        if step is None:
            self.api.instead[name] = lambda request: answer
        else:
            setattr(self.api, f"_{name}", answer_instead)

    def is_free(self) -> bool:
        return self.storage.busy() is None and not (self.storage.root / ".tmp").exists()


@pytest.fixture
def world(storage):
    made = World(storage)
    yield made
    made.clock.let_go()


def asks(ctx):
    if ctx.settings.halves.halftime_s is None:
        ctx.question_picture("sheet.jpg").write_text("picture")
        raise NeedsInput(QUESTION)
    ctx.output("out.txt").write_text(str(ctx.settings.halves.halftime_s))


ASKS = step("ask", run=asks, settings=("halves",))


def raises(error):
    def run_step(ctx):
        raise error

    return run_step


# --- a run


def test_runs_a_whole_game_of_fake_steps(world):
    run = world.api.start(settings())

    def answer_when_asked():
        if run.states().get("ask") == "NEEDS_INPUT":
            world.api.answer(run, "ask", HALVES)
        return world.all_ended()

    ask = step("ask", ["a"], run=asks, settings=("halves",))
    last = step("last", ["ask", "g"])
    world.serve(step("a"), step("g", resource="gpu"), ask, last, until=answer_when_asked)

    assert run.states() == {"a": "DONE", "g": "DONE", "ask": "DONE", "last": "DONE"}
    assert run["a"].result["outputs"] == [{"name": "out.txt", "size": 1}]
    assert run["a"].result["cacheKey"]
    assert run["ask"].questions[0]["message"] == "When was it?"
    assert run["ask"].questions[0]["pictures"] == ["sheet.jpg"]
    assert world.storage.path("ask/out.txt").read_text() == "2070.0"
    assert run.settings["halves"] == HALVES
    assert world.is_free()


def test_a_second_run_reuses_the_results(world):
    world.api.start(settings())
    world.serve(step("a"))
    again = world.api.start(settings())
    world.serve(step("a", run=raises(RuntimeError())))
    assert again.states() == {"a": "REUSED"}
    assert again["a"].result["reused"] is True


def test_overlaps_a_cpu_and_a_gpu_step_but_not_two_of_a_kind(world):
    running, most, workers = set(), set(), {}

    def busy(id):
        def run_step(ctx):
            workers[id] = ctx.workers
            running.add(id)
            most.add(frozenset(running))
            world.clock.work(ctx, 60)
            running.remove(id)
            ctx.output("out.txt").write_text(id)

        return run_step

    world.api.start(settings())
    kinds = {"c1": "cpu", "c2": "cpu", "g1": "gpu", "g2": "gpu"}
    world.serve(*(step(id, run=busy(id), resource=kind) for id, kind in kinds.items()))
    assert world.all_ended()
    assert {frozenset(kinds[id] for id in ids) for ids in most if len(ids) > 1} == {
        frozenset({"cpu", "gpu"})
    }
    assert max(map(len, most)) == 2
    assert workers["c1"] == 8 and workers["g1"] == 4


def test_holds_the_game_while_any_of_its_steps_runs(world):
    owners = []
    world.clock.at(30, lambda: owners.append(world.storage.busy()))
    world.clock.at(90, lambda: owners.append(world.storage.busy()))
    world.api.start(settings())
    steps = step("c", run=world.takes(60)), step("g", run=world.takes(120), resource="gpu")
    world.serve(*steps)
    assert owners == [os.getpid(), os.getpid()]
    assert world.is_free()


def test_asks_every_two_seconds_when_there_is_nothing_to_do(world):
    world.serve(step("a"), until=lambda: world.clock.now >= 1021)
    assert len(world.api.times("claimStep")) == 11


def test_what_a_step_wrote_is_on_the_disk_before_the_calling_thread_stores_it(world, monkeypatch):
    synced, fsync = [], os.fsync

    def note(fd):
        name = Path(os.readlink(f"/proc/self/fd/{fd}")).name
        synced.append((threading.current_thread().name, name))
        fsync(fd)

    monkeypatch.setattr(os, "fsync", note)
    world.api.start(settings())
    world.serve(step("a"))
    assert synced[0] == ("step a", "out.txt")


# --- heartbeats


def test_a_heartbeat_every_ten_seconds_with_the_latest_progress(world):
    seen = []

    def run_step(ctx):
        world.clock.work(ctx, 15)
        ctx.progress(1, 4, "first")
        ctx.progress(2, None, "second")
        world.clock.work(ctx, 20)
        ctx.output("out.txt").write_text("")

    world.api.start(settings())
    report = world.api._reportProgress
    world.api._reportProgress = lambda lease, progress: (
        seen.append(progress) or report(lease, progress)
    )
    world.serve(step("a", run=run_step))
    latest = {"done": 2.0, "total": None, "note": "second"}
    assert seen == [None, latest, latest]
    times = world.api.times("reportProgress", "a")
    assert [round(b - a) for a, b in pairwise(times)] == [10, 10]


def test_progress_that_the_api_refuses_does_not_cost_the_lease(world):
    def run_step(ctx):
        ctx.progress(1, None, 5)
        world.clock.work(ctx, 100)
        ctx.output("out.txt").write_text("")

    run = world.api.start(settings())
    world.serve(step("a", run=run_step))
    assert run.states() == {"a": "DONE"}


def test_slow_calls_do_not_delay_heartbeats_beyond_the_lease(world):
    # Many steps that end at once are the most calls there can be beside a long one
    short = [step(f"s{i}") for i in range(8)]
    world.api.start(settings())
    world.serve(step("g", resource="gpu"), *short)
    world.api.takes = 14
    run = world.api.start(settings(), force=("g",))
    world.serve(step("g", run=world.takes(300), resource="gpu"), *short)
    assert run.states() == {step.id: "REUSED" for step in short} | {"g": "DONE"}
    times = world.api.times("reportProgress", "g")
    assert len(times) > 5
    assert max(b - a for a, b in pairwise(times)) < 50


def test_after_standby_heartbeats_go_before_claims(world):
    def standby():
        world.clock.standby = 3600

    world.clock.at(33, standby)
    run = world.api.start(settings())
    world.serve(step("a", run=world.takes(100)))
    assert run.states() == {"a": "DONE"}
    assert run["a"].tries == 1


# --- outages


def test_a_step_outlasts_a_two_minute_outage_and_reports_afterwards(world):
    world.clock.at(20, world.go_away)
    world.clock.at(140, world.come_back)
    run = world.api.start(settings())
    world.serve(step("a", run=world.takes(60)))
    assert run.states() == {"a": "DONE"}
    assert run["a"].tries == 1
    tries = [t for t in world.api.times("reportProgress", "a") if 25 < t < 140]
    assert {round(b - a) for a, b in pairwise(tries)} == {5}


def test_heartbeats_go_before_claims_after_an_outage(world):
    world.clock.at(20, world.go_away)
    world.clock.at(140, world.come_back)
    run = world.api.start(settings())
    steps = step("a", run=world.takes(200)), step("b", ["a"]), step("c", ["a"], resource="gpu")
    world.serve(*steps)
    assert set(run.states().values()) == {"DONE"}
    after = [name for t, name, _ in world.api.calls if t >= 1140]
    assert after[0] == "reportProgress"
    assert "claimStep" not in [name for t, name, _ in world.api.calls if 1025 < t < 1140]
    assert run["a"].tries == 1


def test_also_after_an_outage_too_short_to_make_a_heartbeat_late(world):
    world.clock.at(11, world.go_away)
    world.clock.at(15, world.come_back)
    world.api.start(settings())
    world.serve(step("a", run=world.takes(30)))
    first = next(name for t, name, _ in world.api.calls if t >= 1015)
    assert first == "reportProgress"
    assert max(world.api.times("reportProgress", "a")[:2]) < 19  # not due yet by the clock


@pytest.mark.parametrize("force", [(), ("a",)])
def test_a_result_finished_during_an_outage_is_reused_not_made_again(world, force):
    made = []

    def run_step(ctx):
        made.append(1)
        world.clock.work(ctx, 60)
        ctx.output("out.txt").write_text("made")

    world.clock.at(20, world.go_away)
    world.clock.at(139, world.api.another_worker_looks)
    world.clock.at(140, world.come_back)
    run = world.api.start(settings(), force=force)
    world.serve(step("a", run=run_step))
    assert made == [1]
    assert run.states() == {"a": "REUSED"}
    assert run["a"].tries == 2


def test_forced_steps_run_again_in_each_run(world):
    world.api.start(settings())
    world.serve(step("a"))
    for _ in range(2):
        run = world.api.start(settings(), force=("a",))
        world.serve(step("a"))
        assert run.states() == {"a": "DONE"}


def test_a_report_whose_answer_never_came_does_no_harm(world):
    world.api.loses_reply_of = {"completeStep"}
    run = world.api.start(settings())
    world.serve(step("a"), step("b", ["a"]))
    assert run.states() == {"a": "DONE", "b": "DONE"}


@pytest.mark.parametrize(
    "answer",
    [
        httpx.Response(502, text="<html>Bad gateway</html>"),
        httpx.Response(200, text="<html>Hello</html>"),
        FAULT,
        httpx.Response(400, json={"errors": [{"extensions": {"code": "SOMETHING_NEW"}}]}),
    ],
)
def test_an_unexpected_answer_to_a_claim_is_no_reason_to_hurry_or_to_end(world, answer):
    world.api.instead["claimStep"] = lambda request: answer
    world.clock.at(60, world.api.instead.clear)
    run = world.api.start(settings())
    world.serve(step("a"))
    assert run.states() == {"a": "DONE"}
    assert len([t for t in world.api.times("claimStep") if t < 60]) == 12


def test_waits_for_an_api_that_is_not_up_yet(world):
    world.go_away()
    world.clock.at(59, world.come_back)
    run = world.api.start(settings())
    world.serve(step("a"))
    assert run.states() == {"a": "DONE"}
    times = world.api.times("registerWorker")
    assert [round(b - a) for a, b in pairwise(times)] == [5] * 12


def test_registers_again_when_the_api_does_not_know_it(world):
    world.clock.at(20, world.api.workers.clear)
    run = world.api.start(settings())
    world.serve(step("a", run=world.takes(30)), step("b", ["a"]))
    assert run.states() == {"a": "DONE", "b": "DONE"}
    assert len(world.api.named("registerWorker")) == 2


def test_keeps_its_name_after_a_restart(world):
    world.serve(step("a"), until=lambda: True)
    world.serve(step("a"), until=lambda: world.clock.now > 1010)
    assert len(world.api.workers) == 1


def test_a_wrong_token_is_no_outage(world):
    with pytest.raises(WrongToken) as caught:
        world.serve(step("a"), token="another-token")
    assert "another-token" not in str(caught.value)
    assert len(world.api.calls) == 1


def test_a_token_that_turns_wrong_stops_the_steps(world, monkeypatch):
    refusal = {"errors": [{"extensions": {"code": "UNAUTHENTICATED"}}], "data": None}
    refuse = httpx.Response(200, json=refusal)
    for name in ("reportProgress", "claimStep", "releaseStep"):
        world.clock.at(30, lambda name=name: world.api.instead.update({name: lambda _: refuse}))
    world.api.start(settings())
    with pytest.raises(WrongToken):
        world.serve(step("a", run=world.takes(500)))
    assert world.is_free()
    assert not [t for t in threading.enumerate() if t.name == "step a"]


# --- errors inside the API


def test_a_report_that_always_fails_in_the_api_holds_up_nothing_else(world, caplog):
    world.always(FAULT, "completeStep", "c")
    run = world.api.start(settings())
    steps = (
        step("c"),
        step("g", run=world.takes(60), resource="gpu"),
        step("g2", ["g"], resource="gpu"),
    )
    world.serve(*steps)
    assert run.states() == {"c": "FAILED", "g": "DONE", "g2": "DONE"}
    assert run["c"].error == serve_module.REFUSED
    tries = world.api.times("completeStep", "c")
    assert len(tries) == serve_module.MOST_FAULTS
    assert {round(b - a) for a, b in pairwise(tries)} == {5}
    assert world.api.times("completeStep", "g")[0] < 62
    beats = world.api.times("reportProgress", "g")
    assert max(b - a for a, b in pairwise(beats)) < 11
    assert "No answer" not in caplog.text
    about = [line for line in caplog.messages if f"c of run {run.id}" in line and "inside" in line]
    assert [line.split()[0] for line in about] == ["The", "Each"]  # the first time, and the end


def test_a_heartbeat_that_always_fails_holds_up_no_other(world, caplog):
    world.always(FAULT, "reportProgress", "c")
    run = world.api.start(settings())
    steps = step("c", run=world.takes(300)), step("g", run=world.takes(200), resource="gpu")
    world.serve(*steps, until=lambda: world.clock.now >= 1190)
    beats = world.api.times("reportProgress", "g")
    assert [round(b - a) for a, b in pairwise(beats)] == [10] * (len(beats) - 1)
    assert len(beats) >= 18
    assert ("releaseStep", "g") in world.api.named("releaseStep")  # so it was still its own
    assert {round(b - a) for a, b in pairwise(world.api.times("reportProgress", "c"))} <= {10, 5}
    assert len([line for line in caplog.messages if f"heartbeat of c of run {run.id}" in line]) == 1


def test_a_step_whose_heartbeats_fail_still_reports(world):
    world.always(FAULT, "reportProgress", "c")
    run = world.api.start(settings())
    world.serve(step("c", run=world.takes(40)))
    assert run.states() == {"c": "DONE"}


def test_a_step_that_can_never_renew_its_lease_does_not_block_the_worker(world):
    world.always(FAULT, "reportProgress", "c")
    run = world.api.start(settings())
    world.serve(step("c", run=world.takes(5000)), step("c2"), step("g", resource="gpu"))
    assert run.states() == {"c": "FAILED", "c2": "DONE", "g": "DONE"}  # c by the queue
    assert run["c"].tries == 3
    assert world.is_free()


def test_a_restart_of_the_database_fails_no_step(world):
    def restart():
        for name in ("reportProgress", "completeStep", "claimStep"):
            world.always(FAULT, name)

    world.clock.at(20, restart)
    world.clock.at(200, world.api.instead.clear)
    run = world.api.start(settings())
    steps = (
        step("c", run=world.takes(30)),
        step("g", run=world.takes(300), resource="gpu"),
        step("last", ["c"]),
    )
    world.serve(*steps)
    assert set(run.states().values()) == {"DONE"}
    assert run["c"].tries == run["g"].tries == 1


def test_after_a_restart_of_the_database_heartbeats_go_before_claims(world):
    # Each second, for whichever call comes first after it must not be a claim. The claims begin to
    # fail later, so that they are not tried at the same moments as the heartbeats.
    for end in range(200, 206):
        world.api.instead.clear()
        start = world.clock.now - 1000
        world.clock.at(start + 20, lambda: world.always(FAULT, "reportProgress"))
        world.clock.at(start + 23, lambda: world.always(FAULT, "claimStep"))
        world.clock.at(start + end, world.api.instead.clear)
        run = world.api.start(settings(), force=("c",))
        world.serve(step("c", run=world.takes(300)))
        assert run["c"].tries == 1
        after = [name for t, name, _ in world.api.calls if t >= 1000 + start + end]
        assert after[0] == "reportProgress"


def test_faults_count_only_while_the_heartbeats_succeed(world):
    """The report fails for longer than the limit, but in two parts with a full fault between."""
    world.always(FAULT, "completeStep")
    world.clock.at(40, lambda: world.always(FAULT, "reportProgress"))
    world.clock.at(50, lambda: world.api.instead.pop("reportProgress"))
    world.clock.at(90, world.api.instead.clear)
    run = world.api.start(settings())
    world.serve(step("a"))
    assert run.states() == {"a": "DONE"}
    assert len(world.api.times("completeStep", "a")) > serve_module.MOST_FAULTS


def test_claims_that_fail_in_the_api_leave_running_steps_alone(world, caplog):
    world.clock.at(1, lambda: world.always(FAULT, "claimStep"))
    run = world.api.start(settings())
    world.serve(step("a", run=world.takes(100)), step("b", ["a"]), until=lambda: run["a"].result)
    assert run.states() == {"a": "DONE", "b": "READY"}
    claims = [t for t in world.api.times("claimStep") if t > 3]
    assert {round(b - a) for a, b in pairwise(claims)} == {5}
    beats = world.api.times("reportProgress", "a")
    assert [round(b - a) for a, b in pairwise(beats)] == [10] * (len(beats) - 1)
    assert len([line for line in caplog.messages if "gives no steps" in line]) == 1


def test_registering_that_fails_in_the_api_leaves_running_steps_alone(world):
    def forget():
        world.api.workers.clear()
        world.always(FAULT, "registerWorker")

    world.clock.at(15, forget)
    world.clock.at(100, world.api.instead.clear)
    run = world.api.start(settings())
    world.serve(step("a", run=world.takes(50)), step("b", ["a"]))
    assert run.states() == {"a": "DONE", "b": "DONE"}
    assert world.api.times("completeStep", "a")[0] < 52
    tries = [t for t in world.api.times("registerWorker") if 15 < t < 100]
    assert len(tries) > 10
    assert {round(b - a) for a, b in pairwise(tries)} == {5}


def test_a_question_that_always_fails_in_the_api_fails_the_step(world):
    world.always(FAULT, "askQuestion")
    run = world.api.start(settings())
    world.serve(ASKS)
    assert run["ask"].error == serve_module.REFUSED
    assert len(world.api.times("askQuestion", "ask")) == serve_module.MOST_FAULTS


def test_each_report_of_a_step_has_its_own_number_of_tries(world):
    run = ask_and_answer(world, HALVES)
    world.fails_at_first("saveRunSettings", 8)
    world.fails_at_first("completeStep", 8)
    world.serve(ASKS)
    assert run.states() == {"ask": "DONE"}


def test_an_answer_that_is_saved_only_on_a_later_try(world):
    run = ask_and_answer(world, HALVES)
    world.always(FAULT, "saveRunSettings")
    world.clock.at(world.clock.now - 1000 + 30, world.api.instead.clear)
    world.serve(ASKS)
    assert run.states() == {"ask": "DONE"}
    assert run["ask"].tries == 1


@pytest.mark.parametrize("answer", [FAULT, REFUSAL])
def test_an_answer_that_cannot_be_saved_fails_the_step_and_says_that_it_did_not_run(world, answer):
    run = ask_and_answer(world, HALVES)
    world.always(answer, "saveRunSettings")
    world.serve(ASKS)
    assert run["ask"].error == serve_module.NOT_STARTED
    assert "ended" not in run["ask"].error
    assert world.api.named("completeStep") == []


def test_a_question_asked_again_that_is_refused_says_that_the_step_did_not_run(world):
    run = ask_and_answer(world, "34:30")
    world.always(REFUSAL, "askQuestion")
    world.serve(ASKS)
    assert run["ask"].error == serve_module.NOT_STARTED


def test_a_step_that_ran_after_its_answer_was_saved_has_ended(world):
    run = ask_and_answer(world, HALVES)
    world.always(REFUSAL, "completeStep")
    world.serve(ASKS)
    assert run["ask"].error == serve_module.REFUSED


def test_a_failure_that_always_fails_in_the_api_is_given_up(world):
    world.always(FAULT, "failStep", "c")
    run = world.api.start(settings())
    world.serve(step("c", run=raises(StepError("no"))), step("c2"))
    assert run.states() == {"c": "FAILED", "c2": "DONE"}  # c after three tries, by the queue
    # Each time with its own error, then with the plain text
    assert len(world.api.times("failStep", "c")) == 3 * 2 * serve_module.MOST_FAULTS
    assert world.is_free()


# --- cancel and lost leases


def test_a_lost_lease_publishes_nothing(world):
    def lose():
        run["a"].end_lease(state="DONE")  # another worker has finished it

    world.clock.at(25, lose)
    run = world.api.start(settings())
    world.serve(step("a", run=world.takes(500)), until=lambda: world.clock.now > 1100)
    assert not world.storage.exists("a")
    assert world.is_free()


def test_sends_nothing_more_for_a_lost_lease_and_takes_other_steps_afterwards(world):
    world.clock.at(25, lambda: run["a"].end_lease(state="DONE"))
    run = world.api.start(settings())
    steps = step("a", run=world.takes(100, deaf=True)), step("b")
    world.serve(*steps)
    # Only the heartbeat that learnt of it. The API no longer knows whose lease that was
    assert [name for t, name, about in world.api.calls if t > 1025 and about is None].count(
        "reportProgress"
    ) == 1
    assert world.api.named("failStep", "releaseStep") == []
    assert run.states() == {"a": "DONE", "b": "DONE"}
    assert world.api.times("completeStep", "b")[0] >= 100  # both need the cpu
    assert not world.storage.exists("a")


def test_cancel_stops_the_step(world):
    run = world.api.start(settings())
    world.clock.at(25, lambda: world.api.cancel(run))
    world.serve(step("a", run=world.takes(500)))
    assert run.states() == {"a": "CANCELLED"}
    assert not world.storage.exists("a")
    assert world.api.named("releaseStep", "completeStep", "failStep") == [("releaseStep", "a")]
    assert world.clock.now < 1040
    assert world.is_free()


def test_a_cancelled_step_is_released_only_when_its_thread_has_ended(world):
    run = world.api.start(settings())
    world.clock.at(25, lambda: world.api.cancel(run))
    world.serve(step("a", run=world.takes(200, deaf=True)))
    assert world.api.times("releaseStep", "a")[0] >= 200
    beats = world.api.times("reportProgress", "a")
    assert max(b - a for a, b in pairwise(beats)) < 11
    assert not world.storage.exists("a")


def test_a_cancel_that_comes_before_the_report_is_released(world):
    run = world.api.start(settings())
    world.clock.at(10, world.go_away)
    world.clock.at(50, lambda: (world.api.cancel(run), world.come_back()))
    world.serve(step("a", run=world.takes(30)))
    assert run.states() == {"a": "CANCELLED"}
    assert world.api.named("releaseStep") == [("releaseStep", "a")]


# --- answers


def ask_and_answer(world, answer, **changes):
    run = world.api.start(settings(**changes))
    world.serve(ASKS, until=lambda: run.states().get("ask") == "NEEDS_INPUT")
    world.api.answer(run, "ask", answer)
    return run


@pytest.mark.parametrize("answer", [None, [], "34:30", {}, HALVES | {"halftime_s": -5}])
def test_a_bad_answer_asks_again(world, answer):
    run = ask_and_answer(world, answer)
    world.serve(ASKS, until=lambda: len(run["ask"].questions) == 2)
    first, second = run["ask"].questions
    first = {key: value for key, value in first.items() if key != "answer"}
    assert second["message"] not in ("", first["message"])
    assert second | {"message": ""} == first | {"message": ""}
    assert set(second) == {
        "kind", "message", "pictures", "details", "proposed", "settingsPath"
    }  # fmt: skip
    assert world.storage.exists("ask/question/sheet.jpg")
    world.api.answer(run, "ask", HALVES)
    world.serve(ASKS)
    assert run.states() == {"ask": "DONE"}


def test_an_answer_is_saved_before_the_step_runs(world):
    run = ask_and_answer(world, HALVES)
    world.serve(ASKS)
    names = [name for name, _ in world.api.named("saveRunSettings", "completeStep")]
    assert names == ["saveRunSettings", "completeStep"]
    assert run["ask"].questions[-1]["applied"]


def test_an_answer_is_saved_after_an_outage(world):
    run = ask_and_answer(world, HALVES)
    down = lambda request: httpx.Response(503)
    world.api.instead["saveRunSettings"] = down
    start = world.clock.now
    world.clock.at(start - 1000 + 90, world.api.instead.clear)
    world.serve(ASKS)
    assert run.states() == {"ask": "DONE"}
    assert run["ask"].tries == 1


# --- steps that cannot run


@pytest.mark.parametrize("now", [step("other"), step("a", version=2)])
def test_a_step_of_another_pipeline_fails(world, now):
    run = world.api.start(settings())
    world.serve(step("a"), until=lambda: bool(run.steps) or not world.api.workers)
    run["a"].end_lease(state="READY", tries=0)
    world.serve(now)
    assert run["a"].error == ("The pipeline changed since this run began. Start the run again.")


def test_a_failed_step_ends_neither_the_worker_nor_the_other_step(world):
    run = world.api.start(settings())
    steps = (
        step("c", run=raises(StepError("no\0 film"))),
        step("g", run=world.takes(60), resource="gpu"),
    )
    world.serve(*steps)
    assert run.states() == {"c": "FAILED", "g": "DONE"}
    assert run["c"].error == "StepError: no film"


@pytest.mark.parametrize("method", ["check", "publish"])
def test_an_unforeseen_error_ends_only_its_step(world, monkeypatch, method):
    real = getattr(StepJob, method)

    def broken(job):
        if job.step.id == "c":
            raise RuntimeError("secret")
        return real(job)

    monkeypatch.setattr(StepJob, method, broken)
    run = world.api.start(settings())
    world.serve(step("c"), step("g", run=world.takes(60), resource="gpu"))
    assert run.states() == {"c": "FAILED", "g": "DONE"}
    assert run["c"].error == "RuntimeError"
    assert world.is_free()


def broken_publish(monkeypatch):
    def publish(job):
        raise RuntimeError

    monkeypatch.setattr(StepJob, "publish", publish)


def test_an_unforeseen_error_while_storing_frees_the_game(world, monkeypatch):
    broken_publish(monkeypatch)
    run = world.api.start(settings())
    # Looked at before the worker stops, for that would free the game too
    free = []

    def until():
        if world.all_ended():
            free.append(world.is_free())
        return bool(free)

    world.serve(step("a"), until=until)
    assert run["a"].error == "RuntimeError"
    assert free == [True]


def test_an_unforeseen_error_after_the_lease_was_lost_frees_the_resource(world, monkeypatch):
    broken_publish(monkeypatch)
    world.clock.at(15, lambda: run["a"].end_lease(state="DONE"))
    run = world.api.start(settings())
    world.serve(step("a", run=world.takes(40, deaf=True)), step("b"))
    assert run.states() == {"a": "DONE", "b": "FAILED"}


def test_settings_it_cannot_read_fail_the_step(world):
    run = world.api.start(settings())
    run.settings["players_on_field"] = 40
    world.serve(step("a"))
    assert run["a"].error.startswith("ValidationError: players_on_field: ")


@pytest.mark.parametrize("code", ["BAD_USER_INPUT", 413])
def test_a_report_that_is_refused_for_good_fails_the_step(world, code):
    answer = httpx.Response(413, json={})
    if code != 413:
        answer = httpx.Response(200, json={"errors": [{"extensions": {"code": code}}]})
    world.api.instead["completeStep"] = lambda request: answer
    run = world.api.start(settings())
    world.serve(step("a"))
    assert world.api.named("completeStep") == [("completeStep", "a")]
    assert run["a"].error.startswith("The step ended, but the server did not accept its report.")


def test_goes_on_when_not_even_the_failure_is_accepted(world):
    refusal = {"errors": [{"extensions": {"code": "BAD_USER_INPUT"}}]}
    world.api.instead["failStep"] = lambda request: httpx.Response(200, json=refusal)
    run = world.api.start(settings())
    steps = step("c", run=raises(StepError("no"))), step("g", run=world.takes(400), resource="gpu")
    world.serve(*steps)
    assert run.states() == {"c": "FAILED", "g": "DONE"}  # after three tries, by the queue
    assert len(world.api.named("failStep")) == 6


def test_a_game_that_another_process_works_on_is_tried_later(world):
    world.storage.root.mkdir()
    lock = world.storage.root / "run.lock"
    lock.write_text(f"{os.getppid()} {_start_time(os.getppid())}")
    world.clock.at(100, lambda: lock.write_text(""))
    run = world.api.start(settings())
    world.serve(step("a"))
    assert run.states() == {"a": "DONE"}
    assert run["a"].tries == 1
    assert len(world.api.named("releaseStep")) == 4  # at 0, 30, 60 and 90 s


# --- stopping


def test_stopping_releases_the_steps(world):
    run = world.api.start(settings())
    steps = step("c", run=world.takes(500)), step("g", run=world.takes(500), resource="gpu")
    world.serve(*steps, until=lambda: world.clock.now >= 1030)
    assert run.states() == {"c": "READY", "g": "READY"}
    assert run["c"].tries == run["g"].tries == 0
    assert world.is_free()
    assert world.clock.now < 1035


def test_stopping_does_not_wait_for_an_api_that_is_away(world):
    world.clock.at(20, world.go_away)
    world.api.start(settings())
    steps = step("c", run=world.takes(500)), step("g", run=world.takes(500), resource="gpu")
    world.serve(*steps, until=lambda: world.clock.now >= 1030)
    assert len(world.api.named("releaseStep")) == 1
    assert world.is_free()


def test_stopping_waits_only_so_long_for_a_step(world):
    run = world.api.start(settings())
    steps = step("a", run=world.takes(5000, deaf=True))
    world.serve(steps, until=lambda: world.clock.now >= 1030)
    assert world.clock.now < 1045
    assert run.states() == {"a": "READY"}
    assert world.storage.busy() is None


def test_what_was_finished_is_reported_before_it_stops(world):
    run = world.api.start(settings())
    world.serve(step("a", run=world.takes(20)), until=lambda: world.clock.now >= 1020)
    assert run.states() == {"a": "DONE"}


def test_a_result_whose_report_waited_is_reported_before_it_stops(world):
    world.clock.at(10, world.go_away)
    world.clock.at(33, world.come_back)
    run = world.api.start(settings())
    world.serve(step("a", run=world.takes(20)), until=lambda: world.clock.now >= 1033)
    assert run.states() == {"a": "DONE"}


def test_a_step_that_fails_because_of_the_ctrl_c_is_given_back(world):
    def run_step(ctx):
        world.clock.work(ctx, 20)
        world.clock.stop.set()
        raise StepError("ffmpeg was interrupted")

    run = world.api.start(settings())
    world.serve(step("a", run=run_step))
    assert run.states() == {"a": "READY"}
    assert run["a"].tries == 0


def stop_beside_a_finished_step(world):
    """It stops at a moment when the report of `a` is still to be sent."""
    world.clock.at(20, world.go_away)
    world.clock.at(33, world.come_back)
    run = world.api.start(settings())
    steps = step("a", run=world.takes(25)), step("g", run=world.takes(500), resource="gpu")
    world.serve(*steps, until=lambda: world.clock.now >= 1033)
    return run


def test_a_report_that_is_refused_while_stopping_fails_the_step(world):
    world.always(REFUSAL, "completeStep")
    run = stop_beside_a_finished_step(world)
    assert run.states() == {"a": "FAILED", "g": "READY"}
    assert run["a"].error == serve_module.REFUSED
    assert world.api.named("failStep") == [("failStep", "a")]


def test_a_failure_that_is_refused_too_while_stopping_is_tried_once(world):
    world.always(REFUSAL, "completeStep")
    world.always(REFUSAL, "failStep")
    run = stop_beside_a_finished_step(world)
    assert run.states() == {"a": "RUNNING", "g": "READY"}
    assert len(world.api.named("failStep")) == 1


def test_a_fault_while_stopping_does_not_keep_the_other_step(world):
    world.always(FAULT, "completeStep")
    run = stop_beside_a_finished_step(world)
    assert run.states() == {"a": "RUNNING", "g": "READY"}  # its lease will expire
    assert world.api.named("failStep") == []


# --- what it says


def test_the_token_is_in_no_log_line_or_error(world, caplog, capfd):
    caplog.set_level(logging.DEBUG)
    world.clock.at(20, world.go_away)
    world.clock.at(40, world.come_back)
    private = settings(sources=["film-of-somebody.mp4"], tuning={"secret_setting": 1})
    run = world.api.start(private)
    bad = step("bad", resource="gpu", settings=("sources",))
    world.serve(step("a", run=world.takes(60)), bad, ASKS, until=lambda: world.clock.now > 1100)
    world.api.answer(run, "ask", HALVES | {"us_defends_first": "typed-by-the-coach"})
    world.serve(ASKS, until=lambda: world.clock.now > 1200)
    out = capfd.readouterr()
    said = "\n".join([caplog.text, out.out, out.err, json.dumps([s.error for s in run.steps])])
    assert f"Started a of run {run.id}" in said and "No answer" in said and "bad" in said
    home = str(Path.home())
    for secret in (
        TOKEN, "film-of-somebody", "secret_setting", "typed-by-the-coach", "Zebras", GAME,
        str(world.data), home,
    ):  # fmt: skip
        assert secret not in said


def test_its_name_says_nothing_about_the_computer(world, monkeypatch):
    monkeypatch.setattr(serve_module.platform, "node", lambda: "somebodys-laptop")
    world.serve(step("a"), until=lambda: bool(world.api.workers))
    (worker,) = world.api.workers.values()
    assert "laptop" not in worker["name"] and str(world.data) not in worker["name"]


def test_two_games_have_a_workspace_each(world):
    other = LocalStorage(world.data / "another-game" / "artifacts")
    other.root.parent.mkdir()
    runs = [world.api.start(settings()), world.api.start(settings(game_id="another-game"))]
    world.serve(step("a", run=write("made")))
    assert [run.states() for run in runs] == [{"a": "DONE"}] * 2
    assert other.path("a/out.txt").read_text() == "made"
    assert other.busy() is None


# --- pictures of results


DRAWN = {"a": lambda source: [np.zeros((4, 4, 3), np.uint8)]}


@pytest.fixture
def draws(monkeypatch):
    """Lets the step "a" be drawn, by this function if one is given."""

    def let(drawer=DRAWN["a"]):
        monkeypatch.setitem(pictures.DRAWERS, "a", drawer)

    return let


def slow(world, seconds):
    class NeverCancelled:
        def check_cancelled(self): ...

    def drawer(source):
        world.clock.work(NeverCancelled(), seconds)
        return DRAWN["a"](source)

    return drawer


def test_draws_a_result_before_it_reports_it(world, draws):
    draws()
    first, second = world.api.start(settings()), world.api.start(settings())
    world.serve(step("a"), step("b", ["a"]))
    assert (first["a"].state, second["a"].state) == ("DONE", "REUSED")
    for run in (first, second):
        assert run["a"].result["pictures"] == ["pictures/1.jpg"]
        assert run["a"].result["warnings"] == []
        assert run["b"].result["pictures"] == []
    assert world.storage.exists("a/pictures/1.jpg")
    assert world.is_free()


def test_goes_on_with_heartbeats_and_the_other_resource_while_it_draws(world, draws):
    draws(slow(world, 25))
    run = world.api.start(settings())
    world.serve(step("a"), step("g", resource="gpu", run=world.takes(5)))
    assert run.states() == {"a": "DONE", "g": "DONE"}
    assert len(world.api.times("reportProgress", "a")) >= 2
    assert world.api.times("completeStep", "g")[0] < world.api.times("completeStep", "a")[0]


def test_reports_without_pictures_when_they_take_too_long(world, draws):
    draws(slow(world, 3000))
    run = world.api.start(settings())
    world.serve(step("a"), step("b", ["a"]))
    assert run.states() == {"a": "DONE", "b": "DONE"}
    assert run["a"].result["pictures"] == []
    assert run["a"].result["warnings"] == [pictures.NO_PICTURE]
    assert world.api.times("completeStep", "a")[0] < 45
    assert pictures.NO_PICTURE not in world.storage.path("a/done.json").read_text()
    assert world.is_free()


def test_a_picture_that_cannot_be_made_is_only_a_warning(world, draws):
    draws(raises(RuntimeError("secret")))
    run = world.api.start(settings())
    world.serve(step("a"), step("b", ["a"]))
    assert run.states() == {"a": "DONE", "b": "DONE"}
    assert run["a"].result["warnings"] == [pictures.NO_PICTURE]


def test_gives_a_step_back_that_is_cancelled_while_it_is_drawn(world, draws):
    draws(slow(world, 25))
    run = world.api.start(settings())
    world.clock.at(8, lambda: world.api.cancel(run))
    world.serve(step("a"))
    assert run.states() == {"a": "CANCELLED"}
    assert ("releaseStep", "a") in world.api.named("releaseStep")
    assert world.storage.exists("a/done.json"), "the result counts for the next run"
    assert world.is_free()


def test_reports_a_result_when_it_is_stopped_while_it_draws(world, draws):
    draws(slow(world, 25))
    run = world.api.start(settings())
    world.serve(step("a"), until=lambda: world.storage.exists("a/done.json"))
    assert run["a"].state == "DONE"
    assert run["a"].result["pictures"] == []
    assert world.is_free()


def test_a_lease_lost_while_it_draws_ends_only_that_step(world, draws):
    draws(slow(world, 25))
    run = world.api.start(settings())
    real = world.api._reportProgress
    lost = iter([True])

    def once(**given):
        if run["a"].lease == given["lease"] and next(lost, False):
            run["a"].end_lease(state="READY")
            raise Refused("LEASE_LOST")
        return real(**given)

    world.api._reportProgress = once
    world.serve(step("a"))
    assert run["a"].state in ("DONE", "REUSED")
    assert run["a"].result["pictures"] == ["pictures/1.jpg"]
    assert world.is_free()
