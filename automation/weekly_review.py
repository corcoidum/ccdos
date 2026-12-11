"""Create a redacted weekly review of checks, tag trends, and overdue work."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from collections.abc import Sequence
from datetime import timedelta
from pathlib import Path

try:
    from create_status_report import create_report  # run as a script: python automation/weekly_review.py
    from public_content import load_public_notes
    from validate_notes import PROJECT_KIND, PUBLISHABLE_STATES, ParsedNote, parse_utc_timestamp
except ImportError:  # imported as automation.weekly_review (tests, tooling)
    from automation.create_status_report import create_report
    from automation.public_content import load_public_notes
    from automation.validate_notes import PROJECT_KIND, PUBLISHABLE_STATES, ParsedNote, parse_utc_timestamp


def create_weekly_review(
    report: dict[str, object], payload: dict[str, object], notes: Sequence[ParsedNote] = ()
) -> dict[str, object]:
    tags = Counter(tag for note in payload["notes"] if isinstance(note, dict) for tag in note.get("tags", []))
    review = {**report, "top_tags": [tag for tag, _ in tags.most_common(5)]}
    reference = parse_utc_timestamp(report["generated_at"])
    if reference is None:
        raise ValueError("weekly review requires a UTC generated_at timestamp")
    stale_before = reference - timedelta(days=30)
    publication_due_before = reference - timedelta(days=7)

    stale_projects: list[dict[str, str]] = []
    awaiting_publication: list[dict[str, str]] = []
    for note in notes:
        metadata = note.metadata
        note_id = str(metadata["id"])
        updated = parse_utc_timestamp(metadata.get("updated"))
        approved_at = parse_utc_timestamp(metadata.get("approved_at"))
        # 운영 리포트에는 노트 ID와 기준 타임스탬프만 담는다.
        if (
            metadata.get("note_kind") == PROJECT_KIND
            and metadata.get("project_status") == "growing"
            and metadata.get("publish_state") in PUBLISHABLE_STATES
            and updated is not None
            and updated < stale_before
        ):
            stale_projects.append({"id": note_id, "updated": str(metadata["updated"])})
        if (
            metadata.get("publish_state") == "approved"
            and not metadata.get("published_at")
            and approved_at is not None
            and approved_at < publication_due_before
        ):
            awaiting_publication.append({"id": note_id, "approved_at": str(metadata["approved_at"])})
    if stale_projects:
        review["stale_growing_projects"] = sorted(stale_projects, key=lambda item: (item["updated"], item["id"]))
    if awaiting_publication:
        review["approved_awaiting_publication"] = sorted(awaiting_publication, key=lambda item: (item["approved_at"], item["id"]))
    return review


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Create a redacted weekly review from public metadata.")
    parser.add_argument("--output", type=Path, help="optional JSON output path")
    args = parser.parse_args(argv)
    root = Path(__file__).resolve().parents[1]
    index_path = root / "content" / "public" / "index.json"
    report = create_report(root)
    try:
        payload = json.loads(index_path.read_text(encoding="utf-8"))
        if not isinstance(payload.get("notes"), list):
            raise ValueError("notes must be a list")
    except (OSError, UnicodeError, ValueError) as error:
        report["checks"].append(
            {
                "name": "weekly_public_index",
                "status": "failed",
                "summary": f"cannot read approved public content index: {error}",
            }
        )
        report["overall_status"] = "failed"
        review = {**report, "top_tags": []}
    else:
        try:
            notes = load_public_notes(root / "vaults" / "CORCOIDUM-Public")
        except (OSError, UnicodeError, ValueError):
            report["checks"].append(
                {"name": "weekly_note_metadata", "status": "failed", "summary": "cannot read validated Public Vault metadata"}
            )
            report["overall_status"] = "failed"
            notes = []
        review = create_weekly_review(report, payload, notes)
    rendered = json.dumps(review, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
        print(f"PASS: wrote redacted weekly review to {args.output}")
    else:
        print(rendered, end="")
    return 0 if review["overall_status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
