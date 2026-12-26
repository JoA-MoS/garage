import json
import subprocess
from datetime import UTC, datetime

import pytest

from film_vision import media
from film_vision.media import MediaError, probe, run_ffmpeg


@pytest.mark.ffmpeg
def test_probe_reads_size_length_and_time(make_video):
    facts = probe(make_video("a.mp4", at="2030-01-02T12:00:00+02:00"))
    assert (facts.width, facts.height, facts.frames) == (320, 180, 60)
    assert facts.duration == pytest.approx(2)
    assert facts.creation_time == datetime(2030, 1, 2, 10, 0, tzinfo=UTC)


@pytest.mark.ffmpeg
def test_problems_never_quote_the_file_name(tmp_path, make_video):
    text = tmp_path / "zebras.mp4"
    text.write_text("not a video")
    sound = tmp_path / "zebras.m4a"
    run_ffmpeg(["-f", "lavfi", "-i", "sine=duration=1", str(sound)])
    with pytest.raises(MediaError, match="cannot be read") as unreadable:
        probe(text)
    with pytest.raises(MediaError, match="no video stream") as silent:
        probe(sound)
    with pytest.raises(MediaError, match="ffmpeg could not") as failed:
        run_ffmpeg(["-i", str(text), "-f", "null", "-"])
    for error in (unreadable, silent, failed):
        assert "zebras" not in str(error.value)
    assert "zebras" in failed.value.__notes__[0]  # for error.txt


@pytest.mark.ffmpeg
def test_run_ffmpeg_counts_frames_and_stops_when_the_listener_raises(tmp_path):
    seen = []
    picture = ["-f", "lavfi", "-i", "color=size=64x64:rate=30"]
    assert run_ffmpeg([*picture, "-frames:v", "45", "-f", "null", "-"], seen.append) == 45
    assert seen[-1] == 45

    def stop(frames):
        raise KeyboardInterrupt

    with pytest.raises(KeyboardInterrupt):
        run_ffmpeg([*picture, "-f", "null", "-"], stop)  # would never end by itself


def fake_ffprobe(monkeypatch, stream: dict, container: dict) -> None:
    text = json.dumps(
        {
            "streams": [{"codec_type": "video", "width": 64, "height": 64} | stream],
            "format": container,
        }
    )
    done = subprocess.CompletedProcess([], 0, text, "")
    monkeypatch.setattr(media.subprocess, "run", lambda *args, **kwargs: done)


def test_a_malformed_creation_time_is_unknown(monkeypatch, tmp_path):
    fake_ffprobe(monkeypatch, {"duration": "2"}, {"tags": {"creation_time": "not-a-date"}})
    assert probe(tmp_path).creation_time is None


def test_length_counts_from_the_start_of_the_file(monkeypatch, tmp_path):
    fake_ffprobe(monkeypatch, {"duration": "2", "start_time": "0.5"}, {"start_time": "0.1"})
    assert probe(tmp_path).duration == pytest.approx(2.4)


def test_a_file_without_a_stream_length_uses_the_file_length(monkeypatch, tmp_path):
    fake_ffprobe(monkeypatch, {}, {"duration": "3.5"})
    assert probe(tmp_path).duration == 3.5
    fake_ffprobe(monkeypatch, {}, {})
    with pytest.raises(MediaError, match="how long"):
        probe(tmp_path)


def test_a_length_tag_beats_the_file_length(monkeypatch, tmp_path):
    tags = {"tags": {"DURATION": "01:00:02.500000000"}}
    fake_ffprobe(monkeypatch, tags, {"duration": "4000"})
    assert probe(tmp_path).duration == pytest.approx(3602.5)
    fake_ffprobe(monkeypatch, {"tags": {"DURATION": "soon"}}, {"duration": "4000"})
    assert probe(tmp_path).duration == 4000
