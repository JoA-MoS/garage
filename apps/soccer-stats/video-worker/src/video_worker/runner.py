"""Runs the steps of one game, reusing every earlier result that still applies.

Each running step has a thread; only the calling thread changes states, publishes results and
calls `on_event`. What happens to a single step is in execute.py.
"""

import json
import queue
import threading
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from film_core.settings import GameSettings
from video_worker import cache
from video_worker.execute import Finished, StepJob
from video_worker.steps import Progress, Question, State, Step, StepError, in_order
from video_worker.storage import Storage

WORKERS = 8
WORKERS_BESIDE_ANOTHER_STEP = 4
CANCEL_WAIT_S = 10.0
FINISHED = {State.DONE, State.REUSED}


@dataclass(frozen=True)
class Event:
    """A step changed state, or reported progress (then `progress` is set)."""

    step: str
    state: State
    message: str = ""
    progress: Progress | None = None
    warnings: tuple[str, ...] = ()  # of a result that was made or reused


@dataclass
class RunResult:
    states: dict[str, State]
    records: dict[str, cache.Record] = field(default_factory=dict)  # finished steps
    questions: dict[str, Question] = field(default_factory=dict)
    errors: dict[str, str] = field(default_factory=dict)
    cancelled: bool = False


class _ListenerFailed(BaseException):
    """`on_event` raised. Not an Exception, so it is never taken for a step's own failure."""


@dataclass
class _Running:
    job: StepJob
    thread: threading.Thread


def run(
    steps: Iterable[Step],
    settings: GameSettings,
    storage: Storage,
    on_event: Callable[[Event], None],
    until: str | None = None,
    force: Iterable[str] = (),
) -> RunResult:
    """Bring the steps up to date, at most one CPU and one GPU step at a time.

    Ctrl-C returns a result with `cancelled` set; every other problem inside a step is that
    step's state. Raises ValueError for a bad list of steps, GameBusy if the game is running.
    """
    chosen = in_order(steps, until)
    unknown = set(force) - {step.id for step in chosen}
    if unknown:
        raise ValueError(f"not a step of this run: {', '.join(sorted(unknown))}")
    with storage.workspace() as folder:
        return _Run(chosen, settings, storage, on_event, set(force), folder).go()


