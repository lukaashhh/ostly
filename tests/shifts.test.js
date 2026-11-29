/* Автопроверки части 7 (ТЗ docs/spec-shifts.md §9). Запуск: node tests/shifts.test.js */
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
/* Событие Google Calendar API */
function ev(title, start, end, extra) {
  var e = { id: 'e' + Math.random(), status: 'confirmed', summary: title,
    start: { dateTime: start }, end: { dateTime: end }, description: 'KEY BOX: 1234' };
  for (var k in extra) e[k] = extra[k];
  return e;
}
var NOW = new Date('2026-11-28T12:00:00Z');

/* S1 — разбор названия */
eq('S1 2.5h(13.5)B2B…', Shifts.parseTitle('2.5h(13.5)B2B FLAT 5(0540)/33 Richmond Place /MY GETAWAYS'), { hours: 2.5, rate: 13.5 });
eq('S1 1h_(13.5)', Shifts.parseTitle('1h_(13.5)'), { hours: 1, rate: 13.5 });
eq('S1 3h Flat', Shifts.parseTitle('3h Flat 2'), { hours: 3, rate: null });
eq('S1 14h(14)', Shifts.parseTitle('14h(14)'), { hours: 14, rate: 14 });
eq('S1 запятая', Shifts.parseTitle('2,5h (13,5) x'), { hours: 2.5, rate: 13.5 });
eq('S1 Weekly', Shifts.parseTitle('Weekly'), null);
eq('S1 h(13)', Shifts.parseTitle('h(13)'), null);
eq('S1 25h', Shifts.parseTitle('25h(13.5)'), null);
eq('S1 пусто', Shifts.parseTitle(''), null);
eq('S1 null', Shifts.parseTitle(null), null);
eq('S1 «2 hours» не смена', Shifts.parseTitle('2 hours meeting'), null);

/* S2 — подсчёт смен */
var EV = [
  ev('2.5h(13.5)B2B FLAT 5', '2026-11-27T11:00:00Z', '2026-11-27T13:30:00Z'),
  ev('1h_(13.5)', '2026-11-27T13:40:00Z', '2026-11-27T14:45:00Z'),            // 1 ч 05 мин в календаре
  ev('2h(14)Flat 2', '2026-11-10T09:00:00Z', '2026-11-10T11:00:00Z'),           // ставка из названия
  ev('3h Flat 7', '2026-11-12T09:00:00Z', '2026-11-12T12:00:00Z'),              // ставка запасная
  ev('2.5h(13.5)FLAT 5', '2026-11-29T11:00:00Z', '2026-11-29T13:30:00Z'),       // будущая
  ev('2h(13.5) отменена', '2026-11-20T09:00:00Z', '2026-11-20T11:00:00Z', { status: 'cancelled' }),
  ev('2h(13.5) отклонена', '2026-11-21T09:00:00Z', '2026-11-21T11:00:00Z', { attendees: [{ self: true, responseStatus: 'declined' }] }),
  { summary: '2h(13.5) весь день', start: { date: '2026-11-22' }, end: { date: '2026-11-23' } },
  ev('Weekly', '2026-11-28T09:00:00Z', '2026-11-28T10:00:00Z'),
  ev('Shift 2h at flat', '2026-11-15T09:00:00Z', '2026-11-15T11:00:00Z'),      // похоже на смену — не распознано
  ev('2h(13.5)Dec', '2026-12-03T09:00:00Z', '2026-12-03T11:00:00Z'),
  ev('3h(13.5)Oct', '2026-10-20T09:00:00Z', '2026-10-20T12:00:00Z'),
  ev('1h(13.5)Sep', '2026-09-20T09:00:00Z', '2026-09-20T10:00:00Z')
];
var R = Shifts.summarize(EV, { now: NOW, rate: 13.5 });
var nov = R.shifts.filter(function (x) { return x.month === '2026-11'; });
eq('S2 смен в ноябре', nov.length, 5);
eq('S2 первая по времени', nov[0].date + ' ' + nov[0].start, '2026-11-10 09:00');
eq('S2 ставка из названия', nov[0].rate, 14);
eq('S2 сумма по ставке 14', nov[0].earned, 28);
eq('S2 запасная ставка', nov[1].rate, 13.5);
eq('S2 3h × 13.5', nov[1].earned, 40.5);
var one = nov.filter(function (x) { return x.title === '1h_(13.5)'; })[0];
eq('S2 часы из названия', one.hours, 1);
eq('S2 расхождение со временем', one.mismatch, 1.08);
eq('S2 без расхождения', nov[0].mismatch, null);
eq('S2 будущая', nov[4].future, true);
eq('S2 прошедшая', nov[0].future, false);
eq('S2 время по Лондону', [nov[2].start, nov[2].end], ['11:00', '13:30']);
eq('S2 не распознано', R.unrecognized, 1);
check('S2 нет заметок в ответе', JSON.stringify(R).indexOf('KEY BOX') < 0 && JSON.stringify(R).indexOf('description') < 0);
check('S2 сентябрь не попал', R.shifts.every(function (x) { return x.month !== '2026-09'; }));
eq('S2 длинное название', Shifts.summarize([ev('2h(13.5)' + new Array(300).join('x'), '2026-11-27T11:00:00Z', '2026-11-27T13:00:00Z')], { now: NOW }).shifts[0].title.length, 120);
/* Лондон около полуночи и при смене времени */
var bst = Shifts.summarize([ev('1h(13.5)', '2026-03-31T23:30:00Z', '2026-04-01T00:30:00Z')], { now: new Date('2026-04-02T12:00:00Z') });
eq('S2 летнее время: 00:30 1 апреля', [bst.shifts[0].date, bst.shifts[0].start], ['2026-04-01', '00:30']);
var gmt = Shifts.summarize([ev('1h(13.5)', '2026-10-31T23:30:00Z', '2026-11-01T00:30:00Z')], { now: new Date('2026-11-02T12:00:00Z') });
eq('S2 зимнее время: 23:30 31 октября', [gmt.shifts[0].date, gmt.shifts[0].start], ['2026-10-31', '23:30']);

