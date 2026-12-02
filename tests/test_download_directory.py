import importlib.util
import io
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from unittest.mock import patch


source = Path(__file__).resolve().parents[1] / "luci-app-gallery-dl/root/usr/libexec/gallery-dl-webui.py"
spec = importlib.util.spec_from_file_location("webui", source)
webui = importlib.util.module_from_spec(spec)
spec.loader.exec_module(webui)


class DownloadDirectoryTests(unittest.TestCase):
    def test_mounted_external_disk(self):
        with patch.object(webui, "mounted_directories", return_value=[Path("/"), Path("/mnt/disk")]):
            self.assertEqual(webui.download_mount("/mnt/disk/downloads"), Path("/mnt/disk"))

    def test_legacy_settings_wait_for_missing_disk(self):
        with patch.object(webui, "mounted_directories", return_value=[Path("/")]):
            mount = webui.download_mount("/mnt/disk/downloads")
            self.assertEqual(mount, Path("/mnt/disk"))
            self.assertIn("Waiting for disk mount", webui.directory_problem("/mnt/disk/downloads", mount))

    def test_mountinfo_escaped_names(self):
        info = "25 1 8:1 / /media/my\\040disk rw - ext4 /dev/sda1 rw\n"
        with patch("builtins.open", return_value=io.StringIO(info)):
            self.assertEqual(webui.mounted_directories(), [Path("/media/my disk")])

    def test_directory_permission_error_is_actionable(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(webui, "mounted_directories", return_value=[Path("/")]):
                with patch.object(webui.os, "access", return_value=False):
                    self.assertIn("readable and writable by", webui.directory_problem(directory, "/"))

    def test_wait_recovers_after_mount_and_permission_fix(self):
        problems = ["Waiting for disk mount: /mnt/disk", "Download directory not writable", ""]
        with patch.object(webui, "directory_problem", side_effect=problems):
            with patch.object(webui.time, "sleep") as sleep, redirect_stderr(io.StringIO()) as log:
                webui.wait_for_directory("/mnt/disk/downloads", "/mnt/disk")
                self.assertEqual(sleep.call_count, 2)
                self.assertIn("Waiting for disk mount", log.getvalue())
                self.assertIn("not writable", log.getvalue())

    def test_protected_service_data_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "overlaps service data"):
                webui.configured_directory(directory, Path(directory) / "cookies")

    def test_internal_directory_uses_root_mount(self):
        with patch.object(webui, "mounted_directories", return_value=[Path("/")]):
            self.assertEqual(webui.download_mount("/srv/downloads"), Path("/"))


if __name__ == "__main__":
    unittest.main()
