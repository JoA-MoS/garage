import os

import pytest
from fakes import settings

from video_worker import cache
from video_worker.steps import StepError


def test_fingerprint_follows_size_time_and_both_ends(tmp_path, monkeypatch):
    monkeypatch.setattr(cache, "END_BYTES", 4)
    path = tmp_path / "v.mp4"

    def print_of(data, mtime=1_000):
        path.write_bytes(data)
        os.utime(path, ns=(mtime, mtime))
        return cache.fingerprint(path)

    first = print_of(b"aaaa----zzzz")
    assert print_of(b"aaaa----zzzz") == first
    assert print_of(b"aaaa-xx-zzzz") == first  # the middle is not read
    assert print_of(b"Xaaa----zzzz") != first
    assert print_of(b"aaaa----zzzX") != first
    assert print_of(b"aaaa-----zzzz") != first
    assert print_of(b"aaaa----zzzz", mtime=2_000) != first
    assert print_of(b"ab") != print_of(b"ac")  # shorter than one end


def test_fingerprint_follows_a_link(tmp_path):
    (tmp_path / "real.mp4").write_bytes(b"video")
    (tmp_path / "link.mp4").symlink_to(tmp_path / "real.mp4")
    assert cache.fingerprint(tmp_path / "link.mp4") == cache.fingerprint(tmp_path / "real.mp4")


def test_a_missing_video_is_reported_without_its_name(storage):
    keys = cache.Keys(settings(sources=["game.mp4", "yaks-away.mp4"]), storage)
    with pytest.raises(StepError, match="source video 2 of 2") as caught:
        keys.sources  # noqa: B018
    assert "yaks" not in str(caught.value)
