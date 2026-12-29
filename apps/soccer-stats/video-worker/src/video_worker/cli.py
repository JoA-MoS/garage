"""The `film` command."""

import json
import math
from collections.abc import Iterable
from pathlib import Path
from typing import Annotated, NoReturn

import pandas as pd
import typer
from pydantic import ValidationError

from film_core import scoring
from film_core.settings import GameSettings, json_schema
from video_worker import answers, cache, execute, pipeline, runner, steps
from video_worker.steps import State
from video_worker.storage import LocalStorage, StorageError

EXIT_FAILED = 1
EXIT_NEEDS_INPUT = 2
EXIT_CANCELLED = 130  # what a shell reports after Ctrl-C

app = typer.Typer(
    help="Process the film of one game.",
    no_args_is_help=True,
    add_completion=False,
    pretty_exceptions_enable=False,
)
SettingsFile = Annotated[Path, typer.Argument(metavar="SETTINGS", help="The game's settings file.")]


def _stop(message: str) -> NoReturn:
    typer.echo(f"film: {message}", err=True)
    raise typer.Exit(EXIT_FAILED)


def _load(path: Path) -> GameSettings:
    try:
        return GameSettings.model_validate_json(path.read_bytes())
    except OSError as error:
        _stop(f"cannot read the settings file: {error.strerror}")
    except ValidationError as error:
        problems = "\n  ".join(execute.validation_problems(error))
        _stop(f"the settings file is not valid\n  {problems}")


def _line(step: str, state: str, message: str = "") -> None:
    first = message.partition("\n")[0]
    typer.echo(f"{step:<14} {state:<11} {first}".rstrip())


def _warn(step: str, warnings: Iterable[str]) -> None:
    for text in warnings:
        _line(step, "WARNING", text)


@app.command()
def run(
    settings_file: SettingsFile,
    until: Annotated[str | None, typer.Option(metavar="STEP", help="Stop after this step.")] = None,
    force: Annotated[
        list[str] | None,
        typer.Option(metavar="STEP", help="Run this step even if nothing changed. Repeatable."),
    ] = None,
) -> None:
    """Run what is not up to date. Exits 0 when done, 2 when input is needed, 1 on failure."""
    settings = _load(settings_file)

    def show(event: runner.Event) -> None:
        if event.progress is None:
            message = event.message
            if event.state is State.FAILED:
                message = f"{message.partition('\n')[0]} (see {event.step}/error.txt)"
            _line(event.step, event.state, message)
            _warn(event.step, event.warnings)

    try:
        result = runner.run(
            pipeline.PIPELINE,
            settings,
            LocalStorage.for_game(settings.game_id),
            show,
            until=until,
            force=force or (),
        )
    except (ValueError, StorageError) as error:
        _stop(str(error))
    except OSError as error:
        _stop(execute.describe(error))
    states = result.states.values()
    if result.cancelled:
        raise typer.Exit(EXIT_CANCELLED)
    if State.FAILED in states:
        raise typer.Exit(EXIT_FAILED)
    if State.NEEDS_INPUT in states:
        raise typer.Exit(EXIT_NEEDS_INPUT)


@app.command()
def status(settings_file: SettingsFile) -> None:
    """Show where each step stands. Runs and changes nothing."""
    settings = _load(settings_file)
    storage = LocalStorage.for_game(settings.game_id)
    owner = storage.busy()
    if owner is not None:
        typer.echo(f"A run is in progress (process {owner}); its steps may show as READY.")
    for step, state in runner.status(pipeline.PIPELINE, settings, storage).items():
        _line(step, state)
        record = cache.load_record(storage, step) if state is State.DONE else None
        _warn(step, record.warnings if record else ())


def _asked_groups(storage: LocalStorage) -> dict:
    """What the groups step last showed: with its question, or with its result."""
    for key in ("groups/question/question.json", "groups/groups.json"):
        try:
            found = json.loads(storage.path(key).read_text(encoding="utf-8"))
        except FileNotFoundError:
            continue
        return found["details"] if key.endswith("question.json") else found
    _stop("there are no colour groups to name yet; use `film run` first")


