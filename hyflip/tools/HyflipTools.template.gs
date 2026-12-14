/**
 * HY FLIP 자동 점검 도구 (HyflipTools.gs)
 * ───────────────────────────────────────────────────────────────
 * 신청 모듈과 같은 Apps Script 프로젝트에 붙여넣어 씁니다. (Code.gs의 함수를 그대로 호출)
 * 편집기 위쪽 함수 목록에서 고르고 ▶실행:
 *
 *   [테스트 사본]  시트 이름에 '테스트'가 있어야 동작
 *     1) prepareTestCopy   테스트 PDF 폴더·설정값·테스트 과목 4줄·접수안내 문구 입력 + setup
 *     2) runSelfTest       실제 구글 환경에서 샘플 4건 제출·PDF·메일·심의 메일·시트 수식 점검 → '자동점검' 탭
 *     3) cleanupSelfTest   점검으로 생긴 신청 행·신청상세·PDF 정리 (결과 탭은 남김)
 *
 *   [실제 시트]    시트 이름에 '테스트'가 없어야 동작
 *     4) prepareRealSheet  실제 PDF 폴더·2027-1 실제 설정값·접수안내 문구 입력 + setup
 *
 *   [어디서나]
 *     5) importPaperApps   '공문가져오기' 탭(교수이메일 | 데이터(JSON) | 결과)의 공문 접수 신청서를
 *                          그 교수님의 (미제출) 임시저장으로 만듦 → 교수님이 열어 확인·동의·제출
 *
 * 이 파일은 scripts/build-tools.js가 tools/HyflipTools.template.gs와 비식별 샘플 4건으로 만듭니다. 직접 고치지 마세요.
 */

const HT_SAMPLES = /*__SAMPLES__*/[];
const HT_ACCOUNT = 'hyflip@hanyang.ac.kr';
const HT_TEST_FOLDER = 'HYFLIP_신청서PDF_테스트';
const HT_REAL_FOLDER = 'HYFLIP_신청서PDF';
const HT_RESULT_TAB = '자동점검';
const HT_PROP = 'HT_SELFTEST';
const HT_RECEIPT_BODY = [
  '{교수명} 교수님, 안녕하십니까.',
  '{학기}학기 플립러닝 콘텐츠 개발 신청이 접수되었습니다.',
  '',
  '- 접수번호: {접수번호}',
  '- 과목: {과목명} ({수업유형})',
  '- 신청서 PDF: {PDF링크}',
  '',
  '서명한 신청서 1부를 소속 단과대학 RC 행정팀을 경유해 그룹웨어 공문으로 제출해 주십시오({마감일시}까지).',
  '개인정보서약서는 온라인 동의로 대신하므로 따로 내지 않으셔도 됩니다. 동의 내역(동의 일시 포함)은 신청서 PDF 마지막 쪽에 들어 있습니다.',
  '마감 전까지 신청 화면에서 내용을 수정할 수 있습니다.',
  '',
  '문의: {담당자연락처}',
  'HY FLIP 에듀테크혁신팀'
].join('\n');

/** 실제 2027-1 설정값 (docs/설정값_2027-1.md) */
function ht_realConfig_() {
  return [
    ['모집학기', '2027-1', true],
    ['신청시작', new Date('2026-12-05T09:00:00+09:00')],
    ['신청마감', new Date('2026-12-16T17:00:00+09:00')],   // 12/14 → 12/16 연장(12/14 결정)
    ['개발기간시작', new Date('2026-12-15T00:00:00+09:00')],
    ['개발기간종료', new Date('2027-02-19T00:00:00+09:00')],
    ['담당자연락처', '에듀테크혁신팀 02-2220-1406'],
    ['발신계정', HT_ACCOUNT],
    ['Smart-F 최소주차', 8],
    ['Smart-B 최소주차', 4],
    ['학기종료일', new Date('2027-06-21T00:00:00+09:00')]
  ];
}

/* ───────────────────────── 공통 ───────────────────────── */

