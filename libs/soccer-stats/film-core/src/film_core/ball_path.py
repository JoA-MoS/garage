"""Chooses the ball's path on the field among everything that looked like a ball.

1. Things that stay in one spot of the field, such as cones, corner flags and spare balls, are
   left out, and so is what is taken for a ball in the same spot all through the game.
2. Candidates near each other in the picture from frame to frame are linked into pieces.
3. The best chain of pieces is chosen: many sure candidates, no jump faster than a kick, no long
   waits. Where the ball was not seen for long, the chain breaks at a fixed cost. Without that a
   wrong piece that spans the wait would win all that comes after it.
4. Gaps are filled with a straight line if they are very short, or short with both ends close
   together. In another one the ball goes with the player who had it, if that player was followed
   all through the gap and has it after. Otherwise it stays open.

The path does not end at the lines: a ball in the goal or over the touchline is followed for as long
as it is seen. But only the ball of the game: what is outside is taken only if it comes from the
field or goes to it without a pause, and counts for little if it does not come from the field.

A position is where the line of sight meets the ground, so that of a ball in the air is too far from
the camera.
"""

from collections.abc import Callable
from dataclasses import dataclass
from itertools import pairwise

import numpy as np
import pandas as pd

from film_core.camera import Camera
from film_core.field import Field
from film_core.numbers import TEAM
from film_core.schema import BALL_PATH, FPS, HEIGHT, WIDTH

# Things that stay in one spot: seen there for so long, over such a time, and in such a share of the
# time that the spot was in the picture. A longer wait there without them ends the stretch.
SPOT = 1.5  # metres
STILL_SEEN, STILL_SPAN, STILL_SHARE = 4.0, 10.0, 0.5  # seconds, seconds, share
STILL_WAIT = 5.0  # seconds in the picture
# The ball rests as well, before a kick or in the goal. Then it is seen to come or go, and is not
# there for minutes.
LEADS, RESTS, REACH = 1.0, 30.0, 4.0  # seconds, seconds, metres

# Things that are always there but only now and then taken for a ball, such as the wheels of a goal or
# paint. They come back in a third of the game's minutes and more; the spots where the ball is often
# put down, such as the centre and the corners, in a fifth at most.
FIXTURE_WINDOW = 60  # seconds
FIXTURE_CELL = 1.0  # metres
FIXTURE_SHARE = 1 / 3
FIXTURE_MINUTES = 10  # in fewer nothing can be said

# Linking, in the picture, after taking out what the camera did.
LINK_PIXELS, LINK_PIXELS_FRAME = 30, 8  # allowed distance, and more for every frame since
LINK_FRAMES = 4  # a piece ends when it was not found for longer at a frame with candidates
LINK_LONGEST = 6  # frames between two candidates of a piece, even if there were none between
SURE = 0.35  # a candidate alone counts from here

# Metres outside the lines where a candidate counts like one inside. Behind the goal line the ball
# lies in the net; along the touchlines there are benches, bags and spare balls.
NEAR_GOAL, NEAR_SIDE = 2.0, 0.5
OUTSIDE_KEEPS = 0.2  # share of the score of one further out, if it did not come from inside
OUTSIDE_WAIT = 1.0  # seconds without the ball on the way to or from out there
# A spare ball out there was seen in its place before the ball left the field: in the seven goals
# where the ball came to lie outside, at most twice in the half minute before; spare ones 3 to 240
# times.
SPARE_SPOT, SPARE_TIME, SPARE_SEEN = 1.5, 30.0, 3  # metres, seconds, searched frames
FAR = 20.0  # metres outside; a ball that seems further is so high that its place means nothing

RESTING, RESTING_SPAN, RESTING_KEEPS = 3.0, 0.8, 0.4  # seconds, metres, share of the score kept

FREE_SPEED, SPEED_COST, WAIT_COST = 18.0, 0.15, 0.3  # m/s, per m/s above it, per second
LOOK_BACK = 4.0  # seconds
BREAK = WAIT_COST * LOOK_BACK  # after a longer wait; what stands alone must be worth more
OVERLAP = 15  # frames that two pieces of a chain may share; the links go astray for a moment
MOVES = 2.0  # metres; a chain without a piece that goes so far is a cone or a boot

