"""Fail if pipeline code names a team, a venue or a path on one machine.

Usage: check_generic.py ROOT [ROOT ...]

The names of teams and venues are private too, so they are read, one per line, from
$GAME_FILM_DATA/_private/generic_terms.txt (default ~/game-film-data). Without that file only
paths are looked for.
"""

import os
import re
import sys
from pathlib import Path

from check_private import private_folder

PATHS = ("/mnt/c", "falcon-raw", "/home/")
SUFFIXES = {".py", ".sh"}
SKIPPED = {"tests", ".venv", "__pycache__", "node_modules"}


def _whole_word(term: str) -> str:
    # Underscores count as boundaries, so `yaks_kit` is still caught.
    # `apps/home/` is not a home directory, so path terms need the start boundary too.
    start = r"(?<![a-z0-9])"
    end = r"(?![a-z0-9])" if term[-1].isalnum() else ""
    return start + re.escape(term) + end


def private_terms() -> list[str]:
    try:
        text = (private_folder() / "generic_terms.txt").read_text(encoding="utf-8-sig")
    except FileNotFoundError:
        return []
    return [line.strip() for line in text.splitlines() if line.strip()]


def _files(root: Path):
    if root.is_file():
        yield root
        return
    for folder, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in SKIPPED)
        for name in sorted(names):
            if Path(name).suffix in SUFFIXES:
                yield Path(folder) / name


def scan(roots: list[Path]) -> list[tuple[Path, int, str]]:
    terms = [*PATHS, *private_terms()]
    pattern = re.compile("|".join(map(_whole_word, terms)), re.IGNORECASE)
    hits = []
    for root in roots:
        for path in _files(root):
            text = path.read_text(encoding="utf-8", errors="replace")
            for number, line in enumerate(text.splitlines(), 1):
                hits += [(path, number, m.group().lower()) for m in pattern.finditer(line)]
    return hits


def main(argv: list[str]) -> int:
    roots = [Path(arg) for arg in argv]
    missing = [root for root in roots if not root.exists()]
    if missing or not roots:
        print(f"check_generic: nothing to scan at {missing or 'no path given'}", file=sys.stderr)
        return 1
    if not private_terms():
        print(
            "check_generic: note: names of teams and venues were NOT checked: there is no list in "
            "$GAME_FILM_DATA/_private/generic_terms.txt (default ~/game-film-data)",
            file=sys.stderr,
        )
    hits = scan(roots)
    for path, number, term in hits:
        print(f"{path}:{number}: '{term}' is specific to one team or machine", file=sys.stderr)
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
