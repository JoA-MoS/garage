import json

import cv2
import numpy as np
import pandas as pd
import pytest
from fakes import settings, step

from film_core.camera import Camera
from film_core.schema import DIGIT_SCORES
from film_vision.media import run_ffmpeg
from video_worker import pictures as module
from video_worker.cache import Record
from video_worker.pictures import DRAWERS, NO_PICTURE, WITHOUT, Drawing
from video_worker.pipeline import PIPELINE

FRAMES = 360
FIELD = {"length_m": 72, "width_m": 48, "snap_lines": ["touchlines"]}


def record(id, key="key"):
    return Record(key, id, 1, "", "", {}, {})


def people(**extra):
    """Two people in every frame."""
    frame = np.repeat(np.arange(FRAMES), 2)
    left = np.tile([300.0, 1200.0], FRAMES)
    table = {
        "det": np.arange(2 * FRAMES),
        "frame": frame,
        "t": frame / 30,
        "track_id": np.tile([1, 2], FRAMES),
        "x1": left, "y1": 400.0, "x2": left + 80, "y2": 620.0,
    }  # fmt: skip
    return pd.DataFrame(table | extra)


def put(storage, key, table):
    path = storage.path(key)
    path.parent.mkdir(parents=True, exist_ok=True)
    table.to_parquet(path)


@pytest.fixture
def game(storage):
    """A short film, and what each step would have made of it."""
    film = storage.path("prepare/video.mp4")
    film.parent.mkdir(parents=True)
    source = f"color=c=0x3c7846:s=1920x1080:r=30:d={FRAMES / 30}"
    run_ffmpeg(["-f", "lavfi", "-i", source, "-pix_fmt", "yuv420p", str(film)])
    sides = np.tile(["us", "them_gk"], FRAMES)
    places = {"X": np.tile([-10.0, 12.0], FRAMES), "Y": 3.0, "lost": False}
    numbers = pd.array(np.tile([7, 8], FRAMES), dtype="Int64")
    put(storage, "people/people.parquet", people())
    put(storage, "teams/teams.parquet", people(role=sides))
    put(storage, "halves/roles.parquet", people(role=sides, **places))
    put(storage, "tracks/tracks.parquet", people(role=sides, num=numbers, **places))
    ball = people().iloc[::2].assign(conf=0.9)
    put(storage, "ball/candidates.parquet", ball)
    put(storage, "ball_path/ball_path.parquet", ball.assign(X=1.0, Y=2.0, src="det"))
    reads = pd.DataFrame({"det": [0, 1], "side": ["us", "them"], "text": ["7", "8"], "conf": 0.99})
    put(
        storage,
        "score_numbers/reads.parquet",
        reads.assign(num=pd.array([7, 8], dtype="Int64")),
    )
    scores = np.zeros((4, len(DIGIT_SCORES)))
    scores[:, [7, 11 + 10, 22 + 10]] = 1  # a 7, then the end
    digits = pd.DataFrame(scores, columns=DIGIT_SCORES)
    put(storage, "read_numbers/digits.parquet", digits.assign(det=[0, 0, 1, 1], crop=[0, 1, 0, 1]))
    looks_ahead = np.array([[1.0, 0, 0], [0, 0.2, -0.98], [0, 0.98, 0.2]])
    camera = Camera([0.0, 12.0], [looks_ahead] * 2, [500.0] * 2, [0, 0], [0.0, -45, 8])
    (storage.root / "camera").mkdir()
    camera.save(storage.path("camera/camera.npz"))
    return storage


def draw(storage, id, folder, key="key", using=None):
    job = Drawing(step(id), record(id, key), storage, using or settings(field=FIELD), folder)
    if (names := job.kept()) is not None:
        return names, None
    job.work()
    return job.publish()


def files(storage):
    found = (path for path in storage.root.rglob("*") if path.is_file())
    return {str(path.relative_to(storage.root)): path.read_bytes() for path in found}


def test_each_step_has_pictures_or_is_known_to_have_none():
    assert {step.id for step in PIPELINE} == set(DRAWERS) | WITHOUT
    assert not set(DRAWERS) & WITHOUT


@pytest.mark.parametrize(
    ("id", "count"),
    [
        ("prepare", 6), ("people", 3), ("ball", 1), ("teams", 3), ("halves", 3), ("camera", 3),
        ("read_numbers", 1), ("score_numbers", 1), ("tracks", 1), ("ball_path", 1),
    ],
)  # fmt: skip
def test_draws_each_step_beside_its_result(game, tmp_path, id, count):
    before = files(game)
    names, warning = draw(game, id, tmp_path)
    assert (names, warning) == ([f"pictures/{i + 1}.jpg" for i in range(count)], None)
    after = files(game)
    assert before.items() <= after.items(), "no result has changed"
    made = {f"{id}/{name}" for name in names}
    assert after.keys() - before.keys() == made | {f"{id}/pictures/made.json"}
    for name in made:
        picture = cv2.imread(str(game.path(name)))
        assert picture is not None
        if id != "prepare":  # its film is one colour
            assert len(np.unique(picture.reshape(-1, 3), axis=0)) > 20, "something is drawn"
    assert not list(tmp_path.glob("*-pictures*"))


