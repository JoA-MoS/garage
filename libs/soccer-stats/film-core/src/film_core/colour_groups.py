"""Sorts people into groups that wear the same colours. What each group means is the coach's to say.

Works on the table `film_vision.colours.sample_colours` makes: the colours of everybody in every
few frames. Tracks seen well are grouped; then every sample is compared with those groups.
"""

import hashlib
from collections.abc import Iterable
from dataclasses import dataclass

import numpy as np
import pandas as pd

from film_core.schema import DET, FPS, SHARES
from film_core.settings import ColourGroup

SHIRT, SOCKS = ("L", "a", "b"), ("sa", "sb")
FEATURES = (*SHIRT, *SHARES, *SOCKS)
FEATURE_SCALE = pd.Series(
    {"L": 1 / 25, "a": 1 / 8, "b": 1 / 12, "sa": 1 / 8, "sb": 1 / 12} | dict.fromkeys(SHARES, 2.0)
)[list(FEATURES)]  # shares: of their square roots
N_SHIRT = len(SHIRT) + len(SHARES)  # the features before the socks

FEWEST_BOXES, LEAST_HEIGHT = 30, 60  # of a track good enough to make groups from
SMALLEST_GROUP = 3  # tracks
SAME_COLOURS = 1.5  # groups closer than this look the same; 1 is a clear change in one feature
TWO_KITS = 1.5  # times their own spread: groups whose halves are further apart hold two kits
MOST_GROUPS = 10
EXAMPLES = 12

LIGHT_S, LIGHT_STEP_S = 180, 10  # width of the rolling median, and how often it is taken
SIMILAR = 5  # tracks whose socks stand in for missing ones

NEIGHBOURS = 15
NEAR_S = 180
CLASSIFY_S = 60  # samples this close in time are compared with the same ones
MOST_COMPARED = 1500  # samples of one group

SPLIT_SOCK_WEIGHT = 2


@dataclass(frozen=True)
class ProposedGroup:
    id: int
    centre: np.ndarray  # of FEATURES
    spread: float  # typical distance of a track from the centre
    share: float  # of the time of everybody seen well enough to be grouped
    example_dets: list[int]


@dataclass(frozen=True)
class GroupProposal:
    id: str  # changes with who is in which group, and with nothing else
    groups: list[ProposedGroup]  # in order of their ids, so the most seen first until one is split
    members: pd.Series  # track id -> group id, -1 for none
    feature_scale: pd.Series  # what each feature is multiplied by
    tracks: pd.DataFrame  # the features of each track, scaled, and its boxes and typical height
    looks: dict[int, list[int]]  # good tracks: a few of their boxes, spread over their time


@dataclass(frozen=True)
class Answered:
    """The groups after the coach's splits, and the names that were given for them."""

    proposal: GroupProposal
    chain: list[str]  # the proposal's id before any split, and after each
    splits: list[int]
    named: list[ColourGroup]
    outdated: bool  # there are answers, but for other groups: none was used


def propose_groups(samples: pd.DataFrame, people: pd.DataFrame) -> GroupProposal:
    """Group the tracks by what their people wear. The same tables always give the same ids."""
    tracks = _track_features(samples, people)
    good = tracks[(tracks.boxes >= FEWEST_BOXES) & (tracks.height >= LEAST_HEIGHT)]
    members = pd.Series(-1, index=tracks.index, name="group", dtype="int64")
    members[good.index] = _cluster(good[list(FEATURES)].to_numpy())
    members = _by_time(_merge_similar(members, tracks), tracks)
    return _proposal(members, tracks, _looks(people, good.index))


def split_group(proposal: GroupProposal, group_id: int) -> GroupProposal:
    """Cut one group in two, looking at the socks most. The part seen less gets a new id."""
    from sklearn.cluster import KMeans

    inside = proposal.members[proposal.members == group_id].index
    if not len(inside):
        raise ValueError(f"there is no group {group_id}")
    if len(inside) < 2:
        raise ValueError(f"group {group_id} has one track and cannot be split")
    features = proposal.tracks.loc[inside, list(FEATURES)].to_numpy().copy()
    features[:, N_SHIRT:] *= SPLIT_SOCK_WEIGHT
    half = KMeans(2, n_init=10, random_state=0).fit_predict(features)
    boxes = proposal.tracks.boxes[inside].to_numpy()
    less = int(boxes[half == 1].sum() <= boxes[half == 0].sum())
    members = proposal.members.copy()
    members[inside[half == less]] = members.max() + 1
    return _proposal(members, proposal.tracks, proposal.looks)


