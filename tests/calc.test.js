/* Автопроверки (ТЗ §6). Запуск: node tests/calc.test.js */
'use strict';
var path = require('path');
var Calc = require(path.join(__dirname, '..', 'app', 'calc.js'));

var passed = 0, failed = 0;
function near(a, b) { return Math.abs(a - b) < 0.005; }
function check(name, ok, info) {
  if (ok) { passed++; }
  else { failed++; console.log('ОШИБКА: ' + name + (info ? ' — ' + info : '')); }
}
function eq(name, got, want) {
  var ok = typeof want === 'number' ? near(got, want) : JSON.stringify(got) === JSON.stringify(want);
  check(name, ok, 'получено ' + JSON.stringify(got) + ', ожидалось ' + JSON.stringify(want));
}

var BILLS = [
  { id: 'phone', name: 'Телефон', amount: 10, day: 5 },
  { id: 'net', name: 'Интернет', amount: 35, day: 9 },
  { id: 'gas', name: 'British Gas', amount: 70, day: 12 },
  { id: 'water', name: 'Вода', amount: 69, day: 20 },
  { id: 'subs', name: 'Подписки', amount: 9, day: 31 }
];
var TODAY = new Date(2026, 10, 28); // 28 ноября 2026
function base(extra) {
  var o = { sal: 720, par: 795, rent: 1300, norm: 212, bills: BILLS,
    myb: '', dab: '', rentPaid: '', ucArrived: false, paid: {}, today: TODAY };
  for (var k in extra) o[k] = extra[k];
  return o;
}

/* T1 — контрольный пример владельца */
var r = Calc.calculate(base({}));
eq('T1 uc', r.uc, 615.09);
eq('T1 money', r.money, 2130.09);
eq('T1 setAside', r.setAside, 684.91);
eq('T1 счета до аренды', r.billsPre, 115);
eq('T1 счета после аренды', r.billsPost, 78);
eq('T1 pool', r.pool, 637.09);
eq('T1 food', r.food, 212);
eq('T1 self', r.self, 425.09);
eq('T1 режим по зарплатам', r.fm, false);
eq('T1 без предупреждения', r.warn, null);
eq('T1 в неделю', r.perWeek, 212 / 4.33);

/* T2 — UC не бывает меньше 0 */
eq('T2 uc', Calc.calculate(base({ sal: 3000, par: 0 })).uc, 0);

/* T3 — по факту, UC не пришёл, первые три счёта оплачены */
var paid3 = { phone: true, net: true, gas: true };
r = Calc.calculate(base({ myb: 500, dab: 300, paid: paid3 }));
eq('T3 режим по факту', r.fm, true);
eq('T3 money', r.money, 1415.09);
eq('T3 счета', r.billsPre + r.billsPost, 78);
eq('T3 pool', r.pool, 37.09);
eq('T3 food', r.food, 37.09);
eq('T3 self', r.self, 0);
eq('T3 предупреждение', r.warn && r.warn.type, 'low');
eq('T3 в день до 5-го', r.perDay, 37.09 / 7);

/* T4 — UC пришёл, аренда внесена */
r = Calc.calculate(base({ myb: 500, dab: 300, paid: paid3, ucArrived: true, rentPaid: 1300 }));
eq('T4 money', r.money, 800);
eq('T4 oweRent', r.oweRent, 0);
eq('T4 pool', r.pool, 722);
eq('T4 food', r.food, 212);
eq('T4 self', r.self, 510);

/* T5 — расходы больше денег */
r = Calc.calculate(base({ myb: 100, dab: 0, ucArrived: true }));
check('T5 pool < 0', r.pool < 0);
eq('T5 food', r.food, 0);
eq('T5 self', r.self, 0);
eq('T5 предупреждение', r.warn && r.warn.type, 'short');

