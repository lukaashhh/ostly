/* Собирает сценарий n8n «Ostly — смены» (ТЗ docs/spec-shifts.md §2).
   Запуск: node tools/make-n8n-workflow.js  →  n8n/ostly-shifts.json
   Код расчёта берётся из app/shifts.js и вставляется в Code-ноды, чтобы приложение и n8n считали одинаково.
   Ключ доступа хранится в n8n/.token (создаётся один раз). ID календаря (адрес Gmail владельца) — в n8n/.calendar.
   Часть 8: ID календаря Даши — в n8n/.calendar-dasha. Нет файла — сценарий как раньше, в ответе her: null.
   Папка n8n/ в .gitignore — в git не попадает. */
'use strict';
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var ROOT = path.join(__dirname, '..');
var ORIGINS = ['https://lukaashhh.github.io', 'http://localhost:8000']; /* второй — для проверки на Mac */
var RATE = 13.5;                                                         /* запасная ставка, decisions №30, №36 */
var FIELDS = 'nextPageToken,items(id,status,summary,start,end,attendees(self,responseStatus))'; /* без заметок */

function shiftsModule() {
  var src = fs.readFileSync(path.join(ROOT, 'app', 'shifts.js'), 'utf8');
  return 'const Shifts = (function () { var module = { exports: {} };\n' + src + '\nreturn module.exports; })();\n';
}

