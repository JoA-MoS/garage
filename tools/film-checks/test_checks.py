import json
import subprocess
import sys
from pathlib import Path

import pytest

import check_generic
import check_private

HERE = Path(__file__).parent


@pytest.fixture(autouse=True)
def private_terms(tmp_path_factory, monkeypatch):
    """The list of made-up team names that `check_generic` finds on this machine."""
    data = tmp_path_factory.mktemp("data")
    (data / "_private").mkdir()
    (data / "_private" / "generic_terms.txt").write_text("Yaks\nstu\n\n", encoding="utf-8-sig")
    monkeypatch.setenv("GAME_FILM_DATA", str(data))
    return data / "_private" / "generic_terms.txt"


def test_generic_flags_team_name(tmp_path):
    (tmp_path / "a.py").write_text('opponent = "Yaks"\n')
    assert check_generic.scan([tmp_path]) == [(tmp_path / "a.py", 1, "yaks")]


def test_generic_says_when_it_has_no_list_of_teams(tmp_path, private_terms, capsys):
    (tmp_path / "a.py").write_text('opponent = "Yaks"\n')
    private_terms.unlink()
    assert check_generic.main([str(tmp_path)]) == 0
    assert "NOT checked" in capsys.readouterr().err
    (tmp_path / "a.py").write_text('folder = "/home/me"\n')
    assert check_generic.main([str(tmp_path)]) == 1


def test_generic_ignores_words_that_contain_a_term(tmp_path):
    (tmp_path / "a.py").write_text("stub = study = 1\n")
    assert check_generic.scan([tmp_path]) == []


def test_generic_flags_machine_paths_and_identifiers_in_sh(tmp_path):
    (tmp_path / "run.sh").write_text(
        "cd /home/me/x\nls /mnt/c\n./yaks_kit /mnt/cache apps/home/x\n"
    )
    assert [(line, term) for _, line, term in check_generic.scan([tmp_path])] == [
        (1, "/home/"),
        (2, "/mnt/c"),
        (3, "yaks"),
    ]


def test_generic_skips_tests_and_virtualenvs(tmp_path):
    for folder in ("tests", ".venv"):
        (tmp_path / folder).mkdir()
        (tmp_path / folder / "a.py").write_text('"yaks"\n')
    assert check_generic.scan([tmp_path]) == []


def test_generic_exit_code(tmp_path):
    (tmp_path / "a.py").write_text('"yaks"\n')
    assert check_generic.main([str(tmp_path)]) == 1
    (tmp_path / "a.py").write_text("x = 1\n")
    assert check_generic.main([str(tmp_path)]) == 0
    assert check_generic.main([str(tmp_path / "missing")]) == 1


def test_private_blocks_data_files():
    assert check_private.blocked_paths(
        ["a/x.parquet", "b/clip.MP4", "roster_2026.csv", "ok.py"]
    ) == ["a/x.parquet", "b/clip.MP4", "roster_2026.csv"]


def test_private_blocks_roster_by_file_name_in_any_folder():
    assert check_private.blocked_paths(["a/b/Roster.json", "rosters.py.d/ok.py"]) == [
        "a/b/Roster.json"
    ]


@pytest.mark.parametrize("suffix", [".mkv", ".M4V", ".avi", ".webm", ".npy", ".pkl"])
def test_private_blocks_other_footage_and_arrays(suffix):
    assert check_private.blocked_paths([f"a/x{suffix}"]) == [f"a/x{suffix}"]


def test_private_blocks_pictures_and_tables_in_the_film_projects_only():
    film = [
        "apps/soccer-stats/video-worker/tests/crop.PNG",
        "libs/soccer-stats/film-core/marks.csv",
        "libs/soccer-stats/film-vision/a/frame.jpeg",
        "tools/film-checks/shirt.webp",
    ]
    others = ["apps/soccer-stats/ui/public/icons/icon-180.png", "libs/other/prices.csv"]
    assert check_private.blocked_paths(film + others) == film


def test_private_blocks_what_the_pipeline_writes_anywhere():
    paths = ["docs/groups.jpg", "Panorama.jpg", "a/b/done.json", "x/error.txt", "question.json"]
    assert check_private.blocked_paths(paths) == paths


def test_private_leaves_common_names_to_the_other_apps():
    names = ["i18n/settings.json", "groups.json", "video.json", "public/overlay.png"]
    others = [f"{folder}/x/{name}" for folder in ("apps", "libs") for name in names]
    assert check_private.blocked_paths(others) == []
    film = [f"libs/soccer-stats/film-core/{name}" for name in names]
    assert check_private.blocked_paths(film) == film
    pictures = ["apps/x/groups.jpg", "libs/x/panorama.jpg", "apps/x/check.jpg"]
    assert check_private.blocked_paths(pictures) == pictures