function ht_isTestSheet_() { return /테스트|test/i.test(SpreadsheetApp.getActive().getName()); }
function ht_requireTest_() {
  if (!ht_isTestSheet_()) throw new Error('테스트 사본에서만 실행할 수 있습니다. 시트 이름에 "테스트"가 들어 있어야 합니다(지금: ' + SpreadsheetApp.getActive().getName() + ').');
}
function ht_requireReal_() {
  if (ht_isTestSheet_()) throw new Error('실제 시트에서만 실행할 수 있습니다. 지금 시트 이름에 "테스트"가 들어 있습니다(' + SpreadsheetApp.getActive().getName() + ').');
}
function ht_log_(lines, msg) { lines.push(msg); Logger.log(msg); }

/** 설정 탭: 항목이 있으면 값을 바꾸고, 없으면 맨 아래에 추가 */
/** 사람이 이미 적어 둔 값을 존중할 항목: 비어 있을 때만 채움 */
const HT_KEEP_IF_SET = ['담당자연락처'];
function ht_setConfig_(key, value, asText) {
  const sh = sh_(SHEET.CONFIG);
  const last = sh.getLastRow();
  let row = 0;
  if (last >= 2) {
    const keys = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) if (String(keys[i][0]).trim() === key) { row = i + 2; break; }
  }
  if (!row) { row = last + 1; sh.getRange(row, 1).setValue(key); }
  const cell = sh.getRange(row, 2);
  if (HT_KEEP_IF_SET.indexOf(key) > -1 && String(cell.getValue() || '').trim()) return;
  if (asText) { cell.setNumberFormat('@'); cell.setValue(String(value)); }
  else cell.setValue(value);
}
function ht_getConfig_(key) {
  const cfg = getConfig_();
  return cfg[key] === undefined ? '' : cfg[key];
}

/** 이름으로 드라이브 폴더 찾기(없으면 만들기) */
function ht_folder_(name) {
  const it = DriveApp.getFoldersByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFolder(name);
}
function ht_folderOk_(id) {
  if (!id) return null;
  try { return DriveApp.getFolderById(String(id)); } catch (e) { return null; }
}

/** 메일문구 접수안내: 비어 있거나 개인정보서약서 별도 제출 문구가 남아 있으면 새 문구로 바꿈(이전 문구는 로그에 남김) */
function ht_fixReceiptMail_(lines) {
  const m = sh_(SHEET.MAIL);
  const hm = headers_(m);
  const col = hm['본문'] || 4;
  const last = m.getLastRow();
  const kinds = last < 2 ? [] : m.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < kinds.length; i++) {
    if (String(kinds[i][0]).trim() !== '접수안내') continue;
    const cell = m.getRange(i + 2, col);
    const old = String(cell.getValue() || '');
    if (old && (old.indexOf('서약서') === -1 || old.indexOf('따로 내지') !== -1)) {
      ht_log_(lines, '· 메일문구 접수안내: 서약서 별도 제출 문구가 없어 그대로 둠');
      return;
    }
    cell.setValue(HT_RECEIPT_BODY);
    ht_log_(lines, '· 메일문구 접수안내 본문을 "서약서 불필요·동의 내역은 PDF 마지막 쪽" 문구로 바꿈' + (old ? ' (이전 문구: ' + old.slice(0, 60).replace(/\n/g, ' ') + '…)' : ''));
    return;
  }
  ht_log_(lines, '⚠️ 메일문구 탭에 "접수안내" 행이 없습니다. setup이 오류로 알려 줍니다.');
}

/* ───────────────────────── 1) 테스트 사본 준비 ───────────────────────── */

