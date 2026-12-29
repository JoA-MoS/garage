import json
import threading
import weakref

import pytest
from fakes import GAME, go, settings, step, write

from video_worker import cache
from video_worker.execute import StepJob, records_of
from video_worker.steps import Cancelled, NeedsInput, Question, StepError

WAIT = 10  # seconds before a stuck test gives up


@pytest.fixture
def folder(storage):
    with storage.workspace() as folder:
        yield folder


def job_of(a_step, storage, folder, using=None, **changes) -> StepJob:
    options = {"workers": 8, "force": False, "on_progress": lambda progress: None} | changes
    records = records_of(storage, a_step)
    return StepJob(a_step, using or settings(), storage, records, folder, **options)


def work(job) -> threading.Thread:
    """Start the job's work as a caller would: in a thread of its own."""
    thread = threading.Thread(target=job.work, daemon=True)
    thread.start()
    return thread


def finish(job):
    assert job.check() is None
    work(job).join(WAIT)
    return job.publish()


def stored(storage) -> dict[str, bytes]:
    """Every result file by name, without the storage's own files."""
    files = (path for path in storage.root.rglob("*") if path.is_file())
    names = {path.relative_to(storage.root).as_posix(): path for path in files}
    return {
        name: path.read_bytes()
        for name, path in names.items()
        if not name.startswith((".tmp/", "run.lock"))
    }


def ask(ctx):
    ctx.question_picture("groups.jpg").write_text("picture")
    raise NeedsInput(Question("name_groups", "", ("groups.jpg",), {"0": "us"}, "groups"))


def fail(ctx):
    ctx.output("out.txt").write_text("half")
    raise RuntimeError("broken pipe")


# --- an earlier result


def test_check_reuses_a_matching_result(storage, folder):
    made = finish(job_of(step("a"), storage, folder))
    assert not made.reused
    found = job_of(step("a"), storage, folder).check()
    assert found.reused
    assert found.record == made.record
    assert (found.question, found.error) == (None, None)
    assert job_of(step("a", version=2), storage, folder).check() is None


def test_a_reused_result_clears_an_old_error(storage, folder):
    finish(job_of(step("a"), storage, folder))
    job_of(step("a"), storage, folder).fail(RuntimeError())
    assert storage.exists("a/error.txt")
    assert job_of(step("a"), storage, folder).check().reused
    assert not storage.exists("a/error.txt")


def test_force_ignores_an_earlier_result(storage, folder):
    finish(job_of(step("a"), storage, folder))
    job = job_of(step("a", run=write("new")), storage, folder, force=True)
    assert job.check() is None
    assert stored(storage) == {}  # so not even a crash now could bring it back
    work(job).join(WAIT)
    assert not job.publish().reused
    assert storage.path("a/out.txt").read_text() == "new"


@pytest.mark.parametrize("force", [False, True])
def test_a_step_that_cannot_be_checked_keeps_its_result(storage, folder, force):
    video = step("video", settings=("sources",))
    finish(job_of(video, storage, folder))
    before = stored(storage)
    (storage.root.parent / "game.mp4").unlink()
    finished = job_of(video, storage, folder, force=force).check()
    assert finished.error.startswith("StepError: cannot read source video 1 of 1")
    assert (finished.record, finished.question) == (None, None)
    after = stored(storage)
    assert "Traceback" in after.pop("video/error.txt").decode()
    assert after == before


# --- working and publishing


def test_work_alone_changes_nothing_in_storage(storage, folder):
    finish(job_of(step("a"), storage, folder))
    before = stored(storage)
    for run in (write("new"), ask, fail):
        job = job_of(step("a", run=run, version=2), storage, folder)
        assert job.check() is None
        work(job).join(WAIT)
        assert stored(storage) == before
        job.cancel()
        with pytest.raises(Cancelled):
            job.publish()  # tidies up for the next one


def test_publish_stores_the_result(storage, folder):
    progress = []

    def run(ctx):
        ctx.progress(1, 2)
        ctx.measure(workers=ctx.workers)
        ctx.output("out.txt").write_text(ctx.input("a/out.txt").read_text() + "b")

    finish(job_of(step("a"), storage, folder))
    b = step("b", ["a"], run)
    finished = finish(job_of(b, storage, folder, workers=3, on_progress=progress.append))
    assert finished.record == cache.load_record(storage, "b")
    assert finished.record.measurements == {"workers": 3}
    assert (finished.question, finished.error, finished.reused) == (None, None, False)
    assert storage.path("b/out.txt").read_text() == "ab"
    assert [(p.done, p.total) for p in progress] == [(1, 2)]
    assert not (folder / "b").exists()


