/**
 * 샘플F 화면 점검 — 공문 접수 신청서(프로그래밍언어론, 비식별)를 담당자가 '공문가져오기'로 미리 채워 두면,
 * 교수님이 '내 신청서'에서 열어 동의·과목·개발구분·촬영방식만 채우고 제출하는 흐름.
 * 실행: npm run e2e:sampleF   (캡처: docs/screenshots/sampleF/, 문제가 있으면 종료 코드 1)
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { start } = require('./server.js');
const s = require('../test/fixtures/sampleF-2027-1.json');

const OUT = path.join(__dirname, '..', 'docs', 'screenshots', 'sampleF');
const TOOLS = path.join(__dirname, '..', 'tools', 'HyflipTools.gs');
const PORT = Number(process.env.PORT || 8799);
const base = 'http://localhost:' + PORT;
const SCALE = Number(process.env.SCALE || 1.5);
const STAFF = 'hyflip@hanyang.ac.kr';
const PROF = 'test.prof.f@hanyang.ac.kr';
const S = (v) => String(v == null ? '' : v).trim();

const results = [];
const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail: detail || '' });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { server, env } = await start(PORT, { seed: false, extra: [TOOLS] });
  env.sheet('개설과목').appendRow(s.courseRow);

  // ── 담당자: 공문가져오기 탭에 붙여넣고 실행 ──
  env.setUser(STAFF);
  env.g.importPaperApps();
  const tab = env.ss.getSheetByName('공문가져오기');
  tab.appendRow([PROF, JSON.stringify(s.data), '']);
  const log = env.g.importPaperApps();
  check('담당자: 공문가져오기 실행 → 임시저장 1건', /^✅ 임시저장 TMP-/.test(S(tab._get(2, 3))), S(tab._get(2, 3)).slice(0, 40));
  check('담당자: 메일 발송·접수 없음', env.state.mails.length === 0 && env.sheet('신청목록').records().length === 0, log.split('\n').pop());

  const browser = await chromium.launch();
  const problems = [];
  const shot = async (page, name, full = true) => {
    await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full });
    await page.waitForTimeout(200);
  };
  const watch = (page) => {
    page.on('pageerror', (e) => problems.push('JS 오류: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/fonts|cdnjs|ERR_|favicon/i.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('dialog', (d) => d.accept());
  };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SCALE, isMobile: true, hasTouch: true });
  const pdfCtx = await browser.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: SCALE });
  const next = async (p) => { await p.click('.navbar button.primary:has-text("다음")'); await p.waitForTimeout(250); };
  const step = (p) => p.$eval('.step-head h2', (el) => el.textContent);
  const errText = async (p) => ((await p.$('#errTop')) ? S(await p.textContent('#errTop')) : '');

  // ── 교수님: 내 신청서 → 열기 ──
  const p = await ctx.newPage(); watch(p);
  await p.goto(base + '/?as=' + PROF);
  await p.waitForSelector('.app-row:not(.head)');
  const rows = await p.$$eval('.app-row:not(.head)', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  check('교수님 내 신청서: 프로그래밍언어론 (미제출) 1건', rows.length === 1 && /프로그래밍언어론/.test(rows[0]) && /미제출|작성 중/.test(rows[0]), rows.join(' / ').slice(0, 80));
  await shot(p, 'F-1-home');
  await p.click('.app-row button:has-text("열기")');
  await p.waitForSelector('.step-head');
  const note = S(await p.textContent('.notice.imported').catch(() => ''));
  check('열면 안내 상자: 담당자가 공문 신청서를 옮겨 둠', /공문 접수분 신청서 내용을 옮겨 두었습니다/.test(note), note.slice(0, 50));

  // 1. 동의는 교수님이 직접
  await next(p);
  check('동의 없이 다음 → 막힘(동의는 교수님 본인)', /필수 동의/.test(await errText(p)), (await errText(p)).slice(0, 40));
  await p.check('[data-p="consent.required"]');
  await next(p);

  // 2. 기본정보: 내용은 채워져 있고, 과목·개발구분·촬영방식만 비어 있음
  const vals = {
    prof: await p.inputValue('[data-p="basic.prof"]'), org: await p.inputValue('[data-p="basic.org"]'),
    pos: await p.inputValue('#posSel'), cls: await p.inputValue('[data-p="basic.classType"]'),
  };
  check('기본정보 미리 채움(성명·소속·직위·수업유형)', vals.prof === '테스트교수F' && vals.org === '공과대학 컴퓨터소프트웨어학부' && vals.pos === '부교수' && vals.cls === 'Smart-F', JSON.stringify(vals));
  await next(p);
  const e2 = await errText(p);
  check('빈칸 안내: 과목 선택·개발구분·촬영방식', /개설과목을 검색/.test(e2) && /개발구분/.test(e2) && /촬영방식/.test(e2), e2.replace(/아래 항목을 확인해 주세요\./, '').slice(0, 90));
  await shot(p, 'F-2-basic-empty');
  await p.fill('#q', '프로그래밍');
  await p.waitForSelector('#qres [data-i]');
  await p.click('#qres [data-i="0"]');
  await p.waitForTimeout(150);
  check('과목 검색 → 요약 카드, 소속은 그대로', /TEST0006-01/.test(S(await p.textContent('.picked'))) && (await p.inputValue('[data-p="basic.org"]')) === '공과대학 컴퓨터소프트웨어학부');
  await p.selectOption('[data-p="basic.devType"]', '신규');
  await p.selectOption('[data-p="basic.shootType"]', '셀프스튜디오');
  await p.waitForTimeout(150);
  check('빈칸을 채우면 빨간 안내 상자 사라짐', !(await p.$('#errTop')));
  await next(p);

  // 3~5. 내용은 그대로 → 다음만
  check('교과목 개요 미리 채움', /교과목 개요/.test(await step(p)) && (await p.inputValue('[data-p="overview.summaryEn"]')) === s.data.overview.summaryEn);
  await next(p);
  check('운영 전략·평가 미리 채움(합계 100%)', /합계 100%/.test(S(await p.textContent('#evalSum'))));
  await next(p);
  check('주차별 설계: 영상 개발 주차 14주', /^14주/.test(S(await p.textContent('#videoCount'))), S(await p.textContent('#videoCount')));
  await next(p);
  check('확인 및 제출 단계 도착', /확인 및 제출/.test(await step(p)), await step(p));
  await shot(p, 'F-3-confirm');

  // 6. 제출
  await p.click('.navbar button.primary:has-text("제출")');
  await p.waitForSelector('.receipt .rid', { timeout: 15000 }).catch(() => {});
  const m = S(await p.textContent('#app')).match(/FL-2027-1-\d{3}/);
  const id = m ? m[0] : '';
  check('제출 → 접수번호', !!id, id);
  const list = env.sheet('신청목록').records();
  check('신청목록 1행(교수 본인 이메일·부교수·영상 14주·셀프스튜디오)', list.length === 1 && list[0]['이메일'] === PROF && list[0]['직위'] === '부교수' && list[0]['영상주차수'] === 14 && list[0]['촬영방식'] === '셀프스튜디오');
  check('접수 안내 메일 교수님 1통', env.state.mails.length === 1 && env.state.mails[0].to === PROF);
  check('신청상세: 임시저장 줄이 접수번호로 바뀜(1줄)', env.sheet('신청상세').records().length === 1 && env.sheet('신청상세').records()[0]['접수번호'] === id);

  const f = Object.values(env.state.files).filter((x) => x.html && x.html.includes(id)).pop();
  if (!f) check('신청서 PDF', false, 'PDF 없음');
  else {
    const pg = await pdfCtx.newPage(); watch(pg);
    await pg.goto(base + '/__pdf/' + f.id);
    const text = await pg.textContent('body');
    check('PDF: 과목·부교수·과제 및 퀴즈 30%·보조교재·동의 내역', text.includes('프로그래밍언어론') && text.includes('부교수') && /과제 및 퀴즈/.test(text) && /Programming Language Pragmatics/.test(text) && /필수 동의 ○/.test(text));
    await shot(pg, 'F-4-pdf');
    await pg.close();
  }
  // 제출 뒤에는 안내 상자 없음
  await p.goto(base + '/?as=' + PROF);
  await p.waitForSelector('.app-row:not(.head)');
  await p.click('.app-row button:has-text("열기")');
  await p.waitForSelector('.step-head');
  check('제출 뒤 다시 열면 안내 상자 없음', !(await p.$('.notice.imported')));

  await browser.close();
  server.close();
  problems.forEach((x) => check('화면 오류 없음', false, x));
  console.log('\n결과   확인 항목');
  results.forEach((x) => console.log((x.ok ? ' ✅ ' : ' ❌ ') + ' ' + x.name + (x.detail ? '  — ' + x.detail : '')));
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ id, results }, null, 1));
  const fail = results.filter((x) => !x.ok);
  console.log(`\n${results.length - fail.length}/${results.length} 통과 · 접수번호 ${id}`);
  process.exit(fail.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
