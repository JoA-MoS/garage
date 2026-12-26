"""Reading frames of a prepared video: constant 30 fps, first frame at 0 s."""

import math
import os
import queue
import re
import threading
from collections import deque
from collections.abc import Callable, Iterable, Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np

from film_core.schema import FPS
from film_vision.media import MediaError, VideoFacts, ffmpeg, probe

CHUNK_FRAMES = 1800  # the most one ffmpeg decodes
SEEK_OVER = 120  # skipping more frames than this is quicker with a new ffmpeg


class _Stopped(Exception):
    """Another worker failed."""


def frame_count(video: Path) -> int:
    return _facts(video).frames


def _facts(video: Path) -> VideoFacts:
    facts = probe(video)
    if facts.frames is None:
        raise MediaError("the video does not say how many frames it has")
    return facts


def _unreadable(frame: int) -> MediaError:
    return MediaError(f"frame {frame} of the video cannot be read")


def iter_frames(video: Path) -> Iterator[np.ndarray]:
    """Every frame in order (BGR), one at a time. Raises if one is missing."""
    expected, count = frame_count(video), 0
    capture = cv2.VideoCapture(str(video))
    try:
        while True:
            ok, image = capture.read()
            if not ok:
                break
            shown = round(capture.get(cv2.CAP_PROP_POS_MSEC) * FPS / 1000)
            if shown != count:  # OpenCV may pass over a frame it cannot decode
                raise _unreadable(count)
            count += 1
            yield image
    finally:
        capture.release()
    if count != expected:
        raise MediaError(f"only {count} of the video's {expected} frames could be read")


def sample_frames[T](
    video: Path, frames: Iterable[int], handle: Callable[[int, np.ndarray], T], workers: int = 8
) -> list[T]:
    """`handle(frame, image)` for the frames asked for; its results in the order of the request.

    `handle` gets a BGR image it may keep or change. It runs in up to `workers` threads, each
    with its own ffmpeg, and once per frame even if a frame is asked for twice. Frames past the
    end of the video are left out of the results. The first error stops everything; a frame that
    is missing or damaged is an error.
    """
    frames = [int(frame) for frame in frames]
    if frames and min(frames) < 0:
        raise ValueError("frame numbers start at 0")
    if workers < 1:
        raise ValueError("needs at least one worker")
    facts = _facts(video)
    frames = [frame for frame in frames if frame < facts.frames]
    results: dict[int, T] = {}
    stop = threading.Event()
    with ThreadPoolExecutor(workers) as pool:
        jobs = [
            pool.submit(_read_chunk, video, facts, chunk, handle, stop) for chunk in _chunks(frames)
        ]
        try:
            for job in as_completed(jobs):
                results |= job.result()
        finally:
            stop.set()  # before leaving the pool, which waits for its threads
            pool.shutdown(wait=False, cancel_futures=True)
    return [results[frame] for frame in frames]


def read_every(
    video: Path, frames: range, size: tuple[int, int] | None = None
) -> Iterator[np.ndarray]:
    """The frames of an evenly spaced range in order, BGR, scaled to `size` (width, height) if given.

    One ffmpeg reads them all, and it stops when the iterator is closed. Raises if one is missing.
    """
    if not frames:
        return
    left = iter(frames)
    for frame, image in _read(video, _facts(video), frames, size):
        wanted = next(left)
        if frame != wanted:
            raise _unreadable(wanted)
        yield image
    if (missing := next(left, None)) is not None:
        raise _unreadable(missing)


