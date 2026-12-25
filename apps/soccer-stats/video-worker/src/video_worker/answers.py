"""Writing the coach's answers into the settings file."""

import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any, get_args

from film_core.settings import GameSettings, Means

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
