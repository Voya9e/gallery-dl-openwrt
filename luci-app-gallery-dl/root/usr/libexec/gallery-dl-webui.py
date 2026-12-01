import importlib.util
import os
import sys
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


def run_xdlwui(source, address, port, output):
    from flask import abort, request

    os.chdir(source)
    sys.path.insert(0, str(source))
    spec = importlib.util.spec_from_file_location("app", source / "app.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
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
    name, source, address, port, output = sys.argv[1:]
    launch = {"xdlwui": run_xdlwui, "snare": run_snare}[name]
    try:
        launch(Path(source).resolve(), address, int(port), output)
    except ValueError as error:
        raise SystemExit(str(error)) from None
