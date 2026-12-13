---
id: two-agents-one-approver
title: 에이전트가 둘이어도 승인하는 사람은 하나
created: 2026-12-10T09:39:52Z
updated: 2026-12-10T10:09:31Z
classification: S0_PUBLIC
visibility: public
publish_state: approved
review_requested_at: 2026-12-10T12:04:51Z
privacy_reviewed_by: corcoidum
privacy_reviewed_at: 2026-12-10T12:04:51Z
privacy_review_result: passed
reviewed_revision: 2026-12-10T10:09:31Z
approved_by: corcoidum
approved_at: 2026-12-10T12:04:51Z
tags:
  - trust
  - governance
  - automation
relations:
  - target: approval-label-records-the-decision
    type: builds_on
  - target: merged-work-leaves-its-own-note
    type: related_to
  - target: empty-garden-is-a-promise
    type: related_to
---

이 저장소에서 일하는 에이전트가 둘이 되었다. 하나는 구현을 맡고, 다른 하나는 설계와 안전 경계를 검토한다. 이번 변경의 목적은 에이전트가 늘어도 "사람의 승인 없이는 아무것도 밖으로 나가지 않는다"는 경계를 그대로 유지하는 것이었다.

판단은 역할을 나누는 데서 시작했다. 구현 에이전트는 코드와 테스트와 화면을 만든다. 검토 에이전트는 설계와 안전 경계를 리뷰하고, 결정 기록과 운영 문서와 사람에게 묻는 질문을 쓴다. 사람은 승인 라벨, 초안을 검토 준비로 바꾸는 일, 병합, 공개 여부를 맡는다. 에이전트가 늘어도 승인하는 자리는 사람 하나로 둔다.

바꾼 것은 운영 문서 하나와, 각 에이전트가 작업 전에 읽는 안내 파일 두 개다. 에이전트 사이의 지시와 답변은 해당 PR의 코멘트로만 남긴다. 다른 채널로 주고받은 지시는 효력이 없다. 한 브랜치에는 작성자를 하나만 두고, 상대 브랜치에 고칠 것이 있으면 코멘트로 요청한다. 두 에이전트 모두 병합, 검토 준비 전환, 승인 라벨 부착과 제거, main에 직접 올리기, 승인 기록과 발행 상태 변경, 공개 노트의 경험 문장 쓰기, 이미 승인된 노트 수정을 하지 않는다.

리뷰는 라운드 단위로 주고받는다. 한 라운드는 코멘트 하나이고, 반드시 고칠 것에는 누가 실행해도 같은 결과가 나오는 명령이나 테스트를 수용 기준으로 붙인다. 반드시 고칠 것이 없으면 사람에게 넘긴다. 세 라운드를 넘기거나 같은 쟁점이 두 번 반복되면 멈추고, 쟁점을 세 줄로 요약해 사람에게 넘긴다. 사람이 정할 질문은 에이전트끼리 결정하지 않는다.

이번 변경은 문서만 바꿨고 공개 노트와 산출물, 워크플로는 건드리지 않았다. 기존 노트 검증과 단위 테스트 127개가 그대로 통과하는 것을 확인했다. 규칙이 실제로 지켜지는지는 앞으로의 PR 코멘트에 남는다.
