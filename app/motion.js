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

  /* ---- Островок будущей зарплаты, уровень «Живо» (decisions №39, ТЗ части 7 §7) ---- */
  var SPRING = 'cubic-bezier(.34,1.3,.5,1)';
  function anim(el, frames, opt) { return el && el.animate ? el.animate(frames, opt) : null; }
  function stop(el) { if (el && el.getAnimations) el.getAnimations().forEach(function (a) { a.cancel(); }); }

  /* Счётчик от from до to за dur мс после delay мс */
  function count(el, from, to, fmt, dur, delay) {
    if (el._raf) cancelAnimationFrame(el._raf);
    clearTimeout(el._tm);
    if (reduced() || !root.requestAnimationFrame) { el.textContent = fmt(to); return; }
    el.textContent = fmt(from);
    el._tm = setTimeout(function () {
      var t0 = null;
      el._raf = requestAnimationFrame(function f(ts) {
        if (t0 === null) t0 = ts;
        var p = Math.min(1, (ts - t0) / dur);
        el.textContent = fmt(from + (to - from) * ease(p));
        if (p < 1) el._raf = requestAnimationFrame(f); else el._raf = 0;
      });
    }, delay || 0);
  }

  /* Прямоугольник пилюли относительно островка: островок «растягивается» из неё */
  function fromRect(isl, src) {
    var a = isl.getBoundingClientRect(), b = src.getBoundingClientRect();
    return 'translate(' + (b.left - a.left) + 'px,' + (b.top - a.top) + 'px) scale(' +
      (b.width / a.width) + ',' + (b.height / a.height) + ')';
  }

  /* o = { pill, src (видимая капсула), isl, dim, parts[], sum, to, fmt, bars:[el], fills:[el,el], marker } */
  function openIsland(o) {
    stop(o.isl); o.parts.forEach(stop);
    o.isl.hidden = false; o.dim.hidden = false;
    void o.dim.offsetWidth;
    o.dim.classList.add('on');
    o.pill.classList.add('open');
    if (reduced()) { o.sum.textContent = o.fmt(o.to); return; }
    anim(o.isl, [{ transform: fromRect(o.isl, o.src), borderRadius: '18px' }, { transform: 'none', borderRadius: '28px' }],
      { duration: 480, easing: SPRING });
    o.parts.forEach(function (p, k) {
      anim(p, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
        { duration: 320, delay: 160 + k * 45, easing: 'ease-out', fill: 'backwards' });
    });
    count(o.sum, 0, o.to, o.fmt, 900, 250);
    if (o.fills[0]) anim(o.fills[0], [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 700, delay: 450, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    if (o.fills[1]) anim(o.fills[1], [{ transform: 'scaleX(0)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 500, delay: 950, easing: 'ease-out', fill: 'backwards' });
    if (o.marker && !o.marker.hidden) anim(o.marker, [{ transform: 'translateY(-14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 400, delay: 1100, easing: SPRING, fill: 'backwards' });
    o.bars.forEach(function (b, k) {
      anim(b, [{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 420, delay: 600 + k * 60, easing: SPRING, fill: 'backwards' });
    });
  }

  function closeIsland(o, done) {
    function end() {
      stop(o.isl); o.parts.forEach(stop);
      o.isl.hidden = true; o.dim.hidden = true;
      o.pill.classList.remove('open');
      if (!reduced()) bump(o.pill, false);
      if (done) done();
    }
    o.dim.classList.remove('on');
    if (reduced() || !o.isl.animate) { end(); return; }
    o.parts.forEach(function (p) { anim(p, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }); });
    var a = anim(o.isl, [{ transform: 'none', borderRadius: '28px' }, { transform: fromRect(o.isl, o.src), borderRadius: '18px' }],
      { duration: 280, easing: 'cubic-bezier(.4,0,.7,.2)', fill: 'forwards' });
    a.onfinish = end; a.oncancel = null;
  }

  /* Пилюля подпрыгивает; shine — пробегает блик (только при новых данных, не по таймеру) */
  function bump(pill, shine) {
    if (reduced()) return;
    pill.classList.remove('bump', 'shine');
    void pill.offsetWidth;
    pill.classList.add('bump');
    if (shine) pill.classList.add('shine');
  }

  root.Motion = { number: number, intro: intro, reduced: reduced,
    count: count, openIsland: openIsland, closeIsland: closeIsland, bump: bump };
})(this);
