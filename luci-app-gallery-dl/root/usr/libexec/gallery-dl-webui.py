import importlib.util
import json
import os
import pwd
import re
import sys
import time
from pathlib import Path


def configured_directory(value, *protected_paths):
    path = Path(value)
    if not path.is_absolute():
        raise ValueError(f"Download directory must be absolute: {value}")
    path = path.resolve()
    for protected in protected_paths:
        protected = protected.resolve()
        if path.is_relative_to(protected) or protected.is_relative_to(path):
            raise ValueError(f"Download directory overlaps service data: {path}")
    if not path.is_dir() or not os.access(path, os.R_OK | os.W_OK | os.X_OK):
        raise ValueError(f"Download directory must exist and be readable and writable: {path}")
    return path


def mounted_directories():
    def unescape(value):
        return re.sub(r"\\([0-7]{3})", lambda m: chr(int(m[1], 8)), value)
    with open("/proc/self/mountinfo") as mounts:
        return [Path(unescape(line.split()[4])) for line in mounts]


def download_mount(value):
    path = Path(value).resolve()
    mounts = mounted_directories()
    covering = [m for m in mounts if path.is_relative_to(m)]
    mount = max(covering, key=lambda m: len(m.parts), default=Path("/"))
    # Existing settings may predate mount metadata. Do not use an unmounted
    # /mnt or /media directory on the overlay while its disk is absent.
    if len(path.parts) >= 3 and path.parts[1] in ("mnt", "media"):
        expected = Path(*path.parts[:3])
        if len(expected.parts) > len(mount.parts):
            return expected
    return mount


def directory_problem(value, mount):
    if Path(mount) not in mounted_directories():
        return f"Waiting for disk mount: {mount}"
    if not Path(value).is_dir():
        return f"Download directory does not exist: {value}"
    if not os.access(value, os.R_OK | os.W_OK | os.X_OK):
        return f"Download directory must be readable and writable by {pwd.getpwuid(os.geteuid()).pw_name}: {value}"
    return ""


def protected_directories(name, source, home):
    if name == "xdlwui":
        return [source / "config", source / "logs", home]
    return [home / "snare.db", home / "cookies"]


def validate_download_directory(name, source, value):
    user = pwd.getpwnam({"xdlwui": "gdl-xdl", "snare": "gdl-snare"}[name])
    home = Path("/opt/gallery-dl-openwrt") / (
        "xdlwui-data" if name == "xdlwui" else "snare-data"
    )
    if name == "snare" and source != Path("/opt/gallery-dl-openwrt/snare"):
        home = source / "data"
    if os.geteuid() == 0:
        os.setgroups(os.getgrouplist(user.pw_name, user.pw_gid))
        os.setgid(user.pw_gid)
        os.setuid(user.pw_uid)
    mount = download_mount(value)
    problem = directory_problem(value, mount)
    if problem:
        raise ValueError(problem)
    configured_directory(value, *protected_directories(name, source, home))
    return {"valid": True, "mount": str(mount)}


def wait_for_directory(value, mount):
    previous = ""
    last_notice = 0
    while True:
        problem = directory_problem(value, mount)
        if not problem:
            return
        now = time.monotonic()
        if problem != previous or now - last_notice >= 60:
            print(problem, file=sys.stderr, flush=True)
            previous, last_notice = problem, now
        time.sleep(5)


def configure_xdlwui_archive(module):
    from gallery_dl import config

    custom_config = {}
    config.load(conf=custom_config)
    extractor = custom_config.get("extractor", {})
    twitter = extractor.get("twitter", {})
    defaults = {
        "archive": str(Path.home() / "x-downloads.sqlite3"),
        "archive-event": ["after", "skip"],
    }
    get_config = module.get_gdl_config

    def get_archived_config():
        settings = get_config()
        options = settings.setdefault("extractor", {}).setdefault("twitter", {})
        for key, value in defaults.items():
            if key not in twitter and key not in extractor:
                options.setdefault(key, value)
        return settings

    module.get_gdl_config = get_archived_config


def run_xdlwui(source, address, port, output):
    from flask import abort, request

    os.chdir(source)
    sys.path.insert(0, str(source))
    spec = importlib.util.spec_from_file_location("app", source / "app.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    configure_xdlwui_archive(module)
    if output:
        module.DOWNLOAD_DIR = configured_directory(
            output, module.CONFIG_DIR, module.LOG_DIR, Path.home()
        )

    @module.app.before_request
    def keep_files_in_download_dir():
        if request.endpoint == "api_files":
            relative = request.args.get("folder", "")
        elif request.endpoint == "serve_download":
            relative = request.view_args["filename"]
        else:
            return
        base = module.DOWNLOAD_DIR.resolve()
        try:
            if (base / relative).resolve().is_relative_to(base):
                return
        except (ValueError, OSError, RuntimeError):
            pass
        abort(404)

    module.write_gdl_config()
    module.socketio.server.eio.cors_allowed_origins = None
    module.socketio.run(
        module.app, host=address, port=port, debug=False, allow_unsafe_werkzeug=True
    )


def configure_snare_directory(output):
    from fastapi import APIRouter, HTTPException
    from core import database

    db_path = Path(database.DB_PATH)
    directory = str(configured_directory(output, db_path, db_path.parent / "cookies"))

    async def get_download_dir():
        return directory

    # Snare's downloader and archive import this function when its routers load.
    database.get_download_dir = get_download_dir
    from api.routes import system

    router = APIRouter()

    @router.get("/info")
    async def system_info():
        result = await system.system_info()
        result["settings"]["download_dir"] = directory
        return result

    @router.put("/settings")
    async def update_settings(settings: dict):
        if settings.pop("download_dir", directory) != directory:
            raise HTTPException(409, "Change the download directory in OpenWrt LuCI")
        return await system.update_settings(settings)

    system.router = router


def run_snare(source, address, port, output):
    import uvicorn

    sys.path.insert(0, str(source / "backend"))
    if output:
        configure_snare_directory(output)
    from main import app

    uvicorn.run(app, host=address, port=port)


if __name__ == "__main__":
    os.umask(0o077)
    if sys.argv[1] == "--validate-directory":
        try:
            result = validate_download_directory(sys.argv[2], Path(sys.argv[3]), sys.argv[4])
        except (ValueError, OSError, KeyError) as error:
            result = {"valid": False, "error": str(error)}
        print(json.dumps(result))
        raise SystemExit(0)
    name, source, address, port, output = sys.argv[1:]
    launch = {"xdlwui": run_xdlwui, "snare": run_snare}[name]
    try:
        if output:
            path = Path(output)
            if not path.is_absolute():
                raise ValueError("Download directory must be absolute")
            # Check protected paths before waiting, even for old UCI settings.
            for protected in protected_directories(name, Path(source), Path.home()):
                resolved, protected = path.resolve(), protected.resolve()
                if resolved.is_relative_to(protected) or protected.is_relative_to(resolved):
                    raise ValueError(f"Download directory overlaps service data: {path}")
            mount = os.environ.get("GDL_DOWNLOAD_MOUNT")
            if not mount or not path.resolve().is_relative_to(Path(mount)):
                mount = download_mount(output)
            wait_for_directory(output, mount)
        launch(Path(source).resolve(), address, int(port), output)
    except ValueError as error:
        raise SystemExit(str(error)) from None
