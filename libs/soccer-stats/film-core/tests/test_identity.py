import pytest
from walkers import reads, together, walk

from film_core.identity import carry_numbers


def numbers(people, found, **options):
    ids = carry_numbers(people, found, **options)
    return {row.track_id: (row.num, row.src) for row in ids.itertuples()}


def test_a_number_is_carried_to_the_track_that_goes_on_from_it():
    people = together(
        walk(1, "us", 0, 0, end=5), walk(2, "us", 0.5, 0, start=5.5), walk(3, "us", 20, 0)
    )
    found = numbers(people, reads(people, (1, 25, 0, 3)))
    assert found == {1: (25, "read"), 2: (25, "carried")}


def test_a_number_is_not_carried_to_the_other_team_or_far_away():
    people = together(
        walk(1, "us", 0, 0, end=5),
        walk(2, "them", 0.5, 0, start=5.5),
        walk(3, "us", 9, 0, start=5.5),
    )
    assert numbers(people, reads(people, (1, 25, 0, 3))) == {1: (25, "read")}


def test_a_number_never_sits_on_two_tracks_at_once():
    people = together(
        walk(1, "us", 0, 0, end=5), walk(2, "us", 0.5, 0, start=5.5), walk(3, "us", 0, 1, start=5.5)
    )
    found = numbers(people, reads(people, (1, 25, 0, 3)))
    assert sorted(found) == [1, 2]


def test_two_numbers_that_fit_as_well_are_not_carried():
    people = together(
        walk(1, "us", 0, 0, end=5), walk(2, "us", 1, 0, end=5), walk(3, "us", 0.5, 0, start=5.5)
    )
    assert 3 not in numbers(people, reads(people, (1, 25, 0, 3), (2, 26, 0, 3)))


def test_a_number_is_not_carried_to_a_track_whose_own_reads_speak_against_it():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 0.5, 0, start=5.5))
    first = (1, 25, 0, 3)
    assert numbers(people, reads(people, first, (2, 26, 6, 1))) == {1: (25, "read")}
    assert numbers(people, reads(people, first, (2, 25, 6, 1)))[2] == (25, "carried")


def test_nothing_is_carried_over_half_time():
    people = together(walk(1, "us", 0, 0, end=5), walk(2, "us", 0, 0, start=5))
    found = reads(people, (1, 25, 0, 3))
    assert 2 in numbers(people, found)
    assert 2 not in numbers(people, found, halftime_s=5)


@pytest.mark.parametrize("empty", ["people", "reads"])
def test_nothing_to_carry(empty):
    people = together(walk(1, "us", 0, 0))
    found = reads(people, (1, 25, 0, 3))
    if empty == "people":
        people = people.iloc[:0]
    else:
        found = found.iloc[:0]
    assert numbers(people, found) == {}
