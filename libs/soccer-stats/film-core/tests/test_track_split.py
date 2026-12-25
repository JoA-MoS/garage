import numpy as np
import pandas as pd
from walkers import ids_of, reads, together, walk

from film_core.track_split import cut_on_reads, split_tracks


def tables(*tracks):
    """One track per list of what its samples mean, a sample every 10 frames."""
    people, sides, det = [], [], 0
    for track, means in enumerate(tracks):
        frames = np.arange(10 * len(means))
        people.append(pd.DataFrame({"det": det + frames, "frame": frames, "track_id": track}))
        at = frames[::10]
        sides.append(
            pd.DataFrame({"det": det + at, "frame": at, "track_id": track, "means": means})
        )
        det += len(frames)
    return pd.concat(people, ignore_index=True), pd.concat(sides, ignore_index=True)


def first_frames(result):
    return result.groupby("track_id").frame.min().tolist()


def test_a_track_that_changes_side_is_cut_at_the_change():
    people, sides = tables(["us"] * 12 + ["them"] * 12, ["us"] * 24)
    result = split_tracks(people, sides)
    assert result.track0.tolist() == people.track_id.tolist()
    pieces = result[result.track0 == 0].groupby("track_id").frame.min()
    assert len(pieces) == 2 and abs(pieces.max() - 115) <= 10
    assert result[result.track0 == 1].track_id.nunique() == 1
    assert result.track_id.nunique() == 3
    assert "track0" not in people  # the input is left alone


def test_a_single_odd_sample_does_not_cut():
    people, sides = tables(["us"] * 10 + ["them"] + ["us"] * 10)
    assert split_tracks(people, sides).track_id.nunique() == 1


def test_samples_without_a_meaning_do_not_cut():
    people, sides = tables(["us"] * 8 + [None] * 8 + ["us"] * 8)
    assert split_tracks(people, sides).track_id.nunique() == 1


def test_a_track_can_be_cut_more_than_once():
    people, sides = tables(["us"] * 10 + ["them"] * 10 + ["official"] * 10)
    assert first_frames(split_tracks(people, sides)) == [0, 96, 196]


def test_a_change_with_mixed_samples_around_it_is_cut():
    change = ["us", "them", "us", "us", "them", "us", "them", "them", "us"]
    people, sides = tables(["us"] * 12 + change + ["them"] * 14)
    [first, second] = first_frames(split_tracks(people, sides))
    assert first == 0 and 120 <= second <= 210


def test_a_shirt_that_is_hard_to_read_is_not_cut():
    people, sides = tables(["us", "them", "us"] * 8)
    assert split_tracks(people, sides).track_id.nunique() == 1


def test_new_ids_do_not_meet_old_ones_and_rows_may_be_in_any_order():
    people, sides = tables(["us"] * 10 + ["them"] * 10, ["us"] * 5)
    people["track_id"] = people.track_id.map({0: 3, 1: 100_003})
    sides["track_id"] = sides.track_id.map({0: 3, 1: 100_003})
    result = split_tracks(people, sides)
    assert result.groupby("track_id").track0.nunique().max() == 1
    mixed = split_tracks(
        people.sample(frac=1, random_state=1), sides.sample(frac=1, random_state=2)
    )
    pd.testing.assert_frame_equal(mixed.sort_index(), result)


def test_nothing_to_cut():
    people, sides = tables(["us"] * 3)
    assert split_tracks(people, sides.iloc[:0]).track_id.tolist() == [0] * 30
    assert split_tracks(people.iloc[:0], sides.iloc[:0]).empty


def test_a_change_of_the_number_read_cuts_a_stretch_where_the_box_jumped():
    people = together(walk(1, "us", lambda t: 3.0 * (t >= 11), 0, end=20), walk(2, "us", 9, 9))
    found = reads(people, (1, 37, 1, 6), (1, 27, 14, 6), (2, 25, 1, 6))
    result = cut_on_reads(people, found)
    pieces = result[result.track_id != 2].groupby("track_id").t.min().tolist()
    assert pieces == [0, 11]
    assert ids_of(result, people, 2) == [2]


def test_a_few_odd_reads_do_not_cut_a_stretch():
    people = together(walk(1, "us", 0, 0, end=20))
    found = reads(people, (1, 37, 1, 6), (1, 27, 10, 2), (1, 37, 14, 6))
    assert cut_on_reads(people, found).track_id.nunique() == 1


def test_missing_positions_and_missing_reads_do_not_matter_when_cutting():
    people = together(walk(1, "us", np.nan, np.nan, end=20))
    found = reads(people, (1, 37, 1, 6), (1, 27, 14, 6))
    result = cut_on_reads(people, found)
    assert result.track_id.nunique() == 2 and not result.track_id.isna().any()
    assert cut_on_reads(people, found.iloc[:0]).track_id.tolist() == people.track_id.tolist()
    assert cut_on_reads(people.iloc[:0], found).empty
