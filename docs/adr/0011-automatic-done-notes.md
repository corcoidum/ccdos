# ADR-0011: 병합된 PR은 #DONE에 자동으로 기록한다

**상태:** 제안됨 — 이 ADR을 담은 Pull Request가 병합되면 승인된다

**날짜:** 2026-12-01

## 맥락

`#DONE` 완료 노트는 `automation/post_done_note.py`를 PC에서 사람이 `--send`로 실행해야만
올라갔다. runbook은 "자동 게시는 하지 않는다"고 정했다. 그런데 작업 대부분이 폰에서 병합되면서
노트가 거의 남지 않았다. 소유자는 코드 작업 내역이 따로 손대지 않아도 `#DONE`에 쌓이기를 원한다.

## 결정

- main에 **병합된** Pull Request마다 GitHub Actions(`.github/workflows/done-note.yml`)가
  `#DONE`에 노트 한 건을 올린다.
- 노트에는 PR 제목·번호·링크와 바뀐 경로의 영역 이름만 담는다. PR 본문, diff, 커밋 내용은 옮기지 않는다.
- 사람의 병합이 곧 게시 시점이다. 병합 없이 닫힌 PR과 포크 PR은 올리지 않는다.
- 전송 전 기존 민감 패턴 검사(`SENSITIVE_PATTERNS`)를 그대로 거치고, 걸리면 보내지 않는다.
- Discord mention 해석을 끈다(`allowed_mentions.parse = []`). CI 상태 알림에도 같이 적용된다.
- 웹후크 URL은 GitHub secret `DISCORD_DONE_WEBHOOK_URL`에만 둔다. 없으면 작업은 건너뛴다.

## 결과

- PC를 켜 두거나 상주 프로그램을 돌릴 필요가 없다.
- 노트가 다루는 정보는 이미 공개 저장소의 PR 목록에 있는 것뿐이라 공개 범위가 넓어지지 않는다.
- PR 제목이 그대로 나가므로, 제목에 현장 정보를 쓰지 않는 기존 규칙이 더 중요해진다.
- 병합 밖의 작업(로컬 실험 등)은 여전히 수동 노트로 남긴다.
