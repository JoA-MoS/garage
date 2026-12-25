import random
import subprocess
import threading
import time
from contextlib import contextmanager

import numpy as np
import pytest
from fakes import read_number

from film_vision import decode
from film_vision.decode import iter_frames, read_ahead, read_every, sample_frames
from film_vision.media import MediaError

pytestmark = pytest.mark.ffmpeg


def number(frame: int, image: np.ndarray) -> tuple[int, int]:
    return frame, read_number(image)


@pytest.mark.parametrize("workers", [1, 4])
@pytest.mark.parametrize("args", [("-bf", "0"), ("-bf", "3")])
def test_every_frame_is_the_one_asked_for(numbered_video, monkeypatch, workers, args):
    monkeypatch.setattr(decode, "CHUNK_FRAMES", 37)  # edges on and off keyframes
    video = numbered_video(400, args)
    for wanted in (range(400), range(0, 400, 10), range(3, 400, 7), [0], [399], [29, 30, 31]):
        got = sample_frames(video, wanted, number, workers)
        assert got == [(frame, frame) for frame in wanted]


def test_requests_may_be_unsorted_repeated_and_far_apart(numbered_video):
    video = numbered_video(1000)
    wanted = random.Random(0).choices(range(1000), k=50) + [999, 0, 999, 500, 500]
    calls = []

    def handle(frame, image):
        calls.append(frame)
        return read_number(image)

    assert sample_frames(video, wanted, handle, 4) == wanted
    assert sorted(calls) == sorted(set(wanted))


def test_frames_past_the_end_are_left_out(numbered_video):
    video = numbered_video(40)
    assert sample_frames(video, range(0, 60, 9), number) == [(f, f) for f in range(0, 40, 9)]
    assert sample_frames(video, [], number) == []
    with pytest.raises(ValueError, match="start at 0"):
        sample_frames(video, [-1], number)


def test_a_damaged_video_is_an_error_not_a_short_answer(numbered_video):
    video = numbered_video(400, ("-bf", "0", "-movflags", "+faststart"))
    video.write_bytes(video.read_bytes()[: video.stat().st_size * 2 // 3])
    assert sample_frames(video, range(50), number) == [(f, f) for f in range(50)]
    with pytest.raises(MediaError, match="cannot be read"):
        sample_frames(video, range(400), number)
    with pytest.raises(MediaError, match="of the video's 400 frames"):
        list(iter_frames(video))


def spoil_packet(video, index: int) -> None:
    """Overwrite one stored frame with zeros."""
    text = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pos,size",
         "-of", "csv=p=0", str(video)],
        check=True, capture_output=True, text=True,
    ).stdout  # fmt: skip
    size, position = map(int, text.split()[index].split(","))
    with video.open("r+b") as file:
        file.seek(position)
        file.write(bytes(size))


@pytest.mark.parametrize("step", [1, 5, 7])
def test_a_frame_that_cannot_be_decoded_never_shifts_the_others(numbered_video, step):
    video = numbered_video(400)
    spoil_packet(video, 75)
    with pytest.raises(MediaError, match="frame 7[57] of the video cannot be read"):
        sample_frames(video, range(0, 200, step), number)
    for wanted in range(60, 95):  # one at a time: the right picture or an error
        try:
            got = sample_frames(video, [wanted], number)
        except MediaError:
            assert 75 <= wanted < 90  # up to the next keyframe
        else:
            assert got == [(wanted, wanted)]
    assert sample_frames(video, range(90, 400, step), number)[0] == (90, 90)
    shown = []
    with pytest.raises(MediaError, match="read"):
        for image in iter_frames(video):
            shown.append(read_number(image))
    assert shown == list(range(75))


def test_at_most_workers_ffmpeg_run_at_once(numbered_video, monkeypatch):
    monkeypatch.setattr(decode, "CHUNK_FRAMES", 20)
    video, real = numbered_video(400), decode.ffmpeg
    lock, running, most = threading.Lock(), 0, 0

    @contextmanager
    def counted(*args, **options):
        nonlocal running, most
        with lock:
            running += 1
            most = max(most, running)
        with real(*args, **options) as process:
            yield process
        with lock:
            running -= 1

    monkeypatch.setattr(decode, "ffmpeg", counted)
    assert len(sample_frames(video, range(400), number, 3)) == 400
    assert most == 3


def test_an_error_in_handle_stops_the_others(numbered_video, monkeypatch):
    monkeypatch.setattr(decode, "CHUNK_FRAMES", 100)
    video = numbered_video(1000)
    calls = []

    class Stop(BaseException):  # as a cancelled step raises
        pass

    def handle(frame, image):
        calls.append(frame)
        time.sleep(0.01)
        if frame == 105:
            raise Stop

    with pytest.raises(Stop):
        sample_frames(video, range(1000), handle, 4)
    assert len(calls) < 200


def test_iter_frames_gives_every_frame_in_order(numbered_video):
    assert [read_number(image) for image in iter_frames(numbered_video(75))] == list(range(75))


def test_an_even_range_comes_in_order_and_scaled(numbered_video):
    video = numbered_video(100)
    for wanted in (range(0, 100, 3), range(7, 90), range(99, 100), range(5, 5)):
        assert [read_number(im) for im in read_every(video, wanted, (192, 32))] == list(wanted)
    small = next(read_every(video, range(1), (96, 16)))
    assert small.shape == (16, 96, 3)


def test_an_even_range_past_the_end_is_an_error(numbered_video):
    with pytest.raises(MediaError, match="frame 40 of the video cannot be read"):
        list(read_every(numbered_video(40), range(30, 50, 2), (192, 32)))


def test_reading_ahead_gives_the_same_items_and_stays_only_a_little_ahead():
    made = []

    def items():
        for n in range(50):
            made.append(n)
            yield n

    got = []
    for n in read_ahead(items(), 3):
        assert len(made) <= n + 1 + 3 + 1  # in use, waiting, and in hand
        got.append(n)
    assert got == list(range(50))


def test_reading_ahead_passes_errors_on_and_ends_with_its_reader():
    closed = threading.Event()

    def items():
        try:
            yield from range(5)
            raise MediaError("damaged")
        finally:
            closed.set()

    got = []
    with pytest.raises(MediaError, match="damaged"):
        got.extend(read_ahead(items(), 2))
    assert got == list(range(5))
    closed.clear()
    some = read_ahead(items(), 1)
    next(some)
    some.close()
    assert closed.is_set() and not [t for t in threading.enumerate() if "read_ahead" in t.name]


def test_every_frame_of_a_range_at_its_own_size(numbered_video):
    video = numbered_video(100)
    assert [read_number(i) for i in read_every(video, range(0, 100, 2))] == list(range(0, 100, 2))