def test_a_whole_run_reuses_what_a_single_step_made(storage):
    with storage.workspace() as folder:
        finish(job_of(step("a"), storage, folder))
        finish(job_of(step("b", ["a"]), storage, folder))
    result, _ = go([step("a"), step("b", ["a"])], storage)
    assert result.states == {"a": "REUSED", "b": "REUSED"}


def test_a_whole_run_reads_the_videos_once(storage, monkeypatch):
    read = []
    real = cache.fingerprint
    monkeypatch.setattr(cache, "fingerprint", lambda path: read.append(path) or real(path))
    go([step(id, settings=("sources",)) for id in ("a", "b")], storage)
    assert len(read) == 1


@pytest.mark.parametrize(
    ("run", "last"), [(write("new"), "a/done.json"), (ask, "a/question/question.json")]
)
def test_publishing_is_whole_or_not_at_all(storage, folder, monkeypatch, run, last):
    real = storage.put

    def put(key, src):
        if key == last:
            raise OSError(28, "No space left on device")
        real(key, src)

    monkeypatch.setattr(storage, "put", put)
    finished = finish(job_of(step("a", run=run), storage, folder))
    assert finished.error == "OSError: No space left on device"
    assert set(stored(storage)) == {"a/error.txt"}


# --- questions


def test_a_question_keeps_its_pictures(storage, folder):
    finish(job_of(step("a"), storage, folder))
    finished = finish(job_of(step("a", run=ask, version=2), storage, folder))
    assert (finished.record, finished.error) == (None, None)
    assert finished.question.step == "a"
    assert finished.question.pictures == ("groups.jpg",)
    files = stored(storage)
    assert set(files) == {"a/question/groups.jpg", "a/question/question.json"}
    assert files["a/question/groups.jpg"] == b"picture"
    assert json.loads(files["a/question/question.json"])["proposed"] == {"0": "us"}


# --- failures


def test_a_failed_step_forgets_its_earlier_result(storage, folder):
    finish(job_of(step("a"), storage, folder))
    finished = finish(job_of(step("a", run=fail, version=2), storage, folder))
    assert finished.error == "RuntimeError"
    files = stored(storage)
    assert set(files) == {"a/error.txt"}
    assert b"broken pipe" in files["a/error.txt"]


def test_a_step_that_never_ran_keeps_its_earlier_result(storage, folder):
    finish(job_of(step("a"), storage, folder))
    before = stored(storage)
    (folder / "a").write_text("in the way of the step's folder")
    finished = job_of(step("a", version=2), storage, folder).check()
    assert finished.error == "FileExistsError: File exists"
    assert before.items() <= stored(storage).items()
    (folder / "a").unlink()

    not_started = job_of(step("a", version=2), storage, folder)
    assert not_started.check() is None
    assert not_started.fail(RuntimeError("can't start new thread")).error == "RuntimeError"
    assert before.items() <= stored(storage).items()
    assert not (folder / "a").exists()  # so the step can be tried again


def test_a_step_without_a_folder_never_shows_as_running(storage):
    def block_b(ctx):
        ctx.output("out.txt").parent.with_name("b").write_text("in the way")
        ctx.output("out.txt").write_text("a")

    result, seen = go([step("a", run=block_b), step("b", ["a"])], storage)
    assert result.errors == {"b": "FileExistsError: File exists"}
    assert ("b", "RUNNING") not in seen.changes()


def test_an_error_quotes_no_settings(storage, folder):
    def open_missing(ctx):
        ctx.sources()[0].with_name("yaks-away.mp4").read_bytes()

    def look_up(ctx):
        {}[ctx.settings.them.display_name]

    def invalid(ctx):
        settings(them={"display_name": "Yaks", "numbers": ["Yolanda"]})

    for run in (open_missing, look_up, invalid):
        a_step = step("a", run=run, settings=("sources", "them"))
        error = finish(job_of(a_step, storage, folder)).error
        for word in (GAME, "yaks-away", "Yaks", "Yolanda"):
            assert word not in error
    assert "them.numbers" in error


# --- memory


class Model:
    """Stands for something large, such as a detector in GPU memory."""


def holding(models, run):
    """A step that has a model in a local while it ends as `run` does."""

    def run_step(ctx):
        model = Model()
        models.append(weakref.ref(model))
        run(ctx)

    return run_step


@pytest.mark.parametrize("cancel", [False, True])
@pytest.mark.parametrize("run", [fail, ask])
def test_publish_frees_what_the_step_held(storage, folder, run, cancel):
    models = []
    job = job_of(step("a", run=holding(models, run)), storage, folder)
    assert job.check() is None
    work(job).join(WAIT)
    assert models[0]() is not None  # the error still holds it
    if cancel:
        job.cancel()
        with pytest.raises(Cancelled):
            job.publish()
    else:
        finished = job.publish()
        assert finished.error or finished.question
    assert models[0]() is None


