"""Compare with the stretches saved from the first version of this code, on a real game.

Its players are not compared: who it joined to whom depended on the order of stretches that start
in the same frame, and `join_players` works in another way since.
"""

import os
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from film_core.bench import drop_bench
from film_core.dedupe import drop_doubles
from film_core.field import Field
from film_core.field_track import retrack
from film_core.numbers import TEAM
from film_core.settings import FieldSettings
from film_core.stitch import NO_PLAYERS
from film_core.track_split import cut_on_reads

pytestmark = pytest.mark.local

DATA = Path(os.environ.get("GAME_FILM_DATA") or Path.home() / "game-film-data")
# The field and the camera's place that the first version was given for this game.
FIELD = Field.of(FieldSettings(length_m=73.5, width_m=48, snap_lines=[]))
CAMERA = (0, -30.4, 4.05)


@pytest.fixture(scope="module")
def folder():
    folders = [path.parent for path in DATA.glob("_parity/*/t1.parquet")]
    if not folders:
        pytest.skip("no parity files")
    return folders[0]


def boxes(path):
    table = pd.read_parquet(path)
    return table.assign(det=np.arange(len(table))).reset_index(drop=True)


def agreement(ours, theirs) -> float:
    """Share of the boxes whose id goes with the same id of the other version, the worse way."""
    pairs = pd.DataFrame({"ours": np.asarray(ours), "theirs": np.asarray(theirs)})
    counts = pairs.groupby(["ours", "theirs"]).size()
    return min(counts.groupby(way).max().sum() for way in ("ours", "theirs")) / counts.sum()


def test_the_same_stretches(folder):
    placed = boxes(folder / "t1.parquet")
    people = drop_bench(placed, FIELD)
    people = drop_doubles(people[~people.role.isin(NO_PLAYERS)])
    tracks = drop_bench(retrack(people, CAMERA), FIELD)
    reads = pd.read_parquet(folder / "reads.parquet", columns=["frame", "track_id", "conf", "num"])
    ids = placed[["frame", "track_id", "det", "role"]]
    reads = reads.merge(ids, on=["frame", "track_id"])
    reads["num"] = pd.to_numeric(reads.num).astype("Int64")
    # The first version cut only our own stretches.
    tracks = cut_on_reads(tracks, reads[reads.role.map(TEAM) == "us"])

    saved = pd.read_parquet(folder / "t4s.parquet")
    saved = saved[saved.role.isin(TEAM)]
    ours = tracks[tracks.role.isin(TEAM)]
    assert len(ours) == len(saved)
    assert ours.track_id.nunique() == pytest.approx(saved.track_id.nunique(), rel=0.01)
    where = ["frame", "x1", "y1", "x2", "y2"]
    both = ours.merge(saved, on=where, suffixes=("", "_saved"))
    assert agreement(both.track_id, both.track_id_saved) >= 0.99
