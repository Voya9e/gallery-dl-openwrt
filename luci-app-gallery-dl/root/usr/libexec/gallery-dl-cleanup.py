import json
import os
import re
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path


def listens_on(pid, address, port):
    endpoint = f"{socket.inet_aton(address)[::-1].hex().upper()}:{int(port):04X}"
    listeners = {
        f"socket:[{fields[9]}]"
        for line in Path("/proc/net/tcp").read_text().splitlines()[1:]
        if (fields := line.split())[1] == endpoint and fields[3] == "0A"
    }
    for fd in Path(f"/proc/{pid}/fd").iterdir():
        try:
            if os.readlink(fd) in listeners:
                return True
        except FileNotFoundError:
            continue
    return False


def webuis_ready(expected):
    result = subprocess.check_output(
        ["ubus", "call", "service", "list", '{"name":"gallery-dl-webui"}'],
        timeout=3,
    )
    instances = json.loads(result).get("gallery-dl-webui", {}).get("instances", {})
    for name, python in expected.items():
        instance = instances.get(name, {})
        pid = instance.get("pid")
        if not instance.get("running") or not isinstance(pid, int) or pid <= 0:
            return False
        cmdline = Path(f"/proc/{pid}/cmdline")
        command = list(map(os.fsdecode, cmdline.read_bytes().split(b"\0")[:-1]))
        if len(command) != 9 or command[:5] != [
            python, "-B", "-I", "/usr/libexec/gallery-dl-webui.py", name,
        ]:
            return False
        if not listens_on(pid, command[6], command[7]):
            return False
    return True


def wait_for_webuis(expected):
    if not expected:
        return False
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        try:
            if webuis_ready(expected):
                return True
        except (OSError, subprocess.SubprocessError, ValueError):
            pass
        time.sleep(1)
    return False


def process_references(paths):
    references = set()

    def check(value):
        for path, encoded in paths.items():
            if encoded in value:
                references.add(path)

    for process in Path("/proc").iterdir():
        if not process.name.isdecimal() or int(process.name) == os.getpid():
            continue
        try:
            for name in ("cmdline", "environ", "maps"):
                check((process / name).read_bytes())
            for link in [process / "cwd", process / "exe", *(process / "fd").iterdir()]:
                try:
                    check(os.fsencode(os.readlink(link)))
                except FileNotFoundError:
                    continue
        except (FileNotFoundError, ProcessLookupError):
            continue
    return references


def cleanup(home, xdl_python, snare_python, configured_paths):
    home = home.resolve(strict=True)
    public = home / "venv"
    active = public.resolve(strict=True)
    previous_file = active / ".gallery-dl-previous-venv"
    if active.parent != home or not previous_file.is_file():
        return

    previous = previous_file.read_text().strip()
    if previous and not re.fullmatch(r"\.venv\.[A-Za-z0-9]{6}", previous):
        return
    protected = {active, (home / previous).resolve()}
    protected.update(Path(path).resolve() for path in configured_paths if path)
    expected = {
        name: python for name, python in (("xdlwui", xdl_python), ("snare", snare_python))
        if python
    }
    protected.update(Path(python).parent.parent for python in expected.values())
    candidates = []
    for path in home.glob(".venv.*"):
        if (
            not re.fullmatch(r"\.venv\.[A-Za-z0-9]{6}", path.name)
            or path.is_symlink()
            or not path.is_dir()
            or path.stat().st_uid != 0
            or not (path / "pyvenv.cfg").is_file()
            or not (path / ".gallery-dl-revision").is_file()
            or (path / ".gallery-dl-revision").is_symlink()
            or (path / ".gallery-dl-revision").stat().st_uid != 0
            or any(reference.is_relative_to(path) for reference in protected)
        ):
            continue
        candidates.append(path)

    if not candidates:
        return
    if not wait_for_webuis(expected):
        print("Keeping old Python environments: Web UIs are not ready", file=sys.stderr)
        return
    mounts = {
        Path(os.fsdecode(re.sub(rb"\\([0-7]{3})", lambda m: bytes([int(m[1], 8)]), fields[4])))
        for line in Path("/proc/self/mountinfo").read_bytes().splitlines()
        if (fields := line.split())
    }
    paths = {path: os.fsencode(path) for path in [public, *candidates]}
    references = process_references(paths)
    if public in references:
        return
    for path in candidates:
        if (
            path not in references
            and not any(mount.is_relative_to(path) for mount in mounts)
            and public.resolve(strict=True) == active
        ):
            shutil.rmtree(path)
            print(f"Removed old managed Python environment: {path}")


if __name__ == "__main__":
    home, xdl_python, snare_python, *configured_paths = sys.argv[1:]
    try:
        cleanup(Path(home), xdl_python, snare_python, configured_paths)
    except (OSError, RuntimeError, ValueError) as exc:
        sys.exit(f"Could not clean up old Python environments: {exc}")
