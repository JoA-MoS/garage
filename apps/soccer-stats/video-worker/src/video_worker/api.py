"""The worker's side of the video API: one method for each of its mutations.

Errors say what kind of thing went wrong, never what was sent, for they go into the log.
"""

import json
import math
import re
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

import httpx

from video_worker.cache import Record
from video_worker.steps import Progress, Question

# For connecting, sending, and each part of the answer. So a call ends within 15 seconds or so.
TIMEOUT_S = 5.0
LONGEST_TEXT = 1000  # of an error or a question's message, which people read

REGISTER_WORKER = """mutation ($name: String!, $manifest: JSON!, $resources: [Resource!]!) {
  registerWorker(name: $name, manifest: $manifest, resources: $resources)
}"""
CLAIM_STEP = """mutation ($workerId: ID!, $free: [Resource!]!) {
  claimStep(workerId: $workerId, free: $free) {
    lease runId stepId version force settings
    answer { kind message pictures details proposed settingsPath answer }
  }
}"""
REPORT_PROGRESS = """mutation ($lease: ID!, $progress: StepProgressInput) {
  reportProgress(lease: $lease, progress: $progress) { cancel }
}"""
ASK_QUESTION = """mutation ($lease: ID!, $question: NewQuestion!) {
  askQuestion(lease: $lease, question: $question)
}"""
COMPLETE_STEP = """mutation ($lease: ID!, $result: StepResult!) {
  completeStep(lease: $lease, result: $result)
}"""
FAIL_STEP = """mutation ($lease: ID!, $error: String!) {
  failStep(lease: $lease, error: $error)
}"""
RELEASE_STEP = """mutation ($lease: ID!) {
  releaseStep(lease: $lease)
}"""
SAVE_RUN_SETTINGS = """mutation ($lease: ID!, $changes: JSON!) {
  saveRunSettings(lease: $lease, changes: $changes)
}"""


class Unreachable(Exception):
    """The API gave no proper answer. The same call may work later."""


class ApiFault(Exception):
    """An error inside the API, which it could still tell. The same call may work later."""


class LeaseLost(Exception):
    """The step is no longer this worker's."""


class ApiError(Exception):
    """The API refuses this call, and would refuse it again."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


class WrongToken(ApiError):
    """The API does not take this worker's token."""

    def __init__(self):
        super().__init__("UNAUTHENTICATED")


@dataclass(frozen=True)
class Claim:
    """A step to run."""

    lease: str
    run_id: str
    step_id: str
    version: int
    force: bool
    settings: Any
    question: Question | None = None  # what was asked, if there is an answer to save
    answer: Any = None  # typed in by a person: it can have any shape


