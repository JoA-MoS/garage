"""The whole pipeline from the command line, on a made-up game of 10 seconds.

Only the models that need a graphics card are fakes: they know who stands where.
"""

import json
import subprocess
import sys
import types
from functools import partial

import cv2
import numpy as np
import pandas as pd
import pytest
from fakes import GAME, settings
from scipy.spatial.transform import Rotation
from typer.testing import CliRunner

from film_core.field import Field
from film_core.field_fit import PanoFrame, PanoMeta, mark_positions
from film_core.schema import DIGIT_SCORES, DIGITS
from film_core.settings import FieldSettings
from film_vision.detect import Detection
from film_vision.panorama import build_panorama, sample_views
from video_worker import pipeline
from video_worker.cli import app

pytestmark = pytest.mark.ffmpeg

SECONDS, FPS = 10, 30
FRAMES = SECONDS * FPS
FIELD = FieldSettings(length_m=72, width_m=48, snap_lines=["touchlines", "goal_lines", "halfway"])
CAMERA = np.array([0.0, -30, 4])
LEVEL = np.array([[1.0, 0, 0], [0, 0, -1], [0, 1, 0]])  # field axes to rays
WORLD = PanoMeta(
    yaw0=-1.3, pitch0=-0.45, step=2.6 / 3600, width=3600, height=1200,
    frames=[
        PanoFrame(
            t=n / FPS, f=600,
            R=Rotation.from_euler("yx", [pan, -14], degrees=True).as_matrix().tolist(),
        )
        for n, pan in enumerate(-15 * np.cos(np.linspace(0, np.pi, FRAMES)))
    ],
)  # fmt: skip
SHIRTS = {"us": (200, 60, 30), "them": (40, 40, 200)}  # BGR
NUMBERS = {"us": [21, 22, 23, 24, 25], "them": [31, 32, 33, 34, 35]}
MEASURES = {
    "jump_pct", "follow_s", "ball_pct", "ball_jump_pct", "num_us_pct", "num_them_pct",
}  # fmt: skip


def players(number):
    """(team, shirt number, place on the field) of everybody at a frame."""
    t = number / FPS
    for i in range(5):
        yield "us", NUMBERS["us"][i], (-12 + 6 * i + 0.5 * t, -9 + 3 * (i % 3))
        yield "them", NUMBERS["them"][i], (-9 + 6 * i - 0.4 * t, -7.5 + 3 * (i % 3))


def ball_at(number):
    return np.array([-8 + 1.5 * number / FPS, -10.5, 0.11])


def in_picture(number, points):
    """Pixels of the 1920x1080 picture."""
    ray = (np.asarray(points, float) - CAMERA) @ LEVEL.T
    return 2 * WORLD.ray_to_frame(number, ray)


def boxes(number):
    """(which player, team, shirt number, box) of everybody in the picture."""
    for i, (team, shirt, (x, y)) in enumerate(players(number)):
        (u, bottom), (_, top) = in_picture(number, [(x, y, 0), (x, y, 1.8)])
        half = 0.2 * (bottom - top)
        box = (u - half, top, u + half, bottom)
        if min(box) >= 0 and box[2] < 1920 and bottom < 1080:
            yield i, team, shirt, box


