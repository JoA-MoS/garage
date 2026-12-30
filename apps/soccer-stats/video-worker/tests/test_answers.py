"""Answers given on the page. Those of the command line are in test_group_steps and test_cli."""

import pytest
from fakes import settings

from film_core.settings import GameSettings
from video_worker.answers import AnswerError, changes
from video_worker.steps import Question

HALVES = {"halftime_s": 2070, "one_half": False, "us_defends_first": "left"}
FIELD = {
    "length_m": 70,
    "width_m": 45,
    "snap_lines": ["touchlines"],
    "marks": {"c_nl": {"x": 94, "y": 341}, "c_nr": {"x": 1906, "y": 341}},
}
GROUPS = {
    "proposal": "p2",
    "chain": ["p1", "p2"],
    "splits": [0],
    "groups": [{"id": id, "share": 0.3, "tracks": 5, "centre": [id, 0.5]} for id in range(3)],
    "missing": [0, 1, 2],
}


def question(kind) -> Question:
    path, details = {
        "name_groups": ("groups", GROUPS),
        "halves": ("halves", {"agreement": 0.5}),
        "field_marks": ("field", {"panorama": "pano-1"}),
    }.get(kind, ("us", {}))
    return Question(kind, "a", (), None, path, "", details)


def named(changed) -> dict:
    return {group["id"]: group["means"] for group in changed["groups"]}


GOOD = [
    ("name_groups", {"names": {"0": "us", "1": "them", "2": "mixed"}}),
    ("name_groups", {"names": {"0": "us", "2": None}}),
    ("name_groups", {"names": {"0": "us"}, "split": 1}),
    ("name_groups", {"split": 0, "names": None, "unsplit": None}),
    ("name_groups", {"unsplit": 0}),
    ("halves", HALVES),
    ("halves", {"one_half": True, "us_defends_first": "right"}),
    ("field_marks", FIELD),
]


@pytest.mark.parametrize(("kind", "answer"), GOOD)
@pytest.mark.parametrize("proposal", ["p1", "p2", "older", None])
def test_an_answer_includes_its_section_and_can_be_applied_twice(kind, answer, proposal):
    before = settings(
        groups=[{"id": 1, "means": "them"}, {"id": 2, "means": "official"}],
        group_splits=[0],
        groups_proposal=proposal,
    )
    asked = question(kind)
    first = changes(before, asked, answer)
    assert asked.settings_path in first
    after = GameSettings.model_validate(before.model_dump(mode="json") | first)
    assert changes(after, asked, answer) == first


def test_groups():
    changed = changes(settings(), question("name_groups"), {"names": {"0": "us", "1": None}})
    assert named(changed) == {0: "us", 1: None}
    assert (changed["group_splits"], changed["groups_proposal"]) == ([0], "p2")
    changed = changes(settings(), question("name_groups"), {"split": 1})
    assert changed["group_splits"] == [0, 1]


def test_halves():
    changed = changes(settings(), question("halves"), HALVES)
    assert changed == {"halves": HALVES}
    one = {"halftime_s": None, "one_half": True, "us_defends_first": "left"}
    assert changes(settings(), question("halves"), one) == {"halves": one}


def test_marks_belong_to_the_panorama_that_was_shown():
    given = FIELD | {"marks_panorama": "made up"}
    field = changes(settings(), question("field_marks"), given)["field"]
    assert field["marks_panorama"] == "pano-1"
    assert field["marks"]["c_nl"] == {"x": 94, "y": 341}
    assert (field["length_m"], field["snap_lines"]) == (70, ["touchlines"])


def test_new_marks_replace_all_old_ones_and_keep_the_rest_of_the_field():
    before = settings(field=FIELD | {"marks_panorama": "pano-0"})
    given = {"marks": {"spot": {"x": 1, "y": 2}}}
    field = changes(before, question("field_marks"), given)["field"]
    assert field["marks"] == {"spot": {"x": 1, "y": 2}}
    assert (field["length_m"], field["width_m"], field["marks_panorama"]) == (70, 45, "pano-1")


ANYTHING = [None, [], [1], "", "us", 0, 1.5, True, {}, {"": ""}, {"names": 1, "marks": 1}]
BAD = [
    *((kind, given) for kind in ("name_groups", "halves", "field_marks") for given in ANYTHING),
    ("something_new", {}),
    ("something_new", {"names": {"0": "us"}}),
    ("name_groups", {"names": {}}),
    ("name_groups", {"names": ["0=us"]}),
    ("name_groups", {"names": {"0": "referee"}}),
    ("name_groups", {"names": {"0": ["us"]}}),
    ("name_groups", {"names": {"0": {"us": {}}}}),
    ("name_groups", {"names": {"0": 5}}),
    ("name_groups", {"names": {"nought": "us"}}),
    ("name_groups", {"names": {"-1": "us"}}),
    ("name_groups", {"names": {"77": "us"}}),
    ("name_groups", {"names": {"0": "us", "00": "them"}}),
    ("name_groups", {"split": "1"}),
    ("name_groups", {"split": True}),
    ("name_groups", {"split": 1.5}),
    ("name_groups", {"split": [1]}),
    ("name_groups", {"split": 77}),
    ("name_groups", {"split": 1, "unsplit": 0}),
    ("name_groups", {"unsplit": 1}),
    ("halves", HALVES | {"halftime_s": "34:30"}),
    ("halves", HALVES | {"halftime_s": True}),
    ("halves", HALVES | {"halftime_s": -1}),
    ("halves", HALVES | {"halftime_s": 1e300}),
    ("halves", HALVES | {"halftime_s": float("inf")}),
    ("halves", HALVES | {"halftime_s": None}),
    ("halves", HALVES | {"one_half": True}),
    ("halves", HALVES | {"one_half": "yes"}),
    ("halves", HALVES | {"us_defends_first": None}),
    ("halves", HALVES | {"us_defends_first": ["left"]}),
    ("field_marks", FIELD | {"marks": {}}),
    ("field_marks", FIELD | {"marks": [1]}),
    ("field_marks", FIELD | {"marks": {"c_nl": 5}}),
    ("field_marks", FIELD | {"marks": {"c_nl": {"x": 1}}}),
    ("field_marks", FIELD | {"marks": {"somewhere": {"x": 1, "y": 1}}}),
    ("field_marks", FIELD | {"length_m": "long"}),
    ("field_marks", FIELD | {"length_m": None}),
    ("field_marks", FIELD | {"length_m": 7000}),
    ("field_marks", FIELD | {"length_m": 45, "width_m": 70}),
    ("field_marks", FIELD | {"snap_lines": None}),
    ("field_marks", FIELD | {"snap_lines": ["wiggly"]}),
    ("field_marks", FIELD | {"line_colour": "white"}),
    ("field_marks", FIELD | {"grass": "green"}),
]


@pytest.mark.parametrize(("kind", "answer"), BAD)
def test_whatever_else_somebody_sends_is_an_answer_error(kind, answer):
    with pytest.raises(AnswerError) as caught:
        changes(settings(), question(kind), answer)
    assert str(caught.value)


def test_the_error_says_what_to_correct():
    def problem(kind, answer):
        with pytest.raises(AnswerError) as caught:
            changes(settings(), question(kind), answer)
        return str(caught.value)

    assert "greater than its width" in problem("field_marks", FIELD | {"width_m": 80})
    assert "marks.c_nl.y: Field required" in problem(
        "field_marks", FIELD | {"marks": {"c_nl": {"x": 1}}}
    )
    assert "left or right" in problem("halves", {"halftime_s": 5})
