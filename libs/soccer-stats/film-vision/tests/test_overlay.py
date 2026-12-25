import cv2
import numpy as np
import pytest

from film_vision.overlay import OverlayError, find_overlay

BOX = (30, 20, 300, 70)  # x1, y1, x2, y2


def scene(seed=0, width=2400):
    """A field: trees above, plain grass with a few lines below."""
    rng = np.random.default_rng(seed)
    trees = cv2.GaussianBlur(rng.integers(0, 256, (200, width, 3), np.uint8), (0, 0), 4)
    trees = cv2.normalize(trees, None, 20, 230, cv2.NORM_MINMAX)
    grass = np.full((440, width, 3), (70, 140, 80), np.uint8)
    for x in range(100, width, 260):
        cv2.line(grass, (x, 0), (x - 300, 439), (240, 240, 240), 5)
    return np.vstack([trees, grass])


def pan(steps, seed=0, still=0):
    rng = np.random.default_rng(seed)
    picture = scene(seed)
    frames = []
    for k, x in enumerate(steps):
        y = 30 + (round(20 * np.sin(k)) if k >= still else 0)
        frame = picture[y : y + 540, int(x) : int(x) + 960].astype(int)
        frames.append(np.clip(frame + rng.integers(-4, 5, frame.shape), 0, 255).astype(np.uint8))
    return frames


def with_box(frames, box=BOX):
    x1, y1, x2, y2 = box
    for k, frame in enumerate(frames):
        frame[y1:y2, x1:x2] = (30, 20, 20)
        cv2.putText(frame, "HOME 1", (x1 + 8, y2 - 15), 0, 0.8, (255, 255, 255), 2)
        cv2.putText(
            frame, f"{k:02d}:{k * 7 % 60:02d}", (x1 + 150, y2 - 15), 0, 0.8, (0, 200, 255), 2
        )
    return frames


def assert_covers_only(mask, box, margin=12):
    x1, y1, x2, y2 = box
    assert (mask[y1:y2, x1:x2] == 0).all()
    outside = np.ones(mask.shape, bool)
    outside[max(y1 - margin, 0) : y2 + margin, max(x1 - margin, 0) : x2 + margin] = False
    assert (mask[outside] == 255).all()


SWEEP = np.linspace(0, 1400, 40)


def test_covers_a_fixed_box_and_little_more():
    mask = find_overlay(with_box(pan(SWEEP)))
    assert mask.dtype == np.uint8
    assert mask.shape == (540, 960)
    assert_covers_only(mask, BOX)


def test_a_panel_cut_by_the_edge_of_the_picture():
    box = (0, 0, 300, 60)
    assert_covers_only(find_overlay(with_box(pan(SWEEP), box)), box)


def test_nothing_without_graphics():
    assert (find_overlay(pan(SWEEP)) == 255).all()


@pytest.mark.parametrize("still", [24, 60, 200])
def test_a_long_still_stretch_does_not_mask_the_scene(still):
    frames = pan(np.r_[np.full(still, 700.0), np.linspace(0, 1400, 24)], still=still)
    assert_covers_only(find_overlay(with_box(frames)), BOX)


def test_a_camera_that_never_turns_is_an_error():
    with pytest.raises(OverlayError):
        find_overlay(with_box(pan(np.full(40, 700.0), still=40)))


def test_too_few_views_are_an_error():
    with pytest.raises(OverlayError, match="hardly moves"):
        find_overlay(pan(np.repeat([100.0, 900.0], 20))[:3])
