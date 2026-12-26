"""Where a game's files live. Keys look like "step/file"."""

import errno
import fcntl
import os
import shutil
import tempfile
from collections.abc import Iterator
from contextlib import AbstractContextManager, contextmanager
from pathlib import Path
from typing import Protocol, TextIO


class StorageError(Exception):
    pass


class GameBusy(StorageError):
    """Another run of the same game is in progress."""


class Storage(Protocol):
    def path(self, key: str) -> Path:
        """A local path to read the file from."""

    def put(self, key: str, src: Path) -> None:
        """Store a file under `key`, whole or not at all. `src` may be moved away.

        It is safely on disk before this returns, so files survive in the order they were put.
        """

    def exists(self, key: str) -> bool: ...

    def names(self, step_id: str) -> list[str]:
        """What is stored under a step, sorted: files, and folders such as "question"."""

    def delete(self, key: str) -> None:
        """Remove a file, or everything under a step. Nothing there is not an error."""

    def source(self, name: str) -> Path:
        """A local path to one of the game's own video files. Read only."""

    def workspace(self) -> AbstractContextManager[Path]:
        """Claim the game for one run and give it an empty folder for unfinished files."""


def data_folder() -> Path:
    return Path(os.environ.get("GAME_FILM_DATA") or "~/game-film-data").expanduser()


class LocalStorage:
    """Results in `<game folder>/artifacts`, the only place this writes to or deletes from."""

    def __init__(self, root: Path):
        self.root = Path(root)

    @classmethod
    def for_game(cls, game_id: str) -> "LocalStorage":
        return cls(data_folder() / game_id / "artifacts")

    def path(self, key: str) -> Path:
        parts = key.split("/")
        # Names with a leading dot are this class's own.
        if any(not part or part.startswith(".") or "\\" in part for part in parts):
            raise ValueError(f"not a storage key: {key!r}")
        return self.root.joinpath(*parts)

    def exists(self, key: str) -> bool:
        return self.path(key).exists()

    def names(self, step_id: str) -> list[str]:
        folder = self.path(step_id)
        return sorted(path.name for path in folder.iterdir()) if folder.is_dir() else []

    def source(self, name: str) -> Path:
        return self.root.parent / name

    def put(self, key: str, src: Path) -> None:
        target = self._writable(key)
        self._make_root()
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            _sync(src)
            os.replace(src, target)
        except OSError as error:
            if error.errno != errno.EXDEV:
                raise
            unfinished = self.root / ".tmp"
            unfinished.mkdir(exist_ok=True)
            with tempfile.TemporaryDirectory(dir=unfinished) as folder:
                copy = Path(folder) / "copy"
                shutil.copyfile(src, copy)
                _sync(copy)
                os.replace(copy, target)
        folder = target.parent
        while folder != self.root:
            _sync(folder)
            folder = folder.parent
        _sync(self.root)

    def delete(self, key: str) -> None:
        _remove(self._writable(key))

    def _writable(self, key: str) -> Path:
        path = self.path(key)
        if not path.parent.resolve().is_relative_to(self.root.resolve()):
            step_id = key.partition("/")[0]
            raise StorageError(f"the folder of '{step_id}' leads out of the artifacts folder")
        return path

    def _make_root(self) -> None:
        try:
            self.root.mkdir(exist_ok=True)
        except FileNotFoundError:
            # Not its name: a game id may hold a team name.
            raise StorageError("this game has no folder in the game film data folder") from None

    @contextmanager
    def workspace(self) -> Iterator[Path]:
        self._make_root()
        self._claim()
        unfinished = self.root / ".tmp"
        try:
            _remove(unfinished)  # left by a run that was killed
            unfinished.mkdir()
            yield Path(tempfile.mkdtemp(dir=unfinished))
        finally:
            shutil.rmtree(unfinished, ignore_errors=True)
            with _locked(self._lock) as lock:
                lock.truncate(0)

    # The lock file holds the owner's process id and start time, so a number that was given to a
    # newer process is not mistaken for it. It stays, empty, between runs. Reads /proc: Linux only.

    @property
    def _lock(self) -> Path:
        return self.root / "run.lock"

    def busy(self) -> int | None:
        """The process that is running this game now."""
        try:
            return _live_owner(self._lock.read_text())
        except FileNotFoundError:
            return None

    def _claim(self) -> None:
        with _locked(self._lock) as lock:
            owner = _live_owner(lock.read())
            if owner is not None:
                raise GameBusy(f"another run of this game is in progress (process {owner})")
            lock.truncate(0)
            lock.write(f"{os.getpid()} {_start_time(os.getpid())}")


@contextmanager
def _locked(path: Path) -> Iterator[TextIO]:
    """Open the file while no other process looks at it."""
    with path.open("a+") as file:
        fcntl.flock(file, fcntl.LOCK_EX)
        try:
            file.seek(0)
            yield file
            file.flush()
        finally:
            fcntl.flock(file, fcntl.LOCK_UN)


def _live_owner(text: str) -> int | None:
    pid, _, started = text.strip().partition(" ")
    if not pid.isdecimal():
        return None
    now = _start_time(int(pid))
    return int(pid) if now is not None and started in ("", now) else None


def _start_time(pid: int) -> str | None:
    """When the process started, in clock ticks since boot. None if it is not running."""
    try:
        text = Path(f"/proc/{pid}/stat").read_text()
    except (FileNotFoundError, ProcessLookupError):
        return None
    fields = text.rpartition(")")[2].split()  # the name before it may hold spaces
    return None if fields[0] in "ZX" else fields[19]


def _sync(path: Path) -> None:
    """Wait until a file's content, or a folder's list of names, is on the disk."""
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def _remove(path: Path) -> None:
    """Remove a file, a link itself, or a folder."""
    if path.is_dir() and not path.is_symlink():
        shutil.rmtree(path)
    else:
        path.unlink(missing_ok=True)
