# Runbook: Discord 작업 완료(#DONE) 노트

## 자동 노트 (기본 경로)

main에 Pull Request가 **병합될 때마다** GitHub Actions(`.github/workflows/done-note.yml`)가
`#DONE`에 노트 한 건을 올린다. PC를 켜 둘 필요가 없고, 폰에서 병합해도 올라간다.

```
✅ 작업 완료 · #55
PC 지식 지도: 마우스 휠로 확대·축소
영역: 사이트 · <PR 링크>
```

- 담는 것: PR 제목·번호·링크, 바뀐 영역(사이트/공개 기록/문서/자동화/테스트/운영 설정/기타). PR 본문과 코드는 옮기지 않는다.
- 병합되지 않고 닫힌 PR, 포크에서 온 PR은 올리지 않는다.
- 보내기 전에 민감 패턴 검사를 거치고, 걸리면 보내지 않고 작업이 실패로 표시된다.
- `@everyone`·역할 mention은 해석하지 않아 아무도 호출되지 않는다.
- 결정 근거: `docs/adr/0011-automatic-done-notes.md`.

### 1회 설정 (GitHub)

1. Discord `#DONE` 채널 → 채널 설정 → **연동 → 웹후크 → 새 웹후크** → **웹후크 URL 복사**.
2. GitHub 저장소 → Settings → Secrets and variables → Actions → **New repository secret**
   → 이름 `DISCORD_DONE_WEBHOOK_URL`, 값에 URL을 붙여 넣는다.
3. secret이 없으면 작업은 `SKIP`으로 끝나고 실패하지 않는다.

URL은 채팅·이슈·커밋에 붙여 넣지 않는다. 노출되면 채널에서 웹후크를 삭제하고 새로 발급한 뒤 secret을 바꾼다.

끄려면 저장소 Actions 탭에서 "Post done note" workflow를 Disable 하거나 secret을 지운다.

## 수동 노트 (PC, 병합 밖의 작업)

작업을 마칠 때마다 `#DONE` 채널에 짧게 기록을 올리는 아웃바운드 루틴이다. 채널을 읽지 않고 쓰기만 하므로 봇이 아니라 **webhook**을 쓴다. 배포 상태 알림(`notify_discord.py`)과 같은 전송 방식(403 회피 User-Agent)을 재사용한다.

### 1회 설정 (PC)

1. Discord에서 `#DONE` 채널 → 채널 설정(톱니) → **연동 → 웹후크 → 새 웹후크** → 이름 지정 → **웹후크 URL 복사**.
2. URL을 로컬 환경변수로만 보관한다(저장소·CI에 넣지 않는다):

```powershell
[Environment]::SetEnvironmentVariable("DISCORD_DONE_WEBHOOK_URL", "<웹후크 URL>", "User")
```

이 URL은 CI 상태 알림용 `DISCORD_WEBHOOK_URL`과 **다른 채널**이므로 별도로 둔다.

### 사용

기본은 전송하지 않고 미리보기만 출력한다(`--send`를 줘야 실제 게시).

```powershell
# 1) 한 줄 완료 노트 — 가장 짧은 경로
python automation\post_done_note.py --message "hero 이미지 잘림 수정 배포 완료" --send

# 2) 제목 + 한 줄
python automation\post_done_note.py --title "작업 완료" --message "가치 필터·읽기 모달 배포" --send

# 3) 최근 커밋에서 초안 자동 생성 (미리보기 후 --send)
python automation\post_done_note.py --title "작업 완료" --since <직전-커밋>
```

- `--message` 가 가장 우선한다(짧은 완료 노트에 적합). 없으면 `--summary-file`, 그것도 없으면 `git log`로 커밋 제목을 모아 초안을 만든다.
- `--since` 를 생략하면 마지막 git 태그 이후, 태그가 없으면 최근 10개 커밋을 대상으로 한다.
- 전송 전에 민감 패턴(토큰·전화번호·주민번호·이메일)을 한 번 더 검사하고, 하나라도 걸리면 전송을 거부한다.
- Discord 2000자 제한을 넘으면 잘라내고 말줄임표를 붙인다.

## 경계 규칙

- 완료 노트는 공개 저장소(GitHub)의 변경 요약만 담는다. 현장·개인 정보, 비밀값은 넣지 않는다.
- 수동 노트는 `--send` 없이 먼저 돌려 미리보기로 확인한 뒤 게시한다.
- 자동 게시는 **사람이 병합한 PR의 제목·번호·링크·영역**에 한한다. 그 밖의 내용을 자동으로 올리지 않는다.

## 문제 해결

- `403` — 웹후크 URL이 폐기되었거나 잘못되었다. 채널에서 웹후크를 다시 발급한다.
- `FAIL: DISCORD_DONE_WEBHOOK_URL is required with --send` — 환경변수가 설정되지 않았다.
- Actions 로그의 `SKIP: DISCORD_DONE_WEBHOOK_URL is not configured` — GitHub secret이 아직 없다.
- `FAIL: message matches '...'` — 노트에 민감 패턴이 있다. 해당 부분을 제거한다.
