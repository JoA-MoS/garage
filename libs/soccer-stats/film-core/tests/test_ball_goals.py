"""The ball around the goals of real games, against where people saw it on the pictures.

Needs `_truth_ball/goals.parquet` in the folder with the games: one row for each searched frame from
3 s before to 5 s after a goal in which the ball can be seen, with `game` (the game's folder), `goal`
(its number), `t` (of the goal, in seconds), `frame`, and `u`, `v` (the ball in the picture).
"""

import os
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from film_core.ball_path import choose_path
from film_core.camera import Camera
from film_core.field import Field
from film_core.settings import GameSettings

pytestmark = pytest.mark.local

DATA = Path(os.environ.get("GAME_FILM_DATA") or Path.home() / "game-film-data")
TRUTH = DATA / "_truth_ball" / "goals.parquet"
CLOSE = 25  # pixels
# Shares of the frames. Measured: 0.97 raw; before the goal 0.82 right and 0.01 wrong, after it 0.89
# and 0.01.
RAW = 0.95
BEFORE, AFTER = (0.78, 0.03), (0.84, 0.03)  # at least right, at most wrong


@pytest.fixture(scope="module")
def goals():
    """The frames of the truth, with whether the ball is in the raw file, on the path, or neither."""
    if not TRUTH.exists():
        pytest.skip("no file with the ball at the goals")
    parts = []
    for game, truth in pd.read_parquet(TRUTH).groupby("game"):
        made = DATA / game / "artifacts"
        settings = (DATA / game / "settings.json").read_text(encoding="utf-8")
        cam = Camera.load(made / "camera/camera.npz")
        cands = pd.read_parquet(made / "ball/candidates.parquet")
        path = choose_path(
            cands,
            pd.read_parquet(made / "tracks/tracks.parquet"),
            cam,
            Field.of(GameSettings.model_validate_json(settings).field),
        )
        path[["pu", "pv"]] = cam.to_image(path.t.to_numpy(float), path[["X", "Y"]].to_numpy(float))
        seen = truth.reset_index().merge(cands, on="frame")
        x, y = (seen.x1 + seen.x2) / 2, (seen.y1 + seen.y2) / 2
        found = seen["index"][np.hypot(x - seen.u, y - seen.v) < CLOSE]
        table = truth.assign(raw=truth.index.isin(found))
        table = table.merge(path[["frame", "pu", "pv"]], on="frame", how="left")
        off = np.hypot(table.pu - table.u, table.pv - table.v)
        parts.append(table.assign(right=off < CLOSE, wrong=off >= CLOSE))
    return pd.concat(parts, ignore_index=True)


def test_the_detector_finds_the_ball_at_the_goals(goals):
    assert goals.raw.mean() >= RAW


def test_the_path_has_the_ball_at_the_goals_and_hardly_ever_something_else(goals):
    before = goals.frame < goals.t * 30
    for rows, right, wrong in ((goals[before], *BEFORE), (goals[~before], *AFTER)):
        table = rows.groupby(["game", "goal"])[["raw", "right", "wrong"]].agg(["sum", "size"])
        assert rows.right.mean() >= right, table
        assert rows.wrong.mean() <= wrong, table