def test_private_blocks_the_settings_of_a_game_but_not_those_of_tools():
    ok = [".vscode/settings.json", ".claude/settings.json", "app/settings.ts"]
    assert check_private.blocked_paths([*ok, "settings.json", "games/a/settings.json"]) == [
        "settings.json",
        "games/a/settings.json",
    ]


def test_private_blocks_nothing_that_is_tracked():
    listing = subprocess.run(
        ["git", "ls-files", "-z"], cwd=HERE.parents[1], check=True, capture_output=True, text=True
    )
    assert check_private.blocked_paths(listing.stdout.split("\0")) == []


def test_private_reports_location_not_the_name():
    msg = check_private.name_hits({"notes.md": "Zebediah scored"}, names={"zebediah"})
    assert msg == ["notes.md:1: contains a roster name"]


def test_private_redacts_a_name_in_a_path():
    msg = check_private.name_hits({"clips/zebediah_goal.md": "ok\n"}, names={"zebediah"})
    assert msg == ["clips/***_goal.md: path contains a roster name"]


# The staged check, run the way the hook runs it: system python, a real git index.


def repo(tmp_path, files):
    root = tmp_path / "repo"
    root.mkdir()
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    for path, text in files.items():
        target = root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)
    subprocess.run(["git", "add", "-f", "-A"], cwd=root, check=True)
    return root


def roster(tmp_path, text="number,name\n7,Zebediah Quill\n"):
    folder = tmp_path / "data" / "_private"
    folder.mkdir(parents=True)
    (folder / "roster_x.csv").write_text(text, encoding="utf-8-sig")
    return tmp_path / "data"


def staged(root, data, cwd=None):
    return subprocess.run(
        [sys.executable, "-I", str(HERE / "check_private.py"), "--staged"],
        check=False,
        cwd=cwd or root,
        env={"PATH": "/usr/bin:/bin", "GAME_FILM_DATA": str(data)},
        capture_output=True,
        text=True,
    )


def test_staged_passes_a_clean_commit(tmp_path):
    result = staged(repo(tmp_path, {"a.py": "x = 1\n"}), roster(tmp_path))
    assert (result.returncode, result.stdout, result.stderr) == (0, "", "")


def test_staged_blocks_data_file_without_a_roster_folder(tmp_path):
    result = staged(repo(tmp_path, {"a/x.npz": "1", "n.md": "Zebediah\n"}), tmp_path / "none")
    assert result.returncode == 1
    assert "a/x.npz" in result.stderr
    assert "n.md" not in result.stderr


@pytest.mark.parametrize("text", [None, "number,name\n7,\n"])
def test_staged_says_when_there_are_no_names_to_look_for(tmp_path, text):
    data = tmp_path / "none" if text is None else roster(tmp_path, text)
    result = staged(repo(tmp_path, {"n.md": "Zebediah\n"}), data)
    assert result.returncode == 0
    assert "NOT checked" in result.stderr
    assert "$GAME_FILM_DATA/_private/roster*.csv" in result.stderr


@pytest.mark.parametrize("text", ['{"game_id": "x"}', '{"b": [],\n "b_src" : []}'])
def test_staged_blocks_settings_and_results_under_any_name(tmp_path, text):
    files = {"a/first.json": text, "a/other.json": '{"game": 1}', "a.py": 'x = {"game_id": 1}\n'}
    result = staged(repo(tmp_path, files), roster(tmp_path))
    assert result.returncode == 1
    assert result.stderr == (
        "check_private: a/first.json: holds the settings or the results of a game\n"
    )


def test_staged_reads_the_index_and_never_prints_the_name(tmp_path):
    root = repo(tmp_path, {"n.md": "hi\nquill's pass\n"})
    (root / "n.md").write_text("clean now\n")
    result = staged(root, roster(tmp_path))
    assert result.returncode == 1
    assert "n.md:2: contains a roster name" in result.stderr
    assert "quill" not in (result.stdout + result.stderr).lower()


def test_staged_redacts_a_name_in_a_blocked_path(tmp_path):
    result = staged(repo(tmp_path, {"zebediah.mp4": "1"}), roster(tmp_path))
    assert result.returncode == 1
    assert "***.mp4" in result.stderr
    assert "zebediah" not in (result.stdout + result.stderr).lower()


