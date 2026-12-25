"""Shirt numbers: from the digits read on single pictures to the number a player shows."""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass

import numpy as np
import pandas as pd

from film_core.schema import DET, DIGIT_CLASSES, DIGIT_POSITIONS, DIGIT_SCORES, FPS, READS

END = DIGIT_CLASSES - 1  # the class after the ten digits: the text has ended
SURE = 0.9
LISTED = 0.5  # the least score of a number taken from the list,
CLEAR_LEAD = 3  # and how many times the score of the next one it must be
TEAM = {"us": "us", "us_gk": "us", "them": "them", "them_gk": "them"}

FEWEST_READS, SAME_NUMBER = 2, 0.75  # for a track or stretch to have a number of its own

# When a number is somebody's shirt. A crest, a sponsor or half a number is read on several
# players, so also on two at once; a shirt is in one place. Measured on two games, for numbers
# with enough tracks: of a real number's reads at most 3.3% are also elsewhere (one real 7 has
# 11.5%), of a false one's at least 7%. Two boxes closer than APART may be one player.
WORN_TRACKS = 3  # with 2, parts of a game let more false numbers in
AT_ONCE = FPS  # frames; twice as many drop far more real numbers, half as many let false ones in
APART = 3.0  # metres; from 2 to 5 it makes little difference
ELSEWHERE = 0.06  # of the number's reads
SHORT_GAP = 8 * FPS


@dataclass(frozen=True)
class TeamNumbers:
    """How one team's numbers were decided. Apart from `typed` it holds only what was read."""

    typed: bool  # somebody gave a list
    used: list[int]  # without a list: the numbers that are surely shirts
    unsure: list[int]  # without a list: read on enough tracks, but also in two places at once
    unlisted: list[int]  # with a list: surely shirts, but not on it


def clear_numbers(digits: pd.DataFrame) -> pd.DataFrame:
    """`det, text, conf, num`: `num` is what is read clearly, whoever wears it."""
    return _clear(*_both_pictures(digits))


def _both_pictures(digits: pd.DataFrame) -> tuple[pd.Series, np.ndarray, np.ndarray]:
    first, second = (digits[digits.crop == crop].sort_values(DET) for crop in (0, 1))
    if len(digits) != 2 * len(first) or first[DET].tolist() != second[DET].tolist():
        raise ValueError("every box needs the scores of its two pictures")
    return first[DET].reset_index(drop=True), _scores(first), _scores(second)


def _clear(dets: pd.Series, wide: np.ndarray, narrow: np.ndarray) -> pd.DataFrame:
    text, conf = _texts(wide)
    text2, conf2 = _texts(narrow)
    agree = (text == text2) & (conf + conf2 > SURE)
    clear = np.isin([len(t) for t in text], (1, 2)) & (agree | (conf > SURE))
    num = np.array([int(t) if ok else -1 for t, ok in zip(text, clear, strict=True)], int)
    num[num == 1] = -1  # an arm or a sash looks like a 1
    return pd.DataFrame({DET: dets, "text": text, "conf": conf, "num": _numbers(num)})


def _numbers(num: np.ndarray) -> pd.Series:
    return pd.Series(num, dtype="Int64").mask(num < 0)