function prepareTestCopy() {
  ht_requireTest_();
  const lines = [];
  ht_log_(lines, '[prepareTestCopy] ' + SpreadsheetApp.getActive().getName());
  const user = String(Session.getActiveUser().getEmail() || '');
  if (user && user.toLowerCase() !== HT_ACCOUNT) ht_log_(lines, '⚠️ 지금 계정은 ' + user + ' 입니다. 부서 공동계정 ' + HT_ACCOUNT + '로 실행하는 것을 권장합니다.');

  // PDF 폴더: 사본에는 실제 폴더 ID가 복사되어 있을 수 있으므로 항상 테스트 폴더로 바꿈
  const folder = ht_folder_(HT_TEST_FOLDER);
  ht_setConfig_('PDF폴더ID', folder.getId());
  ht_log_(lines, '· PDF폴더ID → ' + HT_TEST_FOLDER + ' (' + folder.getId() + ')');

  // 설정값: 실제 값과 같되 신청기간만 "지금 ~ 12/31"로
  ht_realConfig_().forEach(function (r) { ht_setConfig_(r[0], r[1], r[2]); });
  ht_setConfig_('신청시작', new Date(Date.now() - 60 * 1000));
  ht_setConfig_('신청마감', new Date('2026-12-31T17:00:00+09:00'));
  if (!ht_getConfig_('허용도메인')) ht_setConfig_('허용도메인', 'hanyang.ac.kr');
  ht_log_(lines, '· 설정: 신청기간 지금~2026-12-31 17:00, 발신계정 ' + HT_ACCOUNT + ', 학기종료일 2027-06-21, Smart-F 8·Smart-B 4');

  // 개설과목: 테스트 과목 4줄 (이미 있으면 건너뜀)
  const c = sh_(SHEET.COURSE);
  const ch = headers_(c);
  const have = {};
  if (c.getLastRow() >= 2) c.getRange(2, ch['학수번호'], c.getLastRow() - 1, 1).getValues().forEach(function (r) { have[String(r[0])] = true; });
  let added = 0;
  HT_SAMPLES.forEach(function (s) {
    if (have[s.courseRow[1]]) return;
    const row = c.getLastRow() + 1;
    c.getRange(row, 1).setNumberFormat('@');
    c.getRange(row, 1, 1, s.courseRow.length).setValues([s.courseRow]);
    added++;
  });
  ht_log_(lines, '· 개설과목: 테스트 과목 ' + added + '줄 추가' + (added < HT_SAMPLES.length ? ' (' + (HT_SAMPLES.length - added) + '줄은 이미 있음)' : ''));

  ht_fixReceiptMail_(lines);
  SpreadsheetApp.flush();
  setup();
  ht_log_(lines, '· setup 완료 (트리거 확인)');
  ht_log_(lines, '✅ 테스트 사본 준비 끝. 다음: runSelfTest 실행');
  return lines.join('\n');
}

/* ───────────────────────── 2) 자동 점검 ───────────────────────── */

