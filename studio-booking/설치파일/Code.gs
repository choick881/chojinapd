/**
 * HY FLIP 셀프스튜디오 예약 v1.1.0 — 붙여넣기용 한 파일 (scripts/make-paste-bundle.js가 만듦, 직접 고치지 마세요)
 * 들어 있는 파일: Rules.js, Db.js, Admin.js, Booking.js, Code.js, Jobs.js, Mail.js, Setup.js, StudioTools.js
 * 편집기의 Code.gs 내용을 모두 지우고 이 파일 전체를 붙여넣으세요.
 */
// ===== Rules.js =====
/**
 * 예약 규칙 엔진 (순수 함수 — 시트·캘린더에 접근하지 않음)
 * Apps Script와 Node(테스트) 양쪽에서 같은 파일을 사용합니다.
 *
 * 시간 표현 규칙: 날짜 = 'YYYY-MM-DD' 문자열, 시각 = 자정부터의 분(정수).
 *   예) 09:30 → 570. 시간대(Asia/Seoul) 변환은 호출하는 쪽에서 처리합니다.
 */
var Rules = (function () {
  var STATUS = {
    CONFIRMED: '확정',
    PENDING: '담당자 확인 중',
    CHECKED_IN: '체크인',
    NO_SHOW: '노쇼',
    CANCELLED: '취소',
    EXCUSED: '노쇼 해제',
    REJECTED: '반려',
  };
  /** 스튜디오 시간을 점유하는 상태 */
  var OCCUPYING = [STATUS.CONFIRMED, STATUS.PENDING, STATUS.CHECKED_IN];

  /** 기본 정책값 (시트 '설정' 탭 값이 있으면 덮어씀) */
  var DEFAULTS = {
    openMin: 9 * 60,            // 운영 시작 09:00
    closeMin: 22 * 60,          // 운영 종료 22:00
    slotMin: 30,                // 예약 단위 30분
    dailyMaxMin: 8 * 60,        // 1인 1일 최대 8시간
    deadlineMin: 18 * 60,       // 이용 전날 18:00까지 본인 취소·수정
    supportStartMin: 8 * 60 + 30, // 촬영 지원 08:30
    supportEndMin: 17 * 60 + 30,  // 촬영 지원 17:30
    noShowGraceMin: 60,         // 시작 후 60분 안에 체크인
    checkinEarlyMin: 10,        // 시작 10분 전부터 체크인
    sanctionThreshold: 2,       // 학기 노쇼 2회
    sanctionDays: 30,           // 1개월(30일) 예약 제한
    maxAdvanceDays: 28,         // 일반 이용자 예약 가능 기간(일). null = 제한 없음
    selectedAdvanceDays: 56,    // 선정 교수 예약 가능 기간(일) — 예약 우선권
    holidayBooking: false,      // 공휴일 셀프 이용 예약 허용 여부(기본: 막음)
    personalYears: 2,           // 개인정보 보관
    historyYears: 10,           // 업무 이력 보관
  };

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function toMin(hhmm) {
    var p = String(hhmm).split(':');
    return Number(p[0]) * 60 + Number(p[1] || 0);
  }
  function fmtMin(m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }

  function parseDate(d) {
    var p = String(d).split('-');
    return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function fmtDate(ms) {
    var d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function addDays(d, n) { return fmtDate(parseDate(d) + n * 86400000); }
  function addYears(d, n) {
    var p = String(d).split('-');
    var y = Number(p[0]) + n, m = Number(p[1]), day = Number(p[2]);
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate(); // 윤년 2/29 보정
    return y + '-' + pad(m) + '-' + pad(Math.min(day, last));
  }
  function weekday(d) { return new Date(parseDate(d)).getUTCDay(); } // 0=일
  function daysInMonth(ym) {
    var p = String(ym).split('-');
    return new Date(Date.UTC(Number(p[0]), Number(p[1]), 0)).getUTCDate();
  }
  /** now({date,min})가 (date, min) 시점 이전인지 */
  function before(now, date, min) {
    return now.date < date || (now.date === date && now.min < min);
  }
  function overlaps(a, b) { return a.startMin < b.endMin && b.startMin < a.endMin; }
  function isHoliday(date, holidays) { return (holidays || []).indexOf(date) !== -1; }
  function isWorkday(date, holidays) {
    var w = weekday(date);
    return w !== 0 && w !== 6 && !isHoliday(date, holidays);
  }

  /** 이용자에게 적용할 예약 가능 일수 (선정 교수는 더 먼 날짜까지 = 우선권). null = 제한 없음 */
  function advanceDays(c, selected) {
    c = c || DEFAULTS;
    if (selected && c.selectedAdvanceDays) return Math.max(c.selectedAdvanceDays, c.maxAdvanceDays || 0);
    return c.maxAdvanceDays || null;
  }

  /** 학교 도메인 이메일인지 (domain이 비면 형식만 확인) */
  function isDomainEmail(email, domain) {
    email = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return false;
    domain = String(domain || '').trim().toLowerCase();
    return !domain || email.split('@')[1] === domain;
  }

  /**
   * 대리 예약(조교·직원이 교수 대신) 검증
   * @return {ok, email, error} — email이 ''이면 대리 예약 아님
   */
  function checkProxy(onBehalf, bookerEmail, domain) {
    var e = String(onBehalf || '').trim().toLowerCase();
    if (!e) return { ok: true, email: '' };
    if (!isDomainEmail(e, domain)) return { ok: false, email: e, error: '교수님 이메일은 학교 계정' + (domain ? '(@' + domain + ')' : '') + ' 주소로 입력해 주세요.' };
    if (e === String(bookerEmail || '').toLowerCase()) return { ok: false, email: e, error: '본인 예약이면 ‘교수님 대신 예약’을 해제해 주세요.' };
    return { ok: true, email: e };
  }

  /**
   * 예약 요청 검증
   * @param req {studioId,date,startMin,endMin,support,agreedPrivacy,agreedRules}
   * @param ctx {now:{date,min}, config, holidays[], busy[], sameDayBookings[], sanctionUntil, selected}
   *   busy: 해당 스튜디오·날짜의 점유 구간(캘린더 기준), sameDayBookings: 본인의 같은 날 점유 예약
   * @return {ok:boolean, errors:string[]}
   */
  function validateRequest(req, ctx) {
    var c = ctx.config || DEFAULTS;
    var e = [];
    var s = Number(req.startMin), en = Number(req.endMin);

    if (!req.studioId) e.push('스튜디오를 선택해 주세요.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.date || ''))) e.push('날짜를 선택해 주세요.');
    if (isNaN(s) || isNaN(en)) e.push('시작·종료 시각을 선택해 주세요.');
    if (e.length) return { ok: false, errors: e };

    if (s % c.slotMin !== 0 || en % c.slotMin !== 0) e.push(c.slotMin + '분 단위로만 예약할 수 있습니다.');
    if (en <= s) e.push('종료 시각은 시작 시각보다 늦어야 합니다.');
    if (s < c.openMin || en > c.closeMin) {
      e.push('운영시간(' + fmtMin(c.openMin) + '~' + fmtMin(c.closeMin) + ') 안에서만 예약할 수 있습니다.');
    }
    if (!before(ctx.now, req.date, s)) e.push('이미 지난 시간은 예약할 수 없습니다.');
    var adv = advanceDays(c, ctx.selected);
    if (adv && req.date > addDays(ctx.now.date, adv)) {
      e.push('오늘부터 ' + adv + '일(' + Math.round(adv / 7) + '주) 이내만 예약할 수 있습니다.' +
        (!ctx.selected && c.selectedAdvanceDays > adv ? ' (선정 교수는 ' + c.selectedAdvanceDays + '일까지)' : ''));
    }
    if (ctx.sanctionUntil && ctx.now.date <= ctx.sanctionUntil) {
      e.push('노쇼 누적으로 ' + ctx.sanctionUntil + '까지 예약이 제한됩니다. 담당자에게 문의해 주세요.');
    }

    var mine = ctx.sameDayBookings || [];
    var used = 0;
    for (var i = 0; i < mine.length; i++) {
      used += mine[i].endMin - mine[i].startMin;
      if (overlaps(mine[i], { startMin: s, endMin: en })) {
        e.push('같은 시간에 이미 다른 예약이 있습니다.');
        break;
      }
    }
    if (used + (en - s) > c.dailyMaxMin) {
      e.push('1인 1일 최대 ' + c.dailyMaxMin / 60 + '시간까지 예약할 수 있습니다. (이미 ' + used / 60 + '시간 예약)');
    }

    var busy = ctx.busy || [];
    for (var j = 0; j < busy.length; j++) {
      if (overlaps(busy[j], { startMin: s, endMin: en })) {
        e.push('선택한 시간에 이미 예약이 있습니다. 다른 시간을 골라 주세요.');
        break;
      }
    }

    if (!c.holidayBooking && isHoliday(req.date, ctx.holidays)) {
      e.push('공휴일에는 스튜디오를 예약할 수 없습니다.');
    } else if (req.support) {
      if (!isWorkday(req.date, ctx.holidays)) e.push('촬영 지원은 평일(공휴일 제외)에만 신청할 수 있습니다.');
      if (s < c.supportStartMin || en > c.supportEndMin) {
        e.push('촬영 지원은 담당자 근무시간(' + fmtMin(c.supportStartMin) + '~' + fmtMin(c.supportEndMin) + ') 안에서만 신청할 수 있습니다.');
      }
    }
    if (!req.agreedPrivacy) e.push('개인정보 수집·이용에 동의해 주세요.');
    if (!req.agreedRules) e.push('이용 수칙·야간 이용 책임에 동의해 주세요.');

    return { ok: e.length === 0, errors: e };
  }

  /** 본인 취소·수정 마감 = 이용 전날 deadlineMin (해당 분 포함) */
  function canUserModify(b, now, c) {
    c = c || DEFAULTS;
    return before(now, addDays(b.date, -1), c.deadlineMin + 1);
  }

  function noShowDeadlineMin(b, c) {
    c = c || DEFAULTS;
    return Math.min(b.startMin + c.noShowGraceMin, b.endMin);
  }

  function isNoShowDue(b, now, c) {
    if (b.status !== STATUS.CONFIRMED) return false;
    return !before(now, b.date, noShowDeadlineMin(b, c));
  }

  function canCheckin(b, now, c) {
    c = c || DEFAULTS;
    if (b.status === STATUS.CHECKED_IN) return { ok: false, reason: '이미 체크인한 예약입니다.' };
    if (b.status !== STATUS.CONFIRMED) return { ok: false, reason: '확정된 예약만 체크인할 수 있습니다. (현재: ' + b.status + ')' };
    if (before(now, b.date, b.startMin - c.checkinEarlyMin)) {
      return { ok: false, reason: '체크인은 시작 ' + c.checkinEarlyMin + '분 전부터 가능합니다.' };
    }
    if (!before(now, b.date, noShowDeadlineMin(b, c))) {
      return { ok: false, reason: '체크인 가능 시간이 지났습니다. 담당자에게 문의해 주세요.' };
    }
    return { ok: true };
  }

  /** semesters: [{name,start,end}] */
  function semesterOf(date, semesters) {
    for (var i = 0; i < (semesters || []).length; i++) {
      var s = semesters[i];
      if (s.start <= date && date <= s.end) return s;
    }
    return null;
  }

  /**
   * 새 노쇼가 기록된 뒤 제재 여부 판정
   * @param userBookings 해당 이용자의 예약 목록(새 노쇼 포함)
   * @return {from,until,count} | null
   */
  function sanctionAfterNoShow(userBookings, noShowDate, semesters, c) {
    c = c || DEFAULTS;
    var sem = semesterOf(noShowDate, semesters);
    var count = 0;
    for (var i = 0; i < userBookings.length; i++) {
      var b = userBookings[i];
      if (b.status !== STATUS.NO_SHOW) continue;
      if (sem ? (b.date >= sem.start && b.date <= sem.end) : b.date.slice(0, 4) === noShowDate.slice(0, 4)) count++;
    }
    if (count < c.sanctionThreshold) return null;
    return { from: noShowDate, until: addDays(noShowDate, c.sanctionDays), count: count };
  }

  /** 보관기간: 해당 학기 종료일(미등록 시 그해 12-31) + 2년 / + 10년 */
  function retentionDates(date, semesters, c) {
    c = c || DEFAULTS;
    var sem = semesterOf(date, semesters);
    var base = sem ? sem.end : date.slice(0, 4) + '-12-31';
    return { personal: addYears(base, c.personalYears), history: addYears(base, c.historyYears) };
  }

  /** 스튜디오별 월 통계 (+ '전체' 행) */
  function monthlyStats(bookings, studios, ym, c) {
    c = c || DEFAULTS;
    var avail = daysInMonth(ym) * (c.closeMin - c.openMin);
    var map = {};
    var order = [];
    function row(code) {
      if (!map[code]) {
        map[code] = { month: ym, studio: code, availableMin: 0, bookings: 0, reservedMin: 0, usedMin: 0,
          supportRequests: 0, noShows: 0, checkedIn: 0 };
        order.push(code);
      }
      return map[code];
    }
    for (var i = 0; i < studios.length; i++) row(studios[i].code).availableMin = avail;
    var counted = [STATUS.CONFIRMED, STATUS.PENDING, STATUS.CHECKED_IN, STATUS.NO_SHOW];
    for (var j = 0; j < bookings.length; j++) {
      var b = bookings[j];
      if (String(b.date).slice(0, 7) !== ym || counted.indexOf(b.status) === -1) continue;
      var r = row(b.studioId);
      var d = b.endMin - b.startMin;
      r.bookings++;
      r.reservedMin += d;
      if (b.support) r.supportRequests++;
      if (b.status === STATUS.CHECKED_IN) { r.usedMin += d; r.checkedIn++; }
      if (b.status === STATUS.NO_SHOW) r.noShows++;
    }
    var total = { month: ym, studio: '전체', availableMin: 0, bookings: 0, reservedMin: 0, usedMin: 0,
      supportRequests: 0, noShows: 0, checkedIn: 0 };
    var out = [];
    for (var k = 0; k < order.length; k++) {
      var x = map[order[k]];
      ['availableMin', 'bookings', 'reservedMin', 'usedMin', 'supportRequests', 'noShows', 'checkedIn']
        .forEach(function (f) { total[f] += x[f]; });
      out.push(x);
    }
    out.push(total);
    out.forEach(function (x) {
      x.utilization = x.availableMin ? x.usedMin / x.availableMin : 0;
      x.reservationRate = x.availableMin ? x.reservedMin / x.availableMin : 0;
      x.supportRatio = x.bookings ? x.supportRequests / x.bookings : 0;
      var judged = x.checkedIn + x.noShows;
      x.noShowRate = judged ? x.noShows / judged : 0;
    });
    return out;
  }

  /** 월별 이용자 구분 집계: [{month,userType,bookings,reservedMin,proxy,noShows}] + '전체' 행 */
  function userTypeStats(bookings, ym, types) {
    var map = {}, order = (types || []).slice();
    var counted = [STATUS.CONFIRMED, STATUS.PENDING, STATUS.CHECKED_IN, STATUS.NO_SHOW];
    function row(t) {
      if (!map[t]) { map[t] = { month: ym, userType: t, bookings: 0, reservedMin: 0, proxy: 0, noShows: 0 }; if (order.indexOf(t) === -1) order.push(t); }
      return map[t];
    }
    order.forEach(row);
    var total = { month: ym, userType: '전체', bookings: 0, reservedMin: 0, proxy: 0, noShows: 0 };
    for (var i = 0; i < bookings.length; i++) {
      var b = bookings[i];
      if (String(b.date).slice(0, 7) !== ym || counted.indexOf(b.status) === -1) continue;
      var rs = [row(b.userType || '(미입력)'), total];
      for (var k = 0; k < rs.length; k++) {
        rs[k].bookings++;
        rs[k].reservedMin += b.endMin - b.startMin;
        if (b.onBehalf) rs[k].proxy++;
        if (b.status === STATUS.NO_SHOW) rs[k].noShows++;
      }
    }
    return order.map(function (t) { return map[t]; }).concat([total]);
  }

  return {
    STATUS: STATUS, OCCUPYING: OCCUPYING, DEFAULTS: DEFAULTS,
    toMin: toMin, fmtMin: fmtMin, addDays: addDays, addYears: addYears, weekday: weekday,
    daysInMonth: daysInMonth, overlaps: overlaps, isHoliday: isHoliday, isWorkday: isWorkday,
    advanceDays: advanceDays, validateRequest: validateRequest, canUserModify: canUserModify,
    noShowDeadlineMin: noShowDeadlineMin, isNoShowDue: isNoShowDue, canCheckin: canCheckin,
    semesterOf: semesterOf, sanctionAfterNoShow: sanctionAfterNoShow,
    retentionDates: retentionDates, monthlyStats: monthlyStats, userTypeStats: userTypeStats,
    isDomainEmail: isDomainEmail, checkProxy: checkProxy,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Rules;

// ===== Db.js =====
/**
 * 구글 시트 저장소 도우미 + 설정·시간 유틸
 * 모든 시트는 1행 = 머리글, 2행부터 데이터. 열 순서가 바뀌어도 머리글 이름으로 찾습니다.
 */
var TZ = 'Asia/Seoul';

var SHEETS = {
  STUDIO: '스튜디오',
  BOOKING: '예약',
  SANCTION: '노쇼제재',
  ADMIN: '관리자',
  SELECTED: '선정교수',
  HOLIDAY: '공휴일',
  SEMESTER: '학기',
  CONFIG: '설정',
  STATS: '통계',
  TYPE_STATS: '이용자구분통계',
  PURGE: '삭제대장',
};

var HEADERS = {};
HEADERS[SHEETS.STUDIO] = ['코드', '소속', '위치', '주요장비', '내선', '사용', '캘린더ID', 'QR키'];
HEADERS[SHEETS.BOOKING] = ['예약번호', '생성일시', '스튜디오', '날짜', '시작', '종료', '이메일', '성명', '소속',
  '촬영유형', '용도', '촬영지원', '동의일시', '상태', '이벤트ID', '체크인일시', '처리자', '처리메모', '수정일시', '삭제예정일',
  '이용자구분', '대리대상이메일'];
HEADERS[SHEETS.SANCTION] = ['이메일', '학기', '노쇼횟수', '제재시작', '제재종료', '근거예약번호', '상태', '처리메모', '기록일시'];
HEADERS[SHEETS.ADMIN] = ['이메일', '성명', '비고'];
HEADERS[SHEETS.SELECTED] = ['이메일', '학기', '과목명', '비고'];
HEADERS[SHEETS.HOLIDAY] = ['날짜', '명칭'];
HEADERS[SHEETS.SEMESTER] = ['학기', '시작일', '종료일'];
HEADERS[SHEETS.CONFIG] = ['항목', '값', '설명'];
HEADERS[SHEETS.STATS] = ['월', '스튜디오', '운영가능(시간)', '예약(시간)', '실이용(시간)', '이용률', '예약률',
  '예약건수', '지원요청', '지원요청비율', '노쇼', '노쇼율', '갱신일시'];
HEADERS[SHEETS.TYPE_STATS] = ['월', '이용자구분', '예약건수', '예약(시간)', '대리예약', '노쇼', '갱신일시'];
HEADERS[SHEETS.PURGE] = ['삭제일', '구분', '대상 번호', '건수'];

var Db = (function () {
  var _ss = null;
  var _cache = {};

  function ss() {
    if (_ss) return _ss;
    var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (!id) throw new Error('관리 시트가 아직 없습니다. 담당자가 setup()을 먼저 실행해 주세요.');
    _ss = SpreadsheetApp.openById(id);
    return _ss;
  }

  function sheet(name) {
    var sh = ss().getSheetByName(name);
    if (!sh) throw new Error('시트 탭 "' + name + '"이(가) 없습니다. setup()을 다시 실행해 주세요.');
    return sh;
  }

  function norm(header, v) {
    if (v instanceof Date) {
      if (header === '시작' || header === '종료') return Utilities.formatDate(v, TZ, 'HH:mm');
      if (header.indexOf('일시') !== -1) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm');
      return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
    }
    return v === null || v === undefined ? '' : v;
  }

  /** 시트 전체를 객체 배열로 읽음. 각 객체에 _row(시트 행 번호) 포함 */
  function rows(name) {
    if (_cache[name]) return _cache[name];
    var sh = sheet(name);
    var values = sh.getDataRange().getValues();
    var head = values[0].map(String);
    var out = [];
    for (var i = 1; i < values.length; i++) {
      var r = values[i];
      if (r.join('') === '') continue;
      var o = { _row: i + 1 };
      for (var j = 0; j < head.length; j++) if (head[j]) o[head[j]] = norm(head[j], r[j]);
      out.push(o);
    }
    _cache[name] = out;
    return out;
  }

  function headerOf(name) {
    var sh = sheet(name);
    return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  }

  function append(name, obj) {
    var head = headerOf(name);
    var row = head.map(function (h) { return obj[h] === undefined ? '' : obj[h]; });
    var sh = sheet(name);
    sh.appendRow(row);
    delete _cache[name];
    return sh.getLastRow();
  }

  /** 지정한 열만 수정 */
  function update(name, rowNum, patch) {
    var head = headerOf(name);
    var sh = sheet(name);
    var range = sh.getRange(rowNum, 1, 1, head.length);
    var cur = range.getValues()[0];
    var changed = false;
    for (var j = 0; j < head.length; j++) {
      if (Object.prototype.hasOwnProperty.call(patch, head[j])) { cur[j] = patch[head[j]]; changed = true; }
    }
    if (changed) range.setValues([cur]);
    delete _cache[name];
  }

  function removeRows(name, rowNums) {
    var sh = sheet(name);
    rowNums.slice().sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    delete _cache[name];
  }

  function clearCache() { _cache = {}; }

  return { ss: ss, sheet: sheet, rows: rows, append: append, update: update, removeRows: removeRows, clearCache: clearCache };
})();

/* ---------- 시간 ---------- */

function nowKst() {
  var d = new Date();
  return {
    date: Utilities.formatDate(d, TZ, 'yyyy-MM-dd'),
    min: Number(Utilities.formatDate(d, TZ, 'H')) * 60 + Number(Utilities.formatDate(d, TZ, 'm')),
    stamp: Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm'),
  };
}

/** 'YYYY-MM-DD' + 분 → Date (한국은 서머타임 없음) */
function kstDate(date, min) {
  return new Date(date + 'T' + Rules.fmtMin(min) + ':00+09:00');
}

function koDate(date) {
  var w = ['일', '월', '화', '수', '목', '금', '토'][Rules.weekday(date)];
  var p = date.split('-');
  return Number(p[0]) + '년 ' + Number(p[1]) + '월 ' + Number(p[2]) + '일(' + w + ')';
}

/* ---------- 설정 ---------- */

/** '설정' 탭 항목 이름 → 규칙 필드 */
var CONFIG_KEYS = [
  ['운영 시작', 'openMin', 'time', '09:00', '예약 가능한 가장 이른 시각'],
  ['운영 종료', 'closeMin', 'time', '22:00', '예약 가능한 가장 늦은 종료 시각'],
  ['1인 1일 최대(시간)', 'dailyMaxMin', 'hours', '8', '한 사람이 하루에 예약할 수 있는 합계 시간'],
  ['본인 취소·수정 마감(이용 전날)', 'deadlineMin', 'time', '18:00', '이 시각 이후에는 담당자만 변경'],
  ['촬영 지원 시작', 'supportStartMin', 'time', '08:30', '담당자 근무 시작'],
  ['촬영 지원 종료', 'supportEndMin', 'time', '17:30', '담당자 근무 종료'],
  ['체크인 유예(분)', 'noShowGraceMin', 'number', '60', '시작 후 이 시간 안에 체크인하지 않으면 노쇼'],
  ['체크인 허용(시작 전 분)', 'checkinEarlyMin', 'number', '10', '시작 몇 분 전부터 체크인 가능'],
  ['노쇼 제재 기준(학기 누적 회)', 'sanctionThreshold', 'number', '2', '이 횟수에 도달하면 예약 제한'],
  ['제재 기간(일)', 'sanctionDays', 'number', '30', '예약 제한 일수'],
  ['최대 예약 가능 일수', 'maxAdvanceDays', 'number', '28', '일반 이용자: 오늘부터 며칠 앞까지 예약 가능(28 = 4주). 비우면 제한 없음'],
  ['선정 교수 예약 가능 일수', 'selectedAdvanceDays', 'number', '56', "예약 우선권: '선정교수' 탭에 있는 교수는 이 일수까지(56 = 8주)"],
];
var CONFIG_TEXT = [
  ['학교 도메인', 'domain', 'hanyang.ac.kr', '이 도메인 계정이면 교수·강사·직원·조교 누구나 예약 가능. 비워 두면 배포 설정(도메인 제한)만 사용'],
  ['발신 이름', 'senderName', 'HY FLIP 에듀테크혁신팀', '메일 발신자 표시 이름'],
  ['담당자 연락처', 'contact', '교육혁신처 에듀테크혁신팀 HY FLIP 담당 (02-2220-1406)', '메일·화면에 표시'],
  ['담당자 알림 메일', 'staffEmail', '', '촬영 지원 요청이 오면 알림 받을 주소(쉼표로 여러 개)'],
  ['웹앱 주소', 'webUrl', '', '배포 후 /exec 로 끝나는 주소를 붙여 넣으세요(메일·QR 링크에 사용)'],
  ['스크립트 편집기', 'scriptEditorUrl', '', 'setup이 자동으로 채웁니다. 이 관리 시트를 움직이는 Apps Script 주소입니다. 시트 메뉴 확장 프로그램 > Apps Script는 쓰지 마세요(관계없는 빈 프로젝트가 새로 생깁니다)'],
  ['전날 리마인더 메일(Y/N)', 'reminder', 'Y', '이용 전날 15시에 안내 메일 발송'],
  ['공휴일 셀프 이용(Y/N)', 'holidayBooking', 'N', "N이면 공휴일('공휴일' 탭 + 구글 대한민국 공휴일 캘린더)에는 예약할 수 없음. 건물을 여는 날만 Y"],
  ['촬영 유형', 'shootTypes', '일반 강의, 태블릿 판서 강의, 기타', '쉼표로 구분'],
  ['용도', 'purposes', '플립러닝 개발, 일반 강의, 직무·기타', '쉼표로 구분'],
  ['이용자 구분', 'userTypes', '교수, 강사·비전임 교원, 직원, 조교(학과·개인), 기타', '예약 화면 필수 선택지(쉼표로 구분). 통계에 구분별로 집계'],
];

function loadConfig() {
  var map = {};
  try { Db.rows(SHEETS.CONFIG).forEach(function (r) { map[String(r['항목']).trim()] = String(r['값']).trim(); }); } catch (e) { /* setup 전 */ }
  var c = {};
  for (var k in Rules.DEFAULTS) c[k] = Rules.DEFAULTS[k];
  CONFIG_KEYS.forEach(function (d) {
    var v = map[d[0]];
    if (v === undefined) return;
    if (v === '') { if (d[1] === 'maxAdvanceDays' || d[1] === 'selectedAdvanceDays') c[d[1]] = null; return; }
    if (d[2] === 'time') c[d[1]] = Rules.toMin(v);
    else if (d[2] === 'hours') c[d[1]] = Math.round(Number(v) * 60);
    else c[d[1]] = Number(v);
  });
  CONFIG_TEXT.forEach(function (d) { c[d[1]] = map[d[0]] !== undefined ? map[d[0]] : d[2]; });
  c.holidayBooking = /^y/i.test(String(c.holidayBooking || ''));
  c.shootTypes = splitList(c.shootTypes);
  c.purposes = splitList(c.purposes);
  c.userTypes = splitList(c.userTypes);
  return c;
}

function splitList(s) {
  return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(String);
}

function loadSemesters() {
  return Db.rows(SHEETS.SEMESTER).map(function (r) {
    return { name: String(r['학기']), start: String(r['시작일']), end: String(r['종료일']) };
  }).filter(function (s) { return s.start && s.end; });
}

/** 공휴일 = '공휴일' 탭 + 구글 대한민국 공휴일 캘린더(가능할 때) */
function loadHolidays(fromDate, toDate) {
  var set = {};
  Db.rows(SHEETS.HOLIDAY).forEach(function (r) { if (r['날짜']) set[String(r['날짜'])] = true; });
  var key = 'kr-holidays-' + fromDate + '-' + toDate;
  var cache = CacheService.getScriptCache();
  var hit = cache.get(key);
  if (hit) {
    JSON.parse(hit).forEach(function (d) { set[d] = true; });
  } else {
    var list = [];
    try {
      var cal = CalendarApp.getCalendarById('ko.south_korea#holiday@group.v.calendar.google.com');
      if (cal) {
        cal.getEvents(kstDate(fromDate, 0), kstDate(Rules.addDays(toDate, 1), 0)).forEach(function (ev) {
          if (ev.isAllDayEvent()) list.push(Utilities.formatDate(ev.getAllDayStartDate(), TZ, 'yyyy-MM-dd'));
        });
      }
    } catch (e) { /* 공휴일 캘린더 접근 불가 시 탭만 사용 */ }
    cache.put(key, JSON.stringify(list), 21600);
    list.forEach(function (d) { set[d] = true; });
  }
  return Object.keys(set).filter(function (d) { return d >= fromDate && d <= toDate; }).sort();
}

/** 웹앱 주소: '설정' 탭 값 우선(트리거에서 보낸 메일이 /dev 주소를 쓰지 않도록), 없으면 현재 배포 주소 */
function webAppUrl() {
  var fixed = String(loadConfig().webUrl || '').trim();
  return fixed || ScriptApp.getService().getUrl() || '';
}

// ===== Admin.js =====
/**
 * 담당자 화면 API — '관리자' 탭에 등록된 이메일만 호출할 수 있습니다.
 */

function adminView(b, studios, selected, cfg) {
  var s = summarize(b, studios[b.studioId], cfg);
  s.email = b.email;
  s.selected = !!selected[b.email] || (!!b.onBehalf && !!selected[b.onBehalf]);
  s.createdAt = b.createdAt;
  s.handler = b.handler || '';
  return s;
}

function apiAdminData() {
  requireAdmin();
  var cfg = loadConfig();
  var now = nowKst();
  var studios = {};
  var studioList = loadStudios(true);
  studioList.forEach(function (s) { studios[s.code] = s; });
  var selected = selectedProfessors();

  var all = allBookings();
  var sem = Rules.semesterOf(now.date, loadSemesters());
  var horizon = Rules.addDays(now.date, 14);
  var byTime = function (a, b) { return (a.date + a.start) < (b.date + b.start) ? -1 : 1; };
  var view = function (b) { return adminView(b, studios, selected, cfg); };

  var sanctions = Db.rows(SHEETS.SANCTION).filter(function (r) {
    return r['상태'] === '적용' && String(r['제재종료']) >= now.date;
  }).map(function (r) {
    return { email: r['이메일'], from: r['제재시작'], until: r['제재종료'], count: r['노쇼횟수'], bookingId: r['근거예약번호'] };
  });

  var ym = now.date.slice(0, 7);
  var prevYm = Rules.addDays(ym + '-01', -1).slice(0, 7);
  var webUrl = webAppUrl();

  return {
    now: now,
    semester: sem ? sem.name : '(학기 미등록)',
    pending: all.filter(function (b) { return b.status === Rules.STATUS.PENDING; }).sort(byTime).map(view),
    upcoming: all.filter(function (b) {
      return b.date >= now.date && b.date <= horizon && isOccupying(b);
    }).sort(byTime).map(view),
    noShows: all.filter(function (b) {
      return b.status === Rules.STATUS.NO_SHOW && (!sem || (b.date >= sem.start && b.date <= sem.end));
    }).sort(byTime).reverse().map(view),
    sanctions: sanctions,
    stats: Rules.monthlyStats(all, studioList, ym, cfg).concat(Rules.monthlyStats(all, studioList, prevYm, cfg)),
    typeStats: Rules.userTypeStats(all, ym, cfg.userTypes).concat(Rules.userTypeStats(all, prevYm, cfg.userTypes)),
    studios: studioList.map(function (s) {
      var p = publicStudio(s);
      p.active = s.active;
      p.checkinUrl = webUrl ? webUrl + '?p=checkin&st=' + encodeURIComponent(s.code) + '&k=' + encodeURIComponent(s.qrKey) : '';
      return p;
    }),
    config: { openMin: cfg.openMin, closeMin: cfg.closeMin, slotMin: cfg.slotMin },
    spreadsheetUrl: Db.ss().getUrl(),
  };
}

/** 담당자 일정 변경 공통: change = {studioId,date,startMin,endMin} */
function moveBooking(b, change, now) {
  var cfg = loadConfig();
  var studio = findStudio(change.studioId || b.studioId);
  var nb = {};
  for (var k in b) nb[k] = b[k];
  nb.studioId = studio.code;
  nb.date = change.date || b.date;
  nb.startMin = change.startMin !== undefined && change.startMin !== '' ? Number(change.startMin) : b.startMin;
  nb.endMin = change.endMin !== undefined && change.endMin !== '' ? Number(change.endMin) : b.endMin;
  if (nb.startMin % cfg.slotMin || nb.endMin % cfg.slotMin || nb.endMin <= nb.startMin ||
      nb.startMin < cfg.openMin || nb.endMin > cfg.closeMin) {
    throw new Error('운영시간(' + Rules.fmtMin(cfg.openMin) + '~' + Rules.fmtMin(cfg.closeMin) + ') 안의 ' + cfg.slotMin + '분 단위로 지정해 주세요.');
  }
  var exclude = studio.code === b.studioId ? b.eventId : null;
  var clash = calendarBusy(studio, nb.date, exclude).some(function (x) { return Rules.overlaps(x, nb); });
  if (clash) throw new Error('변경하려는 시간에 이미 다른 일정이 있습니다.');
  deleteEvent(findStudio(b.studioId), b.eventId);
  nb.eventId = createEvent(studio, nb);
  return { booking: nb, studio: studio, changed: nb.studioId !== b.studioId || nb.date !== b.date || nb.startMin !== b.startMin || nb.endMin !== b.endMin };
}

function bookingPatch(nb, now, admin, memo) {
  return {
    '스튜디오': nb.studioId, '날짜': nb.date, '시작': Rules.fmtMin(nb.startMin), '종료': Rules.fmtMin(nb.endMin),
    '상태': nb.status, '이벤트ID': nb.eventId, '수정일시': now.stamp, '처리자': admin,
    '처리메모': memo || '',
  };
}

/** 촬영 지원 요청 확정(필요하면 시간·스튜디오 변경 후 확정) */
function apiAdminConfirm(id, change) {
  var admin = requireAdmin();
  var cfg = loadConfig();
  var res = withLock(function () {
    var b = findBooking(id);
    if (b.status !== Rules.STATUS.PENDING) throw new Error('담당자 확인 중인 예약만 확정할 수 있습니다.');
    var now = nowKst();
    b.status = Rules.STATUS.CONFIRMED;
    var moved = moveBooking(b, change || {}, now);
    Db.update(SHEETS.BOOKING, b.row, bookingPatch(moved.booking, now, admin, (change && change.memo) || '촬영 지원 확정'));
    return moved;
  });
  try { Mail.adminResult(res.booking, res.studio, cfg, res.changed); } catch (e) { console.error(e); }
  return { ok: true };
}

/** 확정된 예약의 시간 변경(마감 이후 변경 포함) */
function apiAdminModify(id, change) {
  var admin = requireAdmin();
  var cfg = loadConfig();
  var res = withLock(function () {
    var b = findBooking(id);
    if (!isOccupying(b)) throw new Error('진행 중인 예약만 변경할 수 있습니다.');
    var now = nowKst();
    var moved = moveBooking(b, change || {}, now);
    Db.update(SHEETS.BOOKING, b.row, bookingPatch(moved.booking, now, admin, change && change.memo));
    return moved;
  });
  try { Mail.adminModified(res.booking, res.studio, cfg, change && change.memo); } catch (e) { console.error(e); }
  return { ok: true };
}

function apiAdminReject(id, reason) {
  var admin = requireAdmin();
  if (!String(reason || '').trim()) throw new Error('반려 사유를 입력해 주세요. (메일에 포함됩니다)');
  var cfg = loadConfig();
  var res = withLock(function () {
    var b = findBooking(id);
    if (b.status !== Rules.STATUS.PENDING) throw new Error('담당자 확인 중인 예약만 반려할 수 있습니다.');
    var studio = findStudio(b.studioId);
    deleteEvent(studio, b.eventId);
    Db.update(SHEETS.BOOKING, b.row, { '상태': Rules.STATUS.REJECTED, '수정일시': nowKst().stamp, '처리자': admin, '처리메모': reason });
    return { b: b, studio: studio };
  });
  try { Mail.rejected(res.b, res.studio, cfg, reason); } catch (e) { console.error(e); }
  return { ok: true };
}

/**
 * 담당자 취소. mode = 'noshow'(마감 후 취소 → 노쇼) | 'excused'(사전 연락 등 예외 → 단순 취소)
 */
function apiAdminCancel(id, mode, memo) {
  var admin = requireAdmin();
  var cfg = loadConfig();
  var res = withLock(function () {
    var b = findBooking(id);
    if (!isOccupying(b)) throw new Error('진행 중인 예약만 취소할 수 있습니다.');
    var studio = findStudio(b.studioId);
    deleteEvent(studio, b.eventId);
    var now = nowKst();
    if (mode === 'noshow') {
      return { kind: 'noshow', r: recordNoShow(b, studio, now, admin, memo || '마감 후 취소(노쇼)') };
    }
    Db.update(SHEETS.BOOKING, b.row, { '상태': Rules.STATUS.CANCELLED, '수정일시': now.stamp, '처리자': admin, '처리메모': memo || '담당자 취소(예외)' });
    b.status = Rules.STATUS.CANCELLED;
    return { kind: 'cancel', b: b, studio: studio };
  });
  try {
    if (res.kind === 'noshow') Mail.noShow(res.r.b, res.r.studio, cfg, res.r.count, res.r.sanction);
    else Mail.cancelled(res.b, res.studio, cfg, '담당자가 취소했습니다.' + (memo ? ' (' + memo + ')' : ''));
  } catch (e) { console.error(e); }
  return { ok: true };
}

/** 노쇼 해제(사전 연락 확인 등). 이 노쇼로 걸린 제재가 있으면 함께 해제 */
function apiAdminExcuse(id, memo) {
  var admin = requireAdmin();
  var cfg = loadConfig();
  var lifted = withLock(function () {
    var b = findBooking(id);
    if (b.status !== Rules.STATUS.NO_SHOW) throw new Error('노쇼 상태인 예약만 해제할 수 있습니다.');
    var now = nowKst();
    Db.update(SHEETS.BOOKING, b.row, { '상태': Rules.STATUS.EXCUSED, '수정일시': now.stamp, '처리자': admin, '처리메모': memo || '노쇼 해제' });
    var any = false;
    Db.rows(SHEETS.SANCTION).forEach(function (r) {
      if (r['상태'] === '적용' && String(r['근거예약번호']) === b.id) {
        Db.update(SHEETS.SANCTION, r._row, { '상태': '해제', '처리메모': '노쇼 해제로 함께 해제 (' + admin + ')' });
        any = true;
      }
    });
    return any ? b.email : null;
  });
  if (lifted) try { Mail.sanctionLifted(lifted, cfg); } catch (e) { console.error(e); }
  return { ok: true, liftedSanction: !!lifted };
}

function apiAdminLiftSanction(email, memo) {
  var admin = requireAdmin();
  var cfg = loadConfig();
  email = String(email).toLowerCase();
  withLock(function () {
    Db.rows(SHEETS.SANCTION).forEach(function (r) {
      if (String(r['이메일']).toLowerCase() === email && r['상태'] === '적용') {
        Db.update(SHEETS.SANCTION, r._row, { '상태': '해제', '처리메모': (memo || '담당자 해제') + ' (' + admin + ')' });
      }
    });
  });
  try { Mail.sanctionLifted(email, cfg); } catch (e) { console.error(e); }
  return { ok: true };
}

/** 담당자가 특정 스튜디오·날짜 빈 시간을 볼 때 사용(이름 포함) */
function apiAdminDay(studioCode, date) {
  requireAdmin();
  return calendarBusy(findStudio(studioCode), date, null);
}

// ===== Booking.js =====
/**
 * 예약 생성·변경·취소·체크인 (이용자용)
 * 구글 캘린더가 유일한 기준 일정: 겹침 확인은 항상 캘린더를 실시간 조회합니다.
 */

/* ---------- 이용자 ---------- */

function currentUser() {
  var email = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!email) throw new Error('학교 구글 계정으로 로그인한 뒤 다시 열어 주세요.');
  var domain = String(loadConfig().domain || '').toLowerCase();
  if (!Rules.isDomainEmail(email, domain)) {
    throw new Error('학교 구글 계정(@' + domain + ')으로 로그인해야 예약할 수 있습니다. 개인 Gmail 계정으로는 이용할 수 없습니다.');
  }
  return email;
}

/** 예약을 본 사람이 '자기 예약'으로 볼 수 있는지: 예약한 계정 또는 대리 예약의 대상 교수 */
function isMine(b, email) { return b.email === email || (!!b.onBehalf && b.onBehalf === email); }

/** 예약 우선권: 본인 또는 대리 대상 교수가 '선정교수' 탭에 있으면 적용 */
function hasPriority(email, onBehalf) { return isSelectedProfessor(email) || (!!onBehalf && isSelectedProfessor(onBehalf)); }

function isAdmin(email) {
  return Db.rows(SHEETS.ADMIN).some(function (r) { return String(r['이메일']).toLowerCase().trim() === email; });
}

function requireAdmin() {
  var email = currentUser();
  if (!isAdmin(email)) throw new Error('담당자 권한이 없습니다.');
  return email;
}

/** '선정교수' 탭 이메일 목록(소문자) → {email:true}. 예약 우선권과 담당자 화면 표시에 사용 */
function selectedProfessors() {
  var map = {};
  Db.rows(SHEETS.SELECTED).forEach(function (r) {
    var e = String(r['이메일'] || '').toLowerCase().trim();
    if (e) map[e] = true;
  });
  return map;
}

function isSelectedProfessor(email) { return !!selectedProfessors()[email]; }

/* ---------- 스튜디오 ---------- */

function loadStudios(includeInactive) {
  return Db.rows(SHEETS.STUDIO).map(function (r) {
    return {
      code: String(r['코드']), org: r['소속'], location: r['위치'], equipment: r['주요장비'], ext: String(r['내선']),
      active: String(r['사용']).toUpperCase() !== 'N', calendarId: r['캘린더ID'], qrKey: String(r['QR키']),
    };
  }).filter(function (s) { return s.code && (includeInactive || s.active); });
}

function findStudio(code) {
  var s = loadStudios(true).filter(function (x) { return x.code === code; })[0];
  if (!s) throw new Error('스튜디오 정보를 찾을 수 없습니다: ' + code);
  return s;
}

function studioCalendar(studio) {
  var cal = studio.calendarId && CalendarApp.getCalendarById(studio.calendarId);
  if (!cal) throw new Error(studio.code + ' 캘린더가 연결되지 않았습니다. 담당자가 setup()을 실행해 주세요.');
  return cal;
}

function publicStudio(s) {
  return { code: s.code, org: s.org, location: s.location, equipment: s.equipment, ext: s.ext };
}

/* ---------- 예약 레코드 ---------- */

function toBooking(r) {
  return {
    row: r._row, id: String(r['예약번호']), createdAt: r['생성일시'], studioId: String(r['스튜디오']),
    date: String(r['날짜']), startMin: Rules.toMin(r['시작']), endMin: Rules.toMin(r['종료']),
    start: String(r['시작']), end: String(r['종료']),
    email: String(r['이메일']).toLowerCase(), name: r['성명'], org: r['소속'], shootType: r['촬영유형'],
    purpose: r['용도'], support: String(r['촬영지원']) === 'Y', status: String(r['상태']), eventId: r['이벤트ID'],
    checkinAt: r['체크인일시'], handler: r['처리자'], memo: r['처리메모'],
    userType: String(r['이용자구분'] || ''), onBehalf: String(r['대리대상이메일'] || '').toLowerCase().trim(),
  };
}

function allBookings() { return Db.rows(SHEETS.BOOKING).map(toBooking); }

function findBooking(id) {
  var b = allBookings().filter(function (x) { return x.id === id; })[0];
  if (!b) throw new Error('예약을 찾을 수 없습니다: ' + id);
  return b;
}

function isOccupying(b) { return Rules.OCCUPYING.indexOf(b.status) !== -1; }

function nextBookingId() {
  var props = PropertiesService.getScriptProperties();
  var year = nowKst().date.slice(0, 4);
  var key = 'SEQ_' + year;
  var n = Number(props.getProperty(key) || 0) + 1;
  props.setProperty(key, String(n));
  return 'SB-' + year + '-' + ('0000' + n).slice(-5);
}

/** 해당 스튜디오·날짜 점유 구간(캘린더 기준). 종일 일정은 하루 전체 점유(점검·행사 차단용) */
function calendarBusy(studio, date, excludeEventId) {
  var cal = studioCalendar(studio);
  var from = kstDate(date, 0), to = kstDate(Rules.addDays(date, 1), 0);
  return cal.getEvents(from, to).filter(function (ev) {
    return !excludeEventId || ev.getId() !== excludeEventId;
  }).map(function (ev) {
    if (ev.isAllDayEvent()) return { startMin: 0, endMin: 24 * 60, allDay: true, title: ev.getTitle() };
    var s = Math.max(0, Math.round((ev.getStartTime().getTime() - from.getTime()) / 60000));
    var e = Math.min(24 * 60, Math.round((ev.getEndTime().getTime() - from.getTime()) / 60000));
    return { startMin: s, endMin: e, eventId: ev.getId(), pending: ev.getTitle().indexOf('[확인중]') === 0 };
  });
}

function eventTitle(b) {
  var tag = { '확정': '[확정]', '담당자 확인 중': '[확인중]', '체크인': '[체크인]' }[b.status] || '[' + b.status + ']';
  return tag + ' ' + b.name + '(' + b.org + ')' + (b.support ? ' · 촬영지원' : '');
}

function eventDescription(b) {
  return ['예약번호: ' + b.id, '이용자: ' + b.name + ' / ' + b.org + (b.userType ? ' (' + b.userType + ')' : ''),
    b.onBehalf ? '대리 예약 대상 교수: ' + b.onBehalf : '', '촬영유형: ' + b.shootType,
    '용도: ' + b.purpose, '촬영 지원: ' + (b.support ? '필요' : '불필요')].filter(String).join('\n');
}

function createEvent(studio, b) {
  var ev = studioCalendar(studio).createEvent(eventTitle(b), kstDate(b.date, b.startMin), kstDate(b.date, b.endMin),
    { description: eventDescription(b), location: studio.location });
  if (b.status === Rules.STATUS.PENDING) ev.setColor(CalendarApp.EventColor.YELLOW);
  return ev.getId();
}

function deleteEvent(studio, eventId) {
  if (!eventId) return;
  try {
    var ev = studioCalendar(studio).getEventById(eventId);
    if (ev) ev.deleteEvent();
  } catch (e) { console.warn('캘린더 일정 삭제 실패', eventId, e); }
}

function retitleEvent(studio, b) {
  try {
    var ev = b.eventId && studioCalendar(studio).getEventById(b.eventId);
    if (ev) { ev.setTitle(eventTitle(b)); ev.setColor(b.status === Rules.STATUS.PENDING ? CalendarApp.EventColor.YELLOW : ''); }
  } catch (e) { console.warn('캘린더 제목 변경 실패', e); }
}

function activeSanctionUntil(email, today) {
  var until = null;
  Db.rows(SHEETS.SANCTION).forEach(function (r) {
    if (String(r['이메일']).toLowerCase() !== email || r['상태'] !== '적용') return;
    var end = String(r['제재종료']);
    if (end >= today && (!until || end > until)) until = end;
  });
  return until;
}

function withLock(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('지금 이용자가 많습니다. 잠시 후 다시 시도해 주세요.');
  try { Db.clearCache(); return fn(); } finally { lock.releaseLock(); }
}

/* ---------- 이용자 API (google.script.run) ---------- */

function apiBootstrap() {
  var email = currentUser();
  var cfg = loadConfig();
  var now = nowKst();
  var mine = allBookings().filter(function (b) { return b.email === email; });
  var last = mine[mine.length - 1];
  var selected = isSelectedProfessor(email);
  var adv = Rules.advanceDays(cfg, selected);
  // 대리 예약으로 선정 교수 기간까지 늘어날 수 있으므로 공휴일은 더 긴 쪽까지 불러옴
  var horizon = Rules.addDays(now.date, Math.max(adv || 180, cfg.selectedAdvanceDays || 0));
  return {
    email: email,
    name: last ? last.name : '',
    org: last ? last.org : '',
    userType: last ? last.userType : '',
    isAdmin: isAdmin(email),
    isSelected: selected,
    studios: loadStudios(false).map(publicStudio),
    config: {
      openMin: cfg.openMin, closeMin: cfg.closeMin, slotMin: cfg.slotMin, dailyMaxMin: cfg.dailyMaxMin,
      supportStartMin: cfg.supportStartMin, supportEndMin: cfg.supportEndMin, maxAdvanceDays: adv, generalAdvanceDays: cfg.maxAdvanceDays, selectedAdvanceDays: cfg.selectedAdvanceDays,
      deadlineMin: cfg.deadlineMin, noShowGraceMin: cfg.noShowGraceMin, checkinEarlyMin: cfg.checkinEarlyMin,
      sanctionThreshold: cfg.sanctionThreshold, sanctionDays: cfg.sanctionDays, holidayBooking: cfg.holidayBooking,
    },
    shootTypes: cfg.shootTypes,
    purposes: cfg.purposes,
    userTypes: cfg.userTypes,
    domain: cfg.domain,
    contact: cfg.contact,
    now: now,
    sanctionUntil: activeSanctionUntil(email, now.date),
    holidays: loadHolidays(now.date, horizon),
  };
}

/**
 * 대리 예약 대상 교수 확인: 이메일 형식·도메인 검사 + 적용될 예약 가능 일수
 * (선정 여부 자체는 내보내지 않고, 적용 일수만 돌려줌)
 */
function apiCheckProxy(onBehalf) {
  var email = currentUser();
  var cfg = loadConfig();
  var p = Rules.checkProxy(onBehalf, email, cfg.domain);
  if (!p.ok) return { ok: false, error: p.error };
  var adv = Rules.advanceDays(cfg, hasPriority(email, p.email));
  return { ok: true, email: p.email, maxAdvanceDays: adv };
}

/** 선택한 스튜디오·날짜의 빈 시간 조회 (다른 사람 이름은 내보내지 않음) */
function apiAvailability(studioCode, date, replaceId) {
  var email = currentUser();
  var studio = findStudio(studioCode);
  var replace = replaceId ? findBooking(replaceId) : null;
  var exclude = replace && replace.email === email && replace.studioId === studioCode ? replace.eventId : null;
  var busy = calendarBusy(studio, date, exclude).map(function (x) {
    return { startMin: x.startMin, endMin: x.endMin, pending: !!x.pending, allDay: !!x.allDay };
  });
  var mine = allBookings().filter(function (b) {
    return b.email === email && b.date === date && isOccupying(b) && (!replace || b.id !== replace.id);
  });
  return {
    busy: busy,
    myBusy: mine.map(function (b) { return { startMin: b.startMin, endMin: b.endMin, studioId: b.studioId }; }),
    myUsedMin: mine.reduce(function (a, b) { return a + b.endMin - b.startMin; }, 0),
  };
}

/**
 * 예약 생성. replaceId가 있으면 기존 예약을 새 내용으로 변경(새 예약 등록 후 기존 취소)
 * form: {studioId,date,startMin,endMin,support,name,org,userType,onBehalf,shootType,purpose,agreedPrivacy,agreedRules,replaceId}
 * 한도·노쇼·제재는 예약한 계정 기준. onBehalf(대리 대상 교수)는 우선권·메일 참조·체크인에만 사용
 */
function apiCreateBooking(form) {
  var email = currentUser();
  var cfg = loadConfig();
  var result = withLock(function () {
    var now = nowKst();
    var studio = findStudio(form.studioId);
    if (!studio.active) throw new Error('현재 예약을 받지 않는 스튜디오입니다.');
    var name = String(form.name || '').trim(), org = String(form.org || '').trim();
    if (!name || !org) throw new Error('성명과 소속을 입력해 주세요.');
    if (cfg.shootTypes.indexOf(form.shootType) === -1) throw new Error('촬영 유형을 선택해 주세요.');
    if (cfg.purposes.indexOf(form.purpose) === -1) throw new Error('용도를 선택해 주세요.');
    if (cfg.userTypes.length && cfg.userTypes.indexOf(form.userType) === -1) throw new Error('이용자 구분을 선택해 주세요.');
    var proxy = Rules.checkProxy(form.onBehalf, email, cfg.domain);
    if (!proxy.ok) throw new Error(proxy.error);

    var old = null;
    if (form.replaceId) {
      old = findBooking(form.replaceId);
      if (old.email !== email) throw new Error('본인 예약만 변경할 수 있습니다.');
      if (!isOccupying(old) || old.status === Rules.STATUS.CHECKED_IN) throw new Error('변경할 수 없는 예약입니다.');
      if (!Rules.canUserModify(old, now, cfg)) throw new Error('이용 전날 ' + Rules.fmtMin(cfg.deadlineMin) + ' 이후에는 담당자에게 변경을 요청해 주세요.');
    }

    var req = {
      studioId: studio.code, date: form.date, startMin: Number(form.startMin), endMin: Number(form.endMin),
      support: !!form.support, agreedPrivacy: !!form.agreedPrivacy, agreedRules: !!form.agreedRules,
    };
    var excludeEvent = old && old.studioId === studio.code ? old.eventId : null;
    var check = Rules.validateRequest(req, {
      now: now, config: cfg,
      holidays: (req.support || !cfg.holidayBooking) ? loadHolidays(req.date, req.date) : [],
      busy: /^\d{4}-\d{2}-\d{2}$/.test(String(req.date)) ? calendarBusy(studio, req.date, excludeEvent) : [],
      sameDayBookings: allBookings().filter(function (b) {
        return b.email === email && b.date === req.date && isOccupying(b) && (!old || b.id !== old.id);
      }),
      sanctionUntil: activeSanctionUntil(email, now.date),
      selected: hasPriority(email, proxy.email),
    });
    if (!check.ok) throw new Error(check.errors.join('\n'));

    var b = {
      id: nextBookingId(), studioId: studio.code, date: req.date, startMin: req.startMin, endMin: req.endMin,
      email: email, name: name, org: org, shootType: form.shootType, purpose: form.purpose, support: req.support,
      userType: String(form.userType || ''), onBehalf: proxy.email,
      status: req.support ? Rules.STATUS.PENDING : Rules.STATUS.CONFIRMED,
    };
    b.eventId = createEvent(studio, b);
    var ret = Rules.retentionDates(b.date, loadSemesters(), cfg);
    Db.append(SHEETS.BOOKING, {
      '예약번호': b.id, '생성일시': now.stamp, '스튜디오': b.studioId, '날짜': b.date,
      '시작': Rules.fmtMin(b.startMin), '종료': Rules.fmtMin(b.endMin), '이메일': email, '성명': name, '소속': org,
      '촬영유형': b.shootType, '용도': b.purpose, '촬영지원': b.support ? 'Y' : '', '동의일시': now.stamp,
      '상태': b.status, '이벤트ID': b.eventId, '처리메모': old ? old.id + '에서 변경' : '', '삭제예정일': ret.personal,
      '이용자구분': b.userType, '대리대상이메일': b.onBehalf,
    });
    if (old) {
      deleteEvent(findStudio(old.studioId), old.eventId);
      Db.update(SHEETS.BOOKING, old.row, { '상태': Rules.STATUS.CANCELLED, '처리메모': b.id + '(으)로 변경', '수정일시': now.stamp, '처리자': email });
    }
    return { booking: b, studio: studio, replaced: old };
  });

  try {
    var b = result.booking;
    if (b.status === Rules.STATUS.PENDING) {
      Mail.pending(b, result.studio, cfg);
      Mail.staffSupportRequest(b, result.studio, cfg);
    } else {
      Mail.confirmed(b, result.studio, cfg, result.replaced ? '기존 예약(' + result.replaced.id + ')이 이 내용으로 변경되었습니다.' : '');
    }
  } catch (e) { console.error('메일 발송 실패', e); }
  return summarize(result.booking, result.studio, loadConfig());
}

function summarize(b, studio, cfg) {
  return {
    id: b.id, studioId: b.studioId, location: studio ? studio.location : '', org: studio ? studio.org : '',
    ext: studio ? studio.ext : '', date: b.date, dateLabel: koDate(b.date),
    start: Rules.fmtMin(b.startMin), end: Rules.fmtMin(b.endMin), startMin: b.startMin, endMin: b.endMin,
    status: b.status, support: b.support, shootType: b.shootType, purpose: b.purpose, name: b.name, orgName: b.org,
    canModify: (b.status === Rules.STATUS.CONFIRMED || b.status === Rules.STATUS.PENDING) && Rules.canUserModify(b, nowKst(), cfg),
    checkinAt: b.checkinAt || '', memo: b.memo || '',
    userType: b.userType || '', onBehalf: b.onBehalf || '', booker: b.email,
  };
}

function apiMyBookings() {
  var email = currentUser();
  var cfg = loadConfig();
  var today = nowKst().date;
  var studios = {};
  loadStudios(true).forEach(function (s) { studios[s.code] = s; });
  var mine = allBookings().filter(function (b) { return isMine(b, email); });
  mine.sort(function (a, b) { return (a.date + a.start) < (b.date + b.start) ? -1 : 1; });
  var upcoming = mine.filter(function (b) { return b.date >= today && isOccupying(b); });
  var past = mine.filter(function (b) { return upcoming.indexOf(b) === -1; }).reverse().slice(0, 20);
  return {
    upcoming: upcoming.map(function (b) { return summarize(b, studios[b.studioId], cfg); }),
    past: past.map(function (b) { return summarize(b, studios[b.studioId], cfg); }),
    sanctionUntil: activeSanctionUntil(email, today),
    deadline: Rules.fmtMin(cfg.deadlineMin),
    contact: cfg.contact,
  };
}

function apiCancelBooking(id) {
  var email = currentUser();
  var cfg = loadConfig();
  var res = withLock(function () {
    var b = findBooking(id);
    if (!isMine(b, email)) throw new Error('본인 예약만 취소할 수 있습니다.');
    if (b.status !== Rules.STATUS.CONFIRMED && b.status !== Rules.STATUS.PENDING) throw new Error('취소할 수 없는 예약입니다. (현재: ' + b.status + ')');
    var now = nowKst();
    if (!Rules.canUserModify(b, now, cfg)) {
      throw new Error('이용 전날 ' + Rules.fmtMin(cfg.deadlineMin) + ' 이후에는 직접 취소할 수 없습니다.\n담당자에게 연락해 주세요. (마감 후 취소는 노쇼로 처리됩니다)');
    }
    var studio = findStudio(b.studioId);
    deleteEvent(studio, b.eventId);
    Db.update(SHEETS.BOOKING, b.row, { '상태': Rules.STATUS.CANCELLED, '수정일시': now.stamp, '처리자': email, '처리메모': '본인 취소' });
    b.status = Rules.STATUS.CANCELLED;
    return { b: b, studio: studio };
  });
  try { Mail.cancelled(res.b, res.studio, cfg, '본인 요청으로 취소되었습니다.'); } catch (e) { console.error(e); }
  return { ok: true };
}

/* ---------- QR 체크인 ---------- */

function findCheckinTarget(email, studio, now, cfg) {
  var todays = allBookings().filter(function (b) {
    return isMine(b, email) && b.studioId === studio.code && b.date === now.date && isOccupying(b);
  }).sort(function (a, b) { return a.startMin - b.startMin; });
  for (var i = 0; i < todays.length; i++) {
    if (Rules.canCheckin(todays[i], now, cfg).ok) return { booking: todays[i] };
  }
  if (!todays.length) return { reason: '오늘 이 스튜디오에 예약이 없습니다. 예약한 스튜디오가 맞는지 확인해 주세요.' };
  var b = todays.filter(function (x) { return x.status !== Rules.STATUS.CHECKED_IN; })[0] || todays[0];
  return { booking: b, reason: Rules.canCheckin(b, now, cfg).reason };
}

function apiCheckinPreview(studioCode, key) {
  var email = currentUser();
  var cfg = loadConfig();
  var studio = findStudio(studioCode);
  if (!key || key !== studio.qrKey) throw new Error('QR 코드가 올바르지 않습니다. 스튜디오에 부착된 QR을 다시 찍어 주세요.');
  var t = findCheckinTarget(email, studio, nowKst(), cfg);
  return {
    studio: publicStudio(studio), email: email,
    booking: t.booking ? summarize(t.booking, studio, cfg) : null,
    canCheckin: !t.reason, reason: t.reason || '',
  };
}

function apiCheckin(studioCode, key) {
  var email = currentUser();
  var cfg = loadConfig();
  return withLock(function () {
    var studio = findStudio(studioCode);
    if (!key || key !== studio.qrKey) throw new Error('QR 코드가 올바르지 않습니다.');
    var now = nowKst();
    var t = findCheckinTarget(email, studio, now, cfg);
    if (t.reason) throw new Error(t.reason);
    var b = t.booking;
    Db.update(SHEETS.BOOKING, b.row, { '상태': Rules.STATUS.CHECKED_IN, '체크인일시': now.stamp, '수정일시': now.stamp });
    b.status = Rules.STATUS.CHECKED_IN;
    b.checkinAt = now.stamp;
    retitleEvent(studio, b);
    return summarize(b, studio, cfg);
  });
}

// ===== Code.js =====
/**
 * 웹앱 진입점
 *   ?p=book (기본)  예약하기
 *   ?p=my           내 예약
 *   ?p=checkin&st=ST01&k=QR키   QR 체크인
 *   ?p=admin        담당자 화면
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  var page = ['book', 'my', 'checkin', 'admin'].indexOf(p.p) !== -1 ? p.p : 'book';
  var file = page === 'checkin' ? 'ui/Checkin' : page === 'admin' ? 'ui/Admin' : 'ui/App';
  var t = HtmlService.createTemplateFromFile(file);
  t.boot = JSON.stringify({ page: page, st: p.st || '', k: p.k || '', url: webAppUrl() })
    .replace(/</g, '\\u003c');
  var titles = { book: '셀프스튜디오 예약', my: '내 예약', checkin: '스튜디오 체크인', admin: '담당자 화면' };
  return t.evaluate()
    .setTitle('HY FLIP ' + titles[page])
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** HTML 템플릿 안에서 다른 HTML 파일 포함: <?!= include('ui/Styles') ?> */
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

// ===== Jobs.js =====
/**
 * 시간 트리거 작업 (setup()이 자동 설치)
 *  - jobNoShows      : 10분마다 — 미체크인 노쇼 판정·제재, 미확정 지원요청 자동 취소
 *  - jobReminders    : 매일 15시 — 내일 예약 리마인더
 *  - jobStats        : 매일 02시 — '통계'·'이용자구분통계' 탭 갱신(이번 달·지난달)
 *  - jobRetention    : 매월 1일 03시 — 보관기간 지난 개인정보·예약 기록 삭제
 */

/** 노쇼 기록 + 제재 판정 (잠금 안에서 호출) */
function recordNoShow(b, studio, now, handler, memo) {
  var cfg = loadConfig();
  Db.update(SHEETS.BOOKING, b.row, { '상태': Rules.STATUS.NO_SHOW, '수정일시': now.stamp, '처리자': handler, '처리메모': memo });
  b.status = Rules.STATUS.NO_SHOW;
  var semesters = loadSemesters();
  var mine = allBookings().filter(function (x) { return x.email === b.email; });
  var sanction = Rules.sanctionAfterNoShow(mine, b.date, semesters, cfg);
  var sem = Rules.semesterOf(b.date, semesters);
  var count = sanction ? sanction.count : mine.filter(function (x) {
    return x.status === Rules.STATUS.NO_SHOW && (!sem || (x.date >= sem.start && x.date <= sem.end));
  }).length;
  if (sanction) {
    // 제재 시작은 판정일(오늘) 기준으로 계산
    sanction = { from: now.date, until: Rules.addDays(now.date, cfg.sanctionDays), count: count };
    Db.append(SHEETS.SANCTION, {
      '이메일': b.email, '학기': sem ? sem.name : '', '노쇼횟수': count, '제재시작': sanction.from, '제재종료': sanction.until,
      '근거예약번호': b.id, '상태': '적용', '처리메모': '', '기록일시': now.stamp,
    });
  }
  return { b: b, studio: studio, count: count, sanction: sanction };
}

function jobNoShows() {
  var cfg = loadConfig();
  var mails = [];
  withLock(function () {
    var now = nowKst();
    var studios = {};
    loadStudios(true).forEach(function (s) { studios[s.code] = s; });
    allBookings().forEach(function (b) {
      var studio = studios[b.studioId];
      if (!studio || b.date > now.date) return;
      if (Rules.isNoShowDue(b, now, cfg)) {
        deleteEvent(studio, b.eventId); // 남은 시간을 다른 이용자에게 개방
        mails.push({ type: 'noshow', r: recordNoShow(b, studio, now, 'system', '체크인 기록 없음') });
      } else if (b.status === Rules.STATUS.PENDING && (b.date < now.date || now.min >= b.startMin)) {
        deleteEvent(studio, b.eventId);
        Db.update(SHEETS.BOOKING, b.row, { '상태': Rules.STATUS.CANCELLED, '수정일시': now.stamp, '처리자': 'system', '처리메모': '담당자 미확정 자동 취소' });
        mails.push({ type: 'cancel', b: b, studio: studio });
      }
    });
  });
  mails.forEach(function (m) {
    try {
      if (m.type === 'noshow') Mail.noShow(m.r.b, m.r.studio, cfg, m.r.count, m.r.sanction);
      else Mail.cancelled(m.b, m.studio, cfg, '시작 시각까지 촬영 지원 일정이 확정되지 않아 자동 취소되었습니다. 담당자에게 문의해 주세요.');
    } catch (e) { console.error('메일 실패', e); }
  });
}

function jobReminders() {
  var cfg = loadConfig();
  if (String(cfg.reminder).toUpperCase() !== 'Y') return;
  var tomorrow = Rules.addDays(nowKst().date, 1);
  var studios = {};
  loadStudios(true).forEach(function (s) { studios[s.code] = s; });
  allBookings().forEach(function (b) {
    if (b.date !== tomorrow || !isOccupying(b) || !studios[b.studioId]) return;
    try { Mail.reminder(b, studios[b.studioId], cfg); } catch (e) { console.error(e); }
  });
}

function jobStats() {
  var cfg = loadConfig();
  var now = nowKst();
  var ym = now.date.slice(0, 7);
  var prevYm = Rules.addDays(ym + '-01', -1).slice(0, 7);
  var studios = loadStudios(true);
  var all = allBookings();
  var months = [prevYm, ym];
  withLock(function () {
    var sh = Db.sheet(SHEETS.STATS);
    var drop = Db.rows(SHEETS.STATS).filter(function (r) { return months.indexOf(String(r['월'])) !== -1; }).map(function (r) { return r._row; });
    Db.removeRows(SHEETS.STATS, drop);
    var h = function (m) { return Math.round(m / 6) / 10; };
    var pct = function (x) { return Math.round(x * 1000) / 10 + '%'; };
    var out = [];
    months.forEach(function (m) {
      Rules.monthlyStats(all, studios, m, cfg).forEach(function (r) {
        out.push([r.month, r.studio, h(r.availableMin), h(r.reservedMin), h(r.usedMin), pct(r.utilization), pct(r.reservationRate),
          r.bookings, r.supportRequests, pct(r.supportRatio), r.noShows, pct(r.noShowRate), now.stamp]);
      });
    });
    if (out.length) sh.getRange(sh.getLastRow() + 1, 1, out.length, out[0].length).setValues(out);

    // 이용자 구분별 (교수·강사·직원·조교 등)
    var ts = Db.sheet(SHEETS.TYPE_STATS);
    Db.removeRows(SHEETS.TYPE_STATS, Db.rows(SHEETS.TYPE_STATS).filter(function (r) {
      return months.indexOf(String(r['월'])) !== -1;
    }).map(function (r) { return r._row; }));
    var tout = [];
    months.forEach(function (m) {
      Rules.userTypeStats(all, m, cfg.userTypes).forEach(function (r) {
        tout.push([r.month, r.userType, r.bookings, h(r.reservedMin), r.proxy, r.noShows, now.stamp]);
      });
    });
    if (tout.length) ts.getRange(ts.getLastRow() + 1, 1, tout.length, tout[0].length).setValues(tout);
  });
}

/**
 * 보관기간 처리 (기능정의서 2장)
 * - 예약: 삭제예정일(해당 학기 종료일 + 2년) 경과 → 행 삭제
 * - 노쇼제재: 제재종료 + 2년 경과 → 행 삭제
 * - '삭제대장'에는 날짜·구분·번호·건수만 기록(개인정보 없음)
 * - '통계' 탭은 개인정보가 없어 이력으로 계속 보관
 */
function jobRetention() {
  withLock(function () {
    var now = nowKst();
    var oldBookings = Db.rows(SHEETS.BOOKING).filter(function (r) { return r['삭제예정일'] && String(r['삭제예정일']) <= now.date; });
    if (oldBookings.length) {
      var ids = oldBookings.map(function (r) { return r['예약번호']; });
      Db.removeRows(SHEETS.BOOKING, oldBookings.map(function (r) { return r._row; }));
      Db.append(SHEETS.PURGE, { '삭제일': now.date, '구분': '예약 기록(2년 경과)', '대상 번호': ids.join(', '), '건수': ids.length });
    }
    var oldSanctions = Db.rows(SHEETS.SANCTION).filter(function (r) {
      return r['제재종료'] && Rules.addYears(String(r['제재종료']), 2) <= now.date;
    });
    if (oldSanctions.length) {
      Db.removeRows(SHEETS.SANCTION, oldSanctions.map(function (r) { return r._row; }));
      Db.append(SHEETS.PURGE, { '삭제일': now.date, '구분': '노쇼·제재 기록(2년 경과)',
        '대상 번호': oldSanctions.map(function (r) { return r['근거예약번호']; }).join(', '), '건수': oldSanctions.length });
    }
  });
}

// ===== Mail.js =====
/**
 * 자동 메일 — 부서 공동계정(스크립트 소유 계정)에서 발송됩니다.
 * 문구를 바꾸려면 이 파일의 본문만 수정하면 됩니다.
 */
var Mail = (function () {
  function appUrl(page) {
    var url = webAppUrl();
    return url ? url + (page ? '?p=' + page : '') : '';
  }

  function line(b, studio) {
    return koDate(b.date) + ' ' + Rules.fmtMin(b.startMin) + '~' + Rules.fmtMin(b.endMin) + ' · ' + studio.location;
  }

  function details(b, studio) {
    return [
      '- 예약번호: ' + b.id,
      '- 일시: ' + koDate(b.date) + ' ' + Rules.fmtMin(b.startMin) + '~' + Rules.fmtMin(b.endMin),
      '- 스튜디오: ' + studio.code + ' ' + studio.location + ' (' + studio.org + ', 내선 ' + studio.ext + ')',
      '- 촬영 유형: ' + b.shootType + ' / 용도: ' + b.purpose,
      '- 촬영 지원: ' + (b.support ? '필요' : '불필요'),
      b.onBehalf ? '- 대리 예약: ' + b.name + '님이 ' + b.onBehalf + ' 교수님 대신 예약 (교수님께 참조로 함께 보냅니다)' : '',
    ].filter(String).join('\n');
  }

  function checkinGuide(cfg) {
    return [
      '[QR 체크인 안내]',
      '스튜디오 출입문 옆 QR 코드를 휴대폰 카메라로 찍고, 학교 구글 계정으로 로그인한 뒤 "체크인" 버튼을 눌러 주세요.',
      '시작 ' + cfg.checkinEarlyMin + '분 전부터 체크인할 수 있으며, 시작 후 ' + cfg.noShowGraceMin + '분(짧은 예약은 종료 시각) 안에 체크인하지 않으면 노쇼로 처리됩니다.',
      '학기 중 노쇼 ' + cfg.sanctionThreshold + '회부터 ' + cfg.sanctionDays + '일 동안 예약이 제한됩니다.',
    ].join('\n');
  }

  function footer(cfg) {
    return [
      '',
      '- 내 예약 확인·취소: ' + appUrl('my'),
      '- 취소·변경은 이용 전날 ' + Rules.fmtMin(cfg.deadlineMin) + '까지 직접 할 수 있습니다. 이후에는 담당자에게 연락해 주세요.',
      '- 문의: ' + cfg.contact,
      '',
      '본 메일은 발신 전용입니다.',
    ].join('\n');
  }

  function send(to, subject, body, cfg, cc) {
    var opts = { name: cfg.senderName || 'HY FLIP' };
    if (cc) opts.cc = cc;
    MailApp.sendEmail(to, '[HY FLIP] ' + subject, body, opts);
  }

  /** 예약 관련 메일: 대리 예약이면 대상 교수에게 참조 */
  function sendB(b, subject, body, cfg) {
    send(b.email, subject, body, cfg, b.onBehalf || '');
  }

  return {
    confirmed: function (b, studio, cfg, note) {
      sendB(b, '셀프스튜디오 예약이 확정되었습니다 (' + line(b, studio) + ')',
        b.name + '님, 안녕하십니까. 에듀테크혁신팀입니다.\n\n셀프스튜디오 예약이 확정되었습니다.' +
        (note ? '\n' + note : '') + '\n\n' + details(b, studio) + '\n\n' + checkinGuide(cfg) + '\n' + footer(cfg), cfg);
    },

    pending: function (b, studio, cfg) {
      sendB(b, '셀프스튜디오 촬영 지원 요청이 접수되었습니다 (' + line(b, studio) + ')',
        b.name + '님, 안녕하십니까. 에듀테크혁신팀입니다.\n\n촬영 지원이 필요한 예약으로 접수되어, 해당 시간은 임시로 확보해 두었습니다.' +
        '\n담당자가 일정을 확인한 뒤 확정 또는 변경 결과를 메일로 안내드리겠습니다.\n\n' + details(b, studio) + '\n' + footer(cfg), cfg);
    },

    staffSupportRequest: function (b, studio, cfg) {
      if (!cfg.staffEmail) return;
      send(cfg.staffEmail, '촬영 지원 요청: ' + b.name + ' · ' + line(b, studio),
        '새 촬영 지원 요청이 들어왔습니다. 담당자 화면에서 확정·변경·반려해 주세요.\n\n' + details(b, studio) +
        '\n- 이용자: ' + b.name + ' (' + (b.userType ? b.userType + ', ' : '') + b.org + ', ' + b.email + ')\n\n담당자 화면: ' + appUrl('admin'), cfg);
    },

    adminResult: function (b, studio, cfg, changed) {
      sendB(b, '셀프스튜디오 촬영 지원 예약이 확정되었습니다 (' + line(b, studio) + ')',
        b.name + '님, 안녕하십니까. 에듀테크혁신팀입니다.\n\n요청하신 촬영 지원 예약이 확정되었습니다.' +
        (changed ? '\n담당자와 조율한 내용에 따라 일정이 아래와 같이 변경되었습니다.' : '') +
        '\n\n' + details(b, studio) + '\n\n' + checkinGuide(cfg) + '\n' + footer(cfg), cfg);
    },

    adminModified: function (b, studio, cfg, memo) {
      sendB(b, '셀프스튜디오 예약이 변경되었습니다 (' + line(b, studio) + ')',
        b.name + '님, 안녕하십니까. 에듀테크혁신팀입니다.\n\n담당자가 예약 내용을 아래와 같이 변경했습니다.' +
        (memo ? '\n사유: ' + memo : '') + '\n\n' + details(b, studio) + '\n' + footer(cfg), cfg);
    },

    rejected: function (b, studio, cfg, reason) {
      sendB(b, '셀프스튜디오 촬영 지원 요청 결과 안내',
        b.name + '님, 안녕하십니까. 에듀테크혁신팀입니다.\n\n요청하신 촬영 지원 예약을 이번에는 확정하지 못했습니다.' +
        '\n사유: ' + (reason || '-') + '\n\n' + details(b, studio) +
        '\n\n다른 시간으로 다시 예약하시거나, 촬영 지원 없이 예약하실 수 있습니다.\n' + footer(cfg), cfg);
    },

    cancelled: function (b, studio, cfg, why) {
      sendB(b, '셀프스튜디오 예약이 취소되었습니다 (' + line(b, studio) + ')',
        b.name + '님, 안녕하십니까. 에듀테크혁신팀입니다.\n\n아래 예약이 취소되었습니다. ' + (why || '') +
        '\n\n' + details(b, studio) + '\n' + footer(cfg), cfg);
    },

    noShow: function (b, studio, cfg, count, sanction) {
      var body = b.name + '님, 안녕하십니까. 에듀테크혁신팀입니다.\n\n아래 예약에 체크인 기록이 없어 노쇼로 처리되었습니다.' +
        ' (이번 학기 노쇼 ' + count + '회)\n\n' + details(b, studio) + '\n\n';
      if (sanction) {
        body += '학기 중 노쇼가 ' + cfg.sanctionThreshold + '회 이상이 되어 ' + sanction.until + '까지 셀프스튜디오 예약이 제한됩니다.\n' +
          '이미 잡아 두신 예약은 그대로 유지됩니다.\n';
      } else {
        body += '학기 중 노쇼가 ' + cfg.sanctionThreshold + '회가 되면 ' + cfg.sanctionDays + '일 동안 예약이 제한됩니다.\n';
      }
      body += '사전에 연락하셨거나 사정이 있었다면 담당자에게 알려 주세요. 확인 후 노쇼를 해제해 드립니다.\n' + footer(cfg);
      sendB(b, '셀프스튜디오 노쇼 처리 안내' + (sanction ? ' · 예약 제한' : ''), body, cfg);
    },

    sanctionLifted: function (email, cfg) {
      send(email, '셀프스튜디오 예약 제한이 해제되었습니다',
        '안녕하십니까. 에듀테크혁신팀입니다.\n\n셀프스튜디오 예약 제한이 해제되어 지금부터 다시 예약하실 수 있습니다.\n' +
        '- 예약하기: ' + appUrl('') + '\n' + footer(cfg), cfg);
    },

    reminder: function (b, studio, cfg) {
      sendB(b, '내일 셀프스튜디오 예약 안내 (' + line(b, studio) + ')',
        b.name + '님, 안녕하십니까. 에듀테크혁신팀입니다.\n\n내일 셀프스튜디오 예약이 있습니다.' +
        (b.status === Rules.STATUS.PENDING ? '\n(촬영 지원 요청은 아직 담당자 확인 중입니다.)' : '') +
        '\n이용하지 않으시면 오늘 ' + Rules.fmtMin(cfg.deadlineMin) + ' 전까지 꼭 취소해 주세요. 이후 취소나 미이용은 노쇼로 처리됩니다.\n\n' +
        details(b, studio) + '\n\n' + checkinGuide(cfg) + '\n' + footer(cfg), cfg);
    },
  };
})();

// ===== Setup.js =====
/**
 * 최초 설치 — Apps Script 편집기에서 setup()을 한 번 실행하세요. (여러 번 실행해도 안전)
 *  1) 관리 스프레드시트 생성 + 탭·머리글·기본값
 *  2) 셀프스튜디오 10곳 등록 + 스튜디오별 구글 캘린더 생성 + QR키 발급
 *  3) 실행한 계정을 '관리자'에 등록
 *  4) 시간 트리거 설치
 */

var STUDIO_SEED = [
  ['ST01', '경영대학', '경영관 307호', '카메라(23.1 교체), 공기청정기', '2438'],
  ['ST02', '자연과학대학', '자연과학관 721호', '카메라(23.1 교체), 공기청정기', '0887'],
  ['ST03', '사범대학', '사범대학 본관 314호', 'PTZ 카메라, 공기청정기', '1094'],
  ['ST04', '의과대학', '의과대학 본관 616호', 'AREC 녹화기, PTZ 카메라, 공기청정기', '0590'],
  ['ST05', '인문과학대학', '인문관 101호', '카메라(23.1 교체)', '0770'],
  ['ST06', '경제금융대학', '경제금융관 508호', '일반 카메라, 공기청정기', '1406'],
  ['ST07', '예술체육대학', '예술체육대학 232-1호', 'AREC 녹화기, PTZ 카메라, 공기청정기', '1316'],
  ['ST08', '사회과학대학', '사회과학대 107호', 'PTZ 카메라, 공기청정기', '0840'],
  ['ST09', '융합교육관', '융합교육관 205호', 'AREC 녹화기, PTZ 카메라, 공기청정기', '0830'],
  ['ST10', '공과대학', '공업센터본관 314호(정상진 S/W 스페이스)', 'PTZ 카메라, 공기청정기', '2663'],
];

// 학기 경계: 방학은 직전 학기에 포함(노쇼 누적·보관기간 계산용). 학사일정에 맞게 '학기' 탭에서 고치세요.
var SEMESTER_SEED = [
  ['2026-2학기', '2026-09-01', '2027-02-28'],
  ['2027-1학기', '2027-03-01', '2027-08-31'],
  ['2027-2학기', '2027-09-01', '2028-02-29'],
];

// 날짜 고정 공휴일만 미리 입력. 설·추석·부처님오신날·대체공휴일은 구글 공휴일 캘린더로 자동 반영되며,
// 반영이 안 되면 '공휴일' 탭에 직접 추가하세요. 학교 휴무일(개교기념일 등)도 이 탭에 추가합니다.
var HOLIDAY_SEED = [
  ['2026-12-25', '성탄절'], ['2027-01-01', '신정'], ['2027-03-01', '삼일절'], ['2027-05-05', '어린이날'],
  ['2027-06-06', '현충일'], ['2027-08-15', '광복절'], ['2027-10-03', '개천절'], ['2027-10-09', '한글날'],
  ['2027-12-25', '성탄절'],
];

function setup() {
  var props = PropertiesService.getScriptProperties();
  var ss;
  var id = props.getProperty('SPREADSHEET_ID');
  if (id) {
    ss = SpreadsheetApp.openById(id);
  } else {
    ss = SpreadsheetApp.create('HY FLIP 셀프스튜디오 예약 관리' + (isTestProject_() ? '_테스트' : ''));
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }
  ss.setSpreadsheetTimeZone(TZ);

  Object.keys(HEADERS).forEach(function (name) { ensureSheet(ss, name, HEADERS[name]); });
  var first = ss.getSheetByName('시트1') || ss.getSheetByName('Sheet1');
  if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);
  Db.clearCache();

  seedIfEmpty(SHEETS.CONFIG, CONFIG_KEYS.map(function (d) { return [d[0], d[3], d[4]]; })
    .concat(CONFIG_TEXT.map(function (d) { return [d[0], d[2], d[3]]; })));
  addMissingConfigRows();
  seedIfEmpty(SHEETS.SEMESTER, SEMESTER_SEED);
  seedIfEmpty(SHEETS.HOLIDAY, HOLIDAY_SEED);
  seedIfEmpty(SHEETS.STUDIO, STUDIO_SEED.map(function (s) { return s.concat(['Y', '', '']); }));

  var me = String(Session.getEffectiveUser().getEmail()).toLowerCase();
  if (me && !Db.rows(SHEETS.ADMIN).some(function (r) { return String(r['이메일']).toLowerCase() === me; })) {
    Db.append(SHEETS.ADMIN, { '이메일': me, '성명': 'HY FLIP 공동계정', '비고': 'setup 자동 등록' });
  }

  ensureStudioCalendars();
  installTriggers();

  var url = webAppUrl();
  var editor = scriptEditorUrl_();
  if (editor) setConfigValue_('스크립트 편집기', editor);
  console.log('관리 시트: ' + ss.getUrl());
  console.log('스크립트 편집기: ' + (editor || '(확인 불가)') + '  ← 관리 시트 설정 탭에도 적어 두었습니다');
  console.log('웹앱 주소: ' + (url || '(아직 배포 전 — 배포 후 다시 확인)'));
  return ss.getUrl();
}

/** 이 Apps Script 프로젝트의 편집기 주소 (독립 스크립트라 시트 메뉴에서는 열 수 없음) */
function scriptEditorUrl_() {
  try { return 'https://script.google.com/home/projects/' + ScriptApp.getScriptId() + '/edit'; } catch (e) { return ''; }
}

/** 설정 탭 한 항목의 값 칸만 바꿈(없으면 행 추가) */
function setConfigValue_(key, value) {
  var r = Db.rows(SHEETS.CONFIG).filter(function (x) { return String(x['항목']).trim() === key; })[0];
  if (r) { if (String(r['값']) !== value) Db.update(SHEETS.CONFIG, r._row, { '값': value }); }
  else Db.append(SHEETS.CONFIG, { '항목': key, '값': value, '설명': '' });
}

/**
 * 테스트용 프로젝트인지: StudioTools의 prepareTestCopy가 스크립트 속성 MODE=test를 남깁니다.
 * 테스트 프로젝트는 시트 이름에 '_테스트', 캘린더 이름에 '[테스트]'가 붙어 실제 것과 섞이지 않습니다.
 */
function isTestProject_() {
  return PropertiesService.getScriptProperties().getProperty('MODE') === 'test';
}

function ensureSheet(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var cur = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  if (cur.join('') === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    // 새 버전에서 추가된 열이 있으면 오른쪽 끝에 덧붙임
    headers.forEach(function (h) {
      if (cur.indexOf(h) === -1) { sh.getRange(1, sh.getLastColumn() + 1).setValue(h); cur.push(h); }
    });
  }
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#eceae4');
  // 날짜·시각이 자동 변환되지 않도록 전체를 일반 텍스트로
  sh.getRange(1, 1, sh.getMaxRows(), sh.getLastColumn()).setNumberFormat('@');
  return sh;
}

function seedIfEmpty(name, rows) {
  var sh = Db.sheet(name);
  if (sh.getLastRow() > 1 || !rows.length) return;
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  Db.clearCache();
}

function addMissingConfigRows() {
  var have = {};
  Db.rows(SHEETS.CONFIG).forEach(function (r) { have[r['항목']] = true; });
  CONFIG_KEYS.forEach(function (d) { if (!have[d[0]]) Db.append(SHEETS.CONFIG, { '항목': d[0], '값': d[3], '설명': d[4] }); });
  CONFIG_TEXT.forEach(function (d) { if (!have[d[0]]) Db.append(SHEETS.CONFIG, { '항목': d[0], '값': d[2], '설명': d[3] }); });
}

/** 캘린더ID가 비어 있는 스튜디오에 캘린더를 만들고, QR키가 없으면 발급 */
function ensureStudioCalendars() {
  Db.rows(SHEETS.STUDIO).forEach(function (r) {
    var patch = {};
    var calId = String(r['캘린더ID'] || '');
    if (!calId || !CalendarApp.getCalendarById(calId)) {
      var cal = CalendarApp.createCalendar((isTestProject_() ? '[테스트] ' : '') + 'HY FLIP 셀프스튜디오 ' + r['코드'] + ' ' + r['위치'], {
        timeZone: TZ, summary: r['소속'] + ' / 장비: ' + r['주요장비'] + ' / 내선 ' + r['내선'],
      });
      patch['캘린더ID'] = cal.getId();
      Utilities.sleep(800); // 캘린더 생성 속도 제한 회피
    }
    if (!r['QR키']) patch['QR키'] = Utilities.getUuid().replace(/-/g, '').slice(0, 10);
    if (Object.keys(patch).length) Db.update(SHEETS.STUDIO, r._row, patch);
  });
}

/** 스튜디오 QR을 다시 발급(QR 사진 유출 등). 새 QR을 인쇄해 다시 붙여야 합니다. */
function rotateQrKeys() {
  Db.rows(SHEETS.STUDIO).forEach(function (r) {
    Db.update(SHEETS.STUDIO, r._row, { 'QR키': Utilities.getUuid().replace(/-/g, '').slice(0, 10) });
  });
}

function installTriggers() {
  var ours = ['jobNoShows', 'jobReminders', 'jobStats', 'jobRetention'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (ours.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('jobNoShows').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('jobReminders').timeBased().everyDays(1).atHour(15).inTimezone(TZ).create();
  ScriptApp.newTrigger('jobStats').timeBased().everyDays(1).atHour(2).inTimezone(TZ).create();
  ScriptApp.newTrigger('jobRetention').timeBased().onMonthDay(1).atHour(3).inTimezone(TZ).create();
}

// ===== StudioTools.js =====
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