def score_numbers(
    digits: pd.DataFrame, roles: pd.DataFrame, numbers: Mapping[str, Iterable[int]]
) -> tuple[pd.DataFrame, dict[str, TeamNumbers]]:
    """The number on each shirt (the columns of `schema.READS`), and how "us" and "them" did.

    `numbers` has the shirts of both teams. Without a list, the numbers that are surely shirts
    are kept where they are read clearly, and no others. With a list, only its numbers count,
    and an unclear read becomes the one that clearly fits best, unless that puts the number in
    two places at once. Only teams get numbers. `roles` has `role, frame, X, Y, lost` by det;
    the tracks are those of `digits`, from before any cut, so that one player counts once.
    """
    dets, wide, narrow = _both_pictures(digits)
    reads = _clear(dets, wide, narrow)
    about = roles.set_index(DET)[["role", "frame", "X", "Y", "lost"]].reindex(dets)
    about = about.reset_index(drop=True)
    side = about.role.fillna("none")
    places = about[["frame", "X", "Y"]].assign(
        team=side.map(TEAM), track_id=digits[digits.crop == 0].sort_values(DET).track_id.to_numpy()
    )
    places.loc[about.lost.eq(True), ["X", "Y"]] = np.nan
    clear = reads.num.fillna(-1).to_numpy(int)
    evidence = number_evidence(places.assign(num=reads.num))

    num = np.full(len(reads), -1)
    decided = {}
    for team in ("us", "them"):
        ours = (places.team == team).to_numpy()
        listed = sorted(set(numbers.get(team, ())))
        seen = evidence[evidence.index.get_level_values("team") == team].droplevel("team")
        seen = seen[seen.tracks >= WORN_TRACKS]
        single = seen.elsewhere <= ELSEWHERE
        worn, unsure = seen.index[single].tolist(), seen.index[~single].tolist()
        if not listed:
            num[ours] = np.where(np.isin(clear, worn), clear, -1)[ours]
            decided[team] = TeamNumbers(False, worn, unsure, [])
            continue
        # A shirt missing from the list still takes the reads that fit it best, so that they do
        # not go to somebody else.
        known = sorted({*listed, *worn})
        fitted = _fitted(wide, narrow, known)
        open_ = ours & ~np.isin(clear, known) & (reads.text != "1").to_numpy()
        found = np.where(open_, fitted, clear)
        after = number_evidence(places.assign(num=_numbers(found))[ours])
        crowded = after.index.get_level_values("num")[after.elsewhere > ELSEWHERE]
        found[open_ & np.isin(found, crowded)] = -1
        num[ours] = np.where(np.isin(found, listed) & (found != 1), found, -1)[ours]
        decided[team] = TeamNumbers(True, [], [], sorted(set(worn) - set(listed)))
    table = reads.assign(side=side, num=_numbers(num))
    return table[list(READS)].astype(READS), decided


def number_evidence(reads: pd.DataFrame) -> pd.DataFrame:
    """What speaks for each `num` of each `team`: a table by (team, num).

    `reads` is how often it is read, `tracks` on how many tracks it is the usual one, and
    `elsewhere` the share of its reads that have the same number on another track of the team
    within a second and more than 3 m away. A read without a known place counts as far away.
    """
    reads = reads.dropna(subset=["team", "num"]).sort_values(["team", "num", "frame"])
    reads = reads.reset_index(drop=True)
    group = reads.groupby(["team", "num"]).ngroup().to_numpy()
    frame, track = reads.frame.to_numpy(float), reads.track_id.to_numpy()
    place = reads[["X", "Y"]].to_numpy(float)
    elsewhere = np.zeros(len(reads), bool)
    for step in range(1, len(reads)):
        near = (group[:-step] == group[step:]) & (frame[step:] - frame[:-step] <= AT_ONCE)
        one = np.flatnonzero(near)
        if not len(one):
            break
        other = one + step
        distance = np.linalg.norm(place[one] - place[other], axis=1)
        apart = (track[one] != track[other]) & ~(distance <= APART)
        elsewhere[one[apart]] = elsewhere[other[apart]] = True
    found = reads.assign(elsewhere=elsewhere).groupby(["team", "num"])
    table = found.agg(reads=("num", "size"), elsewhere=("elsewhere", "mean"))
    usual = {team: _own_numbers(rows, "track_id") for team, rows in reads.groupby("team")}
    tracks = [int((usual[team] == num).sum()) for team, num in table.index]
    return table.assign(tracks=np.array(tracks, int))


def _fitted(wide: np.ndarray, narrow: np.ndarray, known: list[int]) -> np.ndarray:
    """The known number each box clearly shows best on both pictures, or -1."""
    best, score, runner_up = _best_listed(wide, known)
    best2, *_ = _best_listed(narrow, known)
    fits = (best == best2) & (score > LISTED) & (score > CLEAR_LEAD * runner_up)
    return np.where(fits, best, -1)