class VideoApi:
    """For one thread at a time. Each method raises LeaseLost, Unreachable, ApiFault or ApiError."""

    def __init__(self, url: str, token: str, transport: httpx.BaseTransport | None = None):
        """Raises ValueError, naming the variable to correct, if a call could never work."""
        try:
            address = httpx.URL(url)
        except httpx.InvalidURL:
            address = httpx.URL("")
        if address.scheme not in ("http", "https") or not address.host:
            raise ValueError("VIDEO_API_URL is not an http address")
        if not re.fullmatch(r"[!-~]+", token):  # an HTTP error about it would quote it
            raise ValueError("VIDEO_WORKER_TOKEN has a character that a token cannot have")
        self._client = httpx.Client(
            headers={"authorization": f"Worker {token}", "content-type": "application/json"},
            timeout=httpx.Timeout(TIMEOUT_S),
            transport=transport,
        )
        self._url = address

    def close(self) -> None:
        self._client.close()

    def register_worker(self, name: str, manifest: dict, resources: list[str]) -> str:
        """The worker's id."""
        return self._call(REGISTER_WORKER, name=name, manifest=manifest, resources=resources)

    def claim_step(self, worker_id: str, free: list[str]) -> Claim | None:
        found = self._call(CLAIM_STEP, workerId=worker_id, free=free)
        if found is None:
            return None
        try:
            return _claim(found)
        except (KeyError, TypeError):
            raise Unreachable("a claim that cannot be read") from None

    def report_progress(self, lease: str, progress: Progress | None) -> bool:
        """Keeps the lease. Returns whether the step has to stop."""
        given = None
        if progress is not None and math.isfinite(progress.done):
            total = None if progress.total is None else float(progress.total)
            given = {"done": float(progress.done), "total": total, "note": progress.note}
        reply = self._call(REPORT_PROGRESS, lease=lease, progress=given)
        return isinstance(reply, dict) and reply.get("cancel") is True

    def ask_question(self, lease: str, question: Question) -> None:
        self._call(
            ASK_QUESTION,
            lease=lease,
            question={
                "kind": question.kind,
                "message": _short(question.message),
                "pictures": list(question.pictures),
                "details": question.details or {},
                "proposed": question.proposed,
                "settingsPath": question.settings_path,
            },
        )

    def complete_step(
        self,
        lease: str,
        record: Record,
        reused: bool,
        pictures: Iterable[str] = (),
        warnings: Iterable[str] = (),  # besides those of the result
    ) -> None:
        self._call(
            COMPLETE_STEP,
            lease=lease,
            result={
                "reused": reused,
                "cacheKey": record.key,
                "outputs": [
                    {"name": name, "size": output.size} for name, output in record.outputs.items()
                ],
                "measurements": record.measurements,
                "warnings": [*record.warnings, *warnings],
                "pictures": list(pictures),
            },
        )

    def fail_step(self, lease: str, error: str) -> None:
        self._call(FAIL_STEP, lease=lease, error=_short(error))

    def release_step(self, lease: str) -> None:
        self._call(RELEASE_STEP, lease=lease)

    def save_run_settings(self, lease: str, changes: dict[str, Any]) -> None:
        self._call(SAVE_RUN_SETTINGS, lease=lease, changes=changes)

    def _call(self, query: str, **variables: Any) -> Any:
        """What the query's one mutation returns."""
        try:
            body = json.dumps({"query": query, "variables": _storable(variables)}, allow_nan=False)
        except (TypeError, ValueError, RecursionError):
            raise ApiError("NOT_JSON") from None
        try:
            response = self._client.post(self._url, content=body)
        except httpx.RequestError as error:  # its text may hold the address or the token
            raise Unreachable(type(error).__name__) from None
        if response.status_code == 413:
            raise ApiError("TOO_LARGE")
        answer = _json_object(response)
        if response.status_code >= 500 or answer is None:
            raise Unreachable(f"HTTP {response.status_code}, not an answer to use")
        if answer.get("errors"):
            raise _refusal(answer["errors"])
        data = answer.get("data")
        if not isinstance(data, dict) or len(data) != 1:
            raise Unreachable("an answer without data")
        return next(iter(data.values()))


def _json_object(response: httpx.Response) -> dict | None:
    try:
        answer = response.json()
    except (ValueError, RecursionError):
        return None
    return answer if isinstance(answer, dict) else None


def _refusal(errors: Any) -> Exception:
    try:
        code = errors[0]["extensions"]["code"]
    except (KeyError, TypeError, IndexError):
        code = None
    if code == "LEASE_LOST":
        return LeaseLost()
    if code == "UNAUTHENTICATED":
        return WrongToken()
    # The first is what Apollo makes of any error it does not know. That can be the fault of this
    # one call, or of a database that is restarting. None of them says that the call is refused.
    if code in ("INTERNAL_SERVER_ERROR", "SERVICE_UNAVAILABLE") or not isinstance(code, str):
        return ApiFault("an error inside the API")
    return ApiError(code)


def _claim(found: dict) -> Claim:
    claim = Claim(
        lease=found["lease"],
        run_id=found["runId"],
        step_id=found["stepId"],
        version=found["version"],
        force=found["force"],
        settings=found["settings"],
    )
    given = found["answer"]
    if given is None:
        return claim
    question = Question(
        kind=given["kind"],
        step=claim.step_id,
        pictures=tuple(given["pictures"]),
        proposed=given["proposed"],
        settings_path=given["settingsPath"],
        message=given["message"],
        details=given["details"],
    )
    return Claim(**vars(claim) | {"question": question, "answer": given["answer"]})


def _short(text: str) -> str:
    return text if len(text) <= LONGEST_TEXT else text[: LONGEST_TEXT - 1] + "…"


def _storable(value: Any) -> Any:
    """Without what the API refuses: NUL, half a surrogate pair, and numbers that are none."""
    if isinstance(value, str):
        return re.sub("[\ud800-\udfff]", "\ufffd", value.replace("\0", ""))
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, dict):
        return {_storable(key): _storable(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [_storable(item) for item in value]
    return value
