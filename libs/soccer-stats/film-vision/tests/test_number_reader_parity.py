"""Compare with the shirt numbers saved from the first version of this code, on real games."""

import os
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from film_core.numbers import clear_numbers
from film_vision.number_reader import read_boxes

pytestmark = [
    pytest.mark.local,
    pytest.mark.gpu,
    pytest.mark.filterwarnings("ignore:Importing from timm"),
]

DATA = Path(os.environ.get("GAME_FILM_DATA") or Path.home() / "game-film-data")
FRAMES = (40_000, 52_000)  # enough to compare a thousand clear numbers


@pytest.mark.parametrize("boxes", ["t1.parquet", "pos_v7.parquet"], ids=["first", "second"])
def test_the_same_pictures_give_the_same_numbers(boxes):
    for folder in DATA.glob("_parity/*/"):
        video = DATA / folder.name / "artifacts/prepare/video.mp4"
        if (folder / boxes).exists() and video.exists():
            break
    else:
        pytest.skip("no parity files")
    old = pd.read_parquet(folder / "reads.parquet")
    old = old[old.frame.between(*FRAMES)]
    corners = ["frame", "track_id", "x1", "y1", "x2", "y2"]
    old = old.merge(pd.read_parquet(folder / boxes, columns=corners), on=["frame", "track_id"])
    old["det"] = np.arange(len(old))
    # The saved reads were made from the picture with the number `frame`, also where the boxes
    # beside them belong to the picture before it.
    found = clear_numbers(read_boxes(video, old))
    old, found = old.set_index("det"), found.set_index("det").num.astype(float)
    agree = (old.text == old.text2) & (old.conf + old.conf2 > 0.9)
    clear = old.text.str.fullmatch(r"\d{1,2}") & (agree | (old.conf > 0.9)) & (old.text != "1")
    before = pd.to_numeric(old.text[clear])
    both = pd.DataFrame({"before": before, "now": found}).dropna()
    assert len(both) > 800
    assert (both.before == both.now).mean() >= 0.995
