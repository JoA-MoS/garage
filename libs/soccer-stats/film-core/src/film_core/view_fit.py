"""Where the camera points in one picture, and where it stands, from things seen in pictures.

Pixels are those of the 960x540 picture; `film_core.lens` explains centre and lens.
"""

from dataclasses import dataclass
from typing import Literal

import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation

from film_core.field import FieldLines
from film_core.field_fit import (
    MARKING_DEG,
    MAX_MARK_DEG,
    MAX_MEDIAN_DEG,
    FieldFit,
    PanoMeta,
    mark_positions,
)
from film_core.lens import bend, pixels_to_rays, rays_to_pixels
from film_core.settings import FieldSettings

GOOD_PX = 1.0  # what is off by more than this pulls less and less
CENTRE_PX = 15.0  # how far a picture's centre may well be from the likely one
ROUNDS = 8
ENOUGH = 1e-6
STEP = 1e-5
CENTRE_UNIT = 100.0  # pixels, so all six numbers of a view are of the same size

PAINT_DEG = 0.1  # how far paint and ground may be from the straight lines on a level plane
MIN_PAINT_VIEWS = 10  # with less paint than this, the marks alone decide
MIN_PAINT_POINTS = 300
MAX_MOVE_M = 2.0  # further than careful marks can be off


Refinement = Literal["applied", "without_paint", "rejected"]


@dataclass(frozen=True)
class View:
    """R (3, 3) turns field axes into camera axes."""

    R: np.ndarray
    f: float
    centre: np.ndarray  # (2,)

    def pixels(self, rays: np.ndarray, lens) -> np.ndarray:
        """Pixels (..., 2) of directions (..., 3) in field axes; NaN where it cannot look."""
        return rays_to_pixels(rays @ self.R.T, self.f, self.centre, lens)

    def rays(self, xy: np.ndarray, lens) -> np.ndarray:
        """Directions (..., 3) in field axes of pixels (..., 2)."""
        return pixels_to_rays(xy, self.f, self.centre, lens) @ self.R


@dataclass(frozen=True)
class Paint:
    """Points on painted lines as one picture shows them."""

    ground: np.ndarray  # (n, 2) metres, the point of the field's line that was looked for
    along: np.ndarray  # (n, 2) direction of that line
    line: np.ndarray  # (n,) its number
    at: np.ndarray  # (n, 2) pixels where the line should be
    across: np.ndarray  # (n, 2) unit vector at right angles to it in the picture
    off: np.ndarray  # (n,) pixels from there to the paint, in the direction of `across`


def fit_view(
    start: View,
    rays: np.ndarray,
    xy: np.ndarray,
    lens,
    likely_centre: np.ndarray,
    camera: np.ndarray | None = None,
    paint: Paint | None = None,
) -> tuple[View, np.ndarray]:
    """The view that shows directions `rays` (n, 3) at pixels `xy` (n, 2), and each one's error.

    Turning the camera and moving the optical centre look much alike, so with few points the
    centre stays near `likely_centre`. `paint` pulls as hard as all the points together, or as
    many as itself if there are fewer; it needs the position of the camera.
    """
    view = start
    count = len(rays)
    if paint is not None:
        on_ground = np.c_[paint.ground, np.zeros(len(paint.ground))] - camera
        rays = np.concatenate([rays, on_ground])
        target = paint.at + paint.across * paint.off[:, None]
        paint_weight = max(count / len(on_ground), 1.0)
    for _ in range(ROUNDS):
        seen = _shown(view, rays, lens)
        slope = _slope(view, rays, lens, seen)
        error = seen[:count] - xy
        weight = _weight(np.linalg.norm(error, axis=1))
        J = slope[:count]
        A = np.einsum("nki,n,nkj->ij", J, weight, J)
        pull = np.einsum("nki,n,nk->i", J, weight, error)
        if paint is not None:
            error = ((seen[count:] - target) * paint.across).sum(axis=1)
            J = np.einsum("nki,nk->ni", slope[count:], paint.across)
            weight = paint_weight * _weight(np.abs(error))
            A += (J * weight[:, None]).T @ J
            pull += J.T @ (weight * error)
        hold = (CENTRE_UNIT / CENTRE_PX) ** 2
        A[[4, 5], [4, 5]] += hold
        pull[4:] += hold * (view.centre - likely_centre) / CENTRE_UNIT
        A[np.diag_indices(6)] += 1e-6 * A.diagonal() + 1e-9
        move = -np.linalg.solve(A, pull)
        view = View(
            Rotation.from_rotvec(move[:3]).as_matrix() @ view.R,
            float(view.f * np.exp(np.clip(move[3], -0.2, 0.2))),
            view.centre + CENTRE_UNIT * move[4:],
        )
        if np.abs(move).max() < ENOUGH:
            break
    return view, np.linalg.norm(_shown(view, rays[:count], lens) - xy, axis=1)


def _shown(view: View, rays: np.ndarray, lens) -> np.ndarray:
    """Like `View.pixels`, but always a number, so the search can go on from a poor start."""
    ray = rays @ view.R.T
    flat = ray[:, :2] / np.maximum(ray[:, 2:], 1e-3)
    return view.f * bend(flat, lens, beyond=None) + view.centre


