/**
 * 운영 시나리오 기능 테스트 — 2026-12 선정 발표 직후 일주일을 화면과 시계로 따라가 봅니다
 *  등장인물: 김교수(플립러닝 선정) · 박교수(미신청) · 최직원(교무처) · 정조교(김교수 대리) · 담당자(hyflip)
 *  1) 화면에서 직접 예약: 선정 교수 8주 우선권, 일반 4주 제한, 직원 촬영 지원 요청, 조교 대리 예약, 중복 칸 비활성
 *  2) 담당자 업무: 지원 요청 확정, 반려(사유 필수)
 *  3) 당일: QR 체크인, 체크인 없으면 노쇼 → 2회째 30일 제한 → 노쇼 해제
 *  4) 마감·자동 처리: 전날 18:00 이후 취소 버튼 숨김, 전날 15시 리마인더, 통계, 학기 종료 + 2년 삭제
 * 실행: npm run e2e:scenarios   (캡처: docs/screenshots/scenarios/, 문제가 있으면 종료 코드 1)
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { start, OWNER } = require('./server.js');

const OUT = path.join(__dirname, '..', 'docs', 'screenshots', 'scenarios');
const PORT = Number(process.env.PORT || 8796);
const base = 'http://localhost:' + PORT;
const SCALE = Number(process.env.SCALE || 1.5);
const KIM = 'kim.prof@hanyang.ac.kr';      // 선정 교수
const PARK = 'park.prof@hanyang.ac.kr';    // 미신청 교수
const CHOI = 'choi.staff@hanyang.ac.kr';   // 직원
const JUNG = 'jung.ta@hanyang.ac.kr';      // 김교수 조교
const T = (s) => s + ':00+09:00';

const results = [];
const check = (group, name, ok, detail) => results.push({ group, name, ok: !!ok, detail: detail || '' });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { server, env } = await start(PORT, T('2026-12-16T10:00'), { seed: false });
  env.ss().getSheetByName('선정교수').appendRow([KIM, '2027-1학기', '경영통계', 'FL-2027-1-001']);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SCALE });
  const problems = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push('JS 오류: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/qrcode|cdnjs|pretendard|ERR_|fonts/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  const shot = (name, full = true) => page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full });
  const mails = (to) => env.state.outbox.filter((m) => m.to === to);
  const row = (id) => env.sheetRows('예약').find((r) => r['예약번호'] === id) || {};
  const rowBy = (email, date, start) => env.sheetRows('예약').find((r) => r['이메일'] === email && r['날짜'] === date && r['시작'] === start) || {};

  async function open(as, p) {
    await page.goto(base + '/?p=' + (p || 'book') + '&as=' + as);
    if (!p || p === 'book') await page.waitForSelector('.studio');
  }
  async function pickSlots(studio, date, from, to) {
    await page.$eval('input[name=studio][value=' + studio + ']', (el) => el.click());
    await page.fill('#date', date);
    await page.dispatchEvent('#date', 'change');
    if (from === undefined) return;
    await page.waitForSelector('.slot[data-m="' + from + '"]:not(:disabled)');
    await page.click('.slot[data-m="' + from + '"]');
    await page.click('.slot[data-m="' + (to - 30) + '"]');
  }
  async function fillForm(o) {
    await page.fill('#name', o.name); await page.fill('#org', o.org);
    await page.selectOption('#shootType', { index: 1 });
    await page.$eval('input[name=userType][value="' + o.userType + '"]', (el) => el.click());
    await page.$eval('input[name=purpose][value="' + (o.purpose || '플립러닝 개발') + '"]', (el) => el.click());
    if (o.support) await page.check('#support');
    await page.check('#agreePrivacy'); await page.check('#agreeRules');
  }
  async function submit() {
    await page.click('#submit');
    await page.waitForSelector('#view-done:not([hidden]) .big-status, #formErr:not([hidden])');
    return (await page.isVisible('#view-done .big-status')) ? await page.textContent('#view-done .big-status') : 'ERR: ' + await page.textContent('#formErr');
  }

  // ───────── 1) 12/16(수) 10:00 — 선정 결과 발표 다음 날, 화면에서 예약 ─────────
  await open(KIM);
  const badge = await page.textContent('#who');
  check('예약', '김교수(선정) 로그인 → "선정 교수 · 56일 앞까지 우선 예약" 표시', /선정 교수/.test(badge) && /56일/.test(badge), badge.trim());
  await pickSlots('ST01', '2027-02-05', 600, 720);
  await fillForm({ name: '김교수', org: '경영대학', userType: '교수' });
  const k1 = await submit();
  check('예약', '김교수: 51일 뒤(2027-02-05) 10:00~12:00 예약 확정', /확정/.test(k1), k1.replace(/\s+/g, ' '));
  await shot('01-kim-priority-done', false);
  check('메일', '김교수 확정 메일 1통(QR 체크인 안내 포함)', mails(KIM).length === 1 && /QR 체크인/.test(mails(KIM)[0].body), mails(KIM).map((m) => m.subject).join(' / '));

  await open(PARK);
  await pickSlots('ST01', '2027-02-05');
  await page.waitForSelector('#slots .note.err');
  const parkErr = await page.textContent('#slots .note.err');
  check('예약', '박교수(미신청): 51일 뒤 날짜 → "28일 이내만" 안내, 시간 칸 없음', /28일/.test(parkErr), parkErr);
  await shot('02-park-limit', false);
  await pickSlots('ST01', '2026-12-18', 600, 660);
  await fillForm({ name: '박교수', org: '공과대학', userType: '교수', purpose: '일반 강의' });
  check('예약', '박교수: 12/18(금) 10:00~11:00 예약 확정', /확정/.test(await submit()));
  await open(PARK);
  await pickSlots('ST01', '2026-12-22', 600, 660);
  await fillForm({ name: '박교수', org: '공과대학', userType: '교수', purpose: '일반 강의' });
  check('예약', '박교수: 12/22(화) 10:00~11:00 예약 확정', /확정/.test(await submit()));

  await open(CHOI);
  await pickSlots('ST01', '2026-12-18');
  await page.waitForSelector('.slot[data-m="600"]');
  const busy = await page.$eval('.slot[data-m="600"]', (el) => el.disabled);
  check('예약', '최직원: 박교수가 잡은 12/18 10:00 칸은 비활성(이름은 안 보임)', busy, '');
  await pickSlots('ST02', '2026-12-18', 840, 900);
  await fillForm({ name: '최직원', org: '교무처', userType: '직원', purpose: '직무·기타', support: true });
  const c1 = await submit();
  check('촬영 지원', '최직원: 촬영 지원 요청(12/18 14:00) → "지원 요청을 보냈습니다"', /지원 요청/.test(c1), c1.replace(/\s+/g, ' '));
  check('메일', '담당자 알림 메일(촬영 지원 요청)', env.state.outbox.some((m) => m.to === 'staff@hanyang.ac.kr' && /촬영 지원 요청/.test(m.subject)));

  await open(JUNG);
  await pickSlots('ST02', '2027-02-05');
  await page.waitForSelector('#slots .note.err');
  await page.check('#proxy');
  await page.fill('#onBehalf', KIM);
  await page.dispatchEvent('#onBehalf', 'change');
  await page.waitForSelector('#proxyNote:not([hidden])');
  const pn = await page.textContent('#proxyNote');
  check('대리 예약', '정조교: "교수님 대신 예약"에 김교수 이메일 → 56일 적용 안내', /56일/.test(pn), pn);
  await page.waitForSelector('.slot[data-m="780"]:not(:disabled)');
  await page.click('.slot[data-m="780"]'); await page.click('.slot[data-m="870"]');
  await fillForm({ name: '정조교', org: '경영학부', userType: '조교(학과·개인)' });
  await shot('03-jung-proxy-form');
  check('대리 예약', '정조교: 김교수 대신 2027-02-05 13:00~15:00 예약 확정', /확정/.test(await submit()));
  const jm = mails(JUNG).pop();
  check('대리 예약', '확정 메일: 조교에게 보내고 김교수 참조', jm && jm.opts.cc === KIM, jm ? jm.to + ' / 참조 ' + jm.opts.cc : '메일 없음');
  check('대리 예약', '시트: 예약 계정=조교, 대리대상이메일=김교수', rowBy(JUNG, '2027-02-05', '13:00')['대리대상이메일'] === KIM);

  // ───────── 2) 담당자 업무 ─────────
  await page.goto(base + '/?p=admin&as=' + OWNER);
  await page.waitForSelector('.tbl');
  await shot('04-admin-pending', false);
  await page.click('.tbl .btn.primary');
  await page.waitForFunction(() => document.querySelector('#nPending').textContent === '0');
  const choi1 = rowBy(CHOI, '2026-12-18', '14:00');
  check('담당자', '촬영 지원 요청 확정(담당자 화면) → 확정 + 결과 메일', choi1['상태'] === '확정' && mails(CHOI).some((m) => /촬영 지원 예약이 확정/.test(m.subject)));
  env.as(PARK);
  const pending = env.call('apiCreateBooking', { studioId: 'ST03', date: '2026-12-23', startMin: 600, endMin: 660, support: true,
    name: '박교수', org: '공과대학', userType: '교수', shootType: '일반 강의', purpose: '일반 강의', agreedPrivacy: true, agreedRules: true });
  env.as(OWNER);
  let rejectErr = '';
  try { env.call('apiAdminReject', pending.id, ''); } catch (e) { rejectErr = e.message; }
  env.call('apiAdminReject', pending.id, '해당 시간 다른 촬영 지원 일정과 겹침');
  check('담당자', '반려: 사유 없으면 거부, 사유 넣으면 반려 + 사유 메일', /사유/.test(rejectErr) && row(pending.id)['상태'] === '반려' &&
    mails(PARK).some((m) => /겹침/.test(m.body)), rejectErr);

  // ───────── 3) 12/18(금) 당일 ─────────
  env.at(T('2026-12-18T10:05'));
  const key = env.sheetRows('스튜디오').find((s) => s['코드'] === 'ST01')['QR키'];
  await page.goto(base + '/?p=checkin&st=ST01&k=' + key + '&as=' + PARK);
  await page.waitForSelector('#go');
  await page.click('#go');
  await page.waitForSelector('text=체크인 완료');
  await shot('05-park-checkin', false);
  check('체크인', '박교수: 10:05 스튜디오 QR → 체크인 완료', rowBy(PARK, '2026-12-18', '10:00')['상태'] === '체크인');
  env.at(T('2026-12-18T15:10'));
  env.call('jobNoShows');
  check('노쇼', '최직원: 14:00 예약에 체크인 없음 → 15:10 노쇼 + 안내 메일', rowBy(CHOI, '2026-12-18', '14:00')['상태'] === '노쇼' &&
    mails(CHOI).some((m) => /노쇼 처리 안내/.test(m.subject)));
  check('노쇼', '박교수 체크인 예약은 노쇼 아님', rowBy(PARK, '2026-12-18', '10:00')['상태'] === '체크인');

  // 12/21(월) 2번째 노쇼 → 30일 제한
  env.at(T('2026-12-18T16:00'));
  env.as(CHOI);
  env.call('apiCreateBooking', { studioId: 'ST04', date: '2026-12-21', startMin: 600, endMin: 660, support: false,
    name: '최직원', org: '교무처', userType: '직원', shootType: '일반 강의', purpose: '직무·기타', agreedPrivacy: true, agreedRules: true });
  env.at(T('2026-12-21T11:10'));
  env.call('jobNoShows');
  const sanc = env.sheetRows('노쇼제재').find((r) => r['이메일'] === CHOI);
  check('노쇼', '최직원: 학기 2번째 노쇼 → 2027-01-20까지 예약 제한', sanc && sanc['제재종료'] === '2027-01-20', sanc ? sanc['제재시작'] + '~' + sanc['제재종료'] : '없음');
  await open(CHOI);
  const banner = await page.isVisible('#sanction') ? await page.textContent('#sanction') : '';
  check('노쇼', '예약 화면 위 제한 안내', /2027-01-20/.test(banner), banner);
  await shot('06-choi-sanction', false);
  env.as(OWNER);
  env.call('apiAdminExcuse', sanc['근거예약번호'], '사전 연락 확인');
  check('노쇼', '담당자 노쇼 해제 → 제한도 함께 해제 + 해제 메일', env.sheetRows('노쇼제재').find((r) => r['이메일'] === CHOI)['상태'] === '해제' &&
    mails(CHOI).some((m) => /제한이 해제/.test(m.subject)));

  // ───────── 4) 마감·자동 처리 ─────────
  env.at(T('2026-12-21T15:00'));
  const before = mails(PARK).length;
  env.call('jobReminders');
  check('자동 처리', '12/21 15시 리마인더 → 박교수(12/22 예약)에게 "오늘 18:00 전까지 취소" 메일', mails(PARK).length === before + 1 && /18:00/.test(mails(PARK).pop().body));
  env.at(T('2026-12-21T17:59'));
  await open(PARK, 'my'); await page.waitForSelector('#myBody .card');
  const canCancel = await page.isVisible('#myBody .card .btn.danger');
  env.at(T('2026-12-21T18:01'));
  await open(PARK, 'my'); await page.waitForSelector('#myBody .card');
  const after = await page.isVisible('#myBody .card .btn.danger');
  check('취소', '전날 17:59에는 "취소" 버튼, 18:01에는 숨김(담당자 연락 안내)', canCancel && !after);
  await shot('07-park-after-deadline', false);

  env.at(T('2026-12-22T02:00'));
  env.call('jobStats');
  const st = env.sheetRows('통계').find((r) => r['월'] === '2026-12' && r['스튜디오'] === '전체');
  const ut = env.sheetRows('이용자구분통계').filter((r) => r['월'] === '2026-12');
  check('자동 처리', '통계 탭: 12월 전체 예약·노쇼 집계', st && Number(st['노쇼']) === 1, st ? '예약 ' + st['예약건수'] + ' · 노쇼 ' + st['노쇼'] + ' · 노쇼율 ' + st['노쇼율'] : '');
  check('자동 처리', '이용자구분통계 탭: 교수·직원 행', ut.some((r) => r['이용자구분'] === '교수' && Number(r['예약건수']) >= 2) && ut.some((r) => r['이용자구분'] === '직원'));
  await page.goto(base + '/?p=admin&as=' + OWNER);
  await page.waitForSelector('#nPending');
  await page.click('.tab[data-v=stats]');
  await page.waitForSelector('text=이용자 구분별');
  await shot('08-admin-stats');

  const total = env.sheetRows('예약').length;
  env.at(T('2029-02-27T03:00'));
  env.call('jobRetention');
  check('보관', '2029-02-27: 아직 삭제 안 함(2026-2학기 종료 2027-02-28 + 2년 전날)', env.sheetRows('예약').length === total);
  env.at(T('2029-03-01T03:00'));
  env.call('jobRetention');
  const purge = env.sheetRows('삭제대장');
  check('보관', '2029-03-01 실행: 2026-2학기 예약 ' + total + '건 삭제', env.sheetRows('예약').length === 0 && purge.some((r) => Number(r['건수']) === total));
  check('보관', '삭제대장에는 번호·건수만(이메일 없음)', !JSON.stringify(purge).includes('@'));
  check('보관', '통계 탭은 개인정보 없이 남음', env.sheetRows('통계').length > 0);

  await browser.close();
  server.close();

  problems.forEach((x) => check('화면', x, false));
  results.forEach((r) => console.log((r.ok ? ' ✅ ' : ' ❌ ') + r.group + ' · ' + r.name + (r.detail ? '  — ' + r.detail : '')));
  const fail = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ 실행: new Date().toISOString(), 통과: results.length - fail.length, 전체: results.length, results }, null, 2) + '\n');
  console.log(`\n${results.length - fail.length}/${results.length} 통과`);
  if (fail.length) process.exit(1);
})().catch((e) => {
  results.forEach((r) => console.log((r.ok ? ' ✅ ' : ' ❌ ') + r.group + ' · ' + r.name));
  console.error(e); process.exit(1);
});