def apply_answers(
    proposal: GroupProposal, groups: list[ColourGroup], splits: list[int], given_for: str | None
) -> Answered:
    """Split the groups and name them as the coach said, if it was said about these groups.

    `given_for` is the id of the proposal the names were given for: this one, or the one after
    any of the splits. Of the groups split after that, neither part keeps a name.
    """
    steps, renamed = [proposal], []
    try:
        for group_id in splits:
            steps.append(split_group(steps[-1], group_id))
            renamed.append({group_id, steps[-1].groups[-1].id})
    except ValueError:  # the splits were for other groups
        steps = steps[:1]
    chain = [step.id for step in steps]
    if len(chain) <= len(splits) or given_for not in chain:
        return Answered(proposal, chain[:1], [], [], bool(groups or splits))
    lost = set().union(*renamed[chain.index(given_for) :])
    named = [group for group in groups if group.id not in lost]
    return Answered(steps[-1], chain, list(splits), named, False)


def recall_names(proposal: GroupProposal, groups: Iterable[ColourGroup]) -> dict[int, str | None]:
    """What the groups probably mean, from names given for other groups of the same colours."""
    old = [group for group in groups if group.centre and len(group.centre) == len(FEATURES)]
    if not old:
        return {}
    centres = np.array([group.centre for group in old])
    names = {}
    for group in proposal.groups:
        away = np.linalg.norm(centres - group.centre, axis=1)
        if away.min() < SAME_COLOURS:
            names[group.id] = old[int(away.argmin())].means
    return names


def classify(
    samples: pd.DataFrame, proposal: GroupProposal, groups: Iterable[ColourGroup]
) -> pd.DataFrame:
    """What each sample means: `means` of the groups' samples most like it, near it in time.

    `margin` is how much more of them mean that than the next best thing. A group without a
    meaning, whether not answered yet or left unnamed on purpose, still takes the samples that
    look like it: they get no meaning and margin 0.

    `distance` is how far the sample is from the centre of the nearest group, in feature units (1
    is a clear change in one feature); missing if there are no groups. The nearest samples decide
    however far they are, so somebody dressed like no group, such as a keeper seen only far away,
    still gets a meaning, often with a high margin. Only the distance shows it. A single sample is
    noisy: look at the median of a track.
    """
    result = samples[[DET, "frame", "track_id"]].reset_index(drop=True)
    result["means"] = pd.Series(None, index=result.index, dtype="object")
    result["margin"], result["distance"] = 0.0, np.nan
    if result.empty or not proposal.groups:
        return result
    features = _sample_features(samples, proposal.tracks)
    away = _distances(features, np.stack([group.centre for group in proposal.groups]))
    result["distance"] = np.sqrt(away.min(axis=1).clip(min=0))
    answers = {group.id: group for group in groups}
    if not any(g.id in answers for g in proposal.groups):
        return result
    seconds = samples.frame.to_numpy() / FPS
    known = _typical_samples(away, samples.track_id, proposal)
    meanings = {g.id: answers[g.id].means if g.id in answers else None for g in proposal.groups}
    names = sorted({means for means in meanings.values() if means is not None})
    codes = {id: names.index(m) if m is not None else len(names) for id, m in meanings.items()}
    active = {id: answers[id].active if id in answers else [] for id in meanings}
    known = {id: rows[_within(seconds[rows], active[id])] for id, rows in known.items()}
    for part, now in _time_parts(seconds, active.values()):
        near = {
            id: _near_in_time(rows, seconds, now)
            for id, rows in known.items()
            if len(rows) and _within(np.array([now]), active[id])[0]
        }
        if not near:
            continue
        votes = _vote(features, part, near, codes, len(names) + 1)
        ranked = np.sort(votes, axis=1)
        best = votes.argmax(axis=1)
        says = best < len(names)
        result.loc[part[says], "means"] = np.array(names, dtype=object)[best[says]]
        result.loc[part[says], "margin"] = (ranked[:, -1] - ranked[:, -2])[says]
    return result


