"""Find the camera's position and direction from field points marked on the panorama."""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated

import numpy as np
from pydantic import BaseModel, ConfigDict
from pydantic import Field as Limits
from scipy.ndimage import minimum_filter
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation

from film_core.lens import STRAIGHT, pixels_to_rays, rays_to_pixels
from film_core.settings import FieldSettings

MIN_MARKS = 6  # with fewer, one wrong mark can pass or a good one can be blamed
MAX_MEDIAN_DEG = 0.5
MAX_MARK_DEG = 3.0

ROBUST_RAD = 0.005  # marks further off than this pull less on the fit
MARKING_DEG = 0.25  # how far off careful marks are
MAX_CAMERA_DOUBT_M = 5.0  # how far such errors may move the camera
SAME_CAMERA_M = 2.0  # two solutions closer than this are one
SAME_ZOOM = 0.03  # focal lengths that differ by a smaller part than this are one zoom

Three = Annotated[list[float], Limits(min_length=3, max_length=3)]
Two = tuple[float, float]


class PanoFrame(BaseModel):
    """One video frame of the panorama. R turns camera rays into panorama rays.

    `f` and `centre` are in pixels of the 960x540 picture; see film_core.lens for other sizes.
    """

    model_config = ConfigDict(allow_inf_nan=False)

    t: float
    f: float = Limits(gt=0, description="Focal length in pixels of the 960x540 picture.")
    R: Annotated[list[Three], Limits(min_length=3, max_length=3)]
    centre: Two = Limits(
        (480.0, 270.0), description="Where the optical axis meets the 960x540 picture."
    )


class PanoMeta(BaseModel):
    """Which way each panorama pixel looks.

    Columns are equal steps of yaw and rows equal steps of pitch, in radians. Rays have x right,
    y down and z forward.
    """

    model_config = ConfigDict(extra="ignore", allow_inf_nan=False)

    yaw0: float
    pitch0: float
    step: float = Limits(gt=0)
    width: int = Limits(gt=0)
    height: int = Limits(gt=0)
    frames: list[PanoFrame]
    lens: Two = Limits(STRAIGHT, description="Bend of the lens, see film_core.lens.")
    id: str = Limits("", description="Changes with the panorama's picture; marks belong to one.")

    def pixel_to_ray(self, xy) -> np.ndarray:
        """Unit rays (..., 3) of panorama pixels (..., 2)."""
        xy = np.asarray(xy, float)
        yaw, pitch = self.yaw0 + xy[..., 0] * self.step, self.pitch0 + xy[..., 1] * self.step
        return np.stack(
            [np.sin(yaw) * np.cos(pitch), np.sin(pitch), np.cos(yaw) * np.cos(pitch)], axis=-1
        )

    def ray_to_pixel(self, ray) -> np.ndarray:
        """Panorama pixels (..., 2) of rays (..., 3) of any length."""
        ray = np.asarray(ray, float)
        ray = ray / np.linalg.norm(ray, axis=-1, keepdims=True)
        middle = self.yaw0 + self.width * self.step / 2
        yaw = np.arctan2(ray[..., 0], ray[..., 2])
        yaw = middle + (yaw - middle + np.pi) % (2 * np.pi) - np.pi
        pitch = np.arcsin(np.clip(ray[..., 1], -1, 1))
        return np.stack([yaw - self.yaw0, pitch - self.pitch0], axis=-1) / self.step

    def frame_to_ray(self, number: int, xy) -> np.ndarray:
        """Unit panorama rays (..., 3) of pixels (..., 2) of the 960x540 picture of a frame."""
        frame = self.frames[number]
        return _unit(pixels_to_rays(xy, frame.f, frame.centre, self.lens) @ np.array(frame.R).T)

    def ray_to_frame(self, number: int, ray) -> np.ndarray:
        """The inverse of `frame_to_ray`: NaN where the frame's camera cannot look."""
        frame = self.frames[number]
        ray = np.asarray(ray, float) @ np.array(frame.R)
        return rays_to_pixels(ray, frame.f, frame.centre, self.lens)

    def centre_at(self, f) -> np.ndarray:
        """Likely optical centre (..., 2) of a frame with this focal length (...).

        Zooming may crop the lens's picture off its middle, so the centre mostly moves with the
        zoom. It is the median at each zoom of the panorama, and in between on a straight line.

        Only a first guess. Most frames are within 3 pixels of it, but one real camera had two
        centres at its longest zoom, 78 pixels apart, and one frame in six had the rarer one.
        """
        frames = sorted(self.frames, key=lambda frame: frame.f)
        zoom = np.log([frame.f for frame in frames])
        levels = np.split(np.arange(len(frames)), np.flatnonzero(np.diff(zoom) > SAME_ZOOM) + 1)
        centre = np.array([frame.centre for frame in frames])
        at = [np.median(zoom[level]) for level in levels]
        middles = np.array([np.median(centre[level], axis=0) for level in levels])
        return np.stack([np.interp(np.log(f), at, axis) for axis in middles.T], axis=-1)


