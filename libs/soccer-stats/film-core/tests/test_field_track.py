import numpy as np
import pytest
from walkers import CAMERA, ids_of, together, walk

from film_core.field_track import retrack


def test_players_who_cross_with_a_missed_second_keep_their_ids():
    first = walk(1, "us", lambda t: -10 + 2 * t, 0)
    second = walk(2, "us", lambda t: 10 - 2 * t, 3)
    # Both are missed as they pass, and seen again with other ids.
    missed = [d[(d.t < 4.5) | (d.t >= 5.5)] for d in (first, second)]
    changed = [d.assign(track_id=d.track_id + 10 * (d.t >= 5)) for d in missed]
    people = together(*changed)
    result = retrack(people, CAMERA)
    assert ids_of(result, people, 1) == ids_of(result, people, 11)
    assert ids_of(result, people, 2) == ids_of(result, people, 12)
    assert result.track_id.nunique() == 2


@pytest.mark.parametrize("later", ["them", "them_gk", "official", "uncertain"])
def test_a_track_never_changes_side(later):
    people = together(walk(1, "us", 0, 0, end=5), walk(1, later, 0, 0, start=5))
    assert retrack(people, CAMERA).track_id.nunique() == 2


def test_somebody_uncertain_never_continues_as_an_official():
    people = together(walk(1, "uncertain", 0, 0, end=5), walk(1, "official", 0, 0, start=5))
    assert retrack(people, CAMERA).track_id.nunique() == 2


def test_a_keeper_continues_as_a_player_of_the_same_team():
    people = together(walk(1, "us_gk", 0, 0, end=5), walk(2, "us", 0, 0, start=5))
    assert retrack(people, CAMERA).track_id.nunique() == 1


def test_an_error_in_depth_at_the_far_side_does_not_break_a_track_but_a_hop_sideways_does():
    def hop(size):
        return lambda t: size * (t >= 5)

    deep = together(walk(1, "us", 0, lambda t: 20 + hop(2)(t)))
    aside = together(walk(1, "us", hop(2), 20))
    assert retrack(deep, CAMERA).track_id.nunique() == 1
    assert retrack(aside, CAMERA).track_id.nunique() == 2
    # Near the camera depth is as sure as the rest.
    near = together(walk(1, "us", 0, lambda t: -20 + hop(2)(t)))
    assert retrack(near, CAMERA).track_id.nunique() == 2


def test_a_track_ends_when_nobody_is_seen_for_longer_than_the_memory():
    people = together(walk(1, "us", 0, 0, end=2), walk(1, "us", 0, 0, start=6, end=8))
    assert retrack(people, CAMERA).track_id.nunique() == 1
    assert retrack(people, CAMERA, memory_s=3).track_id.nunique() == 2


def test_tracks_end_at_half_time():
    people = together(walk(1, "us", 0, 0))
    result = retrack(people, CAMERA, halftime_s=5)
    assert result.groupby("track_id").t.agg(["min", "max"]).to_numpy() == pytest.approx(
        np.array([[0, 5 - 1 / 30], [5, 10 - 1 / 30]])
    )


def test_boxes_without_a_position_stay_with_their_track():
    X = lambda t: 3 * t
    gone = lambda t: np.where((t >= 4) & (t < 5), np.nan, 0.0)
    people = together(walk(1, "us", X, gone), walk(2, "us", X, 6))
    result = retrack(people, CAMERA)
    assert result.track_id.nunique() == 2
    assert len(ids_of(result, people, 1)) == 1
    assert result.X.isna().sum() == people.X.isna().sum()


def test_a_track_can_start_or_be_wholly_without_positions():
    start = walk(1, "us", 0, lambda t: np.where(t < 2, np.nan, 0.0))
    never = walk(2, "us", np.nan, np.nan)
    people = together(start, never)
    result = retrack(people, CAMERA)
    assert len(ids_of(result, people, 1)) == len(ids_of(result, people, 2)) == 1
    assert result.track_id.nunique() == 2


def test_nobody_is_twice_in_a_frame_and_the_old_id_is_kept():
    rng = np.random.default_rng(0)
    people = together(
        *(
            walk(k, "us", lambda t, k=k: 5 * np.sin(t + k) + rng.normal(0, 0.1, len(t)), k / 2)
            for k in range(8)
        )
    )
    result = retrack(people, CAMERA)
    assert not result.duplicated(["frame", "track_id"]).any()
    assert result.cut_id.tolist() == people.track_id.tolist()
    assert result.det.tolist() == people.det.tolist()


def test_progress_is_told_and_nobody_is_no_problem():
    seen = []
    people = together(walk(1, "us", 0, 0))
    retrack(people, CAMERA, on_progress=lambda *a: seen.append(a))
    assert seen[-1] == (300, 300)
    assert retrack(people.iloc[:0], CAMERA).empty
