# ADR-0013: 지식 지도에 프로젝트 노드 추가

**상태:** 제안됨

**날짜:** 2026-12-11

**부분 대체:** [ADR-0004](0004-public-knowledge-graph-foundation.md)의 note-to-note only 범위 결정 (프로젝트 노드에 한해)

## 맥락

[ADR-0012](0012-project-nodes.md)는 `note_kind: project` 노트와 `projects.json`을 도입하면서 지식 지도는 기존 기록 간 계약을 유지하고, 프로젝트를 지도 노드로 넣는 일은 ADR-0004의 범위를 대체하는 별도 ADR 뒤로 미뤘다.

지금 프로젝트와 기록을 잇는 관계는 검증을 거쳐 frontmatter에 선언되지만 지도에는 나타나지 않는다. `automation/build_public_graph.py`는 기록 → 프로젝트 관계를 건너뛰고, 프로젝트 → 기록 관계는 읽지 않는다. 그래서 독자는 프로젝트 카드에서 기록으로는 갈 수 있지만, 지도에서 어떤 기록들이 한 프로젝트를 중심으로 모이는지는 볼 수 없다.

ADR-0004가 non-note node를 미룬 이유는 별도 registry가 새 권위 원천과 검토 수명주기를 요구한다는 점이었다. 프로젝트는 registry가 아니라 `CORCOIDUM-Public`의 note이고, 기록과 같은 검증·개인정보 검토·사람 승인을 거친다(ADR-0012). 따라서 그 이유는 프로젝트에 적용되지 않는다.

규모는 문제가 아니다. 2026-12-11 `origin/main` 기준 `graph.json`은 노드 33개, edge 51개, 29,863바이트(gzip 3,798바이트)이고 승인된 프로젝트는 0개다. [ADR-0006](0006-content-scaling-ladder.md) 사다리 1단 트리거까지 여유가 크다.

## 검토한 선택지

1. **`graph.json`에 프로젝트 노드와 관계를 넣는다.** 노드에 `type`으로 기록과 프로젝트를 구분한다.
2. **`graph.json`은 그대로 두고 지도 화면이 `projects.json`을 함께 읽어 합친다.**
3. **지도에 넣지 않고 프로젝트 카드와 `/garden?project=` 필터만 유지한다.**

선택지 2는 같은 관계를 화면 코드가 두 산출물에서 다시 계산하게 만든다. 어떤 연결이 지도에 그려지는지가 결정론적 산출물에 남지 않아 `--check`와 PR diff로 검토할 수 없다.

선택지 3은 이미 사람이 선언하고 검증한 관계를 지도에서 버린다. ADR-0012가 후속으로 예고한 결정을 뒤집는 것이므로 채택하지 않는다.

선택지 1은 관계의 권위 원천(frontmatter)과 산출물 하나(`graph.json`)를 그대로 유지하고, 지도에 그려지는 모든 연결을 `--check` 대상에 남긴다.

## 결정

