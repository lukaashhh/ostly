/* Остаток на продукты — формулы (ТЗ §2, docs/logic.md).
   Без DOM: работает в браузере (window.Calc) и в Node (require). */
(function (root) {
  'use strict';

  var BASE = 528.34 + 920; // стандартная выплата UC + жильё (LHA)
  var TAPER = 0.55;        // 55 пенсов с каждого £1 дохода пары
  var RENTDAY = 19;        // аренда уходит 19-го
  var PAYDAY = 5;          // месяц начинается в день зарплаты
  var DAY = 864e5;

  /* «12,5», «1 300», «£720» → число; пусто и мусор → 0 */
  function parseMoney(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).replace(/[\s £]/g, '').replace(',', '.').replace('−', '-');
    if (s === '' || s === '-' || s === '.') return 0;
    var x = Number(s);
    return isFinite(x) ? x : 0;
  }

  /* 1300.4 → «£1 300» (неразрывный пробел), −40 → «−£40» */
  function formatMoney(x) {
    var r = Math.round(Math.abs(x));
    var s = String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (x < 0 && r > 0 ? '−' : '') + '£' + s;
  }

  function lastDay(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function midnight(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* Начало текущего месяца (5-го) */
  function cycleStart(date) {
    var y = date.getFullYear(), m = date.getMonth();
    if (date.getDate() < PAYDAY) m -= 1;
    return new Date(y, m, PAYDAY);
  }
  function cycleEnd(date) {
    var s = cycleStart(date);
    return new Date(s.getFullYear(), s.getMonth() + 1, PAYDAY);
  }
  /* 3 дек 2026 → «2026-11», 5 дек 2026 → «2026-12» */
  function cycleId(date) {
    var s = cycleStart(date);
    return s.getFullYear() + '-' + pad(s.getMonth() + 1);
  }
  /* Сколько дней до следующего 5-го, минимум 1 */
  function daysToPay(date) {
    return Math.max(1, Math.round((cycleEnd(date) - midnight(date)) / DAY));
  }
  /* Доля прошедшего месяца 0…1 для полоски */
  function cycleProgress(date) {
    var s = cycleStart(date), e = cycleEnd(date);
    return Math.min(1, Math.max(0, (midnight(date) - s) / (e - s)));
  }

  /* День счёта в конкретном месяце: 31 в ноябре → 30 */
  function effectiveDay(day, y, m) {
    return Math.min(Math.max(1, Math.round(day) || 1), lastDay(y, m));
  }
  /* Прошёл ли день счёта в текущем месяце (месяц идёт с 5-го; дни 1–4 — его конец).
     Строго «раньше сегодня», как в прототипе. */
  function isPastInCycle(day, date) {
    function pos(d) { return d >= PAYDAY ? d : d + 31; }
    var s = cycleStart(date);
    var bm = day >= PAYDAY ? s : new Date(s.getFullYear(), s.getMonth() + 1, 1);
    var d = effectiveDay(day, bm.getFullYear(), bm.getMonth());
    return pos(d) < pos(date.getDate());
  }

  function uc(sal, par) { return Math.max(0, BASE - TAPER * (sal + par)); }

  /* Главный расчёт.
     o = { sal, par, rent, norm, bills:[{id,name,amount,day}],
           myb, dab, rentPaid, ucArrived, paid:{id:true}, today:Date } */
  function calculate(o) {
    var sal = parseMoney(o.sal), par = parseMoney(o.par);
    var rent = parseMoney(o.rent), norm = parseMoney(o.norm);
    var today = o.today || new Date();
    var paid = o.paid || {};

    var ucv = uc(sal, par);
    var bal = parseMoney(o.myb) + parseMoney(o.dab);
    var fm = bal > 0; // режим «по факту»
    var incoming = (fm && o.ucArrived) ? 0 : ucv;
    var oweRent = fm ? Math.max(0, rent - parseMoney(o.rentPaid)) : rent;

    var due = (o.bills || []).filter(function (b) { return !(fm && paid[b.id]); });
    var pre = due.filter(function (b) { return b.day < RENTDAY; });
    var post = due.filter(function (b) { return b.day >= RENTDAY; });
    function sum(a) { return a.reduce(function (t, b) { return t + parseMoney(b.amount); }, 0); }
    var billsPre = sum(pre), billsPost = sum(post);

    var money = (fm ? bal : sal + par) + incoming;
    var pool = money - oweRent - billsPre - billsPost;
    var food = Math.max(0, Math.min(norm, pool));
    var self = Math.max(0, pool - food);
    var dd = daysToPay(today);

    var warn = null;
    if (pool < 0) warn = { type: 'short', amount: -pool };
    else if (pool < norm) warn = { type: 'low', amount: norm - pool };

    return {
      uc: ucv, fm: fm, money: money, incoming: incoming, oweRent: oweRent,
      setAside: Math.max(0, oweRent - incoming),
      pre: pre, post: post, billsPre: billsPre, billsPost: billsPost,
      pool: pool, food: food, self: self,
      daysToPay: dd,
      perDay: fm ? food / dd : food / 30,
      perWeek: fm ? null : food / 4.33,
      progress: cycleProgress(today),
      warn: warn
    };
  }

  var Calc = {
    BASE: BASE, TAPER: TAPER, RENTDAY: RENTDAY, PAYDAY: PAYDAY,
    parseMoney: parseMoney, formatMoney: formatMoney,
    cycleStart: cycleStart, cycleEnd: cycleEnd, cycleId: cycleId,
    daysToPay: daysToPay, cycleProgress: cycleProgress,
    effectiveDay: effectiveDay, isPastInCycle: isPastInCycle,
    uc: uc, calculate: calculate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Calc;
  else root.Calc = Calc;
})(this);
