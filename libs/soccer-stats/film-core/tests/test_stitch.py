from itertools import pairwise

import numpy as np
import pandas as pd
import pytest
from walkers import CAMERA, FIELD, reads, together, walk

from film_core.stitch import OUTWEIGHED, OVERLAP, build_tracks, join_players, player_numbers

NOBODY = pd.DataFrame({"track_id": [], "team": [], "num": [], "src": []})


def known(**numbers):
    """Tracks with a number read on them, as t1=25."""
    rows = [(int(name[1:]), "us", num, "read") for name, num in numbers.items()]
    return pd.DataFrame(rows, columns=["track_id", "team", "num", "src"])


def pieces(players, count, side="us"):
    """`players` who run in lanes, in `count` pieces with half a second missing between them."""
    rng = np.random.default_rng(1)
    parts, track = [], 0
    share = [count // players + (k < count % players) for k in range(players)]
    for k, n in enumerate(share):
        edges = np.r_[0, np.sort(rng.uniform(5, 115, n - 1)), 120]
        for start, end in pairwise(edges):
            X = lambda t, k=k: 15 * np.sin(t / 8 + k)
            last = end if end == 120 else end - 0.5
            parts.append(walk(track, side, X, -20 + 4.0 * k, start=start, end=last))
            track += 1
    return together(*parts)


@pytest.mark.parametrize(("players", "per_side"), [(9, 9), (11, 11), (7, 9), (1, 9)])
def test_pieces_become_as_many_people_as_there_are(players, per_side):
    people = pieces(players, 40)
    result = join_players(people, NOBODY, per_side)
    assert result.track_id.nunique() == players
    lanes = result.groupby("track_id").Y.nunique()
    assert (lanes == 1).all()
    assert result.frag_id.tolist() == people.track_id.tolist()


def test_two_people_with_different_numbers_are_never_joined():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 0, 0, start=5.2))
    assert join_players(people, NOBODY, 1).track_id.nunique() == 1
    assert join_players(people, known(t1=25, t2=26), 1).track_id.nunique() == 2


def test_one_number_is_never_on_two_people_at_once():
    people = together(walk(1, "us", 0, 0), walk(2, "us", 10, 0, start=5, end=15))
    result = join_players(people, known(t1=25, t2=25), 9)
    assert result.track_id.nunique() == 2


def test_the_same_number_joins_people_over_any_gap():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 30, 0, start=600, end=605))
    result = join_players(people, known(t1=25, t2=25), 9, halftime_s=300)
    assert result.track_id.nunique() == 1


def test_without_a_number_nobody_is_joined_over_half_time():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 0, 0, start=5.1))
    assert join_players(people, NOBODY, 9).track_id.nunique() == 1
    assert join_players(people, NOBODY, 9, halftime_s=5.05).track_id.nunique() == 2


def test_only_players_are_joined_and_never_with_the_other_team():
    parts = [
        walk(k, role, 0, 0, start=5 * k, end=5 * k + 4)
        for k, role in enumerate(("us", "them", "official", "official", "uncertain", "us", "them"))
    ]
    result = join_players(together(*parts), NOBODY, 9)
    person = result.groupby("frag_id").track_id.first()
    assert person[0] == person[5] != person[1] == person[6]
    assert person.nunique() == 5
    assert not set(person[[2, 3, 4]]) & set(person[[0, 1]])


def test_a_chain_with_two_numbers_is_cut_at_its_weakest_join():
    people = together(
        walk(1, "us", 0, 0, end=5),
        walk(2, "us", 0, 0, start=5.1, end=10),
        walk(3, "us", 2.5, 0, start=10.1, end=15),
        walk(4, "us", 2.5, 0, start=15.1, end=20),
    )
    result = join_players(people, known(t1=25, t4=26), 1)
    person = result.groupby("frag_id").track_id.first()
    assert person[1] == person[2] != person[3] == person[4]


def test_nobody_is_joined_to_a_place_they_cannot_have_reached():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 30, 0, start=5.5))
    assert join_players(people, NOBODY, 1).track_id.nunique() == 2