class _Run:
    def __init__(self, steps, settings, storage, on_event, force, folder):
        self.steps: list[Step] = steps
        self.settings: GameSettings = settings
        self.storage: Storage = storage
        self.on_event: Callable[[Event], None] | None = on_event  # None once it has failed
        self.force: set[str] = force
        self.folder: Path = folder
        self.keys = cache.Keys(settings, storage)
        self.ready: dict[str, StepJob] = {}
        self.running: dict[str, _Running] = {}
        self.inbox: queue.SimpleQueue = queue.SimpleQueue()  # (step id, progress or None: it ended)
        self.result = RunResult({step.id: State.WAITING for step in steps})

    def go(self) -> RunResult:
        try:
            while True:
                self._start_what_can()
                if not self.running:
                    return self.result
                self._receive(*self.inbox.get())
        except KeyboardInterrupt:
            self.result.cancelled = True
            self._cancel()
            return self.result
        except _ListenerFailed as failed:
            self.on_event = None
            self._cancel()
            raise failed.__cause__ from None
        except BaseException:
            self._cancel()
            raise

    def _set(self, step_id: str, state: State, message: str = "") -> None:
        self.result.states[step_id] = state
        warnings = self.result.records[step_id].warnings if state in FINISHED else ()
        self._tell(Event(step_id, state, message, warnings=tuple(warnings)))

    def _tell(self, event: Event) -> None:
        if self.on_event is None:
            return
        try:
            self.on_event(event)
        except Exception as error:
            raise _ListenerFailed from error

    # Starting

    def _start_what_can(self) -> None:
        states = self.result.states
        for step in self.steps:  # in order, so one pass also settles what a reused step frees
            if states[step.id] is State.WAITING and all(states[n] in FINISHED for n in step.needs):
                self._reuse_or_ready(step)
            busy = {running.job.step.resource for running in self.running.values()}
            if states[step.id] is State.READY and step.resource not in busy:
                self._start(step)

    def _reuse_or_ready(self, step: Step) -> None:
        job = StepJob(
            step,
            self.settings,
            self.storage,
            self.result.records,
            self.folder,
            workers=WORKERS,
            force=step.id in self.force,
            on_progress=lambda progress: self.inbox.put((step.id, progress)),
            keys=self.keys,
        )
        finished = job.check()
        if finished is not None:
            self._settle(step.id, finished)
        else:
            self.ready[step.id] = job
            self._set(step.id, State.READY)

    def _start(self, step: Step) -> None:
        job = self.ready.pop(step.id)
        if self.running:
            job.workers = WORKERS_BESIDE_ANOTHER_STEP
        # A daemon, so a step that ignores a cancel cannot keep the program alive.
        thread = threading.Thread(target=self._work, args=(job,), name=step.id, daemon=True)
        self.running[step.id] = _Running(job, thread)
        try:
            thread.start()
        except Exception as error:  # noqa: BLE001 - this step's problem, not the run's
            del self.running[step.id]  # nothing will ever be heard from it
            self._settle(step.id, job.fail(error))
        else:
            self._set(step.id, State.RUNNING)

    def _work(self, job: StepJob) -> None:
        """Runs in the step's own thread."""
        job.work()
        self.inbox.put((job.step.id, None))

    # Ending

    def _receive(self, step_id: str, progress: Progress | None) -> None:
        if progress is not None:
            self._tell(Event(step_id, State.RUNNING, progress=progress))
            return
        self._settle(step_id, self.running[step_id].job.publish())
        del self.running[step_id]

    def _settle(self, step_id: str, finished: Finished) -> None:
        """Take over how a step ended."""
        record, question, error = finished.record, finished.question, finished.error
        if error is not None:
            self.result.errors[step_id] = error
            self._set(step_id, State.FAILED, error)
        elif question is not None:
            self.result.questions[step_id] = question
            where = f"see {step_id}/question, answer in settings {question.settings_path}"
            message = f"{question.message} ({where})" if question.message else where
            self._set(step_id, State.NEEDS_INPUT, f"{question.kind}: {message}")
        else:
            self.result.records[step_id] = record
            if finished.reused:
                self._set(step_id, State.REUSED)
            else:
                began, ended = map(datetime.fromisoformat, (record.started, record.finished))
                self._set(step_id, State.DONE, f"{(ended - began).total_seconds():.1f} s")

    def _cancel(self) -> None:
        for running in self.running.values():
            running.job.cancel()
        states = self.result.states
        stopped = [id for id in self.running if states[id] in (State.READY, State.RUNNING)]
        states.update(dict.fromkeys(stopped, State.CANCELLED))
        end = time.monotonic() + CANCEL_WAIT_S
        try:
            for step_id in stopped:
                self._tell(Event(step_id, State.CANCELLED))
        except (_ListenerFailed, KeyboardInterrupt):
            self.on_event = None  # stopping matters more than being heard
        try:
            for running in self.running.values():
                if running.thread.ident is not None:
                    running.thread.join(max(0, end - time.monotonic()))
        except KeyboardInterrupt:
            pass  # asked twice: stop waiting


def status(steps: Iterable[Step], settings: GameSettings, storage: Storage) -> dict[str, State]:
    """Where each step stands with these settings. Only reads.

    DONE means a run would reuse the result. FAILED and NEEDS_INPUT are how the last try ended.
    """
    keys = cache.Keys(settings, storage)
    states: dict[str, State] = {}
    records: dict[str, cache.Record] = {}
    for step in in_order(steps):
        if any(need not in records for need in step.needs):
            states[step.id] = State.WAITING
            continue
        try:
            key = keys.key(step, records)
        except StepError:  # a source video cannot be read
            states[step.id] = State.FAILED
            continue
        record = cache.load_record(storage, step.id)
        if cache.matches(record, step, key):
            records[step.id] = record
            states[step.id] = State.DONE
        elif storage.exists(f"{step.id}/error.txt"):  # newer than any question beside it
            states[step.id] = State.FAILED
        elif _asked_with(storage, step.id) == key:
            states[step.id] = State.NEEDS_INPUT
        else:
            states[step.id] = State.READY
    return states


def _asked_with(storage: Storage, step_id: str) -> str | None:
    """The cache key of the try that ended in a question."""
    try:
        text = storage.path(f"{step_id}/question/question.json").read_text()
        return json.loads(text)["key"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
