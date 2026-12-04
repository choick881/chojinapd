#!/usr/bin/env node
/**
 * tools/HyflipTools.gs 만들기: 템플릿 + 비식별 샘플 4건(test/fixtures/samples-2027-1.json)
 *   npm run build:tools          → 파일 생성
 *   npm run build:tools -- --check → 생성 결과와 저장된 파일이 같은지만 확인(다르면 실패)
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const TEMPLATE = path.join(ROOT, 'tools', 'HyflipTools.template.gs');
const OUT = path.join(ROOT, 'tools', 'HyflipTools.gs');

function build() {
  const samples = require(path.join(ROOT, 'test', 'fixtures', 'samples-2027-1.json'))
    .map(s => ({ label: s.label, courseRow: s.courseRow.map(String), data: s.data }));
  const tpl = fs.readFileSync(TEMPLATE, 'utf8');
  if (!tpl.includes('/*__SAMPLES__*/[]')) throw new Error('템플릿에 /*__SAMPLES__*/[] 자리가 없습니다');
  return tpl.replace('/*__SAMPLES__*/[]', JSON.stringify(samples));
}

if (require.main === module) {
  const text = build();
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== text) { console.error('tools/HyflipTools.gs가 최신이 아닙니다. npm run build:tools 를 실행하세요.'); process.exit(1); }
    console.log('tools/HyflipTools.gs 최신 상태');
  } else {
    fs.writeFileSync(OUT, text);
    console.log('만듦: tools/HyflipTools.gs (' + Math.round(text.length / 1024) + 'KB)');
  }
}
module.exports = { build, OUT };