/* S3 — периоды выплат */
function months(r) { return r.periods.map(function (p) { return p.month + (p.paid ? '*' : ''); }); }
eq('S3 28 ноя: октябрь пришёл 5 ноя, ноябрь, декабрь', months(R), ['2026-10*', '2026-11', '2026-12']);
var p11 = R.periods[1];
eq('S3 ноябрь: выплата', p11.payday, '2026-12-05');
eq('S3 ноябрь: часы', p11.hours, 11);
eq('S3 ноябрь: сумма', p11.earned, 28 + 40.5 + 33.75 + 13.5 + 33.75);
eq('S3 ноябрь: отработано', p11.done, { hours: 8.5, earned: 115.75 });
eq('S3 ноябрь: впереди', p11.planned, { hours: 2.5, earned: 33.75 });
eq('S3 верх ответа = следующая выплата', [R.cycle, R.payday, R.totalEarned], ['2026-11', '2026-12-05', 149.5]);
var D3 = Shifts.summarize(EV, { now: new Date('2026-12-03T12:00:00Z') });
eq('S3 3 дек: ноябрь ещё не пришёл', months(D3), ['2026-10*', '2026-11', '2026-12']);
var D6 = Shifts.summarize(EV, { now: new Date('2026-12-06T12:00:00Z') });
eq('S3 6 дек: ноябрь пришёл', months(D6), ['2026-11*', '2026-12']);
var D5 = Shifts.summarize(EV, { now: new Date('2026-12-05T08:00:00Z') });
eq('S3 5 дек утром: ноябрь — сегодня', months(D5), ['2026-11*', '2026-12']);
var E = Shifts.summarize([], { now: NOW });
eq('S3 пусто: текущий месяц есть всегда', months(E), ['2026-11']);
eq('S3 пусто: ноль', [E.totalEarned, E.periods[0].count], [0, 0]);
eq('S3 range 28 ноя', Shifts.range(NOW), { timeMin: '2026-09-01T00:00:00', timeMax: '2027-01-01T00:00:00' });
eq('S3 range январь', Shifts.range(new Date('2027-01-10T12:00:00Z')), { timeMin: '2026-11-01T00:00:00', timeMax: '2027-03-01T00:00:00' });

/* S4 — на руки (листы владельца) */
eq('S4 июль 921.25', Shifts.net(921.25).net, 905.20);
eq('S4 август 1041.53', Shifts.net(1041.53).net, 1020.67);
eq('S4 октябрь 580.50', Shifts.net(580.50).net, 578.08);
eq('S4 ноль', Shifts.net(0).net, 0);
eq('S4 до порогов не примерно', Shifts.net(1000).approx, false);
eq('S4 выше порогов примерно', Shifts.net(1200).approx, true);
eq('S4 1200', Shifts.net(1200).net, 1200 - 27.2 - 30.5 - 12.16);

/* S5 — проверка ответа */
eq('S5 мусор', Shifts.normalizeResult('abc'), null);
eq('S5 массив', Shifts.normalizeResult([]), null);
eq('S5 без periods', Shifts.normalizeResult({ updatedAt: NOW.toISOString(), shifts: [] }), null);
eq('S5 плохая дата', Shifts.normalizeResult({ updatedAt: 'вчера', periods: [], shifts: [] }), null);
var N = Shifts.normalizeResult(JSON.parse(JSON.stringify(R)));
check('S5 настоящий ответ проходит', !!N && N.periods.length === 3 && N.shifts.length === R.shifts.length);
var dirty = JSON.parse(JSON.stringify(R));
dirty.evil = '<script>'; dirty.shifts.push({ date: 'x', start: '1', end: '2' }); dirty.shifts[0].title = new Array(500).join('я');
dirty.periods.push({ month: 'abc' });
var ND = Shifts.normalizeResult(dirty);
check('S5 лишнее поле отброшено', !('evil' in ND));
eq('S5 плохая смена отброшена', ND.shifts.length, R.shifts.length);
eq('S5 плохой период отброшен', ND.periods.length, 3);
eq('S5 название обрезано', ND.shifts[0].title.length, 120);

