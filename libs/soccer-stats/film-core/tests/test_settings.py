import json
import os
import subprocess
import sys

import pandas as pd
import pytest
from pydantic import ValidationError

from film_core import schema
from film_core.field_fit import MIN_MARKS
from film_core.settings import MARKS, GameSettings, json_schema, section_hash


def minimal() -> dict:
    return {
        "game_id": "2030-01-02-home-rivals",
        "sources": ["game.mp4"],
        "us": {"display_name": "Home"},
        "them": {"display_name": "Away"},
    }


def field(**changes) -> dict:
    return {"length_m": 70.0, "width_m": 45.0, "snap_lines": ["touchlines"]} | changes


def load(**changes) -> GameSettings:
    return GameSettings.model_validate(minimal() | changes)


def rejected(**changes) -> str:
    with pytest.raises(ValidationError) as caught:
        load(**changes)
    return str(caught.value)


def test_minimal_file_loads():
    s = GameSettings.model_validate_json(json.dumps(minimal()))
    assert s.schema_version == 1
    assert s.players_on_field == 9
    assert s.field is None
    assert s.groups == [] and s.group_splits == []
    assert s.halves.halftime_s is None and s.halves.us_defends_first is None
    assert not s.halves.one_half
    assert s.us.numbers == [] and s.clips == [] and s.tuning == {}


def test_one_half_and_a_half_time_exclude_each_other():
    assert load(halves={"one_half": True, "us_defends_first": "left"}).halves.one_half
    assert "one_half" in rejected(halves={"one_half": True, "halftime_s": 2000})


def test_unmarked_field_loads_with_default_boxes():
    f = load(field=field()).field
    assert f.marks == {} and f.line_colour is None
    yd = 0.9144
    assert f.boxes.model_dump() == pytest.approx(
        {
            "penalty_w": 36 * yd,
            "penalty_d": 14 * yd,
            "goal_area_w": 12 * yd,
            "goal_area_d": 5 * yd,
            "circle_r": 8 * yd,
            "goal_w": 18.5 * 0.3048,
        }
    )


@pytest.mark.parametrize(
    "changes",
    [
        {"colour": "red"},
        {"us": {"display_name": "Home", "names": []}},
        {"field": field(surface="grass")},
        {"field": field(marks={"spot": {"x": 1, "y": 2, "z": 3}})},
    ],
)
def test_unknown_key_is_rejected(changes):
    assert "Extra inputs" in rejected(**changes)


@pytest.mark.parametrize("game_id", ["../x", "Home", "a_b", "a/b", "", "ok\n"])
def test_bad_game_id_is_rejected(game_id):
    assert "game_id" in rejected(game_id=game_id)


@pytest.mark.parametrize(
    "name", ["a/b.mp4", "a\\b.mp4", "../a.mp4", "..", ".", "", " ", "\t", "C:x", "a\0.mp4"]
)
def test_source_must_be_a_plain_file_name(name):
    assert "sources" in rejected(sources=[name])


def test_dots_inside_a_file_name_are_fine():
    assert load(sources=["a..b.mp4"]).sources == ["a..b.mp4"]


def test_at_least_one_source():
    assert "sources" in rejected(sources=[])


def test_narrow_field_is_rejected_by_name():
    assert "width_m" in rejected(field=field(length_m=90, width_m=20))


@pytest.mark.parametrize(
    ("length", "width", "name"),
    [(39, 30, "length_m"), (121, 70, "length_m"), (110, 81, "width_m"), (50, 50, "width_m")],
)
def test_field_size_limits(length, width, name):
    assert name in rejected(field=field(length_m=length, width_m=width))


@pytest.mark.parametrize(("length", "width"), [(40, 25), (120, 80)])
def test_field_size_limits_are_inclusive(length, width):
    load(field=field(length_m=length, width_m=width))


def test_marks_take_known_points_only():
    s = load(field=field(marks={"c_nl": {"x": 1.5, "y": 2}, "gr_f": {"x": -3, "y": 4}}))
    assert s.field.marks["c_nl"].x == 1.5
    assert "pl_n" in rejected(field=field(marks={"pl_n": {"x": 1, "y": 2}}))
    assert "marks" in rejected(field=field(marks={"spot": "skip"}))
    assert "marks" in rejected(field=field(marks={"spot": {"x": float("nan"), "y": 2}}))


@pytest.mark.parametrize(
    "colour",
    [
        {"hue": [40, 20], "sat": [0, 9], "val": [0, 9]},
        {"hue": [0, 180], "sat": [0, 9], "val": [0, 9]},
        {"hue": [0, 9], "sat": [-1, 9], "val": [0, 9]},
        {"hue": [0, 9], "sat": [0, 9], "val": [0, 256]},
    ],
)
def test_line_colour_must_be_an_opencv_range(colour):
    assert "line_colour" in rejected(field=field(line_colour=colour))


