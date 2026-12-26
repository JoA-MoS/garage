"""What the steps ask the coach. Every question has the same four parts."""

import shutil
from pathlib import Path
from typing import Any, get_args

from film_core.halves import HalvesGuess
from film_core.settings import MARKS, MARKS_HELP, FieldSettings, MarkName
from video_worker.answers import CHOICES
from video_worker.steps import NeedsInput, Question, StepContext

# Corners and the ends of the halfway line first: they fix the camera best.
MARK_ORDER: tuple[str, ...] = get_args(MarkName)


def question(
    ctx: StepContext,
    kind: str,
    message: str,
    picture: Path | None,
    details: dict[str, Any],
    answer: str,
    proposed: Any = None,
) -> NeedsInput:
    """The exception to raise. `answer` is the settings section the answer goes into.

    `message` is shown to people and, like a StepError's, never quotes the settings. `details` is
    JSON-ready and depends on `kind`.
    """
    pictures = ()
    if picture is not None:
        shutil.copyfile(picture, ctx.question_picture(picture.name))
        pictures = (picture.name,)
    return NeedsInput(Question(kind, "", pictures, proposed, answer, message, details))


def field_marks(
    ctx: StepContext, message: str, picture: Path, field: FieldSettings | None, panorama_id: str
) -> NeedsInput:
    """Asks for clicks on the panorama. All pictures given here have the panorama's pixels.

    The answer is field.marks, with field.marks_panorama set to the id in the details.
    """
    usable = field.marks if field and field.marks_panorama == panorama_id else {}
    details = {
        "panorama": panorama_id,
        "marks": list(MARK_ORDER),
        "meanings": MARKS,
        "help": f"{MARKS_HELP}.",
        "missing": [name for name in MARK_ORDER if name not in usable],
    }
    return question(ctx, "field_marks", message, picture, details, "field")


def group_names(
    ctx: StepContext,
    message: str,
    picture: Path,
    about: dict[str, Any],
    names: dict[int, str | None],
) -> NeedsInput:
    """Asks what each colour group on the sheet means. `about` is what groups.json holds.

    `names` are offered: those already given, or likely ones if the groups have changed.

    The answer is groups, with groups_proposal set to the proposal in the details; `film answer`
    writes both.
    """
    proposed = {str(id): means for id, means in names.items()}
    details = about | {"choices": list(CHOICES)}
    return question(ctx, "name_groups", message, picture, details, "groups", proposed)


def halves(ctx: StepContext, guess: HalvesGuess) -> NeedsInput:
    """Asks when half-time was and which end we defended before it; the guess is offered.

    The answer is halves.
    """
    message = (
        "Say when half-time was and which end we defended first, as in "
        "`film answer SETTINGS halves 34:30 left`; use none if only one half was filmed"
    )
    proposed = {
        "halftime_s": guess.halftime_s,
        "one_half": guess.halftime_s is None and guess.us_defends_first is not None,
        "us_defends_first": guess.us_defends_first,
    }
    return question(
        ctx, "halves", message, None, {"agreement": guess.agreement}, "halves", proposed
    )
