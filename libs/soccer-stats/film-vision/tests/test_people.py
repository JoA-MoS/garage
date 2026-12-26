import subprocess
import sys
import threading
import types

import numpy as np
import pandas as pd
import pytest
from fakes import FakeDetector, box, two_people
from scipy.spatial.transform import Rotation

from film_core.camera import Camera, place
from film_core.field import Field
from film_core.halves import HalvesGuess
from film_core.schema import PEOPLE, READS
from film_core.settings import FieldSettings
from film_core.stitch import build_tracks
from film_core.teams import refine_roles
from film_vision.media import MediaError
from film_vision.people import find_people


class NearestTracker:
    """Enough of a tracker for these tests, without the gpu dependency group.

    Like the real one, it gives a person from the second frame they are seen in.
    """

    def __init__(self):
        self.last = {}

    def update(self, found):
        out = []
        for person in found:
            x = person.xyxy[0]
            near = [track for track, at in self.last.items() if abs(at - x) < 50]
            if near:
                out.append((near[0], person))
            self.last[near[0] if near else len(self.last)] = x
        return out


@pytest.fixture(params=["simple", "real"])
def tracker(request, monkeypatch):
    if request.param == "real":
        pytest.importorskip("trackers", reason="needs the gpu dependency group")
    else:
        module = types.SimpleNamespace(PersonTracker=NearestTracker)
        monkeypatch.setitem(sys.modules, "film_vision.tracking", module)


def turf(right):
    """Green turf, with the right half of the picture in another colour."""
    return (
        ",drawbox=w=iw/2:h=ih:t=fill:color=0x32A028"
        f",drawbox=x=iw/2:w=iw/2:h=ih:t=fill:color={right}"
    )


PALE, GREY = "0x8CB48C", "0x787878"


@pytest.mark.ffmpeg
def test_people_keep_their_track_and_every_box_has_its_own_id(make_video, tracker):
    video, detector, seen = make_video("a.mp4", 2), FakeDetector(), []
    table = find_people(video, detector, lambda done, total: seen.append((done, total)))
    assert dict(table.dtypes.astype(str)) == PEOPLE
    assert table.det.tolist() == list(range(118))
    assert table.frame.is_monotonic_increasing and set(table.frame) == set(range(1, 60))
    assert np.allclose(table.t, table.frame / 30)
    assert not table.interpolated.any()
    left = table[table.x1 < 800]
    assert len(left) == 59 and left.track_id.nunique() == 1 and table.track_id.nunique() == 2
    assert left.x1.tolist() == [100 + 2 * n for n in range(1, 60)]
    assert detector.calls == [16, 16, 16, 12]
    assert seen == [(16, 60), (32, 60), (48, 60), (60, 60)]
    assert table.equals(find_people(video, FakeDetector()))


@pytest.mark.ffmpeg
def test_frames_without_people(make_video, tracker):
    video = make_video("a.mp4", 1)
    some = find_people(video, FakeDetector(lambda n: [] if 10 <= n < 14 else two_people(n)))
    assert sorted(set(range(1, 30)) - set(some.frame)) == [10, 11, 12, 13]
    assert some.track_id.nunique() == 2
    none = find_people(video, FakeDetector(lambda n: []))
    assert len(none) == 0 and dict(none.dtypes.astype(str)) == PEOPLE


@pytest.mark.ffmpeg
@pytest.mark.parametrize("right", [PALE, GREY])
def test_everybody_is_kept_whatever_the_colour_of_the_ground(make_video, tracker, right):
    video = make_video("a.mp4", 1, size="1920x1080", draw=turf(right))
    table = find_people(video, FakeDetector())
    assert set(table.frame) == set(range(1, 30)) and len(table) == 2 * 29


@pytest.mark.ffmpeg
def test_people_off_the_field_are_left_out_later_by_where_they_are(make_video, tracker):
    level = np.array([[1.0, 0, 0], [0, 0, -1], [0, 1, 0]])  # field axes to a level camera's
    R = Rotation.from_euler("x", 8, degrees=True).as_matrix() @ level
    camera = Camera([0, 100], [R, R], [480, 480], [1, 1], (0, -32, 4))
    field = Field.of(FieldSettings(length_m=70, width_m=50, snap_lines=[]))
    places = {"near": (-8, -10), "far side": (10, 20), "beyond the line": (20, 29)}

    def standing_at(X, Y):
        x, y, depth = R @ (np.array([X, Y, 0]) - camera.C)
        return box(960 + 960 * x / depth - 20, 540 + 960 * y / depth - 90)

    detector = FakeDetector(lambda n: [standing_at(*at) for at in places.values()])
    video = make_video("a.mp4", 5, size="1920x1080", draw=turf(GREY))
    placed = place(find_people(video, detector), camera)
    placed = placed.assign(track0=placed.track_id, role="us", means="us", distance=0.0)

    def seen(table):
        where = table.groupby("track_id")[["X", "Y"]].median()
        return {
            name
            for name, at in places.items()
            if (np.linalg.norm(where.to_numpy() - at, axis=1) < 1).any()
        }

    assert placed.track_id.nunique() == 3 and seen(placed) == set(places)
    roles = refine_roles(placed, field, HalvesGuess(None, None, 0.0))
    none_read = pd.DataFrame(columns=list(READS)).astype(READS)
    tracks = build_tracks(roles, none_read, field, tuple(camera.C), 9)
    assert seen(tracks) == {"near", "far side"}


@pytest.mark.ffmpeg
def test_a_listener_can_stop_the_work_and_a_damaged_video_is_an_error(make_video, tracker):
    video = make_video("a.mp4", 2, args=["-movflags", "+faststart"], draw=",noise=alls=90:allf=t")
    detector = FakeDetector(lambda n: [box(100)])

    def stop(done, total):
        raise KeyboardInterrupt

    before = set(threading.enumerate())

    def reading():
        return set(threading.enumerate()) - before

    with pytest.raises(KeyboardInterrupt) as stopped:
        find_people(video, detector, stop)
    assert detector.calls == [16]
    assert stopped.value and not reading()  # also while somebody still holds the error
    video.write_bytes(video.read_bytes()[: video.stat().st_size // 2])
    with pytest.raises(MediaError, match="of the video's 60 frames"):
        find_people(video, detector)
    assert not reading()


def test_importing_loads_no_heavy_package():
    code = (
        "import sys, film_vision.people, film_vision.detect, film_vision.ingest;"
        "sys.exit(bool({'torch', 'ultralytics', 'trackers', 'supervision'} & set(sys.modules)))"
    )
    assert subprocess.run([sys.executable, "-c", code], check=False).returncode == 0
