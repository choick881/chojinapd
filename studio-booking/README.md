# HY FLIP 셀프스튜디오 예약 웹앱 (v1.1.0)

**학교 구글 계정이 있으면 누구나**(교수·강사·직원·학과/개인 조교) 셀프스튜디오 10곳을 웹에서 직접 예약하고, 중복 차단·QR 체크인·노쇼 제재·메일 안내·이용 통계가 자동으로 처리되는 **Google Apps Script 웹앱**입니다.
(기능정의서 v0.1 모듈 B)

- **이용**: @hanyang.ac.kr 계정 누구나 (플립러닝 미신청 교수 포함). 예약 시 이용자 구분 선택, 조교는 ‘교수님 대신 예약’ 가능
- **우선권**: 플립러닝 개발 선정 교수(‘선정교수’ 탭)는 8주, 그 외 4주 앞까지. 조교가 선정 교수 대신 예약하면 교수님 기준 8주
- **설치·소유**: HY FLIP 부서 공동계정 **`hyflip@hanyang.ac.kr`** (신청 모듈과 같은 계정. 시트·캘린더·메일 발신만 이 계정 소유 — 예약자를 제한하지 않음) · 외부 DB 없음
- 저장: 구글 시트 / 일정: 스튜디오별 구글 캘린더(유일한 기준) / 발송: 메일

| 화면 | 주소 |
| --- | --- |
| 예약하기 | `웹앱주소` |
| 내 예약 | `웹앱주소?p=my` |
| QR 체크인 | `웹앱주소?p=checkin&st=ST01&k=…` (QR로 접속) |
| 담당자 | `웹앱주소?p=admin` |

## 바로가기
- ⭐ **모듈 A·B 통합안내서(이용자·담당자)**: [../docs/HYFLIP_통합안내서.md](../docs/HYFLIP_통합안내서.md)
- ⭐ **자동 점검 → 실제 예약 주소까지**: [docs/자동점검_실행.md](docs/자동점검_실행.md) (`src/StudioTools.js`)
- ⭐ **브라우저만으로 설치: [설치파일/](설치파일/README.md) 8개 붙여넣기** (순서: [docs/테스트사본_만들기.md](docs/테스트사본_만들기.md))
- 설치: [docs/배포가이드.md](docs/배포가이드.md) · 배포 자동화: [docs/배포자동화.md](docs/배포자동화.md)
- 운영: [docs/운영매뉴얼.md](docs/운영매뉴얼.md) · 시트 직접 입력: [docs/시트_직접입력_가이드.md](docs/시트_직접입력_가이드.md) · 2027-1 설정값: [docs/설정값_2027-1.md](docs/설정값_2027-1.md)
- 정의서 검토(10항목 구현 확인표 포함): [docs/기능정의서_검토의견.md](docs/기능정의서_검토의견.md) · 변경내역: [v1.1.0](docs/변경내역_v1.1.0.md)
- ⭐ 운영 시나리오 기능 테스트 결과: [docs/테스트결과_시나리오.md](docs/테스트결과_시나리오.md)
- 이용수칙 샘플(화면·게시용): [docs/이용수칙_샘플.md](docs/이용수칙_샘플.md)
- 진행 계획: [docs/plans/PLAN_studio-booking.md](docs/plans/PLAN_studio-booking.md)
- 화면 캡처: [docs/screenshots](docs/screenshots) · 12/4 점검표: [docs/1204-checklist.html](docs/1204-checklist.html)

## 폴더 구조