KICK = 30.0  # m/s, faster than any
EXCURSION = 0.5  # seconds that a wrong piece between two such jumps may last

# A straight line across a gap is off by more than a metre in 8 % of gaps of 0.33 s, in 29 % of those
# of 1 s and in half of those of 2 s (measured by hiding candidates).
SHORT_GAP, SMALL_GAP, SMALL_STEP = 1 / 3, 1.0, 2.0  # seconds, seconds, metres between its ends
FILL_SPEED = KICK  # where the ball would have to be faster, one end is wrong or high in the air
AT_FEET, STILL_WITH = 1.8, 4.0  # metres from the player when the ball is lost, and found again
FOLLOWED = 0.8  # of the gap that the player must be seen

HOP = 3.0  # metres in a frame; nothing is smoothed across a larger one
SMOOTH, SMOOTH_REACH = 2.0, 3  # frames


def choose_path(
    cands: pd.DataFrame,
    players: pd.DataFrame,
    cam: Camera,
    field: Field,
    on_progress: Callable[[int, int], None] | None = None,
) -> pd.DataFrame:
    """The ball in every frame where its place is known, with the columns of `schema.BALL_PATH`.

    `cands` has the columns of `schema.BALL_CANDIDATES`, and `players` those of `schema.TRACKS`.
    """
    found = _placed(cands, cam)
    found = found[field.contains(found.X, found.Y, FAR)].reset_index(drop=True)
    found["fixture"] = _fixture(found)
    if found.empty:
        return pd.DataFrame(columns=list(BALL_PATH)).astype(BALL_PATH)
    found = found[~_still(found, _link(found, cam, None), cam)].reset_index(drop=True)
    if found.empty:
        return pd.DataFrame(columns=list(BALL_PATH)).astype(BALL_PATH)
    found["near"] = field.contains(found.X, found.Y, NEAR_GOAL)
    found["near"] &= np.abs(found.Y) <= field.half_width + NEAR_SIDE
    pieces = _pieces(found, _link(found, cam, on_progress))
    chosen = _best_chains(pieces, _there_since(pieces, found))
    found["piece"] = pieces.rows.explode().reset_index().set_index("rows")["index"]
    path = found.loc[chosen].sort_values(["frame", "conf"], ascending=[True, False])
    path = path.drop_duplicates("frame")
    path = _without_excursions(path[["frame", "X", "Y", "piece", "near"]].assign(src="det"))
    path = _smooth(_fill(path, players))
    path["t"] = path.frame / FPS
    return path[list(BALL_PATH)].astype(BALL_PATH).reset_index(drop=True)


def _placed(cands: pd.DataFrame, cam: Camera) -> pd.DataFrame:
    """`cands` in order of time with their middle in the picture (u, v) and on the field (X, Y)."""
    cands = cands.sort_values("frame", kind="stable")
    u, v = (cands.x1 + cands.x2) / 2, (cands.y1 + cands.y2) / 2
    at = cam.to_field(cands.t.to_numpy(float), np.c_[u, v].reshape(-1, 2))
    return cands[["frame", "t", "conf"]].assign(u=u, v=v, X=at[:, 0], Y=at[:, 1])


