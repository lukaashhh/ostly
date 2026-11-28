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
    document.title = 'Остаток · ' + name;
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

  applyTheme();
  renderMonth();
  renderBills();
  update();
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
