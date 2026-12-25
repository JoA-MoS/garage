"""How far a tracked camera can be trusted, judged by the painted lines of the field.

A wrong camera shows less in how far the paint is from the lines than in how much paint there is:
paint is only looked for near the lines, so a line that is far from its paint finds none, and
what it happens to find instead is close by. So the share of points with paint matters most.

What these numbers cannot see:

- A camera that is a little wrong, which can still mean metres on the ground. Lines that run along
  the error stay on their paint. In a game with many lines across the field, two metres too far
  back left a share of 0.43 against 0.49. In one with only the outer lines, two metres to the side
  left 0.45 against 0.57. One degree of turn left 0.45 and 0.48. None of these gives a warning.
- A camera that is wrong during the whole game, or right for less than about a tenth of it.
  There is no good stretch to compare with, so nobody is warned; only a low `paint_share` is
  left to notice.
- Lines one spacing too far, where all lines are alike and equally far apart.
- A stretch that shows hardly any line.
"""

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

STRETCH_S = 300.0  # the worst stretch reported is this long
LEAST_STRETCH_S = 60.0
SHARE_OF_GAME = 0.05  # a warning needs a stretch this long, or STRETCH_S if that is shorter
ENOUGH_POINTS = 300  # that a stretch must show to be judged
USUAL_PERCENTILE = 90  # of all stretches. High, or a camera that is off for half the game is usual
FAR_BELOW = 1 / 3  # of the usual share. The worst stretch of a good game has more than half of it
MUCH_LOST = 0.1  # of the game


@dataclass(frozen=True)
class Check:
    """One sample compared with the paint."""

    t: float  # seconds
    visible: int  # points of the lines whose paint could be seen
    off_px: np.ndarray  # from line to paint where there is paint, in pixels of 960x540
    off_m: np.ndarray  # the same in metres on the ground; may hold NaN


@dataclass(frozen=True)
class Quality:
    numbers: dict[str, float]
    warnings: tuple[str, ...] = ()  # written for people


def judge(t: np.ndarray, lost: np.ndarray, checks: list[Check]) -> Quality:
    """`t` (n,) and `lost` (n,) are of all samples; `checks` are of some that are not lost.

    A `worst_...` number is of the worst 5 minutes, and `..._from_min` and `..._to_min` say which.
    """
    numbers = {"samples": len(t), "lost": float(np.mean(lost))}
    end = float(t[-1] + (t[1] - t[0] if len(t) > 1 else 0))
    five = _stretches(end, STRETCH_S)

    def worst(name: str, values: np.ndarray, pick: Callable) -> None:
        if np.isfinite(values).any():
            k = pick(values)
            first, last = five[k] / 60
            numbers[name] = float(values[k])
            numbers[f"{name}_from_min"], numbers[f"{name}_to_min"] = float(first), float(last)

    if lost.any():
        shares = np.array([lost[(t >= a) & (t < b)].mean() for a, b in five])
        worst("worst_lost", shares, np.nanargmax)

    px = np.concatenate([c.off_px for c in checks] or [[]])
    metres = np.concatenate([c.off_m for c in checks] or [[]])
    metres = metres[np.isfinite(metres)]
    if len(metres):  # in pixels of the video, which are half as large
        numbers |= {
            "line_error_px": 2 * float(np.median(px)),
            "line_error_px_90": 2 * float(np.percentile(px, 90)),
            "line_error_m": float(np.median(metres)),
            "line_error_m_90": float(np.percentile(metres, 90)),
        }
        worst("worst_line_error_px", _line_errors(checks, five), np.nanargmax)
    visible = sum(c.visible for c in checks)
    if visible:
        numbers["paint_share"] = sum(len(c.off_px) for c in checks) / visible
        worst("worst_paint_share", _paint_shares(checks, five), np.nanargmin)
    return Quality(numbers, tuple(_warnings(end, numbers["lost"], checks)))


def _warnings(end: float, lost: float, checks: list[Check]) -> list[str]:
    said = []
    stretches = _stretches(end, np.clip(SHARE_OF_GAME * end, LEAST_STRETCH_S, STRETCH_S))
    shares = _paint_shares(checks, stretches)
    if np.isfinite(shares).any():
        usual = np.nanpercentile(shares, USUAL_PERCENTILE)
        bad = stretches[shares < FAR_BELOW * usual]  # NaN is not smaller
        if len(bad):
            when = " and ".join(f"minute {a / 60:.0f} to {b / 60:.0f}" for a, b in _joined(bad))
            said.append(
                f"From {when} the field's lines are mostly not where they should be. The camera "
                "may have been moved, and positions on the field are then wrong"
            )
    if lost > MUCH_LOST:
        said.append(
            f"The camera could not be followed in {lost:.0%} of the video, so positions on the "
            "field are missing there. Black pictures count too"
        )
    return said


def _stretches(end: float, length: float) -> np.ndarray:
    """Start and end (n, 2) in seconds of all stretches this long, every 5 s; or the whole game."""
    if end <= length:
        return np.array([[0.0, end]])
    start = np.append(np.arange(0, end - length, 5.0), end - length)
    return np.c_[start, start + length]


def _paint_shares(checks: list[Check], stretches: np.ndarray) -> np.ndarray:
    """Of the visible points of each stretch, the share with paint; NaN if it shows too few."""
    t = np.array([c.t for c in checks])
    visible = np.array([c.visible for c in checks])
    found = np.array([len(c.off_px) for c in checks])
    shares = np.full(len(stretches), np.nan)
    for k, (a, b) in enumerate(stretches):
        inside = (t >= a) & (t < b)
        if (count := visible[inside].sum()) >= ENOUGH_POINTS:
            shares[k] = found[inside].sum() / count
    return shares


def _line_errors(checks: list[Check], stretches: np.ndarray) -> np.ndarray:
    """The median in pixels of the video of each stretch; NaN if it has too little paint."""
    errors = np.full(len(stretches), np.nan)
    for k, (a, b) in enumerate(stretches):
        inside = [c.off_px for c in checks if a <= c.t < b]
        if sum(map(len, inside)) >= ENOUGH_POINTS / 10:
            errors[k] = 2 * np.median(np.concatenate(inside))
    return errors


def _joined(stretches: np.ndarray) -> list[tuple[float, float]]:
    """Stretches in order of their start, those that meet made one."""
    joined = [tuple(stretches[0])]
    for a, b in stretches[1:]:
        if a <= joined[-1][1]:
            joined[-1] = joined[-1][0], b
        else:
            joined.append((a, b))
    return joined
