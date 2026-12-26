from walkers import together, walk

from film_core.dedupe import drop_doubles


def test_two_boxes_on_one_person_become_one():
    people = together(walk(1, "us", 0, 0), walk(2, "us", 0.1, 0.1, start=3, end=5))
    left = drop_doubles(people)
    assert set(left.track_id) == {1} and len(left) == 300  # the longer track wins


def test_a_small_box_inside_a_large_one_is_a_double():
    legs = walk(2, "us", 0, 0, end=2).assign(y1=lambda d: d.y2 - 25)
    assert set(drop_doubles(together(walk(1, "us", 0, 0), legs)).track_id) == {1}


def test_neighbours_and_opponents_stay():
    people = together(
        walk(1, "us", 0, 0), walk(2, "us", 0.7, 0), walk(3, "them", 0, 0), walk(4, "official", 0, 0)
    )
    assert len(drop_doubles(people)) == len(people)


def test_a_keeper_and_a_player_of_one_team_can_be_doubles():
    people = together(walk(1, "us", 0, 0), walk(2, "us_gk", 0, 0, end=5))
    assert set(drop_doubles(people).track_id) == {1}


def test_nobody():
    assert drop_doubles(together(walk(1, "us", 0, 0)).iloc[:0]).empty
