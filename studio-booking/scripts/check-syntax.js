#!/usr/bin/env node
/**
 * 문법 검사(실행하지 않음): src/*.js 와 src/ui/*.html 안의 <script> 블록
 *   npm run check
 * 편집기에 붙여넣거나 clasp push 하기 전에 오타로 웹앱 전체가 멈추는 일을 막습니다.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, '..', 'src');
const checked = [];

fs.readdirSync(SRC).filter((f) => f.endsWith('.js')).sort().forEach((f) => {
  new vm.Script(fs.readFileSync(path.join(SRC, f), 'utf8'), { filename: f });
  checked.push(f);
});

const UI = path.join(SRC, 'ui');
fs.readdirSync(UI).filter((f) => f.endsWith('.html')).sort().forEach((f) => {
  const html = fs.readFileSync(path.join(UI, f), 'utf8');
  const re = /<script>([\s\S]*?)<\/script>/g;
  let m, n = 0;
  while ((m = re.exec(html))) {
    // 템플릿 출력(<?!= boot ?>)은 값 자리라 null로 바꿔 검사
    const code = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null');
    new vm.Script(code, { filename: 'ui/' + f + '#script' + (++n) });
  }
  if (n) checked.push('ui/' + f);
});

JSON.parse(fs.readFileSync(path.join(SRC, 'appsscript.json'), 'utf8'));
checked.push('appsscript.json');
console.log('문법 검사 통과: ' + checked.join(', '));
