/**
 * HY FLIP 셀프스튜디오 자동 점검 도구 (StudioTools)
 * ───────────────────────────────────────────────────────────────
 * 예약 웹앱과 같은 Apps Script 프로젝트에 들어 있습니다(clasp push 때 함께 올라감).
 * 편집기 위쪽 함수 목록에서 고르고 ▶실행:
 *
 *   [테스트 프로젝트]  관리 시트 이름에 '테스트'가 있어야 동작
 *     1) prepareTestCopy   테스트용 관리 시트·[테스트] 캘린더 10개·설정 준비 + setup
 *     2) runSelfTest       실제 구글 시트·캘린더·메일로 예약 규칙 전체 점검 → '자동점검' 탭에 ✅/❌/👀
 *     3) cleanupSelfTest   점검으로 생긴 예약 행·캘린더 일정·제재 기록 정리(결과 탭은 남김)
 *
 *   [실제 프로젝트]    관리 시트 이름에 '테스트'가 없어야 동작
 *     4) prepareRealSheet  setup + 실제 운영 전 확인(웹앱 주소·담당자 메일·학기·공휴일·선정교수·트리거)
 *
 * 점검 예약은 모두 실행한 계정(hyflip@hanyang.ac.kr) 이름으로 만들어지고, 메일도 그 메일함으로만 갑니다.
 * 안내: docs/자동점검_실행.md
 */

var ST_ACCOUNT = 'hyflip@hanyang.ac.kr';
var ST_RESULT_TAB = '자동점검';
var ST_PROP = 'SELFTEST_STATE';
var ST_NAME = '자동점검';
var ST_ORG = 'HY FLIP 자동점검';
var ST_MARK = '[자동점검]';

/* ───────────────────────── 공통 ───────────────────────── */

function st_sheetName_() {
  try { return String(Db.ss().getName()); } catch (e) { return ''; }
}

function st_me_() { return String(Session.getActiveUser().getEmail() || '').toLowerCase(); }

function st_requireTest_() {
  if (!isTestProject_() || !/테스트/.test(st_sheetName_())) {
    throw new Error("테스트 프로젝트에서만 실행할 수 있습니다. 새 Apps Script 프로젝트에서 prepareTestCopy를 먼저 실행하세요. (관리 시트 이름에 '테스트'가 있어야 합니다)");
  }
}

function st_requireReal_() {
  if (isTestProject_() || /테스트/.test(st_sheetName_())) {
    throw new Error("실제 프로젝트에서만 실행할 수 있습니다. 이 프로젝트는 테스트용입니다(관리 시트 이름에 '테스트').");
  }
}

function st_log_(lines, msg) { lines.push(msg); Logger.log(msg); }

function st_getConfig_(key) {
  var r = Db.rows(SHEETS.CONFIG).filter(function (x) { return String(x['항목']).trim() === key; })[0];
  return r ? String(r['값']).trim() : '';
}

function st_setConfig_(key, value) {
  var r = Db.rows(SHEETS.CONFIG).filter(function (x) { return String(x['항목']).trim() === key; })[0];
  if (r) Db.update(SHEETS.CONFIG, r._row, { '값': value });
  else Db.append(SHEETS.CONFIG, { '항목': key, '값': value, '설명': '' });
}

/** 지정한 스튜디오들의 캘린더가 그날 비어 있는지 */
function st_free_(studios, date) {
  return studios.every(function (s) { return calendarBusy(s, date, null).length === 0; });
}

/** 오늘+from일부터 하루씩 보며 조건에 맞는 날(공휴일 아님·평일 여부·캘린더 비어 있음) */
function st_pickDay_(from, studios, needWorkday, holidays) {
  var today = nowKst().date;
  for (var i = from; i < from + 30; i++) {
    var d = Rules.addDays(today, i);
    if (needWorkday && !Rules.isWorkday(d, holidays)) continue;
    if (Rules.isHoliday(d, holidays)) continue;   // 공휴일은 예약이 막힐 수 있으므로(설정 '공휴일 셀프 이용') 점검일에서 뺌
    if (st_free_(studios, d)) return d;
  }
  throw new Error('점검에 쓸 빈 날짜를 찾지 못했습니다. cleanupSelfTest를 실행한 뒤 다시 시도하세요.');
}