def _scores(digits: pd.DataFrame) -> np.ndarray:
    scores = digits[list(DIGIT_SCORES)].to_numpy(float)
    return scores.reshape(-1, DIGIT_POSITIONS, DIGIT_CLASSES)


def _texts(p: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The likeliest text of each picture, and how sure it is."""
    best, top = p.argmax(axis=2), p.max(axis=2)
    ended = best == END
    length = np.where(ended.any(axis=1), ended.argmax(axis=1), DIGIT_POSITIONS)
    used = np.arange(DIGIT_POSITIONS) <= length[:, None]  # the end counts as well
    conf = np.where(used, top, 1).prod(axis=1) * (length > 0)
    rows = zip(best.tolist(), length.tolist(), strict=True)
    return np.array(["".join(map(str, row[:n])) for row, n in rows], object), conf


def _best_listed(p: np.ndarray, listed: list[int]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The listed number that fits each picture best, its score and that of the next one.

    A lone digit is what is left of any number that starts or ends with it, so those share it.
    """
    ends = p[:, 1, END]
    texts = [str(n) for n in listed]
    scores = np.zeros((len(p), len(listed) + 1))  # the last stays 0: a list of one has no next
    for i, text in enumerate(texts):
        if len(text) == 1:
            scores[:, i] = p[:, 0, int(text)] * ends
            continue
        scores[:, i] = p[:, 0, int(text[0])] * p[:, 1, int(text[1])] * p[:, 2, END]
        for digit in set(text):
            fitting = sum(digit in (other[0], other[-1]) for other in texts)
            scores[:, i] += p[:, 0, int(digit)] * ends / fitting
    best = scores[:, :-1].argmax(axis=1) if len(p) else np.zeros(0, int)
    top = np.sort(scores, axis=1)
    return np.array(listed)[best], top[:, -1], top[:, -2]


def _own_numbers(reads: pd.DataFrame, by: str) -> pd.Series:
    """The number most of the reads of a track or stretch agree on, for those that have one."""
    counts = reads.dropna(subset="num").groupby([by, "num"]).size().rename("n").reset_index()
    share = counts.n / counts.groupby(by).n.transform("sum")
    return counts[(counts.n >= FEWEST_READS) & (share >= SAME_NUMBER)].set_index(by).num


def person_for[T](num: int | None, roster: Iterable[tuple[int, T]]) -> T | None:
    """Who on the roster of (number, person) wears `num`; None if nobody or more than one does."""
    wearers = [person for number, person in roster if number == num]
    return wearers[0] if len(wearers) == 1 else None


def shown_numbers(stitched: pd.DataFrame, reads: pd.DataFrame) -> pd.DataFrame:
    """Which stretches show a number: `frag_id, num`.

    A stretch shows what is read on it. Short stretches without reads, between two of the same
    player that show the same number, show it too. `track_id` in `stitched` is the player. Two
    players may show one number at the same time: `stitch.player_numbers` settles that.
    """
    boxes = stitched[stitched.role.isin(TEAM)]
    own = _own_numbers(boxes[[DET, "frag_id"]].merge(reads[[DET, "num"]], on=DET), "frag_id")
    parts = boxes.groupby("frag_id").agg(
        player=("track_id", "first"),
        start=("frame", "min"),
        end=("frame", "max"),
    )
    parts["read"] = own.reindex(parts.index)
    shown = own.astype(int).to_dict()
    for _, stretches in parts.sort_values(["player", "start"]).groupby("player"):
        before, between = None, []
        for part in stretches.itertuples():
            if pd.isna(part.read):
                between.append(part)
                continue
            if (
                before is not None
                and part.read == before.read
                and part.start - before.end < SHORT_GAP
            ):
                shown |= {unread.Index: int(part.read) for unread in between}
            before, between = part, []
    found = pd.DataFrame(sorted(shown.items()), columns=["frag_id", "num"])
    return found.astype({"frag_id": "int64", "num": "int64"})
