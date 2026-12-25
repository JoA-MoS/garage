"""Reads the digits on shirts with PARSeq, on an NVIDIA GPU.

Which numbers a team has, and who is on which team, is not used here: `film_core.numbers` decides
what the digits mean. torch is imported when the model is loaded, so importing this stays cheap.
"""

import hashlib
import threading
import warnings
from collections.abc import Callable
from http.client import HTTPException
from pathlib import Path
from urllib.error import URLError

import cv2
import numpy as np
import pandas as pd

from film_core.schema import DET, DIGIT_CLASSES, DIGIT_POSITIONS, DIGIT_SCORES, DIGITS
from film_vision.decode import sample_frames

MODEL_CODE = "baudm/parseq:1902db043c029a7e03a3818c616c06600af574be"
WEIGHTS = "parseq-bb5792a6.pt"
WEIGHTS_URL = f"https://github.com/baudm/parseq/releases/download/v1.0.0/{WEIGHTS}"
WEIGHTS_SHA256 = "bb5792a68e367476abca029cbf8699abc805f3d3dc7e57aae45c8ec4f7b7cd00"

EVERY = 3  # frames
BATCH = 512  # boxes, each with its two pictures
CROWDED = 0.08  # a box with more of it behind another box may show the other's number
WIDTH, HEIGHT = 128, 32  # of the pictures the model takes
# Parts of a box, as shares of its height and width: top, bottom, and what is left out at each side.
WIDE, NARROW = (0.14, 0.52, 0.12), (0.18, 0.45, 0.22)
FEWEST_PIXELS = 8

CORNERS = ["x1", "y1", "x2", "y2"]
NETWORK_PROBLEMS = (URLError, ConnectionError, TimeoutError, HTTPException)

# Takes RGB pictures (n, HEIGHT, WIDTH, 3), gives scores (n, DIGIT_POSITIONS, DIGIT_CLASSES).
Reader = Callable[[np.ndarray], np.ndarray]


class NumberReaderError(Exception):
    """The model cannot be used. The text says why, in words for people."""


def read_digits(
    video: Path,
    people: pd.DataFrame,
    max_per_track: int = 60,
    min_height: float = 70,
    workers: int = 8,
    on_progress: Callable[[int, int], None] | None = None,
) -> pd.DataFrame:
    """The digits on everybody's shirt (the columns of `schema.DIGITS`), by det and crop."""
    boxes = choose_boxes(people, max_per_track, min_height)
    return read_boxes(video, boxes, workers, on_progress)