def _still(found: pd.DataFrame, links: list[list[int]], cam: Camera) -> np.ndarray:
    """Which candidates are something that stays in its spot of the field, other than the ball.

    The camera turns, so a spot is judged by the time that it is in the picture.
    """
    still = np.zeros(len(found), bool)
    t, X, Y = (found[c].to_numpy(float) for c in ("t", "X", "Y"))
    every = (np.gcd.reduce(np.diff(np.unique(found.frame))) or 1) / FPS
    moves = [k for k in links if np.hypot(np.ptp(X[k]), np.ptp(Y[k])) >= MOVES]
    first, last = (np.array([k[n] for k in moves], int) for n in (0, -1))
    piece = np.full(len(found), -1)
    for n, rows in enumerate(moves):
        piece[rows] = n
    grid = np.arange(0, t[-1] + 1, 0.5)
    cells = found.groupby([np.round(X / SPOT), np.round(Y / SPOT)]).indices
    for (x, y), rows in cells.items():
        if len(rows) * every < STILL_SEEN / 4:  # it may lie on the corner of four cells
            continue
        beside = [(x + i, y + j) for i in (-1, 0, 1) for j in (-1, 0, 1)]
        block = np.sort(np.concatenate([cells[key] for key in beside if key in cells]))
        spot = np.median(X[rows]), np.median(Y[rows])
        near = block[np.hypot(X[block] - spot[0], Y[block] - spot[1]) <= SPOT]
        if len(near) * every < STILL_SEEN:
            continue
        u, v = cam.to_image(grid, np.broadcast_to(spot, (len(grid), 2))).T
        shown = (u > 0) & (u < WIDTH) & (v > 0) & (v < HEIGHT)
        passed = np.r_[0, np.cumsum(0.5 * shown[:-1])]
        clock = np.interp(t[near], grid, passed)
        for part in np.split(np.arange(len(near)), np.flatnonzero(np.diff(clock) > STILL_WAIT) + 1):
            at = t[near[part]]
            seen = len(np.unique(at)) * every
            if (
                seen < STILL_SEEN
                or at[-1] - at[0] < STILL_SPAN
                or seen < STILL_SHARE * np.ptp(clock[part])
            ):
                continue
            # The ball rests as well, but then something moved there before, or from there after.
            from_, to = (np.hypot(X[k] - spot[0], Y[k] - spot[1]) for k in (first, last))
            of = piece[near[part]]  # it may be linked with the ball at rest
            comes = np.isin(np.arange(len(moves)), of[at <= at[0] + LEADS])
            comes |= (np.abs(t[last] - at[0]) <= LEADS) & (to <= REACH)
            comes = (comes & (t[first] < at[0]) & (from_ > MOVES)).any()
            goes = np.isin(np.arange(len(moves)), of[at >= at[-1] - LEADS])
            goes |= (np.abs(t[first] - at[-1]) <= LEADS) & (from_ <= REACH)
            goes = (goes & (t[last] > at[-1]) & (to > MOVES)).any()
            # Or it was not there for long, and its spot was seen empty for longer before and after.
            around = np.r_[0, clock, passed[-1]]
            since = clock[part[0]] - around[part[0]]
            until = around[part[-1] + 2] - clock[part[-1]]
            once = np.ptp(clock[part]) <= RESTS and min(since, until) > RESTS
            ball = (comes & (at <= at[0] + RESTS)) | (goes & (at >= at[-1] - RESTS)) | once
            still[near[part[~ball]]] = True
    return still


