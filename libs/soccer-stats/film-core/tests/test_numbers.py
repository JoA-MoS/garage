"""Shirt numbers from made-up digit scores."""

import numpy as np
import pandas as pd
import pytest

from film_core.numbers import (
    clear_numbers,
    number_evidence,
    person_for,
    score_numbers,
    shown_numbers,
)
from film_core.schema import DIGIT_SCORES, READS

END = 10


def scores(*texts):
    """Scores of one picture: each text gets its share, spread evenly over what is left over."""
    p = np.zeros((3, 11))
    for text, share in texts:
        for i in range(3):
            p[i, int(text[i]) if i < len(text) else END] += share
    return p + (1 - p.sum(axis=1, keepdims=True)) / 11


def digits(*boxes):
    """`boxes`: the scores of the wide and the narrow picture of each box."""
    rows = [
        (det, det, crop, *p.ravel()) for det, box in enumerate(boxes) for crop, p in enumerate(box)
    ]
    return pd.DataFrame(rows, columns=["det", "track_id", "crop", *DIGIT_SCORES])


def judged(*boxes, side="us", us=(), them=(), tracks=None, frames=None, X=0.0):
    """Every box is on a track of its own and far from the others in time, if not said."""
    n = len(boxes)
    table = digits(*boxes)
    if tracks is not None:
        table["track_id"] = np.repeat(tracks, 2)
    roles = pd.DataFrame(
        {
            "det": range(n),
            "role": [side] * n if isinstance(side, str) else side,
            "frame": np.arange(n) * 300 if frames is None else frames,
            "X": X,
            "Y": 0.0,
            "lost": False,
        }
    )
    return score_numbers(table, roles, {"us": list(us), "them": list(them)})


def score(*boxes, **options):
    return judged(*boxes, **options)[0]


def nums(*boxes, **options):
    return [None if pd.isna(num) else num for num in score(*boxes, **options).num]


def both(*texts):
    return scores(*texts), scores(*texts)


def clear(*boxes):
    return [None if pd.isna(num) else num for num in clear_numbers(digits(*boxes)).num]


def worn(number, tracks=3, reads=2):
    """Boxes on which the number is read clearly, and their tracks."""
    return [both((str(number), 0.98))] * (tracks * reads), list(np.repeat(range(tracks), reads))


def test_a_clear_number_is_read():
    found = score(both(("25", 0.98)), us=[25, 31])
    assert dict(found.dtypes.astype(str)) == READS
    assert found.loc[0, ["side", "text", "num"]].tolist() == ["us", "25", 25]
    assert found.conf[0] == pytest.approx(0.98**3, abs=0.02)


def test_a_lone_digit_is_shared_between_the_numbers_it_fits():
    lone = both(("3", 0.97))
    assert nums(lone, us=[31, 33, 45]) == [None]
    assert nums(both(("5", 0.97)), us=[25, 31]) == [25]
    assert nums(lone, us=[3, 45]) == [3]


def test_numbers_off_a_known_list_are_dropped():
    assert nums(both(("28", 0.98)), us=[25, 31]) == [None]


def test_a_list_fills_in_an_unclear_number_only_if_both_pictures_agree():
    unclear = scores(("25", 0.85))
    assert nums((unclear, unclear), us=[25, 31]) == [25]
    blurred, other = scores(("25", 0.82)), scores(("31", 0.82))
    assert nums((blurred, other), us=[25, 31]) == [None]


def test_a_lone_1_is_always_dropped():
    one = both(("1", 0.99))
    assert clear(one) == [None]
    assert nums(one, us=[1, 25]) == [None]


def test_a_lone_1_never_becomes_a_listed_number():
    # The only listed number with a 1, so nothing else would claim it.
    assert nums(both(("1", 0.7)), both(("1", 0.99)), us=[21, 34]) == [None, None]


def test_the_pictures_agree_or_the_wide_one_is_sure():
    unsure, sure, other = scores(("25", 0.8)), scores(("25", 0.99)), scores(("31", 0.8))
    assert clear((unsure, unsure), (unsure, other), (sure, other)) == [25, None, 25]
    faint = scores(("25", 0.6))
    assert clear((faint, faint)) == [None]  # agree, but both are guesses


