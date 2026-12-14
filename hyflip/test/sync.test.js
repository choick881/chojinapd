/**
 * v1.0.4
 *  - 셀프스튜디오 희망 촬영 시기(선택): 개발기간을 상순·중순·하순으로 나눈 선택지, 신청목록 '희망촬영시기'
 *  - 선정 시 예약 모듈(B) 관리 시트 '선정교수' 탭 자동 등록·선정 취소 시 삭제 (설정 '예약모듈시트ID')
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, defaultSheets, fullData } = require('./fake-gas');

const BOOK = 'BOOKING_SHEET_ID_0000000000000000000000';
const SELECTED_HEAD = [['이메일', '학기', '과목명', '비고']];
const copy = o => JSON.parse(JSON.stringify(o));

function env({ withId = true, remote = true, listHasWish = true } = {}) {
  const sheets = defaultSheets();
  if (withId) sheets['설정'].push(['예약모듈시트ID', BOOK]);
  if (listHasWish) sheets['신청목록'][0].push('희망촬영시기');
  const e = load({ sheets, remote: remote ? { [BOOK]: { '선정교수': copy(SELECTED_HEAD) } } : {} });
  return e;
}
function selfStudio(periods, note) {
  const d = fullData();
  d.basic.shootType = '셀프스튜디오';
  d.basic.shootPeriods = periods;
  d.basic.shootNote = note;
  return d;
}
function edit(e, value, row = 2) {
  const list = e.sheet('신청목록');
  const col = list.rows[0].indexOf('선정상태') + 1;
  list._set(row, col, value);
  e.g.onStatusEdit({ range: list.getRange(row, col), value });
  return list.notes[row + ',' + col] || '';
}
const selectedRows = e => e.remote(BOOK, '선정교수').records();

test('[v1.0.4] 희망 촬영 시기 선택지: 개발기간을 열흘 단위로 나눔', () => {
  const e = env();
  const cfg = e.g.getConfig_();
  assert.equal(e.g.shootSlots_(cfg).join(','), '1월 상순,1월 중순,1월 하순,2월 상순,2월 중순');   // 01-05 ~ 02-20
  cfg['개발기간시작'] = e.D('2026-12-15T00:00:00+09:00');
  cfg['개발기간종료'] = e.D('2027-02-19T00:00:00+09:00');
  assert.equal(e.g.shootSlots_(cfg).join(','), '12월 중순,12월 하순,1월 상순,1월 중순,1월 하순,2월 상순,2월 중순');
  assert.equal(e.g.getInitData().shootSlots.length, 5);
});

test('[v1.0.4] 희망 촬영 시기: 셀프스튜디오면 신청목록에 기록, 목록 밖 값은 버리고, 다른 촬영방식이면 비움', () => {
  const e = env();
  const r = e.g.submitApp({ id: '', data: selfStudio(['1월 상순', '1월 중순', '3월 상순'], ' 화·목 오전 ') });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(e.sheet('신청목록').records()[0]['희망촬영시기'], '1월 상순, 1월 중순 / 화·목 오전');
  const back = e.g.loadApp(r.id).data.basic;
  assert.equal(back.shootPeriods.length, 2);
  const d = selfStudio(['1월 상순'], '오전');
  d.basic.shootType = '연구실';
  const r2 = e.g.submitApp({ id: '', data: d });
  assert.equal(e.sheet('신청목록').records()[1]['희망촬영시기'], '');
  assert.equal(e.g.loadApp(r2.id).data.basic.shootPeriods.length, 0);
});

test('[v1.0.4] setup: 신청목록에 희망촬영시기 열이 없으면 마지막에 만들어 준다(다시 실행해도 하나)', () => {
  const e = env({ listHasWish: false });
  e.g.setup();
  e.g.setup();
  const head = e.sheet('신청목록').rows[0];
  assert.equal(head.filter(h => h === '희망촬영시기').length, 1);
  assert.equal(head[head.length - 1], '희망촬영시기');
});

test('[v1.0.4] 선정 → 예약 모듈 선정교수 탭에 자동 등록(이메일·학기·과목명·비고), 다시 선정해도 한 줄', () => {
  const e = env();
  const r = e.g.submitApp({ id: '', data: selfStudio(['1월 상순'], '화·목 오전') });
  e.state.mails.length = 0;
  assert.equal(edit(e, '심의중'), '');
  assert.equal(selectedRows(e).length, 0, '심의중에는 등록 안 함');
  const note = edit(e, '선정');
  assert.equal(e.state.mails.length, 1, '선정 메일');
  assert.match(note, /선정 메일 발송/);
  assert.match(note, /예약 모듈 선정교수 등록/);
  let rows = selectedRows(e);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]['이메일'], 'prof.a@hanyang.ac.kr');
  assert.equal(rows[0]['학기'], '2027-1학기');
  assert.equal(rows[0]['과목명'], fullData().basic.nameKo);
  assert.equal(rows[0]['비고'], '신청모듈 자동 · ' + r.id + ' · 희망 촬영: 1월 상순 / 화·목 오전');
  edit(e, '선정');
  assert.equal(selectedRows(e).length, 1, '중복 없음');
});

test('[v1.0.4] 선정을 취소(미선정·보완요청·심의중)하면 그 접수번호 줄만 지우고, 손으로 넣은 줄은 그대로', () => {
  const e = env();
  e.remote(BOOK, '선정교수').appendRow(['manual@hanyang.ac.kr', '2027-1학기', '수동 등록 과목', '담당자 직접 입력']);
  e.g.submitApp({ id: '', data: fullData() });
  edit(e, '선정');
  assert.equal(selectedRows(e).length, 2);
  const list = e.sheet('신청목록');
  list._set(2, list.rows[0].indexOf('미선정사유') + 1, '예산 초과');
  const note = edit(e, '미선정');
  assert.match(note, /예약 모듈 선정교수에서 삭제/);
  const rows = selectedRows(e);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]['이메일'], 'manual@hanyang.ac.kr');
});

test('[v1.0.4] 예약모듈시트ID가 비어 있으면 지금처럼 수동(아무것도 안 함), ID가 틀리면 메일은 보내고 메모로 알림', () => {
  const none = env({ withId: false });
  none.g.submitApp({ id: '', data: fullData() });
  assert.doesNotMatch(edit(none, '선정'), /예약 모듈/);

  const bad = env({ remote: false });
  bad.g.submitApp({ id: '', data: fullData() });
  bad.state.mails.length = 0;
  const note = edit(bad, '선정');
  assert.equal(bad.state.mails.length, 1, '선정 메일은 발송');
  assert.match(note, /예약 모듈 등록 실패: 문서를 찾을 수 없거나 권한이 없습니다/);
});

test('[v1.0.4] setup: 예약모듈시트ID가 있으면 시트·선정교수 탭을 미리 확인한다', () => {
  env().g.setup();                                              // 정상
  assert.throws(() => env({ remote: false }).g.setup(), /예약모듈시트ID로 시트를 열 수 없습니다/);
  const sheets = defaultSheets();
  sheets['설정'].push(['예약모듈시트ID', BOOK]);
  const noTab = load({ sheets, remote: { [BOOK]: { '다른탭': [['a']] } } });
  assert.throws(() => noTab.g.setup(), /'선정교수' 탭이 없습니다/);
  env({ withId: false }).g.setup();                             // 비워 두면 확인 안 함
});