/* S6 — хранилище и резервная копия */
var TODAY = new Date(2026, 10, 28);
var d = Store.defaults(TODAY);
eq('S6 по умолчанию', d.shifts, { url: '', token: '', cache: null, offered: '' });
var old = Store.defaults(TODAY); delete old.shifts;
eq('S6 старая запись без shifts', Store.normalize(old, TODAY).shifts, { url: '', token: '', cache: null, offered: '' });
var bad = Store.defaults(TODAY); bad.shifts = { url: 5, token: null, cache: 'x', offered: 'вчера', extra: 1 };
eq('S6 мусор в shifts', Store.normalize(bad, TODAY).shifts, { url: '5', token: '', cache: null, offered: '' });
var full = Store.defaults(TODAY);
full.shifts = { url: 'https://a.example/webhook/ostly-shifts', token: 'abc', cache: R, offered: '2026-11' };
var back = Store.importText(Store.exportText(Store.normalize(full, TODAY), TODAY), TODAY);
check('S6 копия туда-обратно', back.ok && back.state.shifts.token === 'abc' && back.state.shifts.offered === '2026-11'
  && back.state.shifts.cache.periods.length === 3);
var oldCopy = JSON.parse(Store.exportText(Store.defaults(TODAY), TODAY)); delete oldCopy.data.shifts;
var oc = Store.importText(JSON.stringify(oldCopy), TODAY);
check('S6 старая копия без shifts', oc.ok && oc.state.shifts.url === '');

/* S7 — адрес и ключ */
eq('S7 полная ссылка', Shifts.splitUrl(' https://x.ngrok-free.dev/webhook/ostly-shifts?token=AbC123 '),
  { url: 'https://x.ngrok-free.dev/webhook/ostly-shifts', token: 'AbC123' });
eq('S7 без ключа', Shifts.splitUrl('https://x.dev/webhook/a').token, '');
eq('S7 не адрес', Shifts.splitUrl('абв'), { url: 'абв', token: '' });
eq('S7 https', Shifts.requestUrl('https://x.dev/webhook/a', 'k&1'), 'https://x.dev/webhook/a?token=k%261');
eq('S7 http не localhost', Shifts.requestUrl('http://x.dev/webhook/a', 'k'), null);
eq('S7 localhost можно', Shifts.requestUrl('http://localhost:5678/webhook/a', 'k'), 'http://localhost:5678/webhook/a?token=k');
eq('S7 мусор', Shifts.requestUrl('ftp://x', 'k'), null);
eq('S7 ошибка 401', Shifts.errorText({ status: 401 }), 'Неверный ключ. Проверь ключ в настройках.');

/* S8 — плашка 5-го */
var st = { cache: Shifts.normalizeResult(D6), offered: '' };
var b = Shifts.bannerFor(st, '2026-12', new Date(2026, 11, 6));
eq('S8 6 дек: плашка за ноябрь', b && [b.month, b.payday], ['2026-11', '2026-12-05']);
eq('S8 сумма = на руки', b && b.net, D6.periods[0].net);
st.offered = '2026-12';
eq('S8 уже предлагали', Shifts.bannerFor(st, '2026-12', new Date(2026, 11, 6)), null);
eq('S8 28 ноя: октябрьская давно вписана — плашки нет', Shifts.bannerFor({ cache: Shifts.normalizeResult(R), offered: '' }, '2026-11', new Date(2026, 10, 28)), null);
eq('S8 11 дек — последний день', !!Shifts.bannerFor({ cache: Shifts.normalizeResult(D6), offered: '' }, '2026-12', new Date(2026, 11, 11)), true);
eq('S8 12 дек — уже нет', Shifts.bannerFor({ cache: Shifts.normalizeResult(D6), offered: '' }, '2026-12', new Date(2026, 11, 12)), null);
eq('S8 нет кеша', Shifts.bannerFor({ cache: null, offered: '' }, '2026-12', new Date(2026, 11, 6)), null);
eq('S8 следующая выплата', Shifts.nextPeriod(Shifts.normalizeResult(R)).payday, '2026-12-05');

/* S9 — сценарий n8n (появится в шаге 7.2) */
var fs = require('fs');
var WF = path.join(__dirname, '..', 'tools', 'make-n8n-workflow.js');
if (fs.existsSync(WF)) require(path.join(__dirname, 'workflow.check.js'))(check, eq, EV, NOW);

console.log(failed ? 'Пройдено ' + passed + ', ошибок ' + failed : 'Все ' + passed + ' проверок смен пройдены.');
process.exit(failed ? 1 : 0);
