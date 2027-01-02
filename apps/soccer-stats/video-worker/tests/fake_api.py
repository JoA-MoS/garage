"""A video API in memory, and a clock that never waits.

The API keeps the rules of queue.service.ts and input-validation.ts in video-api/src/runs, and
takes only what fits video-api/schema.graphql. It is an httpx transport, so the tests also cover
what VideoApi sends and how it reads the answers.
"""

import json
import re
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path

import httpx
from graphql import build_schema, get_variable_values, parse, validate
from pydantic import ValidationError

from film_core.settings import GameSettings
from video_worker.api import VideoApi

TOKEN = "secret-worker-token"
LEASE_S = 60
MAX_TRIES = 3
MAX_BODY = 1_048_576
FINISHED = ("DONE", "REUSED")
FIXED_SETTINGS = {"schema_version", "game_id", "sources"}
# Its federation directives are defined nowhere in the file, hence "assume"
SCHEMA = build_schema(
    (Path(__file__).parents[2] / "video-api/schema.graphql").read_text("utf-8"),
    assume_valid_sdl=True,
)


class Stuck(BaseException):
    """The test would never end. Not an Exception, so the worker cannot take it for its own."""


class FakeClock:
    """Time passes only when the worker sleeps, and then only once each step has caught up."""

    def __init__(self):
        self.now = 1000.0
        self.standby = 0.0  # seconds that only the clock on the wall has seen
        self.until = lambda: False  # looked at on each sleep ...
        self.stop = threading.Event()  # ... to set this
        self.limit = self.now + 3 * 3600
        self._events = []
        self._turn = threading.Condition()
        self._parked = set()

    def monotonic(self):
        return self.now

    def time(self):
        return self.now + self.standby

    def at(self, seconds, action):
        """Do something this long after the test began."""
        self._events.append((1000.0 + seconds, action))

    def sleep(self, seconds):
        self.now += seconds
        for event in [event for event in self._events if event[0] <= self.now]:
            self._events.remove(event)
            event[1]()
        self._let_steps_catch_up()
        if self.until():
            self.stop.set()
        if self.now > self.limit:
            raise Stuck("it did not happen within three hours")

    def work(self, ctx, seconds, deaf=False):
        """For a step: be busy this long, or until cancelled unless it is deaf to that."""
        end = self.now + seconds
        me = threading.current_thread()
        with self._turn:
            while self.now < end:
                if not deaf:
                    ctx.check_cancelled()
                self._parked.add(me)
                self._turn.wait()

    def let_go(self):
        """At the end of a test: no step waits any longer, not even a deaf one."""
        with self._turn:
            self.now = float("inf")
            self._turn.notify_all()

    def _let_steps_catch_up(self):
        def steps():
            return {t for t in threading.enumerate() if t.name.startswith("step ")}

        give_up = time.monotonic() + 10
        with self._turn:
            self._parked.clear()
            self._turn.notify_all()
            while steps() - self._parked:
                self._turn.wait(0.001)
                if time.monotonic() > give_up:
                    raise Stuck("a step neither works on the clock nor ends")


class Refused(Exception):
    pass


def check(is_good):
    if not is_good:
        raise Refused("BAD_USER_INPUT")


def check_types(query, variables):
    """As GraphQL does before anything else happens."""
    document = parse(query)
    check(not validate(SCHEMA, document))
    declared = document.definitions[0].variable_definitions
    check(not isinstance(get_variable_values(SCHEMA, declared, variables), list))


def check_manifest(manifest):
    def texts(given):
        return isinstance(given, list) and all(isinstance(text, str) for text in given)

    check(isinstance(manifest, dict) and manifest.get("schema_version") == 1)
    check(isinstance(manifest.get("steps"), list) and manifest["steps"])
    earlier = set()
    for step in manifest["steps"]:
        check(isinstance(step, dict))
        check(all(isinstance(step.get(key), str) for key in ("id", "label", "description")))
        check(all(texts(step.get(key)) for key in ("needs", "outputs", "settings")))
        check(step.get("resource") in ("cpu", "gpu") and type(step.get("version")) is int)
        check(re.fullmatch("[a-z][a-z0-9_]*", step["id"]) and step["id"] not in earlier)
        check(earlier.issuperset(step["needs"]))
        earlier.add(step["id"])


@dataclass
class FakeStep:
    id: str
    needs: list
    resource: str
    version: int
    state: str
    lease: str | None = None
    expires: float = 0
    started: int = 0  # the number of the call that last started it
    tries: int = 0
    progress: dict | None = None
    questions: list = field(default_factory=list)
    result: dict | None = None
    error: str | None = None

    def end_lease(self, **changes):
        vars(self).update({"lease": None, "progress": None} | changes)


