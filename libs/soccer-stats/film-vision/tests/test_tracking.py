import pytest
from fakes import box

pytest.importorskip("trackers", reason="needs the gpu dependency group")

from film_vision.tracking import PersonTracker


def test_steady_movement_keeps_one_id():
    tracker = PersonTracker()
    ids = {track for i in range(30) for track, _ in tracker.update([box(100 + 5 * i)])}
    assert len(ids) == 1


def test_two_people_get_two_ids_and_their_own_boxes():
    tracker = PersonTracker()
    for i in range(5):
        out = tracker.update([box(100 + 5 * i), box(600 + 5 * i)])
    (a, left), (b, right) = sorted(out, key=lambda pair: pair[1].xyxy[0])
    assert a != b
    assert left.xyxy[0] == 120 and right.xyxy[0] == 620


def test_an_empty_frame_is_fine():
    tracker = PersonTracker()
    assert tracker.update([]) == []
    assert tracker.update([box(100)]) == []  # a person counts from the second frame seen
    [(track, _)] = tracker.update([box(101)])
    assert tracker.update([]) == []
    assert tracker.update([box(102)]) == [(track, box(102))]


def test_a_faint_box_continues_a_track_but_starts_none():
    tracker = PersonTracker()
    assert [tracker.update([box(100, conf=0.4)]) for _ in range(3)] == [[], [], []]
    tracker.update([box(100)])
    assert len(tracker.update([box(100, conf=0.4)])) == 1
