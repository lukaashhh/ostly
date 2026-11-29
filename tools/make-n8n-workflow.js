/* Собирает сценарий n8n «Ostly — смены» (ТЗ docs/spec-shifts.md §2).
   Запуск: node tools/make-n8n-workflow.js  →  n8n/ostly-shifts.json
   Код расчёта берётся из app/shifts.js и вставляется в Code-ноды, чтобы приложение и n8n считали одинаково.
   Ключ доступа хранится в n8n/.token (создаётся один раз). ID календаря (адрес Gmail владельца) — в n8n/.calendar.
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

function build(token, calendar) {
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
      position: [880, -160],
      parameters: { jsCode: 'const RATE = ' + RATE + '; // £ в час, если в названии смены нет ставки\n' + lib +
        "const events = $input.all().map(function (i) { return i.json; }).filter(function (e) { return e && e.start; });\n" +
        "return [{ json: Shifts.summarize(events, { now: new Date(), rate: RATE }) }];\n" } },
    respond('b0c1a7e0-0006-4f00-9a00-000000000006', 'Ответ', [1100, -160], 200, '={{ JSON.stringify($json) }}'),
    respond('b0c1a7e0-0007-4f00-9a00-000000000007', 'Ответ: Google недоступен', [880, 40], 502, '{"error":"google"}'),
    respond('b0c1a7e0-0008-4f00-9a00-000000000008', 'Ответ: неверный ключ', [660, 160], 401, '{"error":"token"}')
  ];
  function to(n) { return [{ node: n, type: 'main', index: 0 }]; }
  return {
    id: 'OstlyShifts00001', name: 'Ostly — смены', active: false, settings: { executionOrder: 'v1' },
    nodes: nodes,
    connections: {
      'Webhook': { main: [to('Ключ и период')] },
      'Ключ и период': { main: [to('Ключ верный?')] },
      'Ключ верный?': { main: [to('Смены из календаря'), to('Ответ: неверный ключ')] },
      'Смены из календаря': { main: [to('Подсчёт'), to('Ответ: Google недоступен')] },
      'Подсчёт': { main: [to('Ответ')] }
    }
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
  fs.writeFileSync(out, JSON.stringify(build(t, cal), null, 2) + '\n', { mode: 384 });
  if (!cal) console.log('Внимание: нет n8n/.calendar — календарь нужно будет выбрать в n8n вручную.');
  console.log('Готово: ' + path.relative(ROOT, out) + ' (ключ: ' + t.slice(0, 4) + '…, хранится в n8n/.token)');
}