/** 예약 화면과 같은 입력값 */
function st_form_(cfg, o) {
  var f = {
    studioId: '', date: '', startMin: 600, endMin: 660, support: false,
    name: ST_NAME, org: ST_ORG, userType: cfg.userTypes[0] || '', shootType: cfg.shootTypes[0], purpose: cfg.purposes[0],
    agreedPrivacy: true, agreedRules: true,
  };
  for (var k in o) f[k] = o[k];
  return f;
}

/** 지난 시각 등 화면으로는 만들 수 없는 예약을 시트·캘린더에 직접 기록(체크인·노쇼 점검용) */
function st_record_(studio, date, startMin, endMin, cfg, me) {
  return withLock(function () {
    var now = nowKst();
    var b = {
      id: nextBookingId(), studioId: studio.code, date: date, startMin: startMin, endMin: endMin,
      email: me, name: ST_NAME, org: ST_ORG, shootType: cfg.shootTypes[0], purpose: cfg.purposes[0], support: false,
      userType: cfg.userTypes[0] || '', onBehalf: '', status: Rules.STATUS.CONFIRMED,
    };
    b.eventId = createEvent(studio, b);
    var ret = Rules.retentionDates(date, loadSemesters(), cfg);
    Db.append(SHEETS.BOOKING, {
      '예약번호': b.id, '생성일시': now.stamp, '스튜디오': b.studioId, '날짜': b.date,
      '시작': Rules.fmtMin(startMin), '종료': Rules.fmtMin(endMin), '이메일': me, '성명': ST_NAME, '소속': ST_ORG,
      '촬영유형': b.shootType, '용도': b.purpose, '촬영지원': '', '동의일시': now.stamp, '상태': b.status,
      '이벤트ID': b.eventId, '처리메모': ST_MARK + ' 직접 기록', '삭제예정일': ret.personal, '이용자구분': b.userType,
    });
    return b;
  });
}

function st_row_(id) {
  Db.clearCache();
  return Db.rows(SHEETS.BOOKING).filter(function (r) { return String(r['예약번호']) === id; })[0] || {};
}

function st_eventExists_(studio, eventId) {
  try { return !!(eventId && studioCalendar(studio).getEventById(eventId)); } catch (e) { return false; }
}

/* ───────────────────────── 1) 테스트 프로젝트 준비 ───────────────────────── */

function prepareTestCopy() {
  var lines = [];
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SPREADSHEET_ID');
  if (id) {
    var name = String(SpreadsheetApp.openById(id).getName());
    if (!/테스트/.test(name)) {
      throw new Error("이 프로젝트에는 이미 실제 관리 시트('" + name + "')가 연결돼 있습니다. 테스트는 새 Apps Script 프로젝트에서 하세요. (docs/자동점검_실행.md)");
    }
  }
  props.setProperty('MODE', 'test');
  var url = setup();
  Db.clearCache();
  var me = st_me_();
  st_log_(lines, '· 테스트 관리 시트: ' + url);
  st_log_(lines, '· 스크립트 편집기: ' + scriptEditorUrl_() + ' (관리 시트 설정 탭에도 기록)');
  st_log_(lines, '· 스튜디오 캘린더: ' + loadStudios(true).length + '개 ([테스트] 이름으로 생성, 실제 캘린더와 따로 있음)');
  if (!st_getConfig_('담당자 알림 메일') && me) {
    st_setConfig_('담당자 알림 메일', me);
    st_log_(lines, '· 설정 > 담당자 알림 메일 = ' + me + ' (점검 메일이 이 메일함으로만 가게)');
  }
  st_setConfig_('전날 리마인더 메일(Y/N)', 'Y');
  st_log_(lines, '· setup 완료: 시트 탭·트리거 4개');
  st_log_(lines, me === ST_ACCOUNT ? '· 실행 계정 ' + me + ' ✅' : '⚠️ 실행 계정이 ' + (me || '(확인 불가)') + '입니다. 부서 공동계정 ' + ST_ACCOUNT + '으로 실행하세요.');
  st_log_(lines, '✅ 테스트 프로젝트 준비 끝. 다음: runSelfTest 실행');
  return lines.join('\n');
}

