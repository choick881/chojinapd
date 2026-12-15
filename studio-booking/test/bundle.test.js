// 붙여넣기용 설치 꾸러미(설치파일/)가 src/ 와 같고, 한 파일로 합친 Code.gs가 그대로 동작하는지
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { diff, jsFiles, OUT } = require('../scripts/make-paste-bundle');
const { createGasEnv } = require('./gas-mock.js');

const CODE = path.join(OUT, 'Code.gs');

test('[설치파일] src/ 와 같은 최신 상태 (다르면 npm run bundle)', () => {
  assert.deepEqual(diff(), []);
});

test('[설치파일] 붙여넣을 파일 8개, Code.gs에 src/*.js 전부(Rules·Db 먼저)', () => {
  const list = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? list(path.join(d, e.name)).map((x) => e.name + '/' + x) : [e.name]);
  const paste = list(OUT).filter((f) => f !== 'README.md').sort();
  assert.equal(paste.length, 8);
  assert.ok(paste.includes('Code.gs') && paste.includes('appsscript.json') && paste.includes('ui/AppJs.html'));
  const code = fs.readFileSync(CODE, 'utf8');
  const order = jsFiles();
  assert.deepEqual(order.slice(0, 2), ['Rules.js', 'Db.js']);
  order.forEach((f) => assert.ok(code.includes('// ===== ' + f + ' ====='), f + ' 빠짐'));
  new vm.Script(code, { filename: 'Code.gs' });
  const readme = fs.readFileSync(path.join(OUT, 'README.md'), 'utf8');
  assert.match(readme, /자동 번역/);
  assert.equal((readme.match(/raw\.githubusercontent\.com/g) || []).length, 8);
});

test('[설치파일] 합친 Code.gs만으로 설치·예약·자동 점검 함수가 동작', () => {
  const env = createGasEnv({ owner: 'hyflip@school.ac.kr', now: '2026-12-01T14:10:00+09:00', sourceFiles: [CODE] });
  ['doGet', 'setup', 'apiCreateBooking', 'jobNoShows', 'prepareTestCopy', 'runSelfTest', 'cleanupSelfTest', 'prepareRealSheet']
    .forEach((fn) => assert.equal(typeof env.ctx[fn], 'function', fn));
  env.as('hyflip@school.ac.kr');
  env.call('setup');
  env.setConfig('학교 도메인', 'school.ac.kr');
  env.as('prof@school.ac.kr');
  const r = env.call('apiCreateBooking', { studioId: 'ST01', date: '2026-12-03', startMin: 600, endMin: 660, support: false,
    name: '김교수', org: '경영대학', userType: '교수', shootType: '일반 강의', purpose: '일반 강의', agreedPrivacy: true, agreedRules: true });
  assert.equal(r.status, '확정');
  assert.match(env.ctx.doGet({ parameter: {} }).getContent(), /셀프스튜디오 예약/);
});