@pytest.mark.parametrize("run", [fail, ask])
def test_a_run_frees_a_steps_memory_before_the_next_step(storage, run):
    models, freed = [], []

    def look(ctx):
        freed.append(models[0]() is None)
        ctx.output("out.txt").write_text("x")

    people = step("people", run=holding(models, run), resource="gpu")
    go([people, step("ball", run=look, resource="gpu")], storage)
    assert freed == [True]


# --- cancelling


def test_a_cancelled_job_publishes_nothing(storage, folder):
    finish(job_of(step("a"), storage, folder))
    before = stored(storage)
    started = threading.Event()

    def long(ctx):
        started.set()
        for _ in range(WAIT * 100):
            ctx.check_cancelled()
            threading.Event().wait(0.01)

    job = job_of(step("a", run=long, version=2), storage, folder)
    assert job.check() is None
    thread = work(job)
    assert started.wait(WAIT)
    job.cancel()
    thread.join(WAIT)
    with pytest.raises(Cancelled):
        job.publish()
    assert stored(storage) == before
    assert not (folder / "a").exists()  # so the step can be tried again


@pytest.mark.parametrize("run", [write("new"), ask, fail])
def test_a_cancel_wins_from_a_step_that_ends_at_the_same_moment(storage, folder, run):
    finish(job_of(step("a"), storage, folder))
    before = stored(storage)
    for _ in range(50):
        ending = threading.Barrier(2, timeout=WAIT)

        def run_and_end(ctx, ending=ending):
            ending.wait()
            run(ctx)

        job = job_of(step("a", run=run_and_end, version=2), storage, folder)
        assert job.check() is None
        thread = work(job)
        ending.wait()
        job.cancel()
        thread.join(WAIT)
        with pytest.raises(Cancelled):
            job.publish()
        assert stored(storage) == before


def test_publishing_too_early_is_refused_and_touches_nothing(storage, folder):
    started, go_on = threading.Event(), threading.Event()

    def run(ctx):
        started.set()
        assert go_on.wait(WAIT)
        ctx.output("out.txt").write_text("done")

    for cancel in (False, True):
        started.clear()
        go_on.clear()
        job = job_of(step("a", run=run, version=1 + cancel), storage, folder)
        assert job.check() is None
        thread = work(job)
        assert started.wait(WAIT)
        before = stored(storage)
        if cancel:
            job.cancel()
        with pytest.raises(Cancelled if cancel else RuntimeError):
            job.publish()
        assert stored(storage) == before
        assert (folder / "a").is_dir()
        go_on.set()
        thread.join(WAIT)
        if cancel:
            with pytest.raises(Cancelled):
                job.publish()
        else:
            assert job.publish().record is not None
        assert not (folder / "a").exists()


def test_a_job_cancelled_before_it_worked_leaves_no_folder(storage, folder):
    job = job_of(step("a"), storage, folder)
    assert job.check() is None
    job.cancel()
    with pytest.raises(Cancelled):
        job.publish()
    assert not (folder / "a").exists()


def test_cancelling_one_job_leaves_another_alone(storage, folder):
    both_running = threading.Barrier(3, timeout=WAIT)
    cancelled = threading.Event()

    def run(ctx):
        both_running.wait()
        assert cancelled.wait(WAIT)
        ctx.check_cancelled()
        ctx.output("out.txt").write_text("done")

    jobs = [job_of(step(id, run=run), storage, folder) for id in ("a", "b")]
    assert [job.check() for job in jobs] == [None, None]
    threads = [work(job) for job in jobs]
    both_running.wait()
    jobs[0].cancel()
    cancelled.set()
    for thread in threads:
        thread.join(WAIT)
    with pytest.raises(Cancelled):
        jobs[0].publish()
    assert jobs[1].publish().record is not None
    assert set(stored(storage)) == {"b/done.json", "b/out.txt"}


# --- the results a step needs


def test_records_of_the_needed_steps(storage, folder):
    made = {id: finish(job_of(step(id), storage, folder)).record for id in ("a", "b", "c")}
    assert records_of(storage, step("d", ["a", "b"])) == {"a": made["a"], "b": made["b"]}
    assert records_of(storage, step("e")) == {}


@pytest.mark.parametrize("damage", ["never made", "no output", "unreadable"])
def test_records_of_refuses_a_missing_result(storage, folder, damage):
    finish(job_of(step("a"), storage, folder))
    if damage != "never made":
        finish(job_of(step("b"), storage, folder))
    if damage == "no output":
        storage.path("b/out.txt").unlink()
    elif damage == "unreadable":
        storage.path("b/done.json").write_text('{"key": ')
    with pytest.raises(StepError, match="'b'"):
        records_of(storage, step("c", ["a", "b"]))
