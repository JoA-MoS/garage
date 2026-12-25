"""Finds and follows everybody in the picture, on the field or not."""

from collections.abc import Callable
from contextlib import closing
from itertools import batched
from pathlib import Path

import numpy as np
import pandas as pd

from film_core.schema import FPS, PEOPLE
from film_vision.decode import frame_count, iter_frames, read_ahead
from film_vision.detect import Detector

BATCH = 16  # the detector's engine is built for this size

_MEASURED = ["frame", "track_id", "x1", "y1", "x2", "y2", "conf"]


def find_people(
    video: Path, detector: Detector, on_progress: Callable[[int, int], None] | None = None
) -> pd.DataFrame:
    """One row per person per frame, with the columns of `schema.PEOPLE`.

    `on_progress` is told (frames done, frames in all); if it raises, the work stops.
    """
    from film_vision.tracking import PersonTracker  # needs the gpu group

    tracker = PersonTracker()
    total, frame = frame_count(video), 0
    tables = [np.empty((0, len(_MEASURED)))]
    # Two batches: one waits while the next one is read.
    with closing(read_ahead(iter_frames(video), 2 * BATCH)) as pictures:
        for images in batched(pictures, BATCH):
            rows = []
            for _, people in zip(images, detector.detect_batch(list(images)), strict=True):
                rows += [(frame, track, *p.xyxy, p.conf) for track, p in tracker.update(people)]
                frame += 1
            if rows:
                tables.append(np.array(rows, dtype=np.float64))
            if on_progress is not None:
                on_progress(frame, total)
    found = pd.DataFrame(np.concatenate(tables), columns=_MEASURED)
    found["det"] = np.arange(len(found))
    found["t"] = found.frame / FPS
    found["interpolated"] = False  # this tracker never fills in a frame it did not see
    return found[list(PEOPLE)].astype(PEOPLE)