def too_short_for_fixtures(cands: pd.DataFrame) -> bool:
    """Whether the film has too few minutes to find what is always there."""
    return (cands.t // FIXTURE_WINDOW).nunique() < FIXTURE_MINUTES


def _fixture(found: pd.DataFrame) -> np.ndarray:
    """Which candidates are where something looks like a ball all through the game."""
    minute = found.t // FIXTURE_WINDOW
    x, y = (np.round(found[c] / FIXTURE_CELL) for c in ("X", "Y"))
    seen = minute.groupby([x, y]).transform("nunique")
    return (seen >= max(FIXTURE_MINUTES, FIXTURE_SHARE * minute.nunique())).to_numpy(bool)


@dataclass
class _Piece:
    rows: list[int]
    frame: int  # of the last candidate, and so on
    u: float
    v: float
    X: float
    Y: float
    du: float = 0.0  # pixels a frame, beside what the camera does
    dv: float = 0.0


def _link(
    found: pd.DataFrame, cam: Camera, on_progress: Callable[[int, int], None] | None
) -> list[list[int]]:
    """Rows of `found` that follow each other closely in the picture."""
    values = {name: found[name].to_numpy(float) for name in ("u", "v", "X", "Y")}
    u, v, X, Y = values.values()
    frames, starts = np.unique(found.frame, return_index=True)
    ends = np.r_[starts[1:], len(found)]
    active: list[_Piece] = []
    done: list[_Piece] = []
    for n, (frame, start, end) in enumerate(zip(frames.tolist(), starts, ends, strict=True)):
        done += [piece for piece in active if frame - piece.frame > LINK_LONGEST]
        active = [piece for piece in active if frame - piece.frame <= LINK_LONGEST]
        rows = range(start, end)
        pairs = []
        if active:
            gap = np.array([frame - piece.frame for piece in active])
            at = cam.to_image(frame / FPS, np.array([(p.X, p.Y) for p in active]))
            at += np.array([(p.du, p.dv) for p in active]) * gap[:, None]
            off = np.hypot(u[start:end] - at[:, :1], v[start:end] - at[:, 1:])
            near = off < (LINK_PIXELS + LINK_PIXELS_FRAME * gap)[:, None]
            pairs = sorted(
                (off[p, c], p, start + c) for p, c in zip(*np.nonzero(near), strict=True)
            )
        linked, used = set(), set()
        for _, p, row in pairs:
            if p in linked or row in used:
                continue
            linked.add(p)
            used.add(row)
            piece, gap = active[p], frame - active[p].frame
            piece.du = 0.5 * piece.du + 0.5 * (u[row] - piece.u) / gap
            piece.dv = 0.5 * piece.dv + 0.5 * (v[row] - piece.v) / gap
            piece.frame, piece.u, piece.v = frame, u[row], v[row]
            piece.X, piece.Y = X[row], Y[row]
            piece.rows.append(row)
        done += [piece for piece in active if frame - piece.frame > LINK_FRAMES]
        active = [piece for piece in active if frame - piece.frame <= LINK_FRAMES]
        active += [
            _Piece([row], frame, u[row], v[row], X[row], Y[row]) for row in rows if row not in used
        ]
        if on_progress is not None and (n % 500 == 499 or n == len(frames) - 1):
            on_progress(n + 1, len(frames))
    return [piece.rows for piece in done + active]


def _pieces(found: pd.DataFrame, links: list[list[int]]) -> pd.DataFrame:
    """One row per piece worth keeping: its rows, first and last frame and place, and score.

    `extra` is what it scores more when it goes on from a piece that came from inside.

    `out0` and `out1`: whether it starts and ends outside the field; `out`: whether all of it is.
    `moves`: whether it is something that moves.
    """
    frame, X, Y, conf, near, fixture = (
        found[c].to_numpy() for c in ("frame", "X", "Y", "conf", "near", "fixture")
    )
    worth = np.where(near, conf, OUTSIDE_KEEPS * conf)
    rows = []
    for link in links:
        at = np.array(link)
        first, last = at[0], at[-1]
        total, extra = worth[at].sum(), (conf[at] - worth[at]).sum()
        if (len(at) < 2 and conf[first] <= SURE) or fixture[at].all():
            continue
        span = np.hypot(np.ptp(X[at]), np.ptp(Y[at]))
        if span < RESTING_SPAN and (frame[last] - frame[first]) / FPS > RESTING:
            total, extra = total * RESTING_KEEPS, extra * RESTING_KEEPS
        rows.append(
            (
                link, frame[first], frame[last], X[first], Y[first], X[last], Y[last], total, extra,
                not near[first], not near[last], not near[at].any(),
                span >= MOVES,
            )
        )  # fmt: skip
    columns = [
        "rows",
        "f0",
        "f1",
        "X0",
        "Y0",
        "X1",
        "Y1",
        "score",
        "extra",
        "out0",
        "out1",
        "out",
        "moves",
    ]
    return pd.DataFrame(rows, columns=columns).sort_values("f0", kind="stable", ignore_index=True)


def _there_since(pieces: pd.DataFrame, found: pd.DataFrame) -> np.ndarray:
    """The frame since which something was seen where each piece that starts outside starts."""
    frame, X, Y = (found[c].to_numpy() for c in ("frame", "X", "Y"))
    since = pieces.f0.to_numpy(float)
    for j in np.flatnonzero(pieces.out0):
        a, b = np.searchsorted(frame, [since[j] - SPARE_TIME * FPS, since[j]])
        near = np.hypot(X[a:b] - pieces.X0[j], Y[a:b] - pieces.Y0[j]) < SPARE_SPOT
        seen = np.unique(frame[a:b][near])
        if len(seen) >= SPARE_SEEN:
            since[j] = seen[0]
    return since


def _best_chains(pieces: pd.DataFrame, since: np.ndarray) -> list[int]:
    """The candidates on the best chain of pieces, then on the best one beside it, and so on.

    Of a chain that shares pieces with a better one, the rest is taken.
    """
    f0, f1, X0, Y0, X1, Y1, score, extra, out0, out1, out, moves = (
        pieces[c].to_numpy() for c in pieces.columns.drop("rows")
    )
    best = score.copy()
    alone = score.copy()  # since the last break
    before = np.full(len(pieces), -1)
    # What follows counts in full: it is the ball that came from inside, or starts where that ended.
    came = ~out0 & moves
    by_end = np.argsort(f1, kind="stable")
    ends = f1[by_end]
    passed, last = 0, -1  # pieces that ended before the look back, and the best of them
    for j in range(len(pieces)):
        low, high = np.searchsorted(ends, [f0[j] - round(LOOK_BACK * FPS), f0[j] + OVERLAP])
        for i in by_end[passed:low]:
            if last < 0 or best[i] > best[last]:
                last = i
        passed = max(passed, low)
        if last >= 0 and best[last] > BREAK:
            best[j] += best[last] - BREAK
        earlier = by_end[low:high]
        earlier = earlier[(earlier != j) & (f0[earlier] < f0[j])]
        wait = np.maximum(f0[j] - f1[earlier], 1) / FPS
        step = np.hypot(X0[j] - X1[earlier], Y0[j] - Y1[earlier])
        speed = step / wait
        ours = (since[j] >= f1[earlier] - OVERLAP) | (step < SPARE_SPOT)
        fits = ((wait <= OUTSIDE_WAIT) & (speed <= KICK) & ours) | ~(out0[j] | out1[earlier])
        earlier, wait, speed, step = earlier[fits], wait[fits], speed[fits], step[fits]
        if not len(earlier):
            continue
        cost = np.maximum(0, speed - FREE_SPEED) * SPEED_COST + WAIT_COST * wait
        gain = score[j] + extra[j] * came[earlier] - cost
        i = int(np.argmax(best[earlier] + gain))
        if best[earlier[i]] + gain[i] > best[j]:
            before[j] = earlier[i]
            best[j] = best[before[j]] + gain[i]
            alone[j] = alone[before[j]] + gain[i]
            came[j] |= came[before[j]] and step[i] < SPARE_SPOT
    taken = np.zeros(int(f1.max(initial=0)) + 1, bool)
    chosen: list[int] = []
    for j in np.argsort(-alone, kind="stable"):
        chain = [j]
        while before[chain[-1]] >= 0:
            chain.append(before[chain[-1]])
        chain = [k for k in chain if not taken[f0[k] : f1[k] + 1].any()]
        if out[chain].all() or not moves[chain].any() or score[chain].sum() <= BREAK:
            continue
        for k in chain:
            taken[f0[k] : f1[k] + 1] = True
            chosen += pieces.rows.iat[k]
    return chosen


def _without_excursions(path: pd.DataFrame) -> pd.DataFrame:
    """`path` without what it reaches and leaves faster than any kick, back where it was."""
    for _ in range(6):
        frame, X, Y = (path[c].to_numpy() for c in ("frame", "X", "Y"))
        fast = np.hypot(np.diff(X), np.diff(Y)) * FPS / np.diff(frame) > KICK
        cuts = np.r_[0, np.flatnonzero(fast) + 1, len(path)]
        wrong = np.zeros(len(path), bool)
        for a, b in pairwise(cuts[1:-1]):
            seconds = (frame[b] - frame[a - 1]) / FPS
            away = np.hypot(X[a] - X[a - 1], Y[a] - Y[a - 1])
            home = np.hypot(X[b] - X[b - 1], Y[b] - Y[b - 1])
            back = np.hypot(X[b] - X[a - 1], Y[b] - Y[a - 1]) < min(KICK * seconds, away, home)
            if frame[b - 1] - frame[a] < EXCURSION * FPS and back and not wrong[a - 1]:
                wrong[a:b] = True
        if not wrong.any():
            break
        path = path[~wrong]
    return path


def _fill(path: pd.DataFrame, players: pd.DataFrame) -> pd.DataFrame:
    """`path` with its gaps filled as far as there is reason to; `src` says how."""
    people = players[players.role.isin(TEAM) & players.X.notna() & players.Y.notna()]
    people = people.sort_values("frame", kind="stable")
    by_frame = people.frame.to_numpy()
    X, Y, track = (people[c].to_numpy() for c in ("X", "Y", "track_id"))
    own = {
        k: (rows.frame.to_numpy(), rows[["X", "Y"]].to_numpy(float))
        for k, rows in people.groupby("track_id")
    }
    frame, at = path.frame.to_numpy(), path[["X", "Y"]].to_numpy(float)
    piece, near = path.piece.to_numpy(), path.near.to_numpy()
    parts = [path]

    def add(frames: np.ndarray, places: np.ndarray, src: str) -> None:
        X, Y = places.T
        parts.append(pd.DataFrame({"frame": frames, "X": X, "Y": Y, "src": src}))

    for k in np.flatnonzero(np.diff(frame) > 1):
        a, b = frame[k], frame[k + 1]
        step = np.hypot(*(at[k + 1] - at[k]))
        if near[k] != near[k + 1] and piece[k] != piece[k + 1]:
            continue  # what lies outside is not surely the same ball
        if b - a <= SHORT_GAP * FPS and step * FPS / (b - a) > FILL_SPEED:
            continue
        if b - a <= (SMALL_GAP if step <= SMALL_STEP else SHORT_GAP) * FPS:
            between = np.arange(a + 1, b)
            share = ((between - a) / (b - a))[:, None]
            add(between, at[k] + share * (at[k + 1] - at[k]), "interp")
            continue
        here = slice(*np.searchsorted(by_frame, [a, a + 1]))
        away = np.hypot(X[here] - at[k, 0], Y[here] - at[k, 1])
        if not len(away) or away.min() > AT_FEET:
            continue
        frames, places = own[track[here][np.argmin(away)]]
        first, last = np.searchsorted(frames, [a + 1, b])
        if last - first < FOLLOWED * (b - a - 1):
            continue
        until = np.searchsorted(frames, b, side="right") - 1
        if np.hypot(*(places[until] - at[k + 1])) >= STILL_WITH:
            continue  # the ball left that player at some time in the gap
        add(frames[first:last], places[first:last], "carried")
    return pd.concat(parts).drop_duplicates("frame").sort_values("frame", ignore_index=True)


def _smooth(path: pd.DataFrame) -> pd.DataFrame:
    """Takes out the jitter of the boxes, but nothing across gaps and hops."""
    at = path[["X", "Y"]].to_numpy(float)
    hop = np.hypot(*np.diff(at, axis=0).T) > HOP
    run = np.cumsum(np.r_[False, (np.diff(path.frame) > 1) | hop])
    total, weights = at.copy(), np.ones((len(at), 1))
    for n in range(1, SMOOTH_REACH + 1):
        weight = np.exp(-0.5 * (n / SMOOTH) ** 2) * (run[n:] == run[:-n])[:, None]
        total[n:] += weight * at[:-n]
        total[:-n] += weight * at[n:]
        weights[n:] += weight
        weights[:-n] += weight
    X, Y = (total / weights).T
    return path.assign(X=X, Y=Y)
