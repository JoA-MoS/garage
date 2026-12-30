"""Runs one step: reuses its earlier result, or works and publishes what came of it.

A whole-game run and the worker both use this. Only `work` belongs in a thread of its own; it never
changes storage, so a step that was cancelled can never publish anything.
"""

import json
import shutil
import threading
import traceback
from collections.abc import Callable
from dataclasses import asdict, dataclass, replace
from datetime import UTC, datetime
from pathlib import Path
from typing import get_args

from pydantic import ValidationError

from film_core.settings import GameSettings, MarkName, json_schema
from video_worker import cache
from video_worker.steps import (
    Cancelled,
    NeedsInput,
    Progress,
    Question,
    Step,
    StepContext,
    StepError,
)
from video_worker.storage import Storage, StorageError


@dataclass(frozen=True)
class Finished:
    """How a step ended. Exactly one of the first three is set."""

    record: cache.Record | None = None
    question: Question | None = None
    error: str | None = None  # safe to show; the details are in error.txt
    reused: bool = False


def records_of(storage: Storage, step: Step) -> dict[str, cache.Record]:
    """The finished results of the steps it needs. Raises StepError if one is missing."""
    records = {}
    for need in step.needs:
        record = cache.load_record(storage, need)
        if record is None:
            raise StepError(f"the result of the step '{need}' is missing or cannot be read")
        records[need] = record
    return records