def test_pieces_without_any_position_stay_alone():
    people = together(
        walk(1, "us", 0, 0, end=5), walk(2, "us", np.nan, np.nan, start=5.1, end=7),
        walk(3, "us", 0, 0, start=7.1),
    )  # fmt: skip
    result = join_players(people, NOBODY, 9)
    person = result.groupby("frag_id").track_id.first()
    assert person[1] == person[3] != person[2]


def test_the_nearer_in_time_goes_on_first():
    """Somebody lost long ago could be anywhere, which does not make them fit better."""
    people = together(
        walk(1, "us", 6, 0, end=5),
        walk(2, "us", 0, 0, end=64),
        walk(3, "us", 1.5, 0, start=64.5, end=70),
        walk(4, "us", 6, 0, start=90, end=95),
    )
    person = join_players(people, NOBODY, 2).groupby("frag_id").track_id.first()
    assert person[2] == person[3] != person[1] == person[4]


def test_a_doubtful_join_is_made_only_when_there_are_too_many_players():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 9, 0, start=6))
    assert join_players(people, NOBODY, 2).track_id.nunique() == 2
    assert join_players(people, NOBODY, 1).track_id.nunique() == 1


def test_the_whole_way_from_boxes_to_people():
    people = pieces(9, 40)
    people = together(
        people,
        pieces(9, 30, "them").assign(track_id=lambda d: d.track_id + 100, Y=lambda d: d.Y + 1.5),
        walk(200, "none", 0, 24, end=60),
        walk(201, "official", lambda t: t / 5, 3.3, end=100),
    )
    found = reads(
        people, *((k, 20 + k, people[people.track_id == k].t.min(), 4) for k in (0, 5, 10))
    )
    result = build_tracks(people, found, FIELD, CAMERA, 9)
    counts = result.groupby("role").track_id.nunique().to_dict()
    assert counts == {"us": 9, "them": 9, "official": 1}
    assert not result.duplicated(["frame", "track_id"]).any()
    assert result.groupby("frag_id").track_id.nunique().max() == 1
    assert set(result.det) == set(people.det[people.role != "none"])


@pytest.mark.parametrize("none", ["people", "reads"])
def test_nobody_and_no_numbers(none):
    people = pieces(2, 4)
    found = reads(people, (0, 25, people[people.track_id == 0].t.min(), 3)).iloc[:0]
    if none == "people":
        people = people.iloc[:0]
    result = build_tracks(people, found, FIELD, CAMERA, 9)
    assert result.track_id.nunique() == (0 if none == "people" else 2)
    assert {"track_id", "frag_id", "track0"} <= set(result)


def shown(people, found):
    """The stretches of `people`, each a player of its own, that show a number."""
    joined = people.assign(frag_id=people.track_id, cut_id=people.track_id)
    return joined.assign(num=player_numbers(joined, found))


def test_a_number_is_not_shown_twice_where_two_stretches_meet():
    people = together(walk(1, "us", 0, 0, end=10), walk(2, "us", 9, 0, start=9.8, end=15))
    result = shown(people, reads(people, (1, 25, 1, 4), (2, 25, 11, 4)))
    assert not result[result.num.notna()].duplicated(["frame", "num"]).any()
    assert result.num.notna().sum() == 15 * 30


def test_a_number_is_not_shown_after_the_picture_tracker_lost_the_player():
    people = together(walk(1, "us", 0, 0, end=20))
    joined = people.assign(frag_id=1, cut_id=1 + (people.t >= 12))
    num = player_numbers(joined, reads(people, (1, 25, 1, 4)))
    assert people.t[num == 25].max() < 12 and (num == 25).sum() == 12 * 30


def test_one_read_is_enough_where_the_player_is_known():
    people = together(walk(1, "us", 0, 0, end=40))
    joined = people.assign(frag_id=1, cut_id=1 + (people.t >= 12))
    found = reads(people, (1, 25, 1, 4), (1, 25, 30, 1))
    assert player_numbers(joined, found).notna().all()
    alone = joined.assign(track_id=joined.cut_id, frag_id=joined.cut_id)
    assert joined.t[player_numbers(alone, found).notna()].max() < 12


