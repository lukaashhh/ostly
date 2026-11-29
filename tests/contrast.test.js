// Проверка контраста цветов всех 4 вариантов (A/B × светлая/тёмная).
// Запуск: node tests/contrast.test.js
// Цвета берутся прямо из app/themes.css. Порог: текст ≥ 4.5, крупные цифры ≥ 3 (ТЗ §5).
'use strict';
var fs = require('fs');
var path = require('path');
var css = fs.readFileSync(path.join(__dirname, '..', 'app', 'themes.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function parseVars(body) {
  var out = {}, re = /--([a-z0-9]+)\s*:\s*([^;]+);/gi, m;
  while ((m = re.exec(body))) out[m[1]] = m[2].trim();
  return out;
}
var blocks = [], bre = /([^{}]+)\{([^}]*)\}/g, bm;
while ((bm = bre.exec(css))) blocks.push({ sel: bm[1].trim(), vars: parseVars(bm[2]) });
function find(sel) {
  var b = blocks.filter(function (x) { return x.sel === sel; })[0];
  if (!b) throw new Error('нет блока ' + sel);
  return b.vars;
}
var base = find(':root');
var themes = {
  'A светлая': base,
  'A тёмная': find(':root[data-pal="A"][data-scheme="dark"]'),
  'B светлая': find(':root[data-pal="B"][data-scheme="light"]'),
  'B тёмная': find(':root[data-pal="B"][data-scheme="dark"]')
};

function rgb(c) {
  c = c.trim();
  var m = /^#([0-9a-f]{6})$/i.exec(c);
  if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), 1];
  m = /^rgba?\(([^)]+)\)$/i.exec(c);
  if (m) { var p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
  throw new Error('не понимаю цвет ' + c);
}
function mix(fg, bg, a) { return [0, 1, 2].map(function (i) { return fg[i] * a + bg[i] * (1 - a); }); }
function lum(c) {
  var v = c.slice(0, 3).map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

// [что, текст, фон, порог, прозрачность текста]
var PAIRS = [
  ['Основной текст на фоне', 'fg', 'bg', 4.5],
  ['Текст в карточке', 'fg', 'card', 4.5],
  ['Мелкие подписи в карточке', 'mute', 'card', 4.5],
  ['Подсказки на фоне', 'mute', 'bg', 4.5],
  ['Цифры в полях ввода', 'fg', 'field', 4.5],
  ['«На продукты»: сумма', 'herofg', 'hero', 3],
  ['«На продукты»: подсказка и даты (85%)', 'herofg', 'hero', 4.5, 0.85],
  ['Плитка 1: подпись (19px жирный = крупный текст)', 't1fg', 't1', 3],
  ['Плитка 1: сумма', 't1fg', 't1', 3],
  ['Плитка 2: подпись (19px жирный = крупный текст)', 't2fg', 't2', 3],
  ['Плитка 2: сумма', 't2fg', 't2', 3],
  ['Значок в строке разбивки', 'icfg', 'icbg', 3],
  ['Предупреждение', 'warn', 'warnbg', 4.5],
  ['Ошибка сохранения на фоне', 'warn', 'bg', 4.5],
  ['Выбранная кнопка в настройках', 'bg', 'fg', 4.5],
  ['Пилюля зарплаты (14px)', 'herofg', 'hero', 4.5],
  ['Островок: мелкий текст (85%)', 'herofg', 'hero', 4.5, 0.85],
  ['Плашка 5-го: текст', 'fg', 'card', 4.5],
  ['Плашка 5-го: пояснение', 'mute', 'card', 4.5],
  /* Часть 8: плашка «на двоих» */
  ['На двоих: итог и подписи', 'fg', 'card', 4.5],
  ['На двоих: «через N дней», «обновлено»', 'mute', 'card', 4.5],
  ['На двоих: ошибка обновления', 'warn', 'card', 4.5],
  ['На двоих: моя карточка, мелкий текст', 'herofg', 'hero', 4.5],
  ['На двоих: карточка Даши, мелкий текст', 'herfg', 'her', 4.5],
  ['Кнопка в настройках', 'fg', 'card', 4.5],
  ['Полоска: заполнено на дорожке', 'barf', 'bartr', 3]
];

var fails = 0, total = 0;
Object.keys(themes).forEach(function (name) {
  var t = Object.assign({}, base, themes[name]);
  console.log('\n' + name);
  PAIRS.forEach(function (p) {
    var bg = rgb(t[p[2]]);
    if (p[2] === 'bartr') bg = mix(bg, rgb(t.hero), bg[3]); // дорожка полупрозрачная поверх карточки
    var fg = rgb(t[p[1]]);
    var fgc = p[4] ? mix(fg, bg, p[4]) : fg;
    var r = ratio(fgc, bg);
    var ok = r >= p[3];
    total++; if (!ok) fails++;
    console.log((ok ? '  ok    ' : '  МАЛО  ') + r.toFixed(2).padStart(5) + ' (нужно ≥' + p[3] + ')  ' + p[0]);
  });
});
console.log('');
if (fails) { console.log('ОШИБКА: контраст ниже нормы в ' + fails + ' из ' + total + ' проверок.'); process.exit(1); }
console.log('Контраст в норме: все ' + total + ' проверок пройдены.');
