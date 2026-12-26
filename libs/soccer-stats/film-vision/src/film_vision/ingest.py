"""Joins a game's video files into the one copy that every later step reads."""

import tempfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from itertools import pairwise
from pathlib import Path

from film_core.schema import FPS, HEIGHT, WIDTH
from film_vision.media import MediaError, probe, run_ffmpeg

JOIN_TOLERANCE_S = 1.0  # recording times are often whole seconds
LONGEST_GAP_S = 3600.0
KEYFRAME_EVERY = 30
# A file may state a slightly longer length than its frames fill. The last frame is held for up
# to this many frames; more than that missing means the file is damaged.
MOST_HELD_FRAMES = 30


@dataclass(frozen=True)
class Source:
    path: Path
    number: int  # its place in the settings, from 1
    duration: float
    creation_time: datetime | None


@dataclass(frozen=True)
class SourcePart:
    number: int
    start_s: float
    duration_s: float


@dataclass(frozen=True)
class Gap:
    """Black frames where nothing was recorded."""

    start_s: float
    duration_s: float


@dataclass(frozen=True)
class VideoInfo:
    frames: int
    duration_s: float
    fps: int
    sources: tuple[SourcePart, ...]  # in the order they are shown
    gaps: tuple[Gap, ...]


def _have_clock(sources: list[Source]) -> bool:
    """Recording times are used only when all are known and no two are equal.

    Otherwise some were never set, or come from an export, and none can be trusted.
    """
    times = {source.creation_time for source in sources}
    return None not in times and len(times) == len(sources)


def order_sources(sources: list[Source]) -> list[Source]:
    """By recording time, or as given when the times cannot be used."""
    if not _have_clock(sources):
        return list(sources)
    return sorted(sources, key=lambda s: s.creation_time)


def start_times(sources: list[Source]) -> list[float]:
    """Seconds from the start of the first of these ordered files to the start of each.

    A file that begins within the tolerance of where the one before it ends is put right after
    it; any other keeps its real time. So nothing is ever further off than the tolerance.
    Without usable recording times all files are back to back.
    """
    clock = _have_clock(sources)
    starts = [0.0]
    for previous, source in pairwise(sources):
        end = starts[-1] + previous.duration
        starts.append(end)
        if not clock:
            continue
        real = (source.creation_time - sources[0].creation_time).total_seconds()
        gap = real - end
        pair = f"sources {previous.number} and {source.number} of {len(sources)}"
        if gap < -JOIN_TOLERANCE_S:
            raise MediaError(f"{pair} overlap by {-gap:.0f} s, going by their recording times")
        if gap > LONGEST_GAP_S:
            raise MediaError(f"{pair} are {gap / 60:.0f} minutes apart; the most is 60")
        if gap > JOIN_TOLERANCE_S:
            starts[-1] = real
    return starts


def prepare(
    sources: list[Path], out: Path, on_progress: Callable[[int, int], None] | None = None
) -> VideoInfo:
    """Write one 1920x1080 H.264 video at a constant 30 fps, without sound.

    Frame n shows the moment n / 30 s after the first file starts. `on_progress` is told
    (frames done, frames in all); if it raises, the work stops. Scratch files go beside `out`.
    """
    found = []
    for number, path in enumerate(sources, 1):
        with _naming(number, len(sources)):
            facts = probe(path)
        found.append(Source(path, number, facts.duration, facts.creation_time))
    ordered = order_sources(found)
    info, parts = _plan(ordered, start_times(ordered))
    encoder = _encoder()
    done = 0

    def report(frames: int) -> None:
        if on_progress is not None:
            on_progress(min(done + frames, info.frames), info.frames)

    with tempfile.TemporaryDirectory(dir=out.parent) as folder:
        files = [Path(folder) / f"part{i}.mp4" for i in range(len(parts))]
        if len(files) == 1:
            files = [out]
        for (source, frames), file in zip(parts, files, strict=True):
            if source is None:
                run_ffmpeg([*_black(frames), *encoder.output, str(file)], report)
            else:
                with _naming(source.number, len(sources)):
                    _convert(source.path, frames, encoder, file, report)
            done += frames
        if len(files) > 1:
            _join(files, out, lambda frames: report(0))  # all are encoded by now
    made = probe(out)
    if made.frames != info.frames or abs(made.duration - info.duration_s) > 0.5 / FPS:
        raise MediaError(f"the prepared video has {made.frames} frames instead of {info.frames}")
    return info


