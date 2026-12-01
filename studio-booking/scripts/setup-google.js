#!/usr/bin/env node
/**
 * HY FLIP 셀프스튜디오 구글 설정 마법사 (테스트용 프로젝트)
 *
 *   npm run setup:google                       # 대화형
 *   npm run setup:google -- --script-id=1AbC…  # 이미 만든 테스트 프로젝트의 스크립트 ID를 넘김
 *   npm run setup:google -- --script-id=… --yes   # 확인 질문 생략
 *
 * 하는 일
 *   1) 도구 설치(npm install)
 *   2) Apps Script API 설정 페이지 열기  ← 사람이 "사용" 클릭
 *   3) clasp 로그인                      ← 사람이 부서 공동계정으로 로그인·허용
 *   4) 테스트용 Apps Script 프로젝트 만들기(이미 있으면 그 ID 사용)
 *   5) 코드 올리기(clasp push)
 *   6) 테스트용 웹 앱 배포(처음이면 새로 만들고, 있으면 새 버전으로 갱신)
 *   7) .env.test 작성, 웹 앱 주소와 남은 일(prepareTestCopy → runSelfTest) 안내
 *
 * 실제 예약 페이지(prod)는 건드리지 않습니다.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ENV_FILE = path.join(ROOT, '.env.test');
const CLASP_JSON = path.join(ROOT, '.clasp.json');
const MANIFEST = path.join(ROOT, 'src', 'appsscript.json');
const CLASPRC = path.join(os.homedir(), '.clasprc.json');
const API_PAGE = 'https://script.google.com/home/usersettings';
const TITLE = 'HY FLIP 셀프스튜디오 예약 (테스트)';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/); return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
}));
const YES = !!args.yes;
const CLASP = process.env.STUDIO_CLASP || 'npx clasp';   // 테스트에서 가짜 clasp로 바꿀 수 있게

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((res) => rl.question(q, (a) => res(a.trim())));
const step = (n, t) => console.log(`\n▶ ${n}/7 ${t}`);
const hand = (t) => console.log(`  👉 직접 하실 일: ${t}`);

function run(cmd, opts = {}) {
  const r = spawnSync(cmd, { cwd: ROOT, shell: true, stdio: opts.capture ? ['inherit', 'pipe', 'inherit'] : 'inherit', encoding: 'utf8' });
  if (opts.capture && r.stdout) process.stdout.write(r.stdout);
  if (r.status !== 0 && !opts.allowFail) throw new Error(`명령이 실패했습니다: ${cmd}`);
  return r;
}
function openUrl(url) {
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  spawnSync(cmd, { shell: true, stdio: 'ignore' });
  console.log(`  (브라우저가 열리지 않으면 직접 여세요: ${url})`);
}
async function pause(msg) {
  if (YES) { console.log(`  (--yes: "${msg}" 확인 생략)`); return; }
  await ask(`  ${msg} 끝나면 Enter를 누르세요. `);
}
function readEnv() {
  if (!fs.existsSync(ENV_FILE)) return {};
  return Object.fromEntries(fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]));
}
/** 스크립트 ID, 또는 편집기 URL(…/projects/<ID>/edit)에서 ID를 뽑습니다 */
function parseScriptId(s) {
  s = String(s || '').trim();
  const m = s.match(/projects\/([-\w]{20,})/) || s.match(/\/d\/([-\w]{20,})/) || s.match(/^([-\w]{20,})$/);
  return m ? m[1] : '';
}
function writeClaspJson(scriptId) {
  fs.writeFileSync(CLASP_JSON, JSON.stringify({ scriptId, rootDir: 'src', filePushOrder: ['src/Rules.js', 'src/Db.js'] }, null, 2) + '\n');
}
/** clasp create는 appsscript.json(웹앱·권한 설정)을 덮어쓰므로 백업 후 복원 */
function createProject() {
  const manifest = fs.readFileSync(MANIFEST, 'utf8');
  const old = fs.existsSync(CLASP_JSON) ? fs.readFileSync(CLASP_JSON, 'utf8') : null;
  if (old) fs.unlinkSync(CLASP_JSON);
  try {
    run(`${CLASP} create --type standalone --title "${TITLE}" --rootDir src`);
    return JSON.parse(fs.readFileSync(CLASP_JSON, 'utf8')).scriptId;
  } finally {
    fs.writeFileSync(MANIFEST, manifest);
  }
}

