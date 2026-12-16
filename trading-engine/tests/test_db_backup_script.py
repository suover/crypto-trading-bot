import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import unittest


BACKUP_SCRIPT = Path(__file__).resolve().parents[2] / "scripts/backup_db.sh"

FAKE_DOCKER = """#!/usr/bin/env bash
set -eu
case "$*" in
  'inspect -f {{.State.Running}} crypto-trading-postgres')
    touch "$BACKUP_FIXTURE_ROOT/inspect-$BACKUP_FIXTURE_LABEL"
    printf 'true\n'
    ;;
  'exec crypto-trading-postgres pg_dump -U trading_user crypto_trading_bot')
    [[ "$BACKUP_FIXTURE_MODE" != empty ]] || exit 0
    printf 'dump %s\n' "$BACKUP_FIXTURE_LABEL"
    touch "$BACKUP_FIXTURE_ROOT/dump-$BACKUP_FIXTURE_LABEL"
    if [[ "$BACKUP_FIXTURE_MODE" == pause ]]; then
      for ((attempt=0; attempt<200; attempt++)); do
        [[ ! -e "$BACKUP_FIXTURE_ROOT/release" ]] || exit 0
        sleep 0.05
      done
      exit 43
    fi
    [[ "$BACKUP_FIXTURE_MODE" != fail ]] || exit 42
    ;;
  *) exit 99 ;;
esac
"""


@unittest.skipUnless(
    sys.platform.startswith("linux") and shutil.which("bash"),
    "Backup script needs Linux filesystem utilities",
)
class DatabaseBackupScriptTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.backup_dir = self.root / "backups"
        self.backup_dir.mkdir()
        self.install_command("docker", FAKE_DOCKER)
        self.install_command("date", "#!/bin/sh\nprintf '20261216_000000\\n'\n")

    def install_command(self, name, contents):
        command = self.bin / name
        command.write_text(contents, encoding="utf-8")
        command.chmod(0o700)

    def start_backup(self, label, mode="ok", keep=10):
        return subprocess.Popen(
            ["bash", str(BACKUP_SCRIPT)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            umask=0o022,
            env=os.environ
            | {
                "HOME": str(self.root),
                "PATH": f"{self.bin}{os.pathsep}{os.environ['PATH']}",
                "BACKUP_KEEP_COUNT": str(keep),
                "BACKUP_FIXTURE_ROOT": str(self.root),
                "BACKUP_FIXTURE_LABEL": label,
                "BACKUP_FIXTURE_MODE": mode,
            },
        )

    def run_backup(self, label, mode="ok", keep=10):
        with self.start_backup(label, mode, keep) as process:
            stdout, stderr = process.communicate(timeout=15)
        return subprocess.CompletedProcess(
            process.args, process.returncode, stdout, stderr
        )

    def wait_for_marker(self, name):
        deadline = time.monotonic() + 5
        while not (self.root / name).exists():
            if time.monotonic() >= deadline:
                self.fail(f"Backup did not reach {name}")
            time.sleep(0.02)

    def test_failed_dump_leaves_no_partial_file_or_changes_to_existing_backups(self):
        old = self.backup_dir / "crypto_trading_bot_20261215_000000.sql"
        old.write_text("previous dump", encoding="utf-8")
        interrupted = self.backup_dir / ".crypto_trading_bot_interrupted.sql.part"
        interrupted.write_text("interrupted dump", encoding="utf-8")

        result = self.run_backup("partial", "fail", keep=1)

        self.assertEqual(result.returncode, 42, result.stderr)
        self.assertEqual(list(self.backup_dir.glob("*.sql")), [old])
        self.assertEqual(old.read_text(encoding="utf-8"), "previous dump")
        self.assertEqual(list(self.backup_dir.glob("*.part")), [])

    def test_empty_successful_dump_is_not_published(self):
        result = self.run_backup("empty", "empty")

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("덤프가 비어 있습니다", result.stderr)
        self.assertEqual(list(self.backup_dir.glob("*.sql")), [])
        self.assertEqual(list(self.backup_dir.glob("*.part")), [])

    def test_existing_destination_is_not_replaced(self):
        name = "crypto_trading_bot_20261216_000000_collision.sql"
        old = self.backup_dir / name
        old.write_text("previous dump", encoding="utf-8")
        self.install_command(
            "mktemp",
            f'#!/bin/sh\nfile="$HOME/backups/.{name}.part"\n: > "$file"\nprintf "%s\\n" "$file"\n',
        )

        result = self.run_backup("collision")

        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(old.read_text(encoding="utf-8"), "previous dump")
        self.assertEqual(list(self.backup_dir.glob("*.part")), [])

    def test_concurrent_same_second_runs_publish_distinct_private_files(self):
        release = self.root / "release"
        with self.start_backup("first", "pause") as first:
            try:
                self.wait_for_marker("dump-first")
                self.assertEqual(list(self.backup_dir.glob("*.sql")), [])
                (temp,) = self.backup_dir.glob("*.part")
                self.assertEqual(stat.S_IMODE(temp.stat().st_mode), 0o600)
                lock = self.backup_dir / ".crypto_trading_bot_backup.lock"
                contention = subprocess.run(
                    ["flock", "-n", str(lock), "true"], check=False, timeout=5
                )
                self.assertNotEqual(contention.returncode, 0)
                with self.start_backup("second") as second:
                    try:
                        self.wait_for_marker("inspect-second")
                        self.assertIsNone(second.poll())
                    finally:
                        release.touch()
                    _, second_error = second.communicate(timeout=15)
            finally:
                release.touch()
            _, first_error = first.communicate(timeout=15)

        self.assertEqual(first.returncode, 0, first_error)
        self.assertEqual(second.returncode, 0, second_error)
        finished = list(self.backup_dir.glob("*.sql"))
        self.assertEqual(len(finished), 2)
        self.assertEqual(
            {path.read_text(encoding="utf-8") for path in finished},
            {"dump first\n", "dump second\n"},
        )
        self.assertEqual(
            {stat.S_IMODE(path.stat().st_mode) for path in finished}, {0o600}
        )
        self.assertEqual(list(self.backup_dir.glob("*.part")), [])

    def test_retention_keeps_new_dump_and_newest_previous_dump(self):
        for timestamp in ("20261214_000000", "20261215_000000"):
            backup = self.backup_dir / f"crypto_trading_bot_{timestamp}.sql"
            backup.write_text(timestamp, encoding="utf-8")

        result = self.run_backup("new", keep=2)

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(
            {
                path.read_text(encoding="utf-8")
                for path in self.backup_dir.glob("*.sql")
            },
            {"20261215_000000", "dump new\n"},
        )
