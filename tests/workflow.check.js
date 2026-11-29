/* S9 — сценарий n8n (ТЗ §2, §9). Вызывается из tests/shifts.test.js. */
'use strict';
var path = require('path');
var Shifts = require(path.join(__dirname, '..', 'app', 'shifts.js'));
var WF = require(path.join(__dirname, '..', 'tools', 'make-n8n-workflow.js'));

module.exports = function (check, eq, EV, NOW) {
  var TOKEN = 'test_token_000000000000000000';
  var wf = JSON.parse(JSON.stringify(WF.build(TOKEN, 'someone@example.com')));
  function node(name) { return wf.nodes.filter(function (n) { return n.name === name; })[0]; }
  function next(name, out) { return ((wf.connections[name] || {}).main[out] || []).map(function (c) { return c.node; }); }

  check('S9 узлов 8', wf.nodes.length === 8);
  var hook = node('Webhook');
  eq('S9 webhook', [hook.parameters.httpMethod, hook.parameters.path, hook.parameters.responseMode],
    ['GET', 'ostly-shifts', 'responseNode']);
  eq('S9 разрешённые адреса', hook.parameters.options.allowedOrigins, 'https://lukaashhh.github.io,http://localhost:8000');
  eq('S9 цепочка', [next('Webhook', 0), next('Ключ и период', 0), next('Ключ верный?', 0), next('Ключ верный?', 1),
    next('Смены из календаря', 0), next('Смены из календаря', 1), next('Подсчёт', 0)],
  [['Ключ и период'], ['Ключ верный?'], ['Смены из календаря'], ['Ответ: неверный ключ'], ['Подсчёт'],
    ['Ответ: Google недоступен'], ['Ответ']]);
  var cal = node('Смены из календаря');
  check('S9 календарь: заметки не запрашиваются', cal.parameters.options.fields.indexOf('description') < 0);
  check('S9 календарь: ошибка во второй выход', cal.onError === 'continueErrorOutput' && cal.alwaysOutputData === true);
  check('S9 нет учётных данных в файле', !cal.credentials);
  eq('S9 календарь по адресу почты', cal.parameters.calendar, { __rl: true, value: 'someone@example.com', mode: 'id' });
  eq('S9 без адреса — выбор в n8n', WF.build(TOKEN, '').nodes[3].parameters.calendar.mode, 'list');
  eq('S9 коды ответов', [node('Ответ'), node('Ответ: неверный ключ'), node('Ответ: Google недоступен')]
    .map(function (n) { return n.parameters.options.responseCode; }), [200, 401, 502]);

  /* Код Code-нод запускается как в n8n: тело функции с $input */
  function run(name, items) {
    var fn = new Function('$input', node(name).parameters.jsCode);
    return fn({ first: function () { return items[0]; }, all: function () { return items; } });
  }
  eq('S9 неверный ключ', run('Ключ и период', [{ json: { query: { token: 'nope' } } }])[0].json, { ok: false });
  eq('S9 без ключа', run('Ключ и период', [{ json: {} }])[0].json, { ok: false });
  var ok = run('Ключ и период', [{ json: { query: { token: TOKEN } } }])[0].json;
  check('S9 верный ключ даёт период', ok.ok === true && /^\d{4}-\d{2}-01T00:00:00$/.test(ok.timeMin));

  var RealDate = Date;
  global.Date = function (a) { return arguments.length ? new RealDate(a) : new RealDate(NOW); };
  global.Date.prototype = RealDate.prototype; global.Date.now = function () { return NOW.getTime(); };
  var res;
  try { res = run('Подсчёт', EV.map(function (e) { return { json: e }; }))[0].json; }
  finally { global.Date = RealDate; }
  eq('S9 подсчёт как в приложении', res, Shifts.summarizePair(EV, null, { now: NOW, rate: 13.5 }));
  var empty = run('Подсчёт', [{ json: {} }])[0].json; /* alwaysOutputData: пустой элемент, если событий нет */
  eq('S9 нет событий — пустой месяц', empty.shifts.length, 0);

  /* Часть 8: сценарий с календарём Даши (n8n/.calendar-dasha) */
  var wf2 = WF.build(TOKEN, 'me@example.com', 'her@example.com');
  function node2(n) { return wf2.nodes.filter(function (x) { return x.name === n; })[0]; }
  check('P8 узлов 9', wf2.nodes.length === 9);
  var hn = node2('Смены Даши');
  check('P8 Даша: один запрос, ошибка не ломает', hn && hn.executeOnce === true && hn.onError === 'continueRegularOutput' && hn.parameters.calendar.value === 'her@example.com');
  check('P8 Даша: без заметок', hn && hn.parameters.options.fields === WF.FIELDS && WF.FIELDS.indexOf('description') < 0);
  eq('P8 порядок', [wf2.connections['Смены из календаря'].main[0][0].node, wf2.connections['Смены Даши'].main[0][0].node], ['Смены Даши', 'Подсчёт']);
  function run2(meItems, herItems) {
    var fn = new Function('$input', '$', node2('Подсчёт').parameters.jsCode);
    return fn({ all: function () { return herItems; } }, function () { return { all: function () { return meItems; } }; })[0].json;
  }
  var wrap = function (l) { return l.map(function (e) { return { json: e }; }); };
  var r2 = run2(wrap(EV), wrap(EV));
  check('P8 her посчитана', !!r2.her && r2.her.shifts.length === r2.shifts.length);
  var r3 = run2(wrap(EV), [{ json: { error: 'Forbidden' } }]);
  check('P8 ошибка Даши → her: null, моя часть цела', r3.her === null && r3.shifts.length > 0);
};
