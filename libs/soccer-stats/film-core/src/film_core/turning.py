"""Directions, zoom and lens of a camera that turns on one spot, from points its pictures share.

Two pictures of such a camera are linked by its turn alone, whatever the scene. Enough of them
fix everything about the camera itself, so nothing is assumed about its make, its zoom or the
field. Pixels are those of the 960x540 picture; see `film_core.lens` for centre and lens.

The lens of a real camera sits a few cm ahead of the axis it turns around, so what is near shifts
a little between pictures. Left out, that looks like another zoom and lens. Once it is known where
down is, the ground's distance in every direction is known too, in camera heights, and the offset
can be one more unknown.
"""

from collections import deque
from dataclasses import dataclass, replace

import numpy as np
from scipy.spatial.transform import Rotation

from film_core.camera import WORK_SIZE
from film_core.lens import STRAIGHT, bend, unbend

MIDDLE = np.array(WORK_SIZE) / 2
TYPICAL_F = 0.6 * WORK_SIZE[0]  # only where the search starts if the pictures give no estimate

GOOD_PX = 1.0  # points off by more than this pull less
# How far things may be from nothing special, unless the pictures say otherwise. Loose: they
# only decide what too narrow a turn leaves open.
CENTRE_PX = 100.0
LENS_BEND = 0.5
AHEAD = 0.1  # camera heights
LOG_F = 0.4  # half to twice the first estimate is nothing special
ROUNDS = 300  # a long lens that turns little needs up to 80
ENOUGH = 1e-7  # stop when a round improves the fit by a smaller part than this
STEP = 1e-5
PER_PICTURE = 6  # turn (3), log focal length, centre (2)


@dataclass(frozen=True)
class Match:
    """Points seen in pictures `a` and `b`, and the homography from a to b that they agree on."""

    a: int
    b: int
    xy_a: np.ndarray  # (n, 2)
    xy_b: np.ndarray
    H: np.ndarray  # (3, 3)


@dataclass(frozen=True)
class Turning:
    """One entry per picture that could be linked to the others."""

    pictures: np.ndarray  # (n,) their numbers in the matches
    R: np.ndarray  # (n, 3, 3) camera rays to rays all pictures share
    f: np.ndarray  # (n,)
    centre: np.ndarray  # (n, 2)
    lens: tuple[float, float]
    error_px: np.ndarray  # one per matched point, in pixels of the picture
    f_doubt: np.ndarray  # (n,) part of f that points off by a pixel could change it by
    settled: bool  # False if the search was cut off
    ahead: float = 0.0  # camera heights from the turning axis forward to the optical centre


def rough_directions(matches: list[Match]) -> Turning:
    """The largest set of linked pictures, chained from the best linked one. A few degrees off."""
    links: dict[int, list[tuple[int, int, np.ndarray]]] = {}
    for m in matches:
        links.setdefault(m.a, []).append((len(m.xy_a), m.b, m.H))
        links.setdefault(m.b, []).append((len(m.xy_a), m.a, np.linalg.inv(m.H)))
    guesses = [f for m in matches for f in _focal_lengths(m.H)]
    start_f = float(np.median(guesses)) if guesses else TYPICAL_F
    best: dict[int, tuple[np.ndarray, float]] = {}
    left = sorted(links, key=lambda i: (-sum(n for n, *_ in links[i]), i))
    while left:
        found = {left[0]: (np.eye(3), start_f)}
        queue = deque(found)
        while queue:
            i = queue.popleft()
            R, f = found[i]
            for _, j, H in sorted(links[i], key=lambda link: (-link[0], link[1])):
                if j not in found:
                    f_j = _focal_length_of_b(H, f)
                    found[j] = R @ _turn(H, f, f_j).T, f_j
                    queue.append(j)
        left = [i for i in left if i not in found]
        if len(found) > len(best):
            best = found
    pictures = np.array(sorted(best), int)
    return Turning(
        pictures,
        np.array([best[i][0] for i in pictures]).reshape(-1, 3, 3),
        np.array([best[i][1] for i in pictures]),
        np.tile(MIDDLE, (len(pictures), 1)),
        STRAIGHT,
        np.empty(0),
        np.full(len(pictures), LOG_F),
        False,
    )


def solve_turning(
    matches: list[Match], down: np.ndarray | None = None, start: Turning | None = None
) -> Turning:
    """Fit all directions, focal lengths and centres and the lens together (bundle adjustment).

    With `down`, a unit vector in the shared rays of `start`, `ahead` is fitted too. The search
    begins at `start`, an earlier solution with all pictures of the matches.
    """
    rough = rough_directions(matches)
    if start is not None:
        at = np.searchsorted(start.pictures, rough.pictures)
        rough = replace(
            start, pictures=rough.pictures, R=start.R[at], f=start.f[at], centre=start.centre[at]
        )
    where = {int(picture): k for k, picture in enumerate(rough.pictures)}
    matches = [m for m in matches if m.a in where and m.b in where]
    if not matches:
        return rough
    return _Fit(rough, matches, where, down).solve()