class FieldFitError(ValueError):
    """The marks do not give a camera. The message is written for the person who marked them."""


@dataclass
class FieldFit:
    camera_m: np.ndarray  # (3,) field metres, Z up
    R_world_to_pano: np.ndarray  # (3, 3) field axes to panorama rays
    error_deg: dict[str, float]  # how far each mark is from where the fit puts it

    def save(self, path) -> None:
        data = {
            "camera_m": self.camera_m.tolist(),
            "R_world_to_pano": self.R_world_to_pano.tolist(),
            "error_deg": self.error_deg,
        }
        Path(path).write_text(json.dumps(data, indent=1), encoding="utf-8")

    @classmethod
    def load(cls, path) -> "FieldFit":
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls(np.array(data["camera_m"]), np.array(data["R_world_to_pano"]), data["error_deg"])


def mark_positions(s: FieldSettings) -> dict[str, tuple[float, float]]:
    """Where on the field each point is that can be marked, by its key."""
    x, y, goal = s.length_m / 2, s.width_m / 2, s.boxes.goal_w / 2
    return {
        "c_nl": (-x, -y),
        "c_nr": (x, -y),
        "c_fl": (-x, y),
        "c_fr": (x, y),
        "h_n": (0, -y),
        "h_f": (0, y),
        "spot": (0, 0),
        "gl_n": (-x, -goal),
        "gl_f": (-x, goal),
        "gr_n": (x, -goal),
        "gr_f": (x, goal),
    }


@dataclass
class _Solution:
    camera: np.ndarray
    R: np.ndarray

    def rays(self, points: np.ndarray) -> np.ndarray:
        return _unit((points - self.camera) @ self.R.T)

    def errors(self, points: np.ndarray, seen: np.ndarray) -> np.ndarray:
        """Degrees between each mark and where this solution puts it."""
        half = np.linalg.norm(self.rays(points) - seen, axis=1) / 2
        return np.degrees(2 * np.arcsin(np.clip(half, 0, 1)))


def _unit(v: np.ndarray) -> np.ndarray:
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def _starts(points: np.ndarray, seen: np.ndarray, s: FieldSettings) -> list[_Solution]:
    """Rough cameras to refine: the best few on a grid of positions beside the field.

    For a given position the best rotation has a closed form (Kabsch).
    """
    xs = np.linspace(-0.6, 0.6, 13) * s.length_m
    ys = -s.width_m / 2 - np.array([-12, -6, -2, 0.5, 2, 4, 7, 11, 17, 26, 40, 60])
    zs = np.array([1, 1.7, 2.8, 4.5, 7, 11, 18, 30])
    grid = np.stack(np.meshgrid(xs, ys, zs, indexing="ij"), axis=-1)
    rays = _unit(points - grid[..., None, :])
    u, size, vt = np.linalg.svd(np.einsum("ni,...nj->...ij", seen, rays))
    mirrored = np.sign(np.linalg.det(u @ vt))
    u[..., 2] *= mirrored[..., None]
    misfit = -(size[..., 0] + size[..., 1] + mirrored * size[..., 2])
    lowest = np.argwhere(misfit == minimum_filter(misfit, size=3, mode="nearest"))
    lowest = sorted(map(tuple, lowest), key=lambda i: misfit[i])[:6]
    return [_Solution(grid[i], u[i] @ vt[i]) for i in lowest]


def _solutions(points: np.ndarray, seen: np.ndarray, s: FieldSettings) -> list[_Solution]:
    """Cameras that explain the marks, best first: above the ground, on the near side."""
    found = []
    for start in _starts(points, seen, s):

        def at(p, start=start):
            turn = Rotation.from_rotvec(p[:3]).as_matrix()
            return _Solution(p[3:] * s.width_m, turn @ start.R)

        # The difference of unit rays, not their cross product: that is also zero for a camera
        # below the ground looking the opposite way.
        fit = least_squares(
            lambda p, at=at: (at(p).rays(points) - seen).ravel(),
            np.r_[0, 0, 0, start.camera / s.width_m],
            loss="soft_l1",
            f_scale=ROBUST_RAD,
        )
        solution = at(fit.x)
        if solution.camera[2] > 0 and solution.camera[1] < 0:
            found.append((fit.cost, solution))
    return [solution for _, solution in sorted(found, key=lambda pair: pair[0])]


