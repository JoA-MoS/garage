"""Who everybody is: colours first (`assign_sides`), then where they are (`refine_roles`)."""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from film_core.field import Field
from film_core.halves import HalvesGuess
from film_core.schema import DET

TEAMS = ("us", "them")
KEEPERS = {"us_gk": "us", "them_gk": "them"}
PLAYERS = (*TEAMS, *KEEPERS)
IGNORED = "ignore"

# What each number is based on is said beside it: the game (sizes and rules), or a judgement.
# "Tried" is the range over which, on two whole games, the agreement with people labelled by eye
# stayed within a point and the time of keepers and officials within a tenth, unless said.

SHARE = 0.65  # of a track's samples for it to take a side. Judgement; tried 0.55-0.75, where
# more only means more uncertain people

# Off the field, all from the median position in each second.
CLEARLY_IN = 0.5  # metres inside the lines, on top of the error of the position. About a step;
# tried 0.25-1
STEADY = 3  # seconds; anything shorter is a slip of the box. Judgement; tried 2-5
STEP_OUT = {0: 0, 1: 10, 2: 20}  # longest time out for a player seen inside on 0, 1 or 2 sides.
# About what a throw-in and fetching the ball take; not varied

# Linesmen
RUN_S, RUN_M = 6, 2.0  # shortest run. Less says nothing about direction; tried 4-9 and 1.4-2.6
NEAR_LINE = 1.5  # metres from the touchline, on top of the error of the position. Linesmen keep
# within a step or two of it; tried 1-2.5
STRAIGHT = 0.5  # metres, spread across the line. Judgement; tried 0.35-0.8
FOLLOWS = 0.5  # correlation with the second last player. Judgement; tried 0.3-0.6
KEEPS_UP = 4.0  # metres from the second last player. Linesmen lag by a few steps; tried 3-6
FEWEST = 4  # players in the picture to tell who is second last. Two at each end; tried 3-6
ALONG = 0.6  # of the time beside the field and not behind a goal line. Judgement; tried 0.4-0.8
SITE_S = 60  # seconds of runs that show a linesman works here. Judgement; tried 30-90
SITE_RUNS = 5  # and so many runs, as one or two follow the play by chance. Where linesmen worked
# there were 7 to 17, elsewhere at most 3; tried 1-8
SITE_SHARE = 0.4  # of the runs on that path that follow the play. Where linesmen worked it was
# 0.5 to 0.8, elsewhere 0.2 to 0.35 or a single run; tried 0.2-0.6
SITE_BAND = 0.75  # metres across the line that a linesman keeps to. A step; tried 0.5-1.25

# Standing still
STILL_S, STILL_M = 15, 1.5  # Players seldom wait so long while others run, and never stand
# exactly still. Judgement; tried 10-25 and 1-2
EDGE = 3.0  # metres from the lines, on top of the error of the position. Judgement: deeper in,
# only players stand; tried 1.5-5

# Keepers
GOAL_DEPTH, GOAL_SIDE = 7.0, 14.0  # metres from the goal line and from the middle. Somewhat
# more than the goal area; tried 5-10 and 10-20
GOAL_NET = 1.5  # metres that the field goes on inside a goal, on top of the error of the
# position. A youth goal is about as deep; tried 1-3, and 0 loses keepers on their line
POST = 1.0  # metres that somebody at a post may seem beside the goal. The error of the position
# there is up to 0.7; tried 0-2
OUT_OF_BOX = 2.0  # metres that a keeper strays from the penalty area. Judgement; tried 0-4
IN_FRONT = 0.6  # of a track in front of the goal. Judgement; tried 0.4-0.7
LAST = 0.5  # of the time the last one there, so more often than all others together. Tried
# 0.4-0.6; from 0.65 on more keepers are left uncertain, up to an eighth of their time
ALONE = 0.8  # the same for somebody dressed like the team that attacks this goal or like the
# referee, who must be surer. Judgement; tried 0.6-0.9 for the attackers
JOIN_S, JOIN_M = 30, 5.0  # longest gap between tracks of one keeper. The camera looks away for
# about so long, and a keeper stays near the goal; tried 0-60 and 3-8
PLAY = 0.5  # of the usual number of players on the field; with fewer the game has stopped.
# Judgement; tried 0.4-0.6, and 0.3 takes children in goal during the break for keepers
UNLIKE = 0.95  # farther from every group's colours than this share of the players. So one in
# twenty players is a stranger, who must then also stand like a keeper; tried 0.9-0.97
OWN_END = 3.0  # metres past the halfway line where a keeper's shirt still counts. Judgement;
# tried 0-8


