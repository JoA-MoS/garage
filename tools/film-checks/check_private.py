"""Keep footage, models, the data of games and roster names out of this public repository.

Usage: check_private.py --staged           what is about to be committed (the git hook)
       check_private.py --commits [A..B]   every commit after A up to B (CI)

Without A..B it takes $NX_BASE..$NX_HEAD, or else origin/main..HEAD. In CI there is no roster, so
--commits looks at the kind of file and at game data, not at names.

Standard library only, so the git hook can run it with the system python3.
Names come from the `name` column of $GAME_FILM_DATA/_private/roster*.csv
(default ~/game-film-data), less any word listed one per line in
_private/allowed_words.txt. With no roster there, names are not checked, and a note says so.
Names are searched for in the paths of new files and in added lines, except package checksums in
the root pnpm-lock.yaml. A name is never printed.
The video API's settings.schema.json may name a game's keys, only with content that somebody has read
and listed here by its fingerprint.
"""

import csv
import hashlib
import os
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath

BLOCKED_SUFFIXES = {
    *(".mp4", ".mov", ".mkv", ".m4v", ".avi", ".webm"),
    *(".parquet", ".npz", ".npy", ".pkl", ".engine", ".pt", ".onnx"),
}
# In the film projects a picture or a table is a real frame, a crop or labels.
FILM_PROJECTS = (
    "apps/soccer-stats/video-worker/",
    "libs/soccer-stats/film-core/",
    "libs/soccer-stats/film-vision/",
    "tools/film-checks/",
)
FILM_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".csv"}
# What the pipeline writes and no suffix above covers. A test compares this with its steps.
OUTPUT_NAMES = {
    *("video.json", "panorama.jpg", "panorama.json", "overlay.png", "fit.json", "check.jpg"),
    *("line_colour.json", "groups.json", "groups.jpg", "halves.json", "replay.json"),
    *("done.json", "error.txt", "question.json"),
}
# Of those, the names other apps use too. No picture is among them, and a game's own data is
# recognised by its keys, below.
COMMON_NAMES = {
    *("video.json", "overlay.png", "groups.json", "done.json", "error.txt", "question.json"),
    "settings.json",
}
# A key that only the settings of a game have, and one that only the files of its clips have.
GAME_KEYS = re.compile(rb'"(?:game_id|b_src)"\s*:')
# The JSON Schema of the settings names a game's keys and holds no game. It passes only with content
# that somebody has read: SHA-256 of the bytes in git. Before adding one, read the whole file and see
# that it is blank. Keep the older ones, for `--commits` looks at every commit of a range.
# What the step `replay` names after a number or a clip
TRACKING = re.compile(r"window-.*\.json\.gz|clip-.*\.json")
SETTINGS_SCHEMA = "apps/soccer-stats/video-api/settings.schema.json"
ACCEPTED_SCHEMAS = {
    "98a89e48e07dfbb3df83a8f8545a8078ea15b35e1bcedece440b844a3ef00518",
}
# A file named roster* is data, unless it is source code about rosters.
SOURCE_SUFFIXES = {".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".css"}
LETTERS = r"[^\W\d_]"
# A package's checksum: random letters, in which a short name turns up by chance.
CHECKSUM = re.compile(r"\bintegrity: sha512-[A-Za-z0-9+/]{86}==")


def blocked_paths(paths: list[str]) -> list[str]:
    def blocked(path: str) -> bool:
        name = PurePosixPath(path).name.lower()
        film = path.startswith(FILM_PROJECTS)
        if name in COMMON_NAMES and path.startswith(("apps/", "libs/")) and not film:
            return False
        suffix = PurePosixPath(name).suffix
        if suffix in BLOCKED_SUFFIXES or name in OUTPUT_NAMES or TRACKING.fullmatch(name):
            return True
        if film and suffix in FILM_SUFFIXES:
            return True
        if name == "settings.json":  # a game's, unless it is in the folder of a tool: .vscode
            return not PurePosixPath(path).parent.name.startswith(".")
        return name.startswith("roster") and suffix not in SOURCE_SUFFIXES

    return [path for path in paths if blocked(path)]


def _whole_words(names: set[str]) -> re.Pattern:
    words = "|".join(map(re.escape, sorted(names)))
    return re.compile(rf"(?<!{LETTERS})(?:{words})(?!{LETTERS})", re.IGNORECASE)


def _redact(path: str, names: set[str]) -> str:
    # Any occurrence, not only whole words: over-redacting is harmless.
    for name in sorted(names, key=len, reverse=True):
        path = re.sub(re.escape(name), "***", path, flags=re.IGNORECASE)
    return path


def name_hits(
    files: dict[str, str], names: set[str], new_paths: set[str] | None = None
) -> list[str]:
    """Names in the text, and in the paths of `new_paths` (default: every file)."""
    if not names:
        return []
    pattern = _whole_words(names)
    hits = []
    for path, text in files.items():
        shown = _redact(path, names)
        if (new_paths is None or path in new_paths) and pattern.search(path):
            hits.append(f"{shown}: path contains a roster name")
        hits += [
            f"{shown}:{number}: contains a roster name"
            for number, line in enumerate(text.splitlines(), 1)
            if pattern.search(line)
        ]
    return hits


def private_folder() -> Path:
    data = os.environ.get("GAME_FILM_DATA")
    return (Path(data) if data else Path.home() / "game-film-data") / "_private"


def allowed_words() -> set[str]:
    allowed = private_folder() / "allowed_words.txt"
    if not allowed.exists():
        return set()
    return {line.strip().lower() for line in allowed.read_text(encoding="utf-8-sig").splitlines()}


def roster_names() -> set[str]:
    names: set[str] = set()
    for roster in sorted(private_folder().glob("roster*.csv")):
        with roster.open(newline="", encoding="utf-8-sig") as handle:
            rows = csv.reader(handle)
            header = [column.strip().lower() for column in next(rows, [])]
            column = header.index("name")  # a roster without one stops the commit
            for row in rows:
                if len(row) > column:
                    words = re.findall(f"{LETTERS}{{3,}}", row[column])
                    names.update(word.lower() for word in words)
    return names


def _git(*args: str) -> bytes:
    return subprocess.run(["git", *args], check=True, capture_output=True).stdout


def _staged_paths(diff_filter: str) -> list[str]:
    """Paths from the repository root. A renamed or copied file counts as added."""
    listing = _git(
        "diff", "--cached", "--name-only", "--no-renames", f"--diff-filter={diff_filter}", "-z"
    )
    return [os.fsdecode(path) for path in listing.split(b"\0") if path]


def _added_line_numbers(path: str) -> set[int]:
    diff = _git(
        "--literal-pathspecs",
        "diff",
        "--cached",
        "--unified=0",
        "--inter-hunk-context=0",
        "--no-renames",
        "--text",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--",
        path,
    )
    numbers: set[int] = set()
    for start, count in re.findall(rb"^@@ -\S+ \+(\d+)(?:,(\d+))? @@", diff, re.MULTILINE):
        numbers.update(range(int(start), int(start) + int(count or 1)))
    return numbers


def _added_text(path: str) -> str:
    """The staged file with every line the commit does not add left blank."""
    data = _git("cat-file", "blob", f":{path}")
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        # git cannot count lines in UTF-16, so the whole file is searched.
        return data.decode("utf-16", errors="replace")
    if b"\0" in data:  # binary: random bytes would match short names
        return ""
    added = _added_line_numbers(path)
    # git ends a line at \n only; drop the other breaks so the numbers stay true.
    return "\n".join(
        " ".join(line.splitlines()) if number in added else ""
        for number, line in enumerate(data.decode("utf-8-sig", errors="replace").split("\n"), 1)
    )


def _without_checksums(path: str, text: str) -> str:
    """The text, less the package checksums if this is pnpm's lockfile. Lines keep their numbers."""
    return CHECKSUM.sub("", text) if path == "pnpm-lock.yaml" else text


def _holds_game(path: str, blob: str) -> bool:
    if not path.lower().endswith(".json"):
        return False
    data = _git("cat-file", "blob", blob)
    if path == SETTINGS_SCHEMA and hashlib.sha256(data).hexdigest() in ACCEPTED_SCHEMAS:
        return False
    return bool(GAME_KEYS.search(data))


def _game_hit(path: str, blob: str) -> str:
    hit = "holds the settings or the results of a game"
    if path != SETTINGS_SCHEMA:
        return hit
    return (
        f"{hit}. If this is a new version of the blank schema, read all of it, then add its "
        f"fingerprint (git show {blob} | sha256sum) to ACCEPTED_SCHEMAS in "
        "tools/film-checks/check_private.py"
    )


def check_commits(span: str) -> list[str]:
    """Look at each commit by itself: what a later one deletes still becomes public.

    Merges are left out, for they bring in what was checked before; what they change themselves is
    in the difference between the ends.
    """
    base, dots, head = span.partition("..")
    if not (base and dots and head):
        raise ValueError(span)
    _git("rev-parse", "--verify", f"{base}^{{commit}}")
    commits = _git("rev-list", "--no-merges", f"{base}..{head}").decode().split()
    listing = ("diff-tree", "-r", "--root", "--no-commit-id", "--name-only", "--no-renames")
    seen = {(commit, (commit,)) for commit in commits} | {(head, (base, head))}
    hits = set()
    for at, ends in seen:
        names = _git(*listing, "--diff-filter=d", "-z", *ends).split(b"\0")
        paths = [os.fsdecode(name) for name in names if name]
        short = _git("rev-parse", "--short", at).decode().strip()
        for path in blocked_paths(paths):
            hits.add(f"{path} (in {short}): this kind of file is never committed")
        for path in paths:
            if _holds_game(path, f"{at}:{path}"):
                hits.add(f"{path} (in {short}): {_game_hit(path, f'{short}:{path}')}")
    return sorted(hits)


def _default_span() -> str:
    return f"{os.environ.get('NX_BASE') or 'origin/main'}..{os.environ.get('NX_HEAD') or 'HEAD'}"


def check_staged() -> list[str]:
    names = roster_names() - allowed_words()  # first: $GAME_FILM_DATA may be relative
    # The paths git lists start at the top folder, but the ones it is given do not.
    os.chdir(os.fsdecode(_git("rev-parse", "--show-toplevel").removesuffix(b"\n")))
    paths = _staged_paths("d")
    hits = [
        f"{_redact(path, names)}: this kind of file is never committed"
        for path in blocked_paths(paths)
    ]
    hits += [
        f"{_redact(path, names)}: {_game_hit(path, f':{path}')}"
        for path in paths
        if _holds_game(path, f":{path}")
    ]
    if not names:
        print(
            "check_private: note: names of people were NOT checked: there is no roster with names "
            "in $GAME_FILM_DATA/_private/roster*.csv (default ~/game-film-data)",
            file=sys.stderr,
        )
    else:
        files = {path: _without_checksums(path, _added_text(path)) for path in paths}
        hits += name_hits(files, names, new_paths=set(_staged_paths("A")))
    return hits


def main(argv: list[str]) -> int:
    commits = argv[:1] == ["--commits"] and len(argv) <= 2
    if argv != ["--staged"] and not commits:
        print("usage: check_private.py --staged | --commits [A..B]", file=sys.stderr)
        return 2
    try:
        hits = (
            check_commits(argv[1] if argv[1:] else _default_span()) if commits else check_staged()
        )
    except Exception as error:  # noqa: BLE001 - fail closed; the message could quote a roster
        print(f"check_private: could not check ({type(error).__name__})", file=sys.stderr)
        return 1
    for hit in hits:
        print(f"check_private: {hit}", file=sys.stderr)
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