def _at_middle(H: np.ndarray) -> np.ndarray:
    """The same homography for pixels counted from the middle of the picture."""
    shift = np.eye(3)
    shift[:2, 2] = MIDDLE
    return np.linalg.inv(shift) @ H @ shift


def _focal_length_of_b(H: np.ndarray, f_a: float) -> float:
    """The one that makes the rows of `_turn`'s matrix equally long, as in a rotation."""
    rows = np.linalg.norm(_at_middle(H) @ np.diag([f_a, f_a, 1]), axis=1)
    return float(f_a * np.clip(np.sqrt(rows[0] * rows[1]) / rows[2] / f_a, 0.3, 3.0))


def _turn(H: np.ndarray, f_a: float, f_b: float) -> np.ndarray:
    """The rotation from rays of a to rays of b nearest to this homography."""
    M = np.diag([1 / f_b, 1 / f_b, 1]) @ _at_middle(H) @ np.diag([f_a, f_a, 1])
    M = M * np.sign(np.linalg.det(M))
    u, _, vt = np.linalg.svd(M)
    return u @ np.diag([1, 1, np.linalg.det(u @ vt)]) @ vt


def _focal_lengths(H: np.ndarray) -> list[float]:
    """Focal length of picture a if the turn is large enough to show it.

    The first two rows of `_turn`'s matrix must be at right angles and equally long.
    """
    h = _at_middle(H)
    h = h / np.linalg.norm(h[:2, :2])
    (a, b, c), (d, e, g) = h[0], h[1]
    options = [(-(a * d + b * e), c * g), (a * a + b * b - d * d - e * e, g * g - c * c)]
    below, above = max(options, key=lambda pair: abs(pair[0]))
    if abs(below) < 0.02 or above / below <= 0:
        return []
    f = float(np.sqrt(above / below))
    return [f] if 0.2 * WORK_SIZE[0] < f < 5 * WORK_SIZE[0] else []


