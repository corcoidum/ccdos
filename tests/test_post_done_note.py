"""Tests for the done-note composer (pure logic only, no network or git)."""

import unittest

from automation.post_done_note import changed_areas, compose_message, enforce_limit, find_sensitive, pr_event_message


class PostDoneNoteTests(unittest.TestCase):
    def test_compose_message_formats_title_and_bullets(self) -> None:
        message = compose_message("작업 완료", ["첫 변경", "  둘째 변경  ", "", "셋째 변경"])
        self.assertEqual(
            message,
            "**작업 완료**\n• 첫 변경\n• 둘째 변경\n• 셋째 변경",
        )

    def test_compose_message_without_title(self) -> None:
        self.assertEqual(compose_message(None, ["변경"]), "• 변경")

    def test_find_sensitive_flags_token_and_phone(self) -> None:
        self.assertEqual(find_sensitive("api_key = abcdef1234567890"), "possible secret assignment")
        self.assertEqual(find_sensitive("연락처 010-1234-5678"), "Korean mobile phone number")

    def test_find_sensitive_passes_clean_done_note(self) -> None:
        self.assertIsNone(find_sensitive("**작업 완료**\n• 공용 노트 모달 추가\n• 가치 태그 반영"))

    def test_enforce_limit_truncates_with_ellipsis(self) -> None:
        message = "x" * 2100
        trimmed = enforce_limit(message)
        self.assertEqual(len(trimmed), 2000)
        self.assertTrue(trimmed.endswith("…"))

    def test_enforce_limit_keeps_short_message(self) -> None:
        self.assertEqual(enforce_limit("짧은 노트"), "짧은 노트")

    def test_changed_areas_groups_paths_in_first_seen_order(self) -> None:
        paths = ["site/src/a.ts", "site/tests/b.ts", "docs/x.md", "vaults/p/n.md", "README.md", ""]
        self.assertEqual(changed_areas(paths), ["사이트", "문서", "공개 기록", "기타"])

    def test_pr_event_message_uses_title_number_link_and_areas_only(self) -> None:
        event = {
            "pull_request": {
                "merged": True,
                "number": 55,
                "title": "PC 지식 지도:   마우스 휠로\n확대·축소",
                "html_url": "https://github.com/corcoidum/ccdos/pull/55",
                "body": "본문은 옮기지 않는다",
            }
        }
        message = pr_event_message(event, ["site/src/graph-view.ts", "site/tests/site.spec.ts"])
        self.assertEqual(
            message,
            "✅ **작업 완료 · #55**\nPC 지식 지도: 마우스 휠로 확대·축소\n영역: 사이트 · <https://github.com/corcoidum/ccdos/pull/55>",
        )
        self.assertNotIn("본문", message)

    def test_pr_event_message_refuses_unmerged_pull_request(self) -> None:
        event = {"pull_request": {"merged": False, "number": 1, "title": "t", "html_url": "https://github.com/o/r/pull/1"}}
        with self.assertRaises(ValueError):
            pr_event_message(event, [])


if __name__ == "__main__":
    unittest.main()
