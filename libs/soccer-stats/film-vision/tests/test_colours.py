"""Reading shirts and socks from made-up pictures."""

import cv2
import numpy as np
import pandas as pd
import pytest

from film_core.schema import COLOURS, PEOPLE, SHARES
from film_vision import colours
from film_vision.colours import cut_out, sample_colours

GRASS, AMBER, NAVY, GREEN = (70, 130, 60), (30, 170, 240), (70, 30, 15), (60, 220, 40)


def picture(people):
    """`people`: (x, y, height, shirt, socks). A shirt narrower than the part that is read."""
    image = np.full((1080, 1920, 3), GRASS, np.uint8)
    for x, y, height, shirt, socks in people:
        wide = height // 2
        cv2.rectangle(image, (x + wide // 3, y), (x + 2 * wide // 3, y + height // 2), shirt, -1)
        top = y + 7 * height // 10
        cv2.rectangle(image, (x + wide // 3, top), (x + 2 * wide // 3, y + height), socks, -1)
    return image


def table(people, frames=(0,)):
    rows = [
        (0, f, f / 30, track, x, y, x + h // 2, y + h, 0.9, False)
        for f in frames
        for track, (x, y, h, *_) in enumerate(people)
    ]
    boxes = pd.DataFrame(rows, columns=list(PEOPLE)).astype(PEOPLE)
    return boxes.assign(det=np.arange(len(boxes)))


@pytest.fixture
def read(monkeypatch):
    def run(people, frames=(0,), **options):
        def sample_frames(video, wanted, handle, workers):
            return [handle(frame, picture(people)) for frame in wanted]

        monkeypatch.setattr(colours, "sample_frames", sample_frames)
        return sample_colours("video", table(people, frames), **options)

    return run


def lab(colour):
    return cv2.cvtColor(np.uint8([[colour]]), cv2.COLOR_BGR2LAB)[0, 0]


def test_reads_shirt_and_socks_without_the_grass(read):
    found = read([(300, 300, 120, AMBER, NAVY), (900, 300, 120, NAVY, AMBER)])
    assert dict(found.dtypes.astype(str)) == COLOURS
    np.testing.assert_allclose(found[["L", "a", "b"]], [lab(AMBER), lab(NAVY)], atol=2)
    np.testing.assert_allclose(found[["sL", "sa", "sb"]], [lab(NAVY), lab(AMBER)], atol=2)
    assert found.sock_ok.all()
    np.testing.assert_allclose(found[list(SHARES)].sum(axis=1), 1)
    assert found.h1[0] > 0.8 and found.loc[1, ["dark", "h5"]].sum() > 0.8


def test_a_bright_green_shirt_is_not_taken_for_grass(read):
    found = read([(300, 300, 120, GREEN, NAVY)])
    np.testing.assert_allclose(found[["L", "a", "b"]], [lab(GREEN)], atol=2)


def test_somebody_beside_a_box_is_not_the_ground(read):
    # The second one stands so close that the space beside the first is all amber.
    crowd = [
        (300, 300, 120, AMBER, AMBER),
        (900, 300, 120, NAVY, NAVY),
        (1200, 300, 90, NAVY, NAVY),
    ]
    found = read([*crowd, (285, 250, 200, AMBER, AMBER)])
    np.testing.assert_allclose(found.loc[0, ["L", "a", "b"]].astype(float), lab(AMBER), atol=2)


def test_small_or_cut_off_people_have_no_socks(read):
    found = read([(300, 300, 40, AMBER, NAVY), (900, 960, 120, AMBER, NAVY)])
    assert not found.sock_ok.any()
    assert found[["sL", "sa", "sb"]].isna().all(axis=None)
    np.testing.assert_allclose(found[["a", "b"]], [lab(AMBER)[1:]] * 2, atol=3)


def test_only_every_tenth_frame_and_readable_boxes(read):
    seen = []
    people = [(300, 300, 120, AMBER, NAVY), (900, 300, 5, AMBER, NAVY)]
    found = read(people, range(25), on_progress=lambda *now: seen.append(now))
    assert found.frame.tolist() == [0, 10, 20] and found.track_id.tolist() == [0, 0, 0]
    assert found.det.tolist() == [0, 20, 40]
    assert seen == [(1, 3), (2, 3), (3, 3)]


def test_nobody_gives_an_empty_table(read):
    assert dict(read([]).dtypes.astype(str)) == COLOURS


@pytest.mark.ffmpeg
def test_cut_out_takes_the_right_frame_and_place(make_video):
    draw = ",drawbox=x=100:y=40:w=40:h=80:color=white:t=fill:enable='gte(t,0.5)'"
    video = make_video("box.mp4", seconds=1, draw=draw)
    boxes = table([(100, 40, 80)], frames=(5, 25))
    found = cut_out(video, boxes, [0, 1], workers=2)
    assert found[0].max() < 40
    assert found[1].shape[0] > 80 and found[1].shape[1] > 40
    assert found[1][40, 30].min() > 200 and found[1][2, 2].max() < 40