function runSelfTest() {
  ht_requireTest_();
  const folderId = String(ht_getConfig_('PDF폴더ID') || '');
  const folder = ht_folderOk_(folderId);
  if (!folder || String(folder.getName()) !== HT_TEST_FOLDER) throw new Error('먼저 prepareTestCopy를 실행하세요. (PDF폴더ID가 테스트 폴더 ' + HT_TEST_FOLDER + '가 아닙니다)');
  const prev = PropertiesService.getScriptProperties().getProperty(HT_PROP);
  if (prev) throw new Error('이전 자동 점검 자료가 남아 있습니다. cleanupSelfTest를 먼저 실행하세요.');

  const out = [];   // [구분, 항목, 결과, 내용]
  const OK = '✅ 통과', NG = '❌ 실패', EYE = '👀 눈으로 확인';
  const rec = function (group, name, pass, note) { out.push([group, name, pass === true ? OK : pass === false ? NG : EYE, note || '']); };
  const step = function (group, name, fn) {
    try { fn(); } catch (e) { rec(group, name, false, '오류: ' + (e && e.message ? e.message : e)); }
  };
  const store = { ids: [], tmp: [], files: [] };
  const save = function () { PropertiesService.getScriptProperties().setProperty(HT_PROP, JSON.stringify(store)); };
  const copy = function (o) { return JSON.parse(JSON.stringify(o)); };
  const fileOf = function (url) { const id = fileIdFromUrl_(url); return id ? DriveApp.getFileById(id) : null; };
  const list = sh_(SHEET.LIST);
  const hm = headers_(list);
  const cellOf = function (id, col) { return list.getRange(findListRow_(id), hm[col]); };
  const editStatus = function (id, value) {
    const r = cellOf(id, '선정상태');
    r.setValue(value);
    onStatusEdit({ range: r, value: value });
    SpreadsheetApp.flush();
  };
  const user = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  const quota0 = MailApp.getRemainingDailyQuota();
  const ids = {};

  rec('환경', '실행 계정', user === HT_ACCOUNT ? true : null, user || '(확인 불가)');
  rec('환경', '모집학기·신청기간', isOpen_(getConfig_()) && String(ht_getConfig_('모집학기')) === '2027-1', '모집학기 ' + ht_getConfig_('모집학기') + ', 신청 가능=' + isOpen_(getConfig_()));

  // 샘플 A·C·D 제출 → 접수번호, 실제 PDF
  [0, 2, 3].forEach(function (k) {
    const s = HT_SAMPLES[k];
    step(s.label, '제출 → 접수번호·PDF', function () {
      const r = submitApp({ id: '', data: copy(s.data) });
      if (!r.ok) { rec(s.label, '제출 → 접수번호', false, (r.errors || []).join(' / ')); return; }
      ids[k] = r.id; store.ids.push(r.id); save();
      rec(s.label, '제출 → 접수번호', /^FL-2027-1-\d{3}$/.test(r.id), r.id);
      const f = fileOf(r.pdf);
      store.files.push(f.getId()); save();
      const parent = f.getParents().hasNext() ? f.getParents().next().getId() : '';
      rec(s.label, 'PDF 파일 생성(종류·크기·폴더)', f.getMimeType() === 'application/pdf' && f.getSize() > 0 && parent === folder.getId(),
        f.getMimeType() + ', ' + Math.round(f.getSize() / 1024) + 'KB, ' + (parent === folder.getId() ? '테스트 폴더' : '다른 폴더'));
      rec(s.label, 'PDF 열어 한글·표 모양 확인', null, r.pdf);
    });
  });
  const quota1 = MailApp.getRemainingDailyQuota();
  rec('메일', '접수 안내 메일 3통 발송', quota0 - quota1 >= 3 ? true : null,
    '메일 한도 ' + quota0 + ' → ' + quota1 + (quota0 - quota1 >= 3 ? '' : ' (한도 표시가 늦게 바뀔 수 있음: hyflip 메일함에서 3통 확인)'));

  // 샘플 B: Smart-F 영상 4주 → 차단 / 임시저장은 됨
  step(HT_SAMPLES[1].label, 'Smart-F 영상 4주 → 차단', function () {
    const r = submitApp({ id: '', data: copy(HT_SAMPLES[1].data) });
    rec(HT_SAMPLES[1].label, 'Smart-F 영상 4주 → 제출 차단', r.ok === false && (r.errors || []).join(' ').indexOf('8주') > -1, (r.errors || [r.id]).join(' / '));
    if (r.ok) { store.ids.push(r.id); save(); }
  });
  step(HT_SAMPLES[1].label, '임시저장 → 다시 열기', function () {
    const d = saveDraft({ id: '', step: 4, data: copy(HT_SAMPLES[1].data) });
    store.tmp.push(d.id); save();
    const back = loadApp(d.id);
    rec(HT_SAMPLES[1].label, '임시저장 → 다시 열기(16주 그대로)', /^TMP-/.test(d.id) && back.data && back.data.weeks && back.data.weeks.length === 16, d.id);
  });

  // A: 마감 전 수정 재제출 → 같은 번호, 새 PDF, 이전 PDF 휴지통
  step(HT_SAMPLES[0].label, '수정 재제출', function () {
    const id = ids[0];
    if (!id) throw new Error('샘플 A 접수 실패로 건너뜀');
    const oldUrl = String(cellOf(id, 'PDF링크').getValue());
    const q = MailApp.getRemainingDailyQuota();
    const d = loadApp(id).data;
    d.strategy.textbook = '문화산업 회계 강의노트(교수 제작) — 자동 점검 수정';
    const r = submitApp({ id: id, data: d });
    const nf = fileOf(r.pdf); store.files.push(nf.getId()); save();
    const of = fileOf(oldUrl);
    rec(HT_SAMPLES[0].label, '수정 재제출: 번호 유지·새 PDF·이전 PDF 휴지통·메일 없음',
      r.ok && r.id === id && !r.isNew && r.pdf !== oldUrl && of.isTrashed() && MailApp.getRemainingDailyQuota() === q,
      r.id + ' / 이전 PDF 휴지통=' + of.isTrashed());
  });

  // 심의: 선정 / 미선정(사유 필수) / 보완요청 — 실제 onStatusEdit
  step('심의', '선정 메일', function () {
    const id = ids[0]; if (!id) throw new Error('샘플 A 없음');
    editStatus(id, '선정');
    rec('심의', 'A 선정 → 선정 메일(메일발송=Y)', String(cellOf(id, '메일발송').getValue()) === 'Y', id);
    rec('심의', 'A 선정 후 교수 수정 불가', loadApp(id).editable === false, '');
  });
  step('심의', '미선정 메일', function () {
    const id = ids[3]; if (!id) throw new Error('샘플 D 없음');
    editStatus(id, '미선정');
    const note = String(cellOf(id, '선정상태').getNote() || '');
    rec('심의', 'D 미선정(사유 없음) → 메일 안 보냄 + 메모', String(cellOf(id, '메일발송').getValue()) === 'N' && note.indexOf('미선정사유') > -1, note);
    cellOf(id, '미선정사유').setValue('자동 점검: 예산 범위 초과로 다음 학기 재신청 권장');
    editStatus(id, '미선정');
    rec('심의', 'D 사유 입력 후 → 미선정 메일(메일발송=Y)', String(cellOf(id, '메일발송').getValue()) === 'Y', id);
  });
  step('심의', '보완요청 메일', function () {
    const id = ids[2]; if (!id) throw new Error('샘플 C 없음');
    cellOf(id, '보완내용').setValue('자동 점검: 9~10주차 Pre-class 퀴즈 문항 수를 적어 주세요');
    cellOf(id, '보완기한').setValue(new Date(Date.now() + 7 * 86400000));
    editStatus(id, '보완요청');
    rec('심의', 'C 보완요청 → 메일(메일발송=Y)·교수 수정 가능', String(cellOf(id, '메일발송').getValue()) === 'Y' && loadApp(id).editable === true, id);
  });
  const quota2 = MailApp.getRemainingDailyQuota();
  rec('메일', '심의 메일 3통 발송(선정·미선정·보완요청)', quota1 - quota2 >= 3 ? true : null,
    '메일 한도 ' + quota1 + ' → ' + quota2 + ' · 모든 메일은 ' + (user || HT_ACCOUNT) + ' 메일함으로 감');

  // 시트 수식: 개인정보삭제일 = 학기종료일 + 2년, 이력삭제일
  step('시트', '보관기간 수식', function () {
    const id = ids[0] || ids[2] || ids[3]; if (!id) throw new Error('접수된 샘플 없음');
    SpreadsheetApp.flush();
    const end = cellOf(id, '학기종료일').getValue();
    const piCell = cellOf(id, '개인정보삭제일'), piv = piCell.getValue();
    const ymd = function (d) { return d instanceof Date ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : String(d || '(비어 있음)'); };
    rec('시트', '학기종료일 기록 = 2027-06-21', ymd(end) === '2027-06-21', ymd(end));
    const sem = cellOf(id, '학기').getValue();
    rec('시트', '신청목록 학기 칸 = 텍스트 2027-1(날짜로 안 바뀜)', typeof sem === 'string' && sem === '2027-1', String(sem));
    const want = end instanceof Date ? new Date(end.getFullYear() + 2, end.getMonth(), end.getDate()) : null;
    const piOk = piv instanceof Date && want && Math.abs(piv.getTime() - want.getTime()) <= 2 * 86400000;
    rec('시트', '개인정보삭제일 = 학기종료일 + 2년 (수식)', piOk, ymd(piv) + (piCell.getFormula() ? ' · 수식 있음' : ' · 수식 없음 → 2년 뒤 자동 삭제가 안 됨'));
    const hv = cellOf(id, '이력삭제일').getValue();
    rec('시트', '이력삭제일 계산됨 (수식)', hv instanceof Date, ymd(hv));
  });
  step('시트', '현황 탭', function () {
    const s = SpreadsheetApp.getActive().getSheetByName('현황');
    if (!s) { rec('시트', '현황 탭', null, '현황 탭 없음'); return; }
    const v = s.getRange(1, 1, Math.min(s.getLastRow(), 8), Math.min(s.getLastColumn(), 6)).getValues()
      .map(function (r) { return r.filter(function (x) { return x !== ''; }).join(' | '); }).filter(String).join(' / ');
    rec('시트', '현황 탭 건수(접수 3 반영 확인)', null, v.slice(0, 300));
  });

  rec('사람 확인', '웹 앱 화면: PC·휴대폰으로 열기, 개인 Gmail 접근 거부', null, 'docs/자동점검_실행.md 4단계 체크리스트');
  ht_writeResults_(out);
  const fail = out.filter(function (r) { return r[2] === NG; }).length;
  const eye = out.filter(function (r) { return r[2] === EYE; }).length;
  const msg = '자동 점검 끝: 통과 ' + (out.length - fail - eye) + ' · 실패 ' + fail + ' · 눈으로 확인 ' + eye + ' → "' + HT_RESULT_TAB + '" 탭을 확인하세요. 끝나면 cleanupSelfTest 실행';
  Logger.log(msg);
  return msg;
}

