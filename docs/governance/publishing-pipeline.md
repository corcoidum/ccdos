# 승인된 공개 콘텐츠 빌드·발행 규칙

## 입력과 출력

- 입력은 `vaults/CORCOIDUM-Public/`의 Markdown뿐이다.
- `approved` 또는 `published` 상태이며 검증을 통과한 노트만 `content/public/index.json`에 포함한다.
- 같은 승인 집합의 공개 metadata와 사람이 선언한 note 관계만 `content/public/graph.json`에 포함한다.
- `content/public/glossary.json`은 승인된 용어 표시를, `content/public/projects.json`은 승인된 프로젝트와 관련 공개 기록 ID를 담는다.
- 공개 노드와 본문은 `approved` 또는 `published` 상태만 수집한다. 프로젝트 산출물의 `generated`는 Public Vault의 전체 `updated` 중 가장 늦은 시각 한 건이다. Public Vault에 노트를 추가하거나 갱신하면 프로젝트 산출물도 재생성한다.
- 빌드는 본문을 정리하거나 해석하지 않는다. review와 validator가 통과시킨 내용을 정적 index로 변환할 뿐이다.
- 노트 ID는 Public Vault 전체에서 유일해야 하며, 단독 build 실행도 중복 ID를 차단한다.
- `published_at`은 `approved_at`보다 빠를 수 없고, 공개 index는 게시 시각을 우선해 정렬한다.

## 로컬 실행

```powershell
python automation/build_public_content.py
python automation/build_public_content.py --check
python automation/build_public_graph.py
python automation/build_public_graph.py --check
python automation/build_public_glossary.py
python automation/build_public_glossary.py --check
python automation/build_public_projects.py
python automation/build_public_projects.py --check
```

content build는 index를 생성한다. graph, glossary, projects는 먼저 index가 현재 Public Vault와 일치하는지 확인한다. Pull Request에서는 네 산출물의 `--check`가 모두 통과해야 한다.

## CI gate와 수동 대체

`.github/workflows/public-content-gate.yml`은 Public Vault·검증기·생성물 변경 시 architecture 검사, Public 노트 검사, 공개 산출물 검사, 단위 테스트, frontend 검사를 순서대로 실행한다. 이 workflow는 배포하거나 외부 서비스에 데이터를 보내지 않는다.

CI가 중단되면 공개 콘텐츠 검토 체크리스트를 완료하고 로컬 검증과 빌드를 실행한다. 변경된 `content/public/` 산출물은 Pull Request에 포함한다. [공개 콘텐츠 검토 규칙](public-content-review.md)
