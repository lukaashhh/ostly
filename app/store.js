/* Остаток на продукты — хранилище (ТЗ §3).
   Всё в одном ключе localStorage. Ничего не отправляется наружу. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var Calc = node ? require('./calc.js') : root.Calc;
  var Shifts = node ? require('./shifts.js') : root.Shifts;

  var KEY = 'ostatok:v1';
  var HISTORY_MAX = 36;

  function defaultBills() {
    return [
      { id: 'phone', name: 'Телефон', amount: 10, day: 5 },
      { id: 'net', name: 'Интернет', amount: 35, day: 9 },
      { id: 'gas', name: 'British Gas', amount: 70, day: 12 },
      { id: 'water', name: 'Вода', amount: 69, day: 20 },
      { id: 'subs', name: 'Подписки', amount: 9, day: 31 }
    ];
  }

  function defaultPaid(bills, today) {
    var p = {};
    bills.forEach(function (b) { p[b.id] = Calc.isPastInCycle(b.day, today); });
    return p;
  }

  function freshMonth(bills, today) {
    return { cycle: Calc.cycleId(today), myb: '', dab: '', rentPaid: '',
      ucArrived: false, paid: defaultPaid(bills, today) };
  }

  function defaults(today) {
    var bills = defaultBills();
    return {
      v: 1,
      settings: { palette: 'A', theme: 'auto' },
      inputs: { sal: 720, par: 795, rent: 1300, norm: 212 },
      bills: bills,
      month: freshMonth(bills, today),
      history: [],
      last: null,
      shifts: Shifts.normalizeState(null) /* смены из календаря: адрес, ключ, последний ответ */
    };
  }

  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }
  function str(x) { return x == null ? '' : String(x); }

  /* Дополняет сохранённые данные недостающими полями, чтобы старая или
     повреждённая запись не роняла приложение. */
  function normalize(s, today) {
    var d = defaults(today);
    if (!isObj(s)) return d;
    var out = { v: 1 };
    var st = isObj(s.settings) ? s.settings : {};
    out.settings = {
      palette: st.palette === 'B' ? 'B' : 'A',
      theme: ['auto', 'light', 'dark'].indexOf(st.theme) >= 0 ? st.theme : 'auto'
    };
    var inp = isObj(s.inputs) ? s.inputs : {};
    out.inputs = {
      sal: num(inp.sal, d.inputs.sal), par: num(inp.par, d.inputs.par),
      rent: num(inp.rent, d.inputs.rent), norm: num(inp.norm, d.inputs.norm)
    };
    out.bills = Array.isArray(s.bills) ? s.bills.filter(function (b) {
      return isObj(b) && b.id && typeof b.name === 'string';
    }).map(function (b) {
      return { id: String(b.id), name: b.name, amount: num(b.amount, 0), day: num(b.day, 1) };
    }) : d.bills;
    var m = isObj(s.month) ? s.month : null;
    out.month = m && typeof m.cycle === 'string' ? {
      cycle: m.cycle, myb: str(m.myb), dab: str(m.dab), rentPaid: str(m.rentPaid),
      ucArrived: !!m.ucArrived, paid: isObj(m.paid) ? m.paid : {}
    } : freshMonth(out.bills, today);
    out.history = Array.isArray(s.history) ? s.history.filter(isObj).slice(0, HISTORY_MAX) : [];
    out.last = isObj(s.last) ? s.last : null;
    out.shifts = Shifts.normalizeState(s.shifts);
    return out;
  }

  /* Перенос со старого прототипа (calculator/index.html). Старые ключи не трогаем. */
  function migrate(storage, today) {
    var s = defaults(today), found = false;
    try {
      var a = JSON.parse(storage.getItem('sal_in4'));
      if (Array.isArray(a) && a.length >= 4) {
        s.inputs = { sal: num(a[0], 720), par: num(a[1], 795), rent: num(a[2], 1300), norm: num(a[3], 212) };
        found = true;
      }
    } catch (e) { /* нет или повреждено — берём значения по умолчанию */ }
    try {
      var f = JSON.parse(storage.getItem('sal_f3'));
      if (isObj(f) && f.mo === today.getMonth() && Array.isArray(f.v)) {
        var z = function (x) { return x ? String(x) : ''; };
        s.month.myb = z(f.v[0]); s.month.dab = z(f.v[1]); s.month.rentPaid = z(f.v[2]);
        s.month.ucArrived = !!f.u;
        if (Array.isArray(f.p)) s.bills.forEach(function (b, i) {
          if (typeof f.p[i] === 'boolean') s.month.paid[b.id] = f.p[i];
        });
        found = true;
      }
    } catch (e) { /* то же */ }
    return { state: s, migrated: found };
  }

  /* Новый месяц: итог прошлого уходит в историю, факты сбрасываются. */
  function rollover(s, today) {
    var id = Calc.cycleId(today);
    if (s.month.cycle === id) return false;
    if (s.last) {
      var h = { cycle: s.month.cycle };
      for (var k in s.last) h[k] = s.last[k];
      s.history.unshift(h);
      s.history = s.history.slice(0, HISTORY_MAX);
    }
    s.month = freshMonth(s.bills, today);
    s.last = null;
    return true;
  }

  function save(storage, s) {
    try { storage.setItem(KEY, JSON.stringify(s)); return true; }
    catch (e) { return false; }
  }

  /* Загрузка при открытии. Возвращает { state, migrated, rolled, saved }. */
  function load(storage, today) {
    today = today || new Date();
    var raw = null, state, migrated = false;
    try { raw = storage.getItem(KEY); } catch (e) { raw = null; }
    if (raw) {
      try { state = normalize(JSON.parse(raw), today); }
      catch (e) { state = defaults(today); }
    } else {
      var m = migrate(storage, today);
      state = m.state; migrated = m.migrated;
    }
    var rolled = rollover(state, today);
    var saved = save(storage, state);
    return { state: state, migrated: migrated, rolled: rolled, saved: saved };
  }

  /* ---- Счета (часть 3) ---- */
  /* Проверяет и чистит счёт. Возвращает { ok, bill } или { ok:false, error }. */
  function cleanBill(name, amount, day) {
    name = String(name == null ? '' : name).trim().slice(0, 40);
    var a = typeof amount === 'number' ? amount : Calc.parseMoney(amount);
    var d = Math.round(typeof day === 'number' ? day : Calc.parseMoney(day));
    if (!name) return { ok: false, error: 'Напиши название счёта.' };
    if (!(a > 0)) return { ok: false, error: 'Сумма должна быть больше нуля.' };
    if (!(d >= 1 && d <= 31)) return { ok: false, error: 'День — число от 1 до 31.' };
    return { ok: true, bill: { name: name, amount: Math.round(a * 100) / 100, day: d } };
  }
  function newBillId(bills) {
    var n = bills.length + 1, id;
    do { id = 'b' + n++; } while (bills.some(function (b) { return b.id === id; }));
    return id;
  }

  /* ---- Резервная копия (часть 3) ---- */
  var BACKUP_APP = 'ostatok'; /* внутренняя метка файла копии, не менять: старые копии перестанут читаться */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function backupName(date) {
    return 'ostly-' + date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + '.json';
  }
  function exportText(s, date) {
    return JSON.stringify({ app: BACKUP_APP, v: 1, saved: date.toISOString(), data: s }, null, 1);
  }
  /* Разбирает файл копии. Возвращает { ok, state } или { ok:false, error }. */
  function importText(text, today) {
    var j;
    try { j = JSON.parse(text); } catch (e) { return { ok: false, error: 'Это не файл резервной копии: не получилось прочитать.' }; }
    var d = isObj(j) && j.app === BACKUP_APP && isObj(j.data) ? j.data : null;
    if (!d || d.v !== 1 || !isObj(d.inputs) || !Array.isArray(d.bills)) {
      return { ok: false, error: 'Это не резервная копия Ostly или файл повреждён.' };
    }
    var st = normalize(d, today);
    rollover(st, today);
    return { ok: true, state: st };
  }

  var Store = { KEY: KEY, HISTORY_MAX: HISTORY_MAX, defaults: defaults, defaultBills: defaultBills,
    normalize: normalize, migrate: migrate, rollover: rollover, load: load, save: save,
    cleanBill: cleanBill, newBillId: newBillId, backupName: backupName, exportText: exportText, importText: importText };
  if (typeof module !== 'undefined' && module.exports) module.exports = Store;
  else root.Store = Store;
})(this);
