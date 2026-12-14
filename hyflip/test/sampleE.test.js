/**
 * 샘플E: 2026-12 공문으로 접수된 2027-1 신청서(경영정보시스템, 비식별)를 온라인 양식에 그대로 넣어 봅니다.
 * 원본 PDF·실명·연락처는 저장소에 없습니다. 원본과 다른 점: test/fixtures/sampleE-2027-1.json 의 note
 * 화면 입력 점검은 preview/sampleE-e2e.js (npm run e2e:sampleE)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, defaultSheets } = require('./fake-gas');
const sample = require('./fixtures/sampleE-2027-1.json');

const copy = o => JSON.parse(JSON.stringify(o));
const USER = 'test.prof.e@hanyang.ac.kr';

function env() {
  const sheets = defaultSheets();
  sheets['개설과목'].push(sample.courseRow);
  const e = load({ sheets, user: USER });
  return e;
}
function editStatus(e, value, row = 2) {
  const list = e.sheet('신청목록');
  const col = list.rows[0].indexOf('선정상태') + 1;
  list._set(row, col, value);
  e.g.onStatusEdit({ range: list.getRange(row, col), value });
}

test('[샘플E] 비식별: 테스트용 이름·번호·학수번호만 들어 있다', () => {
  const text = JSON.stringify(sample);
  assert.doesNotMatch(text, /@/);
  (text.match(/01[016789]-\d{3,4}-\d{4}/g) || []).forEach(p => assert.equal(p, '010-0000-0005'));
  assert.equal(sample.data.basic.prof, '테스트교수E');
  assert.match(sample.data.basic.courseCode, /^TEST\d{4}$/);
});

test('[샘플E] 개설과목 검색으로 과목을 찾고, 원본 구성(영상 14주·평가 100%)이 규칙을 통과한다', () => {
  const e = env();
  const r = e.g.searchCourses('경영정보');
  assert.equal(r.length, 1);
  assert.equal(r[0].courseCode, 'TEST0005');
  assert.equal(r[0].dept, '경영학부');
  const d = sample.data;
  assert.equal(e.g.videoWeeks_(d), 14);
  assert.equal(d.weeks.filter(w => w.type === '시험').map(w => w.no).join(','), '8,16');
  assert.equal(d.strategy.evalItems.reduce((a, x) => a + x.pct, 0), 100);
  const errs = e.g.validate_(copy(d), e.g.getConfig_());
  assert.equal(errs.length, 0, String(errs));
});

test('[샘플E] 제출 → 신청목록·신청상세·PDF·접수 메일, 다시 열면 내용이 그대로', () => {
  const e = env();
  const r = e.g.submitApp({ id: '', data: copy(sample.data) });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.id, 'FL-2027-1-001');
  const row = e.sheet('신청목록').records()[0];
  assert.equal(row['이메일'], USER);
  assert.equal(row['학기'], '2027-1');
  assert.equal(row['과목명(한)'], '경영정보시스템');
  assert.equal(row['직위'], '조교수');
  assert.equal(row['수업유형'], 'Smart-F');
  assert.equal(row['개발구분'], '신규');
  assert.equal(row['영상주차수'], 14);
  assert.equal(row['선정상태'], '접수');
  assert.match(row['PDF링크'], /drive\.google\.com/);
  assert.equal(Object.keys(e.state.files).length, 1, 'PDF 1개');
  assert.equal(e.state.mails.length, 1);
  assert.equal(e.state.mails[0].to, USER);
  const back = e.g.loadApp(r.id);
  assert.equal(back.data.overview.summaryEn, sample.data.overview.summaryEn);
  assert.equal(back.data.weeks[13].deep, sample.data.weeks[13].deep);
  assert.equal(back.data.strategy.evalItems.length, 4);
});

test('[샘플E] 희망 촬영 시기(셀프스튜디오): 신청목록 희망촬영시기 열에 한 줄로 기록', () => {
  const sheets = defaultSheets();
  sheets['개설과목'].push(sample.courseRow);
  sheets['신청목록'][0].push('희망촬영시기');
  const e = load({ sheets, user: USER });
  assert.equal(e.g.submitApp({ id: '', data: copy(sample.data) }).ok, true);
  assert.equal(e.sheet('신청목록').records()[0]['희망촬영시기'], '1월 상순, 1월 중순, 1월 하순, 2월 상순, 2월 중순 / 화·목 오전');
});

test('[샘플E] 심의 → 선정: 교수에게 선정 메일, 예약 모듈로 옮길 이메일·학기·과목명이 신청목록에 있다', () => {
  const e = env();
  e.g.submitApp({ id: '', data: copy(sample.data) });
  e.state.mails.length = 0;
  editStatus(e, '심의중');
  assert.equal(e.state.mails.length, 0);
  editStatus(e, '선정');
  assert.equal(e.state.mails.length, 1);
  assert.equal(e.state.mails[0].to, USER);
  assert.match(e.state.mails[0].subject + e.state.mails[0].body, /선정/);
  const row = e.sheet('신청목록').records()[0];
  assert.equal(row['선정상태'], '선정');
  // 운영매뉴얼 "선정 후 할 일": 이 세 칸을 예약 모듈 '선정교수' 탭에 붙여넣음
  assert.deepEqual([row['이메일'], row['학기'], row['과목명(한)']], [USER, '2027-1', '경영정보시스템']);
});