/* T6 — ввод чисел */
eq('T6 «12,5»', Calc.parseMoney('12,5'), 12.5);
eq('T6 «1 300»', Calc.parseMoney('1 300'), 1300);
eq('T6 пусто', Calc.parseMoney(''), 0);
eq('T6 «abc»', Calc.parseMoney('abc'), 0);
eq('T6 «720.50»', Calc.parseMoney('720.50'), 720.5);

/* T7 — месяц начинается 5-го */
eq('T7 3 дек', Calc.cycleId(new Date(2026, 11, 3)), '2026-11');
eq('T7 5 дек', Calc.cycleId(new Date(2026, 11, 5)), '2026-12');
eq('T7 2 янв', Calc.cycleId(new Date(2027, 0, 2)), '2026-12');

/* T8 — дней до зарплаты */
eq('T8 28 ноя', Calc.daysToPay(new Date(2026, 10, 28)), 7);
eq('T8 5 ноя', Calc.daysToPay(new Date(2026, 10, 5)), 30);
eq('T8 4 дек', Calc.daysToPay(new Date(2026, 11, 4)), 1);

/* T9 — формат денег */
eq('T9 1300.4', Calc.formatMoney(1300.4), '£1 300');
eq('T9 −40', Calc.formatMoney(-40), '−£40');
eq('T9 0', Calc.formatMoney(0), '£0');

/* Дополнительно: день 31 и «прошёл ли счёт» */
eq('День 31 в ноябре', Calc.effectiveDay(31, 2026, 10), 30);
eq('28 ноя: газ 12-го прошёл', Calc.isPastInCycle(12, TODAY), true);
eq('28 ноя: подписки 31-го нет', Calc.isPastInCycle(31, TODAY), false);
eq('3 дек: счёт 1-го прошёл', Calc.isPastInCycle(1, new Date(2026, 11, 3)), true);
eq('3 дек: вода 20-го прошла', Calc.isPastInCycle(20, new Date(2026, 11, 3)), true);
eq('6 дек: вода 20-го нет', Calc.isPastInCycle(20, new Date(2026, 11, 6)), false);

/* T10–T11 — хранилище, с заглушкой localStorage */
var Store = require(path.join(__dirname, '..', 'app', 'store.js'));
function fakeStorage(init) {
  var m = {}; for (var k in init) m[k] = init[k];
  return { getItem: function (k) { return k in m ? m[k] : null; },
    setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, _m: m };
}

/* T10 — перенос с прототипа */
var fs10 = fakeStorage({
  sal_in4: JSON.stringify([800, 700, 1350, 250]),
  sal_f3: JSON.stringify({ v: [120, 0, 300], u: true, p: [true, true, false, false, false], mo: TODAY.getMonth() })
});
var L = Store.load(fs10, TODAY);
eq('T10 перенос отмечен', L.migrated, true);
eq('T10 зарплаты', L.state.inputs, { sal: 800, par: 700, rent: 1350, norm: 250 });
eq('T10 остаток у меня', L.state.month.myb, '120');
eq('T10 у Даши пусто', L.state.month.dab, '');
eq('T10 аренда внесена', L.state.month.rentPaid, '300');
eq('T10 UC пришёл', L.state.month.ucArrived, true);
eq('T10 отметки', [L.state.month.paid.phone, L.state.month.paid.net, L.state.month.paid.gas], [true, true, false]);
check('T10 старые ключи на месте', fs10._m.sal_in4 && fs10._m.sal_f3);
check('T10 новый ключ сохранён', !!fs10._m[Store.KEY]);
eq('T10 повторная загрузка без переноса', Store.load(fs10, TODAY).migrated, false);

/* Пустой телефон — значения по умолчанию, отметки по прошедшим дням */
var L0 = Store.load(fakeStorage({}), TODAY);
eq('Новый: зарплаты по умолчанию', L0.state.inputs, { sal: 720, par: 795, rent: 1300, norm: 212 });
eq('Новый: 28 ноя оплачены', [L0.state.month.paid.phone, L0.state.month.paid.water, L0.state.month.paid.subs], [true, true, false]);