@contextmanager
def _naming(number: int, count: int) -> Iterator[None]:
    """Say which source a problem is about, by number: its name stays private."""
    try:
        yield
    except MediaError as error:
        raise MediaError(f"source {number} of {count}: {error}") from error


def _plan(
    ordered: list[Source], starts: list[float]
) -> tuple[VideoInfo, list[tuple[Source | None, int]]]:
    """What to encode, as (source or None for black, frames).

    Every edge is rounded on the common timeline, so rounding never adds up.
    """
    parts: list[tuple[Source | None, int]] = []
    shown, gaps, end = [], [], 0
    for source, start in zip(ordered, starts, strict=True):
        first = round(start * FPS)
        if first > end:
            parts.append((None, first - end))
            gaps.append(Gap(end / FPS, (first - end) / FPS))
        end = max(first + 1, round((start + source.duration) * FPS))
        parts.append((source, end - first))
        shown.append(SourcePart(source.number, first / FPS, source.duration))
    return VideoInfo(end, end / FPS, FPS, tuple(shown), tuple(gaps)), parts


@dataclass(frozen=True)
class _Encoder:
    input: list[str]
    output: list[str]


def _encoder() -> _Encoder:
    """NVIDIA's decoder and encoder when they work here, else the CPU."""
    # No B-frames: frames are stored in the order they are shown, so parts join and seek exactly.
    shared = [
        "-an", "-sn", "-dn", "-map_metadata", "-1", "-map_chapters", "-1",
        "-pix_fmt", "yuv420p", "-g", str(KEYFRAME_EVERY), "-bf", "0",
        "-video_track_timescale", str(FPS * 512),
    ]  # fmt: skip
    nvenc = ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "23", "-b:v", "0"]
    try:
        run_ffmpeg([*_black(5), *nvenc, *shared, "-f", "null", "-"])
    except MediaError:
        return _Encoder([], ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", *shared])
    # Without an output format the frames come back to main memory, so every filter works, and
    # ffmpeg itself falls back to the CPU for a video the GPU cannot decode.
    return _Encoder(["-hwaccel", "cuda"], [*nvenc, *shared])


def _black(frames: int) -> list[str]:
    picture = f"color=black:size={WIDTH}x{HEIGHT}:rate={FPS}"
    return ["-f", "lavfi", "-i", picture, "-frames:v", str(frames)]


def _convert(
    source: Path, frames: int, encoder: _Encoder, out: Path, on_frames: Callable[[int], None]
) -> None:
    # As large as fits, in whole pairs of pixels; `dar` is the shape it is meant to be seen in.
    width = f"2*round(min({WIDTH},{HEIGHT}*dar)/2)"
    height = f"2*round(min({HEIGHT},{WIDTH}/dar)/2)"
    filters = [
        f"fps={FPS}:start_time=0",
        f"scale=w='{width}':h='{height}':out_range=tv",
        f"pad={WIDTH}:{HEIGHT}:-1:-1",
        "setsar=1",
        f"tpad=stop={MOST_HELD_FRAMES}:stop_mode=clone",
        f"trim=end_frame={frames}",
    ]
    written = run_ffmpeg(
        [*encoder.input, "-i", str(source), "-map", "0:v:0", "-vf", ",".join(filters),
         *encoder.output, str(out)],
        on_frames,
    )  # fmt: skip
    if written < frames:
        missing = (frames - written + MOST_HELD_FRAMES) / FPS
        raise MediaError(f"the video stops {missing:.0f} s before the end it states")


def _join(files: list[Path], out: Path, on_frames: Callable[[int], None]) -> None:
    names = files[0].with_name("parts.txt")
    names.write_text("".join(f"file '{file.name}'\n" for file in files))
    run_ffmpeg(
        ["-f", "concat", "-i", str(names), "-map", "0:v:0", "-c", "copy",
         "-video_track_timescale", str(FPS * 512), str(out)],
        on_frames,
    )  # fmt: skip