def choose_boxes(people: pd.DataFrame, max_per_track: int, min_height: float) -> pd.DataFrame:
    """The boxes worth reading: tall, not behind anybody, and spread over the whole track.

    The boxes of a track are put in up to `max_per_track` equal parts in order of time, and the
    tallest of each part is taken, so a track that is cut later has reads on both sides.
    """
    boxes = people[people.frame % EVERY == 0].sort_values(["frame", DET])
    boxes["height"] = boxes.y2 - boxes.y1
    good = ~_crowded(boxes) & ~boxes.interpolated & (boxes.height >= min_height)
    boxes = boxes[good].sort_values(["track_id", "frame"])
    place = boxes.groupby("track_id").cumcount()
    count = boxes.track_id.map(boxes.track_id.value_counts())
    boxes["part"] = place.where(count <= max_per_track, place * max_per_track // count)
    boxes = boxes.sort_values(
        ["track_id", "part", "height", "frame"], ascending=[True, True, False, True]
    )
    return boxes.drop_duplicates(["track_id", "part"])[list(people)].sort_values(["frame", DET])


def _crowded(boxes: pd.DataFrame) -> np.ndarray:
    """Which boxes, sorted by frame, have too much in common with another one of their frame."""
    frame = boxes.frame.to_numpy()
    corners = boxes[CORNERS].to_numpy(float)
    area = (corners[:, 2:] - corners[:, :2]).prod(axis=1)
    crowded = np.zeros(len(boxes), bool)
    for step in range(1, len(boxes)):
        one = np.flatnonzero(frame[:-step] == frame[step:])
        if not len(one):
            break
        other = one + step
        size = np.minimum(corners[one, 2:], corners[other, 2:]) - np.maximum(
            corners[one, :2], corners[other, :2]
        )
        shared = size.clip(min=0).prod(axis=1)
        crowded[one] |= shared > CROWDED * area[one]
        crowded[other] |= shared > CROWDED * area[other]
    return crowded


def read_boxes(
    video: Path,
    boxes: pd.DataFrame,
    workers: int = 8,
    on_progress: Callable[[int, int], None] | None = None,
) -> pd.DataFrame:
    """The digits in exactly these boxes. Boxes too small to cut a picture from are left out."""
    if boxes.empty:
        return _table([], [], boxes)
    read = load_reader()
    by_frame = {
        frame: list(zip(rows[DET], rows[CORNERS].to_numpy(float), strict=True))
        for frame, rows in boxes.groupby("frame")
    }
    waiting: list[tuple[int, np.ndarray]] = []
    dets: list[int] = []
    scores: list[np.ndarray] = []
    done = 0
    # Threads that take turns at every small step in Python lose time (see colours.py).
    cutting = threading.Lock()
    # The thread that fills a batch reads it, while the others go on decoding. If the GPU falls
    # behind they wait here, so at most one batch per thread is ever kept.
    reading = threading.Lock()

    def read_batch(batch: list[tuple[int, np.ndarray]]) -> None:
        pictures = np.concatenate([pair for _, pair in batch])
        with reading:
            found = read(pictures).reshape(len(batch), 2, -1).astype(np.float16)
            dets.extend(det for det, _ in batch)
            scores.append(found)

    def handle(frame: int, image: np.ndarray) -> None:
        nonlocal done
        batch = []
        with cutting:
            for det, box in by_frame[frame]:
                pair = _pictures(image, box)
                if pair is not None:
                    waiting.append((det, pair))
            if len(waiting) >= BATCH:
                batch = waiting[:BATCH]
                del waiting[:BATCH]
            done += 1
            if on_progress is not None:
                on_progress(done, len(by_frame))  # in here, so that it never goes backwards
        if batch:
            read_batch(batch)

    sample_frames(video, by_frame, handle, workers)
    if waiting:
        read_batch(waiting)
    return _table(dets, scores, boxes)


def _table(dets: list[int], scores: list[np.ndarray], boxes: pd.DataFrame) -> pd.DataFrame:
    values = np.concatenate(scores) if scores else np.zeros((0, 2, len(DIGIT_SCORES)), np.float16)
    table = pd.DataFrame(values.reshape(-1, len(DIGIT_SCORES)), columns=list(DIGIT_SCORES))
    table[DET] = np.repeat(np.array(dets, np.int64), 2)
    table["crop"] = np.tile([0, 1], len(dets))
    table["track_id"] = table[DET].map(boxes.set_index(DET).track_id)
    return table.sort_values([DET, "crop"], ignore_index=True)[list(DIGITS)].astype(DIGITS)


def _pictures(image: np.ndarray, box: np.ndarray) -> np.ndarray | None:
    """The wide and the narrow picture of a shirt's number. They are stretched to the model's
    shape, as the words it learned from were."""
    x1, y1, x2, y2 = box
    width, height = x2 - x1, y2 - y1
    pictures = []
    for top, bottom, side in (WIDE, NARROW):
        rows = slice(max(0, int(y1 + top * height)), max(0, int(y1 + bottom * height)))
        columns = slice(max(0, int(x1 + side * width)), max(0, int(x2 - side * width)))
        part = image[rows, columns]
        if min(part.shape[:2]) < FEWEST_PIXELS:
            return None
        how = cv2.INTER_AREA if part.shape[1] > 1.5 * WIDTH else cv2.INTER_CUBIC
        pictures.append(cv2.resize(part, (WIDTH, HEIGHT), interpolation=how)[..., ::-1])
    return np.stack(pictures)


def load_reader() -> Reader:
    """PARSeq, able to read digits only. It is downloaded the first time."""
    import torch

    if not torch.cuda.is_available():
        raise NumberReaderError("reading shirt numbers needs an NVIDIA graphics card")
    weights = _weights(torch.hub)
    try:
        with warnings.catch_warnings():
            # The model's code uses old names of timm's modules; nobody here can change that.
            warnings.filterwarnings("ignore", "Importing from timm", FutureWarning)
            model = torch.hub.load(
                MODEL_CODE,
                "parseq",
                pretrained=False,  # it would load the weights without checking them again
                trust_repo=True,
                skip_validation=True,  # asks GitHub about the branches; this is one fixed commit
                verbose=False,
            )
    except NETWORK_PROBLEMS as error:
        raise _no_download() from error
    model.model.load_state_dict(torch.load(weights, map_location="cpu", weights_only=True))
    model = model.eval().cuda()
    tokens = model.tokenizer
    wanted = [tokens._stoi[digit] for digit in "0123456789"] + [tokens._stoi[tokens.EOS]]
    head = model.model.head
    with torch.no_grad():
        others = torch.ones(head.out_features, dtype=torch.bool, device="cuda")
        others[wanted] = False
        head.bias[others] = float("-inf")

    @torch.inference_mode()
    def read(pictures: np.ndarray) -> np.ndarray:
        batch = torch.from_numpy(pictures).cuda().permute(0, 3, 1, 2).float() / 127.5 - 1
        with torch.autocast("cuda", torch.float16):
            found = model(batch, max_length=DIGIT_POSITIONS)
        return _padded(found.float().softmax(-1)[:, :DIGIT_POSITIONS, wanted].cpu().numpy())

    return read


def _padded(scores: np.ndarray) -> np.ndarray:
    """The model stops early when every text of a batch has ended; so do the missing places."""
    full = np.zeros((len(scores), DIGIT_POSITIONS, DIGIT_CLASSES), scores.dtype)
    full[:, :, -1] = 1
    full[:, : scores.shape[1]] = scores
    return full


def _weights(hub) -> Path:
    """The model's weights in torch's download folder: the very file they should be."""
    path = Path(hub.get_dir()) / "checkpoints" / WEIGHTS
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            hub.download_url_to_file(WEIGHTS_URL, str(path), progress=False)
        except NETWORK_PROBLEMS as error:
            raise _no_download() from error
    with path.open("rb") as file:
        found = hashlib.file_digest(file, "sha256").hexdigest()
    if found != WEIGHTS_SHA256:
        raise NumberReaderError(
            f"the downloaded file {WEIGHTS} is not the right one; delete it from torch's "
            "download folder and run this step again"
        )
    return path


def _no_download() -> NumberReaderError:
    return NumberReaderError(
        "the model that reads shirt numbers cannot be downloaded; it is needed once, so check "
        "the internet connection and run this step again"
    )
