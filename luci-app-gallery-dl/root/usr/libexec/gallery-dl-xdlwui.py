import importlib.util
import os
import sys
from pathlib import Path


def main():
    source, address, port = sys.argv[1:]
    directory = Path(source).resolve()
    os.chdir(directory)
    sys.path.insert(0, str(directory))
    spec = importlib.util.spec_from_file_location("app", directory / "app.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    module.write_gdl_config()
    module.socketio.server.eio.cors_allowed_origins = None
    module.socketio.run(
        module.app, host=address, port=int(port), debug=False, allow_unsafe_werkzeug=True
    )


if __name__ == "__main__":
    os.umask(0o077)
    main()
