from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

from automation.create_status_report import count_approved_notes, create_report, run_check
from automation.notify_discord import format_message, is_discord_webhook
from automation.validate_notes import ParsedNote
from automation.weekly_review import create_weekly_review


class AutomationReportTests(unittest.TestCase):
    def test_formats_redacted_discord_message(self) -> None:
        report = {
            "generated_at": "2026-07-10T00:00:00Z",
            "overall_status": "passed",
            "approved_public_note_count": 2,
            "checks": [{"status": "passed"}, {"status": "passed"}],
        }
        message = format_message(report)
        self.assertIn("PASS", message)
        self.assertIn("2 passed, 0 failed", message)
        self.assertNotIn("body", message)

    def test_accepts_only_discord_webhook_hosts(self) -> None:
        self.assertTrue(is_discord_webhook("https://discord.com/api/webhooks/123/token"))
        self.assertFalse(is_discord_webhook("https://example.com/api/webhooks/123/token"))
        self.assertFalse(is_discord_webhook("http://discord.com/api/webhooks/123/token"))

    def test_status_report_survives_missing_or_broken_index(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            note_count, check = count_approved_notes(root)
            self.assertEqual(note_count, 0)
            self.assertEqual(check["status"], "failed")

            index_path = root / "content" / "public" / "index.json"
            index_path.parent.mkdir(parents=True)
            index_path.write_text('{"version": 1}\n', encoding="utf-8")
            note_count, check = count_approved_notes(root)
            self.assertEqual(note_count, 0)
            self.assertEqual(check["status"], "failed")

            index_path.write_text('{"version": 1, "notes": [{"id": "a"}]}\n', encoding="utf-8")
            note_count, check = count_approved_notes(root)
            self.assertEqual(note_count, 1)
            self.assertEqual(check["status"], "passed")

    def test_run_check_summary_keeps_stderr_failure_reason(self) -> None:
        check = run_check(
            "crashing",
            [sys.executable, "-c", "print('partial stdout'); raise ValueError('boom')"],
            Path.cwd(),
        )
        self.assertEqual(check["status"], "failed")
        self.assertIn("boom", check["summary"])

    def test_deployment_failure_marks_status_report_failed(self) -> None:
        root = Path(__file__).resolve().parents[1]
        report = create_report(root, deployment_status="failure")
        deployment = next(check for check in report["checks"] if check["name"] == "deployment")
        self.assertEqual(report["overall_status"], "failed")
        self.assertEqual(deployment["status"], "failed")
        self.assertNotIn("body", deployment)

    def test_smoke_check_failure_marks_successful_deployment_report_failed(self) -> None:
        root = Path(__file__).resolve().parents[1]
        report = create_report(
            root,
            deployment_status="success",
            smoke_check_status="failure",
        )
        deployment = next(check for check in report["checks"] if check["name"] == "deployment")
        smoke_check = next(
            check for check in report["checks"] if check["name"] == "post_deploy_smoke"
        )
        self.assertEqual(deployment["status"], "passed")
        self.assertEqual(smoke_check["status"], "failed")
        self.assertEqual(report["overall_status"], "failed")
        self.assertNotIn("body", smoke_check)

    def test_weekly_review_extends_report_with_public_metadata_only(self) -> None:
        report = {
            "generated_at": "2026-07-13T00:00:00Z",
            "overall_status": "failed",
            "approved_public_note_count": 2,
            "checks": [{"status": "failed"}],
        }
        payload = {
            "notes": [
                {"tags": ["automation", "case-study"], "body": "do not expose"},
                {"tags": ["automation"], "body": "do not expose"},
            ]
        }
        review = create_weekly_review(report, payload)
        self.assertEqual(review["overall_status"], "failed")
        self.assertEqual(review["approved_public_note_count"], 2)
        self.assertEqual(review["top_tags"], ["automation", "case-study"])
        self.assertNotIn("body", review)
        self.assertNotIn("stale_growing_projects", review)
        self.assertNotIn("approved_awaiting_publication", review)

    def test_weekly_overdue_sections_use_strict_thresholds_and_approval_date(self) -> None:
        def note(note_id: str, **fields: str) -> ParsedNote:
            return ParsedNote(Path("synthetic.md"), {"id": note_id, **fields}, "Synthetic body", "")

        notes = [
            note(
                "stale-approved", note_kind="project", project_status="growing",
                publish_state="approved", updated="2026-07-10T00:00:00Z",
            ),
            note(
                "stale-published", note_kind="project", project_status="growing",
                publish_state="published", updated="2026-07-09T00:00:00Z",
            ),
            note(
                "at-project-threshold", note_kind="project", project_status="growing",
                publish_state="published", updated="2026-07-11T00:00:00Z",
            ),
            note("paused-project", note_kind="project", project_status="paused", publish_state="approved", updated="2026-07-01T00:00:00Z"),
            note("draft-project", note_kind="project", project_status="growing", publish_state="draft", updated="2026-07-01T00:00:00Z"),
            note("awaiting", publish_state="approved", approved_at="2026-08-02T23:59:59Z", updated="2026-08-08T00:00:00Z"),
            note("at-approval-threshold", publish_state="approved", approved_at="2026-08-03T00:00:00Z"),
            note("published", publish_state="published", approved_at="2026-08-02T00:00:00Z", published_at="2026-08-04T00:00:00Z"),
            note("already-dated", publish_state="approved", approved_at="2026-08-02T00:00:00Z", published_at="2026-08-04T00:00:00Z"),
            note("draft", publish_state="draft", updated="2026-07-01T00:00:00Z"),
        ]
        review = create_weekly_review({"generated_at": "2026-08-10T00:00:00Z"}, {"notes": []}, notes)
        self.assertEqual(
            review["stale_growing_projects"],
            [{"id": "stale-published", "updated": "2026-07-09T00:00:00Z"}, {"id": "stale-approved", "updated": "2026-07-10T00:00:00Z"}],
        )
        self.assertEqual(review["approved_awaiting_publication"], [{"id": "awaiting", "approved_at": "2026-08-02T23:59:59Z"}])


if __name__ == "__main__":
    unittest.main()
