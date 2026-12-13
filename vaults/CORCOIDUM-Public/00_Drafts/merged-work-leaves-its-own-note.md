---
id: merged-work-leaves-its-own-note
title: 병합한 일이 스스로 기록을 남기게
created: 2026-12-02T09:40:31Z
updated: 2026-12-02T10:14:53Z
classification: S0_PUBLIC
visibility: public
publish_state: approved
review_requested_at: 2026-12-02T10:18:04Z
privacy_reviewed_by: corcoidum
privacy_reviewed_at: 2026-12-02T10:18:04Z
privacy_review_result: passed
reviewed_revision: 2026-12-02T10:14:53Z
approved_by: corcoidum
approved_at: 2026-12-02T10:18:04Z
tags:
  - trust
  - automation
  - governance
---

작업을 마치면 Discord `#DONE` 채널에 완료 노트를 남기는 루틴이 있었다. 그런데 이 노트는 PC에서 사람이 스크립트를 `--send`로 직접 실행해야만 올라갔고, 운영 문서도 "자동 게시는 하지 않는다"고 정해 두었다. 작업 대부분이 폰에서 병합되기 시작하자 노트는 거의 남지 않았다.

판단은 게시 시점을 어디에 둘지에서 시작했다. 사람이 PR을 병합하는 순간을 게시 시점으로 삼으면, 사람의 결정 없이 무언가가 밖으로 나가는 일은 생기지 않는다. 그래서 자동 게시를 금지하던 규칙을 "병합된 PR의 요약만 자동으로 올린다"로 좁혔고, 이 결정을 ADR-0011로 남겼다.

바꾼 것은 다음과 같다. main에 PR이 병합될 때만 GitHub Actions 워크플로가 `#DONE`에 노트 한 건을 올린다. 병합 없이 닫힌 PR과 포크에서 온 PR은 건너뛴다. 노트에는 PR 제목, 번호, 링크와 바뀐 영역 이름(사이트·공개 기록·문서·자동화·테스트·운영 설정)만 담고, PR 본문과 코드는 옮기지 않는다. 보내기 전에는 기존 민감 패턴 검사를 그대로 거치고, 걸리면 보내지 않는다. Discord의 mention 해석도 꺼서 `@everyone`이나 역할 호출이 동작하지 않게 했고, 이 설정은 CI 상태 알림에도 같이 적용된다. 웹후크 주소는 GitHub secret에만 두며, secret이 없으면 작업은 실패가 아니라 건너뜀으로 끝난다.

검증은 테스트로 했다. 바뀐 경로를 영역별로 묶는지, 노트가 제목·번호·링크·영역만 담고 PR 본문을 빼는지, 병합되지 않은 PR이면 노트 만들기를 거부하는지 확인하는 테스트 3개를 추가했다. 직전 PR의 병합 이벤트를 흉내 내 미리보기를 돌려 세 줄짜리 노트가 나오는 것도 확인했다. 웹후크 없이 `--send`를 주면 실행을 거부한다.

한계도 문서에 남아 있다. 노트가 다루는 정보는 이미 공개 저장소의 PR 목록에 있는 것뿐이라 공개 범위는 넓어지지 않는다. 대신 PR 제목이 그대로 나가므로, 제목에 현장 정보를 쓰지 않는다는 기존 규칙이 더 중요해졌다. 병합 밖에서 한 일은 지금도 손으로 노트를 남긴다.
