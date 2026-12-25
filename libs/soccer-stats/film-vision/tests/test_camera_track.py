"""A made-up field with trees behind it, filmed by a made-up camera that turns."""

import multiprocessing
import os
import pickle
import signal
import subprocess
import sys
import time

import cv2
import numpy as np
import pytest
from scipy.spatial.transform import Rotation

from film_core.camera import ANCHORED, LOST, SNAPPED
from film_core.field import Field
from film_core.field_fit import FieldFit, PanoFrame, PanoMeta, mark_positions
from film_core.settings import FieldSettings, LineColour
from film_core.view_fit import View
from film_vision import camera_track
from film_vision.camera_track import (
    FOLLOWED,
    CameraSetup,
    CameraTrackError,
    Keyframe,
    track_camera,
)
from film_vision.decode import sample_frames
from film_vision.media import MediaError

pytestmark = pytest.mark.ffmpeg

LEVEL = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
CAMERA = np.array([0.0, -30, 4])
LENS, CENTRE, F = (0.12, -0.15), (486.0, 300.0), 600.0
SECONDS, FPS = 6, 30
COLOUR = LineColour(hue=(18, 38), sat=(91, 255), val=(111, 255))
CLEAR = np.full((540, 960), 255, np.uint8)
SETTINGS = FieldSettings(
    length_m=72, width_m=48, snap_lines=["touchlines", "goal_lines", "halfway"]
)


def turn(pan, tilt=14.0):
    """Camera rays to panorama rays, which are field axes with y down and z ahead."""
    return Rotation.from_euler("yx", [pan, -tilt], degrees=True).as_matrix()


def pans():
    """24 degrees from left to right in 6 seconds, faster in the middle."""
    x = np.arange(SECONDS * FPS) / (SECONDS * FPS - 1)
    return 24 * (3 * x**2 - 2 * x**3) - 12


