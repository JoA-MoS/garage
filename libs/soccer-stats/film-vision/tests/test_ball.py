import subprocess
import sys

import numpy as np
import pytest
from fakes import FakeDetector, read_number

from film_core.schema import BALL_CANDIDATES
from film_vision.ball import find_ball
from film_vision.detect import Detection
from film_vision.media import MediaError


def ball(x, y, conf=0.5, size=8.0):
    return Detection((x, y, x + size, y + size), conf)


@pytest.mark.ffmpeg
def test_every_candidate_is_kept_with_its_own_frame_and_its_place_in_the_whole_picture(make_video):
    # Doubtful, still, at the very edge and in the air: nothing here says which one is the ball.
    eight = [ball(0, 0, 0.03), ball(1912, 1072, 0.99), *[ball(9 * k, 50, 0.1) for k in range(6)]]
    detector, seen = FakeDetector(lambda n: eight if n != 3 else []), []
    video = make_video("a.mp4", 1.1, size="1920x1080")
    table = find_ball(video, detector, on_progress=lambda *a: seen.append(a))
    assert dict(table.dtypes.astype(str)) == BALL_CANDIDATES
    assert table.groupby("frame").size().to_dict() == {f: 8 for f in range(0, 33, 2) if f != 6}
    assert np.allclose(table.t, table.frame / 30)
    first = table[table.frame == 0]
    assert first.iloc[0].tolist() == [0, 0, 0, 0, 8, 8, 0.03]
    assert first.iloc[1].tolist() == [0, 0, 1912, 1072, 1920, 1080, 0.99]
    assert detector.calls == [8, 8, 1] and seen == [(8, 17), (16, 17), (17, 17)]


@pytest.mark.ffmpeg
def test_the_detector_sees_the_whole_of_the_right_frames(numbered_video):
    numbers, heights = [], set()

    class Reader:
        def detect_batch(self, frames):
            heights.update(len(frame) for frame in frames)
            numbers.extend(read_number(frame) for frame in frames)
            return [[] for _ in frames]

    table = find_ball(numbered_video(100), Reader(), every=3)
    assert numbers == list(range(0, 100, 3)) and heights == {32}
    assert len(table) == 0 and dict(table.dtypes.astype(str)) == BALL_CANDIDATES


@pytest.mark.ffmpeg
def test_a_listener_can_stop_the_work_and_a_damaged_video_is_an_error(make_video):
    video = make_video("a.mp4", 2, args=["-movflags", "+faststart"], draw=",noise=alls=90:allf=t")
    detector = FakeDetector(lambda n: [])

    def stop(done, total):
        raise KeyboardInterrupt

    with pytest.raises(KeyboardInterrupt):
        find_ball(video, detector, on_progress=stop)
    assert detector.calls == [8]
    video.write_bytes(video.read_bytes()[: video.stat().st_size // 2])
    with pytest.raises(MediaError, match="cannot be read"):
        find_ball(video, detector)


def test_importing_loads_no_heavy_package():
    code = (
        "import sys, film_vision.ball;"
        "sys.exit(bool({'torch', 'ultralytics', 'trackers'} & set(sys.modules)))"
    )
    assert subprocess.run([sys.executable, "-c", code], check=False).returncode == 0
