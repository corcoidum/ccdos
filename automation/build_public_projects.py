"""Build the approved project registry and its links to public records."""

from __future__ import annotations

import argparse
from collections import defaultdict
from pathlib import Path

try:
    from automation import build_public_content
    from automation.public_content import ParsedNote, load_public_notes, project_notes, publishable_notes, record_notes
    from automation.validate_notes import (
        PROJECT_OPTIONAL_FIELDS,
        PROJECT_STATUS_ORDER,
        PROJECT_TO_RECORD_RELATION_TYPE,
        RECORD_TO_PROJECT_RELATION_TYPES,
    )
except ModuleNotFoundError:  # Direct execution: python automation/build_public_projects.py
    import build_public_content
    from public_content import ParsedNote, load_public_notes, project_notes, publishable_notes, record_notes
    from validate_notes import (
        PROJECT_OPTIONAL_FIELDS,
        PROJECT_STATUS_ORDER,
        PROJECT_TO_RECORD_RELATION_TYPE,
        RECORD_TO_PROJECT_RELATION_TYPES,
    )


def build_payload_from_notes(notes: list[ParsedNote]) -> dict[str, object]:
    related_records: dict[str, set[str]] = defaultdict(set)
    records = record_notes(notes)
    record_ids = {note.metadata["id"] for note in records}
    for record in records:
        for relation in record.metadata.get("relations", []):
            if relation["type"] in RECORD_TO_PROJECT_RELATION_TYPES:
                related_records[relation["target"]].add(str(record.metadata["id"]))

    projects = project_notes(notes)
    # 입력 파일명이나 순서가 바뀌어도 같은 상태·시각에선 ID 순서를 유지한다.
    projects.sort(key=lambda note: str(note.metadata["id"]))
    projects.sort(key=lambda note: str(note.metadata["updated"]), reverse=True)
    projects.sort(key=lambda note: PROJECT_STATUS_ORDER.index(note.metadata["project_status"]))
    entries = []
    for project in projects:
        metadata = project.metadata
        linked_ids = related_records[str(metadata["id"])]
        # 기존 기록의 승인 증적을 건드리지 않고 프로젝트에서 관련 기록을 선언할 수 있다.
        linked_ids.update(
            relation["target"]
            for relation in metadata.get("relations", [])
            if relation["type"] == PROJECT_TO_RECORD_RELATION_TYPE and relation["target"] in record_ids
        )
        entries.append(
            {
                **{field: metadata[field] for field in ("id", "title", "project_status", "updated")},
                **{field: metadata[field] for field in PROJECT_OPTIONAL_FIELDS if field in metadata},
                "related_records": sorted(linked_ids),
            }
        )
    return {
        "version": 1,
        "generated": max((str(note.metadata["updated"]) for note in publishable_notes(notes)), default=None),
        "projects": entries,
    }


def main(argv: list[str] | None = None) -> int:
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Build the approved CORCOIDUM-Public project registry.")
    parser.add_argument("--source", type=Path, default=root / "vaults" / "CORCOIDUM-Public")
    parser.add_argument("--index", type=Path, default=root / "content" / "public" / "index.json")
    parser.add_argument("--output", type=Path, default=root / "content" / "public" / "projects.json")
    parser.add_argument("--check", action="store_true", help="fail when the generated project registry is missing or stale")
    args = parser.parse_args(argv)

    try:
        notes = load_public_notes(args.source)
        expected_index = build_public_content.render_payload(build_public_content.build_payload_from_notes(notes))
        if not build_public_content.output_matches(args.index, expected_index):
            raise ValueError(f"public content gate failed: approved-content index is missing or stale: {args.index}")
        payload = build_payload_from_notes(notes)
        rendered = build_public_content.render_payload(payload)
        if args.check:
            if not build_public_content.output_matches(args.output, rendered):
                raise ValueError(f"generated public projects are missing or stale: {args.output}")
            print(f"PASS: approved public projects are current: {args.output}")
            return 0
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
    except (OSError, UnicodeError, ValueError) as error:
        print(f"FAIL: {error}")
        return 1

    print(f"PASS: wrote {len(payload['projects'])} approved public project(s) to {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