def test_a_player_shows_one_number():
    people = together(walk(1, "us", 0, 0, end=20))
    joined = people.assign(frag_id=1, cut_id=1 + (people.t >= 12))
    num = player_numbers(joined, reads(people, (1, 25, 1, 4), (1, 26, 13, 4)))
    assert num.dropna().unique().tolist() == [25]


def test_the_same_number_far_away_a_moment_later_is_somebody_else():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 30, 0, start=5.5))
    result = join_players(people, known(t1=25, t2=25), 9)
    assert result.track_id.nunique() == 2


def test_nobody_is_followed_for_a_second_without_being_seen():
    """The one who comes back is the nearer one, not whoever comes back first."""
    first = walk(1, "us", 0, 0, end=5)
    people = together(first, walk(2, "us", 3, 0, start=5.8, end=20), walk(3, "us", 0, 0, start=5.9))
    result = build_tracks(people, reads(people), FIELD, CAMERA, 2)
    track = result.groupby("track0").track_id.first()
    assert track[1] == track[3] != track[2]


def test_the_whole_way_cuts_a_stretch_where_the_number_changes():
    people = together(walk(1, "us", 0, 0, end=40))
    people["track_id"] += people.t >= 20
    found = reads(people, (1, 25, 1, 8), (2, 26, 25, 8))
    result = build_tracks(people, found, FIELD, CAMERA, 1)
    first, second = result[result.t < 20], result[result.t >= 20]
    assert first.track_id.nunique() == second.track_id.nunique() == 1
    assert first.track_id.iloc[0] != second.track_id.iloc[0]
    assert first.num.eq(25).all() and second.num.eq(26).all()


def test_the_whole_way_ends_everybody_at_half_time():
    people = together(walk(1, "us", 0, 0), walk(2, "official", 5, 5))
    result = build_tracks(people, reads(people), FIELD, CAMERA, 1, halftime_s=5)
    first, second = result[result.t < 5], result[result.t >= 5]
    assert first.track_id.nunique() == second.track_id.nunique() == 2
    assert not set(first.track_id) & set(second.track_id)


def test_the_whole_way_drops_a_bench_person_whom_the_picture_tracker_kept_losing():
    """Each piece is too short to judge; followed on the field they are one long sitting."""
    plays = walk(0, "us", lambda t: 20 * np.sin(t / 5), lambda t: 10 * np.cos(t / 7), end=300)
    sits = walk(1, "us", 3, 26.5, end=300)
    sits["track_id"] += (sits.t // 5).astype(int)
    people = together(plays, sits)
    result = build_tracks(people, reads(people), FIELD, CAMERA, 9)
    assert set(result.track0) == {0}


def test_a_moment_together_is_enough_not_to_be_one_player():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 1, 0, start=4.9))
    assert join_players(people, known(t1=25, t2=25), 9).track_id.nunique() == 2


def test_a_keeper_goes_on_as_a_keeper_rather_than_as_a_nearer_player():
    people = together(
        walk(1, "us_gk", 0, 0, end=5),
        walk(2, "us", 0.5, 0, start=5.2),
        walk(3, "us_gk", 1, 0, start=5.2),
    )
    person = join_players(people, NOBODY, 2).groupby("frag_id").track_id.first()
    assert person[1] == person[3] != person[2]


def test_a_stretch_that_does_not_use_the_field_is_not_joined():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 0, 0, start=5.1))
    for plays, count in ((True, 1), (False, 2)):
        marked = people.assign(field_track=(people.track_id == 1) | plays)
        assert join_players(marked, NOBODY, 1).track_id.nunique() == count


def test_the_one_who_shows_a_number_longer_keeps_it_while_two_show_it():
    people = together(walk(1, "us", 0, 0, end=10), walk(2, "us", 9, 0, start=9.8, end=25))
    result = shown(people, reads(people, (1, 25, 1, 4), (2, 25, 11, 4)))
    both = result[result.t.between(9.79, 9.99)]
    assert len(both) == 12
    assert both.num.notna().tolist() == (both.track_id == 2).tolist()


