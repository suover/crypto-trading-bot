import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


DEPLOY_SCRIPT = Path(__file__).resolve().parents[2] / "scripts/deploy_production.sh"
EXPECTED_SHA = "a" * 40
CRASHING_CONTAINER = "crypto-trading-research-lifecycle-worker"

FAKE_COMMAND = r"""
import json
import os
from pathlib import Path
import sys

command = Path(sys.argv[0]).name
args = sys.argv[1:]
log = Path(os.environ["FIXTURE_COMMANDS"])
events = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
with log.open("a") as stream:
    print(json.dumps([command, *args]), file=stream)

if command == "git":
    if args == ["rev-parse", "--show-toplevel"]:
        print(os.environ["FIXTURE_ROOT"])
    elif args == ["branch", "--show-current"]:
        print("main")
    elif args[0] == "rev-parse":
        print("a" * 40)
    elif args[:1] not in (["status"], ["remote"], ["fetch"], ["merge"]):
        raise SystemExit(f"Unexpected git command: {args}")
elif command == "docker" and args and args[0] == "inspect":
    template = args[args.index("-f") + 1]
    container = args[-1]
    if template == "{{.State.Running}}":
        if container.endswith("ai-trade-scheduler"):
            actions = [event for event in events if event[:4] == [
                "docker", "compose", "--profile", "scheduler"
            ]]
            print("false" if actions and actions[-1][4] == "stop" else "true")
        else:
            print("true")
    elif ".State.Health.Status" in template:
        print("healthy")
    elif template == "{{.State.ExitCode}}":
        print("0")
    elif all(field in template for field in (".Id", ".State.Status", ".RestartCount", ".State.StartedAt")):
        state, restarts, identity, started = "running", 0, "a" * 64, "2026-01-01T00:00:00Z"
        delayed = any(event[:1] == ["sleep"] for event in events)
        after_safety = ["live-safety"] in events
        if container == os.environ["FIXTURE_CONTAINER"]:
            mode = os.environ["FIXTURE_MODE"]
            if mode == "inspect-failure":
                raise SystemExit(1)
            if mode == "malformed":
                print("unusable-inspect-result")
                raise SystemExit(0)
            if mode == "early-restart" or (mode == "restart" and delayed):
                restarts = 1
            if mode == "restarting" and delayed:
                state = "restarting"
                restarts = 1
            if mode == "exit" and delayed:
                state = "exited"
            if mode == "replacement" and delayed:
                identity = "b" * 64
            if mode == "restart-during-safety" and after_safety:
                started = "2026-01-01T00:00:30Z"
        print(identity, state, restarts, started)
    else:
        raise SystemExit(f"Unexpected inspect template: {template}")
elif command != "sleep" and not (command == "docker" and args[:1] == ["compose"]):
    raise SystemExit(f"Unexpected command: {command} {args}")
"""


@unittest.skipUnless(
    sys.platform.startswith("linux") and shutil.which("bash"),
    "Production deploy regression needs Linux Bash and stat",
)
class ProductionDeployWorkerHealthTest(unittest.TestCase):
    def run_deploy(self, mode="stable", container=CRASHING_CONTAINER):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            executable_dir = root / "bin"
            executable_dir.mkdir()
            for command in ("git", "docker", "sleep"):
                executable = executable_dir / command
                executable.write_text(
                    "#!/usr/bin/env python3\n" + FAKE_COMMAND, encoding="utf-8"
                )
                executable.chmod(0o700)
            (root / "scripts").mkdir()
            (root / "scripts/backup_db.sh").write_text("exit 0\n", encoding="utf-8")
            (root / "scripts/check_server_runtime_safety.sh").write_text(
                """[[ "$1" == "--production-live" ]] || exit 1
printf '%s\n' '["live-safety"]' >> "$FIXTURE_COMMANDS"
""",
                encoding="utf-8",
            )
            (root / "docker-compose.yml").touch()
            (root / ".env").touch(mode=0o600)
            event_log = root / "commands.jsonl"
            result = subprocess.run(
                ["bash", str(DEPLOY_SCRIPT), "--expected-sha", EXPECTED_SHA],
                cwd=root,
                env=os.environ
                | {
                    "PATH": f"{executable_dir}{os.pathsep}{os.environ['PATH']}",
                    "HOME": str(root),
                    "TMPDIR": str(root),
                    "DEPLOY_PRODUCTION_FROM_TEMP": "false",
                    "FIXTURE_ROOT": str(root),
                    "FIXTURE_COMMANDS": str(event_log),
                    "FIXTURE_MODE": mode,
                    "FIXTURE_CONTAINER": container,
                },
                capture_output=True,
                text=True,
                encoding="utf-8",
                timeout=30,
                check=False,
            )
            events = [json.loads(line) for line in event_log.read_text().splitlines()]
        return result, events

    def test_stable_workers_complete_deployment(self):
        result, events = self.run_deploy()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("deployment_success=true", result.stdout)
        delays = [int(event[1]) for event in events if event[0] == "sleep"]
        self.assertEqual(delays, [5] * 6)
        inspections = [
            event[-1]
            for event in events
            if event[:2] == ["docker", "inspect"] and ".RestartCount" in " ".join(event)
        ]
        self.assertEqual(len(set(inspections)), 12)
        self.assertTrue(all(inspections.count(name) == 8 for name in set(inspections)))
        final_inspections = [
            event[-1]
            for event in events[events.index(["live-safety"]) + 1 :]
            if event[:2] == ["docker", "inspect"] and ".RestartCount" in " ".join(event)
        ]
        self.assertCountEqual(final_inspections, set(inspections))

    def assert_deployment_failed(self, mode, message, container=CRASHING_CONTAINER):
        result, events = self.run_deploy(mode, container)
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertNotIn("deployment_success=true", result.stdout)
        self.assertIn(container, result.stderr)
        self.assertIn(message, result.stderr)
        self.assertIn("scheduler_state=stopped", result.stderr)
        self.assertEqual(
            events.count(
                [
                    "docker",
                    "compose",
                    "--profile",
                    "scheduler",
                    "stop",
                    "ai-trade-scheduler",
                ]
            ),
            2,
        )
        return result, events

    def test_worker_restarting_during_observation_fails(self):
        self.assert_deployment_failed("restarting", "state=restarting")

    def test_worker_recovered_before_sample_with_restart_fails(self):
        self.assert_deployment_failed("restart", "restart_count=1")

    def test_worker_restarted_before_baseline_fails(self):
        _, events = self.assert_deployment_failed("early-restart", "restart_count=1")
        self.assertFalse(any(event[0] == "sleep" for event in events))

    def test_worker_exit_or_replacement_fails(self):
        for mode, message in (("exit", "state=exited"), ("replacement", "교체")):
            with self.subTest(mode=mode):
                self.assert_deployment_failed(mode, message)

    def test_missing_or_malformed_worker_inspect_fails(self):
        for mode in ("inspect-failure", "malformed"):
            with self.subTest(mode=mode):
                self.assert_deployment_failed(mode, "상태")

    def test_scheduler_is_also_observed(self):
        self.assert_deployment_failed(
            "restart", "restart_count=1", "crypto-trading-ai-trade-scheduler"
        )

    def test_worker_restarted_during_live_safety_check_fails(self):
        result, events = self.assert_deployment_failed(
            "restart-during-safety", "재기동"
        )
        self.assertIn(["live-safety"], events)
        self.assertIn("failed_stage=final worker stability check", result.stderr)
