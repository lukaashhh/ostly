/* Автопроверки части 8 «на двоих» (docs/spec-pair.md). Запуск: node tests/pair.test.js */
'use strict';
var path = require('path');
var Shifts = require(path.join(__dirname, '..', 'app', 'shifts.js'));
var Store = require(path.join(__dirname, '..', 'app', 'store.js'));

var passed = 0, failed = 0;
function check(name, ok, info) {
  if (ok) passed++;
  else { failed++; console.log('ОШИБКА: ' + name + (info ? ' — ' + info : '')); }
}
function eq(name, got, want) {
  var ok = typeof want === 'number' ? Math.abs(got - want) < 0.005 : JSON.stringify(got) === JSON.stringify(want);
  check(name, ok, 'получено ' + JSON.stringify(got) + ', ожидалось ' + JSON.stringify(want));
}
function ev(title, start, end) {
  return { status: 'confirmed', summary: title, start: { dateTime: start }, end: { dateTime: end }, description: 'не читать' };
}
var NOW = new Date('2026-11-29T12:00:00Z');
/* Мои смены ноября: 10 ч по 13,5 (одна впереди) */
var ME = [ev('4h(13.5)a', '2026-11-03T09:00:00Z', '2026-11-03T13:00:00Z'),
  ev('4h(13.5)b', '2026-11-10T09:00:00Z', '2026-11-10T13:00:00Z'),
  ev('2h(13.5)c', '2026-11-30T09:00:00Z', '2026-11-30T11:00:00Z')];
/* Смены Даши ноября: 30 ч по 14 */
var HER = [];
for (var d = 2; d <= 16; d += 2) HER.push(ev('3h(14)x', '2026-11-' + (d < 10 ? '0' + d : d) + 'T10:00:00Z', '2026-11-' + (d < 10 ? '0' + d : d) + 'T13:00:00Z'));
HER.push(ev('6h(14)y', '2026-11-30T10:00:00Z', '2026-11-30T16:00:00Z'));

/* P1 — оба календаря */
var r = Shifts.summarizePair(ME, HER, { now: NOW });
eq('P1 мой ответ как раньше', r.totalHours, 10);
check('P1 her есть', !!r.her && r.her.totalHours === 30, JSON.stringify(r.her && r.her.totalHours));
check('P1 заметки не попали', JSON.stringify(r).indexOf('не читать') < 0);
var n = Shifts.normalizeResult(JSON.parse(JSON.stringify(r)));
check('P1 normalize сохраняет her', !!n && !!n.her && n.her.periods.length > 0);
var p = Shifts.pairOf(n);
eq('P1 окно — 5 дек', p.payday, '2026-12-05');
eq('P1 итог = моя + Дашина', p.total, Math.round((p.me.net + p.her.net) * 100) / 100);
eq('P1 доли в сумме 100', p.shares.me + p.shares.her, 100);
check('P1 Дашина доля больше', p.shares.her > p.shares.me);
check('P1 уже заработано ≤ итога', p.earned > 0 && p.earned <= p.total);

/* P2 — календарь Даши не подключён или ошибка */
var r2 = Shifts.summarizePair(ME, null, { now: NOW });
eq('P2 her = null', r2.her, null);
var p2 = Shifts.pairOf(Shifts.normalizeResult(JSON.parse(JSON.stringify(r2))));
eq('P2 итог = только моя', p2.total, p2.me.net);
eq('P2 без долей', p2.shares, null);
eq('P2 без Даши', p2.her, null);

/* P3 — у Даши 0 смен */
var p3 = Shifts.pairOf(Shifts.normalizeResult(JSON.parse(JSON.stringify(Shifts.summarizePair(ME, [], { now: NOW })))));
check('P3 Даша с нулём есть', !!p3.her && p3.her.count === 0 && p3.her.net === 0);
eq('P3 доли 100/0', p3.shares, { me: 100, her: 0 });

/* P4 — окно сдвигается: 6 декабря → выплата 5 янв */
var p4 = Shifts.pairOf(Shifts.normalizeResult(JSON.parse(JSON.stringify(Shifts.summarizePair(ME, HER, { now: new Date('2026-12-06T12:00:00Z') })))));
eq('P4 окно — 5 янв', p4.payday, '2027-01-05');

/* P5 — старый кеш (один человек) читается */
var old = Shifts.summarize(ME, { now: NOW });
var st = Shifts.normalizeState({ url: 'https://x.test/w', token: 't', cache: old });
check('P5 старый кеш читается', !!st.cache && st.cache.her === null);
var full = Store.normalize ? Store.normalize({ shifts: { url: 'https://x.test/w', token: 't', cache: r } }, NOW) : null;
if (full) check('P5 хранилище сохраняет her', !!full.shifts.cache && !!full.shifts.cache.her);

/* P6 — мусор вместо her не ломает ответ */
var bad = JSON.parse(JSON.stringify(r)); bad.her = { periods: 'x' };
var nb = Shifts.normalizeResult(bad);
check('P6 мусорный her → null, мой цел', !!nb && nb.her === null && nb.periods.length > 0);

/* P7 — плашка 5-го на двоих (8.4) */
var D = Shifts.normalizeResult(JSON.parse(JSON.stringify(Shifts.summarizePair(ME, HER, { now: new Date('2026-12-06T12:00:00Z') }))));
var bb = Shifts.bannerFor({ cache: D, offered: '' }, '2026-12', new Date(2026, 11, 6));
check('P7 плашка с обеими суммами', !!bb && bb.net > 0 && !!bb.her && bb.her.net > 0, JSON.stringify(bb));
eq('P7 Дашины часы', bb && bb.her.hours, 30);
var D1 = Shifts.normalizeResult(JSON.parse(JSON.stringify(Shifts.summarizePair(ME, null, { now: new Date('2026-12-06T12:00:00Z') }))));
eq('P7 без Даши — her: null', Shifts.bannerFor({ cache: D1, offered: '' }, '2026-12', new Date(2026, 11, 6)).her, null);
var D2 = Shifts.normalizeResult(JSON.parse(JSON.stringify(Shifts.summarizePair([], HER, { now: new Date('2026-12-06T12:00:00Z') }))));
var b2 = Shifts.bannerFor({ cache: D2, offered: '' }, '2026-12', new Date(2026, 11, 6));
check('P7 у меня 0 смен, у Даши есть — плашка только с ней', !!b2 && b2.hours === 0 && !!b2.her);
eq('P7 уже предлагали', Shifts.bannerFor({ cache: D, offered: '2026-12' }, '2026-12', new Date(2026, 11, 6)), null);

console.log(failed ? 'Пройдено ' + passed + ', ошибок ' + failed : 'Все ' + passed + ' проверок «на двоих» пройдены.');
process.exit(failed ? 1 : 0);