@pytest.mark.parametrize(("others", "shows"), [((26,), True), ((26, 27), False)])
def test_one_read_is_not_enough_against_more_of_other_numbers(others, shows):
    people = together(walk(1, "us", 0, 0, end=40))
    joined = people.assign(frag_id=1, cut_id=1 + (people.t >= 12))
    against = [(1, num, 31 + k, 1) for k, num in enumerate(others)]
    num = player_numbers(joined, reads(people, (1, 25, 1, 4), (1, 25, 30, 1), *against))
    assert num[joined.cut_id == 1].eq(25).all()
    assert num[joined.cut_id == 2].notna().all() == shows
    assert num[joined.cut_id == 2].notna().any() == shows


def rejected(people, *found):
    """Like `reads`, but none was accepted as a number."""
    return reads(people, *found).assign(num=pd.Series(dtype="Int64"))


def with_one_read(*against, own=1):
    """A player known as 17 whom the picture tracker lost at 12 s. `own` reads say 17 after that,
    and `against` are reads (number, first second, how many) that were not accepted. Gives the
    numbers shown after 12 s, 0 for none."""
    people = together(walk(1, "them", 0, 0, end=60))
    joined = people.assign(frag_id=1, cut_id=1 + (people.t >= 12))
    found = [reads(people, (1, 17, 1, 4), (1, 17, 13, own))]
    found += [rejected(people, (1, *more)) for more in against]
    num = player_numbers(joined, pd.concat(found, ignore_index=True))
    num = num.fillna(0).groupby(joined.cut_id).unique()
    assert num[1].tolist() == [17]
    return num[2].tolist()


def test_one_read_loses_against_many_rejected_reads_of_another_number():
    assert with_one_read((7, 20, OUTWEIGHED)) == [0]
    assert with_one_read((7, 20, OUTWEIGHED - 1)) == [17]


def test_only_reads_of_one_other_number_count_against_one_read():
    half = OUTWEIGHED // 2
    assert with_one_read((7, 20, half), (2, 40, OUTWEIGHED - half)) == [17]
    assert with_one_read((17, 20, OUTWEIGHED)) == [17]
    assert with_one_read((1, 20, OUTWEIGHED)) == [17]  # an arm looks like a 1


def test_unsure_rejected_reads_do_not_count_against_one_read():
    people = together(walk(1, "them", 0, 0, end=60))
    joined = people.assign(frag_id=1, cut_id=1 + (people.t >= 12))
    known = reads(people, (1, 17, 1, 4), (1, 17, 13, 1))
    for conf, shows in ((0.5, True), (0.51, False)):
        against = rejected(people, (1, 7, 20, OUTWEIGHED)).assign(conf=conf)
        num = player_numbers(joined, pd.concat([known, against], ignore_index=True))
        assert num[joined.cut_id == 2].notna().all() == shows


def test_two_reads_do_not_lose_against_rejected_reads():
    assert with_one_read((7, 20, 2 * OUTWEIGHED), own=2) == [17]


def two_at_once(first, second):
    """Tracks 1 (10 s) and 2 (25 s) of two players at one time, with so many reads of 25 each.
    Each player also shows 25 in an earlier stretch, so one read is enough."""
    people = together(
        walk(1, "us", 0, 0, end=5), walk(2, "us", 20, 0, start=6, end=11),
        walk(3, "us", 0, 0, start=20, end=30), walk(4, "us", 20, 0, start=20, end=45),
    )  # fmt: skip
    joined = people.assign(frag_id=people.track_id, cut_id=people.track_id)
    joined["track_id"] = joined.track_id.map({1: 1, 2: 2, 3: 1, 4: 2})
    found = reads(people, (1, 25, 1, 3), (2, 25, 7, 3), (3, 25, 21, first), (4, 25, 21, second))
    num = player_numbers(joined, found)
    assert not joined[num.notna()].duplicated("frame").any()
    return [int((num.notna() & (joined.frag_id == track)).sum()) for track in (3, 4)]


