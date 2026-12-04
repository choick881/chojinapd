// 자동 점검 도구(src/StudioTools.js)를 가짜 시트·캘린더·메일 위에서 실제로 돌려 보는 테스트
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGasEnv } = require('./gas-mock.js');

const OWNER = 'hyflip@school.ac.kr';
const STAFF = 'staff@school.ac.kr';
const kst = (s) => s + ':00+09:00';

function testProject(now) {
  const env = createGasEnv({ owner: OWNER, now: kst(now || '2026-12-01T14:10') });
  env.as(OWNER);
  const log = env.call('prepareTestCopy');
  env.setConfig('학교 도메인', 'school.ac.kr');
  env.setConfig('담당자 알림 메일', OWNER + ', ' + STAFF);
  return { env, log };
}

const results = (env) => env.ss().getSheetByName('자동점검').data.slice(2).filter((r) => r[0]);

test('prepareTestCopy: 테스트 이름의 관리 시트·[테스트] 캘린더·트리거', () => {
  const { env, log } = testProject();
  assert.equal(env.state.props.MODE, 'test');
  assert.match(env.ss().getName(), /_테스트$/);
  const cals = Object.values(env.state.calendars);
  assert.equal(cals.length, 10);
  assert.ok(cals.every((c) => c.getName().startsWith('[테스트] ')));
  assert.equal(env.state.triggers.length, 4);
  assert.match(log, /테스트 프로젝트 준비 끝/);
});

test('runSelfTest: 운영시간 중 실행하면 실패 0, 결과 탭 기록, 메일은 실행 계정·담당자에게만', () => {
  const { env } = testProject();
  env.state.outbox = [];
  const msg = env.call('runSelfTest');
  const rows = results(env);
  const failed = rows.filter((r) => r[2].startsWith('❌'));
  assert.deepEqual(failed, [], '실패 항목: ' + JSON.stringify(failed));
  assert.match(msg, /실패 0/);
  const names = rows.map((r) => r[1]).join('\n');
  ['예약 확정', '겹치는 시간', '시간 초과', '종일 일정', '선정교수', '지원 요청', '반려', '본인 취소', '대신 예약',
    'QR 체크인', '노쇼', '예약 제한', '노쇼 해제', '리마인더', '통계', '삭제예정일'].forEach((k) => assert.ok(names.includes(k), k + ' 항목 없음'));
  // 통과한 항목이 충분히 많아야 함(건너뜀 👀는 실행 계정·웹앱 주소·사람 확인 정도)
  assert.ok(rows.filter((r) => r[2].startsWith('✅')).length >= 22);
  const recipients = new Set(env.state.outbox.flatMap((m) => [m.to].concat(m.opts && m.opts.cc ? [m.opts.cc] : [])).flatMap((x) => String(x).split(/,\s*/)));
  assert.deepEqual([...recipients].sort(), [OWNER, STAFF].sort());
  // 점검용 선정교수 행은 바로 지워짐
  assert.equal(env.sheetRows('선정교수').length, 0);
});

test('runSelfTest: 운영시간 밖(새벽)에는 체크인·노쇼를 👀로 건너뛰고 실패하지 않음', () => {
  const { env } = testProject('2026-12-01T07:00');
  env.call('runSelfTest');
  const rows = results(env);
  assert.deepEqual(rows.filter((r) => r[2].startsWith('❌')), []);
  assert.ok(rows.find((r) => r[0] === '체크인')[2].startsWith('👀'));
  assert.ok(rows.find((r) => r[0] === '노쇼')[2].startsWith('👀'));
});

test('cleanupSelfTest: 점검 예약·일정·제재 기록 정리, 다시 실행 가능', () => {
  const { env } = testProject();
  env.call('runSelfTest');
  assert.ok(env.sheetRows('예약').length > 5);
  assert.throws(() => env.call('runSelfTest'), /cleanupSelfTest/);
  const msg = env.call('cleanupSelfTest');
  assert.match(msg, /정리 끝/);
  assert.equal(env.sheetRows('예약').length, 0);
  assert.equal(env.sheetRows('노쇼제재').length, 0);
  assert.equal(Object.values(env.state.calendars).reduce((n, c) => n + c.events.length, 0), 0);
  assert.ok(env.ss().getSheetByName('자동점검'), '결과 탭은 남김');
  env.at(kst('2026-12-01T15:10'));
  env.call('runSelfTest');
  assert.deepEqual(results(env).filter((r) => r[2].startsWith('❌')), []);
});

test('안전장치: 실제 프로젝트에서는 점검 함수가, 테스트 프로젝트에서는 실제 준비 함수가 막힘', () => {
  const real = createGasEnv({ owner: OWNER, now: kst('2026-12-01T10:00') });
  real.as(OWNER);
  const log = real.call('prepareRealSheet');
  assert.match(log, /실제 프로젝트 준비 끝/);
  assert.match(log, /웹앱 주소가 비어/);
  assert.doesNotMatch(real.ss().getName(), /테스트/);
  assert.throws(() => real.call('runSelfTest'), /테스트 프로젝트에서만/);
  assert.throws(() => real.call('cleanupSelfTest'), /테스트 프로젝트에서만/);
  assert.throws(() => real.call('prepareTestCopy'), /실제 관리 시트/);

  const { env } = testProject();
  assert.throws(() => env.call('prepareRealSheet'), /테스트용/);
});