function ht_writeResults_(out) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(HT_RESULT_TAB) || ss.insertSheet(HT_RESULT_TAB);
  sh.clear();
  const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  const fail = out.filter(function (r) { return r[2].indexOf('❌') === 0; }).length;
  const eye = out.filter(function (r) { return r[2].indexOf('👀') === 0; }).length;
  const rows = [['HY FLIP 자동 점검 ' + now, '통과 ' + (out.length - fail - eye), '실패 ' + fail, '눈으로 확인 ' + eye],
    ['구분', '확인 항목', '결과', '내용']].concat(out);
  sh.getRange(1, 1, rows.length, 4).setValues(rows);
}

/* ───────────────────────── 3) 정리 ───────────────────────── */

function cleanupSelfTest() {
  ht_requireTest_();
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(HT_PROP);
  if (!raw) { Logger.log('정리할 자동 점검 자료가 없습니다.'); return '정리할 자료 없음'; }
  const store = JSON.parse(raw);
  const list = sh_(SHEET.LIST), hm = headers_(list), detail = sh_(SHEET.DETAIL);
  let rows = 0, files = 0;
  store.ids.forEach(function (id) {
    let row;
    try { row = findListRow_(id); } catch (e) { return; }
    const pdf = String(list.getRange(row, hm['PDF링크']).getValue() || '');
    const fid = fileIdFromUrl_(pdf);
    if (fid && store.files.indexOf(fid) === -1) store.files.push(fid);
    // 수식이 있는 칸은 그대로 두고 값만 지움 (신청목록에 미리 깔린 수식 보존)
    const width = list.getLastColumn();
    const formulas = list.getRange(row, 1, 1, width).getFormulas()[0];
    for (let c = 0; c < width; c++) {
      if (!formulas[c]) { const cell = list.getRange(row, c + 1); cell.clearContent(); cell.clearNote(); }
    }
    deleteDetailById_(detail, id);
    rows++;
  });
  store.tmp.forEach(function (id) { deleteDetailById_(detail, id); });
  store.files.forEach(function (fid) { try { DriveApp.getFileById(fid).setTrashed(true); files++; } catch (e) { /* 이미 삭제 */ } });
  props.deleteProperty(HT_PROP);
  SpreadsheetApp.flush();
  const msg = '정리 끝: 신청 ' + rows + '건·임시저장 ' + store.tmp.length + '건·PDF ' + files + '개 (PDF는 휴지통). 자동점검 탭은 남겨 둠';
  const sh = SpreadsheetApp.getActive().getSheetByName(HT_RESULT_TAB);
  if (sh) sh.getRange(sh.getLastRow() + 2, 1, 1, 2).setValues([[Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), msg]]);
  Logger.log(msg);
  return msg;
}

