/**
 * Голосовой ввод протокола УЗИ брюшной полости для страницы приёма МИС (dm-start-seeing.html).
 * Кнопка записывает диктовку, отправляет её в API и вписывает значения в ячейки открытого протокола.
 * Протокол НЕ сохраняется: врач проверяет поля и нажимает «Сохранить» сам.
 *
 *   <div id="voice"></div>
 *   <script src="https://<сервер API>/voice/mydoc-voice.js"></script>
 *   <script>
 *     MyDocVoice.init({ mount: '#voice', getToken: () => fetch('/ваш-адрес-токена').then((r) => r.json()).then((d) => d.token) });
 *   </script>
 *
 * Описание: docs/VOICE_API.md.
 */
(function (window, document) {
  'use strict';

  var script = document.currentScript;
  var SERVER = script ? new URL(script.src).origin : '';
  var REVIEW = '#fff3cd';
  var FILLED = '#e3f4e8';

  var CSS =
    ':host{all:initial;display:block;font:14px/1.45 system-ui,"Segoe UI",sans-serif;color:#1d2b45}' +
    '.box{border:1px solid #cfdaf0;border-radius:10px;padding:12px;background:#f7faff}' +
    '.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}' +
    'button{font:inherit;font-weight:600;border:0;border-radius:8px;padding:9px 14px;cursor:pointer;background:#2457e6;color:#fff}' +
    'button.alt{background:#e3eafb;color:#2457e6}button.stop{background:#c9302c}button:focus-visible{outline:3px solid #9bb6ff}' +
    'button[hidden]{display:none}.status{flex:1;min-width:160px}.err{color:#a4231f}' +
    'h4{margin:12px 0 4px;font-size:13px}ul{margin:0;padding-left:18px}li{margin:2px 0}.warn{background:#fff3cd;border-radius:6px;padding:2px 8px 8px;margin-top:10px}' +
    'details{margin-top:10px}summary{cursor:pointer;font-weight:600;font-size:13px}p{margin:4px 0;white-space:pre-wrap}';

  function norm(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[\s.:]+/g, ' ').trim();
  }

  function cellAt(body, r, c) {
    return body.querySelector('td[data-r="' + r + '"][data-c="' + c + '"]');
  }

  /**
   * Ячейка МИС для значения. Адрес проверяется по коду измерения или подписи строки: если бланк в МИС
   * изменили (добавили строку), значение не попадёт в чужую ячейку, а вернётся в список невставленных.
   */
  function findCell(root, item) {
    var t = item.target;
    var body = root.querySelector('.elementbody[data-elmid="' + t.element + '"]');
    if (t.row === null) return body ? body.querySelector('select') : null;
    if (t.devconst) {
      var byConst = root.querySelectorAll('td[data-td_devconst="' + t.devconst + '"]');
      return byConst.length === 1 ? byConst[0] : null;
    }
    if (!body) return null;
    var names = [norm(item.label), norm(item.section)];
    var fits = function (r) {
      var head = cellAt(body, r, 0);
      return head && names.indexOf(norm(head.textContent)) >= 0;
    };
    if (fits(t.row)) return cellAt(body, t.row, t.col);
    var rows = Array.prototype.map.call(body.querySelectorAll('td[data-c="0"]'), function (td) { return td.dataset.r; }).filter(fits);
    return rows.length === 1 ? cellAt(body, rows[0], t.col) : null;
  }

  /** Вписывает cells из ответа API в страницу. Возвращает, что вставлено, что нет, и функцию отмены. */
  function fill(result, root) {
    root = root || document;
    var undo = [];
    var inserted = [];
    var failed = [];
    result.cells.forEach(function (item) {
      var el = findCell(root, item);
      if (!el) return failed.push(item);
      var color = el.style.backgroundColor;
      if (el.tagName === 'SELECT') {
        var before = el.value;
        var option = Array.prototype.find.call(el.options, function (o) { return norm(o.text) === norm(item.text); });
        var added = null;
        if (!option) el.add((option = added = new Option(item.text, item.text)));
        el.value = option.value;
        undo.push(function () {
          el.value = before;
          if (added) added.remove();
          el.style.backgroundColor = color;
          el.dispatchEvent(new Event('change', { bubbles: true }));
        });
        // select2 в МИС обновляет подпись по событию change.
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        var nodes = Array.prototype.slice.call(el.childNodes);
        el.textContent = item.text;
        undo.push(function () {
          el.replaceChildren.apply(el, nodes);
          el.style.backgroundColor = color;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        });
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      el.style.backgroundColor = item.review ? REVIEW : FILLED;
      // Врач исправил ячейку сам — отметка больше не нужна.
      var clear = function () { el.style.backgroundColor = color; };
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', clear, { once: true });
      undo.push(function () { el.removeEventListener('input', clear); el.removeEventListener('change', clear); });
      inserted.push(item);
    });
    return { inserted: inserted, failed: failed, undo: function () { undo.reverse().forEach(function (f) { f(); }); undo = []; } };
  }

  function init(opts) {
    var mount = typeof opts.mount === 'string' ? document.querySelector(opts.mount) : opts.mount;
    if (!mount) throw new Error('MyDocVoice: не найден элемент mount');
    if (typeof opts.getToken !== 'function') throw new Error('MyDocVoice: нужна функция getToken');
    var server = (opts.server || SERVER).replace(/\/$/, '');
    var ui = mount.attachShadow({ mode: 'open' });
    var token = null;
    var recorder = null;
    var stream = null;
    var timer = null;
    var recording = null; // последняя запись: при сбое её можно отправить ещё раз
    var last = null;

    function el(tag, props, children) {
      var e = Object.assign(document.createElement(tag), props || {});
      (children || []).forEach(function (c) { e.append(c); });
      return e;
    }
    var start = el('button', { type: 'button', textContent: 'Надиктовать протокол', onclick: record });
    var stop = el('button', { type: 'button', className: 'stop', textContent: 'Готово', hidden: true, onclick: function () { finish(true); } });
    var cancel = el('button', { type: 'button', className: 'alt', textContent: 'Отмена', hidden: true, onclick: function () { finish(false); } });
    var retry = el('button', { type: 'button', className: 'alt', textContent: 'Отправить ещё раз', hidden: true, onclick: send });
    var revert = el('button', { type: 'button', className: 'alt', textContent: 'Отменить вставку', hidden: true, onclick: function () {
      last.undo();
      revert.hidden = true;
      report.replaceChildren();
      say('Вставка отменена, прежние значения возвращены.');
    } });
    var status = el('div', { className: 'status' });
    status.setAttribute('role', 'status');
    var report = el('div');
    ui.append(el('style', { textContent: CSS }), el('div', { className: 'box' }, [el('div', { className: 'row' }, [start, stop, cancel, retry, revert, status]), report]));

    function say(text, error) {
      status.textContent = text;
      status.className = error ? 'status err' : 'status';
    }
    function warnLeave(e) { e.preventDefault(); }

    async function record() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        return say('Нет доступа к микрофону. Разрешите его в настройках браузера.', true);
      }
      var type = ['audio/webm;codecs=opus', 'audio/mp4'].find(function (t) { return MediaRecorder.isTypeSupported(t); });
      var chunks = [];
      var r = (recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 48000 }));
      r.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      r.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        clearInterval(timer);
        window.removeEventListener('beforeunload', warnLeave);
        stop.hidden = cancel.hidden = true;
        start.hidden = false;
        if (!r.keep) return say('Запись отменена.');
        recording = new Blob(chunks, { type: r.mimeType.split(';')[0] });
        send();
      };
      r.keep = true; // микрофон отключили посреди диктовки — записанное не теряем
      r.start(1000);
      report.replaceChildren();
      start.hidden = retry.hidden = revert.hidden = true;
      stop.hidden = cancel.hidden = false;
      window.addEventListener('beforeunload', warnLeave);
      var from = Date.now();
      var tick = function () {
        var s = Math.floor((Date.now() - from) / 1000);
        say('Идёт запись ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'));
      };
      tick();
      timer = setInterval(tick, 500);
    }
    function finish(keep) {
      recorder.keep = keep;
      if (recorder.state !== 'inactive') recorder.stop();
    }

    async function call(path, init, again) {
      token = token || (await opts.getToken());
      var res = await fetch(server + '/api/v1/voice' + path, Object.assign({}, init, { headers: Object.assign({ Authorization: 'Bearer ' + token }, (init || {}).headers) }));
      if (res.status === 401 && !again) {
        token = null; // токен живёт 15 минут — берём новый
        return call(path, init, true);
      }
      var json = await res.json().catch(function () { return {}; });
      if (!json.ok) throw Object.assign(new Error(json.error || 'Сервер ответил с ошибкой (' + res.status + ')'), { status: res.status });
      return json.data;
    }

    async function send() {
      start.disabled = true;
      retry.hidden = true;
      try {
        say('Отправляем запись…');
        var form = new FormData();
        form.append('file', recording, recording.type.includes('webm') ? 'voice.webm' : 'voice.m4a');
        form.append('lang', opts.lang || 'ru');
        if (opts.conclusion === false) form.append('conclusion', '0');
        var job = (await call('/abdomen', { method: 'POST', body: form })).job;
        var until = Date.now() + 20 * 60000;
        var misses = 0;
        for (;;) {
          await new Promise(function (ok) { setTimeout(ok, 2000); });
          if (Date.now() > until) throw new Error('Сервер не успел обработать запись.');
          var state;
          try {
            state = await call('/jobs/' + job);
            misses = 0;
          } catch (e) {
            // Краткий обрыв связи не прерывает обработку на сервере.
            if (e.status || ++misses > 10) throw e;
            continue;
          }
          if (state.status === 'done') { apply(state.result); break; }
          say(state.stage === 'concluding' ? 'Составляем заключение…' : state.stage === 'filling' ? 'Раскладываем по полям…' : 'Распознаём речь…');
        }
        recording = null;
      } catch (e) {
        say((e.status || !(e instanceof TypeError) ? e.message : 'Нет связи с сервером.') + ' Запись сохранена на этой странице.', true);
        retry.hidden = false;
      }
      start.disabled = false;
    }

    function list(title, items, open) {
      if (!items.length) return;
      var ul = el('ul', {}, items.map(function (t) { return el('li', { textContent: t }); }));
      report.append(open ? el('div', { className: 'warn' }, [el('h4', { textContent: title }), ul]) : el('details', {}, [el('summary', { textContent: title + ': ' + items.length }), ul]));
    }
    var name = function (f) { return f.section === f.label ? f.label : f.section + ' — ' + f.label; };

    function apply(result) {
      last = fill(result, opts.root);
      report.replaceChildren();
      revert.hidden = !last.inserted.length;
      say(last.inserted.length ? 'Заполнено ячеек: ' + last.inserted.length + '. Проверьте и сохраните протокол.' : 'В диктовке не нашлось данных для этого протокола.');
      if (result.conclusion) list('Заключение составил ИИ по заполненным полям — проверьте и при необходимости исправьте в ячейке', [result.conclusion.text], true);
      if (!result.verified) list('Числа не подтверждены вторым распознаванием — проверьте их все', ['Контрольное распознавание не ответило.'], true);
      list('Сверьте числа: распознавания разошлись', result.fields.filter(function (f) { return f.review && f.review.kind !== 'wording' && f.review.kind !== 'ai_draft'; }).map(function (f) {
        return name(f) + ': записано ' + f.value + (f.review.kind === 'differs' ? ', варианты ' + f.review.options.join(' / ') : ', второе распознавание не подтвердило');
      }).concat(result.suggestions.map(function (f) { return name(f) + ': не записано, возможно ' + f.options.join(' / '); })), true);
      list('Формулировка шаблона подробнее ваших слов', result.fields.filter(function (f) { return f.review && f.review.kind === 'wording'; }).map(function (f) {
        return name(f) + ': вы сказали «' + f.review.options[0] + '»';
      }), true);
      list('Не удалось вставить на страницу', last.failed.map(function (c) { return name(c) + ': ' + c.text; }), true);
      list('Прозвучало, но не вошло', result.unplaced, true);
      list('Нет поля в протоколе', result.extra ? result.extra.split('\n') : [], true);
      list('Не продиктовано (в ячейках остался текст шаблона)', result.missing.map(name), false);
      report.append(el('details', {}, [el('summary', { textContent: 'Текст диктовки' }), el('p', { textContent: result.text })]));
      if (opts.onResult) opts.onResult(result, last);
    }

    return { apply: apply };
  }

  window.MyDocVoice = { init: init, fill: fill };
})(window, document);
