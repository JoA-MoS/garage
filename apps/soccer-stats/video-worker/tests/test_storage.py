import os
import subprocess
import sys

import pytest
from fakes import GAME

from video_worker.storage import GameBusy, LocalStorage, StorageError


def temp_file(storage, text="x"):
    path = storage.root.parent / "made-elsewhere.txt"
    path.write_text(text)
    return path


def dead_process() -> int:
    child = subprocess.Popen([sys.executable, "-c", ""])
    child.wait()
    return child.pid


def test_files_live_in_the_games_artifacts_folder(storage, tmp_path):
    assert storage.root == tmp_path / GAME / "artifacts"
    storage.put("a/out.txt", temp_file(storage))
    assert (tmp_path / GAME / "artifacts/a/out.txt").read_text() == "x"
    assert storage.path("a/out.txt").read_text() == "x"
    assert storage.exists("a/out.txt") and not storage.exists("a/other.txt")


def test_the_data_folder_has_a_default(monkeypatch, tmp_path):
    monkeypatch.delenv("GAME_FILM_DATA", raising=False)
    monkeypatch.setenv("HOME", str(tmp_path))
    assert LocalStorage.for_game("g").root == tmp_path / "game-film-data/g/artifacts"


def test_put_replaces_and_copies_across_disks(storage, monkeypatch):
    storage.put("a/out.txt", temp_file(storage, "old"))
    real = os.replace

    def replace(src, dst):
        if storage.root not in type(storage.root)(src).parents:
            raise OSError(18, "Invalid cross-device link")
        real(src, dst)

    monkeypatch.setattr(os, "replace", replace)
    storage.put("a/out.txt", temp_file(storage, "new"))
    assert storage.path("a/out.txt").read_text() == "new"
    assert os.listdir(storage.root / "a") == ["out.txt"]


@pytest.mark.parametrize("key", ["", "../x", "/x", "a/../../x", "a//b", ".tmp/x", "a\\b", "."])
def test_keys_cannot_leave_the_folder(storage, key):
    with pytest.raises(ValueError):
        storage.path(key)
    with pytest.raises(ValueError):
        storage.delete(key)


def test_links_are_never_followed_when_writing_or_deleting(storage):
    precious = storage.root.parent / "precious"
    precious.mkdir()
    (precious / "keep.txt").write_text("keep")
    storage.root.mkdir()
    (storage.root / "a").symlink_to(precious)
    with pytest.raises(StorageError):
        storage.put("a/keep.txt", temp_file(storage))
    with pytest.raises(StorageError):
        storage.delete("a/keep.txt")
    storage.delete("a")
    assert not storage.exists("a")
    assert (precious / "keep.txt").read_text() == "keep"


def test_files_reach_the_disk_before_the_next_one_is_stored(storage, monkeypatch):
    # Otherwise a power loss could keep done.json and lose the outputs it lists.
    log = []
    real_sync, real_replace = os.fsync, os.replace

    def fsync(fd):
        log.append(("sync", os.readlink(f"/proc/self/fd/{fd}")))
        real_sync(fd)

    def replace(src, dst):
        log.append(("replace", str(dst)))
        real_replace(src, dst)

    src = temp_file(storage)
    monkeypatch.setattr(os, "fsync", fsync)
    monkeypatch.setattr(os, "replace", replace)
    storage.put("a/out.txt", src)
    folder = storage.root / "a"
    assert log[:2] == [("sync", str(src)), ("replace", str(folder / "out.txt"))]
    assert set(log[2:]) == {("sync", str(folder)), ("sync", str(storage.root))}


def test_names_lists_what_a_step_has(storage):
    assert storage.names("a") == []
    storage.put("a/two.txt", temp_file(storage))
    storage.put("a/deep/one.txt", temp_file(storage))
    assert storage.names("a") == ["deep", "two.txt"]


def test_delete_takes_files_folders_and_missing_ones(storage):
    storage.put("a/one.txt", temp_file(storage))
    storage.put("a/deep/two.txt", temp_file(storage))
    storage.delete("a/one.txt")
    assert not storage.exists("a/one.txt")
    storage.delete("a")
    storage.delete("a")
    assert not storage.exists("a")


def test_workspace_removes_leftovers_and_cleans_up(storage):
    leftover = storage.root / ".tmp/run1/half.txt"
    leftover.parent.mkdir(parents=True)
    leftover.write_text("half")
    with storage.workspace() as folder:
        assert not leftover.exists()
        assert folder.is_dir() and storage.root in folder.parents
    assert not folder.exists()


def test_only_one_run_at_a_time_and_leftovers_stay_while_busy(storage):
    with storage.workspace() as folder:
        (folder / "half.txt").write_text("half")
        assert storage.busy() == os.getpid()
        with pytest.raises(GameBusy, match=str(os.getpid())), storage.workspace():
            pass
        assert (folder / "half.txt").exists()
    assert storage.busy() is None
    with storage.workspace():
        pass


@pytest.mark.parametrize("text", ["{dead}", "{dead} 123", "{me} 1", "", "rubbish"])
def test_lock_of_a_dead_run_is_cleared(storage, text):
    # "{me} 1": the number was reused by a process with another start time.
    storage.root.mkdir()
    lock = storage.root / "run.lock"
    lock.write_text(text.format(dead=dead_process(), me=os.getpid()))
    assert storage.busy() is None
    with storage.workspace():
        assert storage.busy() == os.getpid()


def test_lock_of_a_live_process_is_respected(storage):
    storage.root.mkdir()
    with subprocess.Popen([sys.executable, "-c", "input()"], stdin=subprocess.PIPE) as other:
        (storage.root / "run.lock").write_text(str(other.pid))
        with pytest.raises(GameBusy), storage.workspace():
            pass
        other.communicate(b"\n")


def test_a_game_without_a_folder_is_not_created(tmp_path):
    storage = LocalStorage(tmp_path / "no-such-game" / "artifacts")
    with pytest.raises(StorageError) as caught, storage.workspace():
        pass
    assert "no-such-game" not in str(caught.value)
    assert not (tmp_path / "no-such-game").exists()
