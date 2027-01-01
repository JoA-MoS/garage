"""Takes steps from the video API, runs them, and reports how they end.

The calling thread does everything but the steps' own work: only it calls the API, changes storage,
and changes `_Worker` and `_Held`. Each running step has a thread, which does `StepJob.work` and
sets `_Held.progress`, or `Drawing.work`, nothing else. So nothing needs a lock.

A slow API cannot cost a running step its lease of 60 s: heartbeats are looked at before every
other call, and a call ends within about 15 s. The slowest case is 10 s, another call, and the
other step's heartbeat.

Whatever ends a lease is a call kept in `_Held.send`, repeated until the API has answered it. By
then the step's result is stored, so if the lease was lost meanwhile, the next try finds it.

Between storing a result and reporting it, its pictures are drawn, in another thread. That may take
DRAW_S at most, and nothing that goes wrong there harms the result.

While the API is away, everything waits. An error inside the API (ApiFault) may concern one step
only, so only that call waits. If the step's heartbeats go through and its report never does, the
step is failed. If the heartbeats fail as well, the API has a wider problem, and the report is kept.
"""

import hashlib
import logging
import os
import platform
import threading
import time
from collections.abc import Callable, Iterable
from contextlib import AbstractContextManager, suppress
from dataclasses import dataclass, field, replace
from functools import partial
from pathlib import Path

from film_core.settings import GameSettings
from video_worker import answers
from video_worker.api import (
    ApiError,
    ApiFault,
    Claim,
    LeaseLost,
    Unreachable,
    VideoApi,
    WrongToken,
)
from video_worker.execute import Finished, StepJob, describe, records_of
from video_worker.pictures import DRAW_S, Drawing
from video_worker.runner import CANCEL_WAIT_S, WORKERS, WORKERS_BESIDE_ANOTHER_STEP
from video_worker.steps import Cancelled, Progress, Step, in_order, manifest
from video_worker.storage import GameBusy, LocalStorage

HEARTBEAT_S = 10.0
IDLE_S = 2.0  # between two claims when there is nothing to do
RETRY_S = 5.0  # after the API gave no answer, or told of an error inside it
MOST_FAULTS = 12  # for one report, so about a minute: several heartbeats fall into it
BUSY_S = 30.0  # after another process had the game: the API would offer the same step at once
TICK_S = 0.5
RESOURCES = ("cpu", "gpu")  # one step at a time on each

PIPELINE_CHANGED = "The pipeline changed since this run began. Start the run again."
REFUSED = (
    "The step ended, but the server did not accept its report. This is a fault in the program, not "
    "in your film or your answers. Starting the run again may help."
)
NOT_STARTED = (
    "The step could not start, because the server did not accept what the program sent before it. "
    "This is a fault in the program, not in your film or your answers. Starting the run again may "
    "help."
)

log = logging.getLogger(__name__)


def serve(
    api: VideoApi, steps: Iterable[Step], data: Path, stop: threading.Event, clock=time
) -> None:
    """Work until `stop` is set, then give back what is not finished.

    Raises ApiError if the API does not accept this worker, or WrongToken, which is one.
    """
    worker = _Worker(api, in_order(steps), data, stop, clock)
    try:
        while not stop.is_set():
            if not worker.turn():
                clock.sleep(TICK_S)
    finally:
        worker.shut_down()


@dataclass(eq=False)
class _Game:
    """The workspace of a game, claimed for as long as one of its steps runs."""

    storage: LocalStorage
    workspace: AbstractContextManager[Path]
    folder: Path