/* T11 — смена месяца 5-го */
var s11 = Store.defaults(TODAY);
s11.month.myb = '500'; s11.month.ucArrived = true;
s11.last = { money: 2130.09, uc: 615.09, food: 212, self: 425.09, mode: 'salary' };
var fs11 = fakeStorage({}); fs11.setItem(Store.KEY, JSON.stringify(s11));
var L11 = Store.load(fs11, new Date(2026, 11, 5));
eq('T11 сменился месяц', L11.rolled, true);
eq('T11 история', L11.state.history[0], { cycle: '2026-11', money: 2130.09, uc: 615.09, food: 212, self: 425.09, mode: 'salary' });
eq('T11 факты сброшены', [L11.state.month.cycle, L11.state.month.myb, L11.state.month.ucArrived], ['2026-12', '', false]);
eq('T11 last обнулён', L11.state.last, null);
eq('T11 зарплаты остались', L11.state.inputs.sal, 720);
eq('T11 4 дек — ещё старый месяц', Store.load(fakeStorage({ 'ostatok:v1': JSON.stringify(s11) }), new Date(2026, 11, 4)).rolled, false);

/* Повреждённые данные и запрет записи не роняют приложение */
eq('Мусор в хранилище', Store.load(fakeStorage({ 'ostatok:v1': '{oops' }), TODAY).state.inputs.sal, 720);
var broken = { getItem: function () { throw new Error('no'); }, setItem: function () { throw new Error('no'); } };
var Lb = Store.load(broken, TODAY);
eq('Запись запрещена: saved=false', Lb.saved, false);
eq('Запись запрещена: расчёт по умолчанию', Lb.state.inputs.par, 795);

/* T12 — резервная копия: сохранили и загрузили, данные совпали (часть 3) */
var s12 = Store.load(fakeStorage({}), TODAY).state;
s12.inputs.sal = 999.5; s12.month.myb = '120,5'; s12.settings.palette = 'B';
s12.bills.push({ id: 'b6', name: 'Council tax', amount: 120, day: 1 });
s12.history = [{ cycle: '2026-10', money: 2000, uc: 600, food: 212, self: 300, mode: 'salary' }];
s12.last = { money: 2130.09, uc: 615.09, food: 212, self: 425.09, mode: 'salary' };
var txt12 = Store.exportText(s12, TODAY);
var back12 = Store.importText(txt12, TODAY);
eq('T12 копия читается', back12.ok, true);
eq('T12 данные совпали', back12.state, JSON.parse(JSON.stringify(s12)));
eq('T12 имя файла', Store.backupName(TODAY), 'ostatok-2026-11-28.json');
eq('T12 чужой JSON', Store.importText('{"a":1}', TODAY).ok, false);
eq('T12 не JSON', Store.importText('привет', TODAY).ok, false);
eq('T12 старая копия — новый месяц', Store.importText(txt12, new Date(2026, 11, 6)).state.history.length, 2);

/* T13 — проверка счёта */
eq('T13 нормальный счёт', Store.cleanBill(' Council tax ', '120,50', '1'), { ok: true, bill: { name: 'Council tax', amount: 120.5, day: 1 } });
eq('T13 без названия', Store.cleanBill('', 10, 5).ok, false);
eq('T13 сумма 0', Store.cleanBill('X', '0', 5).ok, false);
eq('T13 день 32', Store.cleanBill('X', 10, 32).ok, false);
eq('T13 новый id не совпадает', Store.newBillId([{ id: 'b6' }, { id: 'b2' }, { id: 'b3' }]), 'b4');

console.log(failed === 0
  ? 'Все ' + passed + ' проверок пройдены.'
  : 'Пройдено ' + passed + ', с ошибками ' + failed + '.');
process.exit(failed === 0 ? 0 : 1);
