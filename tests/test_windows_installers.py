"""Offline Windows launcher tests: no system package installation."""

import subprocess
import sys
from pathlib import Path

import pytest


@pytest.mark.skipif(sys.platform != "win32", reason="Windows PowerShell launcher")
def test_windows_installer_success_and_failures(tmp_path: Path) -> None:
    project = Path(__file__).resolve().parents[1]
    result = subprocess.run(
        [
            "powershell.exe",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(project / "tests" / "windows_install_mock.ps1"),
            "-Project",
            str(project),
            "-TestRoot",
            str(tmp_path),
        ],
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    for scenario in ("success", "uv-fail", "pnpm-fail", "virgin", "no-winget-tools", "no-winget-missing"):
        assert f"PASS {scenario} " in result.stdout
