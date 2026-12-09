/**
 * Index.html 화면 스크립트 자동 테스트.
 * Index.html의 <script>를 Node에서 그대로 실행하고, google.script.run을
 * "느리게 응답하는 가짜 서버"(fake-gas의 Code.gs)로 연결합니다.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { load, fullData } = require('./fake-gas');

const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'Index.html'), 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));

function el() {
  return { innerHTML: '', textContent: '', style: {}, disabled: false, addEventListener() {}, querySelectorAll: () => [],
    scrollIntoView() {}, closest: () => null, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } };
}

/** 화면 + 가짜 서버. delayMs만큼 늦게 응답합니다. */
function boot({ delayMs = 30, user } = {}) {
  const server = load({ user });
  const els = {};
  const calls = [];
  const ui = { alerts: [], toasts: [], confirm: true };
  const run = () => {
    let ok = () => {}, fail = () => {};
    const api = {
      withSuccessHandler(f) { ok = f; return proxy; },
      withFailureHandler(f) { fail = f; return proxy; }
    };
    const proxy = new Proxy(api, {
      get(t, fn) {
        if (fn in t) return t[fn];
        return (...args) => {
          calls.push(fn);
          setTimeout(() => {
            try {
              const plain = JSON.parse(JSON.stringify(args));          // google.script.run 직렬화 흉내
              const r = server.g[fn](...plain);
              ok(r === undefined ? null : JSON.parse(JSON.stringify(r)));
            } catch (e) { fail(e); }
          }, delayMs);
        };
      }
    });
    return proxy;
  };
  const ctx = {
    console, setTimeout, clearTimeout, Promise,
    google: { script: { get run() { return run(); } } },
    document: { getElementById: id => (els[id] = els[id] || el()), querySelectorAll: () => [], querySelector: () => null, body: el() },
    window: { scrollTo() {} },
    alert: m => ui.alerts.push(m),
    confirm: () => ui.confirm,
    event: undefined
  };
  vm.createContext(ctx);
  vm.runInContext(script, ctx, { filename: 'Index.html' });
  const js = code => vm.runInContext(code, ctx);
  return { server, ctx, js, els, calls, ui };
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function idle(env) { await wait(20); await env.js('saveQueue'); await wait(20); }

test('[체크리스트/변경2] 첫 단계에서 "다음"을 누르자마자 "임시저장"을 눌러도 (미제출)은 하나만 생긴다', async () => {
  const env = boot({ delayMs: 80 });
  await wait(150);                                     // getInitData
  env.js('newApp(); S.data.consent.required = true;');
  env.js('go(1)');                                     // 저장 시작(응답 전)
  env.js('save(true)');                                // 바로 임시저장
  env.js('save(true)');                                // 한 번 더
  await idle(env);
  const rows = env.server.sheet('신청상세').records();
  assert.equal(rows.length, 1, '임시저장 행이 하나여야 함');
  assert.equal(env.js('S.id'), rows[0]['접수번호']);
  assert.equal(env.calls.filter(c => c === 'saveDraft').length, 3, '저장 요청은 세 번 모두 순서대로 나감');
});

test('[변경2] 저장 중에 바로 제출해도 주인 없는 임시저장 행이 남지 않는다', async () => {
  const env = boot({ delayMs: 80 });
  await wait(150);
  env.js('newApp()');
  env.ctx.__data = fullData();
  env.js('Object.assign(S.data, __data);');
  env.js('save(false)');
  env.ctx.event = { target: Object.assign(el(), { textContent: '제출' }) };
  env.js('submitApp()');
  await wait(400);
  const detail = env.server.sheet('신청상세').records();
  assert.equal(detail.length, 1);
  assert.equal(detail[0]['접수번호'], 'FL-2027-1-001');
  assert.equal(env.js('S.view'), 'done');
});

test('[변경2] 저장 응답 전에 다른 신청서를 열면 남은 저장은 건너뛴다', async () => {
  const env = boot({ delayMs: 60 });
  await wait(120);
  env.js('newApp(); S.data.consent.required = true;');
  env.js('save(false)');                                 // 첫 저장: 서버로 나감(응답 대기 중)
  await wait(10);
  env.js('save(false)');                                 // 두 번째 저장: 줄 서서 대기
  env.js('newApp()');                                    // 그사이 다른 신청서로 전환
  await idle(env);
  assert.equal(env.calls.filter(c => c === 'saveDraft').length, 1);
  assert.equal(env.js('S.id'), null, '새 신청서에 이전 번호가 붙으면 안 됨');
});

test('[변경6] 검증 실패 후에도 버튼 이름이 "수정 내용 제출"로 돌아온다', async () => {
  const env = boot({ delayMs: 10 });
  await wait(40);
  env.js('newApp()');
  env.ctx.__data = fullData();
  env.js('Object.assign(S.data, __data); S.submitted = true;');
  // 화면 검사는 모두 통과하지만 서버에서 걸리게: 그사이 신청기간이 끝남
  env.server.sheet('설정').rows.find(r => r[0] === '신청마감')[1] = new Date(Date.now() - 60000);
  const btn = Object.assign(el(), { textContent: '수정 내용 제출' });
  env.ctx.event = { target: btn };
  env.js('submitApp()');
  assert.equal(btn.textContent, '제출 중… (PDF 생성)');
  await wait(100);
  assert.equal(btn.textContent, '수정 내용 제출');
  assert.equal(btn.disabled, false);
  assert.match(env.els.errs.innerHTML, /신청기간이 아닙니다/);
});

test('[v1.0.2] 첫 화면에 대리신청 체크박스가 없고 로그인 계정이 보인다', async () => {
  const env = boot({ delayMs: 5 });
  await wait(30);
  env.js('newApp()');
  const out = env.els.app.innerHTML;
  assert.doesNotMatch(out, /data-p="proxy"|대리신청합니다/);
  assert.match(out, /prof\.a@hanyang\.ac\.kr/);
});

test('[v1.0.3] 주차 유형을 바꾸면 영상 주차 수가 다시 계산되고, 8주 미만이면 다음으로 넘어가지 않는다', async () => {
  const env = boot({ delayMs: 5 });
  await wait(30);
  env.js('newApp(); S.data.basic.classType = "Smart-F";');
  assert.equal(env.js('videoCount(S.data)'), 14);
  env.js('S.step = 4; render();');
  assert.match(env.els.app.innerHTML, /영상 개발 주차: <b id="videoCount">14주<\/b>/);
  assert.match(env.els.app.innerHTML, /data-p="weeks\.0\.type"/);
  env.js('for (let i = 0; i < 16; i++) S.data.weeks[i].topic = S.data.weeks[i].topic || "주제" + (i + 1);');
  env.js('[0,1,2,3,4,5,6].forEach(i => S.data.weeks[i].type = "오프라인"); render();');
  assert.equal(env.js('videoCount(S.data)'), 7);
  assert.ok(env.js('stepErrors(4)').some(e => e.includes('현재 7주')));
  env.js('S.data.weeks[0].type = "영상"');
  assert.equal(env.js('stepErrors(4)').length, 0);
});

test('[v1.0.3] 시험 주차로 바꾸면 학습주제가 필수가 아니다', async () => {
  const env = boot({ delayMs: 5 });
  await wait(30);
  env.js('newApp(); S.data.basic.classType = "Smart-F";');
  env.js('for (let i = 0; i < 16; i++) S.data.weeks[i].topic = "주제";');
  env.js('S.data.weeks[6].type = "시험"; S.data.weeks[6].topic = ""; S.data.weeks[7].type = "영상";');
  assert.equal(env.js('stepErrors(4)').length, 0);
});

test('[화면 간소화] 기본정보: 과목을 고르기 전엔 검색 안내 한 줄, 고르면 요약 카드, 직접 입력일 때만 과목 칸', async () => {
  const env = boot({ delayMs: 5 });
  await wait(30);
  env.js('newApp(); S.data.consent.required = true; S.step = 1; render();');
  let out = env.els.app.innerHTML;
  assert.doesNotMatch(out, /data-p="basic\.(courseCode|credits|majorType|grade|videoWeeks)"/, '자동·중복·선택 칸 없음');
  assert.doesNotMatch(out, /개발기간/, '읽기 전용 개발기간 없음');
  assert.doesNotMatch(out, /data-p="basic\.phone"/, '선택 동의 안 하면 휴대폰 칸 없음');
  assert.ok(env.js('stepErrors(1)').some(e => /개설과목을 검색해 고르거나/.test(e)));
  env.js('pickCourse({ courseCode: "EDU1001", section: "01", nameKo: "교육공학", nameEn: "Ed Tech", dept: "교육공학과", grade: "2", credits: "3", prof: "홍길동" })');
  out = env.els.app.innerHTML;
  assert.match(out, /class="picked"/);
  assert.match(out, /EDU1001-01/);
  assert.equal(env.js('S.data.basic.prof'), '홍길동', '성명은 과목 담당교수로 미리 채움');
  env.js('Object.assign(S.data.basic, { position: "교수", org: "사범대학", classType: "Smart-F", creditPlan: "3학점(온1.5+오1.5)", devType: "신규", shootType: "연구실" })');
  assert.equal(env.js('stepErrors(1).length'), 0);
  env.js('changeCourse(); S.data.basic.courseManual = true; render();');
  assert.match(env.els.app.innerHTML, /data-p="basic\.courseCode"/, '직접 입력하면 과목 칸이 나옴');
  assert.ok(env.js('stepErrors(1)').some(e => /학수번호를 입력/.test(e)));
  env.js('S.data.consent.optional = true; render();');
  assert.match(env.els.app.innerHTML, /data-p="basic\.phone"/);
});

test('[기본정보 후속] 직위는 목록에서 고르고(기타는 직접 입력), 소속은 개설학과로 미리 채움', async () => {
  const env = boot({ delayMs: 5 });
  await wait(30);
  env.js('newApp(); S.data.consent.required = true; S.step = 1; render();');
  let out = env.els.app.innerHTML;
  assert.match(out, /<select id="posSel"/, '직위는 선택 목록');
  assert.doesNotMatch(out, /data-p="basic\.position"/, '처음엔 직위 글자 칸 없음');
  env.js('pickPosition("부교수")');
  assert.equal(env.js('S.data.basic.position'), '부교수');
  env.js('pickPosition("기타(직접 입력)")');
  assert.equal(env.js('S.data.basic.position'), '');
  assert.match(env.els.app.innerHTML, /data-p="basic\.position"/, '기타를 고르면 글자 칸');
  // 목록에 없는 예전 값은 "기타" + 글자 칸으로
  env.js('S.posOther = false; S.data.basic.position = "조교수(비전임)"; render();');
  out = env.els.app.innerHTML;
  assert.match(out, /<option selected>기타\(직접 입력\)<\/option>/);
  assert.match(out, /data-p="basic\.position" value="조교수\(비전임\)"/);
  // 소속: 비어 있으면 개설학과로, 이미 적었으면 그대로
  env.js('pickCourse({ courseCode: "EDU1001", section: "01", nameKo: "교육공학", nameEn: "Ed Tech", dept: "교육공학과", grade: "2", credits: "3", prof: "홍길동" })');
  assert.equal(env.js('S.data.basic.org'), '교육공학과');
  assert.match(env.els.app.innerHTML, /과목 개설학과로 채웠습니다/);
  env.js('changeCourse(); S.data.basic.org = "사범대학";');
  env.js('pickCourse({ courseCode: "EDU1002", section: "01", nameKo: "교육학", nameEn: "Edu", dept: "교육학과", grade: "1", credits: "3", prof: "홍길동" })');
  assert.equal(env.js('S.data.basic.org'), '사범대학', '이미 적은 소속은 덮어쓰지 않음');
});

test('[기본정보 후속] 안내 상자: 칸을 채우면 그 줄이 바로 지워지고, 다 채우면 상자도 사라짐', async () => {
  const env = boot({ delayMs: 5 });
  await wait(30);
  env.js('newApp(); S.data.consent.required = true; S.step = 1; render();');
  env.js('pickCourse({ courseCode: "EDU1001", section: "01", nameKo: "교육공학", nameEn: "Ed Tech", dept: "교육공학과", grade: "2", credits: "3", prof: "홍길동" })');
  env.js('showErrors(1, stepErrors(1))');
  const before = env.js('S.errors.length');
  assert.ok(env.js('S.errors.some(e => /직위/.test(e))'));
  env.js('pickPosition("교수")');
  assert.equal(env.js('S.errors.length'), before - 1);
  assert.ok(!env.js('S.errors.some(e => /직위/.test(e))'), '직위 줄이 바로 사라짐');
  env.js('Object.assign(S.data.basic, { classType: "Smart-F", creditPlan: "3학점(온1.5+오1.5)", devType: "신규", shootType: "연구실" }); liveErrors();');
  assert.equal(env.js('S.errors.length'), 0);
  assert.equal(env.els.errTop.style.display, 'none', '모두 채우면 상자 숨김');
});

test('[기본정보 후속] 신청서 PDF에 전공구분 칸이 없다(더 이상 받지 않음)', () => {
  const pdf = fs.readFileSync(path.join(__dirname, '..', 'src', 'Pdf.html'), 'utf8');
  assert.doesNotMatch(pdf, /전공구분|majorType/);
  assert.match(pdf, /이수학점/);
});
