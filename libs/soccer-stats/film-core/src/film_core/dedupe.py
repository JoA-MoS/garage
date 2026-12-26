"""One box for each person."""

import numpy as np
import pandas as pd

from film_core.numbers import TEAM

SAME = 0.5  # of the area both boxes cover together
INSIDE = 0.8  # of the smaller box
MOST = 12  # boxes of one side that can lie between two doubles in a frame


def drop_doubles(placed: pd.DataFrame) -> pd.DataFrame:
    """`placed` without the worse of two boxes of one side that lie on each other.

    A box that was found is better than one filled in, then that of the longer track. Boxes of
    different sides are two people. All who are of no team count as one side.
    """
    people = placed.reset_index(drop=True)
    people = people[people.role != "ball"]
    side = pd.factorize(people.role.map(TEAM).fillna("other"), sort=True)[0]
    group = people.frame.to_numpy(np.int64) * 3 + side
    order = np.argsort(group, kind="stable")
    group, rows = group[order], people.index.to_numpy()[order]
    box = people[["x1", "y1", "x2", "y2"]].to_numpy(float)[order]
    area = (box[:, 2:] - box[:, :2]).prod(axis=1)
    length = people.groupby("track_id").track_id.transform("size")
    better = (~people.interpolated * 1e6 + length).to_numpy()[order]
    drop = np.zeros(len(people), bool)
    for step in range(1, MOST):
        one = np.flatnonzero(group[:-step] == group[step:])
        if not len(one):
            break
        other = one + step
        size = np.minimum(box[one, 2:], box[other, 2:]) - np.maximum(box[one, :2], box[other, :2])
        both = size.clip(min=0).prod(axis=1)
        smaller = np.minimum(area[one], area[other])
        double = both > SAME * (area[one] + area[other] - both)
        double |= both > INSIDE * smaller
        drop[np.where(better[one] < better[other], one, other)[double]] = True
    keep = np.ones(len(placed), bool)
    keep[rows[drop]] = False
    return placed[keep]
