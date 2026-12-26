"""Follow people by where they stand on the field instead of where their box is in the picture.

So the camera's turning and tiny boxes far away do not break tracks.
"""

from collections.abc import Callable
from itertools import pairwise

import numpy as np
import pandas as pd
from scipy.optimize import linear_sum_assignment

from film_core.numbers import TEAM
from film_core.schema import FPS

REACH = 0.7  # metres that somebody may be from where they are expected,
SPEED = 4.0  # and so much more for every second they were not seen, in metres
MOST_REACH = 7.0  # metres
FOOT_JITTER, FOCAL = 3.5, 1400.0  # pixels: a box's lower edge, and a usual focal length
FASTEST = 9.0  # metres a second
FORGET = 0.7  # seconds in which the last known speed loses most of its worth
TOO_FAR = 1e6
REPORT = 3000  # frames


def retrack(
    placed: pd.DataFrame,
    camera_m: tuple[float, float, float],
    memory_s: float = 5.0,
    halftime_s: float | None = None,
    on_progress: Callable[[int, int], None] | None = None,
) -> pd.DataFrame:
    """`placed` with a new `track_id`; the old one is in `cut_id`.

    A track ends when its person is not seen for `memory_s`, and at half-time. It never goes on
    with another side: ours, theirs, officials and uncertain people are apart.

    `camera_m` is where the camera stands. A pixel at the far side is half a metre of depth but
    centimetres sideways, so people may be off by more in depth than sideways.

    A box without a position stays on the track that had its old id, whose place and speed are
    then not changed.
    """
    order = np.argsort(placed.frame.to_numpy(), kind="stable")
    frame = placed.frame.to_numpy()[order]
    at = placed[["X", "Y"]].to_numpy(float)[order]
    old = placed.track_id.to_numpy()[order]
    side = pd.factorize(placed.role.map(TEAM).fillna(placed.role), sort=True)[0][order]
    half_time = np.inf if halftime_s is None else halftime_s * FPS
    new = np.full(len(placed), -1)
    edges = np.flatnonzero(np.r_[True, np.diff(frame) > 0, True]) if len(frame) else [0]
    live, unused = _Live.none(), 0
    for i, (start, end) in enumerate(pairwise(edges)):
        now, here = frame[start], slice(start, end)
        keep = now - live.seen <= memory_s * FPS
        if now >= half_time:
            keep &= live.seen >= half_time
        live = live.only(keep)
        track, box = _match(live, now, at[here], side[here], old[here], camera_m)
        live.move(track, now, at[here][box], old[here][box])
        ids = np.full(end - start, -1)
        ids[box] = live.id[track]
        fresh = np.flatnonzero(ids < 0)
        ids[fresh] = unused + np.arange(len(fresh))
        unused += len(fresh)
        live = live.plus(now, at[here][fresh], side[here][fresh], old[here][fresh], ids[fresh])
        new[order[here]] = ids
        if on_progress and i % REPORT == 0:
            on_progress(int(start), len(frame))
    if on_progress:
        on_progress(len(frame), len(frame))
    return placed.assign(cut_id=placed.track_id, track_id=new)


class _Live:
    """The tracks that may still go on, one row for each."""

    def __init__(self, at, speed, placed, seen, side, old, id):
        self.at, self.speed = at, speed  # metres, metres a second; NaN before the first position
        self.placed, self.seen = placed, seen  # last frame with a position, and with a box
        self.side, self.old, self.id = side, old, id

    @classmethod
    def none(cls) -> "_Live":
        whole = [np.zeros(0, int) for _ in range(5)]
        return cls(np.zeros((0, 2)), np.zeros((0, 2)), *whole)

    def only(self, keep) -> "_Live":
        return self if keep.all() else _Live(*(v[keep] for v in vars(self).values()))

    def plus(self, now, at, side, old, id) -> "_Live":
        if not len(id):
            return self
        frames = np.full(len(id), now)
        new = (at, np.zeros_like(at), frames, frames, side, old, id)
        both = zip(vars(self).values(), new, strict=True)
        return _Live(*(np.concatenate(pair) for pair in both))

    def move(self, track, now, at, old) -> None:
        self.seen[track], self.old[track] = now, old
        placed = np.isfinite(at).all(axis=1)
        track, at = track[placed], at[placed]
        seconds = np.maximum(now - self.placed[track], 1)[:, None] / FPS
        speed = ((at - self.at[track]) / seconds).clip(-FASTEST, FASTEST)
        weight = np.where(seconds < 0.2, 0.3, 0.1)
        # Without an earlier position nothing is known about the speed.
        change = np.nan_to_num(weight * (speed - self.speed[track]))
        self.speed[track] += change
        self.at[track], self.placed[track] = at, now


def _match(live: _Live, now, at, side, old, camera_m) -> tuple[np.ndarray, np.ndarray]:
    """Which track goes on with which box."""
    if not len(live.id):
        return np.zeros(0, int), np.zeros(0, int)
    lost = (now - live.placed) / FPS
    expected = live.at + live.speed * (lost * np.exp(-lost / FORGET))[:, None]
    away = expected - camera_m[:2]
    far = np.maximum(np.hypot(*away.T), 1.0)
    away /= far[:, None]
    depth_error = FOOT_JITTER * far**2 / (FOCAL * camera_m[2])
    sideways = np.minimum(REACH + SPEED * lost, MOST_REACH)
    deep = np.minimum(REACH + depth_error + SPEED * lost, MOST_REACH)
    step = at[None] - expected[:, None]
    along = (step * away[:, None]).sum(axis=2) / deep[:, None]
    across = (step[..., 1] * away[:, :1] - step[..., 0] * away[:, 1:]) / sideways[:, None]
    cost = np.hypot(across, along)
    same = live.side[:, None] == side[None]
    cost = np.where((cost <= 1) & same, cost, TOO_FAR)
    track, box = linear_sum_assignment(cost)
    near = cost[track, box] < TOO_FAR
    track, box = track[near], box[near]
    unplaced_box, unplaced = np.isnan(at).any(axis=1), np.isnan(live.at).any(axis=1)
    if unplaced_box.any() or unplaced.any():
        goes_on = same & (live.old[:, None] == old[None])
        goes_on &= unplaced[:, None] | unplaced_box[None]
        goes_on[track] = goes_on[:, box] = False
        more, more_box = linear_sum_assignment(~goes_on)
        near = goes_on[more, more_box]
        track, box = np.r_[track, more[near]], np.r_[box, more_box[near]]
    return track, box