def assign_sides(people: pd.DataFrame, sample_sides: pd.DataFrame) -> pd.DataFrame:
    """`people` with a `role` from colour alone, one for each `track_id`.

    `sample_sides` is joined by box, so tracks may have been cut since. `means` is what the
    shirt was taken for and `distance` how unlike every group it was (the track's median). A
    track that is of no group, of an unnamed one, or of several is uncertain. People to ignore
    get `none`, and so does a track that only fails to take a side because many of its samples
    look like them; their `means` tells them from the rest.
    """
    samples = people[[DET, "track_id"]].merge(sample_sides[[DET, "means", "distance"]], on=DET)
    samples["means"] = samples.means.astype(object).where(samples.means.notna(), "")
    votes = samples.groupby(["track_id", "means"]).size().unstack(fill_value=0)
    result = people.copy()
    distance = samples.groupby("track_id").distance.median()
    result["distance"] = people.track_id.map(distance).astype(float)
    result["means"] = pd.Series(None, index=people.index, dtype=object)
    if len(votes):
        share = votes.div(votes.sum(axis=1), axis=0)
        most = share.idxmax(axis=1).where(share.max(axis=1) >= SHARE)
        if IGNORED in share:
            most = most.mask(share[IGNORED] > 1 - SHARE, IGNORED)
        most = most[most != ""]
        means = people.track_id.map(most).astype(object)
        result["means"] = means.where(means.notna(), None)
    result["role"] = result.means.replace(IGNORED, "none").fillna("uncertain").astype(object)
    return result


def refine_roles(placed: pd.DataFrame, field: Field, halves: HalvesGuess) -> pd.DataFrame:
    """`placed` with `role` corrected by where people are and how they move.

    Takes what `assign_sides` and `camera.place` give. `err_x` and `err_y`, if there, are how
    uncertain X and Y are in metres (`camera.place_error`). Somebody uncertain stays so or
    becomes `none` or an official, never a player. An official may become a keeper, whose shirt
    can be like the referee's. Without a known end no keeper is found by position.
    """
    if placed.empty:
        return placed.copy()
    row, now = _seconds(placed, field)
    now["us_end"] = _our_end(now.second.to_numpy(), halves)
    pieces = list(now.groupby("track_id").indices.values())
    now["steady"], now["off"] = _on_and_off(now, pieces)
    now["role"] = now.colour.where(~now.off, "none")
    _find_linesmen(now, pieces, field)
    _drop_bystanders(now, pieces, field)
    _find_keepers(now, pieces, field)
    # Ignored people on the field may be anybody, but they are there.
    ignored = (now.means == IGNORED) & (now.role == "none") & ~now.off & ~now.still
    enters = now.steady.groupby(now.track_id).transform("any")
    now.loc[ignored & enters, "role"] = "uncertain"
    return placed.assign(role=now.role.to_numpy()[row])


def _seconds(placed: pd.DataFrame, field: Field) -> tuple[np.ndarray, pd.DataFrame]:
    """One row for each track and second, in order, and which of them each box belongs to."""
    second = np.floor(placed.t.to_numpy(float)).astype(int)
    boxes = pd.DataFrame({"track_id": placed.track_id.to_numpy(), "second": second})
    boxes["colour"] = placed.role.to_numpy()
    for name, default in (("means", None), ("distance", np.nan), ("err_x", 0.0), ("err_y", 0.0)):
        boxes[name] = placed[name].to_numpy() if name in placed else default
    boxes["X"], boxes["Y"] = placed.X.to_numpy(float), placed.Y.to_numpy(float)
    groups = boxes.groupby(["track_id", "second"])
    now = groups[["X", "Y", "err_x", "err_y"]].median()
    now = now.join(groups[["colour", "means", "distance"]].first()).reset_index()
    error = now[["err_x", "err_y"]].fillna(0).to_numpy()
    behind = now.X.abs() - field.half_length
    # Keepers stand on the line and in the goal, which belongs to the field here.
    behind -= np.where(_in_mouth(now.Y, field), GOAL_NET + error[:, 0], 0)
    out = np.c_[behind, now.Y.abs() - field.half_width]
    # Without a position somebody is above the horizon, so far away.
    out = np.where(np.isnan(out), np.inf, out)
    now["out"] = out.max(axis=1)
    now["error"] = np.take_along_axis(error, out.argmax(axis=1)[:, None], 1)[:, 0]
    return groups.ngroup().to_numpy(), now


