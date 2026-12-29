#!/usr/bin/env python3
"""Unit tests for taiwan-company-network automated weekly upstream updater."""

from __future__ import annotations

import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock


ROOT = Path(__file__).resolve().parents[1]
UPDATER_PATH = ROOT / "scripts/update-upstream-deps.py"


def load_updater():
    spec = importlib.util.spec_from_file_location("update_upstream_deps", UPDATER_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class UpdateTaiwanCompanyNetworkUpstreamTest(unittest.TestCase):
    def setUp(self) -> None:
        self.updater = load_updater()

    def test_main_updates_npm_pypi_and_changelog_while_skipping_majors(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_root = Path(tmp)
            for rel in ("package.json", "package-lock.json", "requirements.txt", "CHANGELOG.md"):
                shutil.copy2(ROOT / rel, tmp_root / rel)

            def fake_versions(pkg: str) -> list[str]:
                if pkg in ("react", "react-dom"):
                    return ["19.2.7", "19.3.1", "20.0.0"]
                if pkg in ("tailwindcss", "@tailwindcss/vite"):
                    return ["4.3.3", "4.3.5"]
                return ["1.0.0"]

            def fake_latest(pkg: str) -> str:
                if pkg == "lucide-react":
                    return "1.96.0"
                if pkg == "typescript":
                    return "7.0.0"
                lock = json.loads((tmp_root / "package-lock.json").read_text(encoding="utf-8"))
                meta = lock.get("packages", {}).get(f"node_modules/{pkg}", {})
                return meta.get("version", "1.0.0")

            def fake_pypi(url: str, timeout: int = 30):
                if "/Flask/" in url:
                    return {"releases": {"3.0.0": [], "3.1.2": [], "4.0.0": []}}
                if "/flask-cors/" in url:
                    return {"releases": {"4.0.0": [], "4.0.1": []}}
                return {"releases": {"24.2.1": []}}

            def fake_run(cmd, cwd=None, check=True, timeout=300):
                self.assertEqual(cmd, ["npm", "install"])
                return mock.Mock(returncode=0)

            with (
                mock.patch.object(self.updater, "ROOT", tmp_root),
                mock.patch.object(self.updater, "PACKAGE", tmp_root / "package.json"),
                mock.patch.object(self.updater, "LOCKFILE", tmp_root / "package-lock.json"),
                mock.patch.object(self.updater, "REQUIREMENTS", tmp_root / "requirements.txt"),
                mock.patch.object(self.updater, "CHANGELOG", tmp_root / "CHANGELOG.md"),
                mock.patch.object(self.updater, "npm_view_versions", side_effect=fake_versions),
                mock.patch.object(self.updater, "npm_view_latest", side_effect=fake_latest),
                mock.patch.object(self.updater, "fetch_json", side_effect=fake_pypi),
                mock.patch.object(self.updater.subprocess, "run", side_effect=fake_run),
            ):
                self.updater.os.environ.pop("GITHUB_OUTPUT", None)
                self.updater.os.environ.pop("GITHUB_STEP_SUMMARY", None)
                self.updater.main()

            updated_pkg = json.loads((tmp_root / "package.json").read_text(encoding="utf-8"))
            self.assertEqual(updated_pkg["dependencies"]["react"], "^19.3.1")
            self.assertEqual(updated_pkg["dependencies"]["lucide-react"], "^1.96.0")
            self.assertEqual(updated_pkg["devDependencies"]["typescript"], "^5.9.3")
            reqs = (tmp_root / "requirements.txt").read_text(encoding="utf-8")
            self.assertIn("Flask>=3.1.2", reqs)
            changelog = (tmp_root / "CHANGELOG.md").read_text(encoding="utf-8")
            self.assertIn("`lucide-react`", changelog)
            self.assertIn("`Flask`", changelog)

    def test_peer_conflict_rolls_back_failing_candidate(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_root = Path(tmp)
            for rel in ("package.json", "package-lock.json", "requirements.txt", "CHANGELOG.md"):
                shutil.copy2(ROOT / rel, tmp_root / rel)

            def fake_versions(pkg: str) -> list[str]:
                if pkg in ("react", "react-dom"):
                    return ["19.2.7", "19.3.1"]
                if pkg in ("tailwindcss", "@tailwindcss/vite"):
                    return ["4.3.3"]
                return ["1.0.0"]

            def fake_latest(pkg: str) -> str:
                if pkg == "lucide-react":
                    return "1.96.0"
                if pkg == "@vitejs/plugin-react":
                    return "6.4.0"
                lock = json.loads((tmp_root / "package-lock.json").read_text(encoding="utf-8"))
                meta = lock.get("packages", {}).get(f"node_modules/{pkg}", {})
                return meta.get("version", "1.0.0")

            def fake_pypi(url: str, timeout: int = 30):
                return {"releases": {"1.0.0": []}}

            def fake_run(cmd, cwd=None, check=True, timeout=300):
                self.assertEqual(cmd, ["npm", "install"])
                cur_pkg = json.loads((tmp_root / "package.json").read_text(encoding="utf-8"))
                if cur_pkg["devDependencies"].get("@vitejs/plugin-react") == "^6.4.0":
                    raise self.updater.subprocess.CalledProcessError(1, cmd)
                return mock.Mock(returncode=0)

            with (
                mock.patch.object(self.updater, "ROOT", tmp_root),
                mock.patch.object(self.updater, "PACKAGE", tmp_root / "package.json"),
                mock.patch.object(self.updater, "LOCKFILE", tmp_root / "package-lock.json"),
                mock.patch.object(self.updater, "REQUIREMENTS", tmp_root / "requirements.txt"),
                mock.patch.object(self.updater, "CHANGELOG", tmp_root / "CHANGELOG.md"),
                mock.patch.object(self.updater, "npm_view_versions", side_effect=fake_versions),
                mock.patch.object(self.updater, "npm_view_latest", side_effect=fake_latest),
                mock.patch.object(self.updater, "fetch_json", side_effect=fake_pypi),
                mock.patch.object(self.updater.subprocess, "run", side_effect=fake_run),
            ):
                self.updater.os.environ.pop("GITHUB_OUTPUT", None)
                self.updater.os.environ.pop("GITHUB_STEP_SUMMARY", None)
                self.updater.main()

            updated_pkg = json.loads((tmp_root / "package.json").read_text(encoding="utf-8"))
            self.assertEqual(updated_pkg["dependencies"]["react"], "^19.3.1")
            self.assertEqual(updated_pkg["dependencies"]["lucide-react"], "^1.96.0")
            self.assertNotEqual(updated_pkg["devDependencies"]["@vitejs/plugin-react"], "^6.4.0")
            changelog = (tmp_root / "CHANGELOG.md").read_text(encoding="utf-8")
            self.assertIn("`lucide-react`", changelog)
            self.assertNotIn("`@vitejs/plugin-react`", changelog)


if __name__ == "__main__":
    unittest.main()
