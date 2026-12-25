"""Runs the steps of one game, reusing every earlier result that still applies.

Each running step has a thread; only the calling thread changes states, moves results into
storage and calls `on_event`. So a step that was cancelled can never publish anything.
"""

import json
import queue
import shutil
import threading
import time
import traceback
from collections.abc import Callable, Iterable
from dataclasses import asdict, dataclass, field, replace
from datetime import UTC, datetime
from pathlib import Path
from typing import get_args

from pydantic import ValidationError

from film_core.settings import GameSettings, MarkName, json_schema
from video_worker import cache
from video_worker.steps import (
    NeedsInput,
    Progress,
    Question,
    State,
    Step,
    StepContext,
    StepError,
    in_order,
)
from video_worker.storage import Storage, StorageError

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
    step: Step
    key: str
    context: StepContext
    folder: Path
    started: datetime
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
        self.ready: dict[str, str] = {}  # step id -> cache key
        self.running: dict[str, _Running] = {}
        self.inbox: queue.SimpleQueue = queue.SimpleQueue()  # (step id, what happened)
        self.cancelled = threading.Event()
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
                self._attempt(step, self._reuse_or_ready)
            busy = {running.step.resource for running in self.running.values()}
            if states[step.id] is State.READY and step.resource not in busy:
                self._attempt(step, self._start)

    def _attempt(self, step: Step, action: Callable[[Step], None]) -> None:
        try:
            action(step)
        except Exception as error:  # noqa: BLE001 - this step's problem, not the run's
            # It never ran, so an earlier result is as good as it was.
            self._fail(step.id, error, keep_result=True)

    def _reuse_or_ready(self, step: Step) -> None:
        key = self.keys.key(step, self.result.records)
        if step.id in self.force:
            cache.forget_result(
                self.storage, step.id
            )  # or a failure would leave the old result valid
        record = cache.load_record(self.storage, step.id)
        if cache.matches(record, step, key):
            self.storage.delete(f"{step.id}/error.txt")
            self.result.records[step.id] = record
            self._set(step.id, State.REUSED)
        else:
            self.ready[step.id] = key
            self._set(step.id, State.READY)

    def _start(self, step: Step) -> None:
        folder = self.folder / step.id
        folder.mkdir()
        context = StepContext(
            step,
            self.settings,
            workers=WORKERS_BESIDE_ANOTHER_STEP if self.running else WORKERS,
            inputs={
                f"{need}/{name}": self.storage.path(f"{need}/{name}")
                for need in step.needs
                for name in self.result.records[need].outputs
            },
            sources=[self.storage.source(name) for name in self.settings.sources],
            folder=folder,
            on_progress=lambda progress: self.inbox.put((step.id, progress)),
            cancelled=self.cancelled,
            earlier_warnings={need: self.result.records[need].warnings for need in step.needs},
        )
        # A daemon, so a step that ignores a cancel cannot keep the program alive.
        thread = threading.Thread(
            target=self._work, args=(step, context, folder), name=step.id, daemon=True
        )
        self.running[step.id] = _Running(
            step, self.ready[step.id], context, folder, datetime.now(UTC), thread
        )
        try:
            thread.start()
        except Exception:
            del self.running[step.id]  # nothing will ever be heard from it
            raise
        self._set(step.id, State.RUNNING)

    def _work(self, step: Step, context: StepContext, folder: Path) -> None:
        """Runs in the step's own thread."""
        try:
            step.run(context)
            ended = cache.hash_outputs(step, folder)
        except BaseException as error:  # noqa: BLE001 - whatever it is, the run has to hear of it
            ended = error
        self.inbox.put((step.id, ended))

    # Ending

    def _receive(self, step_id: str, what: Progress | dict | BaseException) -> None:
        if isinstance(what, Progress):
            self._tell(Event(step_id, State.RUNNING, progress=what))
            return
        running = self.running[step_id]
        try:
            if isinstance(what, NeedsInput):
                self._ask(running, what.question)
            elif isinstance(what, BaseException):
                self._fail(step_id, what)
            else:
                self._finish(running, what)
        except Exception as error:  # noqa: BLE001 - it could not be saved
            self._fail(step_id, error)
        del self.running[step_id]
        shutil.rmtree(running.folder, ignore_errors=True)

    def _finish(self, running: _Running, outputs: dict[str, cache.Output]) -> None:
        step, finished = running.step, datetime.now(UTC)
        record = cache.Record(
            key=running.key,
            step=step.id,
            version=step.version,
            started=running.started.isoformat(),
            finished=finished.isoformat(),
            outputs=outputs,
            measurements=running.context.measurements,
            warnings=running.context.warnings,
        )
        try:
            cache.forget(self.storage, step.id)
            for name in outputs:
                self.storage.put(f"{step.id}/{name}", running.folder / name)
            self._put_text(f"{step.id}/done.json", record.to_json())
        except BaseException:
            cache.forget(self.storage, step.id)
            raise
        self.result.records[step.id] = record
        seconds = (finished - running.started).total_seconds()
        self._set(step.id, State.DONE, f"{seconds:.1f} s")

    def _ask(self, running: _Running, question: Question) -> None:
        step_id = running.step.id
        question = replace(question, step=step_id)
        text = json.dumps(asdict(question) | {"key": running.key}, indent=1)
        pictures = {name: running.folder / "question" / name for name in question.pictures}
        if any(path.is_symlink() or not path.is_file() for path in pictures.values()):
            raise StepError("a picture of the question was not written")
        cache.forget(self.storage, step_id)
        for name, path in pictures.items():
            self.storage.put(f"{step_id}/question/{name}", path)
        self._put_text(f"{step_id}/question/question.json", text)
        self.result.questions[step_id] = question
        where = f"see {step_id}/question, answer in settings {question.settings_path}"
        message = f"{question.message} ({where})" if question.message else where
        self._set(step_id, State.NEEDS_INPUT, f"{question.kind}: {message}")

    def _fail(self, step_id: str, error: BaseException, keep_result: bool = False) -> None:
        message = describe(error)
        try:
            if not keep_result:
                cache.forget_result(self.storage, step_id)
            details = "".join(traceback.format_exception(error))
            self._put_text(f"{step_id}/error.txt", details)
        except Exception as second:  # noqa: BLE001 - the first error is the one to report
            message += f" (details could not be saved: {type(second).__name__})"
        self.result.errors[step_id] = message
        self._set(step_id, State.FAILED, message)

    def _put_text(self, key: str, text: str) -> None:
        unfinished = self.folder / "text.tmp"
        unfinished.write_text(text)
        self.storage.put(key, unfinished)

    def _cancel(self) -> None:
        self.cancelled.set()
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


