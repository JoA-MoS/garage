import shutil
import subprocess
from collections.abc import Callable
from pathlib import Path

import numpy as np
import pytest
from fakes import BITS


@pytest.fixture
def make_video(tmp_path: Path) -> Callable[..., Path]:
    """Makes a small video from an ffmpeg `lavfi` picture (skips without ffmpeg)."""
    if shutil.which("ffmpeg") is None:
        pytest.skip("ffmpeg is not installed")

    def make(name, seconds=2.0, size="320x180", fps="30", draw="", args=(), at=None) -> Path:
        out = tmp_path / name
        picture = f"color=black:size={size}:rate={fps}:duration={seconds}{draw}"
        when = ["-metadata", f"creation_time={at}"] if at else []
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", picture, "-c:v", "libx264",
             "-preset", "ultrafast", "-pix_fmt", "yuv420p", *args, *when, str(out)],
            check=True, capture_output=True,
        )  # fmt: skip
        return out

    return make


@pytest.fixture
def numbered_video(tmp_path: Path) -> Callable[..., Path]:
    """Makes a 30 fps video in which every frame shows its own number, for `read_number`."""
    if shutil.which("ffmpeg") is None:
        pytest.skip("ffmpeg is not installed")

    def make(frames: int, args=("-bf", "0")) -> Path:
        out = tmp_path / f"numbered{frames}.mp4"
        pictures = np.zeros((frames, 32, 16 * BITS, 3), np.uint8)
        for bit in range(BITS):
            on = np.arange(frames) >> bit & 1 == 1
            pictures[on, :, 16 * bit : 16 * (bit + 1)] = 255
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
             "-s", f"{16 * BITS}x32", "-r", "30", "-i", "-", "-c:v", "libx264", "-g", "30",
             "-pix_fmt", "yuv420p", *args, str(out)],
            input=pictures.tobytes(), check=True, capture_output=True,
        )  # fmt: skip
        return out

    return make
