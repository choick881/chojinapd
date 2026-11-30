/**
 * 교수님 배포 자료 만들기(scripts/make-distribution.js) 테스트
 * 가짜 주소로 임시 폴더에 만들어 보고, QR을 다시 읽어 같은 주소인지 확인합니다.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkUrl, renderDocs, make } = require('../scripts/make-distribution');

const ID = 'AKfycbx' + 'A'.repeat(40);
const GOOD = `https://script.google.com/a/macros/hanyang.ac.kr/s/${ID}/exec`;

test('[배포] 주소 점검: 학교 도메인 /exec 주소는 통과', () => {
  assert.equal(checkUrl(GOOD).url, GOOD);
  assert.equal(checkUrl('  ' + GOOD + '?usp=sharing ').url, GOOD, '공백·뒤쪽 파라미터 정리');
  assert.match(checkUrl(`https://script.google.com/macros/s/${ID}/exec`).note, /권장/);
});

test('[배포] 주소 점검: 잘못된 주소는 이유와 함께 거부', () => {
  assert.throws(() => checkUrl(''), /비어/);
  assert.throws(() => checkUrl('script.google.com/x'), /형식/);
  assert.throws(() => checkUrl(GOOD.replace('/exec', '/dev')), /\/dev/);
  assert.throws(() => checkUrl(GOOD.replace('hanyang.ac.kr', 'gmail.com')), /다른 도메인/);
  assert.throws(() => checkUrl('https://docs.google.com/spreadsheets/d/x/edit'), /script\.google\.com/);
  assert.throws(() => checkUrl(GOOD.replace('/exec', '')), /\/exec/);
});

test('[배포] 안내문: 주소가 모두 들어가고 남은 {자리표시}가 없음, 핵심 정보 포함', () => {
  const docs = renderDocs(GOOD);
  assert.deepEqual(Object.keys(docs).sort(), ['공문_안내문구.md', '교수안내_메일.md', '재신청안내_메일.md', '홈페이지_배너문구.md']);
  Object.entries(docs).forEach(([f, t]) => {
    assert.ok(t.includes(GOOD), f + ': 주소 없음');
    assert.doesNotMatch(t, /\{[^}]*\}/, f + ': 자리표시 남음');
  });
  const mail = docs['교수안내_메일.md'];
  ['12. 5.(토) 09:00', '12. 14.(월) 17:00', 'Smart-B', '개인정보서약서는 따로 내지', '@hanyang.ac.kr', '02-2220-1406'].forEach(k => assert.ok(mail.includes(k), '안내 메일에 ' + k));
});

test('[배포] QR 코드: 만든 PNG를 다시 읽으면 같은 주소', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyflip-dist-'));
  const r = await make(GOOD, dir);
  assert.ok(r.files.includes('신청QR.png') && r.files.includes('README.md'));
  const { PNG } = require('pngjs');
  const jsQR = require('jsqr');
  const png = PNG.sync.read(fs.readFileSync(path.join(dir, '신청QR.png')));
  assert.equal(png.width, 1024);
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.ok(code, 'QR 인식 실패');
  assert.equal(code.data, GOOD);
  assert.match(fs.readFileSync(path.join(dir, '신청QR.svg'), 'utf8'), /^<svg/);
  fs.rmSync(dir, { recursive: true, force: true });
});