def world_seen_from(stand):
    """The panorama picture: detail everywhere, and yellow lines on the ground."""
    rng = np.random.default_rng(1)
    width, height, picture = 3600, 1200, 0
    for size in (3, 8, 25):
        noise = rng.normal(size=(height // size + 1, width // size + 1, 1)).astype(np.float32)
        picture = picture + cv2.resize(noise, (width, height), interpolation=cv2.INTER_CUBIC)
    image = np.clip(np.array([60, 110, 70]) + 18 * picture[..., None], 0, 255).astype(np.uint8)
    lines = Field.of(SETTINGS).lines(SETTINGS.snap_lines)
    for n in np.unique(lines.number):
        ends = lines.points[lines.number == n][[0, -1]]
        ground = np.linspace(ends[0], ends[1], 3000)
        at = PANO.ray_to_pixel((np.c_[ground, np.zeros(3000)] - stand) @ LEVEL.T)
        cv2.polylines(image, [np.round(at).astype(np.int32)], False, (40, 190, 230), 5)
    return image


@pytest.fixture(scope="module")
def world():
    return world_seen_from(CAMERA)


def pano_of(numbers, seconds=None):
    """The panorama of these frames of the pan, seen at these seconds of the video."""
    seconds = [n / FPS for n in numbers] if seconds is None else seconds
    frames = [
        PanoFrame(t=t, f=F, R=turn(pans()[n]).tolist(), centre=CENTRE)
        for n, t in zip(numbers, seconds, strict=True)
    ]
    return PanoMeta(
        yaw0=-1.2, pitch0=-0.45, step=2.4 / 3600, width=3600, height=1200, frames=frames, lens=LENS
    )


PANO = pano_of(range(0, SECONDS * FPS, 20))


def setup(pano=PANO, moved=(0.0, 0, 0), **changes):
    where = mark_positions(SETTINGS)
    marks = {
        name: dict(zip("xy", pano.ray_to_pixel((np.r_[p, 0] - CAMERA) @ LEVEL.T), strict=True))
        for name, p in where.items()
    }
    fit = FieldFit(CAMERA + moved, LEVEL, dict.fromkeys(where, 0.1))
    field = FieldSettings.model_validate(SETTINGS.model_dump() | {"marks": marks})
    return CameraSetup(pano, fit, field, COLOUR, CLEAR)


def write_film(path, pictures, seconds_each=1 / FPS):
    command = [
        "ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "960x540",
        "-r", str(1 / seconds_each), "-i", "-", "-r", str(FPS), "-c:v", "libx264",
        "-preset", "ultrafast", "-crf", "12", "-pix_fmt", "yuv420p", str(path),
    ]  # fmt: skip
    with subprocess.Popen(command, stdin=subprocess.PIPE) as process:
        for picture in pictures:
            process.stdin.write(picture.tobytes())
        process.stdin.close()
    assert process.returncode == 0
    return path


def photograph(world, number):
    """What the camera shows at a frame of the pan."""
    xy = np.stack(np.meshgrid(np.arange(960), np.arange(540)), axis=-1)
    at = pano_of([number])
    at = at.ray_to_pixel(at.frame_to_ray(0, xy)).astype(np.float32)
    return cv2.remap(world, at[..., 0], at[..., 1], cv2.INTER_LINEAR)


def film(path, world, black=()):
    frames = range(SECONDS * FPS)
    return write_film(path, (photograph(world, n) * (n not in black) for n in frames))


@pytest.fixture(scope="module")
def video(tmp_path_factory, world):
    return film(tmp_path_factory.mktemp("film") / "pan.mp4", world)


def errors_deg(camera):
    truth = np.array(
        [turn(pan).T @ LEVEL for pan in np.interp(camera.t, np.arange(180) / 30, pans())]
    )
    return np.degrees(Rotation.from_matrix(camera.R @ np.swapaxes(truth, 1, 2)).magnitude())


@pytest.mark.parametrize("parts", [1, 3])
def test_follows_a_pan(video, parts):
    told = []
    camera, quality = track_camera(
        video, setup(), parts=parts, on_progress=lambda *now: told.append(now)
    )
    np.testing.assert_allclose(camera.t, np.arange(60) / 10)
    assert (camera.flag != LOST).all()
    assert errors_deg(camera).max() < 0.15
    XY = np.array([[-6.0, -4], [0, 0], [7, 12]])
    middle = camera.to_field(3.0, camera.to_image(3.0, XY))
    np.testing.assert_allclose(middle, XY, atol=1e-3)
    at = 2 * PANO.ray_to_frame(3, (np.c_[XY, np.zeros(3)] - CAMERA) @ LEVEL.T) + 0.5
    np.testing.assert_allclose(camera.to_image(2.0, XY), at, atol=1.0)
    assert quality.numbers["lost"] == 0
    assert quality.numbers["line_error_px"] < 1.5
    assert quality.numbers["position_rounds_applied"] == 0
    assert quality.numbers["position_rounds_without_paint"] == 4  # 9 panorama frames are too few
    assert told[-1] == (60, 60)
    assert multiprocessing.active_children() == []


def test_the_paint_puts_a_badly_marked_camera_right(video):
    # 9 panorama frames are too few to trust the paint; 18 are enough.
    camera, quality = track_camera(
        video, setup(pano_of(range(0, 180, 10)), moved=(0.2, 0.4, 0.3)), parts=2
    )
    np.testing.assert_allclose(camera.C, CAMERA, atol=0.15)
    assert quality.numbers["camera_moved_m"] > 0.3
    assert quality.numbers["position_rounds_applied"] == 4


def test_black_fill_is_lost_and_not_an_error(tmp_path, world):
    black = {*range(60), *range(100, 130)}
    used = [n for n in range(0, 180, 20) if n not in black]
    camera, quality = track_camera(
        film(tmp_path / "black.mp4", world, black), setup(pano_of(used)), parts=3
    )
    frames = np.round(camera.t * 30).astype(int)
    np.testing.assert_array_equal(camera.flag == LOST, np.isin(frames, list(black)))
    assert np.isfinite(camera.R).all()
    assert errors_deg(camera)[camera.flag != LOST].max() < 0.15
    assert quality.numbers["lost"] == pytest.approx(0.5)


def test_without_the_panorama_a_sample_is_followed_and_pulled_to_the_paint(video, monkeypatch):
    known = setup()
    pictures = sample_frames(video, range(0, 180, 3), lambda _, picture: picture)
    keyframes = camera_track._keyframes(known, pictures[:1])
    for flag, least in ((SNAPPED, camera_track.MIN_PAINT), (FOLLOWED, 10**6)):
        tracker = camera_track._Tracker(known, keyframes, 10)
        with monkeypatch.context() as patch:
            assert tracker.next(pictures[0]) == ANCHORED
            patch.setattr(camera_track, "ENOUGH", 10**6)
            patch.setattr(camera_track, "MIN_PAINT", least)
            patch.setattr(tracker, "_candidates", list)  # nothing in the panorama looks alike
            assert {tracker.next(picture) for picture in pictures[1:]} == {flag}
        away = Rotation.from_matrix(tracker.view.R @ (turn(pans()[177]).T @ LEVEL).T)
        assert np.degrees(away.magnitude()) < (0.3 if flag == SNAPPED else 1.5)


def test_a_lost_place_is_found_again(video):
    known = setup()
    first, last = sample_frames(video, [0, 179], lambda _, picture: picture)
    keyframes = camera_track._keyframes(known, [first, last])
    keyframes[1] = Keyframe(keyframes[1].points, View(turn(12).T @ LEVEL, F, np.array(CENTRE)))
    tracker = camera_track._Tracker(known, keyframes, 10)
    grey = np.full((540, 960, 3), 120, np.uint8)  # somebody stands before the lens
    assert [tracker.next(p) for p in (first, grey, grey, last)] == [ANCHORED, LOST, LOST, ANCHORED]


def test_a_video_that_is_black_throughout_is_an_error(tmp_path, video):
    other = pano_of([0, 20])
    dark = tmp_path / "dark.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
         "color=black:size=960x540:rate=30:duration=2", "-pix_fmt", "yuv420p", str(dark)],
        check=True,
    )  # fmt: skip
    with pytest.raises(CameraTrackError, match="any moment"):
        track_camera(dark, setup(other), parts=2)