@dataclass(eq=False)
class _Held:
    """A step whose lease this worker holds."""

    claim: Claim
    step: Step | None = None  # None: not in this pipeline
    game: _Game | None = None  # while it runs
    job: StepJob | None = None  # these two from its start until its result is stored
    thread: threading.Thread | None = None  # that of the job, or of the drawing
    settings: GameSettings | None = None  # that it runs with
    finished: Finished | None = None  # its stored result, while that is drawn
    drawing: Drawing | None = None  # likewise
    draw_until: float = 0.0
    pictures: list[str] = field(default_factory=list)  # to report
    no_picture: list[str] = field(default_factory=list)  # a warning why there are none
    progress: Progress | None = None  # the latest; set by the step's thread
    beaten: tuple[float, float] = (0.0, 0.0)  # the last heartbeat that went through, by both clocks
    due: bool = False  # send a heartbeat now, whatever the clocks say
    failing: bool = False  # the last heartbeat met an error inside the API
    beat_again_at: float = 0.0  # if so
    send: Callable[[], None] | None = None  # to call once its thread has ended
    then: Callable[[], None] | None = None  # what follows; None: the lease has ended
    send_at: float = 0.0  # not before; 0: this call has not met an error inside the API
    faults: int = 0  # how many it met in a row while the heartbeats went through
    if_refused: str = NOT_STARTED  # what to fail the step with if the API does not take `send`
    cancelled: bool = False  # by the coach
    broken: bool = False  # it is being failed because something unforeseen happened
    lost: bool = False  # nothing more is sent for it

    @property
    def lease(self) -> str:
        return self.claim.lease

    def __str__(self) -> str:
        return f"{self.claim.step_id} of run {self.claim.run_id}"