@pytest.mark.parametrize("text", ["number,player\n7,Zebediah\n", ""])
def test_staged_fails_closed_on_a_roster_without_a_name_column(tmp_path, text):
    result = staged(repo(tmp_path, {"a.py": "x = 1\n"}), roster(tmp_path, text))
    assert result.returncode == 1
    assert "zebediah" not in (result.stdout + result.stderr).lower()


def test_staged_fails_closed_outside_a_repository(tmp_path):
    assert staged(tmp_path, tmp_path / "none").returncode == 1


@pytest.mark.parametrize("suffix", [".py", ".ts", ".TSX", ".js", ".jsx", ".mjs", ".css"])
def test_private_allows_source_files_named_roster(suffix):
    assert check_private.blocked_paths([f"ui/roster.view{suffix}"]) == []


def test_private_still_blocks_roster_data_and_blocked_suffixes():
    paths = ["a/roster.json", "roster", "roster.ts.csv", "roster.py.npz"]
    assert check_private.blocked_paths(paths) == paths


def change(tmp_path, before, after, path="n.md"):
    """A repo with `before` committed and `after` staged."""
    root = repo(tmp_path, {path: before})
    identity = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"]
    subprocess.run(["git", *identity, "commit", "-q", "-m", "x"], cwd=root, check=True)
    (root / path).write_bytes(after.encode())
    subprocess.run(["git", "add", "-A"], cwd=root, check=True)
    return root


def commit(root, files=(), gone=(), message="x"):
    for path, text in dict(files).items():
        (root / path).write_text(text)
    for path in gone:
        (root / path).unlink()
    identity = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"]
    subprocess.run(["git", "add", "-f", "-A"], cwd=root, check=True)
    subprocess.run(["git", *identity, "commit", "-q", "-m", message], cwd=root, check=True)
    head = ["git", "rev-parse", "HEAD"]
    return subprocess.run(head, cwd=root, check=True, capture_output=True, text=True).stdout.strip()


def commits(root, *span, **env):
    return subprocess.run(
        [sys.executable, "-I", str(HERE / "check_private.py"), "--commits", *span],
        check=False,
        cwd=root,
        env={"PATH": "/usr/bin:/bin", **env},
        capture_output=True,
        text=True,
    )


def test_commits_finds_a_file_that_a_later_commit_deletes(tmp_path):
    root = repo(tmp_path, {"a.npz": "older than the range"})
    base = commit(root)
    commit(root, {"clip.mp4": "1", "game.json": '{"game_id": "x"}'})
    head = commit(root, {"b.py": "x = 1\n"}, gone=["clip.mp4", "game.json"])
    result = commits(root, f"{base}..{head}")
    assert result.returncode == 1
    assert "clip.mp4 (in " in result.stderr and "game.json (in " in result.stderr
    assert "a.npz" not in result.stderr
    assert commits(root, NX_BASE=base, NX_HEAD=head).stderr == result.stderr


def test_commits_passes_clean_commits(tmp_path):
    root = repo(tmp_path, {"a.py": "x = 1\n"})
    base = commit(root)
    commit(root, {"b.json": '{"a": 1}'})
    result = commits(root, f"{base}..HEAD")
    assert (result.returncode, result.stderr) == (0, "")


@pytest.mark.parametrize("span", ["nothing..HEAD", "HEAD", "..HEAD"])
def test_commits_fails_closed_on_a_range_it_cannot_read(tmp_path, span):
    root = repo(tmp_path, {"a.py": "x = 1\n"})
    commit(root)
    assert commits(root, span).returncode == 1


def output(result):
    return (result.stdout + result.stderr).lower()


def test_staged_ignores_a_name_on_an_unchanged_line(tmp_path):
    root = change(tmp_path, "a\nZebediah\nb\n", "a\nZebediah\nb\nmore\n")
    result = staged(root, roster(tmp_path))
    assert (result.returncode, output(result)) == (0, "")


def test_staged_ignores_a_removed_name(tmp_path):
    root = change(tmp_path, "a\nZebediah\n", "a\n")
    assert staged(root, roster(tmp_path)).returncode == 0


def test_staged_reports_only_added_lines_with_new_file_numbers(tmp_path):
    before = "a\nZebediah\nb\n"
    after = "top\na\nZebediah\nb\nQuill again\n"
    result = staged(change(tmp_path, before, after), roster(tmp_path))
    assert result.returncode == 1
    assert result.stderr == "check_private: n.md:5: contains a roster name\n"
    assert "zebediah" not in output(result) and "quill" not in output(result)


