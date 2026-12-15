/**
 * 배포 자료 만들기(scripts/make-distribution.js) 테스트
 * 가짜 주소로 임시 폴더에 만들어 보고, QR을 다시 읽어 같은 주소인지 확인합니다.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkUrl, renderDocs, make } = require('../scripts/make-distribution');

const ID = 'AKfycbx' + 'B'.repeat(40);
const GOOD = `https://script.google.com/a/macros/hanyang.ac.kr/s/${ID}/exec`;

test('[배포] 주소 점검: 학교 도메인 /exec 주소는 통과', () => {
  assert.equal(checkUrl(GOOD).url, GOOD);
  assert.equal(checkUrl('  ' + GOOD + '?p=book ').url, GOOD, '공백·뒤쪽 파라미터 정리');
  assert.match(checkUrl(`https://script.google.com/macros/s/${ID}/exec`).note, /권장/);
});

test('[배포] 주소 점검: 잘못된 주소는 이유와 함께 거부', () => {
  assert.throws(() => checkUrl(''), /비어/);
  assert.throws(() => checkUrl('script.google.com/x'), /형식/);
  assert.throws(() => checkUrl(GOOD.replace('https:', 'http:')), /https/);
  assert.throws(() => checkUrl(GOOD.replace('/exec', '/dev')), /\/dev/);
  assert.throws(() => checkUrl(GOOD.replace('hanyang.ac.kr', 'gmail.com')), /다른 도메인/);
  assert.throws(() => checkUrl('https://docs.google.com/spreadsheets/d/x/edit'), /script\.google\.com/);
  assert.throws(() => checkUrl(GOOD.replace('/exec', '')), /\/exec/);
});

test('[배포] 안내문 5종: 주소가 모두 들어가고 남은 {자리표시}가 없음, 핵심 정보 포함', () => {
  const docs = renderDocs(GOOD);
  assert.deepEqual(Object.keys(docs).sort(),
    ['공문_안내문구.md', '교직원안내_메일.md', '선정교수안내_메일.md', '출입문_안내문.md', '홈페이지_배너문구.md']);
  Object.entries(docs).forEach(([f, t]) => {
    assert.ok(t.includes(GOOD), f + ': 주소 없음');
    assert.doesNotMatch(t, /\{[^}]*\}/, f + ': 자리표시 남음');
  });
  const mail = docs['교직원안내_메일.md'];
  ['교수·강사·직원·학과/개인 조교 누구나', '4주 앞', '8주 앞', '교수님 대신 예약', '18:00', 'QR 코드로 체크인', '02-2220-1406']
    .forEach((k) => assert.ok(mail.includes(k), '안내 메일에 ' + k));
  assert.ok(docs['선정교수안내_메일.md'].includes('8주 앞까지'));
});

test('[배포] QR 코드: 만든 PNG를 다시 읽으면 같은 주소', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-dist-'));
  const r = await make(GOOD, dir);
  assert.ok(r.files.includes('예약QR.png') && r.files.includes('README.md') && r.files.includes('출입문_안내문.md'));
  const { PNG } = require('pngjs');
  const jsQR = require('jsqr');
  const png = PNG.sync.read(fs.readFileSync(path.join(dir, '예약QR.png')));
  assert.equal(png.width, 1024);
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.ok(code, 'QR 인식 실패');
  assert.equal(code.data, GOOD);
  assert.match(fs.readFileSync(path.join(dir, '예약QR.svg'), 'utf8'), /^<svg/);
  assert.match(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), /체크인 QR/);
  fs.rmSync(dir, { recursive: true, force: true });
});