def _in_mouth(Y, field: Field) -> np.ndarray:
    return np.abs(np.asarray(Y, float)) <= field.boxes.goal_w / 2 + POST


def _our_end(seconds: np.ndarray, halves: HalvesGuess) -> np.ndarray:
    """The end we defend: -1 left, 1 right, 0 unknown."""
    first = {"left": -1, "right": 1}.get(halves.us_defends_first, 0)
    halftime = np.inf if halves.halftime_s is None else halves.halftime_s
    return np.where(seconds < halftime, first, -first)


def _runs(flags: np.ndarray) -> list[tuple[int, int]]:
    edges = np.flatnonzero(np.diff(np.r_[0, flags.astype(int), 0]))
    return list(zip(edges[::2], edges[1::2], strict=True))


def _on_and_off(now: pd.DataFrame, pieces: list[np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
    """When people are clearly inside for a while, and when they are off the field.

    A single position cannot tell: at the far side a pixel is most of a metre. So somebody is off
    for as long as they stay outside without coming clearly in, except for the short time a
    player takes to fetch the ball or throw it in.
    """
    out, second = now.out.to_numpy(), now.second.to_numpy()
    clearly = out < -(CLEARLY_IN + now.error.to_numpy())
    steady, off = np.zeros(len(now), bool), np.zeros(len(now), bool)
    for piece in pieces:
        shortest = min(STEADY, len(piece))
        for start, end in _runs(clearly[piece]):
            steady[piece[start:end]] = end - start >= shortest
        for start, end in _runs(~steady[piece]):
            stretch = out[piece[start:end]]
            if np.median(stretch) <= 0:
                continue
            beyond = start + np.flatnonzero(stretch > 0)
            first, last = beyond[0], beyond[-1]
            comes, goes = start > 0, end < len(piece)
            if second[piece[last]] - second[piece[first]] < STEP_OUT[int(comes) + int(goes)]:
                continue
            off[piece[first if comes else start : last + 1 if goes else end]] = True
    return steady, off


def _second_last(now: pd.DataFrame) -> pd.DataFrame:
    """X of the second last player at the left (-1) and right (1) end, at most the halfway line."""
    players = now[now.role.isin(PLAYERS) & (now.out < 0)].sort_values(["second", "X"])
    X = players.groupby("second").X
    left, right = X.nth(1), X.nth(-2)
    left.index, right.index = players.second[left.index], players.second[right.index]
    lines = pd.DataFrame({-1: left.clip(upper=0), 1: right.clip(lower=0)})
    return lines[(X.size() >= FEWEST).reindex(lines.index)]


@dataclass
class _Walker:
    """Somebody who stays at a touchline all the time they are seen."""

    rows: np.ndarray
    site: tuple  # half, touchline and the end they keep up with
    keeps_up: bool
    moves: bool
    follows: bool
    Y: float
    colour: str


def _find_linesmen(now: pd.DataFrame, pieces: list[np.ndarray], field: Field) -> None:
    """Linesmen run along a touchline level with the second last player, and do not come in.

    Their shirts may be like a team's. Coaches and substitutes walk there too, but not with the
    play. Where many runs follow it, and few on the same path in the same shirts do not, a linesman
    works, and whoever keeps to that path and level with the play is that linesman. With coaches
    walking there one run may follow the play by chance, but not most.
    """
    lines = _second_last(now)
    X, Y, second = now.X.to_numpy(), now.Y.to_numpy(), now.second.to_numpy()
    colour, steady = now.colour.to_numpy(), now.steady.to_numpy()
    across = np.abs(np.abs(Y) - field.half_width) - now.error.to_numpy()
    along = np.abs(X) <= field.half_length + NEAR_LINE
    walkers = []
    for rows in pieces:
        if len(rows) < STEADY or steady[rows].any() or colour[rows[0]] in KEEPERS:
            continue
        if not np.median(across[rows]) <= NEAR_LINE or not along[rows].mean() > ALONG:
            continue
        gaps = lines.reindex(second[rows]).sub(X[rows], axis=0).abs().median()
        if gaps.isna().all():
            continue
        end = gaps.idxmin()
        level = lines[end].reindex(second[rows]).to_numpy()
        middle = np.median(Y[rows])
        straight = 1.48 * np.median(np.abs(Y[rows] - middle)) <= STRAIGHT
        moves = len(rows) >= RUN_S and np.ptp(np.quantile(X[rows], [0.05, 0.95])) >= RUN_M
        keeps_up = gaps.min() <= KEEPS_UP
        follows = moves and straight and keeps_up and _alike(X[rows], level) >= FOLLOWS
        half = now.us_end.to_numpy()[rows[0]]
        site = (half, middle > 0, end)
        walkers.append(_Walker(rows, site, keeps_up, moves, follows, middle, colour[rows[0]]))
    found = [walker.rows for walker in walkers if walker.follows]
    for site in {walker.site for walker in walkers}:
        here = [walker for walker in walkers if walker.site == site]
        sure = [walker for walker in here if walker.follows]
        if len(sure) < SITE_RUNS or sum(len(walker.rows) for walker in sure) < SITE_S:
            continue
        path, shirts = np.median([w.Y for w in sure]), {w.colour for w in sure}
        same = [w for w in here if abs(w.Y - path) <= SITE_BAND and w.colour in shirts]
        if len(sure) < SITE_SHARE * sum(walker.moves for walker in same):
            continue
        found += [walker.rows for walker in same if walker.keeps_up]
    now["linesman"] = False
    if found:
        now.loc[np.concatenate(found), ["role", "linesman"]] = ["official", True]


def _alike(a: np.ndarray, b: np.ndarray) -> float:
    """Correlation where both are known; -1 if they do not both change."""
    both = np.isfinite(a) & np.isfinite(b)
    if both.sum() < STEADY or not np.ptp(a[both]) or not np.ptp(b[both]):
        return -1.0
    return float(np.corrcoef(a[both], b[both])[0, 1])


def _drop_bystanders(now: pd.DataFrame, pieces: list[np.ndarray], field: Field) -> None:
    """Somebody who stands still at the edge of the field while the others play is not playing.

    Not in front of a goal, where a keeper waits, nor well inside: only players stand there, for
    a kick-off or far from the ball. When play has stopped everybody stands still, which says
    nothing.
    """
    still = np.zeros(len(now), bool)
    role, second = now.role.to_numpy(), now.second.to_numpy()
    at = now[["X", "Y"]].to_numpy()
    depth = -(now.out + now.error).to_numpy()
    by_second = pd.Series(np.arange(len(now)), index=second).sort_index(kind="stable")
    for rows in pieces:
        if len(rows) <= STILL_S - 1 or not np.isin(role[rows], TEAMS + ("uncertain",)).any():
            continue
        middle = np.nanmedian(at[rows], axis=0) if np.isfinite(at[rows]).any() else [np.nan] * 2
        in_goal = abs(middle[0]) > field.half_length - GOAL_DEPTH and abs(middle[1]) < GOAL_SIDE
        at_edge = np.median(depth[rows]) <= EDGE
        if in_goal or not at_edge or not _spread(at[rows]) < STILL_M:
            continue
        around = by_second.loc[second[rows[0]] : second[rows[-1]]].to_numpy()
        around = around[np.isin(role[around], PLAYERS) & ~np.isin(around, rows)]
        others = now.iloc[around].groupby("track_id")[["X", "Y"]]
        moves = [_spread(xy.to_numpy()) for _, xy in others if len(xy) >= STILL_S / 2]
        still[rows] = bool(moves) and np.median(moves) >= STILL_M
    now["still"] = still
    now.loc[still, "role"] = "none"


def _spread(at: np.ndarray) -> float:
    return float(np.hypot(*np.std(at, axis=0)))


def _find_keepers(now: pd.DataFrame, pieces: list[np.ndarray], field: Field) -> None:
    """A keeper's shirt counts at the end that team defends. Others are found by their place.

    Whoever is the last player in front of a goal for most of the time they are seen, dressed
    unlike the teams, keeps that goal, whatever team the colours were nearest to. Somebody
    dressed like the referee gets a goal only when no other keeper is there.
    """
    role, us_end = now.role.to_numpy(object), now.us_end.to_numpy()
    official = (_officials(now) & (now.us_end != 0)).to_numpy()
    X, second = now.X.to_numpy(), now.second.to_numpy()
    taken: set[tuple[int, int]] = set()  # end and second
    for rows in pieces:
        team = KEEPERS.get(now.colour.iloc[rows[0]])
        if team is None:
            continue
        end = us_end[rows] * (1 if team == "us" else -1)
        if end.any() and not np.median(X[rows] * end) > OWN_END:
            role[rows] = np.where(role[rows] == f"{team}_gk", "uncertain", role[rows])
            continue
        taken |= set(zip(end, second[rows], strict=True))
    now["role"] = role
    playing = _playing(now)
    unlike, attacks = _unlike(now, field), _attacks(now)
    in_front, last = _before_goal(now, field)
    for rows in pieces:
        attacker = attacks[rows].mean() > 0.5
        if not (attacker or official[rows].mean() > 0.5) or not playing[rows[0]]:
            continue
        # Nobody attacks from behind everybody else, and no referee stays there: this is the
        # keeper in colours like theirs.
        alone = last[rows].mean()
        if alone >= ALONE and len(rows) >= STEADY:
            unlike[rows] = np.maximum(unlike[rows], 1.0)
        elif attacker and alone >= LAST:
            role[rows] = np.where(role[rows] == now.colour.iloc[rows[0]], "uncertain", role[rows])
    stays: list[_Stay] = []
    strangers = [r for r in pieces if unlike[r[0]] >= 1 and in_front[r].mean() >= IN_FRONT]
    for rows in sorted(strangers, key=lambda r: (second[r[0]], r[0])):
        end, like_referee = np.sign(np.median(X[rows])), bool(official[rows].any())
        _join(stays, _Stay(us_end[rows[0]], end, like_referee, [rows]), now)
    order = sorted(stays, key=lambda s: (s.like_referee, -last[s.rows].sum(), s.rows[0]))
    for stay in order:
        rows = stay.rows
        # The less the shirt is like the teams', the more often a defender may stand behind.
        often = last[rows].mean() * np.average(unlike[rows]) >= LAST
        times = {(stay.end, s) for s in second[rows[last[rows]]]}
        if len(rows) >= STEADY and often and len(times & taken) <= len(times) / 2:
            taken |= times
            role[rows] = "us_gk" if stay.us_end == stay.end else "them_gk"
            continue
        # Perhaps the keeper, so surely not one of those who attack this goal.
        role[rows] = np.where(attacks[rows], "uncertain", role[rows])
    now["role"] = role


@dataclass
class _Stay:
    """Tracks that may be one keeper, seen in front of a goal again and again."""

    us_end: int
    end: float
    like_referee: bool  # kept apart, so that a referee never changes who else is the keeper
    tracks: list[np.ndarray]

    @property
    def rows(self) -> np.ndarray:
        return np.concatenate(self.tracks)


def _join(stays: list[_Stay], new: _Stay, now: pd.DataFrame) -> None:
    """Add a track to the stay it goes on with, or start another."""
    second, at = now.second.to_numpy(), now[["X", "Y"]].to_numpy()
    first = new.tracks[0][0]
    for stay in reversed(stays):
        before = stay.tracks[-1][-1]
        if (stay.us_end, stay.end) != (new.us_end, new.end):
            continue
        if stay.like_referee != new.like_referee:
            continue
        if 0 <= second[first] - second[before] <= JOIN_S and (
            np.hypot(*(at[first] - at[before])) <= JOIN_M
        ):
            stay.tracks += new.tracks
            return
    stays.append(new)


def _unlike(now: pd.DataFrame, field: Field) -> np.ndarray:
    """How unlike the teams' shirts somebody's is: over 1 is more than players usually are.

    1 for people to ignore, as they are of no team; 0 for those who cannot be a keeper.
    """
    unlike = (now.distance / _usual_distance(now, field)).fillna(0).to_numpy(float)
    ignored = ((now.means == IGNORED) & ~now.off & ~now.still).to_numpy()
    unlike = np.where(unlike > 1, unlike, np.where(ignored, 1.0, 0.0))
    here = (now.role.isin(TEAMS) | ignored).to_numpy() & (now.us_end != 0).to_numpy()
    here = here & _playing(now)
    # One answer for a whole track.
    return np.where(pd.Series(here).groupby(now.track_id).transform("any"), unlike, 0.0)


def _attacks(now: pd.DataFrame) -> np.ndarray:
    """Who wears the shirt of the team that attacks the end they are at."""
    at_ours = np.sign(now.X) == now.us_end
    attackers = np.where(at_ours, "them", "us")
    return ((now.role == attackers) & (now.us_end != 0)).to_numpy()


def _officials(now: pd.DataFrame) -> pd.Series:
    """Who wears the referee's colours on the field and is no linesman."""
    return (now.role == "official") & ~now.linesman


def _before_goal(now: pd.DataFrame, field: Field) -> tuple[np.ndarray, np.ndarray]:
    """Who is in front of a goal, and who of them is the last one there.

    Officials are compared with the players and with uncertain people, who may be the keeper.
    The players are compared only with each other: a referee who comes deep does not hide the
    keeper.
    """
    boxes = field.boxes
    ignored = (now.means == IGNORED) & ~now.off & ~now.still
    there = (
        (now.out < 0)
        & (now.X.abs() > field.half_length - boxes.penalty_d - OUT_OF_BOX)
        & (now.Y.abs() < boxes.penalty_w / 2)
    )
    players, officials = there & (now.role.isin(PLAYERS) | ignored), there & _officials(now)
    others = players | (there & (now.role == "uncertain"))
    depth, goal = now.X.abs(), [now.second, np.sign(now.X)]
    last = players & (depth == depth.where(players).groupby(goal).transform("max"))
    last |= officials & ~(depth < depth.where(others).groupby(goal).transform("max"))
    return (players | officials).to_numpy(), last.to_numpy()


def _playing(now: pd.DataFrame) -> np.ndarray:
    """Whether the game is on: in the break far fewer players are on the field."""
    count = (now.role.isin(PLAYERS) & (now.out < 0)).groupby(now.second).sum()
    every = count.reindex(range(count.index.min(), count.index.max() + 1), fill_value=0)
    around = every.rolling(61, center=True, min_periods=1).median()
    return (around >= PLAY * count.median()).reindex(now.second).to_numpy()


def keeper_presence(
    roles: pd.DataFrame, field: Field, halves: HalvesGuess
) -> dict[tuple[int, str], float]:
    """How much of the time a keeper is known while players are at the goal area.

    For each half (1 or 2) and end ("left", "right"). A goal seen for less than a minute is left
    out. Takes what `refine_roles` gives.
    """
    keeper = roles.role.isin(KEEPERS)
    deep = roles.X.abs() - field.half_length
    near = field.contains(roles.X, roles.Y) & (roles.Y.abs() < GOAL_SIDE) & (deep > -GOAL_DEPTH)
    near &= roles.role.isin((*PLAYERS, "uncertain"))
    # Whoever stands in the goal is probably the keeper, even if taken for a bystander.
    error = roles.err_x if "err_x" in roles else 0.0
    in_goal = _in_mouth(roles.Y, field) & (deep > 0) & (deep <= GOAL_NET + error)
    at = roles[near | (in_goal & (roles.role != "official"))]
    second = np.floor(at.t).astype(int)
    halftime = np.inf if halves.halftime_s is None else halves.halftime_s
    half = np.where(at.t < halftime, 1, 2)
    end = np.where(at.X < 0, "left", "right")
    seen = keeper[at.index].groupby([half, end, second]).any()
    share = seen.groupby(level=[0, 1]).agg(["mean", "size"])
    return {key: float(row["mean"]) for key, row in share.iterrows() if row["size"] >= 60}


def _usual_distance(now: pd.DataFrame, field: Field) -> float:
    """How unlike their group's colours players away from the goals can look."""
    away = now.X.abs() < field.half_length - field.boxes.penalty_d - OUT_OF_BOX
    tracks = now[now.role.isin(TEAMS) & away].groupby("track_id").distance
    usual = tracks.first()[tracks.size() >= STEADY].dropna()
    return float(usual.quantile(UNLIKE)) if len(usual) else np.inf
