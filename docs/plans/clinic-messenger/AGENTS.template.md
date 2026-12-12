# AGENTS.md — 원내메모 (clinic-messenger)

> 이 파일은 템플릿이다. 새 저장소 루트에 `AGENTS.md`로 복사해서 쓴다.
> (ccdos 안에서는 Codex가 읽지 않도록 `.template` 이름을 유지한다.)

## 목적
원내 LAN 전용, 당일 확인·당일 삭제 메시지 도구. 상세 요구사항은 `docs/PRD.md`.

## 명령
- 설치: `python -m venv .venv` → `.venv\Scripts\activate` (Windows) / `source .venv/bin/activate` (macOS) → `pip install -r requirements.txt`
- 실행(개발): `python -m app.main --dev` (127.0.0.1:8765, 합성 데이터)
- 테스트: `pytest -q`
- 린트: `ruff check .`

## 구조
- `app/` 서버(FastAPI), `app/static/` 화면(바닐라 HTML/CSS/JS, 빌드 없음)
- `tests/` pytest, `scripts/` 합성 데이터 생성
- `docs/` PRD·설치 문서·결정 기록
- `data/` 실행 시 생성되는 SQLite. **Git 제외**

## 규칙
- Python 3.12, 타입 힌트, 주석은 한국어.
- 날짜·시각은 항상 `Asia/Seoul` 기준으로 서버에서 계산한다. `datetime.now()` 단독 사용 금지.
- 메시지 순서는 DB 자동 증가 ID로만 정한다. 클라이언트 시각을 신뢰하지 않는다.
- 새 패키지는 추가 전에 이유를 적고 확인을 받는다. 허용 목록: fastapi, uvicorn, argon2-cffi, pytest, httpx, ruff.
- 외부 CDN·웹폰트·분석 스크립트 금지. 모든 정적 파일은 로컬에서 제공.
- 변경 후 `pytest -q`와 `ruff check .` 결과를 보고한다.
- 한 작업은 한 목표. PRD의 단계(M0~M5) 범위를 넘는 기능을 스스로 추가하지 않는다.

## 절대 금지
- 메시지 본문을 로그·감사 로그·예외 메시지·테스트 스냅숏에 기록하지 않는다(ID와 길이만).
- 메시지 백업·내보내기·검색·영구 보관 기능을 만들지 않는다.
- 파일·이미지 첨부, 외부 API 호출, AI 기능을 넣지 않는다.
- 서버를 `0.0.0.0`에 기본 바인딩하지 않는다.
- 실제 환자·직원 이름, 주민번호, 연락처, 차트번호를 코드·테스트·커밋에 쓰지 않는다. 테스트 이름은 `테스트원장`, `테스트원무1` 같은 합성 값만.
- `data/` 폴더와 `.env`를 읽거나 커밋하지 않는다.

## 완료 보고 형식
1. 바꾼 파일 목록
2. 실행한 명령과 결과(출력 일부)
3. PRD 완료 기준 중 충족한 것 / 못 한 것
4. 사람이 확인해야 할 것