/* ───────────────────────── 2) 자동 점검 ───────────────────────── */

function runSelfTest() {
  st_requireTest_();
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty(ST_PROP)) throw new Error('이전 자동 점검 자료가 남아 있습니다. cleanupSelfTest를 먼저 실행하세요.');
  props.setProperty(ST_PROP, JSON.stringify({ startedAt: nowKst().stamp, allDay: [] }));

  var out = [];
  var OK = '✅ 통과', NG = '❌ 실패', EYE = '👀 눈으로 확인';
  var rec = function (group, name, pass, note) { out.push([group, name, pass === true ? OK : pass === false ? NG : EYE, note || '']); };
  var step = function (group, name, fn) {
    try { fn(); } catch (e) { rec(group, name, false, '오류: ' + (e && e.message ? e.message : e)); }
  };
  var throws = function (fn) {
    try { fn(); return ''; } catch (e) { return String(e && e.message ? e.message : e) || '오류'; }
  };
  var saveAllDay = function (studio, eventId) {
    var st = JSON.parse(props.getProperty(ST_PROP));
    st.allDay.push({ studio: studio.code, id: eventId });
    props.setProperty(ST_PROP, JSON.stringify(st));
  };

  Db.clearCache();
  var cfg = loadConfig();
  var me = st_me_();
  var studios = loadStudios(false);
  var now = nowKst();
  var holidays = loadHolidays(now.date, Rules.addDays(now.date, 90));
  var s1 = studios[0], s2 = studios[1], s3 = studios[2] || studios[0];
  var quota0 = MailApp.getRemainingDailyQuota();

  rec('환경', '실행 계정', me === ST_ACCOUNT ? true : null, me || '(확인 불가)');
  rec('환경', '관리 시트(테스트)', true, st_sheetName_());
  step('환경', '사용 중 스튜디오·캘린더', function () {
    var bad = studios.filter(function (s) { try { studioCalendar(s); return false; } catch (e) { return true; } });
    rec('환경', '사용 중 스튜디오 캘린더 연결', studios.length >= 3 && bad.length === 0,
      studios.length + '곳' + (bad.length ? ', 연결 안 됨: ' + bad.map(function (s) { return s.code; }).join(', ') : ''));
  });
  step('환경', '시간 트리거', function () {
    var have = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
    var need = ['jobNoShows', 'jobReminders', 'jobStats', 'jobRetention'];
    var miss = need.filter(function (n) { return have.indexOf(n) === -1; });
    rec('환경', '시간 트리거 4개(노쇼·리마인더·통계·보관기간)', miss.length === 0, miss.length ? '없음: ' + miss.join(', ') : '모두 있음');
  });
  rec('환경', '관리자 탭에 실행 계정', isAdmin(me), me);
  var web = String(cfg.webUrl || '');
  rec('환경', '설정 > 웹앱 주소(/exec)', web ? /\/exec$/.test(web) : null, web || '아직 비어 있음 → 웹 앱 배포 뒤 /exec 주소를 넣으세요');
  if (activeSanctionUntil(me, now.date)) {
    rec('환경', '실행 계정 예약 제한 없음', false, '예약 제한 중입니다. cleanupSelfTest 후 다시 실행하세요.');
    st_writeResults_(out);
    return '중단: 실행 계정이 예약 제한 상태';
  }

  // ① 예약 확정 · 캘린더 · 보관기간 / ② 중복 / ④ 8시간 한도
  var D1 = st_pickDay_(3, [s1, s2], true, holidays);
  var b1 = null;
  step('예약', '예약 확정', function () {
    b1 = apiCreateBooking(st_form_(cfg, { studioId: s1.code, date: D1, startMin: 600, endMin: 660 }));
    var row = st_row_(b1.id);
    rec('예약', '예약 확정 → 시트 1행·상태 확정', b1.status === Rules.STATUS.CONFIRMED && row['상태'] === Rules.STATUS.CONFIRMED, b1.id + ' · ' + D1 + ' 10:00~11:00 · ' + s1.code);
    rec('예약', '캘린더에 [확정] 일정 등록', st_eventExists_(s1, row['이벤트ID']) &&
      String(studioCalendar(s1).getEventById(row['이벤트ID']).getTitle()).indexOf('[확정]') === 0, s1.code + ' 캘린더');
    var sem = Rules.semesterOf(D1, loadSemesters());
    var want = sem ? Rules.addYears(sem.end, 2) : '';
    rec('예약', '삭제예정일 = 학기 종료일 + 2년', !!want && String(row['삭제예정일']) === want, String(row['삭제예정일']) + (sem ? ' (' + sem.name + ' 종료 ' + sem.end + ')' : ' (학기 탭에 해당 학기 없음)'));
  });
  step('예약', '중복 차단', function () {
    var msg = throws(function () { apiCreateBooking(st_form_(cfg, { studioId: s1.code, date: D1, startMin: 630, endMin: 690 })); });
    rec('예약', '같은 스튜디오·겹치는 시간 → 차단', /이미/.test(msg), msg || '차단되지 않음');
  });
  step('예약', '8시간 한도', function () {
    apiCreateBooking(st_form_(cfg, { studioId: s2.code, date: D1, startMin: 660, endMin: 660 + cfg.dailyMaxMin - 60 }));
    var msg = throws(function () { apiCreateBooking(st_form_(cfg, { studioId: s3.code, date: D1, startMin: 1140, endMin: 1170 })); });
    rec('예약', '1인 1일 ' + (cfg.dailyMaxMin / 60) + '시간 초과 → 차단(스튜디오가 달라도 합산)', /최대/.test(msg), msg || '차단되지 않음');
  });

  // ③ 담당자가 넣은 종일 일정(점검·행사)이 예약을 막는지
  step('예약', '종일 일정 차단', function () {
    var D2 = st_pickDay_(4, [s1], false, holidays);
    var ev = studioCalendar(s1).createAllDayEvent(ST_MARK + ' 스튜디오 점검', kstDate(D2, 0));
    saveAllDay(s1, ev.getId());
    var msg = throws(function () { apiCreateBooking(st_form_(cfg, { studioId: s1.code, date: D2, startMin: 600, endMin: 660 })); });
    rec('예약', '캘린더 종일 일정(점검) → 그날 예약 차단', /이미/.test(msg), D2 + ' · ' + (msg || '차단되지 않음'));
    ev.deleteEvent();
  });

  // ⑤ 예약 가능 기간: 일반 4주 / 선정 교수 8주
  step('우선권', '예약 가능 기간', function () {
    if (!cfg.maxAdvanceDays || !cfg.selectedAdvanceDays || cfg.selectedAdvanceDays <= cfg.maxAdvanceDays + 1) {
      rec('우선권', '일반 ' + cfg.maxAdvanceDays + '일 / 선정 교수 ' + cfg.selectedAdvanceDays + '일', null, '설정값이 비어 있거나 차이가 없어 건너뜀');
      return;
    }
    var D3 = st_pickDay_(cfg.maxAdvanceDays + 3, [s1], false, holidays);
    var msg = throws(function () { apiCreateBooking(st_form_(cfg, { studioId: s1.code, date: D3, startMin: 600, endMin: 660 })); });
    rec('우선권', '일반 이용자: ' + cfg.maxAdvanceDays + '일 넘는 날짜 → 차단', /이내만/.test(msg), D3 + ' · ' + (msg || '차단되지 않음'));
    Db.append(SHEETS.SELECTED, { '이메일': me, '학기': ST_NAME, '과목명': ST_NAME, '비고': ST_MARK });
    Db.clearCache();
    var ok = apiCreateBooking(st_form_(cfg, { studioId: s1.code, date: D3, startMin: 600, endMin: 660 }));
    rec('우선권', "'선정교수' 탭에 있으면 " + cfg.selectedAdvanceDays + '일까지 예약', ok.status === Rules.STATUS.CONFIRMED, D3 + ' · ' + ok.id);
    st_removeSelected_();
  });

  // ⑥ 촬영 지원 → 담당자 확정 / ⑦ 반려 / ⑧ 본인 취소 / ⑨ 대리 예약
  var D4 = st_pickDay_(5, [s1, s2], true, holidays);
  step('촬영 지원', '임시 점유 → 담당자 확정', function () {
    var p = apiCreateBooking(st_form_(cfg, { studioId: s1.code, date: D4, startMin: 600, endMin: 660, support: true }));
    rec('촬영 지원', '지원 요청 → ' + Rules.STATUS.PENDING + '(캘린더 임시 점유)', p.status === Rules.STATUS.PENDING && st_eventExists_(s1, st_row_(p.id)['이벤트ID']), p.id + ' · ' + D4);
    apiAdminConfirm(p.id);
    var row = st_row_(p.id);
    rec('촬영 지원', '담당자 확정 → 확정 + 캘린더 [확정]', row['상태'] === Rules.STATUS.CONFIRMED &&
      String(studioCalendar(s1).getEventById(row['이벤트ID']).getTitle()).indexOf('[확정]') === 0, row['처리자']);
  });
  step('촬영 지원', '반려 사유 필수', function () {
    var p = apiCreateBooking(st_form_(cfg, { studioId: s1.code, date: D4, startMin: 720, endMin: 780, support: true }));
    var msg = throws(function () { apiAdminReject(p.id, ''); });
    apiAdminReject(p.id, ST_MARK + ' 반려 사유 예시');
    var row = st_row_(p.id);
    rec('촬영 지원', '반려: 사유 없으면 거부, 사유 넣으면 반려 + 일정 삭제', /사유/.test(msg) && row['상태'] === Rules.STATUS.REJECTED && !st_eventExists_(s1, p.eventId || row['이벤트ID']), p.id);
  });
  step('취소', '본인 취소', function () {
    var c = apiCreateBooking(st_form_(cfg, { studioId: s2.code, date: D4, startMin: 840, endMin: 900 }));
    var ev = st_row_(c.id)['이벤트ID'];
    apiCancelBooking(c.id);
    var row = st_row_(c.id);
    rec('취소', '전날 마감 전 본인 취소 → 취소 + 캘린더 일정 삭제', row['상태'] === Rules.STATUS.CANCELLED && !st_eventExists_(s2, ev), c.id);
  });
  step('대리 예약', '조교가 교수 대신 예약', function () {
    var target = (splitList(cfg.staffEmail).filter(function (e) { return e.toLowerCase() !== me && Rules.isDomainEmail(e, cfg.domain); })[0] || '').toLowerCase();
    if (!target) {
      rec('대리 예약', '교수님 대신 예약 → 대리대상이메일 기록·참조 메일', null, '설정 > 담당자 알림 메일에 실행 계정과 다른 학교 주소가 없어 건너뜀(화면에서 직접 확인)');
      return;
    }
    var r = apiCreateBooking(st_form_(cfg, { studioId: s2.code, date: D4, startMin: 960, endMin: 1020, onBehalf: target }));
    rec('대리 예약', '교수님 대신 예약 → 대리대상이메일 기록(확정 메일은 ' + target + ' 참조)', st_row_(r.id)['대리대상이메일'] === target, r.id);
  });

  // ⑩ QR 체크인 (지금 시각의 30분 칸)
  step('체크인', 'QR 체크인', function () {
    var n = nowKst();
    var slot = Math.floor(n.min / cfg.slotMin) * cfg.slotMin;
    if (slot < cfg.openMin || slot + cfg.slotMin > cfg.closeMin || !st_free_([s3], n.date)) {
      rec('체크인', 'QR 체크인(키 확인·시간 창)', null, '운영시간(' + Rules.fmtMin(cfg.openMin) + '~' + Rules.fmtMin(cfg.closeMin) + ') 밖이라 건너뜀 → 운영시간에 다시 실행하거나 휴대폰으로 직접 확인');
      return;
    }
    var b = st_record_(s3, n.date, slot, slot + cfg.slotMin, cfg, me);
    var wrong = throws(function () { apiCheckin(s3.code, 'wrong-key'); });
    var r = apiCheckin(s3.code, s3.qrKey);
    rec('체크인', '틀린 QR 키 → 거부', /QR/.test(wrong), wrong || '거부되지 않음');
    rec('체크인', '예약 시간 창 안 QR 체크인 → 체크인 기록', r.status === Rules.STATUS.CHECKED_IN && !!st_row_(b.id)['체크인일시'], b.id + ' · ' + Rules.fmtMin(slot));
  });

  // ⑪ 노쇼 2회 → 제재 → 노쇼 해제로 제재도 해제
  step('노쇼', '노쇼·제재', function () {
    var n = nowKst();
    var slot = Math.floor(n.min / cfg.slotMin) * cfg.slotMin;
    var start = slot - cfg.noShowGraceMin - 30;
    if (start < cfg.openMin) {
      rec('노쇼', '체크인 없으면 노쇼 → 2회째 예약 제한 → 해제', null, '오전 ' + Rules.fmtMin(cfg.openMin + cfg.noShowGraceMin + 30) + ' 이후에 다시 실행하세요');
      return;
    }
    var n1 = st_record_(s1, n.date, start, start + 30, cfg, me);
    var n2 = st_record_(s2, n.date, start, start + 30, cfg, me);
    jobNoShows();
    var r1 = st_row_(n1.id), r2 = st_row_(n2.id);
    rec('노쇼', '체크인 없이 시간 경과 → 노쇼(시간 트리거 jobNoShows)', r1['상태'] === Rules.STATUS.NO_SHOW && r2['상태'] === Rules.STATUS.NO_SHOW, n1.id + ', ' + n2.id);
    rec('노쇼', '노쇼 처리 시 캘린더 일정 비움', !st_eventExists_(s1, r1['이벤트ID']) && !st_eventExists_(s2, r2['이벤트ID']), '');
    var until = activeSanctionUntil(me, n.date);
    rec('노쇼', '학기 ' + cfg.sanctionThreshold + '회째 → ' + cfg.sanctionDays + '일 예약 제한', until === Rules.addDays(n.date, cfg.sanctionDays), until || '제한 없음');
    var blocked = throws(function () { apiCreateBooking(st_form_(cfg, { studioId: s1.code, date: D4, startMin: 1080, endMin: 1110 })); });
    rec('노쇼', '예약 제한 중 새 예약 → 차단', /제한/.test(blocked), blocked || '차단되지 않음');
    var sanctioned = [n1.id, n2.id].filter(function (id) {
      return Db.rows(SHEETS.SANCTION).some(function (r) { return String(r['근거예약번호']) === id && r['상태'] === '적용'; });
    })[0];
    apiAdminExcuse(sanctioned || n2.id, ST_MARK + ' 노쇼 해제');
    rec('노쇼', '담당자 노쇼 해제 → 예약 제한도 함께 해제', !activeSanctionUntil(me, nowKst().date), sanctioned || n2.id);
  });

  // ⑫ 리마인더 · 통계
  step('자동 처리', '전날 리마인더', function () {
    var t = Rules.addDays(nowKst().date, 1);
    if (!st_free_([s2], t)) { rec('자동 처리', '전날 리마인더 메일(jobReminders)', null, '내일 ' + s2.code + ' 캘린더가 비어 있지 않아 건너뜀'); return; }
    apiCreateBooking(st_form_(cfg, { studioId: s2.code, date: t, startMin: 1200, endMin: 1230 }));
    var q = MailApp.getRemainingDailyQuota();
    jobReminders();
    rec('자동 처리', '전날 리마인더 메일(jobReminders)', q - MailApp.getRemainingDailyQuota() >= 1 ? true : null, '내일 예약 1건 → ' + me + ' 메일함 확인');
  });
  step('자동 처리', '통계', function () {
    jobStats();
    Db.clearCache();
    var ym = nowKst().date.slice(0, 7);
    var st = Db.rows(SHEETS.STATS).filter(function (r) { return String(r['월']) === ym && r['스튜디오'] === '전체'; });
    var ut = Db.rows(SHEETS.TYPE_STATS).filter(function (r) { return String(r['월']) === ym && r['이용자구분'] === '전체'; });
    rec('자동 처리', "'통계'·'이용자구분통계' 탭 갱신(jobStats)", st.length === 1 && ut.length === 1,
      ym + ' 전체: 예약 ' + (st[0] ? st[0]['예약건수'] : '-') + '건, 노쇼 ' + (st[0] ? st[0]['노쇼'] : '-') + '건');
  });

  var quota1 = MailApp.getRemainingDailyQuota();
  rec('메일', '자동 메일 발송(확정·지원 요청·결과·반려·취소·노쇼·제재 해제·리마인더)', quota0 - quota1 >= 8 ? true : null,
    '메일 한도 ' + quota0 + ' → ' + quota1 + ' · ' + me + ' 메일함에서 제목이 [HY FLIP]인 메일 확인');
  rec('사람 확인', '웹 앱: PC·휴대폰 예약 화면, 개인 Gmail 접근 거부, QR 인쇄', null, 'docs/자동점검_실행.md A4 체크리스트');

  st_writeResults_(out);
  var fail = out.filter(function (r) { return r[2] === NG; }).length;
  var eye = out.filter(function (r) { return r[2] === EYE; }).length;
  var msg = '자동 점검 끝: 통과 ' + (out.length - fail - eye) + ' · 실패 ' + fail + ' · 눈으로 확인 ' + eye +
    ' → 관리 시트 "' + ST_RESULT_TAB + '" 탭을 확인하세요. 끝나면 cleanupSelfTest 실행';
  Logger.log(msg);
  return msg;
}

