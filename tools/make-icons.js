// Рисует иконки приложения (PNG) без сторонних программ: значок корзины тонкими линиями.
// Запуск: node tools/make-icons.js  → app/icons/icon-{A|B}-{180|192|512}.png
'use strict';
var fs = require('fs');
var path = require('path');
var zlib = require('zlib');

var PALETTES = {
  A: { bg: '#242423', fg: '#EBC3B9' },
  B: { bg: '#0D2344', fg: '#E8803A' }
};
var SIZES = [180, 192, 512];

// Корзина из значков приложения (вид 24×24), отрезками
var SEGS = [
  [3, 10, 21, 10], [21, 10, 19, 20], [19, 20, 5, 20], [5, 20, 3, 10],
  [8, 10, 12, 4], [12, 4, 16, 10],
  [9, 14, 9, 17], [15, 14, 15, 17], [12, 14, 12, 17]
];
var STROKE = 1.7; // толщина в единицах 24×24

function hex(c) { return [1, 3, 5].map(function (i) { return parseInt(c.substr(i, 2), 16); }); }
function distSeg(px, py, s) {
  var ax = s[0], ay = s[1], bx = s[2], by = s[3];
  var dx = bx - ax, dy = by - ay;
  var t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  var x = ax + t * dx - px, y = ay + t * dy - py;
  return Math.sqrt(x * x + y * y);
}

var CRC = (function () {
  var t = [];
  for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { var c = 0xffffffff; for (var i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  var len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  var td = Buffer.concat([Buffer.from(type), data]);
  var crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgb) {
  var raw = Buffer.alloc((w * 3 + 1) * h);
  for (var y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function draw(size, pal) {
  var bg = hex(pal.bg), fg = hex(pal.fg);
  var out = Buffer.alloc(size * size * 3);
  // корзина занимает ~56% ширины и стоит по центру (внутри безопасной зоны маски)
  var scale = size * 0.56 / 18;              // 18 = ширина корзины (3..21)
  var ox = size / 2 - 12 * scale, oy = size / 2 - 12.2 * scale;
  var half = STROKE / 2, SS = 4;
  for (var y = 0; y < size; y++) {
    for (var x = 0; x < size; x++) {
      var cover = 0;
      for (var sy = 0; sy < SS; sy++) for (var sx = 0; sx < SS; sx++) {
        var px = (x + (sx + 0.5) / SS - ox) / scale, py = (y + (sy + 0.5) / SS - oy) / scale;
        var d = 1e9;
        for (var i = 0; i < SEGS.length; i++) { var di = distSeg(px, py, SEGS[i]); if (di < d) d = di; }
        if (d <= half) cover++;
      }
      var a = cover / (SS * SS), o = (y * size + x) * 3;
      for (var c = 0; c < 3; c++) out[o + c] = Math.round(bg[c] * (1 - a) + fg[c] * a);
    }
  }
  return png(size, size, out);
}

var dir = path.join(__dirname, '..', 'app', 'icons');
fs.mkdirSync(dir, { recursive: true });
Object.keys(PALETTES).forEach(function (k) {
  SIZES.forEach(function (s) {
    var f = path.join(dir, 'icon-' + k + '-' + s + '.png');
    fs.writeFileSync(f, draw(s, PALETTES[k]));
    console.log('готово: ' + path.relative(path.join(__dirname, '..'), f));
  });
});