async function main() {
  console.log('HY FLIP 셀프스튜디오 구글 설정 마법사 (테스트용 프로젝트)\n모든 로그인은 부서 공동계정 hyflip@hanyang.ac.kr로 하세요. 실제 예약 페이지는 건드리지 않습니다.');
  const env = readEnv();

  step(1, '도구 설치');
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 18) throw new Error(`Node.js 18 이상이 필요합니다(현재 ${process.versions.node}). https://nodejs.org 에서 LTS를 설치하세요.`);
  if (!fs.existsSync(path.join(ROOT, 'node_modules', '@google', 'clasp')) && !process.env.STUDIO_CLASP) run('npm install --no-audit --no-fund');
  else console.log('  이미 설치되어 있습니다.');

  step(2, 'Apps Script API 켜기');
  hand('열리는 페이지에서 "Google Apps Script API"를 "사용"으로 바꾸기 (이미 켜져 있으면 그대로)');
  if (!YES) openUrl(API_PAGE); else console.log(`  페이지: ${API_PAGE}`);
  await pause('API를 켜셨으면');

  step(3, 'clasp 로그인');
  if (fs.existsSync(CLASPRC)) console.log('  이미 로그인되어 있습니다. 다른 계정이면 "npx clasp logout" 후 다시 실행하세요.');
  else { hand('열리는 브라우저에서 hyflip@hanyang.ac.kr을 고르고 "허용"'); run(`${CLASP} login`); }

  step(4, '테스트용 Apps Script 프로젝트');
  let scriptId = parseScriptId(args['script-id'] || env.STUDIO_SCRIPT_ID);
  if (scriptId) console.log(`  기존 테스트 프로젝트 사용: ${scriptId.slice(0, 10)}…`);
  else { console.log(`  새 프로젝트 "${TITLE}"를 만듭니다.`); scriptId = createProject(); }
  if (!scriptId) throw new Error('스크립트 ID를 얻지 못했습니다. --script-id=… 로 다시 실행하세요.');
  writeClaspJson(scriptId);

  step(5, '코드 올리기 (clasp push)');
  run('node scripts/check-syntax.js');
  run(`${CLASP} push --force`);

  step(6, '테스트용 웹 앱 배포');
  let deploymentId = env.STUDIO_SCRIPT_ID === scriptId ? (env.STUDIO_DEPLOYMENT_ID || '') : '';
  const desc = `HY FLIP 셀프스튜디오 ${require('../package.json').version} 테스트`;
  if (deploymentId) {
    run(`${CLASP} deploy --deploymentId ${deploymentId} --description "${desc}"`);
  } else {
    const out = run(`${CLASP} deploy --description "${desc}"`, { capture: true }).stdout || '';
    const m = out.match(/(AKfy[-\w]+)/);
    if (!m) throw new Error('배포 ID를 찾지 못했습니다. "npx clasp deployments"로 확인해 .env.test에 직접 적어 주세요.');
    deploymentId = m[1];
  }
  fs.writeFileSync(ENV_FILE, `# 테스트용 프로젝트 (setup-google.js가 ${new Date().toISOString().slice(0, 10)}에 작성)\nSTUDIO_SCRIPT_ID=${scriptId}\nSTUDIO_DEPLOYMENT_ID=${deploymentId}\n`);

  step(7, '완료');
  const webUrl = `https://script.google.com/a/macros/hanyang.ac.kr/s/${deploymentId}/exec`;
  console.log('  .env.test를 저장했습니다. 다음부터는 "npm run deploy:test" 한 줄로 갱신됩니다.');
  console.log(`  테스트용 예약 페이지: ${webUrl}`);
  console.log('\n  남은 일 (편집기에서 ▶실행, docs/자동점검_실행.md):');
  console.log(`   1. prepareTestCopy 실행 → 권한 허용: https://script.google.com/home/projects/${scriptId}/edit`);
  console.log(`   2. 테스트 관리 시트 '설정' 탭 > 웹앱 주소에 위 주소 붙여넣기`);
  console.log('   3. runSelfTest 실행 → 관리 시트 "자동점검" 탭 확인 → cleanupSelfTest');
}

main().then(() => rl.close()).catch((e) => { console.error('\n❌ ' + e.message); rl.close(); process.exit(1); });
