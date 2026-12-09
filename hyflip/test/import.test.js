/**
 * 공문 접수분 미리 채우기 (HyflipTools.importPaperApps)
 * 담당자가 '공문가져오기' 탭에 [교수이메일, 데이터(JSON)]를 넣고 실행 → 그 교수님의 (미제출) 임시저장
 * → 교수님이 열어 동의·과목·개발구분·촬영방식을 채우고 제출. 샘플F(비식별, 프로그래밍언어론)로 점검합니다.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { load, defaultSheets } = require('./fake-gas');
const sample = require('./fixtures/sampleF-2027-1.json');

const TOOLS = path.join(__dirname, '..', 'tools', 'HyflipTools.gs');
const STAFF = 'hyflip@hanyang.ac.kr';
const PROF = 'test.prof.f@hanyang.ac.kr';
const copy = o => JSON.parse(JSON.stringify(o));

function env() {
  const sheets = defaultSheets();
  sheets['개설과목'].push(sample.courseRow);
  return load({ sheets, user: STAFF, name: 'HYFLIP_신청시스템_데이터시트', extra: [TOOLS] });
}
function paste(e, rows) {
  e.g.importPaperApps();                                     // 첫 실행: 탭 생성
  const tab = e.ss.getSheetByName('공문가져오기');
  rows.forEach(r => tab.appendRow(r));
  return tab;
}
const result = (tab, row) => String(tab._get(row, 3));

test('[공문 가져오기] 샘플F(비식별): 테스트 이름·번호만, 원본 구성 그대로(영상 14주, 평가 100%), 동의·개발구분·촬영방식은 비어 있음', () => {
  const text = JSON.stringify(sample);
  assert.doesNotMatch(text, /@/);
  assert.doesNotMatch(text, /01[016789]-\d{3,4}-\d{4}/);
  const d = sample.data;
  assert.equal(d.basic.prof, '테스트교수F');
  assert.equal(d.weeks.filter(w => w.type === '영상').length, 14);
  assert.equal(d.strategy.evalItems.reduce((a, x) => a + x.pct, 0), 100);
  assert.deepEqual([d.basic.devType, d.basic.shootType, d.basic.courseCode, d.consent.required], ['', '', '', false]);
});

test('[공문 가져오기] 처음 실행하면 탭을 만들고, 붙여넣은 줄을 교수님의 (미제출) 임시저장으로 만든다', () => {
  const e = env();
  const log = e.g.importPaperApps();
  assert.match(log, /공문가져오기' 탭을 만들었습니다/);
  assert.deepEqual(e.ss.getSheetByName('공문가져오기').rows[0].slice(0, 3), ['교수이메일', '데이터(JSON)', '결과']);
  const tab = e.ss.getSheetByName('공문가져오기');
  tab.appendRow([PROF.toUpperCase(), JSON.stringify(sample.data), '']);
  const log2 = e.g.importPaperApps();
  assert.match(log2, /만듦 1/);
  assert.match(result(tab, 2), /^✅ 임시저장 TMP-/);
  const row = e.sheet('신청상세').records()[0];
  assert.equal(row['이메일'], PROF, '이메일은 소문자로');
  assert.equal(row['저장구분'], '임시저장');
  const saved = JSON.parse(row['데이터(JSON)']);
  assert.equal(saved.meta.imported, '공문 접수분');
  assert.equal(saved.consent.required, false);
  assert.equal(e.state.mails.length, 0, '메일은 보내지 않음');
  assert.equal(e.sheet('신청목록').records().length, 0, '접수(신청목록)는 교수님이 제출할 때');

  // 교수님 계정: 내 신청서에 (미제출) 1건, 열면 내용 그대로
  e.setUser(PROF);
  const apps = e.g.getInitData().apps;
  assert.equal(apps.length, 1);
  assert.equal(apps[0].status, '작성 중');
  assert.equal(apps[0].course, '프로그래밍언어론');
  const opened = e.g.loadApp(apps[0].id);
  assert.equal(opened.editable, true);
  assert.equal(opened.data.overview.summaryEn, sample.data.overview.summaryEn);
  assert.equal(opened.data.weeks[14].topic, '동시성');
  // 다른 교수 계정에서는 보이지 않음
  e.setUser('someone.else@hanyang.ac.kr');
  assert.equal(e.g.getInitData().apps.length, 0);
  assert.throws(() => e.g.loadApp(apps[0].id), /책임교수 본인/);
});

test('[공문 가져오기] 다시 실행해도 중복 없음(처리한 줄은 건너뛰고, 같은 교수·같은 과목 새 줄도 건너뜀)', () => {
  const e = env();
  const tab = paste(e, [[PROF, JSON.stringify(sample.data), '']]);
  e.g.importPaperApps();
  e.g.importPaperApps();
  const d2 = copy(sample.data); d2.basic.nameKo = '프로그래밍 언어론';       // 띄어쓰기만 다름
  tab.appendRow([PROF, JSON.stringify(d2), '']);
  e.g.importPaperApps();
  assert.match(result(tab, 3), /^⏭️ 건너뜀: 이미 있음 TMP-/);
  assert.equal(e.sheet('신청상세').records().length, 1);
});

test('[공문 가져오기] 잘못된 줄은 ❌ 사유를 남기고 나머지는 처리한다', () => {
  const e = env();
  const tab = paste(e, [
    ['교수님', JSON.stringify(sample.data), ''],
    ['prof@gmail.com', JSON.stringify(sample.data), ''],
    [PROF, '{"basic": 잘림', ''],
    [PROF, '{"a":1}', ''],
    [PROF, JSON.stringify(sample.data), '']
  ]);
  const log = e.g.importPaperApps();
  assert.match(result(tab, 2), /이메일 형식/);
  assert.match(result(tab, 3), /학교 계정/);
  assert.match(result(tab, 4), /데이터\(JSON\)를 읽을 수 없습니다/);
  assert.match(result(tab, 5), /형식이 아닙니다/);
  assert.match(result(tab, 6), /^✅/);
  assert.match(log, /만듦 1 · 건너뜀 0 · 실패 4/);
});

test('[공문 가져오기] 교수님이 열어 동의·과목·개발구분·촬영방식을 채우면 제출된다(영상 14주) — 비어 있으면 막힘', () => {
  const e = env();
  paste(e, [[PROF, JSON.stringify(sample.data), '']]);
  e.g.importPaperApps();
  e.setUser(PROF);
  const id = e.g.getInitData().apps[0].id;
  const d = e.g.loadApp(id).data;
  const r0 = e.g.submitApp({ id, data: copy(d) });
  assert.equal(r0.ok, false);
  const msg = r0.errors.join(' ');
  ['동의', '학수번호', '개발구분', '촬영방식'].forEach(k => assert.match(msg, new RegExp(k)));
  // 교수님 입력
  const c = e.g.searchCourses('프로그래밍언어론')[0];
  Object.assign(d.basic, { courseCode: c.courseCode, section: c.section, nameKo: c.nameKo, devType: '신규', shootType: '셀프스튜디오' });
  d.consent.required = true;
  const r = e.g.submitApp({ id, data: copy(d) });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const row = e.sheet('신청목록').records()[0];
  assert.equal(row['이메일'], PROF);
  assert.equal(row['영상주차수'], 14);
  assert.equal(row['직위'], '부교수');
  assert.equal(e.state.mails.length, 1, '접수 안내 메일');
  assert.equal(e.sheet('신청상세').records().length, 1, '임시저장 줄이 접수번호로 바뀜');
});