def test_a_video_of_another_place_is_an_error(tmp_path):
    rng = np.random.default_rng(9)
    noise = rng.integers(0, 255, (54, 96, 3), np.uint8)
    elsewhere = cv2.resize(noise, (960, 540), interpolation=cv2.INTER_CUBIC)
    with pytest.raises(CameraTrackError, match="another game"):
        track_camera(write_film(tmp_path / "other.mp4", [elsewhere] * 60), setup(), parts=2)


VIEWS = [n * 25 % 180 for n in range(24)]


def long_setup():
    return setup(pano_of(VIEWS[:8], range(5, 80, 10)))


@pytest.fixture(scope="module")
def long_games(tmp_path_factory, world):
    """Two films of 4 minutes, of 10 seconds a view; in one the stand moves after 2 minutes."""
    folder = tmp_path_factory.mktemp("long")
    moved = world_seen_from(CAMERA + [2.0, -2, 0])
    steady = [photograph(world, n) for n in VIEWS]
    later = [photograph(world if k < 12 else moved, n) for k, n in enumerate(VIEWS)]
    return [
        write_film(folder / f"{name}.mp4", pictures, seconds_each=10)
        for name, pictures in (("steady", steady), ("moved", later))
    ]


def test_a_camera_that_was_moved_is_told(long_games):
    steady, moved = (track_camera(film, long_setup(), fps=1, parts=4)[1] for film in long_games)
    assert steady.warnings == ()
    assert steady.numbers["paint_share"] > 0.5
    # The far background still gives a direction, so nothing is lost: only the paint tells.
    assert moved.numbers["lost"] == 0
    assert moved.numbers["paint_share"] < 0.7 * steady.numbers["paint_share"]
    (warning,) = moved.warnings
    assert "may have been moved" in warning
    assert "minute 2 to 4" in warning


