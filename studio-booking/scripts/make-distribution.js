#!/usr/bin/env node
/**
 * 배포 자료 만들기: 예약 주소 점검 + 예약 QR 코드 + 안내 메일·공문·배너·출입문 안내문
 *
 *   npm run dist -- https://script.google.com/a/macros/hanyang.ac.kr/s/AKfy…/exec
 *   npm run dist -- <주소> --out 다른폴더      (기본: docs/배포)
 *
 * 만드는 것: 예약QR.png(인쇄용 1024px), 예약QR.svg, 그리고 scripts/dist-templates/*.md의 {예약URL}을 바꾼 문서들
 * (스튜디오별 체크인 QR은 담당자 화면 'QR 인쇄' 탭에서 인쇄합니다)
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
  if (!s) throw new Error('예약 주소가 비어 있습니다.');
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

/** 템플릿의 {예약URL}을 바꾼 문서들 { 파일이름: 내용 } */
function renderDocs(url) {
  const out = {};
  fs.readdirSync(TEMPLATES).filter((f) => f.endsWith('.md')).sort().forEach((f) => {
    out[f] = fs.readFileSync(path.join(TEMPLATES, f), 'utf8').split('{예약URL}').join(url);
  });
  return out;
}

async function make(rawUrl, outDir = DEFAULT_OUT) {
  const QRCode = require('qrcode');
  const { url, note } = checkUrl(rawUrl);
  fs.mkdirSync(outDir, { recursive: true });
  const opt = { errorCorrectionLevel: 'M', margin: 2 };
  await QRCode.toFile(path.join(outDir, '예약QR.png'), url, Object.assign({ width: 1024 }, opt));
  fs.writeFileSync(path.join(outDir, '예약QR.svg'), await QRCode.toString(url, Object.assign({ type: 'svg' }, opt)));
  const docs = renderDocs(url);
  Object.entries(docs).forEach(([f, text]) => fs.writeFileSync(path.join(outDir, f), text));
  const stamp = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
  fs.writeFileSync(path.join(outDir, 'README.md'), [
    '# 셀프스튜디오 예약 배포 자료', '',
    '- 예약 주소: ' + url, '- 주소 점검: ✅ ' + note, '- 만든 때: ' + stamp, '',
    '| 파일 | 쓰는 곳 |', '| --- | --- |',
    '| [예약QR.png](예약QR.png) | 공문 붙임·포스터·안내 메일 첨부(인쇄용 1024px) |',
    '| [예약QR.svg](예약QR.svg) | 크기를 키워도 깨지지 않는 벡터 QR(포스터·현수막) |',
    '| [교직원안내_메일.md](교직원안내_메일.md) | 오픈 안내 메일(교수·강사·직원·조교 전체) |',
    '| [선정교수안내_메일.md](선정교수안내_메일.md) | 플립러닝 선정 교수님께 8주 우선 예약 안내 |',
    '| [공문_안내문구.md](공문_안내문구.md) | 공문 본문·붙임용 예약 방법 문단 |',
    '| [홈페이지_배너문구.md](홈페이지_배너문구.md) | 홈페이지·게시판 배너, 공지 |',
    '| [출입문_안내문.md](출입문_안내문.md) | 스튜디오 복도·출입문 옆 A4 예약 안내 |', '',
    '> 스튜디오마다 다른 **체크인 QR**은 담당자 화면(`예약 주소?p=admin`) > QR 인쇄 탭에서 인쇄합니다.',
    '> 코드를 고쳐도 **배포 관리 > ✏️ > 새 버전**으로 배포하면 이 주소와 인쇄한 QR은 그대로입니다.', '',
  ].join('\n'));
  return { url, note, outDir, files: ['예약QR.png', '예약QR.svg', 'README.md'].concat(Object.keys(docs)) };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--out');
  const outDir = oi > -1 ? path.resolve(args[oi + 1]) : DEFAULT_OUT;
  const url = args.filter((a, i) => oi === -1 || (i !== oi && i !== oi + 1))[0];
  make(url, outDir).then((r) => {
    console.log('✅ 주소 점검: ' + r.note);
    console.log('   ' + r.url);
    console.log('만든 파일 (' + path.relative(ROOT, r.outDir) + '):');
    r.files.forEach((f) => console.log('  - ' + f));
  }).catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
}

module.exports = { checkUrl, renderDocs, make };
