"""Choosing and cutting out shirts, with a made-up model."""

import hashlib
import sys
import threading
import time
import types
import warnings
from concurrent.futures import ThreadPoolExecutor
from urllib.error import URLError

import cv2
import numpy as np
import pandas as pd
import pytest

from film_core.schema import DIGIT_SCORES, DIGITS, PEOPLE
from film_vision import number_reader
from film_vision.number_reader import NumberReaderError, choose_boxes, read_boxes, read_digits


def table(rows):
    """`rows`: (frame, track, x, y, height) and maybe True for an interpolated box."""
    full = [
        (0, f, f / 30, track, x, y, x + h / 2, y + h, 0.9, bool(more))
        for f, track, x, y, h, *more in rows
    ]
    boxes = pd.DataFrame(full, columns=list(PEOPLE)).astype(PEOPLE)
    return boxes.assign(det=np.arange(len(boxes)) + 100)


def chosen(rows, most=60, least=70):
    boxes = choose_boxes(table(rows), most, least)
    return list(zip(boxes.frame, boxes.track_id, strict=True))


def test_tall_real_boxes_of_every_third_frame_are_chosen():
    rows = [(f, 1, 100, 100, 100) for f in range(7)]
    rows += [(0, 2, 500, 100, 69), (3, 3, 500, 100, 70), (0, 4, 900, 100, 100, True)]
    assert chosen(rows) == [(0, 1), (3, 1), (3, 3), (6, 1)]


def test_a_box_behind_another_is_left_out():
    apart = [(0, 1, 100, 100, 100), (0, 2, 148, 100, 100)]
    assert chosen(apart) == [(0, 1), (0, 2)]
    # Most of a small box is covered, which is little of the big one.
    small = [(0, 1, 100, 100, 100), (0, 2, 100, 0, 1000), (0, 3, 1500, 0, 100)]
    assert chosen(small) == [(0, 2), (0, 3)]
    interpolated = [(0, 1, 100, 100, 100), (0, 2, 110, 100, 100, True)]
    assert chosen(interpolated) == []


def test_everybody_in_a_crowd_is_compared():
    rows = [(0, 0, 0, 0, 100), *((0, i, 60 * i, 500, 100) for i in range(1, 30))]
    rows += [(0, i, 60 * (i - 30), 700, 100) for i in range(31, 60)] + [(0, 60, 10, 0, 100)]
    assert {0, 60}.isdisjoint(track for _, track in chosen(rows))
    assert len(chosen(rows)) == 58


