"""Writing the coach's answers into the settings file."""

import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any, get_args

from pydantic import ValidationError

from film_core.settings import FieldSettings, GameSettings, Means
from video_worker.execute import validation_problems
from video_worker.steps import Question

NO_MEANING = ("mixed", "unknown")  # both leave a group without a side
CHOICES = (*get_args(Means), *NO_MEANING)


class AnswerError(ValueError):
    """The answer cannot be used. Nothing was changed."""


def parse_names(items: list[str]) -> dict[int, str | None]:
    """`["0=us", "3=mixed"]` as {0: "us", 3: None}."""
    names: dict[int, str | None] = {}
    for item in items:
        id, _, means = item.partition("=")
        if not re.fullmatch(r"[0-9]{1,6}", id) or not means:
            raise AnswerError(f"'{item}' is not GROUP=MEANING, such as 0=us")
        if means not in CHOICES:
            raise AnswerError(f"'{means}' is not one of {', '.join(CHOICES)}")
        if int(id) in names:
            raise AnswerError(f"group {int(id)} is named twice")
        names[int(id)] = None if means in NO_MEANING else means
    return names


def answer_groups(
    settings: GameSettings,
    asked: dict[str, Any],
    names: dict[int, str | None],
    split: int | None = None,
    unsplit: int | None = None,
) -> dict[str, Any]:
    """The settings to change. `asked` describes the groups the coach saw, from the groups step.

    Earlier names stay if they were given for the same groups, and are dropped if not. Splitting
    a group, or undoing that, drops the names of its parts and leaves the others.
    """
    if not names and split is None and unsplit is None:
        raise AnswerError("give names such as 0=us, or a group to split")
    if split is not None and unsplit is not None:
        raise AnswerError("split or undo a split, one at a time")
    seen = {group["id"]: group for group in asked["groups"]}
    changed = {id for id in (split, unsplit) if id is not None}
    for id in [*names, *changed]:
        if id not in seen:
            raise AnswerError(f"there is no group {id}; the groups are {', '.join(map(str, seen))}")
    current = settings.groups_proposal in asked["chain"]
    splits = list(asked["splits"])
    if current and settings.group_splits != splits:
        raise AnswerError("a split was changed since this picture was made; use `film run` first")
    proposal = asked["proposal"]
    if split is not None:
        if seen[split]["tracks"] < 2:
            raise AnswerError(f"group {split} is a single track and cannot be split")
        splits.append(split)  # the step finds out who goes where, and drops the old name
    if unsplit is not None:
        if unsplit not in splits:
            raise AnswerError(f"group {unsplit} was not split")
        if splits[-1] != unsplit:
            raise AnswerError(f"undo the split of group {splits[-1]} first")
        splits.pop()
        proposal = asked["chain"][-2]
        changed.add(max(seen))  # the part that split made
    if changed & names.keys():
        raise AnswerError(
            f"group {min(changed & names.keys())} cannot be named and changed at once"
        )
    kept = settings.groups if current else []
    groups = {group.id: group.model_dump(mode="json") for group in kept if group.id not in changed}
    for id, means in names.items():
        new = {"id": id, "active": []} | groups.get(id, {})
        groups[id] = new | {"means": means, "centre": seen[id]["centre"]}
    return {
        "groups": [groups[id] for id in sorted(groups)],
        "group_splits": splits,
        "groups_proposal": proposal,
    }


def answer_halves(words: list[str]) -> dict[str, Any]:
    """The settings to change for `["34:30", "left"]`: half-time, and the end we defended first."""
    if len(words) != 2:
        raise AnswerError("give half-time and the end we defended first, such as 34:30 left")
    time, end = words
    if end not in ("left", "right"):
        raise AnswerError(f"'{end}' is not left or right")
    seconds = None
    if time != "none":
        found = re.fullmatch(
            r"(?:([0-9]{1,4}):(?=[0-5][0-9](?:$|\.)))?([0-9]{1,6}(?:\.[0-9]+)?)", time
        )
        if not found:
            raise AnswerError(f"'{time}' is not a time such as 34:30, seconds, or none")
        seconds = 60 * int(found[1] or 0) + float(found[2])
    one_half = seconds is None
    return {"halves": {"halftime_s": seconds, "one_half": one_half, "us_defends_first": end}}


