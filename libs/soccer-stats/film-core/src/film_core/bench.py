"""Who sits or stands at the benches: substitutes, coaches and parents.

Judged for a whole track, not for a frame, so a player who steps over the line for a throw-in or
a corner stays a player.
"""

import numpy as np
import pandas as pd
from scipy.ndimage import binary_dilation, gaussian_filter

from film_core.field import Field
from film_core.schema import FPS

STAYS = ("official", "us_gk", "them_gk", "ball")  # found by where they are, so not judged again

SMOOTH = 61  # boxes; far away the position wobbles by metres from frame to frame
STEP, SHORT_STEP = 60, 10  # boxes over which speed is measured
SLOW = 0.7  # metres a second
CELL = 1.0  # metres
AROUND = (12, 14)  # metres beside and behind the field that are looked at
STOOD = 30.0  # seconds that people stood still in a cell, all together

LIVES_THERE = 0.6  # of the time at the benches
SELDOM_DEEP = 0.1  # of the time well inside the field
MOSTLY_STANDS = 1.0  # metres a second, the median
SHORTEST = 8  # seconds
INSIDE, DEEP = 0.6, 0.3  # of the time in the field, or well inside it, to use the field


def drop_bench(placed: pd.DataFrame, field: Field) -> pd.DataFrame:
    """`placed` without the people who live at the benches.

    The new column `field_track` says whether a track uses the field. Officials and keepers are
    never dropped. Boxes without a position are left out of the judgement.
    """
    known = placed.X.notna() & placed.Y.notna() & (placed.role != "ball")
    people = placed.loc[known, ["track_id", "frame", "t", "X", "Y"]]
    people = people.sort_values(["track_id", "frame"], ignore_index=True)
    people["speed"] = _speed(people)
    X, Y = people.X.abs(), people.Y.abs()
    people["there"] = _at_bench(people, field)
    people["deep"] = (field.half_length - 3 > X) & (field.half_width - 4 > Y)
    people["inside"] = (field.half_length + 1 > X) & (field.half_width + 1 > Y)
    tracks = people.groupby("track_id")
    share = tracks[["there", "deep", "inside"]].mean()
    lasts = tracks.t.max() - tracks.t.min()
    bench = (share.there > LIVES_THERE) & (share.deep < SELDOM_DEEP) & (lasts > SHORTEST)
    bench &= tracks.speed.median() < MOSTLY_STANDS
    uses_field = ~bench & ((share.inside > INSIDE) | (share.deep > DEEP))
    drop = placed.track_id.isin(bench.index[bench]) & ~placed.role.isin(STAYS)
    result = placed.assign(field_track=placed.track_id.isin(uses_field.index[uses_field]))
    return result[~drop]


def _speed(people: pd.DataFrame) -> np.ndarray:
    tracks = people.groupby("track_id")
    smooth = tracks[["X", "Y"]].rolling(SMOOTH, center=True, min_periods=1).median()
    smooth = smooth.reset_index(drop=True).assign(t=people.t)
    by_track = smooth.groupby(people.track_id)
    step = by_track.diff(STEP).fillna(by_track.diff(SHORT_STEP))
    speed = np.hypot(step.X, step.Y) / step.t.where(step.t > 0)
    return speed.fillna(0).to_numpy()


def _at_bench(people: pd.DataFrame, field: Field) -> np.ndarray:
    """Whether each box is where people stand still near the lines for long."""
    X, Y = people.X.to_numpy(), people.Y.to_numpy()
    reach = np.array([field.half_length + AROUND[0], field.half_width + AROUND[1]])
    size = (2 * reach / CELL).astype(int)
    cell = np.trunc((np.c_[X, Y] + reach) / CELL).clip(0, size - 1).astype(int)
    near_line = (np.abs(Y) > field.half_width - 4) | (np.abs(X) > field.half_length - 1)
    # Keepers stand still too.
    at_goal = (np.abs(X) > field.half_length - 8) & (np.abs(Y) < 10)
    still = (people.speed.to_numpy() < SLOW) & near_line & ~at_goal
    stood = np.zeros(size)
    np.add.at(stood, tuple(cell[still].T), 1 / FPS)
    zone = gaussian_filter(stood, 1.0, mode="mirror") > STOOD
    return binary_dilation(zone, np.ones((3, 3)))[tuple(cell.T)]