class _Worker:
    def __init__(self, api, steps, data, stop, clock):
        self.api: VideoApi = api
        self.steps: dict[str, Step] = {step.id: step for step in steps}
        self.data = Path(data)
        self.stop: threading.Event = stop
        self.clock = clock
        self.id: str | None = None
        self.held: list[_Held] = []
        self.games: dict[str, _Game] = {}
        self.unreported: set[tuple[str, str]] = set()  # results stored, but not known to the API
        self.away = False
        self.no_claims = False  # the last claim or registration met an error inside the API
        # No call before the first, no registration before the second, no claim before any
        self.retry_at = self.claim_at = self.busy_until = clock.monotonic()

    def turn(self) -> bool:
        """What is due now. At most one call besides heartbeats; True if there may be another."""
        for held in list(self.held):
            if held.thread is None:
                continue
            if not held.thread.is_alive() or self._draws_too_long(held):
                self._guarded(held, self._settle)
        if self.clock.monotonic() < self.retry_at:
            return False
        try:
            # After an outage all are due, and before a claim all that failed. They go first, for a
            # claim takes back leases that have expired, this worker's own included.
            free = self._free()
            for held in list(self.held):
                if self._is_due(held, before_claim=bool(free)):
                    self._guarded(held, self._beat)
            called = self._register() or self._send_next() or self._claim(free)
        except Unreachable as error:
            if not self.away:
                log.warning("No answer from the video API (%s). Trying again", error)
            self.away = True
            self.retry_at = self.clock.monotonic() + RETRY_S
            for held in self.held:
                held.due = True
            return False
        if self.away:
            log.info("The video API answers again")
        self.away = False
        return called

    def _guarded(self, held: _Held, act: Callable[[_Held], None]) -> None:
        """Do something for one step. What goes wrong there ends this step only."""
        try:
            act(held)
        except LeaseLost:
            self._lose(held)
        except (Unreachable, WrongToken):
            raise
        except ApiError as error:
            log.error("The video API refused a call for %s (%s)", held, error.code)
            self._break(held, held.if_refused)
        except Exception as error:  # noqa: BLE001 - the other step must go on
            log.error("Could not go on with %s (%s)", held, type(error).__name__)
            self._break(held, describe(error))

    def _break(self, held: _Held, why: str) -> None:
        if held.broken or held.lost:  # not even this can be reported: its lease will expire
            self._lose(held)
            return
        held.broken = True
        self._end(held, partial(self.api.fail_step, held.lease, why))

    def _end(self, held: _Held, send: Callable[[], None]) -> None:
        """Stop the step if it runs, and end its lease with this call."""
        held.send, held.then = send, None
        held.send_at, held.faults = 0.0, 0
        if held.job is not None:
            held.job.cancel()
        self._stop_drawing(held)

    def _lose(self, held: _Held) -> None:
        log.warning("Lost the lease of %s", held)
        held.lost = True
        self._stop_drawing(held)
        if held.thread is None:
            self._drop(held)
        elif held.thread.is_alive():
            held.job.cancel()
        # else it ended just now: _settle stores its result for the next try

    def _drop(self, held: _Held) -> None:
        self.held.remove(held)
        if not self.no_claims:
            self.claim_at = self.clock.monotonic()

    # Calls

    def _is_due(self, held: _Held, before_claim: bool) -> bool:
        if held.lost:
            return False
        if held.failing:
            return held.due or before_claim or self.clock.monotonic() >= held.beat_again_at
        # The first clock stands still while the computer sleeps, the second can be set back
        now = self.clock.monotonic(), self.clock.time()
        return held.due or any(
            at - before >= HEARTBEAT_S for at, before in zip(now, held.beaten, strict=True)
        )

    def _beat(self, held: _Held) -> None:
        held.due = False
        try:
            cancel = self._report_progress(held)
        except ApiFault:
            if not held.failing:
                log.warning("A heartbeat of %s met an error inside the API. Trying again", held)
            held.failing, held.faults = True, 0
            held.beat_again_at = self.clock.monotonic() + RETRY_S
            return
        held.failing = False
        held.beaten = self.clock.monotonic(), self.clock.time()
        if cancel and not held.cancelled:
            log.info("Stopping %s: the run was cancelled", held)
            held.cancelled = True
            self._end(held, partial(self.api.release_step, held.lease))

    def _report_progress(self, held: _Held) -> bool:
        try:
            return self.api.report_progress(held.lease, held.progress)
        except WrongToken:
            raise
        except ApiError:  # only the progress can be at fault, and the step can do without
            held.progress = None
            return self.api.report_progress(held.lease, None)

    def _register(self) -> bool:
        if self.id is not None or self.clock.monotonic() < self.claim_at:
            return False
        # The same after a restart. Hashed, for a computer can be named after a person.
        about = f"{platform.node()}:{self.data.resolve()}"
        name = f"film-{hashlib.sha256(about.encode()).hexdigest()[:12]}"
        try:
            self.id = self.api.register_worker(name, manifest(self.steps.values()), list(RESOURCES))
        except ApiFault:
            self._claim_later("an error inside it")
            return False
        self.no_claims = False
        log.info("Ready for work")
        return True

    def _send_next(self) -> bool:
        now = self.clock.monotonic()
        for held in self.held:
            is_ready = held.send is not None and held.thread is None and not held.lost
            if is_ready and now >= held.send_at:
                self._guarded(held, self._send)
                return True
        return False

    def _send(self, held: _Held) -> None:
        try:
            held.send()
        except ApiFault:
            self._send_later(held)
            return
        then, held.send, held.then = held.then, None, None
        held.send_at, held.faults = 0.0, 0
        if then is not None:
            then()
        else:
            self._drop(held)

    def _send_later(self, held: _Held) -> None:
        held.faults += 1
        if held.faults >= MOST_FAULTS:
            log.error("Each report of %s meets an error inside the API. Giving it up", held)
            self._break(held, held.if_refused)
            return
        if not held.send_at:
            log.warning("The report of %s met an error inside the API. Trying again", held)
        held.send_at = self.clock.monotonic() + RETRY_S

    def _free(self) -> list[str]:
        """The resources to claim a step for now."""
        if self.id is None or self.clock.monotonic() < max(self.claim_at, self.busy_until):
            return []
        busy = {held.step.resource for held in self.held if held.step is not None}
        return [resource for resource in RESOURCES if resource not in busy]

    def _claim_later(self, why: str) -> None:
        if not self.no_claims:
            log.warning("The video API gives no steps (%s). Trying again", why)
        self.no_claims = True
        self.claim_at = self.clock.monotonic() + RETRY_S

    def _claim(self, free: list[str]) -> bool:
        if not free:
            return False
        try:
            claim = self.api.claim_step(self.id, free)
        except WrongToken:
            raise
        except ApiFault:
            self._claim_later("an error inside it")
            return False
        except ApiError as error:
            if error.code != "UNKNOWN_WORKER":
                self._claim_later(error.code)
                return False
            self.id = None
            self.claim_at = self.clock.monotonic() + IDLE_S
            return False
        self.no_claims = False
        if claim is None:
            self.claim_at = self.clock.monotonic() + IDLE_S
            return False
        held = _Held(claim, beaten=(self.clock.monotonic(), self.clock.time()))
        self.held.append(held)
        self._guarded(held, self._begin)
        return True

    # One step

    def _begin(self, held: _Held) -> None:
        claim, step = held.claim, self.steps.get(held.claim.step_id)
        if step is None or step.version != claim.version:
            log.warning("Cannot run %s: the pipeline has changed", held)
            held.send = partial(self.api.fail_step, held.lease, PIPELINE_CHANGED)
            return
        held.step = step
        settings = GameSettings.model_validate(claim.settings)
        if claim.question is None:
            self._start(held, settings)
            return
        try:
            changes = answers.changes(settings, claim.question, claim.answer)
        except answers.AnswerError as error:
            log.info("The answer for %s cannot be used", held)
            again = replace(claim.question, message=str(error))
            held.send = partial(self.api.ask_question, held.lease, again)
            return
        settings = GameSettings.model_validate(claim.settings | changes)
        held.send = partial(self.api.save_run_settings, held.lease, changes)
        held.then = partial(self._start, held, settings)

    def _start(self, held: _Held, settings: GameSettings) -> None:
        try:
            held.game, held.settings = self._enter(settings.game_id), settings
        except GameBusy:
            log.warning("Another program is working on the game of %s. Trying later", held)
            self.busy_until = self.clock.monotonic() + BUSY_S
            held.send = partial(self.api.release_step, held.lease)
            return
        held.if_refused = REFUSED
        try:
            finished = self._run(held, settings, held.game)
        except BaseException:
            self._leave(held)
            raise
        if finished is not None:
            self._show(held, finished)

    def _run(self, held: _Held, settings: GameSettings, game: _Game) -> Finished | None:
        """Start its thread, or tell how it ended without one."""
        step = held.step
        alone = all(other.job is None for other in self.held)
        # Forced once is enough: if only the report was lost, the new result can be used
        force = held.claim.force and self._key(held) not in self.unreported
        job = StepJob(
            step,
            settings,
            game.storage,
            records_of(game.storage, step),
            game.folder,
            workers=WORKERS if alone else WORKERS_BESIDE_ANOTHER_STEP,
            force=force,
            on_progress=partial(setattr, held, "progress"),
        )
        finished = job.check()
        if finished is not None:
            return finished
        # A daemon, so a step that ignores a cancel cannot keep the program alive.
        thread = threading.Thread(
            target=_work, args=(job, game.folder / step.id), name=f"step {step.id}", daemon=True
        )
        try:
            thread.start()
        except Exception as error:  # noqa: BLE001 - this step's problem, not the worker's
            return job.fail(error)
        held.job, held.thread = job, thread
        log.info("Started %s", held)
        return None

    def _settle(self, held: _Held) -> None:
        """Store what came of a step whose thread has ended, or of drawing its result."""
        if held.drawing is not None:
            self._settle_drawing(held)
            return
        job, held.job, held.thread = held.job, None, None
        try:
            finished = job.publish()
        except Cancelled:
            finished = None
        except BaseException:
            self._leave(held)
            raise
        if finished is not None and finished.record is not None:
            self.unreported.add(self._key(held))
        if held.lost or held.send is not None:
            self._leave(held)
            if held.lost:
                self._drop(held)
        else:
            self._show(held, finished)

    # Its pictures

    def _show(self, held: _Held, finished: Finished) -> None:
        """Report how the step ended; a result only once there are pictures of it."""
        try:
            waits = finished.record is not None and self._draw(held, finished)
        except BaseException:
            self._leave(held)
            raise
        if not waits:
            self._leave(held)
            self._report(held, finished)

    def _draw(self, held: _Held, finished: Finished) -> bool:
        """Whether a thread draws now. If not, `held.pictures` is right already."""
        game = held.game
        drawing = Drawing(held.step, finished.record, game.storage, held.settings, game.folder)
        kept = drawing.kept()
        if kept is not None:
            held.pictures = kept
            return False
        name = f"step {held.step.id}, its pictures"
        thread = threading.Thread(target=drawing.work, name=name, daemon=True)
        try:
            thread.start()
        except Exception:  # noqa: BLE001 - the result is good without pictures
            held.pictures, warning = drawing.give_up()
            held.no_picture = [warning]
            return False
        held.finished, held.drawing, held.thread = finished, drawing, thread
        held.draw_until = self.clock.monotonic() + DRAW_S
        return True

    def _draws_too_long(self, held: _Held) -> bool:
        return held.drawing is not None and self.clock.monotonic() >= held.draw_until

    def _settle_drawing(self, held: _Held) -> None:
        """Report the result, with the pictures if they are ready."""
        end = held.drawing.give_up if held.thread.is_alive() else held.drawing.publish
        finished, held.finished = held.finished, None
        held.drawing = held.thread = None
        try:
            held.pictures, warning = end()
        finally:
            self._leave(held)
        held.no_picture = [warning] if warning else []
        self._report(held, finished)

    def _stop_drawing(self, held: _Held) -> None:
        if held.drawing is not None:
            held.drawing.give_up()
            held.finished = held.drawing = held.thread = None
            self._leave(held)

    # Its report

    def _report(self, held: _Held, finished: Finished) -> None:
        if finished.error is not None:
            if self.stop.is_set():
                # Ctrl-C also reaches the programs that a step has started, such as FFmpeg
                held.send = partial(self.api.release_step, held.lease)
                return
            log.warning("%s failed; its error.txt says why", held)
            held.send = partial(self.api.fail_step, held.lease, finished.error)
        elif finished.question is not None:
            log.info("%s has a question", held)
            held.send = partial(self.api.ask_question, held.lease, finished.question)
        else:
            log.info("%s %s", "Reused" if finished.reused else "Finished", held)
            held.send = partial(self._complete, held, finished)

    def _complete(self, held: _Held, finished: Finished) -> None:
        self.api.complete_step(
            held.lease, finished.record, finished.reused, held.pictures, held.no_picture
        )
        self.unreported.discard(self._key(held))

    @staticmethod
    def _key(held: _Held) -> tuple[str, str]:
        return held.claim.run_id, held.claim.step_id

    # Workspaces

    def _enter(self, game_id: str) -> _Game:
        if game_id not in self.games:
            storage = LocalStorage(self.data / game_id / "artifacts")
            workspace = storage.workspace()
            self.games[game_id] = _Game(storage, workspace, workspace.__enter__())
        return self.games[game_id]

    def _leave(self, held: _Held) -> None:
        game, held.game = held.game, None
        if game is None or any(other.game is game for other in self.held):
            return
        self.games = {id: other for id, other in self.games.items() if other is not game}
        try:
            game.workspace.__exit__(None, None, None)
        except OSError as error:
            log.error("Could not free the game of %s (%s)", held, type(error).__name__)

    # The end

    def shut_down(self) -> None:
        """Stop the steps, free the games, then report or give back each step, trying once."""
        for held in list(self.held):
            if held.thread is not None and not held.thread.is_alive():
                self._try(held, self._settle)
            if held.drawing is not None:  # its result must not be lost
                self._try(held, self._settle)
        for held in self.held:
            if held.job is not None:
                held.job.cancel()
        end = self.clock.monotonic() + CANCEL_WAIT_S
        while self.clock.monotonic() < end and any(
            held.thread is not None and held.thread.is_alive() for held in self.held
        ):
            self.clock.sleep(TICK_S)
        for held in self.held:
            if held.job is not None:
                self._try(held, lambda held: held.job.publish())  # only removes its folder
            self._leave(held)
        for held in self.held:
            if held.lost:
                continue
            if not self._try(held, self._give_back):
                break
        log.info("Stopped")

    def _give_back(self, held: _Held) -> None:
        if held.send is None or held.then is not None:
            self.api.release_step(held.lease)
            return
        try:
            held.send()
        except WrongToken:
            raise
        except ApiError as error:
            log.error("The video API refused a call for %s (%s)", held, error.code)
            if not held.broken:
                self.api.fail_step(held.lease, held.if_refused)

    def _try(self, held: _Held, act: Callable[[_Held], None]) -> bool:
        """False if the API gives no answer, so that stopping does not wait for it again."""
        try:
            act(held)
        except Unreachable:
            log.warning("Could not give back %s: no answer from the video API", held)
            return False
        except (Exception, Cancelled) as error:  # noqa: BLE001 - the others must be tried too
            if not isinstance(error, Cancelled | LeaseLost):
                log.warning("Could not end %s well (%s)", held, type(error).__name__)
        return True


def _work(job: StepJob, folder: Path) -> None:
    """A step's own thread."""
    job.work()
    # Storing a file waits until it is on the disk. For gigabytes of video that takes long, and
    # it would keep the calling thread from the other step's heartbeats. So wait here.
    with suppress(OSError):
        for path in folder.iterdir():
            if path.is_file():
                with path.open("rb") as file:
                    os.fsync(file.fileno())