def _light(samples: pd.DataFrame) -> np.ndarray:
    """How much lighter than usual everybody looks at the time of each sample.

    The median of everybody seen within a window, so a cloud or the setting sun counts and one
    person does not. At the ends of the video, and beside a break, the window holds what there is.
    Everybody is compared with people of the same main colour, or a moment with more dark shirts
    in the picture would pass for a dark moment.
    """
    colour = samples[list(SHARES)].to_numpy().argmax(axis=1)
    lighter = samples.L - samples.L.groupby(colour).transform("median")
    order = np.argsort(samples.frame.to_numpy(), kind="stable")
    seconds = samples.frame.to_numpy()[order] / FPS
    light = lighter.to_numpy()[order]
    steps = np.unique(seconds // LIGHT_STEP_S) * LIGHT_STEP_S + LIGHT_STEP_S / 2
    starts = np.searchsorted(seconds, steps - LIGHT_S / 2)
    ends = np.searchsorted(seconds, steps + LIGHT_S / 2)
    medians = [np.median(light[a:b]) for a, b in zip(starts, ends, strict=True)]
    return np.interp(samples.frame / FPS, steps, medians) - np.median(light)


def _scaled(colours: pd.DataFrame) -> pd.DataFrame:
    parts = {name: np.sqrt(colours[name]) if name in SHARES else colours[name] for name in FEATURES}
    return pd.DataFrame(parts, index=colours.index) * FEATURE_SCALE


def _steady(samples: pd.DataFrame) -> pd.DataFrame:
    """The samples without the slow change of the light, and without socks that were not seen."""
    return samples.assign(
        L=samples.L - _light(samples),
        **{name: samples[name].where(samples.sock_ok) for name in SOCKS},
    )


def _track_features(samples: pd.DataFrame, people: pd.DataFrame) -> pd.DataFrame:
    if samples.empty:
        columns = [*FEATURES, "boxes", "height"]
        return pd.DataFrame(columns=columns, dtype=float, index=pd.Index([], dtype="int64"))
    medians = _steady(samples).groupby("track_id")[[*SHIRT, *SHARES, *SOCKS]].median()
    tracks = _scaled(medians)
    _fill_socks(tracks, tracks)
    by_track = (people.y2 - people.y1).groupby(people.track_id)
    return tracks.assign(boxes=by_track.size(), height=by_track.median())


def _fill_socks(rows: pd.DataFrame, tracks: pd.DataFrame) -> None:
    """Give rows without socks those of the tracks with the most similar shirts."""
    from scipy.spatial import cKDTree

    missing = rows[SOCKS[0]].isna().to_numpy()
    seen = tracks[tracks[SOCKS[0]].notna()]
    if not missing.any():
        return
    if seen.empty:
        rows.loc[missing, list(SOCKS)] = 0.0
        return
    shirt = list(FEATURES[:N_SHIRT])
    tree = cKDTree(seen[shirt].to_numpy())
    count = min(SIMILAR, len(seen))
    _, at = tree.query(rows.loc[missing, shirt].to_numpy(), k=range(1, count + 1))
    rows.loc[missing, list(SOCKS)] = seen[list(SOCKS)].to_numpy()[at].mean(axis=1)


def _cluster(features: np.ndarray) -> np.ndarray:
    from sklearn.cluster import HDBSCAN

    if len(features) < 2 * SMALLEST_GROUP:
        return np.full(len(features), -1)
    found = HDBSCAN(min_cluster_size=SMALLEST_GROUP, copy=True).fit_predict(features)
    return _separate(features, found)


def _separate(features: np.ndarray, members: np.ndarray) -> np.ndarray:
    """Cut groups that hold two kits.

    HDBSCAN joins two teams when a few tracks lie between them, such as those that slid from one
    person to another, and a few tracks more or less decide it. So each group is cut in the best
    two halves; if those are much further apart than their own tracks are, they stay apart and are
    looked at in turn. How many tracks each kit has does not matter.
    """
    from sklearn.cluster import KMeans

    members = members.copy()
    left = [id for id in range(members.max() + 1)]
    while left:
        id = left.pop()
        inside = np.flatnonzero(members == id)
        if len(inside) < 2 * SMALLEST_GROUP:
            continue
        second = KMeans(2, n_init=10, random_state=0).fit_predict(features[inside]) == 1
        if min(second.sum(), (~second).sum()) < SMALLEST_GROUP:
            continue
        halves = _centre(features[inside[~second]]), _centre(features[inside[second]])
        if _apart(*halves) > TWO_KITS:
            new = members.max() + 1
            members[inside[second]] = new
            left += [id, new]
    return members


def _centre(features: np.ndarray) -> tuple[np.ndarray, float]:
    centre = np.median(features, axis=0)
    return centre, float(np.median(np.linalg.norm(features - centre, axis=1)))


def _apart(one: tuple[np.ndarray, float], other: tuple[np.ndarray, float]) -> float:
    """The distance between two centres, as a multiple of how spread out their tracks are."""
    return np.linalg.norm(one[0] - other[0]) / max(one[1] + other[1], SAME_COLOURS)


def _merge_similar(members: pd.Series, tracks: pd.DataFrame) -> pd.Series:
    """Join groups that look the same, or are no further apart than their own tracks are."""
    members = members.copy()
    while True:
        ids = sorted(set(members) - {-1})
        found = [_centre(tracks.loc[members == id, list(FEATURES)].to_numpy()) for id in ids]
        pairs = [
            (_apart(a, b), ids[i], ids[j])
            for i, a in enumerate(found)
            for j, b in enumerate(found[:i])
        ]
        if not pairs or min(pairs)[0] >= 1:
            return members
        _, one, other = min(pairs)
        members[members == one] = other


def _by_time(members: pd.Series, tracks: pd.DataFrame) -> pd.Series:
    """Number the groups from the most seen to the least, and drop those past the tenth."""
    inside = members[members >= 0]
    time = tracks.boxes[inside.index].groupby(inside).sum()
    first = inside.index.to_series().groupby(inside).min()
    order = pd.DataFrame({"time": -time, "first": first}).sort_values(["time", "first"]).index
    new = {old: i if i < MOST_GROUPS else -1 for i, old in enumerate(order)}
    return members.map(new | {-1: -1}).astype("int64")


def _looks(people: pd.DataFrame, track_ids: pd.Index) -> dict[int, list[int]]:
    """Up to EXAMPLES boxes of each track: the tallest of each part of its time."""
    rows = people[people.track_id.isin(track_ids)]
    rows = rows.sort_values(["track_id", "frame"], ignore_index=True)
    place = rows.groupby("track_id").cumcount() * EXAMPLES
    part = place // rows.groupby("track_id").track_id.transform("size")
    tallest = (rows.y2 - rows.y1).groupby([rows.track_id, part]).idxmax()
    dets = rows.loc[tallest.to_numpy(), DET]
    return {int(t): g.tolist() for t, g in dets.groupby(tallest.index.get_level_values(0))}


def _examples(tracks: list[int], looks: dict[int, list[int]]) -> list[int]:
    """Boxes of as many tracks as possible, picked evenly and not for how typical they are."""
    if len(tracks) >= EXAMPLES:
        chosen = [tracks[i * len(tracks) // EXAMPLES] for i in range(EXAMPLES)]
        return [looks[track][len(looks[track]) // 2] for track in chosen]
    per_track = -(-EXAMPLES // len(tracks))
    dets = []
    for track in tracks:
        mine = looks[track]
        count = min(per_track, len(mine))
        dets += [mine[i * len(mine) // count] for i in range(count)]
    return dets[:EXAMPLES]


def _proposal(
    members: pd.Series, tracks: pd.DataFrame, looks: dict[int, list[int]]
) -> GroupProposal:
    grouped = members[members >= 0].sort_index()
    named = np.stack([grouped.index.to_numpy("int64"), grouped.to_numpy("int64")])
    id = hashlib.sha256(named.tobytes()).hexdigest()[:12]
    total = tracks.boxes[list(looks)].sum()
    groups = []
    for group_id in sorted(set(members) - {-1}):
        inside = members.index[members == group_id]
        centre, spread = _centre(tracks.loc[inside, list(FEATURES)].to_numpy())
        share = float(tracks.boxes[inside].sum() / total)
        # Track ids are given in order of appearance, so these are in order of time too.
        examples = _examples(inside.tolist(), looks)
        groups.append(ProposedGroup(group_id, centre, spread, share, examples))
    return GroupProposal(id, groups, members, FEATURE_SCALE, tracks, looks)


def _sample_features(samples: pd.DataFrame, tracks: pd.DataFrame) -> np.ndarray:
    """Like the tracks' features. A sample without socks gets those of its track."""
    features = _scaled(_steady(samples))
    usual = tracks.loc[samples.track_id, list(SOCKS)].to_numpy()
    features[list(SOCKS)] = features[list(SOCKS)].where(features[list(SOCKS)].notna(), usual)
    return features.to_numpy()


def _typical_samples(
    away: np.ndarray, track_ids: pd.Series, proposal: GroupProposal
) -> dict[int, np.ndarray]:
    """The rows each group is known by, of its own tracks. `away`: from each row to each centre.

    Rows more like another group are left out: a track may have slid to another person.
    """
    ids = np.array([group.id for group in proposal.groups])
    nearest = ids[away.argmin(axis=1)]
    own = proposal.members[track_ids].to_numpy()
    return {int(id): np.flatnonzero((own == id) & (nearest == id)) for id in ids}


def _distances(some: np.ndarray, others: np.ndarray) -> np.ndarray:
    """Squared, from each to each."""
    return (some**2).sum(1)[:, None] + (others**2).sum(1) - 2 * some @ others.T


def _within(seconds: np.ndarray, times: list[tuple[float, float]]) -> np.ndarray:
    """Which moments are in one of the periods; no periods means always."""
    if not times:
        return np.ones(len(seconds), bool)
    return np.any([(seconds >= start) & (seconds < end) for start, end in times], axis=0)


def _time_parts(seconds: np.ndarray, active: Iterable[list]) -> list[tuple[np.ndarray, float]]:
    """Rows close together in time, cut where a group starts or stops to apply; and when."""
    last = seconds.max() + CLASSIFY_S
    cuts = {float(edge) for times in active for period in times for edge in period if edge < last}
    edges = np.unique([*np.arange(0, last, CLASSIFY_S), last, *cuts])
    place = np.searchsorted(edges, seconds, side="right") - 1
    order = np.argsort(place, kind="stable")
    rows = np.split(order, np.flatnonzero(np.diff(place[order])) + 1)
    return [(part, edges[place[part[0]] : place[part[0]] + 2].mean()) for part in rows]


def _near_in_time(rows: np.ndarray, seconds: np.ndarray, now: float) -> np.ndarray:
    """Rows from around that time. If there are few, the closest ones of the whole game.

    No more than those: with all of its samples from hours of video, a group seen for a minute
    would outvote one that is always there.
    """
    away = np.abs(seconds[rows] - now)
    near = rows[away <= NEAR_S]
    if len(near) < NEIGHBOURS:
        near = rows[np.argsort(away, kind="stable")[:NEIGHBOURS]]
    if len(near) > MOST_COMPARED:
        near = near[np.arange(MOST_COMPARED) * len(near) // MOST_COMPARED]
    return near


def _vote(
    features: np.ndarray, part: np.ndarray, near: dict[int, np.ndarray], codes: dict, kinds: int
) -> np.ndarray:
    """For each row of the part, the share of its nearest known samples that has each code."""
    known = np.concatenate(list(near.values()))
    code = np.concatenate([np.full(len(rows), codes[id]) for id, rows in near.items()])
    count = min(NEIGHBOURS, len(known))
    distances = _distances(features[part], features[known])
    nearest = code[np.argpartition(distances, count - 1, axis=1)[:, :count]]
    return np.stack([(nearest == kind).mean(axis=1) for kind in range(kinds)], axis=1)
