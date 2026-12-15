# Codex 작업 프롬프트 — M0, M1

> 실행 위치: 개발용 MacBook 또는 실데이터가 없는 PC의 새 저장소 폴더.
> 사전 준비: 새 저장소에 `docs/PRD.md`(이 폴더의 PRD.md)와 루트 `AGENTS.md`(AGENTS.template.md)를 먼저 커밋한다.
> 한 번에 하나씩 넣고, 결과를 확인한 뒤 다음 프롬프트로 넘어간다.

---

## 프롬프트 1 — M0 뼈대

```text
[목표] 원내메모 서버가 켜지고, 잘못된 설정이면 시작을 거부하는 최소 뼈대를 만든다.

[배경] docs/PRD.md의 §6(스택·데이터 모델)과 §7 S2, §9 M0을 따른다. AGENTS.md 규칙을 지킨다.

[범위]
- 생성: app/__init__.py, app/main.py, app/config.py, app/db.py, app/static/index.html(빈 화면 "원내메모"),
  tests/test_config.py, tests/test_db.py, requirements.txt, .gitignore, .env.example, README.md
- 건드리지 말 것: docs/, AGENTS.md

[제약]
- Python 3.12, FastAPI, Uvicorn, sqlite3(표준 라이브러리). 그 외 패키지 추가 금지.
- SQLite 스키마는 PRD §6 데이터 모델 그대로(users, messages, acks, audit_log, closings, settings).
  PRAGMA secure_delete=ON, journal_mode=WAL.
- 설정은 환경변수(.env)로 읽는다: SESSION_SECRET, BIND_HOST, BIND_PORT, ALLOWED_SUBNET, DATA_DIR.
- --dev 모드에서는 127.0.0.1에만 바인딩하고 개발용 비밀값을 자동 생성한다.
- 운영 모드에서 SESSION_SECRET이 비었거나, .env.example 값과 같거나, 32자 미만이면 예외를 내고 종료한다.
- .gitignore에 data/, .env, .venv/ 포함.

[완료 기준]
- python -m app.main --dev 실행 시 http://127.0.0.1:8765 에 "원내메모"가 보인다.
- 운영 모드 + 잘못된 SESSION_SECRET 3가지 경우(빈 값, 예시값, 짧은 값) 모두 시작 거부 테스트 통과.
- 새 DB 생성 시 6개 테이블과 secure_delete=ON 확인 테스트 통과.

[검증] pytest -q 와 ruff check . 를 실행하고 출력을 보여 줘.

[진행 방식] 먼저 파일별 계획만 제시하고, 내가 승인하면 구현해.
```

---

## 프롬프트 2 — M1 로그인과 실시간 대화

```text
[목표] 두 사용자가 로그인해서 같은 "오늘" 대화에 메시지를 주고받고, 시각·순서·답장이 보이게 한다.

[배경] docs/PRD.md §4 F1~F4, §6 API, §9 M1. 현재 M0 뼈대가 있다.

[범위]
- 수정/생성: app/auth.py, app/messages.py, app/ws.py, app/main.py, app/static/(index.html, app.js, style.css),
  scripts/seed_synthetic.py(합성 계정 3개: 테스트원장/doctor, 테스트원무1/staff, 테스트사무장/admin, PIN 111111 등),
  tests/test_auth.py, tests/test_messages.py, tests/test_ws.py
- 건드리지 말 것: docs/, AGENTS.md, 확인·마감 기능(M2 범위)

[제약]
- PIN은 argon2-cffi로 해시(이 패키지 추가 허용). 세션 쿠키 HttpOnly, SameSite=Strict.
- 메시지 시각은 서버가 Asia/Seoul로 부여, 화면에 HH:MM:SS로 표시. 순서는 id 오름차순.
- 본문 최대 2,000자(서버·화면 모두 검사). 본문은 HTML 이스케이프 후 표시.
- 입력창: Enter 전송, Shift+Enter 줄바꿈. Esc 등 어떤 키로도 입력 내용이 지워지지 않는다.
  작성 중인 글은 sessionStorage에만 임시 저장.
- 답장: reply_to_id 저장, 화면에 원문 첫 줄 표시.
- WebSocket 끊기면 상단 "연결 끊김" 표시, 3초마다 재접속, 재접속 시 GET /api/messages?after_id= 로 보충.
- 로그·예외 메시지에 본문을 쓰지 않는다(ID와 길이만).

[완료 기준]
- 테스트: 로그인 성공/실패, 미로그인 전송 401, 2,001자 거부, 순서가 id 순, 답장 연결, WS 두 클라이언트 동시 수신.
- 테스트: 로그 캡처(caplog)에 전송한 본문 문자열이 나타나지 않는다.
- 수동: 브라우저 창 2개에서 각각 다른 계정으로 로그인해 1초 안에 서로 메시지가 보인다.

[검증] pytest -q, ruff check . 결과와, 수동 확인 절차를 단계별로 적어 줘.

[진행 방식] 먼저 계획만 제시하고, 승인 후 구현해.
```

---

## 다음 프롬프트 예정

- 프롬프트 3 (M2): 확인 상태·미확인 집계·수동 마감·자동 삭제. 완료 기준에 "마감 후 DB 파일 바이트에서 합성 본문 문자열 검색 0건" 포함.
- 프롬프트 4 (M3): 민감 패턴 차단, LAN 서브넷 제한, PIN 잠금, CSP.
- 프롬프트 5 (M4): `docs/install-windows.md` — 작업 스케줄러 자동 시작, Edge `--app` 바로가기, 방화벽 인바운드 규칙(LAN만).
