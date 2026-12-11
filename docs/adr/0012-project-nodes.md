# ADR-0012: 공개 프로젝트 노드

**상태** 제안됨

**날짜** 2026-12-08

## 맥락

`/projects`의 대표 사례와 Phase 타임라인은 이 사이트를 어떻게 만들었는지 보여 준다. 다른 프로젝트를 찾거나, 프로젝트의 현재 상태와 다음 단계, 그 뒤에 있는 공개 기록을 한곳에서 볼 수 있는 경로가 필요하다.

## 결정

- [ADR-0009](0009-public-glossary-nodes.md)와 같은 방식으로 `CORCOIDUM-Public`의 Markdown 노트에 `note_kind: project`를 선언한다. `project_status`는 필수이고, `problem`, `boundary`, `next_step`은 선택 필드다. 프로젝트도 같은 메타데이터 검증, 개인정보 검토, 사람 승인 절차를 거친다.
- 2026-12-10 사람 결정에 따라 프로젝트 카드에 저장소 링크를 두지 않으며, 모든 노트의 frontmatter에서 `repo_url`을 금지한다.
- 승인·발행된 프로젝트는 `projects.json`에 담는다. `growing`, `seed`, `paused`, `shipped` 순으로 배치하고, 같은 상태에서는 최근에 갱신한 프로젝트부터 보여 준다. 갱신 시각도 같으면 ID 오름차순으로 정렬한다.
- 공개 프로젝트와 공개 기록을 잇는 관계는 프로젝트 → 기록의 `related_to`와 기록 → 프로젝트의 `demonstrates`, `implemented_by`, `supports`만 허용한다. 검증기는 프로젝트가 포함된 그 밖의 조합을 거부한다. 프로젝트 쪽에서 관계를 선언하면 기존 기록의 승인 증적을 보존할 수 있다. 두 방향에서 모은 기록 ID는 중복을 제거하고 정렬한다. 프로젝트 카드의 링크는 `/garden?project=<id>#public-notes`를 연다.
- 이 PR은 지식 지도의 기존 기록 간(note-to-note) 계약을 유지한다. 별도 ADR이 ADR-0004의 범위를 대체한 뒤, 후속 PR에서 프로젝트를 지식 지도 노드로 추가한다. [ADR-0004](0004-public-knowledge-graph-foundation.md), [ADR-0009](0009-public-glossary-nodes.md)
- `/projects`는 공개 프로젝트 카드, CORCOIDUM OS 대표 사례, Phase 타임라인을 담은 ‘이 사이트를 만든 과정’ 순서로 배치한다. 홈의 NOW는 같은 산출물에서 진행 중인 프로젝트 최대 3개를, 공개 인덱스에서 최신 기록 최대 3편을 가져온다. 기준일은 Public Vault의 `approved`·`published` 노트 중 `updated` 최댓값이다.
- Markdown frontmatter와 Git이 공개 콘텐츠의 권위 원천이다. `projects.json`은 같은 원천에서 생성하는 정적 산출물이며, `--check`로 재현성을 검증한다. 빌드는 로컬 파일만 읽는다. [ADR-0006](0006-content-scaling-ladder.md)

## 결과

작성자는 프로젝트 노트에서 관련 공개 기록을 연결할 수 있고, 독자는 프로젝트 카드에서 해당 기록으로 이동할 수 있다. 프로젝트 상태와 최근 기록은 홈페이지의 NOW에도 자동으로 반영된다. 주간 검토는 30일을 넘긴 승인·발행 상태의 진행 중 프로젝트와 승인 후 7일을 넘겨 발행 시각이 비어 있는 노트의 ID와 기준 시각을 표시한다.
