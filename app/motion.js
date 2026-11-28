/* Остаток на продукты — анимации (часть 4, decisions №9: средняя сила).
   Анимируются только числа (текст) и transform/opacity в CSS.
   При «Уменьшить движение» в iPhone всё показывается сразу. */
(function (root) {
  'use strict';
  var mq = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reduced() { return !!(mq && mq.matches); }
  var DURATION = 400;
  function ease(t) { return 1 - Math.pow(1 - t, 3); }

  /* «Докрутка» числа: от того, что сейчас на экране, к новому значению.
     При быстром вводе прошлая анимация прерывается и продолжается с текущего места. */
  function number(el, to, fmt) {
    if (el._raf) { cancelAnimationFrame(el._raf); el._raf = 0; }
    var from = typeof el._v === 'number' ? el._v : to;
    el._v = to;
    if (reduced() || from === to || !root.requestAnimationFrame) { el._shown = to; el.textContent = fmt(to); return; }
    var start = null, cur = typeof el._shown === 'number' ? el._shown : from;
    function step(ts) {
      if (start === null) start = ts;
      var t = Math.min(1, (ts - start) / DURATION);
      var v = cur + (to - cur) * ease(t);
      el._shown = v;
      el.textContent = fmt(v);
      if (t < 1) el._raf = requestAnimationFrame(step); else { el._raf = 0; el._shown = to; el.textContent = fmt(to); }
    }
    el._raf = requestAnimationFrame(step);
  }

  /* Карточки появляются по очереди при открытии */
  function intro(containers) {
    if (reduced()) return;
    var doc = root.document;
    containers.forEach(function (c) {
      Array.prototype.forEach.call(c.children, function (ch, i) { ch.style.setProperty('--i', i); });
    });
    doc.documentElement.classList.add('intro');
    setTimeout(function () { doc.documentElement.classList.remove('intro'); }, 1400);
  }

  root.Motion = { number: number, intro: intro, reduced: reduced };
})(this);