class StepJob:
    """One try at one step: `check`, then if that returns None `work`, then `publish`.

    `check`, `publish` and `fail` change storage, so they are for the calling thread. `work` is
    for a thread the caller makes. `cancel` can be called from any thread.

    `check` can already be the end: it returns the earlier result, or an error. Once it has
    returned None, always end the job with `publish` or `fail`. Otherwise its folder stays behind,
    and the next try of this step fails.

    `publish` works once. If it raised Cancelled while the step still ran, wait for the thread and
    call it again before the same step is tried again: only then is the folder removed.
    """

    def __init__(
        self,
        step: Step,
        settings: GameSettings,
        storage: Storage,
        records: dict[str, cache.Record],  # of every step it needs
        folder: Path,  # for unfinished files; two jobs of one step may not share it
        *,
        workers: int,
        force: bool,
        on_progress: Callable[[Progress], None],  # called in the step's thread
        keys: cache.Keys | None = None,  # shared by the jobs of a run, to read the videos once
    ):
        self.step = step
        self.workers = workers  # can be changed until work() starts
        self._settings = settings
        self._storage = storage
        self._records = records
        self._workspace = folder
        self._folder = folder / step.id
        self._force = force
        self._on_progress = on_progress
        self._keys = keys or cache.Keys(settings, storage)
        self._cancelled = threading.Event()
        # Set by check()
        self._key = ""
        self._inputs: dict[str, Path] = {}
        self._sources: list[Path] = []
        # Set by work()
        self._started: datetime | None = None
        self._context: StepContext | None = None
        self._ran = False
        self._ended: dict[str, cache.Output] | BaseException | None = None  # None: not yet

    def check(self) -> Finished | None:
        """The earlier result if it still fits, an error if the step cannot run, or None: work."""
        step, storage = self.step, self._storage
        try:
            self._key = self._keys.key(step, self._records)
            if self._force:  # or a failure would leave the old result valid
                cache.forget_result(storage, step.id)
            record = cache.load_record(storage, step.id)
            if cache.matches(record, step, self._key):
                storage.delete(f"{step.id}/error.txt")
                return Finished(record=record, reused=True)
            self._inputs = {
                f"{need}/{name}": storage.path(f"{need}/{name}")
                for need in step.needs
                for name in self._records[need].outputs
            }
            self._sources = [storage.source(name) for name in self._settings.sources]
            self._folder.mkdir()  # last, so an error here leaves none behind
        except Exception as error:  # noqa: BLE001 - this step's problem, not the caller's
            return self._fail(error)
        return None

    def work(self) -> None:
        """Run the step. Never raises: publish() tells what went wrong."""
        self._started = datetime.now(UTC)
        try:
            self._context = StepContext(
                self.step,
                self._settings,
                workers=self.workers,
                inputs=self._inputs,
                sources=self._sources,
                folder=self._folder,
                on_progress=self._on_progress,
                cancelled=self._cancelled,
                earlier_warnings={need: self._records[need].warnings for need in self.step.needs},
            )
            self._ran = True
            self.step.run(self._context)
            self._ended = cache.hash_outputs(self.step, self._folder)
        except BaseException as error:  # noqa: BLE001 - the caller has to hear of any
            self._ended = error

    def publish(self) -> Finished:
        """Store what came of work(), once that has ended. Raises Cancelled after a cancel."""
        working = self._started is not None and self._ended is None
        if self._ended is None and not self._cancelled.is_set():
            raise RuntimeError("publish() can be called once, after work() has ended")
        try:
            if self._cancelled.is_set():
                raise Cancelled
            if isinstance(self._ended, NeedsInput):
                return self._ask(self._ended.question)
            if isinstance(self._ended, BaseException):
                return self._fail(self._ended)
            return self._finish(self._ended)
        except Exception as error:  # noqa: BLE001 - it could not be saved
            return self._fail(error)
        finally:
            if not working:  # a cancelled step may still be writing to its folder
                self._tidy()

    def cancel(self) -> None:
        """Ask the step to stop. publish() then raises Cancelled, even if the work was done.

        A publish() that has already begun is completed.
        """
        self._cancelled.set()

    def fail(self, error: BaseException) -> Finished:
        """Store why the caller could not start a thread for work(), in place of publish()."""
        try:
            return self._fail(error)
        finally:
            self._tidy()

    def _tidy(self) -> None:
        # An error holds every local of the step, such as a model in GPU memory.
        self._ended = None
        shutil.rmtree(self._folder, ignore_errors=True)

    def _fail(self, error: BaseException) -> Finished:
        step_id, message = self.step.id, describe(error)
        try:
            if self._ran:  # otherwise an earlier result is as good as it was
                cache.forget_result(self._storage, step_id)
            details = "".join(traceback.format_exception(error))
            self._put_text(f"{step_id}/error.txt", details)
        except Exception as second:  # noqa: BLE001 - the first error is the one to report
            message += f" (details could not be saved: {type(second).__name__})"
        return Finished(error=message)

    def _finish(self, outputs: dict[str, cache.Output]) -> Finished:
        step = self.step
        record = cache.Record(
            key=self._key,
            step=step.id,
            version=step.version,
            started=self._started.isoformat(),
            finished=datetime.now(UTC).isoformat(),
            outputs=outputs,
            measurements=self._context.measurements,
            warnings=self._context.warnings,
        )
        files = {name: self._folder / name for name in outputs}
        self._replace(files, "done.json", record.to_json())
        return Finished(record=record)

    def _ask(self, question: Question) -> Finished:
        question = replace(question, step=self.step.id)
        text = json.dumps(asdict(question) | {"key": self._key}, indent=1)
        files = {f"question/{name}": self._folder / "question" / name for name in question.pictures}
        if any(path.is_symlink() or not path.is_file() for path in files.values()):
            raise StepError("a picture of the question was not written")
        self._replace(files, "question/question.json", text)
        return Finished(question=question)

    def _replace(self, files: dict[str, Path], last: str, text: str) -> None:
        """Replace all that is kept for the step, whole or not at all.

        The text goes last: without it, what a killed program left does not count.
        """
        step_id = self.step.id
        try:
            cache.forget(self._storage, step_id)
            for name, path in files.items():
                self._storage.put(f"{step_id}/{name}", path)
            self._put_text(f"{step_id}/{last}", text)
        except BaseException:
            cache.forget(self._storage, step_id)
            raise

    def _put_text(self, key: str, text: str) -> None:
        unfinished = self._workspace / "text.tmp"
        unfinished.write_text(text)
        self._storage.put(key, unfinished)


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
