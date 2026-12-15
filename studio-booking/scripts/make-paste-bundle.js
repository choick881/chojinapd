#!/usr/bin/env node
/**
 * 붙여넣기용 설치 꾸러미 만들기 (브라우저만으로 설치할 때)
 *
 *   npm run bundle               → 설치파일/ 폴더를 새로 만듦
 *   npm run bundle -- --check    → 설치파일/ 이 src/ 와 같은지만 확인(다르면 실패)
 *
 * 만드는 것 (편집기에 붙여넣을 파일 8개)
 *   설치파일/Code.gs            src/*.js 9개를 한 파일로 이어 붙인 것(Rules·Db 먼저)
 *   설치파일/ui/*.html          화면 파일 6개(그대로 복사)
 *   설치파일/appsscript.json    웹앱·권한 설정(그대로 복사)
 *   설치파일/README.md          붙여넣기 순서 표
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, '설치파일');
const BRANCH = 'claude/eager-edison-cx9qfe';
const RAW = 'https://raw.githubusercontent.com/choick881/chojinapd/' + BRANCH + '/studio-booking/설치파일/';

// Rules·Db를 먼저 두면 다른 파일이 불러 쓰는 값이 먼저 정해집니다(clasp의 filePushOrder와 같은 순서)
const FIRST = ['Rules.js', 'Db.js'];
const UI_ORDER = ['Styles', 'Common', 'App', 'AppJs', 'Checkin', 'Admin'];

function jsFiles() {
  const all = fs.readdirSync(SRC).filter((f) => f.endsWith('.js')).sort();
  return FIRST.filter((f) => all.includes(f)).concat(all.filter((f) => !FIRST.includes(f)));
}

function uiFiles() {
  const all = fs.readdirSync(path.join(SRC, 'ui')).filter((f) => f.endsWith('.html')).map((f) => f.replace(/\.html$/, ''));
  const known = UI_ORDER.filter((n) => all.includes(n));
  return known.concat(all.filter((n) => !known.includes(n)).sort());
}

function version() {
  return require(path.join(ROOT, 'package.json')).version;
}

/** { 상대경로: 내용 } */
function build() {
  const files = {};
  const js = jsFiles();
  files['Code.gs'] = [
    '/**',
    ' * HY FLIP 셀프스튜디오 예약 v' + version() + ' — 붙여넣기용 한 파일 (scripts/make-paste-bundle.js가 만듦, 직접 고치지 마세요)',
    ' * 들어 있는 파일: ' + js.join(', '),
    ' * 편집기의 Code.gs 내용을 모두 지우고 이 파일 전체를 붙여넣으세요.',
    ' */',
    '',
  ].join('\n') + js.map((f) => '// ===== ' + f + ' =====\n' + fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\s+$/, '') + '\n').join('\n');
  uiFiles().forEach((n) => { files['ui/' + n + '.html'] = fs.readFileSync(path.join(SRC, 'ui', n + '.html'), 'utf8'); });
  files['appsscript.json'] = fs.readFileSync(path.join(SRC, 'appsscript.json'), 'utf8');
  files['README.md'] = readme(uiFiles());
  return files;
}

function link(rel) {
  return RAW + rel.split('/').map(encodeURIComponent).join('/');
}

function readme(ui) {
  const rows = [
    ['`Code.gs`', '처음부터 있음 — 안의 내용을 **모두 지우고** 붙여넣기', 'Code.gs'],
  ].concat(ui.map((n) => ['`ui/' + n + '`', '파일 옆 **+ > HTML**, 이름 `ui/' + n + '` (슬래시 포함)', 'ui/' + n + '.html']))
    .concat([['`appsscript.json`', '⚙ 프로젝트 설정 > **"편집기에서 \'appsscript.json\' 매니페스트 파일 표시"** 체크', 'appsscript.json']]);
  return [
    '# 설치파일 — 브라우저만으로 예약 모듈 설치하기 (v' + version() + ')',
    '',
    '이 폴더의 파일 **' + rows.length + '개**를 Apps Script 편집기에 붙여넣으면 설치가 끝납니다. (`src/` 폴더의 파일 16개를 합친 것과 내용이 같습니다)',
    '',
    '> ⚠️ **크롬 자동 번역을 꼭 끄세요.** 주소창 오른쪽 번역 아이콘 → **원본 보기**. 번역된 화면에서 복사하면 코드 글자가 바뀌어 동작하지 않습니다.',
    '> ✅ 모든 작업은 **hyflip@hanyang.ac.kr**로 로그인한 브라우저에서 합니다.',
    '',
    '## 순서',
    '1. https://script.google.com → **새 프로젝트** → 이름을 `HY FLIP 셀프스튜디오 예약`으로 바꿉니다(테스트용이면 `… (테스트)`).',
    '2. 아래 표의 원문 링크를 하나씩 열어 **Ctrl+A → Ctrl+C**, 편집기의 같은 이름 파일에 **전체 덮어쓰기**, 💾 저장(Ctrl+S).',
    '3. 함수 선택 칸에서 `prepareRealSheet`(실제용) 또는 `prepareTestCopy`(테스트용)를 고르고 **▶실행** → 권한 허용.',
    '4. 실행 로그의 관리 시트 주소를 엽니다. 다음 단계는 [자동점검_실행.md](../docs/자동점검_실행.md).',
    '',
    '| # | 편집기 파일 이름 | 없으면 만드는 법 | 원문(열어서 전체 복사) |',
    '| --- | --- | --- | --- |',
  ].concat(rows.map((r, i) => '| ' + (i + 1) + ' | ' + r[0] + ' | ' + r[1] + ' | [' + r[2].split('/').pop() + '](' + link(r[2]) + ') |'))
    .concat([
      '',
      '- 이름은 대소문자·슬래시까지 똑같이 맞춥니다. 확장자(`.gs`, `.html`)는 편집기가 자동으로 붙입니다.',
      '- 예전에 파일 16개로 설치한 프로젝트는 `Rules`·`Db` 등 스크립트 파일 8개를 지우고 `Code.gs` 하나로 바꿔도 됩니다(같은 함수가 두 번 있으면 오류).',
      '- 코드가 바뀌면 이 폴더 파일만 다시 붙여넣고 **배포 관리 → ✏️ → 새 버전**으로 갱신합니다(주소·QR 그대로).',
      '- 다른 방법: GitHub 저장소 화면 **Code → Download ZIP** → 압축을 풀고 `studio-booking/설치파일/` 폴더의 파일을 메모장으로 열어 복사해도 됩니다.',
      '',
    ]).join('\n');
}

function write() {
  const files = build();
  fs.rmSync(OUT, { recursive: true, force: true });
  Object.entries(files).forEach(([rel, text]) => {
    const p = path.join(OUT, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  });
  return Object.keys(files);
}

/** 저장된 설치파일/ 이 지금 src/ 로 만든 것과 같은지 — 다른 파일 이름 목록(같으면 빈 배열) */
function diff() {
  const want = build();
  const out = [];
  Object.entries(want).forEach(([rel, text]) => {
    const p = path.join(OUT, rel);
    if (!fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== text) out.push(rel);
  });
  return out;
}

if (require.main === module) {
  if (process.argv.includes('--check')) {
    const d = diff();
    if (d.length) { console.error('설치파일/ 이 최신이 아닙니다(' + d.join(', ') + '). npm run bundle 을 실행하세요.'); process.exit(1); }
    console.log('설치파일/ 최신 상태');
  } else {
    const files = write();
    console.log('만듦: 설치파일/ (' + files.length + '개) — ' + files.join(', '));
  }
}

module.exports = { build, diff, write, jsFiles, OUT };
