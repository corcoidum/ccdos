# ADR-0014: 소유자 전용 사이버 오피스는 접근 통제를 edge에 둔다

**상태:** 제안됨 — 이 ADR을 담은 Pull Request가 병합되면 승인된다

**날짜:** 2026-12-14

**사람 결정:** 입장은 이메일 일회용 PIN, 소유자만, 소리 없음 (2026-12-14)

**설계 문서:** [사이버 오피스 설계안](../architecture/cyber-office-design.md)

## 맥락

소유자는 이 사이트 안에 공개 메뉴에 없는 별도 공간을 두고, 여러 저장소의 Pull Request 진행 상황을 아이소메트릭 사무실과 캐릭터 애니메이션으로 보고 싶어 한다. 입장은 비밀번호처럼 소유자만 할 수 있어야 한다.

이 저장소와 사이트 번들은 공개다. 그래서 다음은 보호 수단이 되지 못한다.

- 숨긴 URL: 경로 이름이 소스와 번들에 그대로 보인다.
- 브라우저에서 확인하는 비밀번호: 비교 코드와 해시가 번들에 들어가고, 화면에 띄울 데이터도 함께 내려간다.

보호해야 할 것은 화면이 아니라 데이터다. 비공개 저장소의 PR 제목·상태는 공개 지식 지도와 다른 등급이다.

## 검토한 선택지

1. **클라이언트 비밀번호.** 구현은 가장 쉽지만 위 이유로 보호가 되지 않는다. 채택하지 않는다.
2. **Worker Basic Auth.** 비밀번호를 Worker secret으로 두고 `/office`와 `/api/office/*`를 Worker가 막는다. 서버 쪽 검증이라 1보다 낫지만, 비밀번호 대입 방어·세션 만료·로그아웃을 직접 만들어야 하고 [ADR-0001](0001-small-maintainable-stack.md)의 작은 스택 원칙과 어긋난다.
3. **Cloudflare Access + Worker 이중 확인.** 사이트 앞단(Cloudflare Zero Trust)에서 소유자 이메일 일회용 PIN으로만 통과시키고, Worker는 Access가 붙인 JWT(`Cf-Access-Jwt-Assertion`)를 다시 검증한 뒤에만 데이터를 준다. 로그인·세션·차단을 Cloudflare가 맡고, 저장소에는 비밀번호가 없다.

## 결정

선택지 3을 채택한다. 선택지 2는 Access를 쓸 수 없게 될 때의 예비안으로만 남긴다.

- 경로: 화면 `/office`, 데이터 `/api/office/*`. 둘 다 Access 정책 대상이다.
- Worker는 `/api/office/*`에서 JWT 서명(팀 도메인의 공개키)·`aud`·만료를 확인하고, 실패하면 데이터 없이 `401`을 돌려준다. `*.workers.dev` 주소처럼 Access를 거치지 않는 경로로 들어와도 데이터가 나가지 않게 하기 위해서다.
- 데이터는 Worker가 GitHub REST를 **읽기 전용 fine-grained token**(Worker secret)으로 읽어 허용 필드만 내보낸다. token은 브라우저에 가지 않는다.
- 화면은 읽기 전용이다. 병합·승인·라벨·draft 전환 버튼을 만들지 않는다. 링크는 GitHub PR로만 나간다.
- `/office` 번들은 공개 화면과 분리해 그 경로에서만 불러온다. 검색 색인(`noindex`)·사이트맵·내비게이션·지식 지도에 넣지 않는다.

## 경계

- 이 ADR은 비공개 데이터를 **화면에 보여 주는** 것만 정한다. 저장·수정·쓰기 API는 범위 밖이다.
- 환자·직원·기관 정보는 대상 저장소에도 없어야 하며, 오피스는 PR 메타데이터(번호·제목·상태·CI·작성자 종류·경과일)만 다룬다.
- 공개 노트 승인 게이트(ADR-0010)와 공개 콘텐츠 검토 규칙은 바뀌지 않는다. 오피스 데이터는 공개 산출물(`content/public/*`)에 들어가지 않는다.
- 실시간은 폴링(30초)으로 시작한다. webhook·Durable Object·SSE는 폴링 비용이 실측으로 문제될 때 별도 ADR로 다룬다.

## 결과

- 소유자는 이메일 PIN 한 번으로 들어가고, 저장소·번들 어디에도 비밀번호가 없다.
- Cloudflare Zero Trust 설정과 GitHub token 발급은 사람이 한다. 설정이 빠진 상태로 배포돼도 Worker JWT 검증 때문에 데이터는 나가지 않는다.
- 새 secret `OFFICE_GITHUB_TOKEN`과 새 변수 `OFFICE_ACCESS_AUD`·`OFFICE_ACCESS_TEAM_DOMAIN`(비밀 아님)이 배포 runbook에 추가돼야 한다. 렌더링은 이미 쓰는 three.js로 하므로 새 production 의존성은 없다.
