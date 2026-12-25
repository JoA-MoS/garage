"""Column names and dtypes of the tables that pass between steps."""

# The prepared video, which every step after the first reads. Frame n is at n / FPS seconds.
FPS = 30
WIDTH, HEIGHT = 1920, 1080

# Every people box has an id, unique per game; ball candidates have none. Later tables join on
# it, so their results survive tracks being cut and joined again.
DET = "det"

SIDES = ("us", "them", "us_gk", "them_gk", "official", "uncertain", "none", "staff", "ball")
BALL_SOURCES = ("det", "interp", "carried")

_BOX = {"x1": "float64", "y1": "float64", "x2": "float64", "y2": "float64"}  # 1920x1080 pixels
_TIME = {"frame": "int64", "t": "float64"}  # t in seconds

PEOPLE = {
    DET: "int64",
    **_TIME,
    "track_id": "int64",
    **_BOX,
    "conf": "float64",
    "interpolated": "bool",
}
# One row per box whose shirt colour was read. Shirt (L, a, b) and socks (sL, sa, sb) are in OpenCV's
# 8-bit Lab. The shares of the shirt add up to 1: h0 is red, h1 orange and so on round the circle.
HUES = 8
SHARES = (*(f"h{i}" for i in range(HUES)), "dark", "light", "grey")
COLOURS = {
    DET: "int64",
    "frame": "int64",
    "track_id": "int64",
    **dict.fromkeys(("L", "a", "b", "sL", "sa", "sb"), "float64"),
    "sock_ok": "bool",
    **dict.fromkeys(SHARES, "float64"),
}
# X, Y are field metres from the centre spot: X to the right in the picture, Y away from the camera.
PLACED = {**PEOPLE, "X": "float64", "Y": "float64", "lost": "bool"}
# What the `teams` step makes: people with a side from colour alone. `track0` is the track before it
# was cut. `means` is what the shirt was taken for, "ignore" included, and null if unknown.
TEAMS = {**PEOPLE, "track0": "int64", "means": "str", "distance": "float64", "role": "str"}
# The same after the `halves` step, with places on the field; `role` is one of SIDES.
ROLES = {**TEAMS, "X": "float64", "Y": "float64", "lost": "bool"}
# Two rows per box whose shirt was read, a wide picture (crop 0) and a narrow one (crop 1): how
# likely each digit, or the end of the text, is at each of the first places.
DIGIT_POSITIONS, DIGIT_CLASSES = 3, 11
DIGIT_SCORES = tuple(f"p{i}" for i in range(DIGIT_POSITIONS * DIGIT_CLASSES))
DIGITS = {
    DET: "int64",
    "track_id": "int64",
    "crop": "int64",
    **dict.fromkeys(DIGIT_SCORES, "float16"),
}
# One row per box whose shirt was read; `side` is one of SIDES. `num` is the accepted number,
# null when no number was accepted.
READS = {DET: "int64", "side": "str", "text": "str", "conf": "float64", "num": "Int64"}
# Players and officials only. `track_id` is the best guess at one person, or one stretch for whoever
# is of no team. Where no number helps, only about 60% of the boxes are on the right person, so count
# nothing per player where `num` is null. `frag_id` is a stretch that was followed without a break.
# `num` is the shirt number to show, null where it is not known.
TRACKS = {**ROLES, "frag_id": "int64", "num": "Int64"}
BALL_CANDIDATES = {**_TIME, **_BOX, "conf": "float64"}
BALL_PATH = {**_TIME, "X": "float64", "Y": "float64", "src": "str"}  # src: one of BALL_SOURCES