def test_three_digits_or_none_are_no_number():
    assert clear(both(("251", 0.99)), both(("", 0.99))) == [None, None]
    assert clear_numbers(digits(both(("", 0.99)))).loc[0, ["text", "conf"]].tolist() == ["", 0]


def test_each_side_has_its_own_list_and_keepers_share_it():
    sides = ["us", "us_gk", "them", "them_gk", "official", "none", "uncertain"]
    found = score(*[both(("25", 0.98))] * 7, side=sides, us=[25], them=[31])
    assert found.side.tolist() == sides
    assert [None if pd.isna(n) else n for n in found.num] == [25, 25] + [None] * 5
    assert found.text.tolist() == ["25"] * 7


def test_a_box_without_a_role_gets_no_number():
    roles = pd.DataFrame(
        {"det": [5], "role": ["us"], "frame": 0, "X": 0.0, "Y": 0.0, "lost": False}
    )
    found, _ = score_numbers(digits(both(("25", 0.98))), roles, {"us": [25]})
    assert found.side.tolist() == ["none"] and found.num.isna().all()


@pytest.mark.parametrize("team", ["us", "them"])
def test_an_empty_list_keeps_numbers_seen_on_three_tracks_and_fills_nothing(team):
    boxes, tracks = worn(28)
    unclear = scores(("28", 0.80)), scores(("28", 0.62))
    assert nums(unclear, side=team, **{team: [28]}) == [28]  # with a list
    twice, others = worn(34, tracks=2)
    found, about = judged(
        *boxes, unclear, both(("8", 0.97)), *twice,
        side=team, tracks=[*tracks, 10, 11, *(t + 20 for t in others)],
    )  # fmt: skip
    assert found.num.dropna().tolist() == [28] * 6
    assert (about[team].typed, about[team].used) == (False, [28])


def test_nothing_is_kept_if_no_number_is_sure():
    boxes, tracks = worn(28, tracks=2)
    found, about = judged(*boxes, tracks=tracks)
    assert found.num.isna().all() and about["us"].used == []