function st_writeResults_(out) {
  var ss = Db.ss();
  var sh = ss.getSheetByName(ST_RESULT_TAB) || ss.insertSheet(ST_RESULT_TAB);
  if (sh.clear) sh.clear();
  var now = nowKst().stamp;
  var fail = out.filter(function (r) { return r[2].indexOf('❌') === 0; }).length;
  var eye = out.filter(function (r) { return r[2].indexOf('👀') === 0; }).length;
  var rows = [['HY FLIP 셀프스튜디오 자동 점검 ' + now, '통과 ' + (out.length - fail - eye), '실패 ' + fail, '눈으로 확인 ' + eye],
    ['구분', '확인 항목', '결과', '내용']].concat(out);
  sh.getRange(1, 1, rows.length, 4).setValues(rows);
}

function st_removeSelected_() {
  Db.clearCache();
  var rows = Db.rows(SHEETS.SELECTED).filter(function (r) { return String(r['비고']) === ST_MARK; }).map(function (r) { return r._row; });
  if (rows.length) Db.removeRows(SHEETS.SELECTED, rows);
  Db.clearCache();
}

/* ───────────────────────── 3) 정리 ───────────────────────── */

function cleanupSelfTest() {
  st_requireTest_();
  var props = PropertiesService.getScriptProperties();
  var state = JSON.parse(props.getProperty(ST_PROP) || '{"allDay":[]}');
  var studios = {};
  loadStudios(true).forEach(function (s) { studios[s.code] = s; });
  var counts = { bookings: 0, events: 0, sanctions: 0 };
  withLock(function () {
    var mine = Db.rows(SHEETS.BOOKING).filter(function (r) { return r['성명'] === ST_NAME && r['소속'] === ST_ORG; });
    var ids = mine.map(function (r) { return String(r['예약번호']); });
    mine.forEach(function (r) {
      var s = studios[String(r['스튜디오'])];
      if (s && st_eventExists_(s, r['이벤트ID'])) { deleteEvent(s, r['이벤트ID']); counts.events++; }
    });
    (state.allDay || []).forEach(function (x) {
      var s = studios[x.studio];
      if (s && st_eventExists_(s, x.id)) { deleteEvent(s, x.id); counts.events++; }
    });
    if (mine.length) Db.removeRows(SHEETS.BOOKING, mine.map(function (r) { return r._row; }));
    counts.bookings = mine.length;
    var sanc = Db.rows(SHEETS.SANCTION).filter(function (r) { return ids.indexOf(String(r['근거예약번호'])) !== -1; });
    if (sanc.length) Db.removeRows(SHEETS.SANCTION, sanc.map(function (r) { return r._row; }));
    counts.sanctions = sanc.length;
  });
  st_removeSelected_();
  props.deleteProperty(ST_PROP);
  var msg = '정리 끝: 점검 예약 ' + counts.bookings + '건, 캘린더 일정 ' + counts.events + '개, 제재 기록 ' + counts.sanctions + '건 삭제. "' + ST_RESULT_TAB + '" 탭은 기록으로 남깁니다.';
  Logger.log(msg);
  return msg;
}

