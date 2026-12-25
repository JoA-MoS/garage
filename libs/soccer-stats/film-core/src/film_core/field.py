"""The measured field in metres: origin at the centre spot, X along the touchlines (right in the
picture is +), Y away from the camera."""

from dataclasses import dataclass

import numpy as np

from film_core.settings import YD, BoxSizes, FieldSettings

POINT_STEP = 0.75  # metres between line points, about what the camera tracker was tuned with
FOOTBALL_LINES = 10  # 5-yard lines from the 50 to a football goal line


@dataclass(frozen=True)
class FieldLines:
    """Points along painted lines, line after line and in order on each."""

    points: np.ndarray  # (n, 2) metres
    along: np.ndarray  # (n, 2) unit vector in the direction of the point's line
    number: np.ndarray  # (n,) of the line


@dataclass(frozen=True)
class Field:
    half_length: float
    half_width: float
    boxes: BoxSizes

    @classmethod
    def of(cls, s: FieldSettings) -> "Field":
        return cls(s.length_m / 2, s.width_m / 2, s.boxes)

    def contains(self, X, Y, margin: float = 0.0) -> np.ndarray:
        """Whether each point is within `margin` metres of the field. False for NaN."""
        inside_x = np.abs(np.asarray(X, float)) <= self.half_length + margin
        return inside_x & (np.abs(np.asarray(Y, float)) <= self.half_width + margin)

    def line_points(self, kinds: list[str]) -> np.ndarray:
        """Points along the painted lines of these kinds (`settings.SnapLine`), as (n, 2) metres."""
        return self.lines(kinds).points

    def lines(self, kinds: list[str]) -> FieldLines:
        """The same points with the line that each belongs to."""
        x, y = self.half_length, self.half_width
        lines = []
        for kind in kinds:
            if kind == "touchlines":
                lines += [((-x, side), (x, side)) for side in (-y, y)]
            elif kind == "goal_lines":
                lines += [((end, -y), (end, y)) for end in (-x, x)]
            elif kind == "halfway":
                lines.append(((0, -y), (0, y)))
            elif kind == "football_yards":
                # Without the 50, which is often painted in another colour.
                count = min(FOOTBALL_LINES, int(x / (5 * YD) + 1e-9))
                at = [n * 5 * YD for n in range(-count, count + 1) if n]
                lines += [((x5, -y), (x5, y)) for x5 in at]
            else:
                raise ValueError(f"unknown kind of line: {kind}")
        points = [_points(a, b) for a, b in lines]
        count = [len(p) for p in points]
        along = np.array([np.subtract(b, a) for a, b in lines], float).reshape(-1, 2)
        along /= np.linalg.norm(along, axis=1, keepdims=True)
        return FieldLines(
            np.vstack([np.empty((0, 2)), *points]),
            np.repeat(along, count, axis=0),
            np.repeat(np.arange(len(lines)), count),
        )


def _points(a: tuple[float, float], b: tuple[float, float]) -> np.ndarray:
    count = int(np.ceil(np.hypot(b[0] - a[0], b[1] - a[1]) / POINT_STEP)) + 1
    return np.linspace(a, b, count)