function build(token, calendar, herCalendar) {
  if (!/^[A-Za-z0-9_-]{24,}$/.test(token)) throw new Error('ключ должен быть из 24+ символов A-Z a-z 0-9 _ -');
  var lib = shiftsModule();
  var originExpr = '={{ ' + JSON.stringify(ORIGINS) + '.includes($(\'Webhook\').first().json.headers.origin) ? ' +
    '$(\'Webhook\').first().json.headers.origin : ' + JSON.stringify(ORIGINS[0]) + ' }}';
  function respond(id, name, pos, code, body) {
    return { id: id, name: name, type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.1, position: pos,
      parameters: { respondWith: 'json', responseBody: body,
        options: { responseCode: code, responseHeaders: { entries: [
          { name: 'Cache-Control', value: 'no-store' },
          { name: 'Access-Control-Allow-Origin', value: originExpr }] } } } };
  }
  var nodes = [
    { id: 'b0c1a7e0-0001-4f00-9a00-000000000001', name: 'Webhook', type: 'n8n-nodes-base.webhook', typeVersion: 2,
      position: [0, 0], webhookId: 'b0c1a7e0-00ff-4f00-9a00-0000000000ff',
      parameters: { httpMethod: 'GET', path: 'ostly-shifts', responseMode: 'responseNode',
        options: { allowedOrigins: ORIGINS.join(',') } } },
    { id: 'b0c1a7e0-0002-4f00-9a00-000000000002', name: 'Ключ и период', type: 'n8n-nodes-base.code', typeVersion: 2,
      position: [220, 0],
      parameters: { jsCode: "const TOKEN = '" + token + "';\n" + lib +
        "const q = $input.first().json.query || {};\n" +
        "if (String(q.token || '') !== TOKEN) return [{ json: { ok: false } }];\n" +
        "return [{ json: Object.assign({ ok: true }, Shifts.range(new Date())) }];\n" } },
    { id: 'b0c1a7e0-0003-4f00-9a00-000000000003', name: 'Ключ верный?', type: 'n8n-nodes-base.if', typeVersion: 2.2,
      position: [440, 0],
      parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [{ id: 'b0c1a7e0-00c1-4f00-9a00-0000000000c1', leftValue: '={{ $json.ok }}', rightValue: '',
          operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' }, options: {} } },
    { id: 'b0c1a7e0-0004-4f00-9a00-000000000004', name: 'Смены из календаря', type: 'n8n-nodes-base.googleCalendar',
      typeVersion: 1.3, position: [660, -100], alwaysOutputData: true, onError: 'continueErrorOutput',
      parameters: { resource: 'event', operation: 'getAll',
        /* n8n 2.x принимает ID календаря только в виде адреса почты; нет адреса — выбрать в n8n вручную */
        calendar: calendar ? { __rl: true, value: calendar, mode: 'id' } : { __rl: true, value: '', mode: 'list' }, returnAll: true,
        timeMin: '={{ $json.timeMin }}', timeMax: '={{ $json.timeMax }}',
        options: { fields: FIELDS, orderBy: 'startTime' } } },
    { id: 'b0c1a7e0-0005-4f00-9a00-000000000005', name: 'Подсчёт', type: 'n8n-nodes-base.code', typeVersion: 2,
      position: herCalendar ? [1100, -160] : [880, -160],
      parameters: { jsCode: 'const RATE = ' + RATE + '; // £ в час, если в названии смены нет ставки\n' + lib +
        "function ev(list) { return list.map(function (i) { return i.json; }).filter(function (e) { return e && e.start; }); }\n" +
        (herCalendar
          ? "const events = ev($('Смены из календаря').all());\n" +
            "const herItems = $input.all();\n" +
            "/* ошибка календаря Даши не ломает ответ: её часть = null (spec-pair §5) */\n" +
            "const her = herItems.some(function (i) { return i.json && i.json.error; }) ? null : ev(herItems);\n"
          : "const events = ev($input.all());\nconst her = null; // календарь Даши не подключён (нет n8n/.calendar-dasha)\n") +
        "return [{ json: Shifts.summarizePair(events, her, { now: new Date(), rate: RATE }) }];\n" } },
    respond('b0c1a7e0-0006-4f00-9a00-000000000006', 'Ответ', herCalendar ? [1320, -160] : [1100, -160], 200, '={{ JSON.stringify($json) }}'),
    respond('b0c1a7e0-0007-4f00-9a00-000000000007', 'Ответ: Google недоступен', [880, 40], 502, '{"error":"google"}'),
    respond('b0c1a7e0-0008-4f00-9a00-000000000008', 'Ответ: неверный ключ', [660, 160], 401, '{"error":"token"}')
  ];
  function to(n) { return [{ node: n, type: 'main', index: 0 }]; }
  var conn = {
    'Webhook': { main: [to('Ключ и период')] },
    'Ключ и период': { main: [to('Ключ верный?')] },
    'Ключ верный?': { main: [to('Смены из календаря'), to('Ответ: неверный ключ')] },
    'Смены из календаря': { main: [to('Подсчёт'), to('Ответ: Google недоступен')] },
    'Подсчёт': { main: [to('Ответ')] }
  };
  if (herCalendar) {
    /* Часть 8: календарь Даши. Один запрос (executeOnce), ошибка уходит в обычный выход и превращается в her: null */
    nodes.push({ id: 'b0c1a7e0-0009-4f00-9a00-000000000009', name: 'Смены Даши', type: 'n8n-nodes-base.googleCalendar',
      typeVersion: 1.3, position: [880, -160], alwaysOutputData: true, executeOnce: true, onError: 'continueRegularOutput',
      parameters: { resource: 'event', operation: 'getAll',
        calendar: { __rl: true, value: herCalendar, mode: 'id' }, returnAll: true,
        timeMin: "={{ $('Ключ и период').first().json.timeMin }}", timeMax: "={{ $('Ключ и период').first().json.timeMax }}",
        options: { fields: FIELDS, orderBy: 'startTime' } } });
    conn['Смены из календаря'].main[0] = to('Смены Даши');
    conn['Смены Даши'] = { main: [to('Подсчёт')] };
  }
  return {
    id: 'OstlyShifts00001', name: 'Ostly — смены', active: false, settings: { executionOrder: 'v1' },
    nodes: nodes, connections: conn
  };
}

function token() {
  var dir = path.join(ROOT, 'n8n'), file = path.join(dir, '.token');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  fs.mkdirSync(dir, { recursive: true });
  var t = crypto.randomBytes(24).toString('base64url');
  fs.writeFileSync(file, t + '\n', { mode: 384 });
  return t;
}

module.exports = { build: build, ORIGINS: ORIGINS, RATE: RATE, FIELDS: FIELDS };

if (require.main === module) {
  var out = path.join(ROOT, 'n8n', 'ostly-shifts.json');
  var t = token();
  var calFile = path.join(ROOT, 'n8n', '.calendar');
  var cal = fs.existsSync(calFile) ? fs.readFileSync(calFile, 'utf8').trim() : '';
  var herFile = path.join(ROOT, 'n8n', '.calendar-dasha');
  var her = fs.existsSync(herFile) ? fs.readFileSync(herFile, 'utf8').trim() : '';
  var wf = build(t, cal, her);
  /* Входы Google в n8n (их ID видны в n8n), чтобы после импорта не выбирать заново: n8n/.credentials.json
     { "me": { "id", "name" }, "her": { "id", "name" } } */
  var credFile = path.join(ROOT, 'n8n', '.credentials.json');
  if (fs.existsSync(credFile)) {
    var cr = JSON.parse(fs.readFileSync(credFile, 'utf8'));
    wf.nodes.forEach(function (n) {
      var c = n.name === 'Смены из календаря' ? cr.me : n.name === 'Смены Даши' ? cr.her : null;
      if (c && c.id) n.credentials = { googleCalendarOAuth2Api: { id: c.id, name: c.name } };
    });
  }
  fs.writeFileSync(out, JSON.stringify(wf, null, 2) + '\n', { mode: 384 });
  console.log(her ? 'Календарь Даши подключён (n8n/.calendar-dasha).' : 'Календаря Даши нет — в ответе her: null.');
  if (!cal) console.log('Внимание: нет n8n/.calendar — календарь нужно будет выбрать в n8n вручную.');
  console.log('Готово: ' + path.relative(ROOT, out) + ' (ключ: ' + t.slice(0, 4) + '…, хранится в n8n/.token)');
}
