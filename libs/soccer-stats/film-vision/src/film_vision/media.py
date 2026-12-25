"""Running ffprobe and ffmpeg. No message here quotes a file name: names can hold team names."""

import json
import re
import subprocess
import tempfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path


class MediaError(Exception):
    """A video cannot be read or made. The text is safe to show; ffmpeg's own words are a note."""


@dataclass(frozen=True)
class VideoFacts:
    width: int
    height: int
    duration: float  # seconds from the start of the file to the end of its last frame
    frames: int | None  # None when the container does not say
    creation_time: datetime | None  # UTC


def _failure(text: str, details: str) -> MediaError:
    error = MediaError(text)
    if details.strip():
        error.add_note(details.strip()[-2000:])
    return error


def _creation_time(tags: dict) -> datetime | None:
    try:
        moment = datetime.fromisoformat(tags["creation_time"])
    except (KeyError, ValueError, TypeError):
        return None
    return moment.astimezone(UTC) if moment.tzinfo else moment.replace(tzinfo=UTC)


def _duration(stream: dict, container: dict) -> float:
    if "duration" in stream:
        # The picture may begin after the sound.
        late = float(stream.get("start_time", 0)) - float(container.get("start_time", 0))
        return float(stream["duration"]) + max(0.0, late)
    # Matroska keeps the length of each stream in a tag; the file's own includes longer sound.
    tag = re.fullmatch(r"(\d+):(\d+):(\d+(?:\.\d+)?)", stream.get("tags", {}).get("DURATION", ""))
    if tag:
        hours, minutes, seconds = map(float, tag.groups())
        return hours * 3600 + minutes * 60 + seconds
    return float(container["duration"])


def probe(path: Path) -> VideoFacts:
    command = [
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_streams", "-show_format", str(path),
    ]  # fmt: skip
    try:
        done = subprocess.run(command, check=False, capture_output=True, text=True)
    except FileNotFoundError as error:
        raise MediaError("ffprobe is not installed") from error
    if done.returncode != 0:
        raise _failure("the file cannot be read as a video", done.stderr)
    data = json.loads(done.stdout)
    stream = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    if stream is None:
        raise MediaError("the file has no video stream")
    container = data.get("format", {})
    try:
        facts = VideoFacts(
            width=int(stream["width"]),
            height=int(stream["height"]),
            duration=_duration(stream, container),
            frames=int(stream["nb_frames"]) if "nb_frames" in stream else None,
            creation_time=_creation_time(container.get("tags", {})),
        )
    except (KeyError, ValueError, TypeError) as error:
        raise MediaError("the file does not say how large or how long its video is") from error
    if facts.duration <= 0:
        raise MediaError("the video is empty")
    return facts


@contextmanager
def ffmpeg(args: list[str], pass_fds: tuple[int, ...] = ()) -> Iterator[subprocess.Popen]:
    """A running ffmpeg whose stdout can be read. Leaving waits for it; an exception kills it.

    ffmpeg can also write to the open files numbered `pass_fds`.
    """
    with tempfile.TemporaryFile() as log:  # not a pipe: nobody reads it while ffmpeg runs
        try:
            process = subprocess.Popen(
                ["ffmpeg", "-nostdin", "-y", "-v", "error", *args],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=log,
                pass_fds=pass_fds,
            )
        except FileNotFoundError as error:
            raise MediaError("ffmpeg is not installed") from error
        try:
            yield process
            if process.wait() != 0:
                log.seek(0)
                raise _failure("ffmpeg could not process it", log.read().decode(errors="replace"))
        finally:
            process.kill()
            process.wait()
            process.stdout.close()


def run_ffmpeg(args: list[str], on_frames: Callable[[int], None] | None = None) -> int:
    """Run to the end and return the number of frames written.

    `on_frames` hears that number about twice a second; if it raises, ffmpeg is stopped. When
    streams are only copied ffmpeg counts no frames, and the number stays 0.
    """
    frames = 0
    with ffmpeg(["-progress", "pipe:1", "-nostats", *args]) as process:
        for line in process.stdout:
            name, _, value = line.decode().strip().partition("=")
            if name == "frame" and value.isdecimal():
                frames = int(value)
            elif name == "progress" and on_frames is not None:  # ends every report
                on_frames(frames)
    return frames
