"""Which shirt number belongs to which track, also where none was read."""

import numpy as np
import pandas as pd

from film_core.numbers import TEAM
from film_core.schema import DET, FPS

FEWEST_READS, SAME_NUMBER = 2, 0.6  # for a track to have a number of its own
WEAK = 0.3  # least score of a read that only supports a number
MAX_GAP = 2.0  # seconds between two tracks of one person
MEET = 3  # frames that they may overlap
REACH, SPEED = 1.5, 3.0  # metres, and metres a second of the gap
GAP_COST = 2.0  # metres that a second of the gap counts for
MARGIN = 1.5  # metres by which another number must fit worse
ENDS = 10  # boxes whose mean is where a track starts or ends


def carry_numbers(
    tracks: pd.DataFrame, reads: pd.DataFrame, halftime_s: float | None = None
) -> pd.DataFrame:
    """The number of each track that has one: `track_id, team, num, src`.

    `src` is `read` if the accepted reads on the track agree, `weak` if only others do, and
    `carried` if it comes from a track of the same team that ends or starts close by. A carried
    number is never one that another track has at the same time, nor one that the track's own
    reads speak against, and is not carried over half-time.
    """
    players = tracks[tracks.role.isin(TEAM)]
    about = _about(players.sort_values("frame", kind="stable"), halftime_s)
    found = players[[DET, "track_id"]].merge(reads[[DET, "text", "conf", "num"]], on=DET)
    found["team"] = found.track_id.map(about.team)
    own, supported = _own_numbers(found)
    about["num"] = own.num.reindex(about.index)
    about["src"] = own.src.reindex(about.index)
    _carry(about, supported)
    ids = about[about.num.notna()].rename_axis("track_id").reset_index()
    return ids[["track_id", "team", "num", "src"]].astype({"num": "int64"})


def _about(players: pd.DataFrame, halftime_s: float | None) -> pd.DataFrame:
    tracks = players.groupby("track_id")
    head = tracks.head(ENDS).groupby("track_id")[["X", "Y"]].mean()
    tail = tracks.tail(ENDS).groupby("track_id")[["X", "Y"]].mean()
    about = tracks.agg(start=("frame", "min"), end=("frame", "max"), role=("role", "first"))
    about = about.join(head.add_suffix("0")).join(tail.add_suffix("1"))
    about["team"] = about.pop("role").map(TEAM)
    half_time = np.inf if halftime_s is None else halftime_s * FPS
    about["second_half"] = about.start >= half_time
    return about


def _own_numbers(found: pd.DataFrame) -> tuple[pd.DataFrame, dict[int, set[int]]]:
    """Numbers read on the tracks themselves, and all those that a track's reads support."""
    accepted = found[found.num.notna()]
    own = _most_read(accepted).assign(src="read")
    # A read that was not accepted still speaks for a number that somebody in the team wears.
    worn = set(zip(accepted.team, accepted.num.astype(int), strict=True))
    maybe = found[found.text.str.fullmatch(r"\d{1,2}") & (found.conf > WEAK)]
    maybe = maybe.assign(num=maybe.text.astype(int))
    known = [pair in worn for pair in zip(maybe.team, maybe.num, strict=True)]
    maybe = maybe[np.array(known, bool)]
    weak = _most_read(maybe).assign(src="weak")
    own = pd.concat([own, weak[~weak.index.isin(own.index)]])
    return own, maybe.groupby("track_id").num.agg(set).to_dict()


def _most_read(found: pd.DataFrame) -> pd.DataFrame:
    counts = found.groupby(["track_id", "team", "num"]).size().rename("n").reset_index()
    share = counts.n / counts.groupby("track_id").n.transform("sum")
    return counts[(counts.n >= FEWEST_READS) & (share >= SAME_NUMBER)].set_index("track_id")


def _carry(about: pd.DataFrame, supported: dict[int, set[int]]) -> None:
    pairs = _neighbours(about)
    num = about.num.fillna(-1).to_numpy(int)
    team, start, end = (about[name].to_numpy() for name in ("team", "start", "end"))
    supports = [supported.get(track) for track in about.index]
    times: dict[tuple[str, int], list[int]] = {}
    for i in np.flatnonzero(num >= 0):
        times.setdefault((team[i], num[i]), []).append(i)
    src = about.src.to_numpy(object)
    changed = True
    while changed:
        changed = False
        open_ = [
            (cost, to, num[other])
            for cost, one, two in pairs
            for to, other in ((one, two), (two, one))
            if num[to] < 0 <= num[other]
        ]
        best: dict[int, dict[int, float]] = {}
        for cost, to, n in open_:
            best.setdefault(to, {}).setdefault(n, cost)
        for cost, to, n in open_:
            if num[to] >= 0:
                continue
            if any(other < cost + MARGIN for n2, other in best[to].items() if n2 != n):
                continue
            if supports[to] and n not in supports[to]:
                continue
            others = times[team[to], n]
            if any(start[k] <= end[to] and end[k] >= start[to] for k in others):
                continue
            num[to], src[to] = n, "carried"
            others.append(to)
            changed = True
    about["num"] = np.where(num >= 0, num, np.nan)
    about["src"] = src


def _neighbours(about: pd.DataFrame) -> list[tuple[float, int, int]]:
    """Pairs of tracks that may be one person, with how badly they fit, the best first."""
    start, end = about.start.to_numpy(), about.end.to_numpy()
    first, last = about[["X0", "Y0"]].to_numpy(), about[["X1", "Y1"]].to_numpy()
    group = about.groupby(["team", "second_half"]).ngroup().to_numpy()
    order = np.argsort(start, kind="stable")
    pairs = []
    for one in range(len(about)):
        low, high = np.searchsorted(start[order], [end[one] - MEET, end[one] + MAX_GAP * FPS + 1])
        two = order[low:high]
        two = two[(group[two] == group[one]) & (two != one)]
        gap = np.maximum(start[two] - end[one], 0) / FPS
        distance = np.hypot(*(first[two] - last[one]).T)
        near = distance < REACH + SPEED * gap
        cost = distance + GAP_COST * gap
        pairs += [(float(c), one, int(k)) for c, k in zip(cost[near], two[near], strict=True)]
    return sorted(pairs)