def test_staged_counts_lines_as_git_does(tmp_path):
    result = staged(change(tmp_path, "a\n", "a\nx\x0cy\r\nZebediah\n"), roster(tmp_path))
    assert result.stderr == "check_private: n.md:3: contains a roster name\n"


def test_staged_reads_utf16_files(tmp_path):
    root = repo(tmp_path, {"a.py": "x = 1\n"})
    (root / "n.txt").write_text("hi\nZebediah\n", encoding="utf-16")
    subprocess.run(["git", "add", "-A"], cwd=root, check=True)
    result = staged(root, roster(tmp_path))
    assert result.stderr == "check_private: n.txt:2: contains a roster name\n"


def test_staged_ignores_a_name_in_the_path_of_a_changed_file(tmp_path):
    root = change(tmp_path, "a\n", "b\n", path="zebediah.md")
    result = staged(root, roster(tmp_path))
    assert (result.returncode, output(result)) == (0, "")


def test_staged_checks_the_text_of_a_changed_file_with_a_name_in_its_path(tmp_path):
    root = change(tmp_path, "a\n", "a\nQuill\n", path="zebediah.md")
    result = staged(root, roster(tmp_path))
    assert result.stderr == "check_private: ***.md:2: contains a roster name\n"


@pytest.mark.parametrize("keep_old", [False, True])
def test_staged_checks_the_path_of_a_renamed_or_copied_file(tmp_path, keep_old):
    root = change(tmp_path, "a\nb\nc\n", "a\nb\nc\n")
    (root / "zebediah.md").write_bytes((root / "n.md").read_bytes())
    if not keep_old:
        (root / "n.md").unlink()
    subprocess.run(["git", "add", "-A"], cwd=root, check=True)
    result = staged(root, roster(tmp_path))
    assert result.stderr == "check_private: ***.md: path contains a roster name\n"


@pytest.mark.parametrize("path", ["n.md", "sub/n.md", "other/n.md"])
def test_staged_works_from_a_subdirectory(tmp_path, path):
    root = repo(tmp_path, {"sub/a.py": "x = 1\n", path: "hi\nZebediah\n"})
    result = staged(root, roster(tmp_path), cwd=root / "sub")
    assert result.returncode == 1
    assert result.stderr == f"check_private: {path}:2: contains a roster name\n"


def checksum(name):
    return f"        integrity: sha512-{name}+{'x' * (85 - len(name))}==,\n"


def test_staged_ignores_a_name_in_a_package_checksum(tmp_path):
    as_pnpm_writes_it = f"    resolution: {{{checksum('Zebediah').strip(' ,\n')}}}\n"
    lock = checksum("Zebediah") + as_pnpm_writes_it
    result = staged(repo(tmp_path, {"pnpm-lock.yaml": lock}), roster(tmp_path))
    assert result.returncode == 0, output(result)


@pytest.mark.parametrize(
    ("path", "line"),
    [
        ("pnpm-lock.yaml", "  zebediah@1.0.0:\n"),
        ("pnpm-lock.yaml", "        integrity: sha512-Zebediah\n"),
        ("pnpm-lock.yaml", checksum("x").rstrip() + " # Zebediah\n"),
        ("notes.yaml", checksum("Zebediah")),
        ("docs/pnpm-lock.yaml", checksum("Zebediah")),
    ],
)
def test_staged_still_finds_a_name_beside_or_unlike_a_checksum(tmp_path, path, line):
    text = checksum("x") + line
    result = staged(repo(tmp_path, {path: text}), roster(tmp_path))
    assert result.returncode == 1
    assert f"{path}:2: contains a roster name" in output(result)


def test_staged_skips_allowed_words(tmp_path):
    data = roster(tmp_path)
    (data / "_private" / "allowed_words.txt").write_text("QUILL\n\n", encoding="utf-8-sig")
    result = staged(repo(tmp_path, {"n.md": "a quill pen\nZebediah\n"}), data)
    assert result.stderr == "check_private: n.md:2: contains a roster name\n"


# The hook's own lines, run as husky runs them (`sh -e`).


def hook(root, path="/usr/bin:/bin"):
    lines = (HERE.parents[1] / ".husky" / "pre-commit").read_text().splitlines()
    ours = lines[next(i for i, line in enumerate(lines) if "lint-staged" in line) + 1 :]
    return subprocess.run(
        ["/bin/sh", "-e", "-c", "\n".join(ours)],
        check=False,
        cwd=root,
        env={"PATH": path, "GAME_FILM_DATA": str(root / "none")},
        capture_output=True,
        text=True,
    )


