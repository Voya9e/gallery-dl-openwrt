import importlib.util
import tempfile
import unittest
from pathlib import Path


script = Path(__file__).resolve().parents[1] / "luci-app-gallery-dl/root/usr/libexec/gallery-dl-replace-webui.py"
spec = importlib.util.spec_from_file_location("replacement", script)
replacement = importlib.util.module_from_spec(spec)
spec.loader.exec_module(replacement)


class WebUIReplacementTests(unittest.TestCase):
    def test_reinstall_recovers_incomplete_app_and_keeps_data(self):
        for service, files in replacement.PROGRAM_FILES.items():
            with self.subTest(service=service), tempfile.TemporaryDirectory() as directory:
                source = Path(directory) / "staging"
                destination = Path(directory) / service
                source.mkdir()
                destination.mkdir()
                for name in (*files, ".openwrt-revision"):
                    (source / name).write_text("new")
                (destination / files[0]).write_text("old")
                data = destination / "downloads"
                data.mkdir()
                (data / "media.mp4").write_bytes(b"media")
                (destination / "cookies.txt").write_text("kept")
                replacement.replace_program(service, source, destination)
                self.assertEqual((destination / files[0]).read_text(), "new")
                self.assertEqual((data / "media.mp4").read_bytes(), b"media")
                self.assertEqual((destination / "cookies.txt").read_text(), "kept")

    def test_missing_staged_file_rolls_back_installed_program(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "staging"
            destination = Path(directory) / "xdlwui"
            source.mkdir()
            destination.mkdir()
            (source / "app.py").write_text("new")
            (destination / "app.py").write_text("old")
            (destination / "templates").mkdir()
            with self.assertRaises(FileNotFoundError):
                replacement.replace_program("xdlwui", source, destination)
            self.assertEqual((destination / "app.py").read_text(), "old")
            self.assertTrue((destination / "templates").is_dir())