def test_a_long_track_is_read_all_along_at_its_tallest():
    heights = np.full(300, 80)
    heights[[7, 155]] = 120, 110
    rows = [(3 * i, 1, 100, 100, h) for i, h in enumerate(heights)]
    frames = [frame // 3 for frame, _ in chosen(rows, most=30)]
    assert len(frames) == 30 and {7, 155} <= set(frames)
    assert np.bincount(np.array(frames) // 10).tolist() == [1] * 30


SHIRT = [(40, 90, 200), (200, 60, 30)]  # BGR


def shirts(boxes):
    image = np.zeros((1080, 1920, 3), np.uint8)
    for (x1, y1, x2, y2), colour in zip(boxes, SHIRT, strict=False):
        cv2.rectangle(image, (int(x1), int(y1)), (int(x2), int(y2)), colour, -1)
    return image


@pytest.fixture
def model(monkeypatch):
    """Pretends to read: the first scores of a picture are its colour. Keeps the batch sizes."""
    sizes, active = [], threading.Lock()

    def read(pictures):
        assert pictures.shape[1:] == (32, 128, 3) and pictures.dtype == np.uint8
        assert active.acquire(blocking=False), "two batches at once"
        sizes.append(len(pictures))
        scores = np.zeros((len(pictures), 3, 11), np.float32)
        scores[:, 0, :3] = pictures[:, 16, 64] / 256
        active.release()
        return scores

    monkeypatch.setattr(number_reader, "load_reader", lambda: read)
    return sizes


@pytest.fixture
def video(monkeypatch):
    def show(boxes):
        def sample_frames(video, wanted, handle, workers):
            for frame in wanted:
                rows = boxes[boxes.frame == frame]
                handle(frame, shirts(rows[["x1", "y1", "x2", "y2"]].to_numpy()))

        monkeypatch.setattr(number_reader, "sample_frames", sample_frames)
        return boxes

    return show


def test_each_box_gives_two_rows_with_its_own_scores(model, video):
    people = video(table([(0, 7, 100, 100, 100), (0, 8, 500, 100, 100), (3, 7, 100, 100, 100)]))
    seen = []
    found = read_digits("video", people, on_progress=lambda *now: seen.append(now))
    assert dict(found.dtypes.astype(str)) == DIGITS
    assert found.det.tolist() == [100, 100, 101, 101, 102, 102]
    assert found.track_id.tolist() == [7, 7, 8, 8, 7, 7]
    assert found.crop.tolist() == [0, 1] * 3
    colours = found[["p0", "p1", "p2"]].to_numpy() * 256
    expected = [SHIRT[0][::-1]] * 2 + [SHIRT[1][::-1]] * 2 + [SHIRT[0][::-1]] * 2  # RGB
    np.testing.assert_allclose(colours, expected, atol=0.2)
    assert seen == [(1, 2), (2, 2)]


def test_the_model_gets_batches_of_a_fixed_size(model, video, monkeypatch):
    monkeypatch.setattr(number_reader, "BATCH", 4)
    people = video(table([(3 * f, 1, 100, 100, 100) for f in range(10)]))
    assert len(read_digits("video", people)) == 20
    assert model == [8, 8, 4]


def test_the_wide_picture_holds_more_than_the_narrow_one():
    image = np.zeros((300, 300, 3), np.uint8)
    image[:, 148:152] = 255  # a line in the middle looks thinner on the wide picture
    wide, narrow = number_reader._pictures(image, np.array([100.0, 50, 200, 250])) > 128
    assert 0 < wide[16, :, 0].sum() < narrow[16, :, 0].sum()


def test_boxes_too_small_to_cut_are_left_out(model, video):
    boxes = video(table([(0, 1, 100, 100, 20), (0, 2, 500, 100, 100)]))
    assert read_boxes("video", boxes).track_id.tolist() == [2, 2]


def test_nobody_gives_an_empty_table_without_loading_the_model(monkeypatch):
    monkeypatch.setattr(number_reader, "load_reader", None)
    assert dict(read_digits("video", table([])).dtypes.astype(str)) == DIGITS


def test_an_error_in_the_model_or_a_cancelled_run_stops_the_reading(video, monkeypatch):
    class Stop(BaseException):
        pass

    def stop(*_):
        raise Stop

    monkeypatch.setattr(number_reader, "load_reader", lambda: stop)
    people = video(table([(0, 1, 100, 100, 100)]))
    with pytest.raises(Stop):
        read_digits("video", people)
    with pytest.raises(Stop):
        read_digits("video", people, on_progress=stop)


def test_places_after_an_early_end_are_ended_too():
    full = number_reader._padded(np.full((2, 1, 11), 0.5, np.float32))
    assert full.shape == (2, 3, 11)
    assert (full[:, 0] == 0.5).all()
    assert (full[:, 1:, 10] == 1).all() and (full[:, 1:, :10] == 0).all()


class Hub(types.SimpleNamespace):
    """torch.hub with a made-up download."""

    def __init__(self, folder, content=None):
        super().__init__(folder=folder, content=content, asked=[])

    def get_dir(self):
        return str(self.folder)

    def download_url_to_file(self, url, path, progress):
        self.asked.append(url)
        if self.content is None:
            raise ConnectionError("no network at 10.0.0.1")
        with open(path, "wb") as file:
            file.write(self.content)


@pytest.fixture
def right(monkeypatch):
    monkeypatch.setattr(number_reader, "WEIGHTS_SHA256", hashlib.sha256(b"right").hexdigest())


def test_weights_are_downloaded_once(tmp_path, right):
    hub = Hub(tmp_path, b"right")
    path = number_reader._weights(hub)
    assert path.read_bytes() == b"right" and hub.asked == [number_reader.WEIGHTS_URL]
    assert number_reader._weights(Hub(tmp_path)) == path


def test_wrong_weights_are_never_used(tmp_path, right):
    with pytest.raises(NumberReaderError, match="not the right one"):
        number_reader._weights(Hub(tmp_path, b"wrong"))
    with pytest.raises(NumberReaderError, match="not the right one"):
        number_reader._weights(Hub(tmp_path))  # nor when they are there already


def test_a_failed_download_is_explained(tmp_path, right):
    with pytest.raises(NumberReaderError, match="internet connection") as error:
        number_reader._weights(Hub(tmp_path))
    assert "10.0.0.1" not in str(error.value)


def fake_torch(monkeypatch, tmp_path, load):
    (tmp_path / "checkpoints").mkdir()
    (tmp_path / "checkpoints" / number_reader.WEIGHTS).write_bytes(b"right")
    torch = types.ModuleType("torch")
    torch.cuda = types.SimpleNamespace(is_available=lambda: True)
    torch.hub = Hub(tmp_path)
    torch.hub.load = load
    monkeypatch.setitem(sys.modules, "torch", torch)


@pytest.mark.parametrize(
    ("problem", "shown"),
    [
        (URLError("no route"), NumberReaderError),
        (TimeoutError(), NumberReaderError),
        (PermissionError("a folder"), PermissionError),  # not the internet's fault
    ],
)
def test_only_network_problems_are_called_a_failed_download(
    monkeypatch, tmp_path, right, problem, shown
):
    def load(*_, **__):
        raise problem

    fake_torch(monkeypatch, tmp_path, load)
    with pytest.raises(shown):
        number_reader.load_reader()


def test_the_models_old_imports_are_not_reported(monkeypatch, tmp_path, right, recwarn):
    def load(*_, **__):
        warnings.warn("Importing from timm.models.helpers is deprecated", FutureWarning)
        raise TimeoutError

    fake_torch(monkeypatch, tmp_path, load)
    with pytest.raises(NumberReaderError):
        number_reader.load_reader()
    assert not recwarn.list


def test_progress_never_goes_backwards(model, monkeypatch):
    people = table([(3 * f, 1, 100, 100, 100) for f in range(400)])
    image = shirts(people[["x1", "y1", "x2", "y2"]].to_numpy()[:1])

    def sample_frames(video, wanted, handle, workers):
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(lambda frame: handle(frame, image), wanted))

    monkeypatch.setattr(number_reader, "sample_frames", sample_frames)
    seen = []

    def slow_report(done, total):
        time.sleep(0.0005 * (done % 3))
        seen.append(done)

    read_digits("video", people, max_per_track=400, on_progress=slow_report)
    assert seen == list(range(1, 401))


def test_no_graphics_card_is_explained(monkeypatch):
    torch = types.ModuleType("torch")
    torch.cuda = types.SimpleNamespace(is_available=lambda: False)
    monkeypatch.setitem(sys.modules, "torch", torch)
    with pytest.raises(NumberReaderError, match="graphics card"):
        number_reader.load_reader()


@pytest.mark.gpu
def test_the_real_model_reads_drawn_numbers():
    pytest.importorskip("torch")
    pictures = []
    for text in ("25", "48"):
        picture = np.full((32, 128, 3), (30, 40, 120), np.uint8)
        x = 64 - 14 * len(text)
        cv2.putText(picture, text, (x, 28), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (255, 255, 255), 4)
        pictures.append(picture)
    scores = number_reader.load_reader()(np.stack(pictures))
    assert scores.shape == (2, 3, len(DIGIT_SCORES) // 3)
    np.testing.assert_allclose(scores.sum(axis=2), 1, atol=1e-3)
    best = scores.argmax(axis=2)
    assert best.tolist() == [[2, 5, 10], [4, 8, 10]]
