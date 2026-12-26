"""The settings file of one game: everything that differs between games."""

import hashlib
import json
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator
from pydantic_core import PydanticCustomError

YD = 0.9144
FT = 0.3048

SnapLine = Literal["touchlines", "goal_lines", "halfway", "football_yards"]
# Field points the coach can mark: corners, halfway ends, centre spot and goal posts.
MarkName = Literal[
    "c_nl", "c_nr", "c_fl", "c_fr", "h_n", "h_f", "spot", "gl_n", "gl_f", "gr_n", "gr_f"
]
MARKS: dict[MarkName, str] = {
    "c_nl": "near left corner",
    "c_nr": "near right corner",
    "c_fl": "far left corner",
    "c_fr": "far right corner",
    "h_n": "near end of the halfway line",
    "h_f": "far end of the halfway line",
    "spot": "centre spot",
    "gl_n": "left goal, foot of the near post",
    "gl_f": "left goal, foot of the far post",
    "gr_n": "right goal, foot of the near post",
    "gr_f": "right goal, foot of the far post",
}
MARKS_HELP = (
    "Near is the side of the field where the camera stands and far is the other side. Left and "
    "right are as seen in the picture"
)
Means = Literal["us", "them", "us_gk", "them_gk", "official", "ignore"]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


def _plain_file_name(name: str) -> str:
    if not name.strip() or name in (".", "..") or any(c in name for c in "/\\:\0"):
        raise ValueError(f"must be a file name without a folder: {name!r}")
    return name


def _ordered(pair: tuple[float, float]) -> tuple[float, float]:
    if pair[0] > pair[1]:
        raise ValueError(f"range is backwards: {list(pair)}")
    return pair


def _free_id(id: str) -> str:
    if id.lower() in ("done", "error", "question"):
        # Not a ValueError, whose text the command line leaves out because it may quote a name.
        raise PydanticCustomError(
            "reserved_id",
            "may not be done, error or question: the pipeline keeps files of its own by these names",
        )
    return id


def _unique_ids(items: list) -> list:
    ids = [item.id for item in items]
    if len(set(ids)) != len(ids):
        raise ValueError("each id may appear once")
    return items


ShirtNumber = Annotated[int, Field(strict=True, ge=0, le=99)]
Hue = Annotated[int, Field(ge=0, le=179)]
Byte = Annotated[int, Field(ge=0, le=255)]
Seconds = Annotated[float, Field(ge=0)]
Size = Annotated[float, Field(gt=0)]


class TeamSettings(_Model):
    display_name: str
    numbers: list[ShirtNumber] = Field([], description="Shirt numbers; empty means unknown.")


class LineColour(_Model):
    """OpenCV HSV ranges, both ends included."""

    hue: Annotated[tuple[Hue, Hue], AfterValidator(_ordered)]
    sat: Annotated[tuple[Byte, Byte], AfterValidator(_ordered)]
    val: Annotated[tuple[Byte, Byte], AfterValidator(_ordered)]


class BoxSizes(_Model):
    """Painted shapes in metres. The defaults are the 9v9 RCL sizes."""

    penalty_w: Size = 36 * YD
    penalty_d: Size = 14 * YD
    goal_area_w: Size = 12 * YD
    goal_area_d: Size = 5 * YD
    circle_r: Size = 8 * YD
    goal_w: Size = 18.5 * FT


class Mark(_Model):
    """A position in pixels of panorama.jpg: x from its left edge, y down from its top."""

    x: float
    y: float


class FieldSettings(_Model):
    length_m: float = Field(ge=40, le=120)
    width_m: float = Field(ge=25, le=80)
    boxes: BoxSizes = BoxSizes()
    snap_lines: list[SnapLine] = Field(description="Painted lines the camera tracker can use.")
    line_colour: LineColour | None = Field(
        None, description="Colour of those lines; null means sample it from the picture."
    )
    marks: dict[MarkName, Mark] = Field(
        {},
        description="Field points marked on the panorama, at least 6; empty until the field is "
        f"marked. {MARKS_HELP}. {'; '.join(f'{name}: {text}' for name, text in MARKS.items())}.",
    )
    marks_panorama: str | None = Field(
        None,
        description="The `id` in panorama.json of the panorama the marks were made on. Marks "
        "without it, or with another one, are asked for again.",
    )

    @model_validator(mode="after")
    def _longer_than_wide(self):
        if self.length_m <= self.width_m:
            raise ValueError("length_m must be greater than width_m")
        return self


class ColourGroup(_Model):
    id: int = Field(ge=0)
    means: Means | None = Field(
        description="Who wears these colours; null means deliberately left unnamed."
    )
    active: list[Annotated[tuple[Seconds, Seconds], AfterValidator(_ordered)]] = Field(
        [], description="Times in seconds when this applies; empty means the whole game."
    )
    centre: list[float] | None = Field(
        None,
        description="The colours the group had when it was named, to offer the name again if the "
        "groups change. Written by `film answer`.",
    )


class HalfSettings(_Model):
    halftime_s: Seconds | None = Field(None, description="When half-time was; null if not known.")
    one_half: bool = Field(False, description="The recording shows one half only.")
    us_defends_first: Literal["left", "right"] | None = Field(
        None, description="The end we defend in the first half, as seen in the picture."
    )

    @model_validator(mode="after")
    def _one_half_has_no_half_time(self) -> Self:
        if self.one_half and self.halftime_s is not None:
            raise ValueError("one_half and halftime_s exclude each other")
        return self


class Clip(_Model):
    # Names the exported files.
    id: Annotated[str, AfterValidator(_free_id)] = Field(pattern=r"^[A-Za-z0-9_-]+$")
    label: str
    start_s: Seconds
    length_s: float = Field(gt=0)


class GameSettings(_Model):
    schema_version: Literal[1] = 1
    game_id: str = Field(pattern=r"^[a-z0-9-]+$")
    sources: list[Annotated[str, AfterValidator(_plain_file_name)]] = Field(
        min_length=1,
        description="Video file names inside the game folder, in playing order. If the recording "
        "time of every file is known and no two are equal, those times decide the order instead.",
    )
    players_on_field: int = Field(9, ge=1, le=11)
    us: TeamSettings
    them: TeamSettings
    field: FieldSettings | None = None
    groups: Annotated[list[ColourGroup], AfterValidator(_unique_ids)] = Field(
        [],
        description="What the coach said each colour group means. A group missing from this "
        "list is not answered yet; one present with a null meaning was deliberately left unnamed.",
    )
    group_splits: list[Annotated[int, Field(ge=0)]] = Field(
        [], description="Ids of colour groups the coach asked to split, in order."
    )
    groups_proposal: str | None = Field(
        None,
        description="The id of the colour groups the names in `groups` were given for. "
        "Answers without it, or for other groups, are asked for again.",
    )
    halves: HalfSettings = HalfSettings()
    clips: Annotated[list[Clip], AfterValidator(_unique_ids)] = []
    tuning: dict[str, float] = Field(
        {}, description="For experiments. No step reads any of it now."
    )


def json_schema() -> dict:
    return GameSettings.model_json_schema()


def section_hash(s: GameSettings, sections: list[str]) -> str:
    """SHA-256 of the named top-level settings, so a step reruns only when its own change."""
    unknown = set(sections) - set(GameSettings.model_fields)
    if unknown:
        raise ValueError(f"unknown settings section: {', '.join(sorted(unknown))}")
    data = s.model_dump(mode="json", include=set(sections))
    text = json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(text.encode()).hexdigest()
