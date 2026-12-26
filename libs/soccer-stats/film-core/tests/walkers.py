"""People who walk about a made-up field, as the tables the tracking takes."""

import numpy as np
import pandas as pd

from film_core.field import Field
from film_core.settings import FieldSettings

FIELD = Field.of(FieldSettings(length_m=70, width_m=50, snap_lines=[]))
CAMERA = (0.0, -32.0, 4.0)


def walk(track, role, X, Y, start=0.0, end=10.0) -> pd.DataFrame:
    """One track; X and Y are numbers or functions of the time in seconds."""
    frame = np.arange(round(start * 30), round(end * 30))
    t = frame / 30
    X, Y = (np.broadcast_to(v(t) if callable(v) else v, len(t)).astype(float) for v in (X, Y))
    middle, feet = 960 + 25 * np.nan_to_num(X), 540 - 15 * np.nan_to_num(Y)
    return pd.DataFrame(
        {
            "frame": frame, "t": t, "track_id": track, "track0": track, "role": role,
            "x1": middle - 10, "y1": feet - 60, "x2": middle + 10, "y2": feet,
            "conf": 0.9, "interpolated": False, "X": X, "Y": Y, "lost": False,
        }
    )  # fmt: skip


def together(*walks) -> pd.DataFrame:
    people = pd.concat(walks).sort_values(["frame", "track_id"], ignore_index=True)
    return people.assign(det=np.arange(len(people)))


def reads(people: pd.DataFrame, *found) -> pd.DataFrame:
    """`found`: (track, number, first second, how many), one read every half second."""
    rows = []
    for track, num, start, count in found:
        own = people[people.track_id == track].set_index("frame")
        for frame in round(start * 30) + 15 * np.arange(count):
            box = own.loc[frame]
            rows.append((box.det, box.role, str(num), 0.95, num))
    table = pd.DataFrame(rows, columns=["det", "side", "text", "conf", "num"])
    return table.astype({"det": "int64", "text": "str", "conf": "float64", "num": "Int64"})


def ids_of(result: pd.DataFrame, before: pd.DataFrame, track: int) -> list[int]:
    """Which ids the boxes of a track have now, in order of time."""
    dets = before[before.track_id == track].sort_values("frame").det
    return result.set_index("det").track_id.reindex(dets).dropna().astype(int).unique().tolist()
