import numpy as np
import pandas as pd
from walkers import FIELD, together, walk

from film_core.bench import drop_bench


def game(*others):
    """Somebody who plays, a bench at the far touchline, and others."""
    runs = walk(0, "us", lambda t: 20 * np.sin(t / 5), lambda t: 10 * np.cos(t / 7), end=300)
    sits = [walk(k, "us", 3.0 * k, 26.5, end=300) for k in (1, 2)]
    return together(runs, *sits, *others)


def test_a_bench_person_is_removed_and_a_player_taking_a_throw_in_stays():
    def out_and_back(t):
        return np.interp(t, [0, 40, 45, 55, 60, 300], [0, 20, 26.5, 26.5, 20, 0])

    people = game(walk(3, "them", 4.0, out_and_back, end=300))
    left = drop_bench(people, FIELD)
    assert set(left.track_id) == {0, 3}
    assert (left.track_id == 3).sum() == 300 * 30
    assert left.groupby("track_id").field_track.all().all()
    assert "field_track" not in people


def test_an_official_or_keeper_who_stands_there_stays():
    people = game(walk(3, "official", 4.0, 26.5, end=60), walk(4, "us_gk", 3.0, 26.5, end=60))
    assert set(drop_bench(people, FIELD).track_id) == {0, 3, 4}


def test_somebody_walking_past_the_bench_is_not_of_the_bench():
    people = game(walk(3, "us", lambda t: -20 + 2.5 * t, 26.0, end=15))
    left = drop_bench(people, FIELD)
    assert 3 in set(left.track_id)


def test_missing_positions_say_nothing():
    people = game(walk(3, "us", np.nan, np.nan, end=60))
    people.loc[(people.track_id == 0) & (people.frame % 3 == 0), ["X", "Y"]] = np.nan
    left = drop_bench(people, FIELD)
    assert set(left.track_id) == {0, 3}
    assert (left.track_id == 0).sum() == 300 * 30


def test_nobody():
    empty = game().iloc[:0]
    assert drop_bench(empty, FIELD).empty and "field_track" in drop_bench(empty, FIELD)


def test_the_order_and_index_of_the_rows_do_not_matter():
    people = game()
    mixed = drop_bench(people.sample(frac=1, random_state=0), FIELD).sort_index()
    pd.testing.assert_frame_equal(mixed, drop_bench(people, FIELD))