def test_a_step_without_pictures_has_none_and_no_warning(storage, tmp_path):
    assert draw(storage, "replay", tmp_path) == ([], None)
    assert not files(storage)


def test_draws_again_only_for_another_result_or_way_of_drawing(game, tmp_path, monkeypatch):
    draw(game, "tracks", tmp_path)
    monkeypatch.setitem(DRAWERS, "tracks", lambda source: [np.zeros((4, 4, 3), np.uint8)] * 2)
    again = (["pictures/1.jpg", "pictures/2.jpg"], None)
    assert len(draw(game, "tracks", tmp_path)[0]) == 1
    assert draw(game, "tracks", tmp_path, key="other") == again
    game.delete("tracks/pictures/2.jpg")
    assert draw(game, "tracks", tmp_path, key="other") == again
    monkeypatch.setattr(module, "PICTURES_VERSION", 99)
    monkeypatch.setitem(DRAWERS, "tracks", lambda source: [])
    assert draw(game, "tracks", tmp_path, key="other") == ([], None)
    assert list(json.loads(game.path("tracks/pictures/made.json").read_text())["names"]) == []


def test_one_that_was_given_up_draws_no_more_and_is_in_nobodys_way(game, tmp_path, monkeypatch):
    drawn = []

    def draws(source):
        for i in range(3):
            drawn.append(i)
            if i == 1 and len(drawn) == 2:
                slow.give_up()
                # Of the same step, while the slow one still works
                assert draw(game, "tracks", tmp_path) == (
                    [f"pictures/{n}.jpg" for n in (1, 2, 3)],
                    None,
                )
            yield np.zeros((4, 4, 3), np.uint8)

    monkeypatch.setitem(DRAWERS, "tracks", draws)
    slow = Drawing(step("tracks"), record("tracks"), game, settings(field=FIELD), tmp_path)
    other = Drawing(step("tracks"), record("tracks"), game, settings(field=FIELD), tmp_path)
    slow.work()
    assert drawn == [0, 1, 0, 1, 2], "the slow one stops at its next picture"
    assert not list(tmp_path.glob("*-pictures*"))

    slow.work()
    assert len(drawn) == 5, "nor does it begin"
    other.work()
    other_too = Drawing(step("tracks"), record("tracks"), game, settings(field=FIELD), tmp_path)
    other_too.work()
    other_too.give_up()
    assert other.publish()[1] is None


def test_an_error_is_a_warning_and_leaves_no_picture_of_another_result(
    game, tmp_path, monkeypatch, caplog
):
    draw(game, "tracks", tmp_path)

    def fails(source):
        yield np.zeros((4, 4, 3), np.uint8)
        raise OSError("/home/someone/the-game")

    monkeypatch.setitem(DRAWERS, "tracks", fails)
    assert draw(game, "tracks", tmp_path, key="other") == ([], NO_PICTURE)
    assert game.names("tracks") == ["tracks.parquet"]
    assert "OSError" in caplog.text and "someone" not in caplog.text
    assert not list(tmp_path.glob("*-pictures*"))


@pytest.mark.parametrize(
    ("id", "key"),
    [
        ("people", "people/people.parquet"), ("ball", "ball/candidates.parquet"),
        ("teams", "teams/teams.parquet"), ("score_numbers", "score_numbers/reads.parquet"),
        ("read_numbers", "read_numbers/digits.parquet"), ("tracks", "tracks/tracks.parquet"),
        ("ball_path", "ball_path/ball_path.parquet"),
    ],
)  # fmt: skip
def test_a_result_without_rows_is_no_error(game, tmp_path, id, key):
    put(game, key, pd.read_parquet(game.path(key)).iloc[:0])
    assert draw(game, id, tmp_path)[1] is None


def test_the_map_shows_the_busiest_whole_minute():
    frame = np.array([0, 1, 1800, 1801, 1802, 3600, 3601, 3602, 3603])
    rows = pd.DataFrame({"frame": frame})
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(module, "frame_count", lambda video: 3700)
        found = module._busiest_minute(rows, type("S", (), {"video": None}))
    assert found.frame.tolist() == [1800, 1801, 1802], "the third minute is not whole"


def test_a_path_is_broken_where_somebody_was_not_seen():
    rows = pd.DataFrame({"frame": [0, 1, 100, 101], "X": [0.0, 1, 2, 3], "Y": 0.0})
    assert np.isnan(module._path(rows)[:, 0]).tolist() == [False, False, True, False, False]
