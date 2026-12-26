"""The way between a picture's pixels and the camera's own directions.

Zooming is a crop of the lens's picture, so a zoomed picture's optical axis need not be at its
middle: `centre` says where it is. `lens` holds two bend numbers of the lens itself, which are the
same at every zoom. A pixel whose distance from the centre is r focal lengths lies, without the
bend, at r / (1 + lens[0] r^2 + lens[1] r^4).

Any picture size works if pixels, `f` and `centre` are all of that size. The panorama's are of the
960x540 picture. For pixels of the 1920x1080 video, double `f` and `centre`, or halve the pixels;
`lens` counts in focal lengths and stays as it is. (Counting from the middle of the first pixel,
pixel x of the small picture is at 2x + 0.5 of the large one. Half a large pixel rarely matters.)

`centre` usually moves with the zoom, so a frame that is not in the panorama needs its own.
`PanoMeta.centre_at` gives the likely one for a focal length. That is a first guess to refine: a
camera may also zoom in without moving the centre.
"""

import numpy as np

STRAIGHT = (0.0, 0.0)  # a lens without bend

_FURTHEST = 3.0  # focal lengths from the centre; about 72 degrees
_KNOTS = np.linspace(0, _FURTHEST, 6001)


def unbend(offset: np.ndarray, lens) -> np.ndarray:
    """Offsets (..., 2) from the centre, in focal lengths, as a lens without bend shows them."""
    r2 = np.sum(offset**2, axis=-1, keepdims=True)
    return offset / (1 + lens[0] * r2 + lens[1] * r2**2)


def pixels_to_rays(xy, f, centre, lens=STRAIGHT) -> np.ndarray:
    """Camera rays (..., 3) of pixels (..., 2): x right, y down, z forward and 1 long.

    NaN beyond what the lens can show, where its bend would fold the picture back.
    """
    offset = (np.asarray(xy, float) - centre) / np.asarray(f, float)[..., None]
    flat = unbend(offset, lens)
    rays = np.concatenate([flat, np.ones((*flat.shape[:-1], 1))], axis=-1)
    if any(lens):
        seen = np.linalg.norm(offset, axis=-1, keepdims=True) <= _knots(lens)[0][-1]
        rays = np.where(seen, rays, np.nan)
    return rays


def rays_to_pixels(rays, f, centre, lens=STRAIGHT) -> np.ndarray:
    """Pixels (..., 2) of camera rays (..., 3) of any length: the inverse of `pixels_to_rays`.

    NaN behind the camera and beyond what the lens can show.
    """
    rays = np.asarray(rays, float)
    flat = rays[..., :2] / np.where(rays[..., 2:] > 0, rays[..., 2:], np.nan)
    if any(lens):
        flat = bend(flat, lens)
    return flat * np.asarray(f, float)[..., None] + centre


def bend(flat: np.ndarray, lens, beyond: float | None = np.nan) -> np.ndarray:
    """The inverse of `unbend`. What the lens cannot show is `beyond` focal lengths from the centre.

    With None it is put at the edge of what the lens shows.
    """
    bent, straight = _knots(lens)
    radius = np.linalg.norm(flat, axis=-1, keepdims=True)
    small = radius < straight[1]
    at = np.interp(radius, straight, bent, right=bent[-1] if beyond is None else beyond)
    return flat * np.where(small, 1.0, at / np.where(small, 1.0, radius))


def _knots(lens) -> tuple[np.ndarray, np.ndarray]:
    """Distances from the centre with the bend and without it, up to where the picture folds."""
    r2 = _KNOTS**2
    shrink = 1 + lens[0] * r2 + lens[1] * r2**2
    straight = _KNOTS / np.where(shrink > 0, shrink, np.nan)
    turns_back = ~(np.diff(straight) > 0)  # from there on two pixels would share a direction
    end = int(np.argmax(turns_back)) + 1 if turns_back.any() else len(_KNOTS)
    return _KNOTS[:end], straight[:end]