/* ───────────────────────── 4) 실제 시트 준비 ───────────────────────── */

function prepareRealSheet() {
  ht_requireReal_();
  const lines = [];
  ht_log_(lines, '[prepareRealSheet] ' + SpreadsheetApp.getActive().getName());
  const user = String(Session.getActiveUser().getEmail() || '');
  if (user && user.toLowerCase() !== HT_ACCOUNT) ht_log_(lines, '⚠️ 지금 계정은 ' + user + ' 입니다. 실제 시트는 반드시 ' + HT_ACCOUNT + '로 설치·배포하세요.');

  const cur = ht_folderOk_(ht_getConfig_('PDF폴더ID'));
  if (cur && String(cur.getName()) !== HT_TEST_FOLDER) {
    ht_log_(lines, '· PDF폴더ID: 기존 폴더 유지 (' + cur.getName() + ')');
  } else {
    const f = ht_folder_(HT_REAL_FOLDER);
    ht_setConfig_('PDF폴더ID', f.getId());
    ht_log_(lines, '· PDF폴더ID → ' + HT_REAL_FOLDER + ' (' + f.getId() + ')');
  }
  ht_realConfig_().forEach(function (r) { ht_setConfig_(r[0], r[1], r[2]); });
  if (!ht_getConfig_('허용도메인')) ht_setConfig_('허용도메인', 'hanyang.ac.kr');
  ht_log_(lines, '· 설정: 2027-1, 신청 2026-12-05 09:00 ~ 12-16 17:00, 개발 12-15 ~ 02-19, 발신계정 ' + HT_ACCOUNT + ', 학기종료일 2027-06-21');

  const c = sh_(SHEET.COURSE), ch = headers_(c);
  let n = 0, tests = 0;
  if (c.getLastRow() >= 2) c.getRange(2, 1, c.getLastRow() - 1, c.getLastColumn()).getValues().forEach(function (r) {
    if (semKey_(r[ch['학기'] - 1]) === '2027-1') n++;
    if (/^TEST\d{4}$/.test(String(r[ch['학수번호'] - 1]))) tests++;
  });
  ht_log_(lines, n ? '· 개설과목: 2027-1 과목 ' + n + '개' : '⚠️ 개설과목에 2027-1 과목이 없습니다. 12/5 전에 학사시스템 개설과목을 붙여넣으세요(과목 검색용).');
  if (tests) ht_log_(lines, '⚠️ 개설과목에 테스트 과목(TEST000x) ' + tests + '줄이 있습니다. 지워 주세요.');

  ht_fixReceiptMail_(lines);
  SpreadsheetApp.flush();
  setup();
  ht_log_(lines, '· setup 완료 (신청목록 희망촬영시기 열 확인)');
  ht_log_(lines, ht_getConfig_('예약모듈시트ID')
    ? '· 예약모듈시트ID: 선정 시 셀프스튜디오 예약 시트 선정교수 탭에 자동 등록'
    : "ℹ️ 설정 탭에 '예약모듈시트ID'(셀프스튜디오 예약 관리 시트 주소의 /d/ 와 /edit 사이)를 넣으면 선정 교수가 예약 모듈에 자동 등록됩니다. 비워 두면 지금처럼 손으로 복사합니다.");
  ht_log_(lines, '✅ 실제 시트 준비 끝. 다음: 배포 > 새 배포 > 웹 앱(실행: 나 / 액세스: 한양대학교 내 모든 사용자) → /exec 주소를 설정 탭 신청페이지URL에 넣기');
  return lines.join('\n');
}

