---
id: one-failed-call-does-not-stop-the-office
title: 호출 하나가 실패해도 화면은 멈추지 않게
created: 2026-12-15T09:34:51Z
updated: 2026-12-15T09:34:51Z
classification: S0_PUBLIC
visibility: public
publish_state: approved
review_requested_at: 2026-12-21T11:48:50Z
privacy_reviewed_by: corcoidum
privacy_reviewed_at: 2026-12-21T11:48:50Z
privacy_review_result: passed
reviewed_revision: 2026-12-15T09:34:51Z
approved_by: corcoidum
approved_at: 2026-12-21T11:48:50Z
tags:
  - trust
  - reliability
  - debugging
---

소유자 전용 사이버 오피스는 여러 저장소의 Pull Request 상태를 GitHub에서 읽어 한 화면에 그린다. 저장소마다 PR 목록, PR 상세, 검사 결과, 커밋, 댓글을 따로 호출한다. 그런데 이 호출 가운데 하나라도 실패하면 화면 전체가 오류로 끝났다. 오류 응답에는 원인을 알 단서도 없었다. 게다가 PR 머리 커밋의 시각을 읽는 호출은 저장소 내용 읽기 권한이 필요해서, Pull Request 읽기 권한만으로는 읽을 수 없었다.

판단은 두 가지였다. 첫째, 필요한 권한을 늘리지 않고 이미 받은 권한 안에서 같은 정보를 읽는다. 머리 커밋의 시각은 PR의 커밋 목록에서도 읽을 수 있다. 둘째, 실패는 실패한 호출의 자리에만 남긴다. 한 저장소의 검사 결과를 못 읽었다고 다른 저장소의 PR까지 가릴 이유는 없다.

바꾼 것은 다음과 같다. 머리 커밋 시각은 PR 커밋 목록 호출로 읽는다. 호출마다 오류를 따로 잡아, 실패한 자리는 비워 두고 응답 전체에 "일부만 읽음" 표시를 붙인다. 저장소 목록을 하나도 읽지 못했을 때만 오류로 돌려준다. 그 오류에는 GitHub의 상태 코드와 어떤 종류의 호출이었는지만 담고, GitHub가 보낸 응답 본문은 담지 않는다. 화면은 그 상태 코드를 보여 준다.

검증은 합성 데이터로 한 테스트다. 검사 결과와 커밋 목록 호출이 권한 오류를 내도 PR 두 건이 모두 보이고, "일부만 읽음" 표시가 붙고, 응답 어디에도 GitHub의 오류 본문이 섞이지 않는지 확인한다. 저장소 둘 중 하나의 목록만 실패하면 나머지 저장소는 그대로 보이는지 확인한다. 모든 목록이 실패하면 상태 코드와 호출 종류를 담은 오류가 나는지도 확인한다.
