#!/usr/bin/env node
/**
 * 교수님 배포용 자료 만들기: 신청 주소 점검 + QR 코드 + 안내 메일·공문·배너 문구
 *
 *   npm run dist -- https://script.google.com/a/macros/hanyang.ac.kr/s/AKfy…/exec
 *   npm run dist -- <주소> --out 다른폴더      (기본: docs/배포)
 *
 * 만드는 것: 신청QR.png(인쇄용 1024px), 신청QR.svg, 그리고 scripts/dist-templates/*.md의 {신청URL}을 바꾼 문서들
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TEMPLATES = path.join(__dirname, 'dist-templates');
const DEFAULT_OUT = path.join(ROOT, 'docs', '배포');
const DOMAIN = 'hanyang.ac.kr';

/** 웹 앱 주소 점검. 문제가 있으면 이유를 담아 throw, 괜찮으면 { url, note } */
function checkUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) throw new Error('신청 주소가 비어 있습니다.');
  let u;
  try { u = new URL(s); } catch (e) { throw new Error('주소 형식이 아닙니다: ' + s); }
  if (u.protocol !== 'https:') throw new Error('https:// 로 시작해야 합니다.');
  if (u.hostname !== 'script.google.com') throw new Error('구글 Apps Script 웹 앱 주소(script.google.com)가 아닙니다: ' + u.hostname);
  if (/\/dev$/.test(u.pathname)) throw new Error('/dev 로 끝나는 주소는 개발자 전용 테스트 주소입니다. 배포 > 배포 관리에서 /exec 주소를 복사하세요.');
  if (!/\/exec$/.test(u.pathname)) throw new Error('/exec 로 끝나야 합니다(웹 앱 배포 주소). 지금: ' + u.pathname);
  const dom = u.pathname.match(/^\/a\/macros\/([^/]+)\/s\/([-\w]{20,})\/exec$/);
  if (dom) {
    if (dom[1] !== DOMAIN) throw new Error('다른 도메인(' + dom[1] + ') 계정으로 배포한 주소입니다. hyflip@' + DOMAIN + '으로 배포하세요.');
    return { url: u.origin + u.pathname, note: '학교 도메인 주소(권장 형식)' };
  }
  if (/^\/macros\/s\/[-\w]{20,}\/exec$/.test(u.pathname)) {
    return { url: u.origin + u.pathname, note: '일반 형식 주소. 학교 계정으로 로그인하면 열리지만, 배포 화면의 /a/macros/' + DOMAIN + '/… 주소를 쓰는 것을 권장' };
  }
  throw new Error('웹 앱 주소 형식이 아닙니다: ' + u.pathname);
}

/** 템플릿의 {신청URL}을 바꾼 문서들 { 파일이름: 내용 } */
function renderDocs(url) {
  const out = {};
  fs.readdirSync(TEMPLATES).filter(f => f.endsWith('.md')).sort().forEach(f => {
    out[f] = fs.readFileSync(path.join(TEMPLATES, f), 'utf8').split('{신청URL}').join(url);
  });
  return out;
}

async function make(rawUrl, outDir = DEFAULT_OUT) {
  const QRCode = require('qrcode');
  const { url, note } = checkUrl(rawUrl);
  fs.mkdirSync(outDir, { recursive: true });
  const png = path.join(outDir, '신청QR.png');
  const svg = path.join(outDir, '신청QR.svg');
  const opt = { errorCorrectionLevel: 'M', margin: 2 };
  await QRCode.toFile(png, url, Object.assign({ width: 1024 }, opt));
  fs.writeFileSync(svg, await QRCode.toString(url, Object.assign({ type: 'svg' }, opt)));
  const docs = renderDocs(url);
  Object.entries(docs).forEach(([f, text]) => fs.writeFileSync(path.join(outDir, f), text));
  const stamp = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
  fs.writeFileSync(path.join(outDir, 'README.md'), [
    '# 교수님 배포 자료 (2027-1 HY FLIP 신청)', '',
    '- 신청 주소: ' + url, '- 주소 점검: ✅ ' + note, '- 만든 때: ' + stamp, '',
    '| 파일 | 쓰는 곳 |', '| --- | --- |',
    '| [신청QR.png](신청QR.png) | 공문 붙임·포스터·안내 메일 첨부(인쇄용 1024px) |',
    '| [신청QR.svg](신청QR.svg) | 크기를 키워도 깨지지 않는 벡터 QR(포스터·현수막) |',
    '| [교수안내_메일.md](교수안내_메일.md) | 오픈 안내 메일(전체 교수) |',
    '| [재신청안내_메일.md](재신청안내_메일.md) | 오픈 전 공문 접수 교수님께 재신청 요청 |',
    '| [공문_안내문구.md](공문_안내문구.md) | 공문 본문·붙임용 신청 방법 문단 |',
    '| [홈페이지_배너문구.md](홈페이지_배너문구.md) | 홈페이지·게시판 배너, 공지 |', '',
    '> 12/5 09:00 전에는 "지금은 신청기간이 아닙니다"가 보이는 것이 정상입니다. 코드를 고쳐도 **배포 관리 > ✏️ > 새 버전**으로 배포하면 이 주소는 그대로입니다.', ''
  ].join('\n'));
  return { url, note, outDir, files: ['신청QR.png', '신청QR.svg', 'README.md'].concat(Object.keys(docs)) };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--out');
  const outDir = oi > -1 ? path.resolve(args[oi + 1]) : DEFAULT_OUT;
  const url = args.filter((a, i) => oi === -1 || (i !== oi && i !== oi + 1))[0];
  make(url, outDir).then(r => {
    console.log('✅ 주소 점검: ' + r.note);
    console.log('   ' + r.url);
    console.log('만든 파일 (' + path.relative(ROOT, r.outDir) + '):');
    r.files.forEach(f => console.log('  - ' + f));
  }).catch(e => { console.error('❌ ' + e.message); process.exit(1); });
}

module.exports = { checkUrl, renderDocs, make };
