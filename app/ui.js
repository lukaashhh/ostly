/* Остаток на продукты — связывает поля, расчёт и экран. */
(function () {
  'use strict';
  var C = window.Calc, S = window.Store;
  function $(id) { return document.getElementById(id); }

  var MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  var MON_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  function plural(n, one, few, many) {
    var a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  }
  function shortDate(d) { return d.getDate() + ' ' + MON_SHORT[d.getMonth()]; }
  function names(list) {
    return list.map(function (b) { return b.name + ' ' + b.day + '-го'; }).join(', ') || 'нет';
  }

  /* Безопасный доступ к localStorage (в частном режиме Safari может быть закрыт) */
  var storage;
  try { storage = window.localStorage; storage.getItem('x'); }
  catch (e) { var mem = {}; storage = { getItem: function (k) { return mem[k] || null; }, setItem: function (k, v) { mem[k] = v; } }; }

  var today = new Date();
  var loaded = S.load(storage, today);
  var state = loaded.state;
  var M = C.formatMoney;

  function showSaveError(ok) {
    $('saveErr').textContent = ok ? '' : 'Не получилось сохранить на телефоне. Числа посчитаны, но после закрытия могут пропасть.';
  }

  /* Заголовок месяца и подписи полоски */
  function renderMonth() {
    var start = C.cycleStart(today), end = C.cycleEnd(today);
    var name = MONTHS[start.getMonth()];
    $('month').textContent = name;
    document.title = 'Ostly · ' + name;
    $('bStart').textContent = shortDate(start);
    $('bEnd').textContent = shortDate(end);
  }

  /* Список счетов на второй странице: отметка «оплачено» и кнопка правки */
  function renderBills() {
    var box = $('bills');
    box.textContent = '';
    if (!state.bills.length) {
      var e = document.createElement('p');
      e.className = 'empty';
      e.textContent = 'Счетов пока нет.';
      box.appendChild(e);
    }
    state.bills.slice().sort(function (a, b) { return a.day - b.day; }).forEach(function (b) {
      var wrap = document.createElement('div');
      wrap.className = 'billrow';
      var row = document.createElement('label');
      row.className = 'chk';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!state.month.paid[b.id];
      cb.addEventListener('change', function () { state.month.paid[b.id] = cb.checked; update(); });
      var nm = document.createElement('span');
      nm.className = 'name';
      nm.textContent = b.name + ' · ' + b.day + '-го';
      var v = document.createElement('b');
      v.className = 'val D';
      v.textContent = M(b.amount);
      row.appendChild(cb); row.appendChild(nm); row.appendChild(v);
      var ed = document.createElement('button');
      ed.type = 'button';
      ed.className = 'icbtn';
      ed.setAttribute('aria-label', 'Изменить: ' + b.name);
      ed.innerHTML = '<svg class="i"><use href="#i-edit"/></svg>';
      ed.addEventListener('click', function () { openBill(b.id); });
      wrap.appendChild(row); wrap.appendChild(ed);
      box.appendChild(wrap);
    });
  }

  /* Окно правки счёта: изменить, удалить (вторым нажатием), добавить */
  var billDlg = $('billDlg'), editingId = null, delArmed = false;
  function openDlg(d) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  function closeDlg(d) { if (d.close) d.close(); else d.removeAttribute('open'); }
  function closeOnBackdrop(d) {
    d.addEventListener('click', function (e) {
      if (e.target !== d || !d.close) return;
      var r = d.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
    });
  }
  function resetDel() { delArmed = false; $('billDel').textContent = 'Удалить счёт'; }
  function openBill(id) {
    var b = null;
    state.bills.forEach(function (x) { if (x.id === id) b = x; });
    editingId = b ? b.id : null;
    $('billTitle').textContent = b ? 'Изменить счёт' : 'Новый счёт';
    $('bName').value = b ? b.name : '';
    $('bAmount').value = b ? String(b.amount) : '';
    $('bDay').value = b ? String(b.day) : '';
    $('billErr').textContent = '';
    $('billDel').hidden = !b;
    resetDel();
    openDlg(billDlg);
    if (!b) $('bName').focus();
  }
  $('addBill').addEventListener('click', function () { openBill(null); });
  $('billClose').addEventListener('click', function () { closeDlg(billDlg); });
  closeOnBackdrop(billDlg);
  $('billForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var r = S.cleanBill($('bName').value, $('bAmount').value, $('bDay').value);
    if (!r.ok) { $('billErr').textContent = r.error; return; }
    if (editingId) {
      state.bills.forEach(function (x) {
        if (x.id === editingId) { x.name = r.bill.name; x.amount = r.bill.amount; x.day = r.bill.day; }
      });
    } else {
      var id = S.newBillId(state.bills);
      state.bills.push({ id: id, name: r.bill.name, amount: r.bill.amount, day: r.bill.day });
      state.month.paid[id] = false;
    }
    closeDlg(billDlg);
    renderBills(); update();
  });
  $('billDel').addEventListener('click', function () {
    if (!delArmed) { delArmed = true; $('billDel').textContent = 'Точно удалить? Нажми ещё раз'; return; }
    state.bills = state.bills.filter(function (x) { return x.id !== editingId; });
    delete state.month.paid[editingId];
    closeDlg(billDlg);
    renderBills(); update();
  });

  /* VoiceOver слышит только итог: текст для него меняется через паузу после ввода */
  var srTimer = 0, srFirst = true;
  function srLater(r) {
    function put() { $('foodSr').textContent = 'На продукты ' + M(r.food); $('selfSr').textContent = 'На себя ' + M(r.self); }
    clearTimeout(srTimer);
    if (srFirst) { srFirst = false; put(); return; }
    srTimer = setTimeout(put, 700);
  }

  /* Пересчёт и вывод */
  function update() {
    var o = {
      sal: state.inputs.sal, par: state.inputs.par, rent: state.inputs.rent, norm: state.inputs.norm,
      bills: state.bills, myb: state.month.myb, dab: state.month.dab, rentPaid: state.month.rentPaid,
      ucArrived: state.month.ucArrived, paid: state.month.paid, today: today
    };
    var r = C.calculate(o);

    var N = function (id, v) { window.Motion.number($(id), v, M); };
    N('food', r.food);
    srLater(r);
    $('fnote').textContent = r.food > 0
      ? (r.fm ? M(r.perDay) + ' в день до 5-го' : M(r.perWeek) + ' в неделю · ' + M(r.perDay) + ' в день')
      : '';
    $('bMid').textContent = 'до зарплаты ' + r.daysToPay + ' ' + plural(r.daysToPay, 'день', 'дня', 'дней');
    $('bFill').style.transform = 'scaleX(' + r.progress.toFixed(3) + ')';

    N('self', r.self);
    N('uc', r.uc);

    var w = $('warn');
    if (r.warn) {
      var short = r.warn.type === 'short';
      $('warnT').textContent = short
        ? 'Не хватает ' + M(r.warn.amount) + ' на аренду и счета'
        : 'Продуктов меньше нормы на ' + M(r.warn.amount);
      $('warnN').textContent = short
        ? 'аренда и счета больше, чем есть денег'
        : 'после аренды и счетов остаётся меньше нормы';
      w.hidden = false;
    } else { w.hidden = true; $('warnT').textContent = ''; $('warnN').textContent = ''; }

    $('incL').firstChild.nodeValue = r.fm ? 'На картах + UC' : 'Доход за месяц';
    $('incN').textContent = r.fm ? (state.month.ucArrived ? 'остатки у тебя и у Даши, UC уже пришёл' : 'остатки у тебя и у Даши + UC') : 'две зарплаты + UC';
    N('inc', r.money);
    N('set', r.setAside);
    $('setN').textContent = r.fm ? 'осталось внести за аренду минус UC' : 'до 19-го, аренда минус UC';
    N('b1', r.billsPre); $('b1n').textContent = names(r.pre);
    N('b2', r.billsPost); $('b2n').textContent = names(r.post);
    $('mode').textContent = r.fm
      ? 'Считаю по остатку на картах.'
      : 'Считаю по зарплатам. Остатки на картах — свайп влево.';

    state.last = { money: r.money, uc: r.uc, food: r.food, self: r.self, mode: r.fm ? 'fact' : 'salary' };
    showSaveError(S.save(storage, state));
    if (SH) renderShifts(); /* сравнение с прошлой выплатой зависит от «Моя зарплата» */
  }

  /* Поля ввода: числа сохраняются при каждом изменении */
  function showNum(x) { return String(Math.round(x * 100) / 100); }
  ['sal', 'par', 'rent', 'norm'].forEach(function (k) {
    var el = $(k);
    el.value = showNum(state.inputs[k]);
    el.addEventListener('input', function () { state.inputs[k] = C.parseMoney(el.value); update(); });
  });
  ['myb', 'dab', 'rentPaid'].forEach(function (k) {
    var el = $(k);
    el.value = state.month[k];
    el.addEventListener('input', function () { state.month[k] = el.value; update(); });
  });
  var uca = $('ucArrived');
  uca.checked = state.month.ucArrived;
  uca.addEventListener('change', function () { state.month.ucArrived = uca.checked; update(); });

  /* Точки страниц */
  var pg = $('pager');
  pg.addEventListener('scroll', function () {
    var i = Math.round(pg.scrollLeft / pg.clientWidth);
    $('d0').className = i === 0 ? 'on' : '';
    $('d1').className = i === 1 ? 'on' : '';
  }, { passive: true });

  /* Палитра и тема (decisions №5, №7). «Как в iPhone» следует настройке телефона. */
  var THEME_BG = { A: { light: '#F4E1DB', dark: '#242423' }, B: { light: '#F9E6D4', dark: '#0D2344' } };
  var darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyTheme() {
    var st = state.settings;
    var scheme = st.theme === 'auto' ? (darkMq && darkMq.matches ? 'dark' : 'light') : st.theme;
    var root = document.documentElement;
    root.setAttribute('data-pal', st.palette);
    root.setAttribute('data-scheme', scheme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_BG[st.palette][scheme]);
    var ti = document.getElementById('touchIcon');
    if (ti) ti.setAttribute('href', 'icons/icon-' + st.palette + '-180.png'); /* иконка при установке — в выбранной палитре */
  }
  if (darkMq) {
    var onMq = function () { if (state.settings.theme === 'auto') applyTheme(); };
    if (darkMq.addEventListener) darkMq.addEventListener('change', onMq); else if (darkMq.addListener) darkMq.addListener(onMq);
  }

  /* Окно настроек */
  var dlg = $('settings');
  ['palette', 'theme'].forEach(function (key) {
    var radios = document.querySelectorAll('input[name="' + key + '"]');
    Array.prototype.forEach.call(radios, function (rb) {
      rb.checked = rb.value === state.settings[key];
      rb.addEventListener('change', function () {
        if (!rb.checked) return;
        state.settings[key] = rb.value;
        applyTheme();
        showSaveError(S.save(storage, state));
      });
    });
  });
  $('openSet').addEventListener('click', function () {
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  });
  $('closeSet').addEventListener('click', function () {
    if (dlg.close) dlg.close(); else dlg.removeAttribute('open');
  });
  /* Нажатие на затемнение вокруг окна закрывает его */
  dlg.addEventListener('click', function (e) {
    if (e.target !== dlg || !dlg.close) return;
    var b = dlg.getBoundingClientRect();
    if (e.clientY < b.top || e.clientY > b.bottom || e.clientX < b.left || e.clientX > b.right) dlg.close();
  });

  /* История месяцев */
  var MONTHS_CAP = MONTHS.map(function (m) { return m.charAt(0).toUpperCase() + m.slice(1); });
  function renderHistory() {
    var box = $('history');
    box.textContent = '';
    if (!state.history.length) {
      var e = document.createElement('p');
      e.className = 'empty';
      e.textContent = 'История появится после 5-го: тогда итог этого месяца уйдёт сюда.';
      box.appendChild(e);
      return;
    }
    state.history.forEach(function (h) {
      var p = String(h.cycle).split('-');
      var title = (MONTHS_CAP[+p[1] - 1] || h.cycle) + ' ' + (p[0] || '');
      var row = document.createElement('div');
      row.className = 'hist';
      var hh = document.createElement('div');
      hh.className = 'hh';
      var t = document.createElement('b'); t.className = 'D'; t.textContent = title;
      var md = document.createElement('span'); md.textContent = h.mode === 'fact' ? 'по остатку на картах' : 'по зарплатам';
      hh.appendChild(t); hh.appendChild(md);
      var dl = document.createElement('dl');
      [['Доход', h.money], ['UC', h.uc], ['Продукты', h.food], ['На себя', h.self]].forEach(function (x) {
        var dt = document.createElement('dt'); dt.textContent = x[0];
        var dd = document.createElement('dd'); dd.className = 'D'; dd.textContent = M(+x[1] || 0);
        var g = document.createElement('div'); g.appendChild(dt); g.appendChild(dd);
        dl.appendChild(g);
      });
      row.appendChild(hh); row.appendChild(dl);
      box.appendChild(row);
    });
  }

  /* Резервная копия: сохранить через «Поделиться» (запасной путь — скачивание) и загрузить */
  function backupMsg(text, bad) {
    var m = $('backupMsg');
    m.textContent = text;
    m.className = bad ? 'msg bad' : 'msg';
  }
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
    backupMsg('Копия сохранена: ' + name);
  }
  $('backupSave').addEventListener('click', function () {
    var now = new Date();
    var name = S.backupName(now);
    var text = S.exportText(state, now);
    var blob = new Blob([text], { type: 'application/json' });
    var file = null;
    try { file = new File([blob], name, { type: 'application/json' }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).then(function () {
        backupMsg('Копия сохранена: ' + name);
      }, function (err) {
        if (err && err.name === 'AbortError') return; /* передумал — ничего не делаем */
        download(blob, name);
      });
    } else {
      download(blob, name);
    }
  });
  var pending = null;
  $('backupLoad').addEventListener('click', function () { $('backupFile').value = ''; $('backupFile').click(); });
  $('backupFile').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var r = S.importText(String(rd.result), new Date());
      if (!r.ok) { pending = null; $('backupAsk').hidden = true; backupMsg(r.error, true); return; }
      pending = r.state;
      backupMsg('');
      $('backupAskT').textContent = 'Заменить текущие данные копией «' + f.name + '»? Сейчас введённое пропадёт.';
      $('backupAsk').hidden = false;
    };
    rd.onerror = function () { backupMsg('Не получилось открыть файл.', true); };
    rd.readAsText(f);
  });
  $('backupNo').addEventListener('click', function () { pending = null; $('backupAsk').hidden = true; });
  $('backupYes').addEventListener('click', function () {
    if (!pending) return;
    if (!S.save(storage, pending)) { backupMsg('Не получилось сохранить на телефоне.', true); return; }
    location.reload();
  });
  $('openSet').addEventListener('click', function () { renderHistory(); });

  /* ---- Будущая зарплата (часть 7, ТЗ docs/spec-shifts.md §6–7, decisions №37–45) ----
     Пилюля «5 дек · £351» в шапке раскрывается в островок. Запрос к n8n — при открытии приложения,
     по «Обновить» и при возврате через 10+ минут. Последний удачный ответ хранится в state.shifts.cache. */
  var SH = window.Shifts, MO = window.Motion;
  var MON_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var MON_IN = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  var shBusy = false, shErr = '', islOpen = false, ctrl = null;
  function ymd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +(p[2] || 1)); }
  function hrs(h) { return String(Math.round(h * 100) / 100).replace('.', ',') + ' ч'; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function dayMon(d) { return d.getDate() + ' ' + MON_GEN[d.getMonth()]; }
  function whenText(iso) {
    var d = new Date(iso), now = new Date();
    var t = (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
    var diff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    return (diff === 0 ? 'сегодня' : diff === 1 ? 'вчера' : shortDate(d)) + ' в ' + t;
  }
  function configured() { return !!(state.shifts.url && state.shifts.token); }
  function next() { return SH.nextPeriod(state.shifts.cache); }

  function pair() { return SH.pairOf(state.shifts.cache); }

  /* Пилюля: итог «на двоих» (spec-pair §5) */
  function renderPill() {
    var p = pair(), pill = $('pill');
    pill.hidden = !configured();
    var pd = p ? ymd(p.payday) : C.cycleEnd(new Date());
    var short = pd.getDate() + ' ' + MON_SHORT[pd.getMonth()];
    if (!$('pillT')._raf) $('pillT').textContent = short + ' · ' + (p ? M(p.total) : '—'); /* не сбивать докрутку */
    pill.setAttribute('aria-label', p ? dayMon(pd) + ' придёт примерно ' + M(p.total) + (p.her ? ' на двоих' : '') + '. Подробнее'
      : 'Зарплата ' + dayMon(pd) + ': данных пока нет. Подробнее');
    pill.setAttribute('aria-expanded', islOpen ? 'true' : 'false');
  }

  /* Карточка одного человека: «ноябрь · ч», бирка разницы, сумма, полоса с прошлой, столбики по дням */
  /* Дни со сменами человека: часы одного дня сложены (№58) */
  function dayList(per, shifts) {
    var days = [];
    shifts.filter(function (x) { return x.month === per.month; }).forEach(function (x) {
      var last = days[days.length - 1];
      if (last && last.date === x.date) { last.hours += x.hours; last.future = last.future && x.future; }
      else days.push({ date: x.date, hours: x.hours, future: x.future });
    });
    return days;
  }
  /* График смен «как Экранное время» (выбор владельца 29.11): все дни месяца на своих местах, пустой день — черта,
     шкала справа, пунктир — среднее за день со сменой, подписи 1·8·15·22·29.
     Нажал или провёл пальцем — над графиком «14 ноября · 2 ч · ≈ £27» (доля «на руки» по часам). */
  function monthChart(per, shifts) {
    var wrap = el('div', 'mc');
    var m = {}, list = dayList(per, shifts);
    list.forEach(function (x) { m[ymd(x.date).getDate()] = x; });
    var mon = ymd(per.month), last = new Date(mon.getFullYear(), mon.getMonth() + 1, 0).getDate();
    var now = new Date(), today = now.getFullYear() === mon.getFullYear() && now.getMonth() === mon.getMonth() ? now.getDate() : 0;
    var max = Math.max(4, Math.ceil(Math.max.apply(null, list.map(function (x) { return x.hours; }).concat([0]))));
    if (max % 2) max++;
    var avg = list.length ? per.hours / list.length : 0;
    var info = el('div', 'mc-i');
    function idle() { info.textContent = list.length ? 'в среднем ' + hrs(avg) + ' в день со сменой' : ''; }
    idle();
    wrap.appendChild(info);
    var chart = el('div', 'mc-c'), plot = el('div', 'mc-p');
    chart.setAttribute('aria-hidden', 'true');
    plot.style.setProperty('--n', last);
    [max, max / 2].forEach(function (g) {
      var l = el('div', 'mc-g'); l.style.bottom = (g / max * 100) + '%'; l.appendChild(el('span', null, hrs(g))); plot.appendChild(l);
    });
    if (list.length) { var av = el('div', 'mc-a'); av.style.bottom = (avg / max * 100) + '%'; plot.appendChild(av); }
    var cols = [];
    for (var d = 1; d <= last; d++) {
      var col = el('div', 'mc-d' + (d === today ? ' today' : '')), i = el('i'), x = m[d];
      if (x) { i.style.height = Math.max(4, x.hours / max * 100) + '%'; if (x.future) i.className = 'p'; }
      else i.className = 'z';
      col.appendChild(i); plot.appendChild(col); cols.push(col);
    }
    chart.appendChild(plot);
    var ax = el('div', 'mc-x'); ax.style.setProperty('--n', last);
    for (d = 1; d <= last; d++) ax.appendChild(el('span', null, (d - 1) % 7 === 0 ? String(d) : ''));
    chart.appendChild(ax);
    wrap.appendChild(chart);
    function pick(e) {
      var r = plot.getBoundingClientRect(), k = Math.floor((e.clientX - r.left) / r.width * last) + 1;
      if (k < 1 || k > last) return;
      var x = m[k];
      cols.forEach(function (c, j) { c.classList.toggle('on', j === k - 1 && !!x); });
      chart.classList.toggle('sel', !!x);
      if (!x) { idle(); return; }
      var money = per.hours > 0 ? per.net * x.hours / per.hours : 0;
      info.textContent = k + ' ' + MON_GEN[mon.getMonth()] + ' · ' + hrs(x.hours) + ' · ≈ ' + M(money) + (x.future ? ' · впереди' : '');
    }
    var down = false;
    /* свой жест: не даём стопке карточек принять движение пальцем по графику за смахивание */
    chart.addEventListener('pointerdown', function (e) { e.stopPropagation(); down = true; if (chart.setPointerCapture) chart.setPointerCapture(e.pointerId); pick(e); });
    chart.addEventListener('pointermove', function (e) { if (down) { e.stopPropagation(); pick(e); } });
    chart.addEventListener('pointerup', function (e) { e.stopPropagation(); down = false; });
    chart.addEventListener('pointercancel', function () { down = false; });
    chart.addEventListener('click', function (e) { e.stopPropagation(); });
    return wrap;
  }
  function personCard(k, per, shifts, prevSal) {
    var c = el('div', 'card paper ' + k);
    c.dataset.k = k;
    var who = k === 'me' ? 'Я' : 'Даша';
    var mon = MON_IN[ymd(per.month).getMonth()];
    var nm = el('div', 'nm');
    nm.appendChild(el('span', 'hrs', mon + ' · ' + hrs(per.hours)));
    var dlt = per.net - prevSal;
    nm.appendChild(el('span', 'tag', prevSal > 0 ? (Math.abs(dlt) < 0.5 ? '= прошлой' : (dlt < 0 ? '−' : '+') + M(Math.abs(dlt))) : ''));
    c.appendChild(nm);
    c.appendChild(el('div', 'sum D', '≈ ' + M(per.net)));
    var srText = who + ': примерно ' + M(per.net) + ', ' + per.count + ' ' + plural(per.count, 'смена', 'смены', 'смен') + ', ' + hrs(per.hours);
    if (prevSal > 0) srText += ', прошлая ' + M(prevSal);
    c.setAttribute('aria-label', srText);
    if (!per.count) { c.appendChild(el('p', 'empty', 'Смен пока нет')); return c; }
    /* Полоса: сплошная — за отработанное, штрих — впереди, черта — прошлая выплата */
    var base = Math.max(prevSal > 0 ? prevSal : 0, per.net) * 1.15 || 1;
    var doneNet = per.earned > 0 ? per.net * per.done.earned / per.earned : 0;
    var bul = el('div', 'bul'), tr = el('div', 'tr'), d = el('div', 'd'), pp = el('div', 'p'), mk = el('div', 'mk');
    bul.setAttribute('aria-hidden', 'true');
    d.style.width = (doneNet / base * 100).toFixed(2) + '%';
    pp.style.width = ((per.net - doneNet) / base * 100).toFixed(2) + '%';
    tr.appendChild(d); tr.appendChild(pp); bul.appendChild(tr);
    var pos = Math.min(prevSal, base) / base * 100;
    mk.style.left = pos.toFixed(2) + '%';
    mk.hidden = !(prevSal > 0);
    if (pos > 70) mk.classList.add('r'); else if (pos < 15) mk.classList.add('l');
    mk.appendChild(el('span', null, 'прошлая ' + M(prevSal)));
    bul.appendChild(mk); c.appendChild(bul);
    /* Столбики: один на день, смены дня сложены (№58, №60), будущие пунктиром */
    c.appendChild(monthChart(per, shifts));
    return c;
  }

  var front = 'me'; /* чья карточка сверху */
  /* Содержимое плашки «на двоих» */
  function renderIsland() {
    var data = state.shifts.cache, p = pair(), today = new Date();
    var st = $('islStatus');
    st.className = 'sh-status' + (shErr ? ' bad' : '');
    st.textContent = shBusy ? 'Обновляю…'
      : shErr ? shErr + (data ? ' Данные от ' + whenText(data.updatedAt) + '.' : '')
      : data ? 'Обновлено ' + whenText(data.updatedAt) + (data.unrecognized ? ' · не распознано: ' + data.unrecognized : '') : 'Данных пока нет. Потяни экран вниз, когда Mac включён.';
    $('islPair').hidden = !p; $('islEarn').hidden = !p;
    if (!p) {
      $('islTitle').textContent = 'Будущая зарплата'; $('islDays').textContent = '';
      $('islSum').textContent = '—'; $('islSumSr').textContent = 'Данных пока нет';
      return;
    }
    var pd = ymd(p.payday);
    var days = Math.max(0, Math.round((pd - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5));
    $('islTitle').textContent = dayMon(pd) + ' придёт';
    $('islDays').textContent = days === 0 ? 'сегодня' : 'через ' + days + ' ' + plural(days, 'день', 'дня', 'дней');
    $('islSum').textContent = '≈ ' + M(p.total);
    $('islSumSr').textContent = 'Примерно ' + M(p.total) + ' на руки' + (p.her ? ' на двоих' : '');
    /* Полоса итога: моё заработанное, Дашино заработанное, впереди */
    function doneOf(x) { return x && x.earned > 0 ? x.net * x.done.earned / x.earned : 0; }
    var dm = doneOf(p.me), dh = doneOf(p.her), ahead = Math.max(0, p.total - dm - dh);
    $('eMe').style.flex = String(dm); $('eHer').style.flex = String(dh); $('eP').style.flex = String(ahead);
    $('eDone').textContent = M(dm + dh); $('eAhead').textContent = M(ahead);
    /* Карточки */
    if (!p.her) front = 'me';
    $('islTabs').hidden = !p.her;
    var stack = $('islStack');
    stack.textContent = '';
    var me = personCard('me', p.me, data.shifts, state.inputs.sal);
    var her = p.her ? personCard('her', p.her, data.her.shifts, state.inputs.par) : null;
    if (her) { (front === 'her' ? me : her).classList.add('back'); stack.appendChild(her); }
    (front === 'her' && her ? her : me).classList.add('front');
    stack.appendChild(me);
    tabsOn(front);
  }
  function tabsOn(k) {
    Array.prototype.forEach.call($('islTabs').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.dataset.k === k); b.setAttribute('aria-pressed', b.dataset.k === k ? 'true' : 'false');
    });
  }
  /* «Накрытие» (№56): задняя карточка выезжает справа и ложится поверх, передняя отступает назад */
  var swapBusy = false;
  function swapCards(to) {
    var st = $('islStack'), f = st.querySelector('.front'), b = st.querySelector('.back');
    if (!f || !b || swapBusy || (to && f.dataset.k === to)) return;
    swapBusy = true; front = b.dataset.k; tabsOn(front);
    function done() { f.classList.replace('front', 'back'); b.classList.replace('back', 'front'); f.style.cssText = ''; b.style.cssText = ''; swapBusy = false; }
    if (MO.reduced() || !f.animate) { done(); return; }
    f.style.transition = 'none'; b.style.transition = 'none'; b.style.zIndex = 3;
    var a1 = b.animate([{ transform: 'translateX(110%) rotate(6deg)' }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.34,1.2,.5,1)' });
    var a2 = f.animate([{ transform: 'none' }, { transform: 'translateY(-8px) scale(.96)', opacity: .9 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
    a1.onfinish = function () { a2.cancel(); done(); };
  }
  Array.prototype.forEach.call($('islTabs').querySelectorAll('button'), function (b) {
    b.addEventListener('click', function () { swapCards(b.dataset.k); });
  });
  (function () {
    var st = $('islStack'), x0 = null, y0 = 0;
    st.addEventListener('pointerdown', function (e) { x0 = e.clientX; y0 = e.clientY; });
    st.addEventListener('pointerup', function (e) {
      if (x0 === null) return;
      var dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) swapCards();
    });
    st.addEventListener('pointercancel', function () { x0 = null; });
    st.addEventListener('click', function (e) { var c = e.target.closest('.card'); if (c && c.classList.contains('back')) swapCards(); });
  })();

  /* Плашка 5-го: «В «Моя зарплата»» / «Вписать обе» (decisions №40, часть 8.4) */
  function renderBanner() {
    var cid = C.cycleId(new Date()), b = SH.bannerFor(state.shifts, cid, new Date()), box = $('payBanner');
    box.hidden = !b;
    if (!b) return;
    var pd = ymd(b.payday), today = new Date();
    var isToday = pd.toDateString() === today.toDateString();
    var mon = 'за ' + MON_IN[ymd(b.month).getMonth()];
    if (b.her) { /* часть 8: одна плашка на двоих, кнопка вписывает обе суммы */
      $('payT').textContent = (isToday ? 'Сегодня зарплаты' : 'Пришли зарплаты') + ': я ≈ ' + M(b.net) + ', Даша ≈ ' + M(b.her.net);
      $('payN').textContent = mon + ' · я ' + hrs(b.hours) + ' · Даша ' + hrs(b.her.hours);
      $('payUse').textContent = 'Вписать обе';
    } else {
      $('payT').textContent = (isToday ? 'Сегодня зарплата' : 'Пришла зарплата') + ' ≈ ' + M(b.net);
      $('payN').textContent = mon + ' · ' + hrs(b.hours);
      $('payUse').textContent = 'В «Моя зарплата»';
    }
  }
  $('payUse').addEventListener('click', function () {
    var b = SH.bannerFor(state.shifts, C.cycleId(new Date()), new Date());
    if (!b) return;
    var ids = [];
    if (b.hours > 0) { state.inputs.sal = Math.round(b.net * 100) / 100; $('sal').value = showNum(state.inputs.sal); ids.push('sal'); }
    if (b.her) { state.inputs.par = Math.round(b.her.net * 100) / 100; $('par').value = showNum(state.inputs.par); ids.push('par'); }
    state.shifts.offered = C.cycleId(new Date());
    update();
    ids.forEach(function (id) {
      var row = $(id).closest('.in');
      row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
    });
  });
  $('payLater').addEventListener('click', function () {
    state.shifts.offered = C.cycleId(new Date());
    showSaveError(S.save(storage, state));
    renderBanner();
  });

  function renderShifts() { renderPill(); renderBanner(); if (islOpen) renderIsland(); if (typeof ptrDone === 'function') ptrDone(); }

  /* Островок: открыть / закрыть */
  function islParts() { return Array.prototype.slice.call($('isl').querySelectorAll('.st')); }
  function islOpts() {
    var fc = $('islStack').querySelector('.front');
    return { pill: $('pill'), src: $('pillV'), isl: $('isl'), dim: $('islDim'), parts: islParts(),
      sum: $('islSum'), to: (pair() || { total: 0 }).total, fmt: function (v) { return pair() ? '≈ ' + M(v) : '—'; },
      bars: fc ? Array.prototype.slice.call(fc.querySelectorAll('.mc-d i:not(.z)')) : [],
      fills: [$('eTr'), fc ? fc.querySelector('.bul .d') : null], marker: fc ? fc.querySelector('.bul .mk') : null };
  }
  function openIsl(kb) {
    if (islOpen) return;
    islOpen = true;
    renderIsland();
    MO.openIsland(islOpts());
    renderPill();
    /* фокус на крестик — только с клавиатуры/VoiceOver; от пальца на iPhone рисовалась рамка */
    if (kb) $('islClose').focus({ preventScroll: true });
    else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  function closeIsl() {
    if (!islOpen) return;
    islOpen = false;
    renderPill();
    var back = $('isl').contains(document.activeElement); /* фокус был внутри (клавиатура) — вернуть на пилюлю */
    MO.closeIsland(islOpts(), function () { if (back) $('pill').focus({ preventScroll: true }); });
  }
  $('pill').addEventListener('click', function (e) { islOpen ? closeIsl() : openIsl(e.detail === 0); }); /* detail 0 — Enter/пробел или VoiceOver */
  $('islClose').addEventListener('click', closeIsl);
  $('islDim').addEventListener('click', closeIsl);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && islOpen) closeIsl(); });

  /* Запрос к n8n */
  function refreshShifts() {
    var sh = state.shifts;
    if (shBusy || !configured()) return;
    var url = SH.requestUrl(sh.url, sh.token);
    if (!url) { shErr = 'Адрес в настройках должен начинаться с https://'; renderShifts(); return; }
    if (navigator.onLine === false) { shErr = SH.errorText({ offline: true }); renderShifts(); return; }
    var before = pair() ? pair().total : null;
    shBusy = true; shErr = ''; renderShifts();
    var timedOut = false;
    ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { timedOut = true; if (ctrl) ctrl.abort(); }, 20000);
    fetch(url, {
      method: 'GET', cache: 'no-store', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined,
      headers: { 'ngrok-skip-browser-warning': '1' } /* иначе бесплатный ngrok отдаёт страницу-предупреждение */
    }).then(function (res) {
      if (!res.ok) throw { status: res.status };
      return res.json().catch(function () { throw { bad: true }; });
    }).then(function (j) {
      var data = SH.normalizeResult(j);
      if (!data) throw { bad: true };
      state.shifts.cache = data;
      showSaveError(S.save(storage, state));
      var now = pair() ? pair().total : null;
      if (now !== null && before !== null && Math.round(now) !== Math.round(before)) {
        MO.count($('pillT'), before, now, function (v) { var p = ymd(pair().payday); return p.getDate() + ' ' + MON_SHORT[p.getMonth()] + ' · ' + M(v); }, 600, 0);
        MO.bump($('pill'), true);
      }
    }).catch(function (e) {
      shErr = SH.errorText(timedOut ? { timeout: true } : (e && (e.status || e.bad)) ? e : { network: true });
    }).then(function () {
      clearTimeout(timer);
      shBusy = false; ctrl = null;
      renderShifts();
    });
  }
  $('islRefresh').addEventListener('click', refreshShifts);

  /* Потянуть экран вниз — обновить смены, сверху крутится значок (decisions №62) */
  var ptr = { el: $('ptr'), y0: null, x0: 0, pull: 0, on: false, active: false, tm: 0 };
  function ptrSet(px, rot) {
    ptr.el.style.transform = 'translate(-50%,' + (px - 70) + 'px)';
    ptr.el.style.opacity = Math.min(1, px / 50);
    ptr.el.querySelector('svg').style.transform = rot ? 'rotate(' + rot + 'deg)' : '';
  }
  function ptrHide(delay) {
    clearTimeout(ptr.tm);
    ptr.tm = setTimeout(function () {
      ptr.el.classList.add('back'); ptr.el.classList.remove('busy'); ptrSet(0, 0); ptr.active = false;
      setTimeout(function () { $('ptrT').textContent = ''; }, 300);
    }, delay || 0);
  }
  /* вызывается после каждой отрисовки: закончилась загрузка — убрать значок или показать ошибку */
  function ptrDone() {
    if (!ptr || !ptr.active || shBusy) return;
    if (shErr) { ptr.el.classList.remove('busy'); $('ptrT').textContent = shErr; ptrHide(3500); }
    else ptrHide(250);
  }
  document.addEventListener('touchstart', function (e) {
    ptr.y0 = null;
    if (e.touches.length !== 1 || ptr.active || islOpen || !configured()) return; /* идёт загрузка — кружок просто покажет её */
    if ((window.scrollY || document.documentElement.scrollTop) > 0 || document.querySelector('dialog[open]')) return;
    ptr.y0 = e.touches[0].clientY; ptr.x0 = e.touches[0].clientX; ptr.on = false; ptr.pull = 0;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (ptr.y0 === null) return;
    var dy = e.touches[0].clientY - ptr.y0, dx = e.touches[0].clientX - ptr.x0;
    if (!ptr.on) {
      if (Math.abs(dx) > dy || dy <= 0) { ptr.y0 = null; return; } /* листают вбок или вверх */
      ptr.on = true; ptr.el.classList.remove('back');
    }
    if (e.cancelable) e.preventDefault();
    ptr.pull = Math.max(0, Math.min(110, dy * 0.55));
    ptrSet(ptr.pull, ptr.pull * 4);
  }, { passive: false });
  document.addEventListener('touchend', function () {
    if (ptr.y0 === null || !ptr.on) { ptr.y0 = null; return; }
    ptr.y0 = null; ptr.on = false;
    ptr.el.classList.add('back');
    if (ptr.pull >= 60) {
      ptr.active = true; ptrSet(64, 0); ptr.el.classList.add('busy');
      refreshShifts();
      ptrDone(); /* если запрос не пошёл (нет сети, неверный адрес) — сразу показать причину */
    } else ptrSet(0, 0);
  });
  document.addEventListener('touchcancel', function () { if (ptr.on) { ptr.el.classList.add('back'); ptrSet(0, 0); } ptr.y0 = null; ptr.on = false; });

  /* Настройки: адрес и ключ */
  (function () {
    var u = $('shUrl'), t = $('shToken');
    u.value = state.shifts.url; t.value = state.shifts.token;
    function saveCfg() {
      state.shifts.url = u.value.trim(); state.shifts.token = t.value.trim();
      shErr = ''; showSaveError(S.save(storage, state)); renderShifts();
    }
    u.addEventListener('input', function () {
      var p = SH.splitUrl(u.value);
      if (p.token) { u.value = p.url; t.value = p.token; } /* вставили ссылку целиком */
      saveCfg();
    });
    t.addEventListener('input', function () {
      var p = SH.splitUrl(t.value);
      if (p.token && /^https?:/.test(t.value.trim())) { u.value = p.url; t.value = p.token; } /* ссылку вставили в «Ключ» */
      saveCfg();
    });
  })();
  /* Закрыли настройки с новым адресом — сразу пробуем загрузить */
  dlg.addEventListener('close', function () { if (configured() && !state.shifts.cache) refreshShifts(); });

  applyTheme();
  renderMonth();
  renderBills();
  update();
  renderShifts();
  refreshShifts();
  document.addEventListener('visibilitychange', function () {
    /* вернулись в приложение спустя 10+ минут — обновляем смены; новый день — проверяем плашку 5-го */
    renderShifts();
    var c = state.shifts.cache;
    if (document.visibilityState === 'visible' && (!c || Date.now() - new Date(c.updatedAt) > 6e5)) refreshShifts();
  });
  window.Motion.intro([$('s0'), $('s1')]);

  /* Работа без интернета и плашка «Есть обновление» (часть 5).
     При открытии файла двойным щелчком (file://) это не нужно и не работает. */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      function offer(w) {
        if (!w || !navigator.serviceWorker.controller) return; /* первая установка — без плашки */
        $('update').hidden = false;
        $('updBtn').onclick = function () { $('updBtn').disabled = true; w.postMessage('update'); };
      }
      if (reg.waiting) offer(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', function () { if (w.state === 'installed') offer(w); });
      });
      /* Проверять обновление каждый раз, когда приложение снова открыли */
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') reg.update().catch(function () {});
      });
    }).catch(function () { /* без сети или в частном режиме — приложение работает и так */ });
  }
  if (!loaded.saved) showSaveError(false);
})();
