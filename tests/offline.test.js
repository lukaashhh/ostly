// Проверка работы без интернета (часть 5). Запуск: node tests/offline.test.js
// 1) каждый файл приложения есть в списке sw.js и наоборот;
// 2) ни один файл не обращается в интернет (шрифты, скрипты, картинки — только свои).
'use strict';
var fs = require('fs');
var path = require('path');
var APP = path.join(__dirname, '..', 'app');

var sw = fs.readFileSync(path.join(APP, 'sw.js'), 'utf8');
var list = JSON.parse(sw.match(/var FILES = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));

function walk(dir, pre) {
  var out = [];
  fs.readdirSync(dir).forEach(function (f) {
    if (f[0] === '.' || f === 'Icon\r') return; /* скрытые и служебная иконка папки Finder */
    var full = path.join(dir, f), rel = pre + f;
    if (fs.statSync(full).isDirectory()) out = out.concat(walk(full, rel + '/'));
    else out.push(rel);
  });
  return out;
}
var NOT_CACHED = ['sw.js', 'fonts/OFL-Oswald.txt', 'fonts/OFL-Manrope.txt'];
var files = walk(APP, '').filter(function (f) { return NOT_CACHED.indexOf(f) < 0; });

var errors = [];
files.forEach(function (f) { if (list.indexOf(f) < 0) errors.push('файла нет в списке sw.js: ' + f); });
list.forEach(function (f) { if (f !== './' && !fs.existsSync(path.join(APP, f))) errors.push('в sw.js указан несуществующий файл: ' + f); });

var EXT = /(https?:)?\/\/(?!www\.w3\.org\/)[a-z0-9.-]+\.[a-z]{2,}/i;
files.concat(['sw.js']).filter(function (f) { return /\.(html|css|js|webmanifest)$/.test(f); }).forEach(function (f) {
  var text = fs.readFileSync(path.join(APP, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '');
  var m = text.match(EXT);
  if (m) errors.push('обращение в интернет в ' + f + ': ' + m[0]);
});

if (errors.length) { errors.forEach(function (e) { console.log('ОШИБКА: ' + e); }); process.exit(1); }
console.log('Без интернета: все ' + files.length + ' файлов в списке sw.js, внешних адресов нет.');
