import subprocess
from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np
import pytest

from film_vision import ingest
from film_vision.decode import iter_frames
from film_vision.ingest import Gap, Source, order_sources, prepare, start_times
from film_vision.media import MediaError, run_ffmpeg

T0 = datetime(2030, 1, 2, 10, 0, tzinfo=UTC)


def source(name: str, at: float | None = 0, duration: float = 600, number: int = 1) -> Source:
    moment = None if at is None else T0 + timedelta(seconds=at)
    return Source(Path(name), number, duration, moment)


def names(sources):
    return [s.path.name for s in order_sources(sources)]


def test_files_play_in_recording_order():
    assert names([source("a.mp4", 700), source("b.mp4", 0)]) == ["b.mp4", "a.mp4"]


@pytest.mark.parametrize(
    "times",
    [(None, None, None), (0, 0, 0), (0, 0, 700), (700, None, 0)],
    ids=["none known", "all equal", "two equal", "one unknown"],
)
def test_times_that_are_not_all_known_and_different_are_all_ignored(times):
    """The files then play back to back in the order given."""
    given = [source(f"{name}.mp4", at) for name, at in zip("cab", times, strict=True)]
    ordered = order_sources(given)
    assert ordered == given
    assert start_times(ordered) == [0, 600, 1200]


def test_files_within_the_tolerance_are_back_to_back():
    assert start_times([source("a", 0), source("b", 600.8), source("c", 1200)]) == [0, 600, 1200]


def test_a_real_gap_keeps_real_time():
    assert start_times([source("a", 0), source("b", 1500)]) == [0, 1500]
    # The tolerance used up by earlier joins does not shift what follows a gap.
    assert start_times([source("a", 0), source("b", 600.9), source("c", 1500)]) == [0, 600, 1500]


def test_small_gaps_do_not_add_up():
    real = [600.8 * n for n in range(8)]
    starts = start_times([source(str(n), at) for n, at in enumerate(real)])
    assert max(abs(a - b) for a, b in zip(starts, real, strict=True)) <= 1
    with pytest.raises(MediaError, match="overlap"):
        start_times([source(str(n), 599.2 * n) for n in range(3)])


def test_overlap_and_a_very_long_gap_are_errors():
    with pytest.raises(MediaError, match="sources 2 and 1 of 2 overlap by 30 s"):
        start_times([source("a", 0, number=2), source("b", 570, number=1)])
    assert start_times([source("a", 0), source("b", 600 + 3600)]) == [0, 4200]
    with pytest.raises(MediaError, match="61 minutes apart"):
        start_times([source("a", 0), source("b", 600 + 3660, number=2)])


# ---- with ffmpeg ----


def flash(at: float) -> str:
    return f",drawbox=color=white:t=fill:enable='between(t,{at - 0.001},{at + 0.1})'"


def brightness(video: Path) -> list[float]:
    return [float(image.mean()) for image in iter_frames(video)]


def packets(video: Path) -> list[tuple[int, bool]]:
    """(time in ticks, is a keyframe) in stored order."""
    text = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts,flags",
         "-of", "csv=p=0", str(video)],
        check=True, capture_output=True, text=True,
    ).stdout  # fmt: skip
    rows = [line.split(",") for line in text.split()]
    return [(int(row[0]), "K" in row[1]) for row in rows]


def check_format(video: Path, frames: int) -> None:
    text = subprocess.run(
        ["ffprobe", "-v", "error", "-of", "csv=p=0", "-show_entries",
         "stream=codec_name,width,height,pix_fmt,r_frame_rate,avg_frame_rate", str(video)],
        check=True, capture_output=True, text=True,
    ).stdout  # fmt: skip
    assert text.split() == ["h264,1920,1080,yuv420p,30/1,30/1"]  # one stream: no sound
    stored = packets(video)
    assert [time for time, _ in stored] == [512 * n for n in range(frames)]
    keys = [n for n, (_, key) in enumerate(stored) if key]
    assert keys[0] == 0 and max(np.diff([*keys, frames])) <= 30


