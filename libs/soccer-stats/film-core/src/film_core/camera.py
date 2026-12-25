"""Where the camera pointed at each moment, and the way between picture and field.

The camera stands still at `C` and turns and zooms. Pixels are those of the 1920x1080 analysis
copy; field positions are metres, as in `film_core.field`.
"""

import warnings
from itertools import pairwise

import numpy as np
import pandas as pd
from scipy.ndimage import gaussian_filter1d, median_filter
from scipy.spatial.transform import Rotation

from film_core.lens import STRAIGHT, bend, pixels_to_rays

WORK_SIZE = (960, 540)  # the tracker's picture size, which `f` belongs to
FULL_SCALE = 2.0  # from the work size to 1920x1080
MIDDLE = (480.0, 270.0)  # of the work size picture

ANCHORED, SNAPPED, LOST = 1, 2, 3  # `flag`; 0 is a plain frame-to-frame fit
MAX_DRIFT_DEG = 5.0  # a larger jump at a reset is the tracker finding its place again
MIN_RUN = 3  # samples
FOOT_ERROR = 2.0  # pixels of the video that the bottom of a box is usually off the feet


class Camera:
    """t (n,) seconds, R (n, 3, 3) field to camera, f (n,) pixels at the work size, flag (n,),
    C (3,) metres. Camera axes are x right, y down, z forward.

    `centre` (n, 2) is where the optical axis meets the picture, in pixels at the work size;
    without it, the middle. `lens` is the bend of the lens, the same at all times. Both are
    explained in `film_core.lens`. A pixel of the video is twice one of the work size here.
    """

    def __init__(self, t, R, f, flag, C, centre=None, lens=STRAIGHT):
        t = np.asarray(t, float)
        if not len(t):
            raise ValueError("the camera track has no samples")
        order = np.argsort(t, kind="stable")
        self.t = t[order]
        self.R = np.asarray(R, float)[order]
        self.f = np.asarray(f, float)[order]
        self.flag = np.asarray(flag, int)[order]
        self.C = np.asarray(C, float)
        self.centre = np.tile(MIDDLE, (len(order), 1))
        if centre is not None:
            self.centre = np.asarray(centre, float)[order]
        self.lens = float(lens[0]), float(lens[1])
        if not (np.isfinite(self.f) & (self.f > 0)).all():
            raise ValueError("every focal length must be a positive number")
        if not np.isfinite(self.centre).all():
            raise ValueError("every optical centre must be a pair of numbers")
        if not self.C[2] > 0:
            raise ValueError("the camera must be above the ground")
        # Pixel (u, v, 1), as a lens without bend shows it, to viewing direction in field axes,
        # scaled to 1 straight ahead.
        inverse_k = np.zeros((len(self.t), 3, 3))
        inverse_k[:, 0, 0] = inverse_k[:, 1, 1] = 1 / (self.f * FULL_SCALE)
        inverse_k[:, :2, 2] = -FULL_SCALE * self.centre * inverse_k[:, 0, :1]
        inverse_k[:, 2, 2] = 1
        self._to_ray = np.swapaxes(self.R, 1, 2) @ inverse_k

    @classmethod
    def load(cls, path) -> "Camera":
        with np.load(path) as z:
            if "work" in z.files and tuple(z["work"]) != WORK_SIZE:
                raise ValueError(f"the camera track must be made at {WORK_SIZE[0]}x{WORK_SIZE[1]}")
            if "ground_scale" in z.files:
                warnings.warn(
                    "this camera track was made on a wrongly sized field; its ground_scale is "
                    "not applied, so positions are in that field's metres",
                    stacklevel=2,
                )
            centre = z["centre"] if "centre" in z.files else None
            lens = z["lens"] if "lens" in z.files else STRAIGHT
            return cls(z["t"], z["R"], z["f"], z["flag"], z["C"], centre, lens)

    def save(self, path) -> None:
        extra = {}
        if any(self.lens) or (self.centre != MIDDLE).any():
            extra = {"centre": self.centre, "lens": self.lens}
        with open(path, "wb") as file:
            np.savez(
                file, t=self.t, R=self.R, f=self.f, flag=self.flag, C=self.C, work=WORK_SIZE,
                **extra,
            )  # fmt: skip

    def _blend(self, values: np.ndarray, t: np.ndarray) -> np.ndarray:
        """`values`, one per sample, at any time: linear between the samples before and after."""
        before = np.clip(np.searchsorted(self.t, t, side="right") - 1, 0, len(self.t) - 1)
        after = np.minimum(before + 1, len(self.t) - 1)
        gap = self.t[after] - self.t[before]
        weight = np.clip((t - self.t[before]) / np.where(gap > 0, gap, 1), 0, 1)
        weight = weight.reshape(weight.shape + (1,) * (values.ndim - 1))
        return values[before] * (1 - weight) + values[after] * weight

    def _ray_matrix(self, t: np.ndarray) -> np.ndarray:
        """Straight pixel to ray at any time.

        Deliberately not the first version's blend of normalised homographies: that one breaks
        down when the horizon passes the picture's top left corner between two samples.
        """
        return self._blend(self._to_ray, t)

    def _through_lens(self, t: np.ndarray, uv: np.ndarray, way) -> np.ndarray:
        """Move pixels to where a lens without bend shows them (`_unbend_seen`), or back (`bend`).

        Focal length and centre are blended like the ray matrix, and both ways use the same
        ones, so the way back is exact between samples too.
        """
        if not any(self.lens):
            return uv
        f = FULL_SCALE * self._blend(self.f, t)[..., None]
        centre = FULL_SCALE * self._blend(self.centre, t)
        return centre + f * way((uv - centre) / f, self.lens)

    def to_field(self, t, uv) -> np.ndarray:
        """Ground position (..., 2) of pixels (..., 2) at time `t`, one time or one per pixel.

        NaN at and above the horizon, and beyond what the lens can show. Times outside the track
        use its nearest end.
        """
        uv = np.asarray(uv, float)
        t = np.asarray(t, float)
        straight = self._through_lens(t, uv, _unbend_seen)
        ray = np.einsum("...ij,...j->...i", self._ray_matrix(t), _with_one(straight))
        down = np.where(ray[..., 2:] < 0, -ray[..., 2:], np.nan)
        return self.C[:2] + ray[..., :2] * (self.C[2] / down)

    def to_image(self, t, XY) -> np.ndarray:
        """Pixels (..., 2) of ground positions (..., 2): the exact inverse of `to_field`.

        NaN behind the camera and beyond what the lens can show. Other points outside the picture
        keep their pixel.
        """
        XY = np.asarray(XY, float)
        ray = np.concatenate([XY, np.zeros((*XY.shape[:-1], 1))], axis=-1) - self.C
        t = np.asarray(t, float)
        q = np.einsum("...ij,...j->...i", np.linalg.inv(self._ray_matrix(t)), ray)
        straight = q[..., :2] / np.where(q[..., 2:] > 0, q[..., 2:], np.nan)
        return self._through_lens(t, straight, bend)

    def homographies(self, t) -> np.ndarray:
        """Field metres to pixels (n, 3, 3) at the times `t`, for pages that know no lens.

        Without a bend of the lens they are exact. With one, they are the best fit over the lower
        three quarters of the picture, where the field is.
        """
        t = np.asarray(t, float)
        to_ground = np.array([[1, 0, -self.C[0]], [0, 1, -self.C[1]], [0, 0, -self.C[2]]])
        straight = np.linalg.inv(self._ray_matrix(t)) @ to_ground
        if not any(self.lens):
            return straight
        x, y = np.meshgrid(np.linspace(0, 1920, 17), np.linspace(270, 1080, 9))
        seen = np.broadcast_to(np.c_[x.ravel(), y.ravel()], (len(t), x.size, 2))
        flat = self._through_lens(t[:, None], seen, _unbend_seen)
        # Both counted in half widths from the picture's middle, so that the sums are well scaled.
        shrink = np.array([[1 / 960, 0, -1], [0, 1 / 960, -540 / 960], [0, 0, 1]])
        to, start = seen @ shrink[:2, :2] + shrink[:2, 2], _with_one(flat) @ shrink.T
        known = np.isfinite(start).all(axis=2, keepdims=True)
        to, start = np.where(known, to, 0), np.where(known, start, 0)
        none = np.zeros_like(start)
        rows = np.concatenate(
            [
                np.concatenate([start, none, -to[..., :1] * start[..., :2]], axis=2),
                np.concatenate([none, start, -to[..., 1:] * start[..., :2]], axis=2),
            ],
            axis=1,
        )
        want = np.concatenate([to[..., 0], to[..., 1]], axis=1)[..., None]
        turned = np.swapaxes(rows, 1, 2)
        fit = np.linalg.solve(turned @ rows, turned @ want)[..., 0]
        bent = np.concatenate([fit, np.ones((len(t), 1))], axis=1).reshape(-1, 3, 3)
        return np.linalg.inv(shrink) @ bent @ shrink @ straight

    def lost_at(self, t) -> np.ndarray:
        """Whether the sample nearest each time is one where the tracker had lost its place.

        Deliberately the nearest sample; the first version took the next one.
        """
        t = np.asarray(t, float)
        after = np.clip(np.searchsorted(self.t, t), 0, len(self.t) - 1)
        before = np.maximum(after - 1, 0)
        nearest = np.where(t - self.t[before] < self.t[after] - t, before, after)
        return self.flag[nearest] == LOST

    def smoothed(self, median: int = 7, sigma: float = 2.0) -> "Camera":
        """This track without the tracker's jitter; `median` and `sigma` are in samples.

        The camera turns and zooms smoothly, but the tracker alternates between frame-to-frame
        fits and resets that disagree by a pixel or two, which is metres at the far side.
        Samples where the tracker was lost are not changed.

        Tilting the camera and moving its optical centre look nearly the same, so the tracker's
        errors in the two go together and cancel. Smoothed one by one they would not. So the
        directions smoothed are those of the picture's middle, which the tracker knows well,
        beside the zoom and the centre; the camera's own direction follows from them.
        """
        found = self.flag != LOST
        zoom = np.c_[np.log(self.f), self.centre]
        R, zoom = self._without_drift(found, self._middle_turn(zoom) @ self.R, zoom)
        # Rotation vectors from a mid-game view stay far from the wrap at 180 degrees.
        middle = R[len(R) // 2]
        values = np.c_[Rotation.from_matrix(middle.T @ R).as_rotvec(), zoom]
        edges = np.flatnonzero(np.diff(np.r_[0, found.astype(int), 0]))
        for start, end in zip(edges[::2], edges[1::2], strict=True):
            if end - start >= MIN_RUN:
                run = median_filter(values[start:end], size=(median, 1), mode="nearest")
                values[start:end] = gaussian_filter1d(run, sigma, axis=0, mode="nearest")
        R, zoom = middle @ Rotation.from_rotvec(values[:, :3]).as_matrix(), values[:, 3:]
        R = np.swapaxes(self._middle_turn(zoom), 1, 2) @ R
        f = np.exp(zoom[:, 0])
        return Camera(self.t, R, f, self.flag, self.C, zoom[:, 1:], self.lens)

    def _middle_turn(self, zoom: np.ndarray) -> np.ndarray:
        """The turns (n, 3, 3) that bring what the picture's middle shows onto the optical axis.

        `zoom` (n, 3) holds the logarithm of the focal length and the centre.
        """
        ray = pixels_to_rays(MIDDLE, np.exp(zoom[:, 0]), zoom[:, 1:], self.lens)
        across = np.cross(ray, [0.0, 0, 1])
        size = np.linalg.norm(across, axis=1)
        turn = across * (np.arctan2(size, ray[:, 2]) / np.where(size > 0, size, 1))[:, None]
        return Rotation.from_rotvec(turn).as_matrix()

    def _without_drift(self, found, R, zoom) -> tuple[np.ndarray, np.ndarray]:
        """Spread each reset's jump back over the samples since the reset before it.

        Between resets the tracker chains frame-to-frame fits, which drift. The jump from the
        pose predicted at a reset to the reset pose is the drift since the last one.
        """
        fixed_R, fixed_zoom = R.copy(), zoom.copy()
        resets = np.flatnonzero((self.flag == ANCHORED) | (self.flag == SNAPPED))
        for last, now in pairwise(resets):
            if now - last < 2 or not found[last : now + 1].all():
                continue
            # Predict from the two samples before, at a steady speed.
            predicted = R[now - 1] @ R[now - 2].T @ R[now - 1]
            turn = Rotation.from_matrix(R[now] @ predicted.T).as_rotvec()
            if np.degrees(np.linalg.norm(turn)) >= MAX_DRIFT_DEG:
                continue
            jump = zoom[now] - (2 * zoom[now - 1] - zoom[now - 2])
            share = np.arange(1, now - last)[:, None] / (now - last)
            between = slice(last + 1, now)
            fixed_R[between] = Rotation.from_rotvec(share * turn).as_matrix() @ R[between]
            fixed_zoom[between] = zoom[between] + share * jump
        return fixed_R, fixed_zoom


def place_error(boxes: pd.DataFrame, cam: Camera, pixels: float = FOOT_ERROR) -> pd.DataFrame:
    """`err_x` and `err_y`: metres that X and Y move when the feet are `pixels` lower or higher.

    Near the camera that is centimetres; at the far side, seen at a flat angle, metres. NaN where
    there is no position.
    """
    t = boxes.t.to_numpy(float)
    feet = np.c_[(boxes.x1 + boxes.x2) / 2, boxes.y2]
    moved = np.abs(cam.to_field(t, feet + [0, pixels]) - cam.to_field(t, feet))
    return pd.DataFrame({"err_x": moved[:, 0], "err_y": moved[:, 1]}, index=boxes.index)


def _unbend_seen(offset: np.ndarray, lens) -> np.ndarray:
    """`unbend`, with NaN beyond what the lens can show."""
    return pixels_to_rays(offset, 1.0, 0.0, lens)[..., :2]


def _with_one(uv: np.ndarray) -> np.ndarray:
    return np.concatenate([uv, np.ones((*uv.shape[:-1], 1))], axis=-1)


def place(boxes: pd.DataFrame, cam: Camera) -> pd.DataFrame:
    """A copy of `boxes` with field position X, Y in metres and `lost`.

    People stand at the bottom middle of their box; the ball is at the centre of its box. Rows
    are the ball where `role` says so. Without a `role` column, a table with `track_id` holds
    people and one without holds ball candidates. X and Y are NaN at and above the horizon.
    """
    if "role" in boxes:
        ball = (boxes.role == "ball").fillna(False).to_numpy(bool)
    else:
        ball = np.full(len(boxes), "track_id" not in boxes)
    x1, y1, x2, y2 = (boxes[c].to_numpy(float) for c in ("x1", "y1", "x2", "y2"))
    t = boxes.t.to_numpy(float)
    at = cam.to_field(t, np.c_[(x1 + x2) / 2, np.where(ball, (y1 + y2) / 2, y2)])
    return boxes.assign(X=at[:, 0], Y=at[:, 1], lost=cam.lost_at(t))
