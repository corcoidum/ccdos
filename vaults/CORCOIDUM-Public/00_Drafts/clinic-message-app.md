---
id: clinic-message-app
title: 원내 메시지 앱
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

1. **이름** — 카드 제목을 「원내 메시지 앱」으로 둘까요? 승인된 기록 「원내 메시지 앱을 만들기 전에」에서 쓴 이름입니다. ID `clinic-message-app`은 `/garden?project=clinic-message-app` 주소가 되고, 승인 뒤에는 바꾸기 어렵습니다. 저장소 이름과 저장소 정보는 쓰지 않았습니다.
2. **상태** — 지금 이 프로젝트는 어느 상태인가요? `seed`(시작 단계), `growing`(진행 중), `paused`(멈춤), `shipped`(완료) 중 하나를 골라 주세요.
3. **풀려는 문제 (`problem`, 한 줄)** — 이 앱으로 누구의 어떤 문제를 풀려고 하나요? 공개 기록에 적은 불편 가운데 카드에 한 줄로 남길 것을 골라 주셔도 됩니다.
4. **경계 (`boundary`, 한 줄)** — 이 앱이 하지 않기로 한 일, 또는 공개하지 않는 범위를 한 줄로 적어 주세요. 아직 공개하지 않은 설계가 있다면, 카드에 어디까지 써도 되는지도 함께 정해 주세요.
5. **다음 단계 (`next_step`, 한 줄)** — 다음에 할 일은 무엇인가요?
6. **연결할 기록** — 아래 승인된 기록을 카드에 연결할까요?
   - `before-building-the-message-app` 원내 메시지 앱을 만들기 전에

## 공개 가능한 개요

질문에 답을 받은 뒤 작성합니다.

## 검토 체크

- [ ] 제목, 프로젝트 필드, 본문, 링크에 개인 식별 정보나 공개할 수 없는 내부 정보가 없다.
- [ ] `related_to`에 선언한 ID가 모두 승인·발행된 공개 기록을 가리킨다.