@pytest.fixture(params=["best", "cpu"])
def encoder(request, monkeypatch):
    """The best encoder of this machine, and always the CPU one."""
    if request.param == "cpu":
        real = ingest.run_ffmpeg

        def without_gpu(args, *rest):
            if "h264_nvenc" in args:
                raise MediaError("no GPU")
            return real(args, *rest)

        monkeypatch.setattr(ingest, "run_ffmpeg", without_gpu)


@pytest.mark.ffmpeg
@pytest.mark.parametrize("fps", ["30000/1001", "60000/1001"])
def test_other_frame_rates_keep_real_time(make_video, tmp_path, fps, encoder):
    video = make_video("a.mp4", 5, fps=fps, draw=flash(3))
    out = tmp_path / "out.mp4"
    info = prepare([video], out)
    assert abs(info.duration_s - 5) <= 1 / 30 + 1e-6
    check_format(out, info.frames)
    light = brightness(out)
    assert len(light) == info.frames
    assert abs(next(n for n, v in enumerate(light) if v > 100) - 90) <= 1


@pytest.mark.ffmpeg
def test_files_of_different_rates_and_sizes_are_joined(make_video, tmp_path, encoder):
    first = make_video("a1.mp4", 2, fps="25", size="640x360")
    second = make_video("a2.mp4", 3, draw=flash(1))
    out = tmp_path / "out.mp4"
    seen = []
    info = prepare([first, second], out, lambda done, total: seen.append((done, total)))
    assert abs(info.duration_s - 5) <= 1 / 30
    assert [part.number for part in info.sources] == [1, 2]
    assert info.gaps == ()
    check_format(out, 150)
    light = brightness(out)
    assert abs(next(n for n, v in enumerate(light) if v > 100) - 90) <= 1
    assert seen == sorted(seen) and seen[-1] == (150, 150)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["a1.mp4", "a2.mp4", "out.mp4"]


@pytest.mark.ffmpeg
def test_a_gap_is_black_and_later_frames_keep_real_time(make_video, tmp_path, encoder):
    white = ",drawbox=color=white:t=fill"
    a = make_video("a.mp4", 2, draw=white, at="2030-01-02T10:00:00Z")
    b = make_video("b.mp4", 2, draw=white, at="2030-01-02T10:00:07Z")
    out = tmp_path / "out.mp4"
    info = prepare([a, b], out)
    assert info.gaps == (Gap(2.0, 5.0),)
    assert [part.start_s for part in info.sources] == [0, 7]
    check_format(out, 270)
    bright = [n for n, v in enumerate(brightness(out)) if v > 100]
    assert bright == [*range(60), *range(210, 270)]


@pytest.mark.ffmpeg
def test_other_shapes_are_padded_not_stretched(make_video, tmp_path):
    white = ",drawbox=color=white:t=fill"
    upright = make_video("a.mp4", 0.5, size="180x320", draw=white)
    wide_pixels = make_video("b.mp4", 0.5, size="180x180", draw=white + ",setsar=4/3")
    for video, width, height in [(upright, 608, 1080), (wide_pixels, 1440, 1080)]:
        prepare([video], tmp_path / "out.mp4")
        light = next(iter_frames(tmp_path / "out.mp4")).mean(axis=2) > 127
        columns, rows = np.flatnonzero(light.any(axis=0)), np.flatnonzero(light.any(axis=1))
        assert abs(len(columns) - width) <= 4 and abs(len(rows) - height) <= 4
        assert abs(columns[0] - (1920 - width) / 2) <= 4