/* ───────────────────────── 공문 접수분 미리 채우기 ───────────────────────── */

const HT_IMPORT_TAB = '공문가져오기';
const HT_IMPORT_HEAD = ['교수이메일', '데이터(JSON)', '결과'];
const ht_normName_ = function (s) { return String(s || '').replace(/\s+/g, ''); };

/**
 * 공문으로 받은 신청서를 교수님 '내 신청서'의 (미제출) 임시저장으로 만듭니다. 교수님 본인이 열어 동의·제출합니다.
 * 1) 처음 실행하면 '공문가져오기' 탭을 만듭니다. 2) A열 교수 이메일, B열 데이터(JSON)를 붙여넣고 다시 실행
 * C열 '결과'가 빈 줄만 처리합니다. 같은 교수·같은 과목이 이번 학기에 이미 있으면 건너뜁니다. 메일은 보내지 않습니다.
 */
function importPaperApps() {
  const lines = [];
  const ss = SpreadsheetApp.getActive();
  let tab = ss.getSheetByName(HT_IMPORT_TAB);
  if (!tab) {
    tab = ss.insertSheet(HT_IMPORT_TAB);
    tab.getRange(1, 1, 1, HT_IMPORT_HEAD.length).setValues([HT_IMPORT_HEAD]);
    ht_log_(lines, "· '" + HT_IMPORT_TAB + "' 탭을 만들었습니다. A2에 교수 이메일, B2에 데이터(JSON)를 붙여넣고 다시 실행하세요.");
    return lines.join('\n');
  }
  const th = headers_(tab);
  HT_IMPORT_HEAD.forEach(function (h) { if (!th[h]) throw new Error("'" + HT_IMPORT_TAB + "' 탭 1행에 '" + h + "' 열이 없습니다."); });
  const cfg = getConfig_();
  const sem = String(cfg['모집학기'] || '');
  const domain = String(cfg['허용도메인'] || '').trim().toLowerCase();
  const detail = sh_(SHEET.DETAIL), dh = headers_(detail);
  const existing = [];                                     // 이번 학기 [교수이메일, 과목명]
  if (detail.getLastRow() >= 2) detail.getRange(2, 1, detail.getLastRow() - 1, detail.getLastColumn()).getValues().forEach(function (r) {
    let d = {};
    try { d = JSON.parse(r[dh['데이터(JSON)'] - 1] || '{}'); } catch (e) { d = {}; }
    const b = d.basic || {};
    if (b.semester && String(b.semester) !== sem) return;
    existing.push({ email: appProf_(d, String(r[dh['이메일'] - 1] || '').toLowerCase()), name: ht_normName_(b.nameKo), id: String(r[dh['접수번호'] - 1] || '') });
  });
  let done = 0, skipped = 0, failed = 0;
  for (let row = 2; row <= tab.getLastRow(); row++) {
    const email = String(tab.getRange(row, th['교수이메일']).getValue() || '').trim().toLowerCase();
    const raw = String(tab.getRange(row, th['데이터(JSON)']).getValue() || '').trim();
    const resCell = tab.getRange(row, th['결과']);
    if (!email && !raw) continue;
    if (String(resCell.getValue() || '').trim()) continue;   // 이미 처리한 줄
    const fail = function (msg) { resCell.setValue('❌ ' + msg); failed++; ht_log_(lines, '❌ ' + row + '행: ' + msg); };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { fail('교수 이메일 형식이 아닙니다.'); continue; }
    if (domain && email.split('@')[1] !== domain) { fail('학교 계정(@' + domain + ')이 아닙니다.'); continue; }
    let data;
    try { data = JSON.parse(raw); } catch (e) { fail('데이터(JSON)를 읽을 수 없습니다. 파일 내용을 처음부터 끝까지 그대로 붙여넣어 주세요.'); continue; }
    if (!data || !data.basic || !Array.isArray(data.weeks)) { fail('신청서 데이터 형식이 아닙니다(basic·weeks 없음).'); continue; }
    const name = ht_normName_(data.basic.nameKo);
    const dup = existing.filter(function (x) { return x.email === email && x.name && x.name === name; })[0];
    if (dup) { resCell.setValue('⏭️ 건너뜀: 이미 있음 ' + dup.id); skipped++; ht_log_(lines, '⏭️ ' + row + '행: 이미 있음 ' + dup.id); continue; }
    // 교수님이 직접 해야 하는 것은 비워 둠: 동의(필수·선택), 휴대폰
    data.basic.semester = sem;
    data.basic.phone = '';
    data.consent = { required: false, optional: false, at: '' };
    delete data.proxy; delete data.profEmail;
    data.meta = { imported: '공문 접수분', importedAt: fmt_(new Date()) };
    const json = JSON.stringify(data);
    if (json.length > 49000) { fail('내용이 너무 깁니다(약 5만 자 제한).'); continue; }
    const id = 'TMP-' + Utilities.getUuid().slice(0, 8);
    const out = [];
    out[dh['접수번호'] - 1] = id;
    out[dh['이메일'] - 1] = email;
    out[dh['저장구분'] - 1] = '임시저장';
    out[dh['저장일시'] - 1] = new Date();
    out[dh['마지막단계'] - 1] = 0;
    out[dh['데이터(JSON)'] - 1] = json;
    detail.appendRow(fill_(out, detail.getLastColumn()));
    existing.push({ email: email, name: name, id: id });
    resCell.setValue('✅ 임시저장 ' + id + ' (' + fmt_(new Date()) + ') — 교수님 내 신청서에 (미제출)로 보임');
    done++;
    ht_log_(lines, '✅ ' + row + '행: ' + email + ' · ' + (data.basic.nameKo || '') + ' → ' + id);
  }
  ht_log_(lines, '끝: 만듦 ' + done + ' · 건너뜀 ' + skipped + ' · 실패 ' + failed + (done ? ' → 교수님께 "내 신청서에서 열어 확인·동의·제출" 안내 메일을 보내 주세요.' : ''));
  return lines.join('\n');
}
