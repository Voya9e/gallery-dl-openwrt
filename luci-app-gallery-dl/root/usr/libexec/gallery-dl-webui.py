import fcntl
import importlib.util
import json
import os
import pwd
import re
import subprocess
import sys
import time
from pathlib import Path


def checked_directory_path(value, *protected_paths):
    path = Path(value)
    if not path.is_absolute():
        raise ValueError(f"Download directory must be absolute: {value}")
    path = path.resolve()
    for protected in protected_paths:
        protected = protected.resolve()
        if path.is_relative_to(protected) or protected.is_relative_to(path):
            raise ValueError(f"Download directory overlaps service data: {path}")
    return path


def configured_directory(value, *protected_paths):
    path = checked_directory_path(value, *protected_paths)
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


def validate_download_directory(name, source, value, grant=False):
    user = pwd.getpwnam({"xdlwui": "gdl-xdl", "snare": "gdl-snare"}[name])
    home = Path("/opt/gallery-dl-openwrt") / (
        "xdlwui-data" if name == "xdlwui" else "snare-data"
    )
    if name == "snare" and source not in (Path("/opt/gallery-dl-openwrt/snare"), Path("/usr/lib/gallery-dl-preload/snare")):
        home = source / "data"
    protected = protected_directories(name, source, home)
    if grant:
        path = checked_directory_path(value, *protected)
        mount = Path(download_mount(path))
        if mount not in mounted_directories():
            raise ValueError(f"目标磁盘尚未挂载：{mount}")
        if not path.is_dir():
            raise ValueError(f"下载目录不存在：{path}")
        if not service_access(user, path, os.R_OK | os.W_OK | os.X_OK):
            grant_directory_access(user, path, mount, source)
        return {"valid": True, "mount": str(mount)}
    if os.geteuid() == 0:
        os.setgroups(os.getgrouplist(user.pw_name, user.pw_gid))
        os.setgid(user.pw_gid)
        os.setuid(user.pw_uid)
    mount = download_mount(value)
    problem = directory_problem(value, mount)
    if problem:
        raise ValueError(problem)
    configured_directory(value, *protected)
    return {"valid": True, "mount": str(mount)}



def service_access(user, path, mode):
    result = subprocess.run(
        [sys.executable, "-BI", "-c",
         "import os,sys; sys.exit(not os.access(sys.argv[1], int(sys.argv[2])))",
         str(path), str(mode)],
        user=user.pw_uid,
        group=user.pw_gid,
        extra_groups=os.getgrouplist(user.pw_name, user.pw_gid),
        timeout=2,
    )
    return result.returncode == 0


def grant_directory_access(user, path, mount, source):
    source = source.resolve()
    if (
        path == mount or not path.is_relative_to(mount)
        or not any(mount.is_relative_to(root) for root in (Path("/mnt"), Path("/media")))
        or path.is_relative_to(source) or source.is_relative_to(path)
    ):
        raise ValueError("自动授权仅适用于 /mnt 或 /media 下已挂载磁盘中的下载子目录。")
    if not service_access(user, path.parent, os.X_OK):
        raise ValueError(f"{user.pw_name} 无法穿过下载目录的上级路径：{path.parent}")

    # Pin the target directory and avoid following a replacement symlink.
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open("/", flags)
    try:
        for component in path.parts[1:]:
            child = os.open(component, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        target = f"/proc/self/fd/{fd}"
        if Path(os.readlink(target)) != path or mount not in mounted_directories():
            raise ValueError("下载目录在授权期间发生变化，请重试。")
        acl = subprocess.check_output(
            ["/usr/bin/getfacl", "-canE", "--", target], pass_fds=(fd,), timeout=2,
        )
        uid = str(user.pw_uid).encode()
        owner = os.fstat(fd).st_uid == user.pw_uid
        if not owner:
            # Do not expand the ACL mask if it would grant access to other accounts.
            entries = [line.split(b":") for line in acl.splitlines() if line]
            mask = next((perms for tag, _, perms in entries if tag == b"mask"), b"rwx")
            for tag, qualifier, perms in entries:
                affected = tag == b"group" or (tag == b"user" and qualifier not in (b"", uid))
                if affected and set(perms) - set(mask) - {ord("-")}:
                    raise ValueError("现有 ACL 限制了其他账号的权限，请手动为服务账号授权。")
        entry = "u::rwx" if owner else f"u:{user.pw_uid}:rwx"
        subprocess.run(
            ["/usr/bin/setfacl", *(["-n"] if owner else []), "-m", entry, "--", target],
            pass_fds=(fd,), check=True, timeout=2,
        )
        try:
            if (
                mount not in mounted_directories()
                or not os.path.samestat(os.stat(path), os.fstat(fd))
                or not service_access(user, path, os.R_OK | os.W_OK | os.X_OK)
            ):
                raise ValueError(f"授权后 {user.pw_name} 仍无法读写下载目录：{path}")
        except (ValueError, OSError, subprocess.SubprocessError):
            subprocess.run(
                ["/usr/bin/setfacl", "-n", "--set-file=-", "--", target],
                input=acl, pass_fds=(fd,), check=True, timeout=2,
            )
            raise
    finally:
        os.close(fd)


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

    if source == Path("/usr/lib/gallery-dl-preload/xdlwui"):
        for directory in ("config", "logs", "downloads"):
            (Path.home() / directory).mkdir(mode=0o700, exist_ok=True)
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
    if sys.argv[1] in ("--validate-directory", "--grant-directory"):
        try:
            result = validate_download_directory(
                sys.argv[2], Path(sys.argv[3]), sys.argv[4], grant=sys.argv[1] == "--grant-directory",
            )
        except subprocess.SubprocessError:
            result = {"valid": False, "error": "自动授权失败，请检查文件系统是否支持 POSIX ACL。"}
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
