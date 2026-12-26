"""Finds people and balls in pictures with Ultralytics YOLO, on an NVIDIA GPU.

Ultralytics and torch are imported when first used, so importing this module stays cheap.
"""

import hashlib
import json
import logging
import os
from dataclasses import dataclass
from importlib import metadata
from pathlib import Path
from typing import Protocol

import numpy as np

MODEL = "yolo26x"  # the smaller ones and smaller pictures lose 6-17% of the players
WEIGHTS_SHA256 = "9fdd44a31c504547ffb81d2c6d9e6dac3493c8eaa8b0398d3f43bae6c7003e92"
PERSON, BALL = 0, 32  # class numbers in COCO
WEIGHTS_DIR = Path.home() / ".cache" / "game-film" / "weights"

# Ultralytics installs what it misses, which would change the environment behind its lock file. It
# reads this when it is first imported, so it must be set before.
os.environ["YOLO_AUTOINSTALL"] = "false"

_log = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class Detection:
    xyxy: tuple[float, float, float, float]  # pixels
    conf: float


class DetectorError(Exception):
    """The model cannot be used. The text says why, in words for people."""


class Detector(Protocol):
    def detect_batch(self, frames: list[np.ndarray]) -> list[list[Detection]]:
        """What is in each of these BGR pictures."""


