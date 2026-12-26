"""Stand-ins shared by the tests."""

from collections.abc import Callable

import numpy as np

from film_vision.detect import Detection

BITS = 12  # of the frame number drawn by the `numbered_video` fixture


def read_number(image: np.ndarray) -> int:
    return sum(int(image[16, 16 * bit + 8].mean() > 127) << bit for bit in range(BITS))


def box(x: float, y: float = 400.0, w: float = 40.0, h: float = 90.0, conf: float = 0.9):
    return Detection((x, y, x + w, y + h), conf)


def two_people(frame: int) -> list[Detection]:
    """A goes right from the left side, B goes left from the right side."""
    return [box(100.0 + 2 * frame, 500.0), box(1600.0 - 2 * frame, conf=0.8)]


class FakeDetector:
    """`script(frame)` gives each frame's people. Keeps the size of every batch in `calls`."""

    def __init__(self, script: Callable[[int], list[Detection]] = two_people):
        self.script = script
        self.calls: list[int] = []
        self.seen = 0

    def detect_batch(self, frames: list[np.ndarray]) -> list[list[Detection]]:
        self.calls.append(len(frames))
        first, self.seen = self.seen, self.seen + len(frames)
        return [self.script(first + i) for i in range(len(frames))]
