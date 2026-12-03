import os
import sys
import tempfile
from pathlib import Path


PROGRAM_FILES = {
    "xdlwui": ("app.py", "templates", "static", "requirements.txt"),
    "snare": ("backend", "frontend", "requirements.txt"),
}


def replace_program(service, source, destination):
    files = (*PROGRAM_FILES[service], ".openwrt-revision")
    if destination.is_symlink():
        raise ValueError(f"Managed path must not be a symbolic link: {destination}")
    if not destination.exists():
        source.rename(destination)
        return

    stat = destination.stat()
    if not destination.is_dir() or stat.st_uid != os.geteuid() or stat.st_mode & 0o002:
        raise ValueError(f"Unexpected ownership or permissions at managed path: {destination}")
    with tempfile.TemporaryDirectory(prefix=".program-backup.", dir=source.parent) as name:
        backup = Path(name)
        replaced = []
        try:
            for item in files:
                old = destination / item
                previous = backup / item
                if old.exists() or old.is_symlink():
                    old.rename(previous)
                replaced.append(item)
                (source / item).rename(old)
        except BaseException:
            for item in reversed(replaced):
                previous = backup / item
                old = destination / item
                if old.exists() or old.is_symlink():
                    old.rename(source / item)
                if previous.exists() or previous.is_symlink():
                    previous.rename(old)
            raise


if __name__ == "__main__":
    service, source, destination = sys.argv[1:]
    replace_program(service, Path(source), Path(destination))