def test_shirt_numbers():
    team = {"display_name": "Home", "numbers": [0, 7, 7, 99]}
    assert load(us=team).us.numbers == [0, 7, 7, 99]
    for bad in (-1, 100, 7.5, 7.0, "7", True):
        assert "numbers" in rejected(them=team | {"numbers": [bad]})


def test_group_left_unnamed_differs_from_no_answer():
    s = load(groups=[{"id": 2, "means": None}])
    assert [(g.id, g.means, g.active) for g in s.groups] == [(2, None, [])]
    assert "means" in rejected(groups=[{"id": 2}])
    assert "groups" in rejected(groups=[{"id": 2, "means": "us"}, {"id": 2, "means": None}])
    assert "active" in rejected(groups=[{"id": 2, "means": "us", "active": [[60, 30]]}])


def test_group_split_ids_are_not_negative():
    assert load(group_splits=[0, 3]).group_splits == [0, 3]
    assert "group_splits" in rejected(group_splits=[-1])


def test_group_answers_may_say_which_groups_they_are_for():
    assert load().groups_proposal is None
    assert load(groups_proposal="abc-1").groups_proposal == "abc-1"


def test_clips():
    clip = {"id": "first", "label": "First", "start_s": 0, "length_s": 60}
    assert load(clips=[clip]).clips[0].length_s == 60
    for bad in ({"id": "../x"}, {"start_s": -1}, {"length_s": 0}):
        assert "clips" in rejected(clips=[clip | bad])
    assert "clips" in rejected(clips=[clip, clip])


@pytest.mark.parametrize("id", ["done", "Done", "error", "question"])
def test_a_clip_may_not_be_called_like_the_pipelines_own_files(id):
    clip = {"id": id, "label": "First", "start_s": 0, "length_s": 60}
    assert "keeps files of its own" in rejected(clips=[clip])
    assert load(clips=[clip | {"id": f"{id}-1"}]).clips[0].id == f"{id}-1"


def test_json_schema_explains_the_marks():
    told = json_schema()["$defs"]["FieldSettings"]["properties"]["marks"]["description"]
    for name, meaning in MARKS.items():
        assert f"{name}: {meaning}" in told
    assert "near" in told and "far" in told
    assert f"at least {MIN_MARKS}" in told


def test_json_schema_explains_group_answers():
    s = json_schema()
    assert s["additionalProperties"] is False
    assert "not answered" in s["properties"]["groups"]["description"]
    assert "split" in s["properties"]["group_splits"]["description"]
    assert "unnamed" in s["$defs"]["ColourGroup"]["properties"]["means"]["description"]
    json.dumps(s)


def test_section_hash_follows_only_the_named_sections():
    before = load(field=field(), groups=[{"id": 0, "means": "us"}])
    after = load(field=field(), groups=[{"id": 0, "means": "them"}])
    assert section_hash(before, ["groups"]) != section_hash(after, ["groups"])
    assert section_hash(before, ["field"]) == section_hash(after, ["field"])
    assert section_hash(before, ["field", "groups"]) == section_hash(before, ["groups", "field"])


def test_section_hash_rejects_unknown_section():
    with pytest.raises(ValueError, match="feild"):
        section_hash(load(), ["groups", "feild"])


def test_section_hash_is_the_same_in_another_process(tmp_path):
    marks = {"spot": {"x": 1, "y": 2}, "h_n": {"x": 3, "y": 4}}
    data = minimal() | {"field": field(marks=marks), "tuning": {"a": 1, "b": 2}}
    swapped = dict(reversed(data.items())) | {
        "field": dict(reversed(field(marks=dict(reversed(marks.items()))).items())),
        "tuning": {"b": 2, "a": 1},
    }
    path = tmp_path / "settings.json"
    path.write_text(json.dumps(swapped))
    code = (
        "import pathlib, sys\n"
        "from film_core.settings import GameSettings, section_hash\n"
        "s = GameSettings.model_validate_json(pathlib.Path(sys.argv[1]).read_text())\n"
        "print(section_hash(s, ['field', 'tuning']))\n"
    )
    here = section_hash(GameSettings.model_validate(data), ["field", "tuning"])
    for seed in ("1", "2"):
        out = subprocess.run(
            [sys.executable, "-c", code, str(path)],
            env=os.environ | {"PYTHONHASHSEED": seed},
            capture_output=True,
            text=True,
            check=True,
        )
        assert out.stdout.strip() == here


def test_every_box_has_an_int64_id():
    assert schema.DET == "det"
    assert schema.PEOPLE[schema.DET] == "int64"
    assert schema.PLACED.items() >= schema.PEOPLE.items()
    assert schema.DET in schema.READS


def test_a_read_may_have_no_accepted_number():
    num = pd.Series([None, 25], dtype=schema.READS["num"])
    assert num.isna().tolist() == [True, False]
    assert num[1] == 25


def test_ball_candidates_have_no_box_id():
    assert schema.DET not in schema.BALL_CANDIDATES
