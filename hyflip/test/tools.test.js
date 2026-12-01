/**
 * tools/HyflipTools.gs (자동 점검 도구) 테스트
 * 실제 구글에서 조피디님이 실행하기 전에, 가짜 GAS 환경에서 같은 순서로 돌려 봅니다.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { load, defaultSheets } = require('./fake-gas');
const { build, OUT } = require('../scripts/build-tools');

const TOOLS = path.join(__dirname, '..', 'tools', 'HyflipTools.gs');
const ACC = 'hyflip@hanyang.ac.kr';

/** 실제 시트처럼: 사본에는 실제 PDF폴더ID가 들어 있고, 신청목록에 보관기간 수식 열이 있음 */
function env({ name = 'HYFLIP_신청시스템_테스트', formulas = true, receipt } = {}) {
  const sheets = defaultSheets();
  if (receipt !== undefined) sheets['메일문구'][1][3] = receipt;
  sheets['현황'] = [['구분', '건수'], ['접수', 0]];
  const e = load({ sheets, name, user: ACC, extra: [TOOLS] });
  if (formulas) {
    const list = e.sheet('신청목록'), h = list.rows[0];
    const end = h.indexOf('학기종료일');
    const addYears = (n) => (line, sh) => {
      const v = line[end]; if (!v) return '';
      const d = new sh.DateCtor(v.getTime()); d.setFullYear(d.getFullYear() + n); return d;
    };
    list.formulaCols[h.indexOf('개인정보삭제일') + 1] = addYears(2);
    list.formulaCols[h.indexOf('이력삭제일') + 1] = addYears(10);
  }
  return e;
}
const cfg = (e) => Object.fromEntries(e.sheet('설정').rows.slice(1).map(r => [r[0], r[1]]));
const results = (e) => e.sheet('자동점검').rows.slice(2).filter(r => r[0]);

test('[도구] 생성된 HyflipTools.gs가 템플릿·샘플과 일치하고 샘플 4건(비식별)을 담고 있다', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), build());
  const text = fs.readFileSync(TOOLS, 'utf8');
  const emails = (text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []).filter(m => m !== 'hyflip@hanyang.ac.kr');
  assert.deepEqual(emails, [], '공동계정 외 이메일 없음(비식별)');
  ['TEST0001', 'TEST0002', 'TEST0003', 'TEST0004'].forEach(c => assert.ok(text.includes(c)));
});

test('[도구] prepareTestCopy: 테스트 폴더·신청기간·발신계정·학기종료일·테스트 과목·트리거', () => {
  const e = env();
  e.g.prepareTestCopy();
  const c = cfg(e);
  assert.ok(c['신청시작'] <= new Date(), '신청시작이 지금 이전');
  assert.equal(e.g.Utilities.formatDate(c['신청마감'], 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), '2026-12-31 17:00');
  assert.equal(c['발신계정'], ACC);
  assert.equal(e.g.Utilities.formatDate(c['학기종료일'], 'Asia/Seoul', 'yyyy-MM-dd'), '2027-06-21');
  assert.equal(c['Smart-B 최소주차'], 4);
  assert.equal(e.state.folders[c['PDF폴더ID']], 'HYFLIP_신청서PDF_테스트', '복사된 실제 폴더 대신 테스트 폴더');
  assert.equal(e.sheet('개설과목').records().length, 4);
  assert.deepEqual(e.state.triggers.sort(), ['monthlyCleanup', 'onStatusEdit']);
  e.g.prepareTestCopy();                                    // 다시 실행해도 과목·폴더·트리거 중복 없음
  assert.equal(e.sheet('개설과목').records().length, 4);
  assert.equal(Object.keys(e.state.folders).length, 1);
  assert.equal(e.state.triggers.length, 2);
});

test('[도구] 설정에 이미 적힌 문의처(담당자 이름 등)는 덮어쓰지 않고, 비어 있으면 채운다', () => {
  const a = env();
  a.sheet('설정').rows.find(r => r[0] === '담당자연락처')[1] = '에듀테크혁신팀 홍길동 02-2220-1406';
  a.g.prepareTestCopy();
  assert.equal(cfg(a)['담당자연락처'], '에듀테크혁신팀 홍길동 02-2220-1406');
  const b = env({ name: 'HYFLIP_신청시스템_데이터시트_v1.0' });
  b.sheet('설정').rows.find(r => r[0] === '담당자연락처')[1] = '';
  b.g.prepareRealSheet();
  assert.equal(cfg(b)['담당자연락처'], '에듀테크혁신팀 02-2220-1406');
});

test('[도구] 접수안내 문구: 서약서 별도 제출 문구가 있으면 바꾸고, 이미 바뀌었으면 그대로', () => {
  const a = env({ receipt: '{교수명} 교수님, 서명한 신청서와 개인정보서약서 1부를 제출하세요.' });
  a.g.prepareTestCopy();
  const body = a.sheet('메일문구').rows[1][3];
  assert.match(body, /서약서는 온라인 동의로 대신/);
  assert.match(body, /\{접수번호\}/);
  const b = env({ receipt: '안내문. 개인정보서약서는 따로 내지 않습니다.' });
  b.g.prepareTestCopy();
  assert.equal(b.sheet('메일문구').rows[1][3], '안내문. 개인정보서약서는 따로 내지 않습니다.');
});

