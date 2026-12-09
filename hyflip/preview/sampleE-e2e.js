/**
 * 샘플E 화면 점검 — 2026-12 공문 접수 신청서(경영정보시스템, 비식별)를
 * 교수 계정으로 브라우저 화면에서 처음부터 입력·제출하고, 저장값·PDF·심의(선정) 메일까지 확인합니다.
 * 실행: npm run e2e:sampleE   (캡처: docs/screenshots/sampleE/, 문제가 있으면 종료 코드 1)
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { start } = require('./server.js');
const s = require('../test/fixtures/sampleE-2027-1.json');

const OUT = path.join(__dirname, '..', 'docs', 'screenshots', 'sampleE');
const PORT = Number(process.env.PORT || 8798);
const base = 'http://localhost:' + PORT;
const SCALE = Number(process.env.SCALE || 1.5);
const USER = 'test.prof.e@hanyang.ac.kr';
const FIXED = (t) => t === '시험' || t === '없음';
const S = (v) => String(v == null ? '' : v).trim();

const results = [];
const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail: detail || '' });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { server, env } = await start(PORT, { seed: false });
  env.sheet('개설과목').appendRow(s.courseRow);              // 2027-1 개설과목에 이 과목이 있다고 가정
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SCALE });
  const pdfCtx = await browser.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: SCALE });
  const next = async (p) => { await p.click('.navbar button.primary:has-text("다음")'); await p.waitForTimeout(200); };
  const fill = (p, k, v) => p.fill(`[data-p="${k}"]`, S(v));
  const pick = (p, k, v) => p.selectOption(`[data-p="${k}"]`, S(v));
  const openWeek = async (p, i) => { const d = p.locator('details').nth(i); if (!(await d.evaluate((el) => el.open))) await d.locator('summary').click(); };
  const step = (p) => p.$eval('.step-head h2', (el) => el.textContent);
  const errText = async (p) => ((await p.$('#errTop')) ? await p.textContent('#errTop') : '');

  const d = s.data, b = d.basic;
  const p = await ctx.newPage(); watch(p);
  await p.goto(base + '/?as=' + USER);
  await p.waitForSelector('button:has-text("새 신청서 작성")');
  await p.click('button:has-text("새 신청서 작성")');
  // 1. 안내·동의
  await p.check('[data-p="consent.required"]');
  await p.check('[data-p="consent.optional"]');
  await next(p);
  // 2. 기본정보
  await p.fill('#q', '경영정보');
  await p.waitForSelector('#qres [data-i]');
  await p.click('#qres [data-i="0"]');
  await p.waitForTimeout(150);
  const picked = S(await p.textContent('.picked')).replace(/\s+/g, ' ');
  check('과목 검색 → 요약 카드(학수번호·과목명·영문·학과·학점·학년)', picked.includes('TEST0005-01') && picked.includes(b.nameKo) && picked.includes(b.nameEn) && picked.includes('3학점') && picked.includes('2학년'), picked.slice(0, 90));
  check('소속 → 개설학과(경영학부)로 미리 채움', (await p.inputValue('[data-p="basic.org"]')) === b.dept, await p.inputValue('[data-p="basic.org"]'));
  await p.selectOption('#posSel', b.position);
  await fill(p, 'basic.prof', b.prof);
  await fill(p, 'basic.org', b.org);
  await fill(p, 'basic.phone', b.phone);
  await pick(p, 'basic.classType', b.classType);
  await pick(p, 'basic.creditPlan', b.creditPlan);
  await pick(p, 'basic.devType', b.devType);
  const chipsBefore = await p.$('.chips');
  await pick(p, 'basic.shootType', b.shootType);           // 셀프스튜디오 → 희망 촬영 시기 칸이 나타남(다시 그려짐)
  await p.waitForSelector('.chips');
  const slots = await p.$$eval('.chip', (e) => e.map((x) => x.textContent.trim()));
  check('희망 촬영 시기 칸: 셀프스튜디오를 고를 때만 나타남(개발기간 열흘 단위)', !chipsBefore && b.shootPeriods.every((x) => slots.includes(x)), slots.join(' · '));
  for (const x of b.shootPeriods) await p.locator('.chip', { hasText: new RegExp('^\\s*' + x + '\\s*$') }).locator('input').click();   // '2월 중순' ≠ '12월 중순'
  await fill(p, 'basic.shootNote', b.shootNote);
  await shot(p, 'E-1-basic');
  await next(p);
  check('기본정보 통과', /교과목 개요/.test(await step(p)), (await step(p)) + ' ' + (await errText(p)));
  // 3. 교과목 개요
  for (const f of ['purpose', 'features', 'effects', 'summaryKo', 'summaryEn', 'goals']) await fill(p, 'overview.' + f, d.overview[f]);
  await next(p);
  // 4. 운영 전략·평가
  const st = d.strategy, items = st.evalItems;
  for (const f of ['pre', 'inClass', 'post']) await fill(p, 'strategy.' + f, st[f]);
  let rows = await p.$$eval('[data-p$=".name"][data-p^="strategy.evalItems"]', (e) => e.length);
  while (rows < items.length) { await p.click('button:has-text("+ 평가항목 추가")'); rows++; }
  while (rows > items.length) { await p.click('.eval .btn-link:has-text("삭제")'); rows--; }
  for (let i = 0; i < items.length; i++) {
    await fill(p, `strategy.evalItems.${i}.name`, items[i].name);
    await fill(p, `strategy.evalItems.${i}.pct`, items[i].pct);
    await fill(p, `strategy.evalItems.${i}.desc`, items[i].desc);
  }
  for (const f of ['evalCriteria', 'textbook', 'subTextbook', 'etc']) await fill(p, 'strategy.' + f, st[f]);
  check('평가 비율 합계 100% (출석20·중간30·기말40·참여10)', /합계 100%/.test(await p.textContent('#evalSum')), await p.textContent('#evalSum'));
  await next(p);
  // 5. 주차별 설계
  for (let i = 0; i < 16; i++) {
    const want = d.weeks[i].type;
    const now = await p.inputValue(`[data-p="weeks.${i}.type"]`).catch(() => null);
    if (now !== want) { await openWeek(p, i); await pick(p, `weeks.${i}.type`, want); await p.waitForTimeout(60); }
  }
  for (let i = 0; i < 16; i++) {
    const w = d.weeks[i];
    await openWeek(p, i);
    await fill(p, `weeks.${i}.topic`, w.topic);
    if (!FIXED(w.type)) for (const f of ['pre', 'intro', 'deep', 'wrap1', 'wrap2']) await fill(p, `weeks.${i}.${f}`, w[f]);
    await fill(p, `weeks.${i}.minutes`, w.minutes);
  }
  check('영상 개발 주차 14주 (8·16주차 시험)', /^14주/.test(S(await p.textContent('#videoCount'))), await p.textContent('#videoCount'));
  await shot(p, 'E-2-weeks');
  await next(p);
  const passed = /확인 및 제출/.test(await step(p));
  check('주차별 설계 통과 (Smart-F 최소 8주)', passed, passed ? '' : await errText(p));
  await shot(p, 'E-3-confirm');
  // 6. 제출
  const m0 = env.state.mails.length;
  await p.click('.navbar button.primary:has-text("제출")');
  await p.waitForSelector('.receipt .rid', { timeout: 15000 }).catch(() => {});
  const m = S(await p.textContent('#app')).match(/FL-2027-1-\d{3}/);
  const id = m ? m[0] : '';
  check('제출 → 접수번호', !!id, id);
  await shot(p, 'E-4-done');
  const mails = env.state.mails.slice(m0);
  check('접수 안내 메일 본인 1통', mails.length === 1 && mails[0].to === USER, mails.map((x) => x.to).join(','));

  // 저장값 대조
  const row = env.sheet('신청상세').records().find((r) => r['접수번호'] === id);
  const got = row ? JSON.parse(row['데이터(JSON)']) : null, diff = [];
  const eq = (label, a, c) => { if (S(a) !== S(c)) diff.push(label + ': "' + S(a).slice(0, 20) + '" ≠ "' + S(c).slice(0, 20) + '"'); };
  if (got) {
    ['courseCode', 'section', 'nameKo', 'nameEn', 'dept', 'grade', 'credits', 'prof', 'org', 'position', 'phone', 'classType', 'creditPlan', 'devType', 'shootType', 'shootNote'].forEach((f) => eq('basic.' + f, got.basic[f], b[f]));
    eq('basic.shootPeriods', (got.basic.shootPeriods || []).join(','), b.shootPeriods.join(','));
    Object.keys(d.overview).forEach((f) => eq('overview.' + f, got.overview[f], d.overview[f]));
    ['pre', 'inClass', 'post', 'evalCriteria', 'textbook', 'subTextbook', 'etc'].forEach((f) => eq('strategy.' + f, got.strategy[f], st[f]));
    items.forEach((x, i) => ['name', 'pct', 'desc'].forEach((f) => eq(`평가${i + 1}.${f}`, (got.strategy.evalItems[i] || {})[f], x[f])));
    d.weeks.forEach((w, i) => {
      const g = got.weeks[i] || {};
      ['type', 'topic', 'minutes'].forEach((f) => eq(`${i + 1}주.${f}`, g[f], w[f]));
      if (!FIXED(w.type)) ['pre', 'intro', 'deep', 'wrap1', 'wrap2'].forEach((f) => eq(`${i + 1}주.${f}`, g[f], w[f]));
    });
  }
  check('저장 내용 = 원본 (기본정보·개요·전략·평가·16주)', got && diff.length === 0, got ? (diff.slice(0, 4).join(' / ') || '모든 칸 일치') : '신청상세 없음');

  // PDF
  const f = Object.values(env.state.files).filter((x) => x.html && x.html.includes(id)).pop();
  if (!f) check('신청서 PDF', false, 'PDF 없음');
  else {
    const pg = await pdfCtx.newPage(); watch(pg);
    await pg.goto(base + '/__pdf/' + f.id);
    const text = await pg.textContent('body');
    const wk = await pg.$$eval('table.wk tr', (r) => r.slice(1).map((x) => x.cells[0].innerText.replace(/\s+/g, ' ')));
    const okWk = d.weeks.every((w, i) => wk[i] === (i + 1) + ' ' + w.type);
    check('PDF: 접수번호·과목명·조교수·경영대학 경영학부', text.includes(id) && text.includes(b.nameKo) && text.includes('조교수') && text.includes(b.org));
    check('PDF: 16주 표(영상 14·시험 2)', okWk, okWk ? '16주 일치' : wk.join(','));
    check('PDF: 평가 4항목·교재', /학습 참여도/.test(text) && /Laudon/.test(text));
    check('PDF: 희망 촬영 시기(1월 상순 … 2월 중순 / 화·목 오전)', text.includes('희망 촬영 시기') && text.includes(b.shootPeriods.join(', ') + ' / ' + b.shootNote));
    check('PDF: 마지막 쪽 개인정보 동의 내역', /개인정보 수집·이용 동의 내역/.test(text) && /필수 동의 ○/.test(text));
    check('PDF: 전공구분 칸 없음·템플릿 태그 없음', !/전공구분/.test(text) && !/<\?|\?>/.test(text));
    await shot(pg, 'E-5-pdf');
    await pg.close();
  }

  // 심의 → 선정
  const list = env.sheet('신청목록');
  const H = (n) => list.rows[0].indexOf(n) + 1;
  const r = list.rows.findIndex((x) => x[0] === id) + 1;
  const edit = (v) => { list._set(r, H('선정상태'), v); env.g.onStatusEdit({ range: list.getRange(r, H('선정상태')), value: v }); };
  const m1 = env.state.mails.length;
  edit('심의중'); edit('선정');
  const sel = env.state.mails.slice(m1);
  check('심의중(메일 없음) → 선정 메일 본인 1통', sel.length === 1 && sel[0].to === USER && /선정/.test(sel[0].subject), sel.map((x) => x.subject).join(','));
  check('선정 후 교수 수정 불가', env.g.loadApp(id).editable === false);
  check('예약 모듈로 옮길 값(이메일·학기·과목명)', [list._get(r, H('이메일')), list._get(r, H('학기')), list._get(r, H('과목명(한)'))].join('|') === [USER, '2027-1', b.nameKo].join('|'));

  await p.close();
  await browser.close();
  server.close();

  problems.forEach((x) => check('화면 오류 없음', false, x));
  const pad = (t, n) => t + ' '.repeat(Math.max(0, n - t.length));
  console.log('\n결과   확인 항목');
  results.forEach((x) => console.log((x.ok ? ' ✅ ' : ' ❌ ') + ' ' + x.name + (x.detail ? '  — ' + x.detail : '')));
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ id, results }, null, 1));
  const fail = results.filter((x) => !x.ok);
  console.log(`\n${results.length - fail.length}/${results.length} 통과 · 접수번호 ${id}`);
  process.exit(fail.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
