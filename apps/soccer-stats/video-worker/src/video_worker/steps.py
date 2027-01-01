"""What a pipeline step is and what it may use while it runs. The real ones are in pipeline.py."""

import re
import threading
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from enum import StrEnum
from fnmatch import fnmatchcase
from pathlib import Path
from typing import Any, Literal

from film_core.settings import GameSettings

RESERVED = {"done.json", "error.txt", "question"}  # written by the runner beside the outputs


class State(StrEnum):
    WAITING = "WAITING"  # for a step it needs
    READY = "READY"
    RUNNING = "RUNNING"
    NEEDS_INPUT = "NEEDS_INPUT"
    DONE = "DONE"
    REUSED = "REUSED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


@dataclass(frozen=True)
class Step:
    id: str
    label: str
    description: str
    needs: tuple[str, ...]  # step ids
    outputs: tuple[str, ...]  # file names; `*` stands for any text, as in "*.json"
    settings: tuple[str, ...]  # GameSettings sections used
    resource: Literal["cpu", "gpu"]
    version: int  # raise it when the same input would give another output
    run: Callable[["StepContext"], None]
    reads_warnings: bool = False  # uses StepContext.earlier_warnings
    pictures: tuple[str, ...] = ()  # the outputs that show people what the step did


@dataclass(frozen=True)
class Question:
    kind: str
    step: str
    pictures: tuple[str, ...]  # names given to StepContext.question_picture
    proposed: Any  # JSON-ready
    settings_path: str  # where the answer goes in the settings
    message: str = ""  # shown to people, so it never quotes the settings
    details: Any = None  # JSON-ready; what they hold depends on the kind


class NeedsInput(Exception):
    """Raised by a step that cannot go on until the coach answers."""

    def __init__(self, question: Question):
        super().__init__(question.kind)
        self.question = question


class StepError(Exception):
    """A problem worth explaining to people. Its text is shown, so it never quotes the settings.

    Of any other exception only the type is shown; its text is kept in error.txt.
    """


class UndeclaredError(StepError):
    """A step used something its declaration leaves out, so its cache key would miss it."""

    def __init__(self, text: str, asked_for: str | None = None):
        super().__init__(text)
        if asked_for is not None:  # for error.txt only: a file may be named after a clip
            self.add_note(f"It asked for: {asked_for}")


class Cancelled(BaseException):
    """The run was stopped. Not an Exception, so a step's own error handling lets it pass."""


@dataclass(frozen=True)
class Progress:
    done: float
    total: float | None
    note: str = ""


class _DeclaredSettings(GameSettings):
    def __getattr__(self, name: str):
        if name in GameSettings.model_fields:
            # Not an AttributeError, which hasattr and getattr(..., None) would hide.
            raise UndeclaredError(f"the step does not declare the settings section '{name}'")
        return super().__getattr__(name)


def _only_declared(settings: GameSettings, sections: tuple[str, ...]) -> GameSettings:
    """A copy of the settings that raises when another section is read."""
    copy = settings.model_copy(deep=True)
    view = _DeclaredSettings.model_construct()
    view.__dict__.clear()
    view.__dict__.update({name: getattr(copy, name) for name in sections})
    return view