def read_ahead[T](items: Iterator[T], most: int) -> Iterator[T]:
    """The same items, made in a thread that is up to `most` of them ahead.

    The thread ends, and closes `items`, when this iterator does or is closed.
    """
    ready: queue.Queue = queue.Queue(most)
    stop = threading.Event()

    def give(what) -> None:
        while not stop.is_set():
            try:
                return ready.put(what, timeout=0.1)
            except queue.Full:
                pass

    def work() -> None:
        problem = None
        try:
            for item in items:
                give((item, False, None))
                if stop.is_set():
                    break
        except BaseException as error:  # noqa: BLE001 - raised again where the items are used
            problem = error
        finally:
            items.close()
        give((None, True, problem))

    thread = threading.Thread(target=work, daemon=True)
    thread.start()
    try:
        while True:
            item, ended, problem = ready.get()
            if problem is not None:
                raise problem
            if ended:
                return
            yield item
    finally:
        stop.set()
        thread.join()


def _chunks(frames: list[int]) -> list[list[int]]:
    chunks: list[list[int]] = []
    for frame in sorted(set(frames)):
        if (
            not chunks
            or frame - chunks[-1][0] >= CHUNK_FRAMES
            or frame - chunks[-1][-1] > SEEK_OVER
        ):
            chunks.append([])
        chunks[-1].append(frame)
    return chunks


def _read_chunk[T](
    video: Path,
    facts: VideoFacts,
    wanted: list[int],
    handle: Callable[[int, np.ndarray], T],
    stop: threading.Event,
) -> dict[int, T]:
    if stop.is_set():
        raise _Stopped
    results: dict[int, T] = {}
    left = deque(wanted)
    for frame, image in _read(video, facts, wanted):
        if stop.is_set():
            raise _Stopped
        if frame > left[0]:
            break
        if frame == left[0]:
            results[left.popleft()] = handle(frame, image)
    if left:
        raise _unreadable(left[0])
    return results


def _read(
    video: Path,
    facts: VideoFacts,
    wanted: Sequence[int],
    size: tuple[int, int] | None = None,
) -> Iterator[tuple[int, np.ndarray]]:
    """The wanted frames, and maybe some between them, each numbered by its own timestamp.

    A frame that cannot be decoded would shift the numbers if they were counted.
    """
    first, last = wanted[0], wanted[-1]
    step = math.gcd(*(frame - first for frame in wanted)) or 1
    # Half a frame early, so rounding can never skip the first one. ffmpeg decodes from the
    # keyframe before that and drops what comes earlier.
    seek = max(0.0, (first - 0.5) / FPS)
    # Timestamps are in hundredths of a frame, counted from `seek`: 0 or 50 for the first frame.
    number = "floor((pts+25)/100)"
    times, times_end = os.pipe()
    filters = [
        f"settb=1/{FPS * 100}",
        f"select='not(mod({number},{step}))'",
        # Writes a frame's timestamp before the frame itself; it needs a value to print.
        "metadata=add:key=n:value=0",
        f"metadata=print:direct=1:file='pipe\\:{times_end}'",
    ]
    width, height = size or (facts.width, facts.height)
    if size:
        filters.append(f"scale={width}:{height}:flags=area")
    args = [
        "-xerror", "-err_detect", "explode",  # stop at damage rather than guess the picture
        "-threads", "2", "-ss", f"{seek:.6f}", "-i", str(video), "-map", "0:v:0",
        "-vf", ",".join(filters), "-fps_mode", "passthrough",
        "-frames:v", str((last - first) // step + 1),
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-",
    ]  # fmt: skip
    expected = first
    with open(times) as lines:
        try:
            with ffmpeg(args, pass_fds=(times_end,)) as process:
                os.close(times_end)  # ffmpeg has its own, so `lines` ends when ffmpeg does
                times_end = None
                while True:
                    image = np.empty((height, width, 3), np.uint8)
                    if process.stdout.readinto(memoryview(image).cast("B")) < image.nbytes:
                        break
                    pts = re.search(r"pts:(\d+)", lines.readline())
                    lines.readline()  # the value
                    frame = first + (int(pts[1]) + 25) // 100
                    expected = frame + step
                    yield frame, image
        except MediaError as error:
            raise _unreadable(min(expected, last)) from error
        finally:
            if times_end is not None:
                os.close(times_end)
