from __future__ import annotations

import json
import re
import tempfile
import unittest
from pathlib import Path

from automation import build_public_content, build_public_graph, build_public_projects
from automation.public_content import load_public_notes
from automation.validate_notes import validate_note


class BuildPublicProjectsTests(unittest.TestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "CORCOIDUM-Public"
        self.source.mkdir()

    def write_note(
        self,
        note_id: str,
        *,
        state: str = "approved",
        updated: str = "2026-07-10T00:00:00Z",
        fields: str = "",
    ) -> Path:
        review = ""
        if state in {"review", "approved", "published"}:
            review = f"""review_requested_at: 2026-07-31T00:00:00Z
privacy_reviewed_by: synthetic-reviewer
privacy_reviewed_at: 2026-07-31T00:00:00Z
privacy_review_result: passed
reviewed_revision: {updated}
"""
        if state in {"approved", "published"}:
            review += "approved_by: synthetic-owner\napproved_at: 2026-07-31T00:00:00Z\n"
        if state == "published":
            review += "published_at: 2026-07-31T00:30:00Z\n"
        path = self.source / f"{note_id}.md"
        path.write_text(
            f"""---
id: {note_id}
title: Synthetic {note_id}
created: 2026-07-01T00:00:00Z
updated: {updated}
classification: S0_PUBLIC
visibility: public
publish_state: {state}
tags: [synthetic]
{review}{fields}---

Synthetic body.
""",
            encoding="utf-8",
        )
        return path

    def test_builds_sorted_public_project_cards_and_inbound_record_ids(self) -> None:
        for name, status, day in [
            ("growing-z", "growing", 15),
            ("growing-old", "growing", 10),
            ("growing-a", "growing", 15),
            ("seed", "seed", 19),
            ("paused", "paused", 20),
            ("shipped", "shipped", 21),
        ]:
            self.write_note(
                name,
                state="published" if name == "shipped" else "approved",
                updated=f"2026-07-{day}T00:00:00Z",
                fields=f"note_kind: project\nproject_status: {status}\nnext_step: Synthetic next step.\n",
            )
        self.write_note(
            "draft-project",
            state="draft",
            fields="note_kind: project\nproject_status: growing\n",
        )
        self.write_note(
            "record-b",
            updated="2026-07-25T00:00:00Z",
            fields="relations:\n  - target: growing-a\n    type: demonstrates\n  - target: growing-a\n    type: implemented_by\n",
        )
        self.write_note(
            "record-a",
            fields="relations:\n  - target: growing-a\n    type: supports\n  - target: record-b\n    type: related_to\n",
        )
        self.write_note("record-c")
        self.write_note(
            "draft-record",
            state="draft",
            updated="2026-07-28T00:00:00Z",
            fields="relations:\n  - target: growing-a\n    type: supports\n",
        )
        self.write_note("term", fields="note_kind: glossary\naliases: [Synthetic term]\n")
        notes = load_public_notes(self.source)
        payload = build_public_projects.build_payload_from_notes(notes)

        self.assertEqual(payload, build_public_projects.build_payload_from_notes(list(reversed(notes))))
        self.assertEqual(payload["generated"], "2026-07-25T00:00:00Z")
        projects = payload["projects"]
        self.assertEqual(
            [project["id"] for project in projects],
            ["growing-a", "growing-z", "growing-old", "seed", "paused", "shipped"],
        )
        self.assertEqual(projects[0]["related_records"], ["record-a", "record-b"])
        self.assertEqual(projects[0]["next_step"], "Synthetic next step.")
        self.assertNotIn("body", projects[0])
        self.assertNotIn("repo_url", projects[0])
        self.assertEqual(projects[1]["related_records"], [])

        index = build_public_content.build_payload_from_notes(notes)
        self.assertEqual({note["id"] for note in index["notes"]}, {"record-a", "record-b", "record-c"})
        self.assertEqual([note["id"] for note in index["glossary"]], ["term"])
        graph = build_public_graph.build_payload_from_notes(notes)
        self.assertEqual(graph["edges"], [{"source": "record-a", "target": "record-b", "type": "related_to"}])

    def test_combines_project_side_related_to_with_inbound_record_links(self) -> None:
        self.write_note(
            "project",
            fields="""note_kind: project
project_status: growing
relations:
  - target: record-c
    type: related_to
  - target: record-b
    type: related_to
""",
        )
        self.write_note("another-project", fields="note_kind: project\nproject_status: seed\n")
        self.write_note("record-a", fields="relations:\n  - target: project\n    type: demonstrates\n")
        self.write_note("record-b", fields="relations:\n  - target: project\n    type: supports\n")
        self.write_note("record-c", state="published")

        notes = load_public_notes(self.source)
        project, another = build_public_projects.build_payload_from_notes(notes)["projects"]
        self.assertEqual(project["related_records"], ["record-a", "record-b", "record-c"])
        self.assertEqual(another["related_records"], [])
        self.assertEqual(build_public_graph.build_payload_from_notes(notes)["edges"], [])

    def test_rejects_relations_that_project_artifacts_do_not_consume(self) -> None:
        project_fields = "note_kind: project\nproject_status: seed\n"
        for source_fields, target_fields, disallowed_types, rule in (
            ("", project_fields, ("related_to", "builds_on", "uses"), "record_to_project_relation_type_not_allowed"),
            (
                project_fields, "", ("builds_on", "supports", "demonstrates", "implemented_by", "uses"),
                "project_to_record_requires_related_to",
            ),
            (
                project_fields, project_fields, ("related_to", "builds_on", "supports", "demonstrates", "implemented_by", "uses"),
                "project_to_project_relation_not_allowed",
            ),
        ):
            self.write_note("target", fields=target_fields)
            for relation_type in disallowed_types:
                with self.subTest(rule=rule, relation_type=relation_type):
                    self.write_note("source", fields=f"{source_fields}relations:\n  - target: target\n    type: {relation_type}\n")
                    with self.assertRaisesRegex(ValueError, rf"note id=source relation\[0\] target=target rule={rule}"):
                        load_public_notes(self.source)

    def test_project_fields_are_restricted_and_validated(self) -> None:
        fields = """project_status: growing
problem: Synthetic problem.
boundary: Synthetic boundary.
next_step: Synthetic next step.
"""
        for kind in ("", "note_kind: glossary\naliases: [Synthetic term]\n"):
            with self.subTest(kind=kind):
                note = self.write_note("regular", fields=kind + fields)
                self.assertEqual(
                    [issue.message.split()[0] for issue in validate_note(note)],
                    ["project_status", "problem", "boundary", "next_step"],
                )

        for invalid, expected in [
            ("", "requires project_status"),
            ("project_status: done\n", "project_status must be"),
            ("project_status: [growing]\n", "project_status must be"),
            (f"project_status: seed\nproblem: {'가' * 121}\n", "problem must be a single line"),
            ("project_status: seed\nboundary: >-\n  first: second\n", "boundary must be a single line"),
            ("project_status: seed\nnext_step: [a, b]\n", "next_step must be a single line"),
        ]:
            with self.subTest(invalid=invalid):
                note = self.write_note("project", fields="note_kind: project\n" + invalid)
                self.assertTrue(any(expected in issue.message for issue in validate_note(note)))

        note = self.write_note(
            "project", fields="note_kind: project\n" + fields.replace("Synthetic problem.", "가" * 120)
        )
        self.assertEqual(validate_note(note), [])

    def test_check_requires_current_index_and_registry(self) -> None:
        self.write_note("project", fields="note_kind: project\nproject_status: seed\n")
        index = self.root / "index.json"
        output = self.root / "projects.json"
        args = ["--source", str(self.source), "--index", str(index), "--output", str(output)]
        self.assertEqual(build_public_projects.main(args), 1)
        self.assertFalse(output.exists())
        index.write_text(build_public_content.render_payload(build_public_content.build_payload(self.source)), encoding="utf-8")
        self.assertEqual(build_public_projects.main([*args, "--check"]), 1)
        self.assertEqual(build_public_projects.main(args), 0)
        self.assertEqual(build_public_projects.main([*args, "--check"]), 0)
        output.write_text("{}", encoding="utf-8")
        self.assertEqual(build_public_projects.main([*args, "--check"]), 1)

    def test_rejects_repository_field_for_every_note_kind(self) -> None:
        for kind, fields in (
            ("record", ""),
            ("glossary", "note_kind: glossary\naliases: [Synthetic term]\n"),
            ("project", "note_kind: project\nproject_status: seed\n"),
        ):
            with self.subTest(kind=kind):
                note = self.write_note("sample", fields=fields + "repo_url: https://github.com/corcoidum/synthetic-fixture\n")
                self.assertEqual([issue.message for issue in validate_note(note)], ["repo_url is forbidden in note frontmatter"])
                with self.assertRaisesRegex(ValueError, "repo_url is forbidden"):
                    load_public_notes(self.source)

    def test_schema_forbids_repository_field_at_top_level(self) -> None:
        schema_path = Path(__file__).resolve().parents[1] / "schemas" / "note-frontmatter.schema.json"
        schema = json.loads(schema_path.read_text(encoding="utf-8"))
        forbidden = [pattern for pattern, rule in schema["patternProperties"].items() if rule is False]
        self.assertTrue(any(re.search(pattern, "repo_url") for pattern in forbidden))
        self.assertFalse(any(re.search(pattern, "source_note") for pattern in forbidden))

    def test_newer_draft_does_not_change_projects_json(self) -> None:
        self.write_note("record", state="published", updated="2026-07-20T00:00:00Z")
        self.write_note("project", fields="note_kind: project\nproject_status: seed\n")
        index = self.root / "index.json"
        output = self.root / "projects.json"
        args = ["--source", str(self.source), "--index", str(index), "--output", str(output)]
        index.write_text(build_public_content.render_payload(build_public_content.build_payload(self.source)), encoding="utf-8")
        self.assertEqual(build_public_projects.main(args), 0)
        original = output.read_bytes()

        self.write_note("draft", state="draft", updated="2026-07-30T00:00:00Z")
        self.assertEqual(build_public_projects.main([*args, "--check"]), 0)
        self.assertEqual(build_public_projects.main(args), 0)
        self.assertEqual(output.read_bytes(), original)