def crest(number, X=(0.0, 20.0)):
    """A number read on two players at once, again and again, as a crest is."""
    boxes = [both((str(number), 0.98))] * 12
    tracks = [i // 2 for i in range(12)]
    # Tracks 0 and 1 are seen at the same time, so are 2 and 3, and 4 and 5.
    frames = [600 * (i // 4) + 3 * (i % 2) for i in range(12)]
    return boxes, {"tracks": tracks, "frames": frames, "X": [X[(i // 2) % 2] for i in range(12)]}


def test_a_number_in_two_places_at_once_is_not_a_shirt():
    boxes, places = crest(9)
    found, about = judged(*boxes, side="them", **places)
    assert found.num.isna().all()
    assert (about["them"].used, about["them"].unsure) == ([], [9])
    # Two boxes on one player, or on two pieces of one track, are one place.
    boxes, places = crest(9, X=(0.0, 2.0))
    assert judged(*boxes, side="them", **places)[1]["them"].used == [9]
    # Each team has its own shirts.
    boxes, places = crest(9)
    sides = ["us" if i % 4 < 2 else "them" for i in range(12)]
    about = judged(*boxes, side=sides, **places)[1]
    assert about["us"].used == about["them"].used == [9]


def test_reads_without_a_known_place_count_as_two_places():
    boxes, places = crest(9)
    places["X"] = np.nan
    assert judged(*boxes, side="them", **places)[1]["them"].used == []


def test_a_crest_does_not_fill_a_listed_number():
    boxes, places = crest(9)
    real = both(("29", 0.98))
    places = {
        "tracks": [*places["tracks"], 50],
        "frames": [*places["frames"], 9000],
        "X": [*places["X"], 0.0],
    }
    found, about = judged(*boxes, real, side="them", them=[29, 34], **places)
    assert [None if pd.isna(n) else n for n in found.num] == [None] * 12 + [29]
    assert about["them"].unlisted == []


def test_a_worn_number_that_is_not_listed_is_reported_and_is_nobody_else():
    boxes, tracks = worn(33)
    blurred = both(("33", 0.6), ("37", 0.3))
    found, about = judged(*boxes, blurred, us=[37, 45], tracks=[*tracks, 9])
    assert found.num.isna().all()
    assert (about["us"].typed, about["us"].unlisted) == (True, [33])
    assert judged(*boxes, blurred, us=[33, 37, 45], tracks=[*tracks, 9])[1]["us"].unlisted == []


def test_the_evidence_for_a_number():
    _, places = crest(9)
    table = pd.DataFrame({"team": "them", "num": 9, "Y": 0.0} | places, index=range(12))
    table = table.rename(columns={"tracks": "track_id", "frames": "frame"})
    found = number_evidence(table).loc[("them", 9)]
    assert (found.reads, found.tracks, found.elsewhere) == (12, 6, 1)
    table["frame"] = np.arange(12) * 31  # just over a second apart
    assert number_evidence(table).loc[("them", 9)].elsewhere == 0
    assert number_evidence(table[:0]).empty


def test_a_number_two_players_have_is_shown_but_is_nobody():
    assert nums(both(("25", 0.98)), both(("5", 0.97)), us=[25, 25, 31]) == [25, 25]
    roster = [(25, "Zig"), (25, "Zag"), (31, "Zog")]
    assert person_for(25, roster) is None
    assert person_for(31, roster) == "Zog"
    assert person_for(99, roster) is None and person_for(None, roster) is None


def test_one_picture_of_a_box_is_an_error():
    table = digits(both(("25", 0.98)))
    with pytest.raises(ValueError, match="two pictures"):
        clear_numbers(table[:1])


def test_nobody_gives_an_empty_table():
    assert dict(score().dtypes.astype(str)) == READS


def stretches(*rows):
    """`rows`: (player, first second, last second, side, numbers read). A box every frame."""
    boxes, found, det = [], [], 0
    for frag, (player, start, end, side, numbers) in enumerate(rows):
        frames = np.arange(int(start * 30), int(end * 30))
        dets = det + np.arange(len(frames))
        boxes.append(
            pd.DataFrame({"det": dets, "frame": frames}).assign(
                track_id=player, frag_id=frag, role=side
            )
        )
        found += zip(dets[: len(numbers)], numbers, strict=True)
        det += len(frames)
    table = pd.DataFrame(found, columns=["det", "num"]).astype({"det": "int64", "num": "Int64"})
    return pd.concat(boxes, ignore_index=True), table


def shown(*rows):
    found = shown_numbers(*stretches(*rows))
    assert list(found) == ["frag_id", "num"]
    return dict(zip(found.frag_id, found.num, strict=True))


def test_a_stretch_shows_the_number_mostly_read_on_it():
    assert shown(
        (1, 0, 10, "us", [25, 25, None]),
        (2, 0, 10, "us", [31]),  # once is not enough
        (3, 0, 10, "them", [21, 21, 34]),  # nor is two of three
        (4, 0, 10, "them_gk", [40, 40, 40, 41]),
        (5, 0, 10, "official", [12, 12]),
    ) == {0: 25, 3: 40}


def test_a_short_gap_between_matching_reads_is_filled():
    def gap(seconds, first=25, last=25, between=()):
        return shown(
            (1, 0, 10, "us", [first] * 2),
            (1, 11, 12, "us", list(between)),
            (1, 10 + seconds, 40, "us", [last] * 2),
        )

    assert gap(7.9) == {0: 25, 1: 25, 2: 25}
    assert gap(8.1) == {0: 25, 2: 25}
    assert gap(5, last=31) == {0: 25, 2: 31}
    assert gap(5, between=[31, 31]) == {0: 25, 1: 31, 2: 25}


def test_a_gap_between_two_players_is_not_filled():
    read = [25, 25]
    assert shown((1, 0, 10, "us", read), (2, 11, 12, "us", []), (3, 13, 40, "us", read)) == {
        0: 25,
        2: 25,
    }
    assert shown((1, 0, 10, "us", read), (2, 11, 12, "us", []), (1, 13, 40, "us", read)) == {
        0: 25,
        2: 25,
    }


def test_no_reads_show_nothing():
    assert shown((1, 0, 10, "us", [])) == {}