@pytest.mark.ffmpeg
def test_a_damaged_or_wrong_file_is_named_by_number(make_video, tmp_path):
    good = make_video("zebras.mp4", 4, args=["-movflags", "+faststart", "-g", "10"])
    text = tmp_path / "yaks.mp4"
    text.write_text("not a video")
    with pytest.raises(MediaError, match="^source 2 of 2: the file cannot be read"):
        prepare([good, text], tmp_path / "out.mp4")
    noisy = make_video("noisy.mp4", 4, draw=",noise=alls=90:allf=t",
                       args=["-movflags", "+faststart"])  # fmt: skip
    cut = tmp_path / "cut.mp4"
    cut.write_bytes(noisy.read_bytes()[: noisy.stat().st_size // 2])
    with pytest.raises(MediaError, match="^source 1 of 1: the video stops 2 s before"):
        prepare([cut], tmp_path / "out.mp4")


@pytest.mark.ffmpeg
def test_a_listener_can_stop_the_work(make_video, tmp_path):
    class Stop(BaseException):
        pass

    def stop(done, total):
        raise Stop

    folder = tmp_path / "work"
    folder.mkdir()
    with pytest.raises(Stop):
        prepare([make_video("a.mp4"), make_video("b.mp4")], folder / "out.mp4", stop)
    assert list(folder.iterdir()) == []


@pytest.mark.ffmpeg
def test_late_picture_starts_late(make_video, tmp_path):
    """The sound starts first: the picture keeps its place on the clock of the file."""
    video = tmp_path / "late.mkv"
    run_ffmpeg(
        ["-f", "lavfi", "-i", "sine=duration=3", "-itsoffset", "1",
         "-i", str(make_video("a.mp4", 2, draw=flash(1))), "-map", "0:a", "-map", "1:v",
         "-c:v", "copy", "-c:a", "aac", str(video)]
    )  # fmt: skip
    info = prepare([video], tmp_path / "out.mp4")
    assert abs(info.duration_s - 3) < 0.1
    light = brightness(tmp_path / "out.mp4")
    assert abs(next(n for n, v in enumerate(light) if v > 100) - 60) <= 1


@pytest.mark.ffmpeg
def test_a_varying_frame_rate_keeps_real_time(make_video, tmp_path):
    """10 frames a second at first, then 30, as phones do in poor light."""
    uneven = ",select='if(lt(t,2),not(mod(n,6)),not(mod(n,2)))'"
    args = ["-fps_mode", "vfr"]
    video = make_video("a.mp4", 5, fps="60", draw=flash(3) + uneven, args=args)
    assert len(packets(video)) == 110
    info = prepare([video], tmp_path / "out.mp4")
    assert abs(info.duration_s - 5) <= 1 / 30 + 1e-6
    check_format(tmp_path / "out.mp4", info.frames)
    light = brightness(tmp_path / "out.mp4")
    assert abs(next(n for n, v in enumerate(light) if v > 100) - 90) <= 1


@pytest.mark.ffmpeg
def test_a_source_whose_clock_does_not_start_at_zero(make_video, tmp_path):
    video = make_video("a.ts", 3, draw=flash(1), args=["-output_ts_offset", "50"])
    assert packets(video)[0][0] > 50 * 90000
    info = prepare([video], tmp_path / "out.mp4")
    assert info.frames == 90
    light = brightness(tmp_path / "out.mp4")
    assert abs(next(n for n, v in enumerate(light) if v > 100) - 30) <= 1


@pytest.mark.ffmpeg
def test_sound_may_be_longer_than_the_picture(make_video, tmp_path):
    video = tmp_path / "long.mkv"
    run_ffmpeg(
        ["-i", str(make_video("a.mp4", 2)), "-f", "lavfi", "-i", "sine=duration=5",
         "-c:v", "copy", "-c:a", "aac", str(video)]
    )  # fmt: skip
    assert prepare([video], tmp_path / "out.mp4").frames == 60


@pytest.mark.ffmpeg
def test_joining_can_be_stopped(make_video, tmp_path, monkeypatch):
    class Stop(BaseException):
        pass

    joining, real = [], ingest._join

    def join(*args):
        joining.append(True)
        real(*args)

    def stop(done, total):
        if joining:
            raise Stop

    monkeypatch.setattr(ingest, "_join", join)
    with pytest.raises(Stop):
        prepare([make_video("a.mp4"), make_video("b.mp4")], tmp_path / "out.mp4", stop)
