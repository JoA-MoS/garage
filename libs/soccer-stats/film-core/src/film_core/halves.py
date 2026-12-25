"""When half-time was and which end each team defends, from where the teams stand."""

from dataclasses import dataclass
from typing import Literal

import numpy as np
import pandas as pd

# All are judgements but for what is said. Over the ranges tried, half-time moved by no more than
# 15 s on two whole games, each with a break of several minutes, and the ends stayed the same.
BIN = 10.0  # seconds; tried 5-20
FAR_APART = 10.0  # metres between the teams' mean positions; more says no more; tried 5-20
SHORTEST_HALF = 180.0  # seconds; a shorter change of ends is a spell of play. Far less than any
# half, as a recording may start late; tried 60-600
CLEAR_HALF = 0.7  # agreement needed on both sides of half-time; chance gives 0.5. Tried 0.6-0.8
GAIN = 0.05  # and so much more agreement than without a half-time; tried 0.02-0.1
NEARLY = 0.01  # of all the evidence; half-times this close to the best are as good. Tried
# 0.005-0.02

OURS, THEIRS = ("us", "us_gk"), ("them", "them_gk")


@dataclass(frozen=True)
class HalvesGuess:
    halftime_s: float | None  # None if the recording shows one half only
    us_defends_first: Literal["left", "right"] | None  # None if nothing can be told
    agreement: float  # share of the evidence that fits, 0 to 1


def find_halves(placed: pd.DataFrame, halftime_s: float | None = None) -> HalvesGuess:
    """Guess from teams standing nearer the end they defend, and changing ends at half-time.

    `placed` needs `t`, `role` and `X`; leave out people off the field. In the break there is
    little evidence either way, and the guess is the middle of that time. With `halftime_s`
    given, only the ends are guessed.
    """
    times, evidence = _evidence(placed)
    total = np.abs(evidence).sum()
    if not total:
        return HalvesGuess(halftime_s, None, 0.0)
    # Evidence before each possible half-time, and what is left after it.
    before = np.r_[0, np.cumsum(evidence)]
    after = before[-1] - before
    edges = np.r_[times, times[-1] + BIN]
    if halftime_s is None:
        at = _half_time(edges, before, after, np.r_[0, np.cumsum(np.abs(evidence))])
        halftime_s = None if at is None else float(at)
    split = np.searchsorted(edges, halftime_s) if halftime_s is not None else len(edges) - 1
    split = min(split, len(edges) - 1)
    lean = before[split] - after[split]
    first: Literal["left", "right"] = "left" if lean < 0 else "right"
    return HalvesGuess(halftime_s, first, float((1 + abs(lean) / total) / 2))


def _evidence(placed: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Per time bin, how far we stand to the right of them, weighted by how many are seen."""
    seen = placed[placed.role.isin(OURS + THEIRS) & placed.X.notna()]
    if seen.empty:
        return np.empty(0), np.empty(0)
    bins = (seen.t // BIN).astype(int)
    side = np.where(seen.role.isin(OURS), "us", "them")
    X = seen.X.groupby([bins, side])
    mean, count = X.mean().unstack(), X.size().unstack()
    if len(mean.columns) < 2:
        return np.empty(0), np.empty(0)
    every = np.arange(bins.min(), bins.max() + 1)
    apart = (mean.us - mean.them).clip(-FAR_APART, FAR_APART).reindex(every).fillna(0)
    fewest = count.min(axis=1).where(count.notna().all(axis=1), 0).reindex(every).fillna(0)
    usual = fewest[fewest > 0].median() if (fewest > 0).any() else 1.0
    return every * BIN, (apart * (fewest / usual).clip(upper=1)).to_numpy()


def _half_time(edges, before, after, size) -> float | None:
    """The time that splits the evidence best, or None if one half explains it as well."""
    total = size[-1]
    lean = np.abs(before - after)
    long = (edges - edges[0] >= SHORTEST_HALF) & (edges[-1] - edges >= SHORTEST_HALF)
    if not long.any():
        return None
    best = np.where(long, lean, -1).argmax()
    halves = (before[best], size[best]), (after[best], total - size[best])
    clear = all(n > 0 and (1 + abs(e) / n) / 2 >= CLEAR_HALF for e, n in halves)
    if not clear or before[best] * after[best] >= 0:
        return None
    if (lean[best] - lean[-1]) / total / 2 < GAIN:
        return None
    # In the break the evidence hardly changes, so its every moment is about as good.
    good = lean >= lean[best] - NEARLY * total
    start = best - np.argmin(good[best::-1]) + 1 if not good[: best + 1].all() else 0
    end = best + np.argmin(good[best:]) - 1 if not good[best:].all() else len(good) - 1
    return (edges[start] + edges[end]) / 2
