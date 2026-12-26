import numpy as np
import pytest

from film_core.lens import STRAIGHT, pixels_to_rays, rays_to_pixels

GRID = np.stack(np.meshgrid(np.linspace(0, 960, 25), np.linspace(0, 540, 13)), axis=-1)


def test_a_straight_lens():
    ray = pixels_to_rays([580.0, 270.0], 500.0, (480, 270))
    assert ray == pytest.approx([0.2, 0, 1])
    assert rays_to_pixels(3 * ray, 500.0, (480, 270)) == pytest.approx([580, 270])


@pytest.mark.parametrize("lens", [STRAIGHT, (0.13, -0.16), (-0.2, 0.05), (0.3, 0.0)])
@pytest.mark.parametrize("centre", [(480.0, 270.0), (488.0, 342.0)])
def test_there_and_back(lens, centre):
    rays = pixels_to_rays(GRID, 540.0, centre, lens)
    np.testing.assert_allclose(rays_to_pixels(rays, 540.0, centre, lens), GRID, atol=1e-3)


def test_the_bend_is_the_same_part_of_the_picture_at_every_zoom():
    wide = pixels_to_rays([480.0 + 300, 270], 500.0, (480, 270), (0.13, -0.16))
    near = pixels_to_rays([480.0 + 600, 270], 1000.0, (480, 270), (0.13, -0.16))
    assert wide == pytest.approx(near)
    assert wide[0] == pytest.approx(0.6 / (1 + 0.13 * 0.36 - 0.16 * 0.36**2))


def test_one_focal_length_and_centre_per_ray():
    f, centre = np.array([500.0, 700.0]), np.array([[480.0, 270], [488, 342]])
    xy = np.array([[100.0, 50], [900, 500]])
    rays = pixels_to_rays(xy, f, centre, (0.1, -0.1))
    np.testing.assert_allclose(rays_to_pixels(rays, f, centre, (0.1, -0.1)), xy, atol=1e-3)


@pytest.mark.parametrize("lens", [STRAIGHT, (0.13, -0.16)])
def test_nothing_behind_the_camera(lens):
    assert np.isnan(rays_to_pixels([0.1, 0.1, -1.0], 500.0, (480, 270), lens)).all()


def test_nothing_where_the_lens_would_fold_the_picture():
    # With this bend the straight radius never passes 1 / (2 sqrt(0.5)) = 0.707.
    far = rays_to_pixels([[0.6, 0, 1], [0.9, 0, 1]], 500.0, (480, 270), (0.5, 0.0))
    assert np.isfinite(far[0]).all()
    assert np.isnan(far[1]).all()
    # The same fold seen from the picture: at 1 / sqrt(0.5) = 1.414 focal lengths.
    rays = pixels_to_rays([[480 + 700, 270], [480 + 715, 270]], 500.0, (480, 270), (0.5, 0.0))
    assert np.isfinite(rays[0]).all()
    assert np.isnan(rays[1]).all()


def test_full_size_pixels_need_twice_the_focal_length_and_the_same_lens():
    lens = (0.13, -0.16)
    small = pixels_to_rays(GRID, 540.0, (488.0, 342.0), lens)
    full = pixels_to_rays(2 * GRID, 2 * 540.0, (2 * 488.0, 2 * 342.0), lens)
    np.testing.assert_allclose(full, small)
