/* Ostly — смены из Google Календаря (ТЗ docs/spec-shifts.md, decisions №27–46).
   Один и тот же код работает в трёх местах:
   - в n8n (tools/make-n8n-workflow.js вставляет его в Code-ноды) — считает часы и деньги;
   - в приложении (window.Shifts) — проверяет ответ, хранит настройки и кеш, плашка 5-го;
   - в Node для автопроверок (require).
   Без DOM и без обращений в сеть. */
(function (root) {
  'use strict';

  var TZ = 'Europe/London';
  var DEFAULT_RATE = 13.5;   // £ в час до налогов, если в названии нет ставки
  var PAYDAY = 5;            // зарплата 5-го за прошлый календарный месяц
  /* Удержания по расчётным листам (decisions №34). Пороги — в месяц. */
  var PENSION_FROM = 520, PENSION_RATE = 0.04;   // пенсия 4% с части выше £520
  var TAX_FREE = 1047.5, TAX_RATE = 0.2;         // код 1257L: 12 570 / 12
  var NI_FROM = 1048, NI_RATE = 0.08;            // порог NI в месяц
  var MAX_SHIFTS = 300, MAX_TITLE = 120;

  function r2(x) { return Math.round(x * 100) / 100; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function num(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toNum(s) { return Number(String(s).replace(',', '.')); }

  /* «2.5h(13.5)B2B FLAT…» → { hours: 2.5, rate: 13.5 }; «1h_(13.5)» → { hours: 1, rate: 13.5 };
     «3h Flat 2» → { hours: 3, rate: null }; не смена → null */
  var TITLE = /^\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*h(?![a-z])[\s_\-:]*(?:\(\s*£?\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*\))?/i;
  var LOOKS_LIKE = /\d(?:[.,]\d+)?\s*h(?![a-z])/i; /* похоже на смену, но формат не тот */
  function parseTitle(title) {
    var m = TITLE.exec(String(title == null ? '' : title));
    if (!m) return null;
    var h = toNum(m[1]);
    if (!(h > 0 && h <= 24)) return null;
    var rate = m[2] ? toNum(m[2]) : null;
    return { hours: h, rate: rate > 0 ? rate : null };
  }

  /* Дата и время по Лондону, независимо от часового пояса компьютера */
  var fmt = null;
  function london(d) {
    if (!fmt) fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var o = {};
    fmt.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    var hh = o.hour === '24' ? '00' : o.hour;
    return { y: +o.year, m: +o.month, d: +o.day, date: o.year + '-' + o.month + '-' + o.day, time: hh + ':' + o.minute };
  }
  function monthId(y, m) { /* m: 1–12, можно выходить за пределы */
    var t = y * 12 + (m - 1);
    return Math.floor(t / 12) + '-' + pad(((t % 12) + 12) % 12 + 1);
  }
  function shiftMonth(id, k) { var p = id.split('-'); return monthId(+p[0], +p[1] + k); }
  function paydayOf(id) { return shiftMonth(id, 1) + '-' + pad(PAYDAY); }
  /* Начало текущего месяца Ostly (5-е) по Лондону: «2026-11-05» */
  function cycleStartOf(p) {
    return (p.d >= PAYDAY ? monthId(p.y, p.m) : monthId(p.y, p.m - 1)) + '-' + pad(PAYDAY);
  }

  /* Какой период спрашивать у календаря: с 1-го числа позапрошлого месяца до конца следующего.
     Время без пояса: n8n сам считает его по Лондону (GENERIC_TIMEZONE). */
  function range(now) {
    var p = london(now), cur = monthId(p.y, p.m);
    return { timeMin: shiftMonth(cur, -2) + '-01T00:00:00', timeMax: shiftMonth(cur, 2) + '-01T00:00:00' };
  }

  /* Примерно на руки из суммы до налогов за месяц */
  function net(gross) {
    gross = Math.max(0, num(gross));
    var pension = r2(Math.max(0, gross - PENSION_FROM) * PENSION_RATE);
    var tax = r2(Math.max(0, gross - TAX_FREE) * TAX_RATE);
    var ni = r2(Math.max(0, gross - NI_FROM) * NI_RATE);
    return { net: r2(gross - pension - tax - ni), pension: pension, tax: tax, ni: ni, approx: tax > 0 || ni > 0 };
  }

  function declined(ev) {
    return Array.isArray(ev.attendees) && ev.attendees.some(function (a) {
      return a && a.self && a.responseStatus === 'declined';
    });
  }

  /* Главное: события Google → ответ для Ostly (контракт ТЗ §3).
     events — как их отдаёт Google Calendar API (summary, start.dateTime, end.dateTime, status, attendees).
     Заметки (description) не читаются и в ответ не попадают. */
  function summarize(events, opts) {
    opts = opts || {};
    var now = opts.now || new Date();
    var rate0 = opts.rate > 0 ? opts.rate : DEFAULT_RATE;
    var today = london(now), cur = monthId(today.y, today.m), start = cycleStartOf(today);
    var shifts = [], unrecognized = 0;
    (events || []).forEach(function (ev) {
      if (!isObj(ev) || ev.status === 'cancelled' || declined(ev)) return;
      if (!isObj(ev.start) || !isObj(ev.end) || !ev.start.dateTime || !ev.end.dateTime) return; /* на весь день */
      var t = parseTitle(ev.summary);
      if (!t) { if (LOOKS_LIKE.test(String(ev.summary || ''))) unrecognized++; return; }
      var a = new Date(ev.start.dateTime), b = new Date(ev.end.dateTime);
      if (isNaN(a) || isNaN(b)) return;
      var s = london(a), e = london(b);
      var rate = t.rate || rate0;
      var dur = r2((b - a) / 36e5);
      shifts.push({
        date: s.date, start: s.time, end: e.time, month: s.date.slice(0, 7),
        hours: t.hours, rate: rate, earned: r2(t.hours * rate),
        title: String(ev.summary).trim().slice(0, MAX_TITLE),
        future: b > now,
        mismatch: Math.abs(dur - t.hours) > 0.01 ? dur : null
      });
    });
    shifts.sort(function (x, y) { return (x.date + x.start) < (y.date + y.start) ? -1 : 1; });
    shifts = shifts.slice(0, MAX_SHIFTS);
    function has(id) { return shifts.some(function (x) { return x.month === id; }); }

    /* Выплата, пришедшая в начале текущего месяца Ostly (для плашки 5-го), и все будущие */
    var periods = [-2, -1, 0, 1].map(function (k) { return shiftMonth(cur, k); }).filter(function (id) {
      var pd = paydayOf(id);
      if (pd <= today.date) return pd === start && has(id);
      return id === cur || has(id);
    }).map(function (id) {
      var p = { month: id, payday: paydayOf(id), paid: paydayOf(id) <= today.date, hours: 0, earned: 0,
        done: { hours: 0, earned: 0 }, planned: { hours: 0, earned: 0 }, count: 0 };
      shifts.forEach(function (x) {
        if (x.month !== id) return;
        var part = x.future ? p.planned : p.done;
        part.hours = r2(part.hours + x.hours); part.earned = r2(part.earned + x.earned);
        p.hours = r2(p.hours + x.hours); p.earned = r2(p.earned + x.earned); p.count++;
      });
      var n = net(p.earned);
      p.net = n.net; p.approx = n.approx;
      return p;
    });
    var shown = periods.map(function (p) { return p.month; });
    shifts = shifts.filter(function (x) { return shown.indexOf(x.month) >= 0; });

    var next = periods.filter(function (p) { return !p.paid; })[0];
    return {
      v: 1, updatedAt: now.toISOString(), rate: rate0, unrecognized: unrecognized,
      cycle: next.month, payday: next.payday,
      totalHours: next.hours, totalEarned: next.earned, totalNet: next.net,
      periods: periods, shifts: shifts
    };
  }

  /* Часть 8 «на двоих» (docs/spec-pair.md): мой ответ как раньше + her — тот же расчёт по календарю Даши.
     herEvents = null (календарь не подключён или ошибка) → her: null, моя часть не ломается. */
  function summarizePair(meEvents, herEvents, opts) {
    var r = summarize(meEvents, opts);
    var her = null;
    if (Array.isArray(herEvents)) { try { her = summarize(herEvents, opts); delete her.updatedAt; } catch (e) { her = null; } }
    r.her = her;
    return r;
  }

  /* ---- Приложение: проверка ответа, настройки, кеш, плашка ---- */
  var RE_MONTH = /^\d{4}-\d{2}$/, RE_DATE = /^\d{4}-\d{2}-\d{2}$/, RE_TIME = /^\d{2}:\d{2}$/;
  function part(x) { x = isObj(x) ? x : {}; return { hours: num(x.hours), earned: num(x.earned) }; }

  /* Ответ webhook или сохранённый кеш → чистый объект; что-то не так → null */
  function normalizeResult(j, inner) {
    if (inner && isObj(j) && !j.updatedAt) j = Object.assign({}, j, { updatedAt: new Date(0).toISOString() });
    if (!isObj(j) || !Array.isArray(j.periods) || !Array.isArray(j.shifts)) return null;
    if (typeof j.updatedAt !== 'string' || isNaN(new Date(j.updatedAt))) return null;
    var periods = j.periods.filter(function (p) {
      return isObj(p) && RE_MONTH.test(p.month) && RE_DATE.test(p.payday);
    }).slice(0, 4).map(function (p) {
      return { month: p.month, payday: p.payday, paid: !!p.paid, hours: num(p.hours), earned: num(p.earned),
        net: num(p.net), approx: !!p.approx, count: num(p.count), done: part(p.done), planned: part(p.planned) };
    });
    if (!periods.length) return null;
    var shifts = j.shifts.filter(function (x) {
      return isObj(x) && RE_DATE.test(x.date) && RE_TIME.test(x.start) && RE_TIME.test(x.end);
    }).slice(0, MAX_SHIFTS).map(function (x) {
      return { date: x.date, start: x.start, end: x.end, month: RE_MONTH.test(x.month) ? x.month : x.date.slice(0, 7),
        hours: num(x.hours), rate: num(x.rate), earned: num(x.earned),
        title: String(x.title == null ? '' : x.title).slice(0, MAX_TITLE), future: !!x.future,
        mismatch: typeof x.mismatch === 'number' && isFinite(x.mismatch) ? x.mismatch : null };
    });
    var r = { v: 1, updatedAt: new Date(j.updatedAt).toISOString(), rate: num(j.rate) || DEFAULT_RATE,
      unrecognized: Math.max(0, Math.round(num(j.unrecognized))), periods: periods, shifts: shifts };
    if (inner) { delete r.updatedAt; return r; }
    r.her = isObj(j.her) ? normalizeResult(j.her, true) : null; /* старый кеш без Даши читается как her: null */
    return r;
  }

  /* Часть хранилища: { url, token, cache, offered } */
  function normalizeState(s) {
    s = isObj(s) ? s : {};
    return {
      url: String(s.url == null ? '' : s.url).trim().slice(0, 500),
      token: String(s.token == null ? '' : s.token).trim().slice(0, 200),
      cache: normalizeResult(s.cache),
      offered: typeof s.offered === 'string' && RE_MONTH.test(s.offered) ? s.offered : ''
    };
  }

  /* Ближайшая будущая выплата (для пилюли) или null */
  function nextPeriod(data) {
    if (!data) return null;
    return data.periods.filter(function (p) { return !p.paid; })[0] || null;
  }
  /* Итог «на двоих» (spec-pair §2–3): окно — ближайшая будущая моя выплата (5-е);
     Дашина входит, если её выплата в тот же день. Доли — только когда есть оба, в сумме 100. */
  function pairOf(data) {
    var me = nextPeriod(data);
    if (!me) return null;
    var her = data.her ? data.her.periods.filter(function (p) { return !p.paid && p.payday === me.payday; })[0] || null : null;
    var total = r2(me.net + (her ? her.net : 0));
    var shares = null;
    if (her && total > 0) {
      var a = Math.round(me.net / total * 100), b = 100 - a;
      shares = { me: a, her: b };
    }
    return { payday: me.payday, total: total, me: me, her: her, shares: shares,
      earned: r2(me.net * (me.earned > 0 ? me.done.earned / me.earned : 0) + (her && her.earned > 0 ? her.net * her.done.earned / her.earned : 0)) };
  }
  /* Плашка 5-го: выплата, пришедшая в начале месяца Ostly cycleId, если её ещё не предлагали.
     Показывается только неделю после выплаты (5–11-е), чтобы не предлагать давно вписанную зарплату. */
  var BANNER_DAYS = 7;
  function bannerFor(sh, cycleId, today) {
    if (!sh || !sh.cache || sh.offered === cycleId) return null;
    var d = today || new Date();
    var p0 = cycleId.split('-'), last = new Date(+p0[0], +p0[1] - 1, PAYDAY + BANNER_DAYS - 1);
    if (new Date(d.getFullYear(), d.getMonth(), d.getDate()) > last) return null;
    var pd = cycleId + '-' + pad(PAYDAY);
    function paidOf(c) { return c ? c.periods.filter(function (x) { return x.paid && x.payday === pd && x.count; })[0] || null : null; }
    var p = paidOf(sh.cache), h = paidOf(sh.cache.her); /* часть 8: одна плашка на двоих */
    if (!p && !h) return null;
    return { month: (p || h).month, payday: pd, net: p ? p.net : 0, hours: p ? p.hours : 0, approx: p ? p.approx : false,
      her: h ? { net: h.net, hours: h.hours, approx: h.approx } : null };
  }

  /* Вставили полную ссылку с ?token=… — разделяем на адрес и ключ */
  function splitUrl(raw) {
    raw = String(raw == null ? '' : raw).trim();
    try {
      var u = new URL(raw);
      var t = u.searchParams.get('token') || '';
      u.searchParams.delete('token');
      return { url: u.toString(), token: t };
    } catch (e) { return { url: raw, token: '' }; }
  }

  /* Адрес запроса или null, если это не https (кроме localhost для проверок) */
  function requestUrl(url, token) {
    try {
      var u = new URL(String(url).trim());
      var local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
      if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
      u.searchParams.set('token', String(token || ''));
      return u.toString();
    } catch (e) { return null; }
  }

  /* Понятный текст ошибки. f = { offline, timeout, status, bad } */
  function errorText(f) {
    f = f || {};
    if (f.offline) return 'Нет интернета на телефоне.';
    if (f.timeout) return 'Mac не ответил за 20 секунд. Возможно, он спит.';
    if (f.status === 401) return 'Неверный ключ. Проверь ключ в настройках.';
    if (f.status === 404) return 'Сценарий в n8n выключен или адрес неверный.';
    if (f.status === 502) return 'n8n не смог открыть календарь. Подключи Google в n8n заново.';
    if (f.status) return 'Ошибка на стороне n8n (код ' + f.status + ').';
    if (f.bad) return 'Ответ от n8n непонятный. Проверь адрес в настройках.';
    return 'Mac не отвечает: он выключен, спит или не запущен n8n.';
  }

  var Shifts = {
    TZ: TZ, DEFAULT_RATE: DEFAULT_RATE, PAYDAY: PAYDAY,
    parseTitle: parseTitle, london: london, range: range, net: net, paydayOf: paydayOf,
    summarize: summarize, summarizePair: summarizePair, pairOf: pairOf, normalizeResult: normalizeResult, normalizeState: normalizeState,
    nextPeriod: nextPeriod, bannerFor: bannerFor,
    splitUrl: splitUrl, requestUrl: requestUrl, errorText: errorText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Shifts;
  else root.Shifts = Shifts;
})(this);
