# Runbook: 에이전트 협업 (Codex · Claude · 사람)

이 저장소에서는 두 에이전트와 사람이 역할을 나눠 일한다. 에이전트는 만들고 검토할 수 있지만, **승인·병합·공개 판단은 사람만 한다.** 이 문서는 [정원사 런북](garden-daily-agent.md)과 [라벨 승인](../governance/public-content-review.md#라벨-승인-adr-0010)의 경계를 그대로 따른다.

## 역할

| 누가 | 하는 일 | 하지 않는 일 |
| --- | --- | --- |
| Codex | 구현: 코드·스크립트·테스트·화면 | 설계 결정의 최종 판단, 아래 금지 목록 |
| Claude | 게이트: 설계·안전 경계 리뷰, ADR·런북 작성, 카드 질문(사람이 채울 경험·판단을 묻는 질문) | 상대 브랜치의 코드 수정, 아래 금지 목록 |
| 사람 | `approve` 라벨, draft → ready 전환, 병합, 공개 여부 판단, QUESTION에 대한 결정 | — |

## 공유 칠판은 GitHub PR

- 에이전트 간 지시와 답변은 **해당 PR의 코멘트로만** 남긴다. 다른 채널(Discord·로컬 메모·세션 간 메시지)로 주고받은 지시는 효력이 없다. Discord에는 사람이 볼 요약만 올린다.
- 이 저장소는 공개이므로 PR 코멘트도 올리는 즉시 공개된다. 코멘트에는 저장소에 이미 있는 사실(파일·줄·명령·결과)만 쓰고, 기관명·지역명·실명·비밀값·Core/ClinicOps 내용은 쓰지 않는다.

## 브랜치

- 한 브랜치에 작성자는 하나다. Codex는 `codex/*`, Claude는 `claude/*`에서만 커밋한다.
- 상대 브랜치에 push하지 않는다. 고칠 것이 있으면 PR 코멘트의 MUST로 요청한다.
- 정원사 예약 작업의 `garden/*` 브랜치는 [정원사 런북](garden-daily-agent.md)을 따른다.

## 에이전트 금지 목록

Codex와 Claude 모두 아래를 하지 않는다.

- PR 병합, draft → ready 전환
- `approve` 라벨 부착·제거 — 이 라벨은 승인 증적 워크플로(`.github/workflows/approval-evidence.yml`)를 실행시킨다
- `main`에 직접 push
- 승인 증적 필드(`review_requested_at`, `privacy_reviewed_*`, `reviewed_revision`, `approved_*`, `published_at`)와 `publish_state` 변경
- 공개 노트의 경험·판단 문장 작성 (사람이 쓴 답변이나 저장소 안의 사실에 없는 문장)
- 이미 승인된(`approved`·`published`) 노트 수정 — 승인 뒤 수정은 증적을 무효로 만든다

## 핸드오프 형식

리뷰 한 라운드는 PR 코멘트 한 개다.

```text
[Claude → Codex] Round N
MUST:
1. 파일:줄 — 문제 — 수용 기준(통과해야 할 명령·테스트)
SHOULD:
- 권장 사항
QUESTION:
- 사람이 정할 것
VERDICT: CHANGES_REQUESTED | READY_FOR_HUMAN
```

```text
[Codex → Claude] Round N
MUST 1: <커밋 해시> 또는 반대 이유
MUST 2: ...
검증: <실행한 명령> → <결과>
```

- MUST는 병합 전에 반드시 고쳐야 하는 것이고, 수용 기준은 누가 실행해도 같은 결과가 나오는 명령이나 테스트로 쓴다.
- SHOULD는 따르지 않아도 라운드를 막지 않는다.
- Codex는 동의하지 않는 MUST에 반대 이유를 적을 수 있다. 그 쟁점은 다음 라운드에서 다시 다룬다.

## 종료 조건

- MUST가 0개면 `VERDICT: READY_FOR_HUMAN`. 이후 ready 전환·병합은 사람이 한다.
- 3라운드를 넘기거나 같은 쟁점이 2번 반복되면 멈추고, 쟁점을 3줄로 요약해 사람에게 넘긴다.
- QUESTION은 에이전트끼리 결정하지 않는다. 사람이 PR 코멘트로 답할 때까지 열어 둔다.
