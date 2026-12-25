"""Cut tracks where the shirt changes: the box slid from one person to another as they crossed."""

from itertools import pairwise

import numpy as np
import pandas as pd

from film_core.schema import DET, FPS

# Shirts are sampled three times a second. All three are judgements; over the ranges tried on two
# whole games, the agreement with people labelled by eye stayed within a point.
LOOK = 5  # samples before and after a possible cut, under two seconds; tried 4-7
CLEAR = 3  # at least so many of them must agree, and cuts are as far apart; tried 2-4
AGREE = 0.7  # and more than this share, so one in five may be misread; tried 0.6-0.79


def split_tracks(people: pd.DataFrame, sample_sides: pd.DataFrame) -> pd.DataFrame:
    """`people` with a new `track_id` after every change of side; the old one is in `track0`.

    `sample_sides` says what the shirt means in some of the boxes (`colour_groups.classify`).
    Samples without a meaning are passed over.
    """
    ids = people.track_id.to_numpy()
    result = people.assign(track_id=ids.copy(), track0=ids)
    known = sample_sides[sample_sides.means.notna() & sample_sides[DET].isin(people[DET])]
    known = known.sort_values(["track_id", "frame"])
    codes = pd.Series(pd.factorize(known.means, sort=True)[0], index=known.index)
    rows = people.groupby("track_id").indices
    frames, new = people.frame.to_numpy(), ids.copy()
    unused = ids.max(initial=-1) + 1
    for track, samples in known.groupby("track_id"):
        cuts = _cuts(codes[samples.index].to_numpy(), samples.frame.to_numpy())
        if not cuts:
            continue
        piece = np.searchsorted(cuts, frames[rows[track]])
        new[rows[track]] = np.where(piece > 0, unused + piece - 1, track)
        unused += len(cuts)
    result["track_id"] = new
    return result


def _cuts(codes: np.ndarray, frames: np.ndarray) -> list[int]:
    """The last frames before each change, in order."""
    if len(codes) < 2 * CLEAR or (codes == codes[0]).all():
        return []
    found = []
    for i in range(CLEAR, len(codes) - CLEAR + 1):
        before, after = codes[max(0, i - LOOK) : i], codes[i : i + LOOK]
        old, new = np.bincount(before).argmax(), np.bincount(after).argmax()
        n_old, n_new = (before == old).sum(), (after == new).sum()
        clear = min(n_old, n_new) >= CLEAR
        if old != new and clear and n_old > AGREE * len(before) and n_new > AGREE * len(after):
            found.append((n_old + n_new + (codes[i - 1] == old) + (codes[i] == new), i))
    chosen: list[int] = []
    for _, i in sorted(found, reverse=True):  # the clearest first
        if all(abs(i - other) >= CLEAR for other in chosen):
            chosen.append(i)
    edges = [0, *sorted(chosen), len(codes)]
    for start, end in pairwise(edges):
        chosen += [start + i for i in _slow_changes(codes[start:end])]
    return [int(frames[i - 1] + frames[i]) // 2 for i in sorted(chosen)]


def _slow_changes(codes: np.ndarray) -> list[int]:
    """Changes with mixed samples around them, which a look at the nearest few does not show.

    Cuts where most samples then agree with their own part, and does the same in each part.
    """
    if len(codes) < 2 * CLEAR or (codes == codes[0]).all():
        return []
    before = np.cumsum(np.eye(codes.max() + 1, dtype=int)[codes], axis=0)
    after = before[-1] - before
    agree = before.max(axis=1) + after.max(axis=1)
    agree[: CLEAR - 1] = agree[-CLEAR:] = 0
    last = int(agree.argmax())
    old, new = before[last], after[last]
    clear = old.max() > AGREE * old.sum() and new.max() > AGREE * new.sum()
    if not clear or old.argmax() == new.argmax() or agree[last] < before[-1].max() + CLEAR:
        return []
    cut = last + 1
    return [*_slow_changes(codes[:cut]), cut, *(cut + i for i in _slow_changes(codes[cut:]))]


SURE = 0.9  # the least score of a read that can cut a stretch
READS, WITHIN = 3, 3 * FPS  # so many of one number within so many frames,
PURE = 0.8  # and this share of all reads there
MISSED = 0.5  # metres that a second without a box counts for
HANDED_ON = 100.0  # metres that a change of the tracker's own id counts for


def cut_on_reads(tracks: pd.DataFrame, reads: pd.DataFrame) -> pd.DataFrame:
    """`tracks` with a new `track_id` after every change of the number that is read on them.

    The box went from one person to another somewhere between the two readings: most likely where
    the picture tracker had changed its id (`cut_id`, if there), or where the place jumped.
    """
    result = tracks.copy()
    found = reads.loc[reads.num.notna(), [DET, "conf", "num"]].astype({"num": int})
    found = tracks[[DET, "track_id", "frame"]].merge(found, on=DET)
    found = found[found.groupby("track_id").num.transform("nunique") > 1]
    if found.empty:
        return result
    unused = tracks.track_id.max() + 1
    rows = tracks.reset_index(drop=True).groupby("track_id").indices
    frames, new = tracks.frame.to_numpy(), tracks.track_id.to_numpy().copy()
    for track, own in found.sort_values(["track_id", "frame"]).groupby("track_id"):
        here = rows[track][np.argsort(frames[rows[track]], kind="stable")]
        cuts = [
            _hand_over(tracks.iloc[here], one, two)
            for (one, num), (two, other) in pairwise(_steady_reads(own))
            if num != other
        ]
        piece = np.searchsorted(cuts, frames[here], side="right")
        new[here] = np.where(piece > 0, unused + piece - 1, track)
        unused += len(cuts)
    result["track_id"] = new
    return result


def _steady_reads(own: pd.DataFrame) -> list[tuple[int, int]]:
    """Moments at which one number is read again and again: (frame, number)."""
    frame, num, conf = own.frame.to_numpy(), own.num.to_numpy(), own.conf.to_numpy()
    found, i = [], 0
    while i < len(frame):
        end = np.searchsorted(frame, frame[i] + WITHIN)
        sure = np.arange(i, end)[conf[i:end] >= SURE]
        values, counts = np.unique(num[sure], return_counts=True)
        if len(sure) and counts.max() >= max(READS, PURE * (end - i)):
            most = values[counts.argmax()]
            found.append((int(np.median(frame[sure[num[sure] == most]])), int(most)))
        i = end
    return found


def _hand_over(track: pd.DataFrame, one: int, two: int) -> int:
    """The first frame of the second person, seen after frame `one` and at `two`."""
    frame = track.frame.to_numpy()
    part = track.iloc[np.searchsorted(frame, one) : np.searchsorted(frame, two, side="right")]
    step = np.hypot(part.X.diff(), part.Y.diff()).fillna(0)
    step += MISSED * part.frame.diff() / FPS
    if "cut_id" in part:
        step += HANDED_ON * (part.cut_id != part.cut_id.shift())
    return int(part.frame.iloc[1 + step.to_numpy()[1:].argmax()])
