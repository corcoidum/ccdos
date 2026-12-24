---
id: celebrate-only-what-was-merged
title: 병합된 일에만 도장을 찍게
created: 2026-12-23T09:35:04Z
updated: 2026-12-23T09:35:04Z
classification: S0_PUBLIC
visibility: public
publish_state: approved
review_requested_at: 2026-12-24T06:56:16Z
privacy_reviewed_by: corcoidum
privacy_reviewed_at: 2026-12-24T06:56:16Z
privacy_review_result: passed
reviewed_revision: 2026-12-23T09:35:04Z
approved_by: corcoidum
approved_at: 2026-12-24T06:56:16Z
tags:
  - trust
  - automation
  - site
---

소유자 전용 사이버 오피스는 Pull Request의 상태 변화를 직원들의 움직임으로 보여 준다. 그런데 PR이 열린 목록에서 빠지면 완료 게시판이 똑같이 움직였다. PR은 병합돼도 목록에서 빠지고, 병합하지 않고 닫아도 빠진다. 기록 문구는 둘을 구분했지만 움직임은 구분하지 않았다. 닫기만 한 일도 화면에서는 끝낸 일처럼 보였다.

역할별 동작을 새로 넣으면서 이 차이를 먼저 정해야 했다. 도장을 찍고 기뻐하는 동작은 업무가 끝났다는 뜻으로 읽힌다. 그래서 완료를 뜻하는 동작은 병합이 확인됐을 때만 재생하기로 했다. 결재를 기다리는 동안에는 서류를 읽기만 한다. 직원의 동작을 직접 골라 보는 미리보기는 예외로 두되, 실제 상태와 분리했다.

바꾼 것은 다음과 같다. 목록에서 빠진 PR의 사건에 병합 여부를 함께 담는다. 병합이면 결재 자리에서 도장을 찍고 그 PR을 만든 사원이 기뻐한다. 닫힌 PR이나 어느 쪽인지 알 수 없는 PR이면 두 동작 모두 재생하지 않고 기록에만 남긴다. 업무함도 내가 결정할 일과 팀이 진행 중인 일로 나누었고, 오늘 완료에는 병합한 것만 센다.

검증은 합성 데이터를 쓴 브라우저 테스트로 했다. 같은 PR을 한 번은 병합으로, 한 번은 닫힘으로 바꿔 병합일 때만 도장과 축하 동작이 나오는지 확인한다. 오늘 완료 목록에 병합한 PR만 있고 그 밖의 PR은 없는지도 확인한다. 기기에서 움직임 줄이기를 켜면 재생 중이던 동작이 바로 멈추는지도 테스트에 있다.