def changes(settings: GameSettings, question: Question, answer: Any) -> dict[str, Any]:
    """The settings to change for an answer given on the page; always with the question's section.

    Raises AnswerError, whatever the answer is. The same answer again gives the same settings.
    The answers, by the kind of question:

    - name_groups: `{"names": {"0": "us", "3": "mixed"}, "split": 2}`, or "unsplit" for "split".
      Each part can be left out. In names, null is the same as "mixed".
    - halves: `{"halftime_s": 2070, "one_half": false, "us_defends_first": "left"}`
    - field_marks: `{"length_m": 70, "width_m": 45, "snap_lines": ["touchlines"], "marks":
      {"c_nl": {"x": 94, "y": 341}}}`, and whatever else the section `field` holds. All the marks;
      any other part that is left out stays as it is.
    """
    use = {"name_groups": _names, "halves": _halves, "field_marks": _field}.get(question.kind)
    if use is None:
        raise AnswerError("this kind of question cannot be answered here")
    if not isinstance(answer, dict):
        raise AnswerError("the answer is empty or not complete")
    return use(settings, question.details, answer)


def _names(settings: GameSettings, asked: dict[str, Any], answer: dict) -> dict[str, Any]:
    names, split, unsplit = (answer.get(key) for key in ("names", "split", "unsplit"))
    if not isinstance(names, dict | None):
        raise AnswerError("the names of the groups cannot be read")
    if any(type(group) not in (int, type(None)) for group in (split, unsplit)):
        raise AnswerError("the group to split is not a number")
    if not names and split is None and unsplit is None:
        raise AnswerError("say who wears the colours of a group, or choose a group to split")
    items = [f"{id}={'mixed' if means is None else means}" for id, means in (names or {}).items()]
    # As they were when it was asked: they differ only if this answer was already applied
    before = settings.model_copy(update={"group_splits": list(asked["splits"])})
    return answer_groups(before, asked, parse_names(items), split, unsplit)


def _halves(settings: GameSettings, asked: dict[str, Any], answer: dict) -> dict[str, Any]:
    time, one_half = answer.get("halftime_s"), answer.get("one_half") or False
    if type(one_half) is not bool or type(time) not in (int, float, type(None)):
        raise AnswerError("the time of half-time is not a number of seconds")
    if one_half and time is not None:
        raise AnswerError("there is no half-time if only one half was filmed")
    if not one_half and time is None:
        raise AnswerError("say when half-time was, or that only one half was filmed")
    end = answer.get("us_defends_first")
    if end is None:
        raise AnswerError("say which end we defended first, left or right")
    return answer_halves(["none" if time is None else str(time), end])


def _field(settings: GameSettings, asked: dict[str, Any], answer: dict) -> dict[str, Any]:
    if not isinstance(answer.get("marks"), dict) or not answer["marks"]:
        raise AnswerError("mark the field's points on the picture")
    now = settings.field.model_dump(mode="json") if settings.field else {"snap_lines": []}
    given = now | answer | {"marks_panorama": asked["panorama"]}
    length, width = given.get("length_m"), given.get("width_m")
    if any(type(size) not in (int, float) for size in (length, width)):
        raise AnswerError("enter the field's length and width in metres")
    if length <= width:
        raise AnswerError("the field's length must be greater than its width")
    try:
        field = FieldSettings.model_validate(given)
    except ValidationError as error:
        raise AnswerError("; ".join(validation_problems(error))) from None
    return {"field": field.model_dump(mode="json")}


def save(path: Path, changes: dict[str, Any]) -> None:
    """Change these sections of a settings file and keep the rest, whole or not at all."""
    path = path.resolve()  # a link stays a link
    data = json.loads(path.read_text(encoding="utf-8")) | changes
    GameSettings.model_validate(data)
    text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    fd, unfinished = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with open(fd, "w", encoding="utf-8") as file:
            file.write(text)
            file.flush()
            os.fsync(file.fileno())
        os.chmod(unfinished, path.stat().st_mode & 0o777)
        os.replace(unfinished, path)
    except BaseException:
        os.unlink(unfinished)
        raise
