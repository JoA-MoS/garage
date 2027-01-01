import json

import pytest
from fakes import step

from video_worker.steps import in_order, manifest


def test_cycle_or_unknown_need_is_an_error():
    with pytest.raises(ValueError, match="circle.*a.*b"):
        in_order([step("a", ["b"]), step("b", ["a"]), step("c")])
    with pytest.raises(ValueError, match="nowhere"):
        in_order([step("a", ["nowhere"])])


def test_steps_are_put_after_what_they_need():
    steps = [step("c", ["b"]), step("b", ["a"]), step("x"), step("a")]
    assert [s.id for s in in_order(steps)] == ["x", "a", "b", "c"]


def test_until_keeps_a_step_and_what_it_needs():
    steps = [step("a"), step("b", ["a"]), step("c", ["b"]), step("x")]
    assert [s.id for s in in_order(steps, until="b")] == ["a", "b"]
    with pytest.raises(ValueError, match="nope"):
        in_order(steps, until="nope")


@pytest.mark.parametrize(
    "steps",
    [
        [step("a"), step("a")],
        [step("A b")],
        [step("../a")],
        [step("a", outputs=())],
        [step("a", outputs=("x.txt", "x.txt"))],
        [step("a", outputs=("sub/x.txt",))],
        [step("a", outputs=("done.json",))],
        [step("a", outputs=("*",))],
        [step("a", outputs=("question",))],
        [step("a", outputs=(".x",))],
        [step("a", settings=("feild",))],
        [step("a", resource="tpu")],
    ],
)
def test_badly_declared_steps_are_refused(steps):
    with pytest.raises(ValueError):
        in_order(steps)


def test_manifest_is_plain_json():
    got = manifest([step("a", settings=("field",), resource="gpu", version=3), step("b", ["a"])])
    assert json.loads(json.dumps(got)) == got
    assert got["steps"][0] == {
        "id": "a",
        "label": "A",
        "description": "Makes a.",
        "needs": [],
        "outputs": ["out.txt"],
        "pictures": [],
        "settings": ["field"],
        "resource": "gpu",
        "version": 3,
    }
    assert [s["id"] for s in got["steps"]] == ["a", "b"]


def test_manifest_names_the_outputs_that_are_pictures():
    got = manifest([step("a", outputs=("out.txt", "a.jpg"), pictures=("a.jpg",))])
    assert got["steps"][0]["pictures"] == ["a.jpg"]


def test_a_picture_that_is_no_output_is_refused():
    with pytest.raises(ValueError, match="a.jpg"):
        in_order([step("a", pictures=("a.jpg",))])
