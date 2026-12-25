"""Decides whether an earlier result can be used again.

A step's key covers its id, its version, the settings it declares and the content of the files
it is given, and what those steps warned of if it reads that. The result's key and content hashes
are kept in `<step>/done.json`, written last: without a valid one the step never finished.
"""

import hashlib
import json
import math
import os
from dataclasses import asdict, dataclass, field
from functools import cached_property
from pathlib import Path

from film_core.settings import GameSettings, section_hash
from video_worker.steps import Step, StepError, is_output
from video_worker.storage import Storage

END_BYTES = 16 * 1024 * 1024


@dataclass(frozen=True)
class Output:
    sha256: str
    size: int


@dataclass(frozen=True)
class Record:
    """What done.json holds."""

    key: str
    step: str
    version: int
    started: str  # ISO 8601, UTC
    finished: str
    outputs: dict[str, Output]
    measurements: dict[str, float | None]  # None: not a number
    warnings: list[str] = field(default_factory=list)  # results of older versions have none

    def to_json(self) -> str:
        data = asdict(self)
        data["measurements"] = {
            name: value if value is not None and math.isfinite(value) else None
            for name, value in self.measurements.items()
        }
        return json.dumps(data, indent=1, allow_nan=False)


def load_record(storage: Storage, step_id: str) -> Record | None:
    """The step's finished result, or None if any part of it is missing."""
    try:
        data = json.loads(storage.path(f"{step_id}/done.json").read_text())
        outputs = {name: Output(**output) for name, output in data["outputs"].items()}
        record = Record(**data | {"outputs": outputs})
        for name, output in outputs.items():
            if storage.path(f"{step_id}/{name}").stat().st_size != output.size:
                return None
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        return None
    return record


def matches(record: Record | None, step: Step, key: str) -> bool:
    return record is not None and record.key == key and _makes_all(step, record.outputs)


def _makes_all(step: Step, names) -> bool:
    return not missing_outputs(step, names)


def missing_outputs(step: Step, names) -> list[str]:
    """Outputs named in full that are absent. A pattern may match nothing."""
    return [name for name in step.outputs if "*" not in name and name not in names]


def hash_outputs(step: Step, folder: Path) -> dict[str, Output]:
    """The declared files in the folder. Raises if one is absent or only a link."""
    outputs = {}
    for path in sorted(folder.iterdir()):
        if not is_output(step, path.name):
            continue
        if path.is_symlink():  # what it points to may be gone once the step's folder is
            raise StepError("an output is a link; write the file itself")
        if path.is_file():
            with path.open("rb") as file:
                digest = hashlib.file_digest(file, "sha256").hexdigest()
            outputs[path.name] = Output(digest, path.stat().st_size)
    missing = missing_outputs(step, outputs)
    if missing:
        raise StepError(f"the step ended without writing {', '.join(missing)}")
    return outputs


def forget(storage: Storage, step_id: str) -> None:
    """Remove everything kept for the step, the record first."""
    storage.delete(f"{step_id}/done.json")
    storage.delete(step_id)


def forget_result(storage: Storage, step_id: str) -> None:
    """Remove the step's result, but keep a question the coach may still be answering."""
    storage.delete(f"{step_id}/done.json")
    for name in storage.names(step_id):
        if name != "question":
            storage.delete(f"{step_id}/{name}")


def os_reason(error: OSError) -> str:
    """The system's own words. The error's text may hold a path, and so a team name."""
    return os.strerror(error.errno) if isinstance(error.errno, int) else ""


def fingerprint(path: Path) -> dict:
    """Identifies a video without reading all of it: size, change time, and both ends."""
    info = path.stat()
    digest = hashlib.sha256()
    with path.open("rb") as file:
        digest.update(file.read(END_BYTES))
        file.seek(max(0, info.st_size - END_BYTES))
        digest.update(file.read(END_BYTES))
    return {"size": info.st_size, "mtime_ns": info.st_mtime_ns, "ends": digest.hexdigest()}


class Keys:
    """Cache keys for one run. The videos are fingerprinted once, when first needed."""

    def __init__(self, settings: GameSettings, storage: Storage):
        self._settings = settings
        self._storage = storage

    @cached_property
    def sources(self) -> list[dict]:
        names = self._settings.sources
        prints = []
        for number, name in enumerate(names, 1):
            try:
                prints.append(fingerprint(self._storage.source(name)))
            except OSError as error:
                # Its name comes from the settings, so it stays out of the message.
                raise StepError(
                    f"cannot read source video {number} of {len(names)}: {os_reason(error)}"
                ) from None
        return prints

    def key(self, step: Step, records: dict[str, Record]) -> str:
        """`records` holds the finished result of every step this one needs."""
        parts = {
            "step": step.id,
            "version": step.version,
            "settings": section_hash(self._settings, list(step.settings)),
            "inputs": {
                f"{need}/{name}": output.sha256
                for need in step.needs
                for name, output in records[need].outputs.items()
            },
        }
        if "sources" in step.settings:
            parts["sources"] = self.sources
        if step.reads_warnings:  # only then, so the keys of all other steps stay as they were
            parts["warnings"] = {need: records[need].warnings for need in step.needs}
        return hashlib.sha256(json.dumps(parts, sort_keys=True).encode()).hexdigest()
