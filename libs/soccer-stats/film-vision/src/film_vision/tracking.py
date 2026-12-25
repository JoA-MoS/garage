"""Follows people from frame to frame (ByteTrack). Needs the `gpu` dependency group."""

import numpy as np
import supervision as sv
from trackers import ByteTrackTracker

from film_core.schema import FPS
from film_vision.detect import Detection


class PersonTracker:
    def __init__(self) -> None:
        self._tracker = ByteTrackTracker(
            frame_rate=FPS,
            track_activation_threshold=0.3,
            minimum_consecutive_frames=1,
            high_conf_det_threshold=0.5,
        )

    def update(self, people: list[Detection]) -> list[tuple[int, Detection]]:
        """(track id, detection) of the next frame's people; those not in a track are left out."""
        if not people:
            self._tracker.update(sv.Detections.empty())
            return []
        tracked = self._tracker.update(
            sv.Detections(
                xyxy=np.array([p.xyxy for p in people], dtype=np.float32),
                confidence=np.array([p.conf for p in people], dtype=np.float32),
                class_id=np.arange(len(people)),  # which of `people`: the order may change
            )
        )
        pairs = zip(tracked.tracker_id, tracked.class_id, strict=True)
        return [(int(track), people[int(i)]) for track, i in pairs if track >= 0]