def world_picture():
    """Grass with detail to hold on to, and yellow lines."""
    rng, grain = np.random.default_rng(1), 0
    for size in (3, 8, 25):
        noise = rng.normal(size=(1200 // size + 1, 3600 // size + 1)).astype(np.float32)
        grain = grain + cv2.resize(noise, (3600, 1200), interpolation=cv2.INTER_CUBIC)
    image = np.clip(np.array([50, 120, 60]) + 12 * grain[..., None], 0, 255).astype(np.uint8)
    lines = Field.of(FIELD).lines(FIELD.snap_lines)
    for n in np.unique(lines.number):
        start, end = lines.points[lines.number == n][[0, -1]]
        ground = np.c_[np.linspace(start, end, 3000), np.zeros(3000)]
        at = WORLD.ray_to_pixel((ground - CAMERA) @ LEVEL.T)
        cv2.polylines(image, [np.round(at).astype(np.int32)], False, (40, 190, 230), 5)
    return image


def photograph(world, number):
    """What the camera shows at a frame, 1920x1080."""
    xy = np.stack(np.meshgrid(np.arange(960), np.arange(540)), axis=-1)
    at = WORLD.ray_to_pixel(WORLD.frame_to_ray(number, xy)).astype(np.float32)
    image = cv2.remap(world, at[..., 0], at[..., 1], cv2.INTER_LINEAR)
    image = cv2.resize(image, (1920, 1080))
    for _, team, _, (x1, y1, x2, y2) in boxes(number):
        for top, bottom, colour in (
            (0, 0.15, (120, 160, 210)), (0.15, 0.55, SHIRTS[team]),
            (0.55, 0.7, (30, 30, 30)), (0.7, 1, SHIRTS[team]),
        ):  # fmt: skip
            a, b = (round(y1 + part * (y2 - y1)) for part in (top, bottom))
            cv2.rectangle(image, (round(x1), a), (round(x2), b), colour, -1)
    cv2.circle(image, np.round(in_picture(number, ball_at(number))).astype(int), 6, (255,) * 3, -1)
    return image


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    path, world = tmp_path_factory.mktemp("film") / "game.mp4", world_picture()
    command = [
        "ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "1920x1080",
        "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16",
        "-pix_fmt", "yuv420p", str(path),
    ]  # fmt: skip
    with subprocess.Popen(command, stdin=subprocess.PIPE) as process:
        for number in range(FRAMES):
            process.stdin.write(photograph(world, number).tobytes())
        process.stdin.close()
    assert process.returncode == 0
    return path


class FakeDetector:
    """Is shown every `every`-th frame in order. Who it is hides in the last digits of `conf`."""

    slow = False
    every: int

    def __init__(self):
        self.frame = 0

    def detect_batch(self, pictures):
        found = []
        for _ in pictures:
            found.append(self.look(self.frame))
            self.frame += self.every
        return found


class FakePeople(FakeDetector):
    every = 1

    def look(self, number):
        return [Detection(box, 0.9 + i / 1000) for i, _, _, box in boxes(number)]


class FakeBall(FakeDetector):
    every = 2

    def look(self, number):
        x, y = in_picture(number, ball_at(number))
        return [Detection((x - 6, y - 6, x + 6, y + 6), 0.8)]


class FakeTracker:
    def update(self, people):
        return [(round((person.conf - 0.9) * 1000), person) for person in people]


def fake_digits(video, people, workers, on_progress):
    """Everybody's number, read clearly on every tenth frame."""
    shirts = [shirt for _, shirt, _ in players(0)]
    rows = []
    for box in people[people.frame % 10 == 0].itertuples():
        p = np.zeros((3, 11))
        p[range(3), [*map(int, str(shirts[box.track_id])), 10]] = 1
        rows += [(box.det, box.track_id, crop, *p.ravel()) for crop in (0, 1)]
    return pd.DataFrame(rows, columns=["det", "track_id", "crop", *DIGIT_SCORES]).astype(DIGITS)


@pytest.fixture
def film(storage, video, tmp_path, monkeypatch):
    """Runs the command and returns its exit code and what it printed."""
    for name in ("ultralytics", "torch", "timm", "pytorch_lightning"):
        monkeypatch.setitem(sys.modules, name, types.ModuleType(name))
    sys.modules["torch"].Tensor = type("Tensor", (), {})  # scipy looks at it if torch is there
    # Fewer pictures than for a whole game: 24 instead of 80 make a tenth of the pairs to compare.
    monkeypatch.setattr(pipeline, "sample_views", partial(sample_views, count=40))
    monkeypatch.setattr(pipeline, "build_panorama", partial(build_panorama, n=24))
    tracking = types.SimpleNamespace(PersonTracker=FakeTracker)
    monkeypatch.setitem(sys.modules, "film_vision.tracking", tracking)
    monkeypatch.setattr(pipeline, "PersonDetector", FakePeople)
    monkeypatch.setattr(pipeline, "BallDetector", FakeBall)
    monkeypatch.setattr(pipeline, "read_digits", fake_digits)
    (tmp_path / GAME / "game.mp4").write_bytes(video.read_bytes())
    given = settings(
        us={"display_name": "Zebras", "numbers": NUMBERS["us"]},
        them={"display_name": "Yaks", "numbers": NUMBERS["them"]},
        halves={"one_half": True, "us_defends_first": "left"},
        clips=[{"id": "all", "label": "All", "start_s": 0, "length_s": SECONDS}],
    )
    path = tmp_path / "settings.json"
    path.write_text(given.model_dump_json())

    def call(command, *args):
        result = CliRunner().invoke(app, [command, str(path), *args])
        return result.exit_code, result.output

    call.path = path
    return call


def marks_on(panorama):
    """Where somebody would click on the panorama the pipeline made."""
    pano = PanoMeta.model_validate_json(panorama.read_text())
    number = round(pano.frames[0].t * FPS)
    turn = np.array(pano.frames[0].R) @ np.array(WORLD.frames[number].R).T
    marks = {}
    for name, place in mark_positions(FIELD).items():
        x, y = pano.ray_to_pixel(turn @ LEVEL @ ([*place, 0] - CAMERA))
        if 0 <= x < pano.width and 0 <= y < pano.height:
            marks[name] = {"x": x, "y": y}
    return FIELD.model_dump(mode="json") | {"marks": marks, "marks_panorama": pano.id}


def states(output):
    """The last word on each step."""
    return {
        line.split()[0]: line.split()[1] for line in output.splitlines() if " WARNING " not in line
    }


def test_from_video_to_replay_with_one_command(film, storage):
    every_step = {step.id for step in pipeline.PIPELINE}

    code, output = film("run")
    assert code == 2 and "field_marks" in output, output
    given = json.loads(film.path.read_text())
    given["field"] = marks_on(storage.path("panorama/panorama.json"))
    film.path.write_text(json.dumps(given))

    code, output = film("run")
    assert code == 2 and "name_groups" in output, output
    asked = json.loads(storage.path("groups/question/question.json").read_text())["details"]
    assert len(asked["groups"]) == 2
    redder = max(asked["groups"], key=lambda group: group["centre"][1])["id"]
    names = [f"{g['id']}={'them' if g['id'] == redder else 'us'}" for g in asked["groups"]]
    assert film("answer", "groups", *names)[0] == 0

    code, output = film("run")
    assert code == 0, output
    assert set(states(output)) == every_step
    assert set(states(output).values()) == {"DONE", "REUSED"}

    code, output = film("run")
    assert code == 0 and states(output) == dict.fromkeys(every_step, "REUSED")

    view = json.loads(storage.path("replay/clip-all.json").read_text())
    check_places(view)
    code, output = film("score")
    assert code == 0, output
    scores = {line.split()[0]: float(line.split()[1]) for line in output.splitlines()}
    assert set(scores) >= MEASURES
    assert scores["jump_pct"] == 0 and scores["ball_pct"] > 80
    assert scores["num_us_pct"] > 90 and scores["num_them_pct"] > 90


def check_places(view):
    """The page shows people and the ball where they were."""
    assert view["n"] == FRAMES
    number = FRAMES // 2
    frame = view["frames"][number]
    shown = {(("us", "them")[p[2]], p[3]): p[:2] for p in frame["p"]}
    there = {(team, shirt): place for team, shirt, place in players(number)}
    assert len(shown) >= 6
    for who, place in shown.items():
        assert np.hypot(*np.subtract(place, there[who])) < 0.7, who
    assert np.hypot(*np.subtract(frame["b"], ball_at(number)[:2])) < 0.7