class _Fit:
    """Levenberg-Marquardt over PER_PICTURE numbers a picture and those that all pictures share.

    Shared are the two of the lens and, if `down` is given, `ahead`.

    The slopes are measured by small steps. A point's error depends on its own two pictures only,
    so one step serves every match at once.
    """

    def __init__(self, start: Turning, matches: list[Match], where: dict[int, int], down=None):
        sizes = [len(m.xy_a) for m in matches]
        self.first = np.r_[0, np.cumsum(sizes)[:-1]]  # of each match's points
        self.pair = np.array([(where[m.a], where[m.b]) for m in matches])
        self.a, self.b = np.repeat(self.pair, sizes, axis=0).T
        self.xy_a = np.concatenate([m.xy_a for m in matches]).astype(float)
        self.xy_b = np.concatenate([m.xy_b for m in matches]).astype(float)
        self.now = self.start = start
        self.count = len(start.pictures)
        self.down = down
        self.holds = np.array([LENS_BEND, LENS_BEND] + ([] if down is None else [AHEAD]))
        self.held = int(np.bincount(self.pair.ravel()).argmax())  # its direction is the reference

    def _shared(self, at: Turning) -> np.ndarray:
        return np.array([*at.lens, at.ahead][: len(self.holds)])

    def errors(self, at: Turning, move_a, move_b, shared) -> np.ndarray:
        """Pixels of picture b between each of its points and where the point of a lands.

        In real pixels, bend and all. Measured between directions instead, a focal length of 0
        would make every error 0.
        """
        lens = shared[:2]
        ray = self._rays(at, self.a, self.xy_a, move_a, lens)
        ray = np.einsum("nij,nj->ni", at.R[self.a], ray)
        if self.down is not None:
            # What is below the horizon lies on the ground, this near for a ray of this length.
            nearness = np.maximum(ray @ self.down, 0)[:, None]
            apart = self._ahead(at, move_a)[self.a] - self._ahead(at, move_b)[self.b]
            ray = ray + shared[2] * nearness * apart
        ray = np.einsum("nji,nj->ni", at.R[self.b], ray)
        ray = ray - np.cross(np.broadcast_to(move_b[:3], ray.shape), ray)
        flat = ray[:, :2] / np.maximum(ray[:, 2:], 1e-3)
        f, centre = self._zoom(at, self.b, move_b)
        return f * bend(flat, lens, beyond=None) + centre - self.xy_b

    @staticmethod
    def _ahead(at: Turning, move) -> np.ndarray:
        """Which way every picture looks."""
        ahead = np.array([0.0, 0.0, 1.0])
        return at.R @ (ahead + np.cross(move[:3], ahead))

    def _rays(self, at: Turning, picture, xy, move, lens) -> np.ndarray:
        f, centre = self._zoom(at, picture, move)
        ray = np.c_[unbend((xy - centre) / f, lens), np.ones(len(xy))]
        return ray + np.cross(np.broadcast_to(move[:3], ray.shape), ray)

    @staticmethod
    def _zoom(at: Turning, picture, move) -> tuple[np.ndarray, np.ndarray]:
        f = at.f[picture, None] * np.exp(move[3])
        return f, at.centre[picture] + CENTRE_PX * move[4:]

    def solve(self) -> Turning:
        still = np.zeros(PER_PICTURE)
        errors = self.errors(self.now, still, still, self._shared(self.now))
        cost = self._cost(errors, self.now)
        damping, settled = 1e-3, False
        for _ in range(ROUNDS):
            slope, pull = self._normal_equations(errors)
            while True:
                damped = slope + np.diag(damping * np.diag(slope))
                new = self._moved(-np.linalg.solve(damped, pull))
                new_errors = self.errors(new, still, still, self._shared(new))
                new_cost = self._cost(new_errors, new)
                if new_cost < cost:
                    break
                damping *= 5
                if damping > 1e8:  # no step in any direction improves it
                    return self._result(errors, settled=True)
            settled = bool(cost - new_cost <= ENOUGH * cost)
            self.now, errors, cost = new, new_errors, new_cost
            damping = max(damping / 5, 1e-9)
            if settled:
                break
        return self._result(errors, settled)

    def _result(self, errors: np.ndarray, settled: bool) -> Turning:
        spread = np.diag(np.linalg.inv(self._normal_equations(errors)[0]))
        return replace(
            self.now,
            error_px=np.linalg.norm(errors, axis=1),
            f_doubt=np.sqrt(spread[3 : -len(self.holds) : PER_PICTURE]),
            settled=settled,
        )

    def _cost(self, errors: np.ndarray, at: Turning) -> float:
        off = np.linalg.norm(errors, axis=1)
        points = np.where(off < GOOD_PX, off**2 / 2, GOOD_PX * (off - GOOD_PX / 2)).sum()
        return points + sum((held**2).sum() / 2 for held in self._from_nothing_special(at))

    def _from_nothing_special(self, at: Turning) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        zoom = np.log(at.f / self.start.f) / LOG_F
        return (at.centre - MIDDLE) / CENTRE_PX, zoom, self._shared(at) / self.holds

    def _normal_equations(self, errors: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        off = np.linalg.norm(errors, axis=1)
        weight = np.where(off < GOOD_PX, 1, GOOD_PX / np.maximum(off, GOOD_PX))
        still, steps = np.zeros(PER_PICTURE), STEP * np.eye(PER_PICTURE)
        now, shared = self.now, self._shared(self.now)
        moved = [self.errors(now, step, still, shared) for step in steps]
        moved += [self.errors(now, still, step, shared) for step in steps]
        steps = STEP * np.eye(len(shared))
        moved += [self.errors(now, still, still, shared + step) for step in steps]
        J = (np.stack(moved, axis=-1) - errors[..., None]) / STEP
        weighted = J * weight[:, None, None]
        blocks = np.add.reduceat(np.einsum("nia,nib->nab", weighted, J), self.first)
        pulls = np.add.reduceat(np.einsum("nia,ni->na", weighted, errors), self.first)

        size = PER_PICTURE * self.count + len(shared)
        own = PER_PICTURE * self.pair[:, :, None] + np.arange(PER_PICTURE)
        last = np.arange(size - len(shared), size)
        shared_at = np.broadcast_to(last, (len(own), len(shared)))
        at = np.concatenate([own.reshape(len(own), -1), shared_at], axis=1)
        slope, pull = np.zeros((size, size)), np.zeros(size)
        np.add.at(slope, (at[:, :, None], at[:, None, :]), blocks)
        np.add.at(pull, at, pulls)

        centre_off, zoom_off, shared_off = self._from_nothing_special(now)
        zooms = PER_PICTURE * np.arange(self.count) + 3
        slope[zooms, zooms] += 1 / LOG_F**2
        pull[zooms] += zoom_off / LOG_F
        centres = (PER_PICTURE * np.arange(self.count)[:, None] + [4, 5]).ravel()
        slope[centres, centres] += 1
        pull[centres] += centre_off.ravel()
        slope[last, last] += 1 / self.holds**2
        pull[last] += shared_off / self.holds
        reference = PER_PICTURE * self.held + np.arange(3)
        slope[reference, reference] += 1e9
        if self.down is not None:
            # Turning everything against `down` would change the errors, so without this the
            # reference creeps a little every round and the search does not settle.
            pull[reference] = 0
        return slope, pull

    def _moved(self, move: np.ndarray) -> Turning:
        now, count = self.now, len(self.holds)
        own = move[:-count].reshape(-1, PER_PICTURE)
        shared = (self._shared(now) + move[-count:]).tolist()
        return replace(
            now,
            R=now.R @ Rotation.from_rotvec(own[:, :3]).as_matrix(),
            f=now.f * np.exp(np.clip(own[:, 3], -0.3, 0.3)),
            centre=now.centre + CENTRE_PX * own[:, 4:],
            lens=tuple(shared[:2]),
            ahead=shared[2] if count > 2 else now.ahead,
        )
