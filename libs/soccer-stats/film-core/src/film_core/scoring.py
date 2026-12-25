"""Scores that say whether one version of the tracking is better than another."""

import math
from collections import defaultdict

import numpy as np
import pandas as pd

PLAYER_JUMP_MPS = 9.0
BALL_JUMP_MPS = 28.0
LOWER_IS_BETTER = {"jump_pct", "ball_jump_pct"}
SAMPLE_SIZES = {"n", "num_n", "num_visible"}  # saved beside the scores, not scores themselves
PCT_SLACK = 0.05  # points; 10% of a very small percentage is only noise
MATCH_IOU = 0.5

# Viewer frame: {"p": [[X, Y, code, num, track_id, vx, vy, frag_id], ...], "b": [X, Y] | None}
US, THEM = {0, 2}, {1, 3}  # outfield and keeper codes; 4 is an official, 5 unknown


def _pct(hits: int, total: int) -> float:
    return 100 * hits / total if total else math.nan


def score(viewer: dict) -> dict[str, float]:
    """Measure an exported viewer file. A measure with nothing to measure is nan.

    Jumps are steps between neighbouring frames, over everyone shown, officials and unknowns
    included. `follow_s` is the time-weighted visible duration of players and keepers, counted
    per (side, track id): an id that changes side counts as two. The saved baselines were
    measured this way, so changing either rule means measuring them again.
    """
    fps, frames = viewer["fps"], viewer["frames"]
    steps = jumps = ball_frames = ball_steps = ball_jumps = 0
    visible: dict[tuple[bool, int], int] = defaultdict(int)
    shown = {"us": 0, "them": 0}
    numbered = {"us": 0, "them": 0}
    before: dict[int, tuple[float, float]] = {}
    ball_before = None
    for frame in frames:
        now = {}
        for x, y, code, num, track_id, *_ in frame["p"]:
            now[track_id] = (x, y)
            if code in US or code in THEM:
                side = "us" if code in US else "them"
                visible[side, track_id] += 1
                shown[side] += 1
                numbered[side] += num > 0
        for track_id in now.keys() & before.keys():
            steps += 1
            jumps += math.dist(now[track_id], before[track_id]) * fps > PLAYER_JUMP_MPS
        before = now
        ball = frame["b"]
        ball_frames += ball is not None
        if ball is not None and ball_before is not None:
            ball_steps += 1
            ball_jumps += math.dist(ball, ball_before) * fps > BALL_JUMP_MPS
        ball_before = ball
    durations = [count / fps for count in visible.values()]
    total = sum(durations)
    return {
        "jump_pct": _pct(jumps, steps),
        "follow_s": sum(d * d for d in durations) / total if total else math.nan,
        "ball_pct": _pct(ball_frames, len(frames)),
        "ball_jump_pct": _pct(ball_jumps, ball_steps),
        "num_us_pct": _pct(numbered["us"], shown["us"]),
        "num_them_pct": _pct(numbered["them"], shown["them"]),
    }


def _overlap(box: np.ndarray, others: np.ndarray) -> np.ndarray:
    size = np.minimum(box[2:], others[:, 2:]) - np.maximum(box[:2], others[:, :2])
    both = size.clip(min=0).prod(axis=1)
    areas = (others[:, 2:] - others[:, :2]).prod(axis=1)
    return both / ((box[2:] - box[:2]).prod() + areas - both)


def role_accuracy(pos: pd.DataFrame, truth: pd.DataFrame) -> dict[str, float]:
    """Compare roles and shirt numbers with boxes labelled by eye.

    `n` is the number of truth boxes judged: those marked `unsure` are left out. A truth box
    with no output box counts as `none`, and so does `staff`. A number is judged only where
    the truth has one and the output shows one.
    """
    if "unsure" in truth:
        truth = truth[~truth.unsure.astype(bool)]
    corners = ["x1", "y1", "x2", "y2"]
    people = pos[pos.frame.isin(truth.frame) & (pos.role != "ball")]
    by_frame = dict(iter(people.groupby("frame")))
    roles_right = numbers_right = numbers_judged = 0
    for want in truth.itertuples():
        role, num = "none", 0
        near = by_frame.get(want.frame)
        if near is not None:
            box = np.array([getattr(want, c) for c in corners], float)
            overlap = _overlap(box, near[corners].to_numpy(float))
            best = int(overlap.argmax())
            if overlap[best] >= MATCH_IOU:
                match = near.iloc[best]
                role, num = match.role, match.get("num", 0)
        roles_right += ("none" if role == "staff" else role) == want.role
        if want.num > 0 and num > 0:
            numbers_judged += 1
            numbers_right += int(num) == int(want.num)
    return {
        "role_pct": _pct(roles_right, len(truth)),
        "num_pct": _pct(numbers_right, numbers_judged),
        "n": len(truth),
    }


def _missing(value: float | None) -> bool:
    return value is None or math.isnan(value)


def compare(
    new: dict[str, float | None], base: dict[str, float | None], tol: float = 0.10
) -> list[str]:
    """What got worse than `base` by more than `tol` (relative). Empty means pass.

    None is read as nan, which is how a baseline saved as JSON holds it. A measure `base` has
    and `new` lacks is a failure. Sample sizes are not compared.
    """
    worse = []
    for name, old in base.items():
        if name in SAMPLE_SIZES or _missing(old):
            continue
        value = new.get(name)
        if _missing(value):
            worse.append(f"{name} missing vs {old:.4g}")
            continue
        allowed = max(tol * abs(old), PCT_SLACK if name.endswith("_pct") else 0)
        loss = value - old if name in LOWER_IS_BETTER else old - value
        if loss > allowed + 1e-9:
            worse.append(f"{name} {value:.4g} vs {old:.4g}")
    return worse
