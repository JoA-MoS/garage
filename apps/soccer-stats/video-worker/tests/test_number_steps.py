"""The steps that read and score shirt numbers, with a made-up model and game."""

import sys
import types

import numpy as np
import pandas as pd
import pytest
from fakes import go, settings, step

from film_core.schema import DIGIT_SCORES, DIGITS, PEOPLE, READS
from film_vision.media import MediaError
from film_vision.number_reader import NumberReaderError
from video_worker import pipeline
from video_worker.pipeline import PIPELINE, READ_NUMBERS, SCORE_NUMBERS
from video_worker.steps import State

GPU_PACKAGES = ("torch", "timm", "pytorch_lightning")


def save(table, name):
    return lambda ctx: table.to_parquet(ctx.output(name))


@pytest.fixture
def gpu_packages(monkeypatch):
    for name in GPU_PACKAGES:
        monkeypatch.setitem(sys.modules, name, types.ModuleType(name))


def digits(tracks):
    """`tracks`: the number on each one, read clearly on both of its two boxes."""
    rows = []
    for track, number in enumerate(tracks):
        p = np.zeros((3, 11))
        for i in range(3):
            p[i, int(str(number)[i]) if i < len(str(number)) else 10] = 1
        rows += [(2 * track + i, track, crop, *p.ravel()) for i in (0, 1) for crop in (0, 1)]
    return pd.DataFrame(rows, columns=["det", "track_id", "crop", *DIGIT_SCORES]).astype(DIGITS)


def before():
    people = pd.DataFrame(np.zeros((1, len(PEOPLE))), columns=list(PEOPLE)).astype(PEOPLE)
    return [
        step("prepare", outputs=("video.mp4",), run=lambda c: c.output("video.mp4").touch()),
        step("people", outputs=("people.parquet",), run=save(people, "people.parquet")),
    ]


def test_they_are_in_the_pipeline_and_reading_knows_nothing_about_teams():
    assert READ_NUMBERS in PIPELINE and SCORE_NUMBERS in PIPELINE
    assert (READ_NUMBERS.needs, READ_NUMBERS.settings) == (("prepare", "people"), ())
    assert (READ_NUMBERS.resource, SCORE_NUMBERS.resource) == ("gpu", "cpu")


def test_reading_writes_the_digits(storage, monkeypatch, gpu_packages):
    def read_digits(video, people, workers, on_progress):
        assert video.name == "video.mp4" and len(people) == 1
        on_progress(1, 1)
        return digits([25, 31])

    monkeypatch.setattr(pipeline, "read_digits", read_digits)
    result, _ = go([*before(), READ_NUMBERS], storage)
    assert result.states["read_numbers"] == State.DONE, result.errors
    found = pd.read_parquet(storage.path("read_numbers/digits.parquet"))
    pd.testing.assert_frame_equal(found, digits([25, 31]))
    assert result.records["read_numbers"].measurements == {"boxes": 4, "tracks": 2}


@pytest.mark.parametrize("problem", [NumberReaderError("no card"), MediaError("no card")])
def test_known_problems_are_explained(storage, monkeypatch, gpu_packages, problem):
    def read_digits(*_, **__):
        raise problem

    monkeypatch.setattr(pipeline, "read_digits", read_digits)
    assert go([*before(), READ_NUMBERS], storage)[0].errors["read_numbers"] == "StepError: no card"


@pytest.mark.parametrize("missing", GPU_PACKAGES)
def test_missing_gpu_packages_are_explained(storage, monkeypatch, gpu_packages, missing):
    monkeypatch.setitem(sys.modules, missing, None)
    result, _ = go([*before(), READ_NUMBERS], storage)
    assert "gpu dependency group" in result.errors["read_numbers"]


