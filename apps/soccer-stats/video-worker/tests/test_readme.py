"""What the README says, against the code. And the names that tools/film-checks must know."""

import json
import re
import runpy
from pathlib import Path
from typing import get_args

import pytest

from film_core.field_fit import MIN_MARKS
from film_core.settings import MARKS, GameSettings, SnapLine
from video_worker.pipeline import PIPELINE
from video_worker.steps import RESERVED

WORKER = Path(__file__).parents[1]
README = (WORKER / "README.md").read_text(encoding="utf-8")
CHECK = WORKER.parents[2] / "tools" / "film-checks" / "check_private.py"
SMALL, FIELD = [json.loads(text) for text in re.findall(r"```json\n(.*?)```", README, re.DOTALL)]


def test_the_examples_are_valid_settings():
    GameSettings.model_validate(SMALL)
    field = GameSettings.model_validate(SMALL | FIELD).field
    assert len(field.marks) >= MIN_MARKS and field.marks_panorama and field.snap_lines


def test_every_mark_is_explained_as_in_the_code():
    rows = re.findall(r"^\| `(\w+)` +\| (.+?) +\|$", README, re.MULTILINE)
    assert {name: meaning for name, meaning in rows if name in MARKS} == MARKS


@pytest.mark.parametrize("kind", get_args(SnapLine))
def test_every_kind_of_line_is_named(kind):
    assert f"- `{kind}`: " in README


def test_no_output_of_the_pipeline_can_be_committed():
    blocked_paths = runpy.run_path(str(CHECK))["blocked_paths"]
    names = {name.replace("*", "0001") for step in PIPELINE for name in step.outputs}
    names |= {"done.json", "error.txt", "question.json"}
    assert set(blocked_paths(sorted(names))) == names


def test_a_clip_cannot_take_a_name_of_the_runner():
    clip = {"label": "First", "start_s": 0, "length_s": 60}
    for name in RESERVED:
        with pytest.raises(ValueError, match="keeps files of its own"):
            GameSettings.model_validate(SMALL | {"clips": [clip | {"id": Path(name).stem}]})