@app.command()
def answer(
    settings_file: SettingsFile,
    section: Annotated[str, typer.Argument(metavar="groups|halves", help="What to answer.")],
    names: Annotated[
        list[str] | None,
        typer.Argument(
            metavar="ANSWER",
            help="For groups GROUP=MEANING, what a group on the picture means: "
            f"{', '.join(answers.CHOICES)}. For halves the time of half-time in the video "
            "(34:30, or none if one half was filmed) and the end we defended first, left or right.",
        ),
    ] = None,
    split: Annotated[
        int | None,
        typer.Option(metavar="GROUP", help="Cut a group that holds two kits in two."),
    ] = None,
    unsplit: Annotated[
        int | None,
        typer.Option(metavar="GROUP", help="Undo the last split, which was of this group."),
    ] = None,
) -> None:
    """Write an answer into the settings file: `groups 0=us 1=them`, or `halves 34:30 left`."""
    settings = _load(settings_file)
    if section not in ("groups", "halves"):
        _stop("only groups and halves can be answered here")
    if section == "halves" and (split is not None or unsplit is not None):
        _stop("only groups can be split")
    try:
        if section == "halves":
            changes = answers.answer_halves(names or [])
        else:
            asked = _asked_groups(LocalStorage.for_game(settings.game_id))
            given = answers.parse_names(names or [])
            changes = answers.answer_groups(settings, asked, given, split, unsplit)
        answers.save(settings_file, changes)
    except answers.AnswerError as error:
        _stop(str(error))
    except OSError as error:
        _stop(f"cannot write the settings file: {error.strerror}")
    typer.echo("Saved. Use `film run` to go on.")


@app.command()
def manifest() -> None:
    """Print the list of steps as JSON."""
    typer.echo(json.dumps(steps.manifest(pipeline.PIPELINE), indent=2))


@app.command()
def schema() -> None:
    """Print the JSON Schema of the settings file."""
    typer.echo(json.dumps(json_schema(), indent=2))


def _check_viewer(settings: GameSettings, storage: LocalStorage) -> None:
    """Stop unless the viewer step's files are what a run with these settings would give."""
    if cache.load_record(storage, "viewer") is None:
        _stop("the viewer step has not finished for this game; use `film run` first")
    if runner.status(pipeline.PIPELINE, settings, storage).get("viewer") is not State.DONE:
        _stop("the viewer step's files are out of date; use `film run` again")


def _viewer_file(storage: LocalStorage, name: str, what: str) -> Path:
    record = cache.load_record(storage, "viewer")
    if name not in record.outputs:
        _stop(f"the viewer step made no {what}; use `film run` again")
    return storage.path(f"viewer/{name}")


def _baseline(path: Path, *block: str) -> dict[str, float | None]:
    try:
        scores = json.loads(path.read_text())
        for name in block:
            scores = scores[name]
    except OSError as error:
        _stop(f"cannot read the baseline: {error.strerror}")
    except (ValueError, KeyError, TypeError):
        scores = None
    if not isinstance(scores, dict) or not scores:
        _stop(f"the baseline has no {'.'.join(block)}")
    return scores


def _truth(path: Path) -> pd.DataFrame:
    try:
        table = pd.read_csv(path) if path.suffix == ".csv" else pd.read_parquet(path)
    except (OSError, ValueError) as error:
        _stop(f"cannot read the truth file: {type(error).__name__}")
    missing = {"frame", "x1", "y1", "x2", "y2", "role", "num"} - set(table.columns)
    if missing:
        _stop(f"the truth file has no column {', '.join(sorted(missing))}")
    return table


def _print_scores(scores: dict[str, float]) -> None:
    for name, value in scores.items():
        typer.echo(f"{name:<14} {'n/a' if math.isnan(value) else f'{value:.4g}'}")


@app.command()
def score(
    settings_file: SettingsFile,
    baseline: Annotated[
        Path | None,
        typer.Option(
            metavar="FILE", help="Scores to do no worse than (JSON). With --truth, accuracy too."
        ),
    ] = None,
    truth: Annotated[
        Path | None, typer.Option(metavar="FILE", help="Boxes labelled by eye (parquet or CSV).")
    ] = None,
) -> None:
    """Score the first clip's viewer file. Exits 1 if anything is worse than the baseline."""
    settings = _load(settings_file)
    storage = LocalStorage.for_game(settings.game_id)
    if not settings.clips:
        _stop("the settings have no clip to score")
    _check_viewer(settings, storage)
    viewer = _viewer_file(storage, f"{settings.clips[0].id}.json", "file for the first clip")
    people = _viewer_file(storage, "people.parquet", "people.parquet") if truth else None
    expected = _baseline(baseline, "scores") if baseline else {}
    expected_accuracy = _baseline(baseline, "accuracy", "all") if baseline and truth else {}
    labelled = _truth(truth) if truth else None

    scores = scoring.score(json.loads(viewer.read_text()))
    accuracy = scoring.role_accuracy(pd.read_parquet(people), labelled) if truth else {}
    _print_scores(scores | accuracy)
    worse = scoring.compare(scores, expected)
    worse += scoring.compare(accuracy, expected_accuracy, tol=0)  # it must not drop at all
    for problem in worse:
        typer.echo(f"worse: {problem}")
    if worse:
        raise typer.Exit(EXIT_FAILED)