test('[도구] runSelfTest: 실제 흐름 전부 통과(실패 0) → cleanupSelfTest로 원래대로', () => {
  const e = env();
  assert.throws(() => e.g.runSelfTest(), /prepareTestCopy/);
  e.g.prepareTestCopy();
  const msg = e.g.runSelfTest();
  const rows = results(e);
  const fails = rows.filter(r => /❌/.test(r[2]));
  assert.deepEqual(fails, [], '실패 항목: ' + JSON.stringify(fails));
  assert.match(msg, /실패 0/);
  const passed = rows.filter(r => /✅/.test(r[2])).map(r => r[1]);
  ['제출 → 접수번호', 'PDF 파일 생성(종류·크기·폴더)', 'Smart-F 영상 4주 → 제출 차단', '수정 재제출: 번호 유지·새 PDF·이전 PDF 휴지통·메일 없음',
    'A 선정 → 선정 메일(메일발송=Y)', 'D 미선정(사유 없음) → 메일 안 보냄 + 메모', 'D 사유 입력 후 → 미선정 메일(메일발송=Y)',
    'C 보완요청 → 메일(메일발송=Y)·교수 수정 가능', '개인정보삭제일 = 학기종료일 + 2년 (수식)', '접수 안내 메일 3통 발송', '심의 메일 3통 발송(선정·미선정·보완요청)']
    .forEach(n => assert.ok(passed.includes(n), '통과해야 함: ' + n));
  assert.ok(e.state.mails.every(m => m.to === ACC), '메일은 공동계정 자신에게만');
  assert.equal(e.state.mails.length, 6);
  assert.throws(() => e.g.runSelfTest(), /cleanupSelfTest/, '정리 전 다시 실행 막음');

  e.g.cleanupSelfTest();
  assert.equal(e.sheet('신청목록').records().filter(r => r['접수번호']).length, 0);
  assert.equal(e.sheet('신청상세').records().length, 0);
  assert.ok(Object.values(e.state.files).every(f => f.trashed), '점검 PDF 모두 휴지통');
  assert.deepEqual(e.state.props, {});
  e.g.runSelfTest();                                        // 정리 후 다시 점검 가능, 번호는 001부터
  assert.ok(results(e).some(r => r[3] === 'FL-2027-1-001'));
});

test('[도구] 시트에 보관기간 수식이 없으면 실패로 알려 준다', () => {
  const e = env({ formulas: false });
  e.g.prepareTestCopy();
  e.g.runSelfTest();
  const row = results(e).find(r => r[1].startsWith('개인정보삭제일'));
  assert.match(row[2], /❌/);
  assert.match(row[3], /수식 없음/);
});

test('[도구] 안전장치: 테스트 함수는 실제 시트에서, prepareRealSheet는 테스트 사본에서 거부', () => {
  const real = env({ name: 'HYFLIP_신청시스템_데이터시트_v1.0' });
  ['prepareTestCopy', 'runSelfTest', 'cleanupSelfTest'].forEach(f => assert.throws(() => real.g[f](), /테스트 사본에서만/));
  const t = env();
  assert.throws(() => t.g.prepareRealSheet(), /실제 시트에서만/);
});

test('[도구] prepareRealSheet: 실제 2027-1 값, 기존 PDF 폴더 유지, 개설과목 경고, setup', () => {
  const e = env({ name: 'HYFLIP_신청시스템_데이터시트_v1.0' });
  const before = cfg(e)['PDF폴더ID'];
  const log = e.g.prepareRealSheet();
  const c = cfg(e);
  const f = (d, p) => e.g.Utilities.formatDate(d, 'Asia/Seoul', p);
  assert.equal(f(c['신청시작'], 'yyyy-MM-dd HH:mm'), '2026-12-05 09:00');
  assert.equal(f(c['신청마감'], 'yyyy-MM-dd HH:mm'), '2026-12-14 17:00');
  assert.equal(f(c['개발기간종료'], 'yyyy-MM-dd'), '2027-02-19');
  assert.equal(c['발신계정'], ACC);
  assert.equal(c['PDF폴더ID'], before, '이미 있는 실제 폴더는 그대로');
  assert.match(log, /개설과목에 2027-1 과목이 없습니다/);
  assert.equal(e.state.triggers.length, 2);
  e.setUser('prof.x@hanyang.ac.kr');
  assert.equal(e.g.getInitData().open, new Date() >= new Date('2026-12-05T09:00:00+09:00') && new Date() <= new Date('2026-12-14T17:00:00+09:00'));
});

test('[도구] prepareRealSheet: PDF폴더ID가 비어 있거나 테스트 폴더면 실제 폴더를 만들어 넣는다', () => {
  const e = env({ name: 'HYFLIP_신청시스템_데이터시트_v1.0' });
  const rows = e.sheet('설정').rows;
  rows.find(r => r[0] === 'PDF폴더ID')[1] = '';
  e.g.prepareRealSheet();
  assert.equal(e.state.folders[cfg(e)['PDF폴더ID']], 'HYFLIP_신청서PDF');
});
