"""Compare with the results saved from the first version of this code, on real games.

Games are found by the files they have, so none is named here.
"""

import json
import os
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from scipy.spatial.transform import Rotation

from film_core.camera import Camera, place
from film_core.field_fit import PanoMeta, fit_field
from film_core.settings import GameSettings

pytestmark = pytest.mark.local

DATA = Path(os.environ.get("GAME_FILM_DATA") or Path.home() / "game-film-data")


def games(*needed):
    """Parity folders that hold all these files. Skips when there is none."""
    found = [
        folder
        for folder in sorted(DATA.glob("_parity/*/"))
        if all((folder / name).exists() for name in needed)
    ]
    return found or [pytest.param(None, marks=pytest.mark.skip(reason="no parity files"))]


def name(folder):
    return f"game{sorted(DATA.glob('_parity/*/')).index(folder)}" if folder else "none"


@pytest.mark.parametrize("folder", games("cam30_sat.npz", "pos_full.parquet"), ids=name)
def test_place_matches_the_saved_positions(folder):
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message=".*ground_scale")
        cam = Camera.load(folder / "cam30_sat.npz")
    with np.load(folder / "cam30_sat.npz") as z:
        scale = z["ground_scale"]
    saved = pd.read_parquet(folder / "pos_full.parquet")
    out = place(saved.drop(columns=["X", "Y", "lost"]), cam)
    off = np.abs(out[["X", "Y"]].to_numpy() * scale - saved[["X", "Y"]].to_numpy()).max(axis=1)
    above_horizon = np.isnan(off)  # the first version gave these a mirrored position
    assert above_horizon.mean() < 0.001
    assert off[~above_horizon].max() < 0.01
    assert (out.lost == saved.lost).all()


@pytest.mark.parametrize(
    ("before", "after", "sigma"),
    [
        ("cam_full30_64.npz", "cam30_smooth.npz", 1.5),
        ("cam_full30.npz", "cam30_smooth.npz", 1.5),
        ("cam_full.npz", "cam_smooth.npz", 2.0),
    ],
)
def test_smoothed_matches_the_saved_track(before, after, sigma):
    pairs = 0
    for folder in DATA.glob("_parity/*/"):
        if not ((folder / before).exists() and (folder / after).exists()):
            continue
        raw, want = Camera.load(folder / before), Camera.load(folder / after)
        if not np.array_equal(raw.C, want.C):
            continue  # smoothed from another track
        pairs += 1
        got = raw.smoothed(7, sigma)
        turn = Rotation.from_matrix(got.R @ np.swapaxes(want.R, 1, 2)).magnitude()
        assert np.degrees(turn).max() < 1e-6
        np.testing.assert_allclose(got.f, want.f, rtol=1e-9)
    if not pairs:
        pytest.skip("no parity files")


def known_camera(folder):
    """The camera found by fitting the painted lines in video frames, if that was done."""
    manifest = json.loads((DATA / "_parity/manifest.json").read_text(encoding="utf-8"))
    known = manifest[folder.name].get("settings", {}).get("CAM_POS")
    return np.array([float(v) for v in known.split(",")]) if known else None


def field_settings(path):
    return GameSettings.model_validate_json(path.read_text(encoding="utf-8")).field


@pytest.mark.parametrize("folder", games("pano.json", "cam_full30.npz"), ids=name)
def test_fit_field_on_the_first_versions_panorama(folder):
    if known_camera(folder) is not None:
        pytest.skip("the first version's panorama of this game is bent; its marks do not fit")
    pano = PanoMeta.model_validate_json((folder / "pano.json").read_text(encoding="utf-8"))
    fit = fit_field(field_settings(DATA / folder.name / "settings.old-pano.json"), pano)
    assert np.abs(fit.camera_m - Camera.load(folder / "cam_full30.npz").C).max() < 0.5


@pytest.mark.parametrize("folder", games("pano.json", "cam_full30.npz"), ids=name)
def test_fit_field_on_the_real_panorama(folder):
    game = DATA / folder.name
    panorama = game / "artifacts/panorama/panorama.json"
    assert panorama.exists(), "run the panorama step for this game"
    pano = PanoMeta.model_validate_json(panorama.read_text(encoding="utf-8"))
    field = field_settings(game / "settings.json")
    assert field.marks_panorama == pano.id, "the marks belong to another panorama; mark them again"
    fit = fit_field(field, pano)
    known = known_camera(folder)
    if known is not None:
        assert np.linalg.norm(fit.camera_m - known) < 1.0  # that fit is itself rough
    else:
        want = Camera.load(folder / "cam_full30.npz").C
        assert np.linalg.norm(fit.camera_m - want) < 0.5