def _camera_doubt(solution: _Solution, points: np.ndarray) -> float:
    """How many metres ordinary marking errors could move this camera; inf if it is not fixed."""
    offset = points - solution.camera
    d = _unit(offset)
    across = np.eye(3) - d[:, :, None] * d[:, None, :]
    by_position = -across / np.linalg.norm(offset, axis=1)[:, None, None]
    by_turn = np.cross(np.eye(3)[None], d[:, None, :]).swapaxes(1, 2)  # axis x d, as columns
    slope = np.concatenate([by_turn, by_position], axis=2).reshape(-1, 6)
    slope[:, 3:] *= np.linalg.norm(offset, axis=1).mean()  # so all six columns are comparable
    size, vt = np.linalg.svd(slope, full_matrices=False)[1:]
    if size[-1] < 1e-9 * size[0]:
        return np.inf
    spread = np.linalg.norm(vt[:, 3:] / size[:, None], axis=1)
    metres = np.linalg.norm(offset, axis=1).mean()
    return float(np.radians(MARKING_DEG) * np.linalg.norm(spread) * metres)


def _agrees(errors: np.ndarray) -> bool:
    return np.median(errors) <= MAX_MEDIAN_DEG and errors.max() <= MAX_MARK_DEG


def _wrong_mark(
    points: np.ndarray, seen: np.ndarray, s: FieldSettings, misfit: float
) -> tuple[int, float] | None:
    """The one mark without which the others agree, and how far it is from where they put it.

    A mark far off pulls the fit toward itself. The largest error can then belong to a good mark,
    or, for a mark close to the camera, every error can stay small around a wrong camera. So each
    mark is judged by a fit without it, and is wrong if that fit is at least twice as good as the
    fit of all marks (`misfit`).
    """
    best = None
    for i in range(len(points)):
        rest = np.arange(len(points)) != i
        for solution in _solutions(points[rest], seen[rest], s)[:1]:
            errors = solution.errors(points, seen)
            left = _rms(errors[rest])
            wrong = errors[i] > MAX_MARK_DEG and left < misfit / 2 and _agrees(errors[rest])
            if wrong and (best is None or left < best[0]):
                best = left, i, errors[i]
    return best and best[1:]


def fit_field(field: FieldSettings, pano: PanoMeta) -> FieldFit:
    """Fit the camera to the marks, on the measured length and width of the field.

    Raises FieldFitError if the marks are too few, disagree, or do not fix the camera. Its message
    names a mark by key and holds nothing else from the settings.
    """
    names = list(field.marks)
    if len(names) < MIN_MARKS:
        were = "was" if len(names) == 1 else "were"
        raise FieldFitError(f"Mark at least {MIN_MARKS} field points; {len(names)} {were} given")
    for name, mark in field.marks.items():
        if not (0 <= mark.x <= pano.width and 0 <= mark.y <= pano.height):
            raise FieldFitError(f'Mark "{name}" is outside the panorama. Mark it again')
    where = mark_positions(field)
    points = np.array([(*where[name], 0.0) for name in names])
    seen = pano.pixel_to_ray([(mark.x, mark.y) for mark in field.marks.values()])

    solutions = _solutions(points, seen, field)
    if not solutions:
        raise FieldFitError("The marks do not fit a camera beside the field. Check every mark")
    best = solutions[0]
    errors = best.errors(points, seen)
    wrong = _wrong_mark(points, seen, field, _rms(errors))
    typical = np.median(errors)
    # If most marks miss and the suspect is not among them, the marks as a whole are off: a
    # suspect close to the camera is then only the one that holds the fit in a wrong place.
    if wrong and (typical <= MAX_MEDIAN_DEG or errors[wrong[0]] > typical):
        raise FieldFitError(
            f'Mark "{names[wrong[0]]}" is {wrong[1]:.1f} degrees from where the other marks put '
            "it. Move it, or if it is right, check the others and the field's length and width"
        )
    if not _agrees(errors):
        worst = int(errors.argmax())
        raise FieldFitError(
            "The marks as a whole do not fit the field size. The field's length and width or the "
            "panorama may be off, or more than one mark is wrong. "
            f'The mark that fits worst is "{names[worst]}", '
            f"{errors[worst]:.1f} degrees off"
        )

    others = [
        other
        for other in solutions[1:]
        if np.linalg.norm(other.camera - best.camera) > SAME_CAMERA_M
        and _rms(other.errors(points, seen)) < max(2 * _rms(errors), MARKING_DEG)
    ]
    if others or _camera_doubt(best, points) > MAX_CAMERA_DOUBT_M:
        raise FieldFitError(
            "These marks do not fix the camera's position. Mark more points, spread over the field"
        )
    return FieldFit(best.camera, best.R, dict(zip(names, errors.tolist(), strict=True)))


def _rms(errors: np.ndarray) -> float:
    return float(np.sqrt(np.mean(errors**2)))