@dataclass
class FakeRun:
    id: str
    settings: dict
    force: tuple
    steps: list | None = None  # until the first claim
    cancelled: bool = False
    worker: str | None = None

    def __getitem__(self, id) -> FakeStep:
        return next(step for step in self.steps if step.id == id)

    def states(self) -> dict:
        return {step.id: step.state for step in self.steps or ()}

    def has(self, *states) -> bool:
        return any(step.state in states for step in self.steps or ())

    def is_unfinished(self) -> bool:
        if self.cancelled:
            return False
        # A run with a failed step goes on with the others
        return self.steps is None or self.has("READY", "RUNNING", "NEEDS_INPUT")

    def settle(self):
        if self.cancelled:
            return
        for step in self.steps:
            if step.state == "WAITING" and all(self[n].state in FINISHED for n in step.needs):
                step.state = "READY"


class FakeApi:
    def __init__(self, clock: FakeClock):
        self.clock = clock
        self.runs: list[FakeRun] = []
        self.workers: dict[str, dict] = {}  # by id
        self.calls: list[tuple] = []  # (time, mutation, step id), those refused included
        self.away = False
        self.takes = 0  # seconds that each call needs
        self.instead = {}  # mutation -> function(request) that gives another answer
        self.loses_reply_of = set()  # these mutations work, but their answer never arrives

    def client(self, token=TOKEN) -> VideoApi:
        return VideoApi("http://api.test/graphql", token, httpx.MockTransport(self._handle))

    def named(self, *names) -> list[tuple]:
        return [(name, step) for _, name, step in self.calls if name in names]

    def times(self, name, step=None) -> list[float]:
        return [t - 1000 for t, called, about in self.calls if called == name and about == step]

    # What the coach does

    def start(self, settings: GameSettings, force=()) -> FakeRun:
        run = FakeRun(str(uuid.uuid4()), settings.model_dump(mode="json"), force)
        self.runs.append(run)
        return run

    def cancel(self, run):
        run.cancelled = True
        for step in run.steps or ():
            if step.state not in (*FINISHED, "FAILED"):
                step.state = "CANCELLED"  # a running one keeps its lease

    def answer(self, run, step_id, answer):
        step = run[step_id]
        assert step.state == "NEEDS_INPUT"
        step.questions[-1]["answer"] = answer
        step.state = "READY"

    def another_worker_looks(self):
        """Its claim takes back every lease whose time is over."""
        self._put_back_expired()

    # HTTP

    def _handle(self, request: httpx.Request) -> httpx.Response:
        if len(self.calls) > 5000:
            raise Stuck("the worker calls without end")
        body = json.loads(request.content)
        name = re.search(r"\{\s*(\w+)\(", body["query"])[1]
        given = body["variables"]
        about = next(
            (s.id for r in self.runs for s in r.steps or () if s.lease == given.get("lease", 0)),
            None,
        )
        self.calls.append((self.clock.now, name, about))
        self.clock.now += self.takes
        if self.away:
            raise httpx.ConnectError(f"refused, with {TOKEN}", request=request)
        if len(request.content) > MAX_BODY:
            return httpx.Response(413, json={"statusCode": 413, "message": "too large"})
        if name in self.instead:
            return self.instead[name](request)
        try:
            if request.headers["authorization"] != f"Worker {TOKEN}":
                raise Refused("UNAUTHENTICATED")
            text = json.dumps(given | {"error": ""}, ensure_ascii=False)
            if "\\u0000" in text or re.search("[\ud800-\udfff]", text):
                raise Refused("BAD_USER_INPUT")
            check_types(body["query"], given)
            data = getattr(self, f"_{name}")(**given)
        except Refused as refused:
            error = {"message": "no", "extensions": {"code": str(refused)}}
            return httpx.Response(200, json={"errors": [error], "data": None})
        if name in self.loses_reply_of:
            raise httpx.ReadTimeout("too slow", request=request)
        return httpx.Response(200, json={"data": {name: data}})

    # The queue

    def _registerWorker(self, name, manifest, resources):
        check_manifest(manifest)
        known = [id for id, worker in self.workers.items() if worker["name"] == name]
        id = known[0] if known else str(uuid.uuid4())
        self.workers[id] = {"name": name, "manifest": manifest, "seen": self.clock.time()}
        return id

    def _claimStep(self, workerId, free):
        if workerId not in self.workers:
            raise Refused("UNKNOWN_WORKER")
        self.workers[workerId]["seen"] = self.clock.time()
        current = self._current_run(workerId)
        self._put_back_expired()
        if current is None or not current.has("READY", "RUNNING"):
            current = self._next_run(workerId)
        return current and self._start_step(current, workerId, free)

    def _current_run(self, worker):
        """The run that it last took a step from. It gets no other while this one can go on."""
        started = [(s.started, r) for r in self.runs for s in r.steps or () if r.worker == worker]
        run = max(started, key=lambda pair: pair[0], default=(0, None))[1]
        return run if run and not run.cancelled and run.has("READY", "RUNNING") else None

    def _next_run(self, worker):
        for run in self.runs:
            has_work = run.steps is None or run.has("READY")
            if run.is_unfinished() and has_work and run.worker in (None, worker):
                return run
        return None

    def _start_step(self, run, worker, free):
        steps = run.steps or [
            FakeStep(
                s["id"], s["needs"], s["resource"], s["version"],
                "WAITING" if s["needs"] else "READY",
            )
            for s in self.workers[worker]["manifest"]["steps"]
        ]  # fmt: skip
        for step in steps:
            if step.state == "READY" and step.resource in free:
                run.steps, run.worker = steps, worker
                step.state, step.lease = "RUNNING", str(uuid.uuid4())
                step.expires = self.clock.time() + LEASE_S
                step.started = len(self.calls)
                step.tries += 1
                asked = step.questions[-1] if step.questions else {}
                is_open = "answer" in asked and not asked.get("applied")
                return {
                    "lease": step.lease,
                    "runId": run.id,
                    "stepId": step.id,
                    "version": step.version,
                    "force": step.id in run.force,
                    "settings": run.settings,
                    "answer": asked if is_open else None,
                }
        return None

    def _put_back_expired(self):
        for run in self.runs:
            for step in run.steps or ():
                if step.lease is None or step.expires >= self.clock.time():
                    continue
                if step.state == "CANCELLED":
                    step.end_lease()
                elif step.tries < MAX_TRIES:
                    step.end_lease(state="READY")
                else:
                    step.end_lease(state="FAILED", error="stopped responding three times")
        held_by = {r.worker for r in self.runs for s in r.steps or () if s.lease}
        for run in self.runs:
            seen = self.workers.get(run.worker, {"seen": 0})["seen"]
            is_silent = seen <= self.clock.time() - LEASE_S
            if run.is_unfinished() and is_silent and run.worker not in held_by:
                run.worker = None

    def _leased(self, lease, even_if_cancelled=False):
        for run in self.runs:
            for step in run.steps or ():
                if step.lease == lease and (step.state != "CANCELLED" or even_if_cancelled):
                    if run.worker in self.workers:
                        self.workers[run.worker]["seen"] = self.clock.time()
                    return run, step
        raise Refused("LEASE_LOST")

    def _reportProgress(self, lease, progress):
        _, step = self._leased(lease, even_if_cancelled=True)
        if progress is not None:
            step.progress = progress
        step.expires = self.clock.time() + LEASE_S
        return {"cancel": step.state == "CANCELLED"}

    def _askQuestion(self, lease, question):
        check(isinstance(question["details"], dict))
        names = question["pictures"]
        check(all(re.fullmatch(r"[\w-][\w.-]*", name, re.ASCII) for name in names))
        check("question.json" not in names)
        check(question["settingsPath"] in GameSettings.model_fields.keys() - FIXED_SETTINGS)
        _, step = self._leased(lease)
        step.questions.append(question)
        step.end_lease(state="NEEDS_INPUT", tries=0)
        return True

    def _completeStep(self, lease, result):
        check(all(set(output) == {"name", "size"} for output in result["outputs"]))
        check(all(re.fullmatch(r"pictures/[1-9]\d*\.jpg", name) for name in result["pictures"]))
        measured = result["measurements"]
        check(isinstance(measured, dict))
        check(all(value is None or type(value) in (int, float) for value in measured.values()))
        run, step = self._leased(lease)
        step.end_lease(state="REUSED" if result["reused"] else "DONE", result=result)
        run.settle()
        return True

    def _failStep(self, lease, error):
        _, step = self._leased(lease)
        step.end_lease(state="FAILED", error=error.replace("\0", ""))
        return True

    def _releaseStep(self, lease):
        _, step = self._leased(lease, even_if_cancelled=True)
        if step.state == "CANCELLED":
            step.end_lease()
        else:
            step.end_lease(state="READY", tries=step.tries - 1)
        return True

    def _saveRunSettings(self, lease, changes):
        check(isinstance(changes, dict))
        run, step = self._leased(lease)
        check(
            all(changes.get(key, run.settings[key]) == run.settings[key] for key in FIXED_SETTINGS)
        )
        try:
            GameSettings.model_validate(run.settings | changes)
        except ValidationError:
            raise Refused("BAD_USER_INPUT") from None
        run.settings = run.settings | changes
        if step.questions and step.questions[-1]["settingsPath"] in changes:
            step.questions[-1]["applied"] = True
        step.expires = self.clock.time() + LEASE_S
        return True