def test_an_error_in_one_part_stops_the_others(video, tmp_path):
    # The last part meets the damage; the others would go on for long.
    broken = tmp_path / "broken.mp4"
    data = bytearray(video.read_bytes())
    data[len(data) * 9 // 10 : len(data) * 9 // 10 + 4000] = bytes(4000)
    broken.write_bytes(data)
    with pytest.raises(MediaError, match="cannot be read"):
        track_camera(broken, setup(pano_of([0, 20, 40, 60, 80])), parts=3)
    assert multiprocessing.active_children() == []


def test_cancelling_leaves_no_process(video):
    class Cancelled(BaseException):
        pass

    def cancel(done, total):
        raise Cancelled

    start = time.monotonic()
    with pytest.raises(Cancelled):
        track_camera(video, setup(), parts=3, on_progress=cancel)
    assert time.monotonic() - start < 20
    assert multiprocessing.active_children() == []


KILLED = """
import multiprocessing, pickle, sys, time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from film_vision import camera_track

def ready(*_):
    print("ready", flush=True)

if __name__ == "__main__":
    video, setup, how = sys.argv[1:]
    if how == "working":
        known = pickle.loads(Path(setup).read_bytes())
        camera_track.track_camera(
            Path(video), known, fps=30, parts=3, on_progress=lambda done, _: done and ready()
        )
    context = multiprocessing.get_context("spawn")
    state = context.Array("q", 2), context.Event()
    with ProcessPoolExecutor(2, context, camera_track._start_worker, state) as pool:
        list(pool.map(abs, range(8)))
        ready()
        time.sleep(60)
"""


def alive_in_session(leader):
    """Processes of a session that still run, without those that only wait to be collected."""
    found = subprocess.run(
        ["ps", "-s", str(leader), "-o", "stat=,args="], check=False, capture_output=True, text=True
    )
    return [line for line in found.stdout.splitlines() if not line.startswith("Z")]


@pytest.mark.parametrize("how", ["working", "waiting"])
@pytest.mark.parametrize("kill", [signal.SIGKILL, signal.SIGTERM])
def test_nothing_outlives_a_killed_parent(long_games, tmp_path, how, kill):
    script, known = tmp_path / "killed.py", tmp_path / "setup.pkl"
    script.write_text(KILLED)
    known.write_bytes(pickle.dumps(long_setup()))
    parent = subprocess.Popen(
        [sys.executable, script, long_games[0], known, how],
        stdout=subprocess.PIPE, text=True, start_new_session=True,
    )  # fmt: skip
    try:
        assert parent.stdout.readline() == "ready\n"
        assert len(alive_in_session(parent.pid)) > 2
        parent.send_signal(kill)
        parent.wait(10)
        end = time.monotonic() + 10
        while (left := alive_in_session(parent.pid)) and time.monotonic() < end:
            time.sleep(0.1)
        assert left == []
    finally:
        if alive_in_session(parent.pid):
            os.killpg(parent.pid, signal.SIGKILL)
        parent.stdout.close()


def test_fps_must_divide_30(video):
    with pytest.raises(ValueError, match="divide"):
        track_camera(video, setup(), fps=7)


def test_math_threads_are_limited_only_while_processes_start(monkeypatch):
    monkeypatch.setenv("OMP_NUM_THREADS", "5")
    monkeypatch.delenv("OPENBLAS_NUM_THREADS", raising=False)
    with camera_track._one_math_thread():
        assert camera_track.os.environ["OMP_NUM_THREADS"] == "1"
        assert camera_track.os.environ["OPENBLAS_NUM_THREADS"] == "1"
    assert camera_track.os.environ["OMP_NUM_THREADS"] == "5"
    assert "OPENBLAS_NUM_THREADS" not in camera_track.os.environ