def score(storage, tracks, sides, us=(), them=(), frames=None):
    """The number of the first box of each track. Every track was cut between its two boxes."""
    table = digits(tracks)
    n = 2 * len(tracks)
    dets = np.arange(n)
    roles = pd.DataFrame(
        {
            "det": dets,
            "track_id": dets + 50,
            "role": np.repeat(sides, 2),
            "frame": dets * 300 if frames is None else np.repeat(frames, 2),
            "X": np.repeat(np.arange(len(tracks)) * 10.0, 2),
            "Y": 0.0,
            "lost": False,
        }
    )
    using = settings(
        us={"display_name": "Zebras", "numbers": list(us)},
        them={"display_name": "Yaks", "numbers": list(them)},
    )
    steps = [
        step("read_numbers", outputs=("digits.parquet",), run=save(table, "digits.parquet")),
        step("halves", outputs=("roles.parquet",), run=save(roles, "roles.parquet")),
        SCORE_NUMBERS,
    ]
    result, seen = go(steps, storage, using)
    assert result.states["score_numbers"] in (State.DONE, State.REUSED), result.errors
    reads = pd.read_parquet(storage.path("score_numbers/reads.parquet"))
    assert dict(reads.dtypes.astype(str)) == READS
    assert reads.det.tolist() == dets.tolist()
    return (
        [None if pd.isna(n) else n for n in reads.num[::2]],
        result.records["score_numbers"],
        seen,
    )


def test_each_team_has_its_own_numbers(storage):
    tracks, sides = [25, 28, 25, 28, 25], ["us", "us_gk", "them", "them_gk", "official"]
    found, record, _ = score(storage, tracks, sides, us=[25, 25], them=[28])
    assert found == [25, None, None, 28, None]
    assert record.warnings == []
    assert record.measurements == {
        "us": 2, "us_typed": 1, "us_found": 0, "them": 2, "them_typed": 1, "them_found": 0,
    }  # fmt: skip
    # Only the scoring is repeated for another list.
    found, _, seen = score(storage, tracks, sides, us=[28], them=[28])
    assert found == [None, 28, None, 28, None] and seen.started() == ["score_numbers"]


def test_unknown_opponents_get_the_numbers_seen_on_several_tracks(storage):
    # The 9 is read on two players at the same moment. The lone 2 would become 21 with a list.
    tracks, sides = [21, 21, 21, 9, 9, 9, 9, 2, 28], ["them"] * 8 + ["us"]
    frames = [0, 1000, 2000, 3000, 3001, 4000, 4001, 5000, 0]
    found, record, _ = score(storage, tracks, sides, us=[28], frames=frames)
    assert found == [21, 21, 21, None, None, None, None, None, 28]
    assert record.warnings == [
        (
            "The opponents' list of numbers is empty. Read on the film and used: 21. Also read, but "
            "not sure: 9. Enter the numbers they wear, and more of them can be shown"
        )
    ]
    assert (record.measurements["them_typed"], record.measurements["them_found"]) == (0, 1)


def test_our_own_empty_list_is_treated_the_same(storage):
    found, record, _ = score(storage, [21, 34, 34, 34], ["us"] * 4, them=[50])
    assert found == [None, 34, 34, 34]
    assert record.warnings == [
        (
            "Our list of numbers is empty. Read on the film and used: 34. Enter the numbers we "
            "wear, and more of them can be shown"
        )
    ]


def test_an_empty_list_without_any_sure_number_says_so(storage):
    found, record, _ = score(storage, [21, 34], ["them"] * 2, us=[50])
    assert found == [None, None]
    assert record.warnings == [
        (
            "The opponents' list of numbers is empty, and no number was read often enough to be "
            "sure. Enter the numbers they wear, and they can be shown"
        )
    ]


def test_a_number_missing_from_a_list_is_reported_without_showing_the_list(storage):
    found, record, _ = score(storage, [33, 33, 33, 45], ["us"] * 4, us=[45, 46], them=[50])
    assert found == [None, None, None, 45]
    assert record.warnings == [
        (
            "Read on the film on several of our players' tracks, but not on our list: 33. No player "
            "is shown with it. Add it to the list if somebody wears it"
        )
    ]


def test_a_1_on_a_list_is_explained(storage):
    _, record, _ = score(storage, [45], ["us"], us=[1, 45], them=[1])
    assert record.warnings == [
        "A player with the number 1 is never shown with it: an arm or a sash looks the same"
    ]