```
src/                 ← Apps Script로 올라가는 코드 (clasp rootDir)
  Rules.js           예약 규칙(순수 함수) — 테스트 대상
  Db.js              시트 읽기·쓰기, 설정, 공휴일
  Booking.js         예약·변경·취소·QR 체크인 (이용자 API)
  Admin.js           담당자 API
  Jobs.js            시간 트리거: 노쇼, 리마인더, 통계, 보관기간 삭제
  Mail.js            자동 메일 문구
  Setup.js           최초 설치(setup)
  Code.js            웹앱 진입점(doGet)
  StudioTools.js     실제 구글 환경 자동 점검 도구(테스트 준비·점검·정리·실제 준비)
  ui/*.html          화면
test/                ← 규칙 단위 + 가짜 시트·캘린더 통합 + 자동 점검 도구 + 배포 자료 테스트
preview/             ← 로컬 미리보기 서버, 화면 자동 점검·운영 시나리오(Playwright)
scripts/             ← 구글 설정 마법사, clasp 배포(test/prod), 배포 자료(QR·안내문), 설치 꾸러미, 문법 검사
설치파일/            ← 붙여넣기용 설치 꾸러미 8개(npm run bundle로 src/에서 생성, 직접 고치지 않음)
```

## 자동 테스트

```bash
cd studio-booking
npm install
```

```bash
npm test          # 58개 테스트, 인터넷·구글 계정 필요 없음
```

```bash
npm run check     # 문법 검사만
```

```bash
npm run bundle    # src/ 를 고친 뒤 설치파일/ 다시 만들기(자동 테스트가 최신인지 확인)
```

```bash
npm run preview
```
→ http://localhost:8787/?p=book (실제 서버 코드를 가짜 시트·캘린더로 실행. `?as=이메일`로 계정 전환, 메일은 `/__outbox`)

```bash
npm run shots
```
→ 예약·대리 예약·체크인·담당자 화면을 자동으로 클릭해 점검하고 `docs/screenshots`에 캡처(375·768·1440px). 문제가 있으면 목록을 출력하고 실패합니다.

```bash
npm run e2e:scenarios
```
→ 선정 교수·미신청 교수·직원·조교 4명이 일주일 동안 예약·체크인·노쇼·제재·마감·리마인더·2년 뒤 삭제까지(29개 항목). 캡처는 `docs/screenshots/scenarios`.

```bash
npm run dist -- https://script.google.com/a/macros/hanyang.ac.kr/s/…/exec
```
→ 예약 주소 점검 + 예약 QR(png·svg) + 교직원·선정 교수 안내 메일, 공문, 배너, 출입문 안내문 → `docs/배포/`

GitHub에 올리면 `.github/workflows/studio-test.yml`이 같은 테스트를 자동으로 돌립니다.
배포는 `.github/workflows/studio-deploy.yml`에서 버튼을 눌러야만 실행됩니다([배포자동화.md](docs/배포자동화.md)).

## 12/4 점검표 중 자동으로 확인되는 항목

| 점검 항목 | 자동 테스트 | 실제 구글 자동 점검 | 비고 |
| --- | --- | --- | --- |
| 개인 Gmail 접근 거부 | ✅ | – | 실제 도메인 판정은 사람 확인 |
| 같은 시간 동시 예약 → 한 명만 | ✅ | ✅ | 잠금(LockService)은 실제 환경에서 2명 동시 클릭 |
| 담당자 종일 일정(점검)이 예약을 막음 | ✅ | ✅ | |
| 1인 1일 8시간(지원 요청 임시 점유 포함) | ✅ | ✅ | |
| 일반 4주 / 선정 교수 8주 | ✅ | ✅ | |
| 조교 대리 예약·교수 참조 메일·교수 체크인 | ✅ | ✅ | 담당자 알림 메일에 다른 주소가 있을 때 |
| 촬영 지원 → 담당자 확정 / 반려 사유 필수 | ✅ | ✅ | |
| QR 체크인(키·시간 창) | ✅ | ✅ | 운영시간에 실행할 때. 휴대폰 카메라 읽기는 사람 |
| 노쇼 → 2회째 30일 제한 → 해제 | ✅ | ✅ | 10:30 이후 실행할 때 |
| 전날 18:00 이후 취소 버튼 숨김 | ✅ | – | |
| 리마인더·통계·이용자구분통계 | ✅ | ✅ | |
| 학기 종료 + 2년 삭제, 삭제대장에 개인정보 없음 | ✅ | 날짜 계산만 | 실제 삭제는 2029년 |
| **메일 실제 도착·스팸, 캘린더 앱 표시, QR 인쇄** | ❌ | 👀 | [12/4 점검표](docs/1204-checklist.html) |
