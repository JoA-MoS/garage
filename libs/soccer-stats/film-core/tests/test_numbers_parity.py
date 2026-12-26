"""Compare with the shirt numbers saved from the first version of this code, on real games."""

import os
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from film_core.numbers import TEAM, shown_numbers
from film_core.stitch import OVERLAP

pytestmark = pytest.mark.local

DATA = Path(os.environ.get("GAME_FILM_DATA") or Path.home() / "game-film-data")
# What the first version made its choice from: the joined stretches and the reads on them.
STEPS = (("t5.parquet", "t4s_reads.parquet"), ("v10.parquet", "v9p_reads.parquet"))


@pytest.mark.parametrize(("stretches", "reads"), STEPS, ids=["first", "second"])
def test_the_same_stretches_show_the_same_numbers(stretches, reads):
    folders = [path.parent for path in DATA.glob(f"_parity/*/{stretches}")]
    if not folders:
        pytest.skip("no parity files")
    folder = folders[0]
    boxes = pd.read_parquet(
        folder / stretches, columns=["frame", "track_id", "frag_id", "role"]
    ).reset_index(drop=True)
    boxes["det"] = np.arange(len(boxes))
    found = pd.read_parquet(folder / reads, columns=["frame", "track_id", "num"])
    found = found.rename(columns={"track_id": "frag_id"}).merge(
        boxes[["frame", "frag_id", "det"]].drop_duplicates(["frame", "frag_id"])
    )
    found["num"] = pd.to_numeric(found.num).astype("Int64")
    saved = pd.read_parquet(folder / "show.parquet").set_index("frag_id").num
    shown = shown_numbers(boxes, found).set_index("frag_id").num
    assert len(saved) and shown.reindex(saved.index).tolist() == saved.tolist()
    # The first version left out here whole stretches whose number another one showed at some of the
    # time. Now that is settled later, for each moment, so there are more, but only such ones.
    parts = boxes.groupby("frag_id").agg(
        role=("role", "first"), start=("frame", "min"), end=("frame", "max")
    )
    parts = parts.assign(team=parts.role.map(TEAM), num=shown).dropna(subset="num").reset_index()
    old = parts.frag_id.isin(saved.index)
    both = parts[~old].merge(parts[old], on=["team", "num"], suffixes=("", "_old"))
    shared = both[["end", "end_old"]].min(axis=1) - both[["start", "start_old"]].max(axis=1)
    assert set(parts.frag_id[~old]) == set(both.frag_id[shared > OVERLAP])
