"""Finds everything that might be the ball."""

from collections.abc import Callable
from itertools import batched
from pathlib import Path

import numpy as np
import pandas as pd

from film_core.schema import BALL_CANDIDATES, FPS
from film_vision.decode import frame_count, read_ahead, read_every
from film_vision.detect import Detector

BATCH = 8  # the detector's engine is built for this size
AHEAD = 2 * BATCH  # pictures decoded while the GPU works


def find_ball(
    video: Path,
    detector: Detector,
    every: int = 2,
    on_progress: Callable[[int, int], None] | None = None,
) -> pd.DataFrame:
    """All candidates in every `every`-th frame, with the columns of `schema.BALL_CANDIDATES`.

    The whole picture is searched: when the camera looks down, a goal can be at its upper edge.
    Nothing the detector gives is left out: which of them is the ball can only be told from the
    whole game, and a ball in the air or in the goal is wanted later. `on_progress` is told
    (frames done, frames in all) of the frames searched; if it raises, the work stops.
    """
    frames = range(0, frame_count(video), every)
    tables = [np.empty((0, len(BALL_CANDIDATES)))]
    done = 0
    pictures = read_ahead(read_every(video, frames), AHEAD)
    try:
        for images in batched(pictures, BATCH):
            found = detector.detect_batch(list(images))
            rows = [
                (frame, frame / FPS, *ball.xyxy, ball.conf)
                for frame, balls in zip(frames[done:], found, strict=False)
                for ball in balls
            ]
            if rows:
                tables.append(np.array(rows, dtype=np.float64))
            done += len(images)
            if on_progress is not None:
                on_progress(done, len(frames))
    finally:
        pictures.close()
    table = pd.DataFrame(np.concatenate(tables), columns=list(BALL_CANDIDATES))
    return table.astype(BALL_CANDIDATES)