class StepContext:
    """Everything a running step may touch. Its methods can be called from any thread."""

    settings: GameSettings  # only the declared sections can be read
    workers: int  # most decode workers the step may start; fewer when another step is running

    def __init__(
        self,
        step: Step,
        settings: GameSettings,
        *,
        workers: int,
        inputs: dict[str, Path],
        sources: list[Path],
        folder: Path,
        on_progress: Callable[[Progress], None],
        cancelled: threading.Event,
        earlier_warnings: dict[str, list[str]] | None = None,
    ):
        self.settings = _only_declared(settings, step.settings)
        self.workers = workers
        self.measurements: dict[str, float] = {}
        self.warnings: list[str] = []
        self._step = step
        self._inputs = inputs
        self._sources = sources
        self._folder = folder
        self._on_progress = on_progress
        self._cancelled = cancelled
        self._earlier_warnings = earlier_warnings or {}

    def input(self, name: str) -> Path:
        """A file made by a needed step: "step/file", or "file" if only one of them made it."""
        found = [key for key in self._inputs if name in (key, key.partition("/")[2])]
        if not found:
            raise UndeclaredError("no step it needs makes the input file", name)
        if len(found) > 1:
            choices = ", ".join(sorted(found))
            raise UndeclaredError("several needed steps make a file with that name", choices)
        return self._inputs[found[0]]

    def output(self, name: str) -> Path:
        """Where to write a declared output.

        The folder is private to this run of the step. Other files put there are thrown away.
        """
        if not is_output(self._step, name):
            raise UndeclaredError("the step does not declare the output file", name)
        return self._folder / name

    def sources(self) -> list[Path]:
        """The game's video files, in playing order."""
        if "sources" not in self._step.settings:
            raise UndeclaredError("the step does not declare the settings section 'sources'")
        return list(self._sources)

    def earlier_warnings(self) -> dict[str, list[str]]:
        """What the steps it needs have warned of, by step id."""
        if not self._step.reads_warnings:
            raise UndeclaredError("the step does not declare that it reads warnings")
        return self._earlier_warnings

    def question_picture(self, name: str) -> Path:
        """Where to write a picture that goes with a question."""
        if not _is_file_name(name) or name == "question.json":
            raise ValueError(f"not a picture name: {name}")
        folder = self._folder / "question"
        folder.mkdir(exist_ok=True)
        return folder / name

    def progress(self, done: float, total: float | None, note: str = "") -> None:
        self._on_progress(Progress(done, total, note))

    def measure(self, **values: float) -> None:
        """Numbers worth keeping with the result, such as counts and error sizes."""
        self.measurements.update({name: float(value) for name, value in values.items()})

    def warn(self, text: str) -> None:
        """Tell people that the result may be wrong, although the step ended well.

        Kept with the result and shown whenever it is made or reused. Like the text of a
        StepError it never quotes the settings, nor any file name.
        """
        if text not in self.warnings:
            self.warnings.append(text)

    def check_cancelled(self) -> None:
        """Stop here if the run was cancelled. Cheap enough to call on every frame."""
        if self._cancelled.is_set():
            raise Cancelled


def _is_file_name(name: str) -> bool:
    return re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*", name) is not None


def is_output(step: Step, name: str) -> bool:
    return (
        _is_file_name(name)
        and name not in RESERVED
        and any(fnmatchcase(name, pattern) for pattern in step.outputs)
    )


def _check(step: Step) -> None:
    def refuse(why: str):
        raise ValueError(f"step '{step.id}': {why}")

    if not re.fullmatch(r"[a-z][a-z0-9_]*", step.id):
        refuse("an id is lower-case letters, digits and underscores")
    if not step.outputs or len(set(step.outputs)) != len(step.outputs):
        refuse("needs at least one output, each named once")
    for name in step.outputs:
        if not _is_file_name(name.replace("*", "x")) or name in RESERVED | {"*"}:
            refuse(f"cannot have an output called {name}")
    for name in step.pictures:
        if name not in step.outputs:
            refuse(f"the picture {name} is not one of its outputs")
    unknown = set(step.settings) - set(GameSettings.model_fields)
    if unknown:
        refuse(f"unknown settings section {', '.join(sorted(unknown))}")
    if step.resource not in ("cpu", "gpu"):
        refuse(f"unknown resource {step.resource}")


def in_order(steps: Iterable[Step], until: str | None = None) -> list[Step]:
    """The steps, each after everything it needs; with `until`, only what that step takes."""
    steps = list(steps)
    by_id = {step.id: step for step in steps}
    if len(by_id) != len(steps):
        raise ValueError("two steps have the same id")
    for step in steps:
        _check(step)
        for need in step.needs:
            if need not in by_id:
                raise ValueError(f"step '{step.id}' needs '{need}', which does not exist")
    ordered: dict[str, Step] = {}
    while len(ordered) < len(steps):
        left = [step for step in steps if step.id not in ordered]
        ready = [step for step in left if all(need in ordered for need in step.needs)]
        if not ready:
            names = ", ".join(sorted(step.id for step in left))
            raise ValueError(f"steps need each other in a circle, somewhere in: {names}")
        ordered |= {step.id: step for step in ready}
    if until is None:
        return list(ordered.values())
    if until not in by_id:
        raise ValueError(f"there is no step called '{until}'")
    wanted = {until}
    for step in reversed(ordered.values()):
        if step.id in wanted:
            wanted.update(step.needs)
    return [step for step in ordered.values() if step.id in wanted]


def manifest(steps: Iterable[Step]) -> dict:
    """A JSON-ready description of the steps."""
    return {
        "schema_version": 1,
        "steps": [
            {
                "id": step.id,
                "label": step.label,
                "description": step.description,
                "needs": list(step.needs),
                "outputs": list(step.outputs),
                "pictures": list(step.pictures),
                "settings": list(step.settings),
                "resource": step.resource,
                "version": step.version,
            }
            for step in in_order(steps)
        ],
    }