def letterbox_shape(imgsz: int, frame_hw: tuple[int, int], stride: int = 32) -> tuple[int, int]:
    """(h, w) the model is fed: longest side scaled to `imgsz`, then each side padded up to a
    multiple of `stride` (1080p at 1280 gives 736x1280)."""
    h, w = frame_hw
    scale = imgsz / max(h, w)
    return tuple(-(-round(side * scale) // stride) * stride for side in (h, w))


def tensorrt_version() -> str | None:
    """major.minor of the installed TensorRT, or None."""
    try:
        return ".".join(metadata.version("tensorrt-cu12").split(".")[:2])
    except metadata.PackageNotFoundError:
        return None


def engine_path(imgsz: int, batch: int, frame_hw: tuple[int, int]) -> Path:
    """Where the engine for these frames is kept. It is named after the weights it was built from,
    and after the TensorRT version that built it: it runs on no other."""
    h, w = letterbox_shape(imgsz, frame_hw)
    made_of = f"{MODEL}-{WEIGHTS_SHA256[:8]}-fp16-b{batch}-{h}x{w}"
    return WEIGHTS_DIR / f"{made_of}-trt{tensorrt_version()}.engine"


def engine_metadata(path: Path) -> dict:
    """What Ultralytics writes ahead of an engine: a 4-byte little-endian length, then JSON."""
    with path.open("rb") as file:
        return json.loads(file.read(int.from_bytes(file.read(4), "little")))


def _yolo() -> type:
    """The class YOLO, with Ultralytics' reports of how it is used turned off in this process.

    Its own switch, `sync`, is kept in a file that the user's other programs share.
    """
    from ultralytics import YOLO
    from ultralytics.utils.events import events

    events.enabled = False
    return YOLO


def checked_weights() -> Path:
    """The model's weights, downloaded the first time: the very file they should be."""
    from ultralytics.utils.downloads import attempt_download_asset

    path = WEIGHTS_DIR / f"{MODEL}.pt"
    if not path.exists():
        try:
            attempt_download_asset(path)
        except Exception as error:
            raise DetectorError(
                f"the model {MODEL} cannot be downloaded; it is needed once, so check the "
                "internet connection and run this step again"
            ) from error
    if not path.exists() or _sha256(path) != WEIGHTS_SHA256:
        raise DetectorError(
            f"the file {path.name} is not the right one; delete it from the folder with the "
            "weights and run this step again"
        )
    return path


def _sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def export_engine(imgsz: int, batch: int, frame_hw: tuple[int, int]) -> None:
    """Build the half-precision TensorRT engine at `engine_path`. Takes several minutes."""
    weights = checked_weights()
    built = _yolo()(str(weights)).export(
        format="engine",
        quantize=16,  # half precision
        imgsz=list(letterbox_shape(imgsz, frame_hw)),
        batch=batch,
        dynamic=False,
        simplify=False,  # TensorRT does it as well; this would need onnxruntime
        device=0,
        verbose=False,
    )
    Path(built).replace(engine_path(imgsz, batch, frame_hw))
    weights.with_suffix(".onnx").unlink(missing_ok=True)  # left over from the export


class YoloDetector:
    """Runs a TensorRT engine: twice as fast as PyTorch, with the same boxes.

    The engine is built on first use for the size of the first batch, and kept in WEIGHTS_DIR.
    Without TensorRT, or if the engine cannot be built or loaded, PyTorch is used instead.
    """

    image_size: int  # the longest side the model is fed
    finds: int  # a class number in COCO
    confidence: float  # the lowest kept
    most: int = 300  # in one picture

    def __init__(self) -> None:
        WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
        self.model = None  # loaded with the first batch, which decides the engine's shape
        self.imgsz: int | list[int] = self.image_size
        self.engine_batch: int | None = None

    @property
    def slow(self) -> bool:
        """Whether the pictures so far went through PyTorch, for want of an engine."""
        return self.model is not None and self.engine_batch is None

    def detect_batch(self, frames: list[np.ndarray]) -> list[list[Detection]]:
        if not frames:
            return []
        if self.model is None:
            self._load(len(frames), frames[0].shape[:2])
        size = self.engine_batch or len(frames)
        found = []
        for i in range(0, len(frames), size):
            part = frames[i : i + size]
            filled = part + [part[-1]] * (size - len(part))  # an engine takes full batches only
            found += self._predict(filled)[: len(part)]
        return found

    def _predict(self, frames: list[np.ndarray]) -> list[list[Detection]]:
        results = self.model.predict(
            frames,
            imgsz=self.imgsz,
            quantize=16,
            device="cuda:0",
            conf=self.confidence,
            classes=[self.finds],
            max_det=self.most,
            verbose=False,
        )
        return [
            [
                Detection(tuple(map(float, box)), float(conf))
                for box, conf in zip(
                    r.boxes.xyxy.cpu().numpy(), r.boxes.conf.cpu().numpy(), strict=True
                )
            ]
            for r in results
        ]

    def _load(self, batch: int, frame_hw: tuple[int, int]) -> None:
        problem = self._load_engine(batch, frame_hw)
        if problem is not None:
            _log.warning("%s; using PyTorch, which is slower", problem)
            self.model = _yolo()(str(checked_weights()))

    def _load_engine(self, batch: int, frame_hw: tuple[int, int]) -> str | None:
        """Returns why there is no engine, or None when it is ready."""
        if tensorrt_version() is None:
            # Ultralytics would install the newest version, whose export needs too much memory.
            return "TensorRT is not installed"
        path = engine_path(self.image_size, batch, frame_hw)
        if path.exists():
            if (error := self._try_engine(path)) is None:
                return None
            _log.warning("the saved TensorRT engine does not load (%s)", error)
            path.unlink()
        _log.warning("building a TensorRT engine; this takes several minutes, once")
        try:
            export_engine(self.image_size, batch, frame_hw)
        except DetectorError:
            raise  # PyTorch needs the same weights
        except Exception as error:  # noqa: BLE001 - whatever it is, PyTorch still works
            return f"the TensorRT engine could not be built ({error})"
        if (error := self._try_engine(path)) is not None:
            path.unlink(missing_ok=True)
            return f"the new TensorRT engine does not load ({error})"
        return None

    def _try_engine(self, path: Path) -> Exception | None:
        yolo = _yolo()
        try:
            about = engine_metadata(path)
            imgsz, batch = list(about["imgsz"]), int(about["batch"])
            self.model = yolo(str(path), task="detect")
        except Exception as error:  # noqa: BLE001 - a stale or damaged engine is built again
            return error
        self.imgsz, self.engine_batch = imgsz, batch
        return None


class PersonDetector(YoloDetector):
    image_size = 1280
    finds = PERSON
    confidence = 0.3


class BallDetector(YoloDetector):
    """Gives everything that might be a ball; the path through the game decides which one is."""

    image_size = 1920  # a ball at the far side is 5 pixels wide
    finds = BALL
    confidence = 0.03
    most = 8