- **`graph.json`은 version 3으로 올린다.** 노드 `type`은 `note`와 `project` 두 값만 허용하는 닫힌 집합이다. 노드 필드 집합은 version 2와 같다.
- **노드 집합은 승인·발행된 기록과 승인·발행된 프로젝트의 합집합이다.** 용어(`note_kind: glossary`)는 계속 지도에 들어가지 않는다([ADR-0009](0009-public-glossary-nodes.md) 유지). 노드는 종류와 관계없이 `id` 오름차순으로 정렬한다.
- **프로젝트 노드의 `url`은 `/garden?project=<id>#public-notes`다.** 프로젝트 카드 링크와 같은 경로이며, 프로젝트 전용 상세 화면을 새로 만들지 않는다. 기록 노드의 `url`은 지금처럼 `/garden?note=<id>`다.
- **edge는 선언된 방향 그대로 넣는다.** 프로젝트 → 기록 `related_to`와 기록 → 프로젝트 `demonstrates`·`implemented_by`·`supports`만 들어간다. 이 조합은 `automation/validate_notes.py`가 이미 강제하며, `validate_graph_payload`도 같은 조합을 다시 검사해 프로젝트 → 프로젝트나 허용되지 않은 관계 유형을 거부한다. 역방향 edge를 만들거나 반대쪽 선언을 요구하지 않는다(ADR-0004 유지).
- **`backlinks`는 모든 노드 종류에서 계산한다.** 기록 노드의 `backlinks`에 프로젝트가 출처로 나타날 수 있다.
- **`related_notes`는 이름대로 기록 ID만 담는다.** 프로젝트 → 기록 `related_to`는 프로젝트 노드의 `related_notes`에 그 기록을 넣지만, 기록 노드의 `related_notes`에는 프로젝트 ID를 넣지 않는다. 기록에서 프로젝트로 가는 연결은 `edges`와 `backlinks`로 찾는다. 필드 이름과 내용이 어긋나 화면이 프로젝트를 기록으로 착각하는 일을 막기 위해서다.
- **지도는 프로젝트를 모양으로도 구분한다.** 색만으로 구분하지 않고 노드 모양과 접근 가능한 이름(`프로젝트:` 접두)을 함께 바꾼다. 프로젝트 노드에는 기록 번호를 붙이지 않는다. HTML 목록에서는 프로젝트를 기록 목록과 분리된 묶음으로 둔다.
- **지도에서 프로젝트를 선택하면** 상세 패널은 연결된 기록을 보여 주고, 여는 동작은 노트 모달 대신 노드의 `url`로 이동한다.
- **배치는 기존 결정론적 force layout을 그대로 쓴다.** 프로젝트 노드도 같은 시작 위치 규칙과 계산을 거치며, 같은 `graph.json`은 같은 모양으로 놓인다. 프로젝트용 별도 고리나 고정 위치를 두지 않는다.
- **이번 범위는 `/graph` 화면과 `graph.json`이다.** 기록 상세 모달의 연결 목록, `/garden`, `/lab` 검색, 홈 NOW는 바꾸지 않는다. `index.json`과 `projects.json`의 계약도 바꾸지 않는다.

## 경계

- 관계는 사람이 frontmatter에 선언한 것만 edge가 된다. 본문·태그·제목에서 관계를 추론하지 않으며 LLM, embedding, 외부 API, database를 쓰지 않는다.
- 승인·발행된 프로젝트와 기록만 노드가 된다. `draft`·`review`·`archived` 프로젝트와, 그런 프로젝트를 향한 관계는 공개 산출물에 나타나지 않는다.
- 이 변경은 노트 파일을 수정하지 않는다. 기존 기록과 프로젝트의 승인 증적을 건드리지 않으며, 지도에 생기는 변화는 `graph.json` diff로 검토한다.
- `ClinicOps-Local`, `CORCOIDUM-Core` 콘텐츠는 소비하지 않는다.
- 검증 fixture는 합성 데이터만 쓴다. 실제 프로젝트 노트 본문을 테스트에 복사하지 않는다.

## 결과

독자는 지도에서 한 프로젝트를 중심으로 모인 기록을 보고, 프로젝트 노드에서 프로젝트 카드와 같은 기록 목록으로 이동할 수 있다. 관계의 권위 원천과 산출물은 하나씩 그대로이므로 새 검토 절차가 늘지 않는다.

승인된 프로젝트가 0개인 동안 `graph.json`의 변화는 version 번호뿐이다. 첫 프로젝트가 승인되는 PR에서 지도에 생기는 노드와 edge가 `graph.json` diff로 함께 드러난다.

version 3은 노드 `type`에 새 값을 더하므로, 같은 PR에서 `site/src/graph-view.ts`의 `PublicGraphNode` 타입과 지도 노드 필터(현재 `index.json`의 기록 ID만 남긴다)를 함께 바꿔야 한다. 구현 PR의 수용 기준은 다음과 같다.

- `python automation/build_public_graph.py --check` 통과
- 합성 fixture로 프로젝트 노드, 허용된 4가지 관계, 거부되는 프로젝트 → 프로젝트 관계, `related_notes`의 기록 전용 규칙을 검사하는 unittest
- 프로젝트 노드의 모양·접근 가능한 이름·이동 경로를 검사하는 Playwright 회귀