@pytest.mark.parametrize(("few", "many"), [(2, 3), (2, 5), (4, 5)])
def test_of_two_who_show_a_number_at_once_the_one_with_more_reads_keeps_it(few, many):
    assert two_at_once(many, few) == [10 * 30, 15 * 30]  # though the other is seen longer
    assert two_at_once(few, many) == [0, 25 * 30]


def test_who_loses_a_number_for_a_moment_shows_it_before_and_after():
    """Two boxes on one player for a while, whom nothing else tells to be 25."""
    people = together(walk(1, "us", 0, 0, end=40), walk(2, "us", 1, 0, start=10, end=20))
    result = shown(people, reads(people, (1, 25, 25, 3), (2, 25, 11, 5)))
    assert result[result.num.isna()].groupby("track_id").t.agg(["min", "max"]).round(1).to_dict(
        "index"
    ) == {1: {"min": 10.0, "max": 20.0}}


def test_who_has_one_read_against_more_does_not_show_the_number_at_all():
    assert two_at_once(5, 1) == two_at_once(2, 1) == [10 * 30, 0]
    assert two_at_once(1, 5) == [0, 25 * 30]


def one_read_against(shared, own=1, unseen=()):
    """Frames of a player known as 25 (track 2) with `own` reads of it on a later stretch, which
    shares `shared` frames with a rival who has five. The rival has no box at `unseen` frames."""
    people = together(
        walk(1, "us", 0, 0, start=20, end=30), walk(2, "us", 20, 0, end=5),
        walk(3, "us", 20, 0, start=30 - shared / 30, end=60),
    )  # fmt: skip
    people = people[~((people.track_id == 1) & people.frame.isin(unseen))]
    joined = people.assign(frag_id=people.track_id, cut_id=people.track_id)
    joined["track_id"] = joined.track_id.map({1: 1, 2: 2, 3: 2})
    found = reads(people, (1, 25, 21, 5), (2, 25, 1, 3), (3, 25, 40, own))
    shows = joined[player_numbers(joined, found).notna()]
    assert (shows.frag_id == 1).sum() == 300 - len(unseen) and (shows.frag_id == 2).sum() == 150
    return shows.frame[shows.frag_id == 3].tolist()


def test_one_read_against_a_rival_with_more_for_a_while_shows_nothing_at_all():
    assert one_read_against(OVERLAP + 1) == []
    assert one_read_against(OVERLAP) == list(range(900, 1800))
    # Nor does it light up while the rival is not seen for a moment.
    assert one_read_against(150, unseen=(800, 801, 850, 851, 852)) == []


def test_two_reads_show_the_number_before_and_after_a_rival_with_more():
    assert one_read_against(150, own=2) == list(range(900, 1800))


def test_a_filled_gap_does_not_take_a_number_from_who_is_read():
    people = together(
        walk(1, "us", 0, 0, end=10), walk(2, "us", 0, 0, start=11, end=14),
        walk(3, "us", 0, 0, start=15, end=40), walk(4, "us", 9, 0, start=12, end=13),
    )  # fmt: skip
    joined = people.assign(frag_id=people.track_id, cut_id=people.track_id)
    joined["track_id"] = joined.track_id.map({1: 1, 2: 1, 3: 1, 4: 2})
    num = player_numbers(joined, reads(people, (1, 25, 1, 2), (3, 25, 16, 2), (4, 25, 12, 2)))
    assert num.notna().groupby(joined.frag_id).sum().tolist() == [300, 60, 750, 30]


def test_both_teams_may_show_a_number_at_once():
    people = together(walk(1, "us", 0, 0), walk(2, "them", 9, 0))
    assert shown(people, reads(people, (1, 25, 1, 2), (2, 25, 1, 5))).num.tolist() == [25] * 600


@pytest.mark.parametrize("count", [1, 3])
def test_with_as_many_reads_the_one_seen_longer_keeps_the_number(count):
    assert two_at_once(count, count) == [0, 25 * 30]
