---
id: corcoidum-os
title: CORCOIDUM OS
created: 2026-12-11T11:00:00Z
updated: 2026-12-11T11:00:00Z
classification: S0_PUBLIC
visibility: public
publish_state: draft
note_kind: project
project_status: seed
tags:
  - project

# 카드 질문 초안입니다. project_status의 seed는 검증을 통과시키기 위한 임시값이며, 질문 2의 답으로 바꿉니다.
# 아래 세 필드는 질문 3~5의 답을 받은 뒤 주석을 해제하고, 답한 문장만 그대로 옮깁니다.
# problem:
# boundary:
# next_step:

# 질문 6에서 고른 기록은 아래처럼 선언합니다. 승인된 기록 파일은 고치지 않습니다.
# relations:
#   - target: approved-record-id
#     type: related_to
---

## 카드 질문

사람이 답할 질문입니다. 답을 받으면 이 절을 지우고, 답한 문장만 위 필드와 아래 개요로 옮깁니다. 답하지 않은 항목은 비워 둡니다.

1. **이름** — 카드 제목을 「CORCOIDUM OS」로 둘까요? 사이트와 README에서 이미 쓰는 이름입니다. ID `corcoidum-os`는 `/garden?project=corcoidum-os` 주소가 되고, 승인 뒤에는 바꾸기 어렵습니다.
2. **상태** — 지금 이 프로젝트는 어느 상태인가요? `seed`(시작 단계), `growing`(진행 중), `paused`(멈춤), `shipped`(완료) 중 하나를 골라 주세요.
3. **풀려는 문제 (`problem`, 한 줄)** — 이 사이트와 저장소로 누구의 어떤 문제를 풀려고 하나요?
4. **경계 (`boundary`, 한 줄)** — 이 프로젝트가 하지 않기로 한 일, 또는 공개하지 않는 범위를 한 줄로 적어 주세요.
5. **다음 단계 (`next_step`, 한 줄)** — 다음에 할 일은 무엇인가요? 저장소에는 `docs/architecture/phase-10-plan.md`가 있습니다. 이 계획을 다음 단계로 적을지, 다른 일을 적을지 알려 주세요.
6. **연결할 기록** — 아래는 이 사이트와 저장소를 만든 과정을 다룬 승인된 기록입니다. 카드에 연결할 기록을 골라 주세요. 모두 고를 필요는 없습니다.
   - 신뢰와 답변: `from-working-site-to-trustworthy-system` 작동하는 사이트에서 신뢰할 수 있는 시스템으로 · `proving-grounded-answers` 내 AI 답변 계층이 지어내지 않는다는 걸 어떻게 증명했나 · `search-that-does-not-guess` 추측하지 않는 검색
   - 장애와 자동화: `graceful-fallback-hid-the-outage` 잘 만든 폴백이 장애를 숨겼다 · `when-automation-creates-new-work` 자동화가 새로운 일을 만들 때 · `discord-webhook-403-lesson` 403은 항상 권한 문제가 아니다 · `safe-automation-case-study` 안전한 운영 자동화의 작은 시작 · `value-of-invisible-work` 화면에 보이지 않는 작업의 가치
   - 화면: `failed-qa-became-a-test` 실패한 검토를 테스트로 바꾸다 · `an-open-link-must-be-visible` 열린 링크도 보이지 않으면 닫힌 것과 같다 · `one-link-less-explanation` 한 번 더 찾지 않게 하는 링크 · `leave-the-constellation-uncropped` 별자리를 자르지 않기로 했다
   - 승인과 지식 지도: `only-reviewed-relations-become-graph` 사람이 확인한 관계만 그래프가 된다 · `empty-garden-is-a-promise` 빈 정원은 실패가 아니라 약속이다 · `approval-label-records-the-decision` 승인은 판단이고, 받아 적기는 기계의 일이다 · `approval-record-drawn-under-the-note` 승인 기록을 글 아래에 그리기 · `merged-work-leaves-its-own-note` 병합한 일이 스스로 기록을 남기게 · `two-agents-one-approver` 에이전트가 둘이어도 승인하는 사람은 하나
   - 시작: `late-restart-operating-system` 늦게 다시 시작한 사람의 운영체제

## 공개 가능한 개요

질문에 답을 받은 뒤 작성합니다.

## 검토 체크

- [ ] 제목, 프로젝트 필드, 본문, 링크에 개인 식별 정보나 공개할 수 없는 내부 정보가 없다.
- [ ] `related_to`에 선언한 ID가 모두 승인·발행된 공개 기록을 가리킨다.