def _slope(view: View, rays: np.ndarray, lens, seen: np.ndarray) -> np.ndarray:
    """Change of each pixel (n, 2, 6) with a turn, the logarithm of f, and the centre."""
    slope = np.empty((len(rays), 2, 6))
    for axis, turn in enumerate(STEP * np.eye(3)):
        turned = View(Rotation.from_rotvec(turn).as_matrix() @ view.R, view.f, view.centre)
        slope[:, :, axis] = (_shown(turned, rays, lens) - seen) / STEP
    slope[:, :, 3] = seen - view.centre
    slope[:, :, 4:] = CENTRE_UNIT * np.eye(2)
    return slope


def _weight(off: np.ndarray) -> np.ndarray:
    return 1 / (1 + (off / GOOD_PX) ** 2)


@dataclass(frozen=True)
class LinesInView:
    """The points of the field's lines that a view should show."""

    number: np.ndarray  # (n,) which of the points
    at: np.ndarray  # (n, 2) pixels
    across: np.ndarray  # (n, 2) unit vector at right angles to the line in the picture
    px_per_m: np.ndarray  # (n,) of a metre on the ground across the line


def lines_in_view(lines: FieldLines, view: View, camera: np.ndarray, lens, size) -> LinesInView:
    def pixels(ground):
        return view.pixels(np.c_[ground, np.zeros(len(ground))] - camera, lens)

    sideways = np.c_[-lines.along[:, 1], lines.along[:, 0]]
    with np.errstate(invalid="ignore", divide="ignore"):
        at = pixels(lines.points)
        along = pixels(lines.points + 0.05 * lines.along) - at
        along /= np.linalg.norm(along, axis=1, keepdims=True)
        across = np.c_[-along[:, 1], along[:, 0]]
        metre = np.abs(((pixels(lines.points + 0.1 * sideways) - at) * across).sum(axis=1)) / 0.1
        inside = ((at > 2) & (at < np.array(size) - 3)).all(axis=1) & np.isfinite(metre)
    number = np.flatnonzero(inside)
    return LinesInView(number, at[number], across[number], metre[number])


def refine_fit(
    fit: FieldFit, settings: FieldSettings, pano: PanoMeta, paints: list[tuple[int, Paint]]
) -> tuple[FieldFit, Refinement]:
    """The camera's position and direction from the paint in panorama frames, guarded by the marks.

    `paints` holds the number of a panorama frame and the paint seen in it. Everything about the
    frames stays as it is; only where the panorama sits on the field changes. Every line in every
    frame counts as one observation, however long it is, because its points share their error:
    neither the paint nor the ground is quite straight.

    The marks take part in the fit too, but the lines of 80 frames outvote them easily. That is
    meant: paint is the better witness of centimetres. What keeps the paint from settling on the
    wrong lines is the check at the end: a result that breaks with the marks, or is too far from
    `fit`, is rejected. Then, and with too little paint, `fit` itself is returned.
    """
    paints = [(k, paint) for k, paint in paints if len(paint.off)]
    if len(paints) < MIN_PAINT_VIEWS or sum(len(p.off) for _, p in paints) < MIN_PAINT_POINTS:
        return fit, "without_paint"
    ray = np.concatenate(
        [pano.frame_to_ray(k, p.at + p.across * p.off[:, None]) for k, p in paints]
    )
    ground = np.concatenate([p.ground for _, p in paints])
    along = np.concatenate([p.along for _, p in paints])
    seen = np.concatenate([[k * 1000 + n for n in p.line] for k, p in paints])
    _, which, count = np.unique(seen, return_inverse=True, return_counts=True)
    weight = 1 / np.sqrt(count[which])
    where = mark_positions(settings)
    names = list(settings.marks)
    marks = np.array([(*where[name], 0.0) for name in names])
    marked = pano.pixel_to_ray([(m.x, m.y) for m in settings.marks.values()])

    def moved(p) -> tuple[np.ndarray, np.ndarray]:
        return fit.camera_m + p[3:], fit.R_world_to_pano @ Rotation.from_rotvec(p[:3]).as_matrix()

    def mark_errors(camera, R) -> np.ndarray:
        return np.degrees(_unit(marks - camera) @ R.T - marked)

    def errors(p) -> np.ndarray:
        camera, R = moved(p)
        # A line and the camera span a plane; the paint should be seen within it.
        plane = np.cross(_flat(along), _flat(ground) - camera)
        off = np.degrees((_unit(plane) * (ray @ R)).sum(axis=1))
        return np.r_[
            weight * _soft(off / PAINT_DEG), _soft(mark_errors(camera, R) / MARKING_DEG).ravel()
        ]

    solved = least_squares(errors, np.zeros(6), x_scale=[1e-3] * 3 + [0.1] * 3)
    camera, R = moved(solved.x)
    error = np.linalg.norm(mark_errors(camera, R), axis=1)
    if (
        camera[2] <= 0
        or np.linalg.norm(camera - fit.camera_m) > MAX_MOVE_M
        or np.median(error) > MAX_MEDIAN_DEG
        or error.max() > MAX_MARK_DEG
    ):
        return fit, "rejected"
    return FieldFit(camera, R, dict(zip(names, error.tolist(), strict=True))), "applied"


def _flat(ground: np.ndarray) -> np.ndarray:
    return np.c_[ground, np.zeros(len(ground))]


def _unit(v: np.ndarray) -> np.ndarray:
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def _soft(x: np.ndarray) -> np.ndarray:
    """Its square grows like x^2 near 0 and like |x| far away."""
    return np.sign(x) * np.sqrt(2 * (np.sqrt(1 + x**2) - 1))