/* ───────────────────────── 4) 실제 프로젝트 준비 ───────────────────────── */

function prepareRealSheet() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('MODE') === 'test') throw new Error("이 프로젝트는 테스트용입니다(prepareTestCopy 실행됨). 실제 운영은 새 Apps Script 프로젝트에서 하세요.");
  var lines = [];
  var url = setup();
  st_requireReal_();
  Db.clearCache();
  var cfg = loadConfig();
  var me = st_me_();
  var today = nowKst().date;
  st_log_(lines, '· 관리 시트: ' + url);
  st_log_(lines, '· 스크립트 편집기: ' + scriptEditorUrl_() + ' (관리 시트 설정 탭에도 기록 — 시트의 확장 프로그램 > Apps Script는 쓰지 마세요)');
  st_log_(lines, me === ST_ACCOUNT ? '· 실행 계정 ' + me + ' ✅' : '⚠️ 실행 계정이 ' + (me || '(확인 불가)') + '입니다. 부서 공동계정 ' + ST_ACCOUNT + '으로 설치해야 메일·캘린더가 부서 계정 소유가 됩니다.');
  if (!st_getConfig_('담당자 알림 메일') && me) { st_setConfig_('담당자 알림 메일', me); st_log_(lines, '· 설정 > 담당자 알림 메일 = ' + me); }
  else st_log_(lines, '· 담당자 알림 메일: ' + cfg.staffEmail);
  var web = String(cfg.webUrl || '');
  st_log_(lines, !web ? '⚠️ 설정 > 웹앱 주소가 비어 있습니다. 웹 앱 배포 뒤 /exec 주소를 넣으세요(메일·QR 링크).' :
    /\/exec$/.test(web) ? '· 웹앱 주소 ✅ ' + web : '❌ 웹앱 주소가 /exec로 끝나지 않습니다: ' + web);
  var sems = loadSemesters();
  var cur = Rules.semesterOf(today, sems), next = Rules.semesterOf('2027-03-02', sems);
  st_log_(lines, (cur && next ? '· 학기 탭 ✅ ' : '⚠️ 학기 탭 확인: ') + (cur ? cur.name : '오늘 학기 없음') + ' / ' + (next ? next.name : '2027-1학기 없음'));
  st_log_(lines, '· 공휴일(1년): ' + loadHolidays(today, Rules.addDays(today, 365)).length + '일 — 개교기념일 등 학교 휴무일은 공휴일 탭에 추가');
  var sel = Db.rows(SHEETS.SELECTED).length;
  st_log_(lines, '· 선정교수 탭: ' + sel + '명' + (sel ? '' : ' — 12/15 선정 결과 발표 후 입력(8주 우선 예약)'));
  st_log_(lines, '· 사용 중 스튜디오: ' + loadStudios(false).length + '곳, 트리거 ' + ScriptApp.getProjectTriggers().length + '개');
  st_log_(lines, '✅ 실제 프로젝트 준비 끝. 다음: 웹 앱 배포(실행: 나, 액세스: 한양대학교 내 모든 사용자) → 담당자 화면 QR 인쇄');
  return lines.join('\n');
}
