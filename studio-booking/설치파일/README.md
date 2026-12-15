# 설치파일 — 브라우저만으로 예약 모듈 설치하기 (v1.1.0)

이 폴더의 파일 **8개**를 Apps Script 편집기에 붙여넣으면 설치가 끝납니다. (`src/` 폴더의 파일 16개를 합친 것과 내용이 같습니다)

> ⚠️ **크롬 자동 번역을 꼭 끄세요.** 주소창 오른쪽 번역 아이콘 → **원본 보기**. 번역된 화면에서 복사하면 코드 글자가 바뀌어 동작하지 않습니다.
> ✅ 모든 작업은 **hyflip@hanyang.ac.kr**로 로그인한 브라우저에서 합니다.

## 순서
1. https://script.google.com → **새 프로젝트** → 이름을 `HY FLIP 셀프스튜디오 예약`으로 바꿉니다(테스트용이면 `… (테스트)`).
2. 아래 표의 원문 링크를 하나씩 열어 **Ctrl+A → Ctrl+C**, 편집기의 같은 이름 파일에 **전체 덮어쓰기**, 💾 저장(Ctrl+S).
3. 함수 선택 칸에서 `prepareRealSheet`(실제용) 또는 `prepareTestCopy`(테스트용)를 고르고 **▶실행** → 권한 허용.
4. 실행 로그의 관리 시트 주소를 엽니다. 다음 단계는 [자동점검_실행.md](../docs/자동점검_실행.md).

| # | 편집기 파일 이름 | 없으면 만드는 법 | 원문(열어서 전체 복사) |
| --- | --- | --- | --- |
| 1 | `Code.gs` | 처음부터 있음 — 안의 내용을 **모두 지우고** 붙여넣기 | [Code.gs](https://raw.githubusercontent.com/choick881/chojinapd/claude/eager-edison-cx9qfe/studio-booking/설치파일/Code.gs) |
| 2 | `ui/Styles` | 파일 옆 **+ > HTML**, 이름 `ui/Styles` (슬래시 포함) | [Styles.html](https://raw.githubusercontent.com/choick881/chojinapd/claude/eager-edison-cx9qfe/studio-booking/설치파일/ui/Styles.html) |
| 3 | `ui/Common` | 파일 옆 **+ > HTML**, 이름 `ui/Common` (슬래시 포함) | [Common.html](https://raw.githubusercontent.com/choick881/chojinapd/claude/eager-edison-cx9qfe/studio-booking/설치파일/ui/Common.html) |
| 4 | `ui/App` | 파일 옆 **+ > HTML**, 이름 `ui/App` (슬래시 포함) | [App.html](https://raw.githubusercontent.com/choick881/chojinapd/claude/eager-edison-cx9qfe/studio-booking/설치파일/ui/App.html) |
| 5 | `ui/AppJs` | 파일 옆 **+ > HTML**, 이름 `ui/AppJs` (슬래시 포함) | [AppJs.html](https://raw.githubusercontent.com/choick881/chojinapd/claude/eager-edison-cx9qfe/studio-booking/설치파일/ui/AppJs.html) |
| 6 | `ui/Checkin` | 파일 옆 **+ > HTML**, 이름 `ui/Checkin` (슬래시 포함) | [Checkin.html](https://raw.githubusercontent.com/choick881/chojinapd/claude/eager-edison-cx9qfe/studio-booking/설치파일/ui/Checkin.html) |
| 7 | `ui/Admin` | 파일 옆 **+ > HTML**, 이름 `ui/Admin` (슬래시 포함) | [Admin.html](https://raw.githubusercontent.com/choick881/chojinapd/claude/eager-edison-cx9qfe/studio-booking/설치파일/ui/Admin.html) |
| 8 | `appsscript.json` | ⚙ 프로젝트 설정 > **"편집기에서 'appsscript.json' 매니페스트 파일 표시"** 체크 | [appsscript.json](https://raw.githubusercontent.com/choick881/chojinapd/claude/eager-edison-cx9qfe/studio-booking/설치파일/appsscript.json) |

- 이름은 대소문자·슬래시까지 똑같이 맞춥니다. 확장자(`.gs`, `.html`)는 편집기가 자동으로 붙입니다.
- 예전에 파일 16개로 설치한 프로젝트는 `Rules`·`Db` 등 스크립트 파일 8개를 지우고 `Code.gs` 하나로 바꿔도 됩니다(같은 함수가 두 번 있으면 오류).
- 코드가 바뀌면 이 폴더 파일만 다시 붙여넣고 **배포 관리 → ✏️ → 새 버전**으로 갱신합니다(주소·QR 그대로).
- 다른 방법: GitHub 저장소 화면 **Code → Download ZIP** → 압축을 풀고 `studio-booking/설치파일/` 폴더의 파일을 메모장으로 열어 복사해도 됩니다.