def describe(error: BaseException) -> str:
    """One error as text that holds nothing from the settings.

    Only our own errors are quoted: another's text may hold a path, a name or a number.
    """
    text = ""
    if isinstance(error, StepError | StorageError):
        text = str(error)
    elif isinstance(error, ValidationError):
        text = "; ".join(validation_problems(error))
    elif isinstance(error, OSError):
        text = cache.os_reason(error)
    kind = type(error).__name__
    return f"{kind}: {text}" if text else kind


def _known_keys() -> set[str]:
    """Every key the settings model itself names."""
    schema = json_schema()
    models = [schema, *schema["$defs"].values()]
    return {key for model in models for key in model.get("properties", {})} | {*get_args(MarkName)}


def validation_problems(error: ValidationError) -> list[str]:
    """Where a settings file is wrong and why, without quoting it."""
    known = _known_keys()
    problems = []
    for item in error.errors(include_url=False, include_context=False, include_input=False):
        where, why = list(item["loc"]), item["msg"]
        if item["type"] == "extra_forbidden":
            where, why = where[:-1], "has a key that is not known"  # the key could be a name
        elif item["type"] == "value_error":
            why = "is not valid"  # the message of our own checks may quote the value
        # A key somebody made up could be a name too.
        shown = [str(part) for part in where if isinstance(part, int) or part in known]
        problems.append(f"{'.'.join(shown) or 'the file'}: {why}")
    return list(dict.fromkeys(problems))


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