def test_hook_lets_a_branch_without_the_script_commit(tmp_path):
    assert hook(repo(tmp_path, {"a.py": "x = 1\n"})).returncode == 0


def test_hook_fails_closed_when_the_script_exists(tmp_path):
    script = (HERE / "check_private.py").read_text()
    root = repo(tmp_path, {"tools/film-checks/check_private.py": script, "a.npz": "1"})
    result = hook(root)
    assert result.returncode != 0
    assert "a.npz" in result.stderr


def test_hook_says_what_to_do_without_python(tmp_path):
    root = repo(tmp_path, {"tools/film-checks/check_private.py": ""})
    result = hook(root, path=str(tmp_path / "empty"))
    assert result.returncode == 1
    assert "python3" in result.stderr and "install" in result.stderr


# The one exception: the settings schema names a game's keys and holds no game.

SCHEMA_PATH = "apps/soccer-stats/video-api/settings.schema.json"
# The committed file itself: a changed schema without a new fingerprint fails here.
SCHEMA = (HERE.parents[1] / SCHEMA_PATH).read_text()
HOLDS_GAME = "holds the settings or the results of a game"
TEAM = {"display_name": "Yaks", "numbers": [7, 9]}


def checked(mode, tmp_path, files):
    """The files, as what is about to be committed or as the last commit."""
    if mode == "--staged":
        return staged(repo(tmp_path, files), tmp_path / "none")
    root = repo(tmp_path, {"a.py": "x = 1\n"})
    base = commit(root)
    for path in files:
        (root / path).parent.mkdir(parents=True, exist_ok=True)
    commit(root, files)
    return commits(root, f"{base}..HEAD")


def with_property(name, **added):
    """The schema, with something written into one of its properties."""
    schema = json.loads(SCHEMA)
    schema["properties"][name] |= added
    return json.dumps(schema, indent=2)


MODES = pytest.mark.parametrize("mode", ["--staged", "--commits"])


@MODES
def test_the_committed_settings_schema_passes(mode, tmp_path):
    result = checked(mode, tmp_path, {SCHEMA_PATH: SCHEMA})
    assert result.returncode == 0, result.stderr


@MODES
@pytest.mark.parametrize(
    "text",
    [
        with_property("game_id", default="made-up-game"),
        with_property("game_id", const="made-up-game"),
        json.dumps(
            json.loads(SCHEMA)
            | {"properties": {"game_id": {}, "us": TEAM, "sources": ["yaks.mp4"]}}
        ),
        with_property("us", default=TEAM),
        json.dumps(json.loads(SCHEMA) | {"title": {"us": TEAM}}),
        json.dumps(
            {
                "properties": {
                    "game_id": {"x": "made-up-game"},
                    "sources": ["a.mp4"],
                    "us": {"display_name": "Yaks"},
                }
            }
        ),
        SCHEMA + "\n",
    ],
    ids=["default", "const", "values", "team default", "title", "document", "one byte"],
)
def test_other_content_at_the_schema_path_is_refused(mode, tmp_path, text):
    result = checked(mode, tmp_path, {SCHEMA_PATH: text})
    assert result.returncode == 1
    assert SCHEMA_PATH in result.stderr and HOLDS_GAME in result.stderr
    # It says how a new version gets accepted, and quotes nothing of the file.
    assert "ACCEPTED_SCHEMAS" in result.stderr and "sha256sum" in result.stderr
    assert "yaks" not in output(result) and "made-up-game" not in output(result)


@MODES
@pytest.mark.parametrize(
    "path",
    [
        "settings.schema.json",
        "apps/soccer-stats/video-api/other.schema.json",
        f"libs/{SCHEMA_PATH}",
        SCHEMA_PATH.replace("video-api", "Video-API"),
    ],
)
def test_the_settings_schema_is_refused_anywhere_else(mode, tmp_path, path):
    result = checked(mode, tmp_path, {path: SCHEMA})
    assert result.returncode == 1
    assert path in result.stderr and HOLDS_GAME in result.stderr
    assert "ACCEPTED_SCHEMAS" not in result.stderr


def test_staged_finds_a_name_in_the_settings_schema(tmp_path):
    # A word the schema holds, as if it were somebody's name.
    data = roster(tmp_path, "number,name\n7,Shirt Quill\n")
    result = staged(repo(tmp_path, {SCHEMA_PATH: SCHEMA}), data)
    assert result.returncode == 1
    assert f"{SCHEMA_PATH}:" in result.stderr and "contains a roster name" in result.stderr
    assert HOLDS_GAME not in result.stderr
