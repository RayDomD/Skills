(function() {
  const MIN_RECONNECT_MS = 500;
  const MAX_RECONNECT_MS = 30000;
  const TOMBSTONE_AFTER_MS = 15000; // show the "paused" overlay after this long disconnected

  // Pure: next backoff delay (doubles, capped). Exported for unit tests.
  function nextReconnectDelay(current, max) {
    return Math.min(current * 2, max);
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { nextReconnectDelay, MIN_RECONNECT_MS, MAX_RECONNECT_MS, TOMBSTONE_AFTER_MS };
  }

  // Everything below is browser-only; bail out when loaded in Node (tests).
  if (typeof window === 'undefined') return;

  let ws = null;
  let eventQueue = [];
  let reconnectDelay = MIN_RECONNECT_MS;
  let reconnectTimer = null;
  let disconnectedSince = null;
  let everConnected = false;
  let tombstoneShown = false;

  function sessionKey() {
    try {
      return window.sessionStorage && window.sessionStorage.getItem('brainstorm-session-key');
    } catch (e) {}
    return null;
  }

  function websocketUrl() {
    const key = sessionKey();
    return 'ws://' + window.location.host + (key ? '/?key=' + encodeURIComponent(key) : '');
  }

  function reloadAfterRecovery() {
    const key = sessionKey();
    if (key) {
      window.location.replace('/?key=' + encodeURIComponent(key));
    } else {
      window.location.reload();
    }
  }

  // Reflect connection state in the frame's status pill (absent on full-doc screens).
  function setStatus(state) {
    const el = document.querySelector('.status');
    if (!el) return;
    const map = {
      connecting:   ['Connecting…',   'var(--text-tertiary)'],
      connected:    ['Connected',     'var(--success)'],
      reconnecting: ['Reconnecting…', 'var(--warning)'],
      disconnected: ['Disconnected',  'var(--error)']
    };
    const [text, color] = map[state] || map.disconnected;
    el.textContent = text;
    el.style.setProperty('--status-color', color);
  }

  // Self-styled so it works on framed and full-document screens alike.
  function showTombstone() {
    if (tombstoneShown) return;
    tombstoneShown = true;
    const el = document.createElement('div');
    el.id = 'bs-tombstone';
    el.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;' +
      'align-items:center;justify-content:center;padding:2rem;text-align:center;' +
      'background:rgba(20,20,22,0.92);color:#f5f5f7;font-family:system-ui,sans-serif';
    el.innerHTML = '<div style="max-width:480px">' +
      '<h2 style="margin:0 0 .5rem;font-weight:600">Companion paused</h2>' +
      '<p style="margin:0;opacity:.85">This brainstorm companion has stopped. ' +
      'Ask your coding agent to bring it back — this page reconnects automatically.</p></div>';
    if (document.body) document.body.appendChild(el);
  }

  function connect() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    setStatus(everConnected ? 'reconnecting' : 'connecting');
    ws = new WebSocket(websocketUrl());

    ws.onopen = () => {
      const recovered = tombstoneShown;
      everConnected = true;
      disconnectedSince = null;
      reconnectDelay = MIN_RECONNECT_MS;
      tombstoneShown = false;
      setStatus('connected');
      eventQueue.forEach(e => ws.send(JSON.stringify(e)));
      eventQueue = [];
      // Recovered from a tombstoned outage (e.g. the server restarted on the same
      // port) — reload through the keyed bootstrap when possible so the cookie is
      // refreshed before the visible URL returns to bare /.
      if (recovered) reloadAfterRecovery();
    };

    ws.onmessage = (msg) => {
      let data;
      try { data = JSON.parse(msg.data); } catch (e) { return; }
      if (data.type === 'reload') window.location.reload();
    };

    ws.onclose = () => {
      ws = null;
      if (disconnectedSince === null) disconnectedSince = Date.now();
      if (Date.now() - disconnectedSince >= TOMBSTONE_AFTER_MS) {
        setStatus('disconnected');
        showTombstone();
      } else {
        setStatus('reconnecting');
      }
      reconnectTimer = setTimeout(connect, reconnectDelay);
      reconnectDelay = nextReconnectDelay(reconnectDelay, MAX_RECONNECT_MS);
    };

    // Let onclose own reconnection so we don't schedule it twice.
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
  }

  function sendEvent(event) {
    event.timestamp = Date.now();
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    } else {
      eventQueue.push(event);
    }
  }

  // Capture clicks on choice elements
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-choice]');
    if (!target) return;

    sendEvent({
      type: 'click',
      text: target.textContent.trim(),
      choice: target.dataset.choice,
      id: target.id || null
    });

  });

  // Frame UI: selection tracking
  window.selectedChoice = null;

  window.toggleSelect = function(el) {
    const container = el.closest('.options') || el.closest('.cards');
    const multi = container && container.dataset.multiselect !== undefined;
    if (container && !multi) {
      container.querySelectorAll('.option, .card').forEach(o => o.classList.remove('selected'));
    }
    if (multi) {
      el.classList.toggle('selected');
    } else {
      el.classList.add('selected');
    }
    window.selectedChoice = el.dataset.choice;
  };

  // Expose API for explicit use
  window.brainstorm = {
    send: sendEvent,
    choice: (value, metadata = {}) => sendEvent({ type: 'choice', value, ...metadata })
  };

  function installPins() {
    const PIN_COLOR = '#ff3d71';
    const TEXT_SNIPPET_MAX = 80;
    const SELECTOR_MAX_DEPTH = 6;
    const screen = window.__MOCKUP_SCREEN || window.location.pathname;
    const storeKey = 'mockup-pins:' + screen;
    let pins = loadPins();
    let pinMode = false;
    let editing = -1;

    const host = document.createElement('div');
    host.id = 'mk-pins';
    host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483000;' +
      'font-family:system-ui,-apple-system,sans-serif;font-size:13px;line-height:1.4';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>' +
      '*{box-sizing:border-box}' +
      '.hover{position:fixed;border:2px dashed ' + PIN_COLOR + ';background:rgba(255,61,113,.08);pointer-events:none;border-radius:4px}' +
      '.marker{position:fixed;width:22px;height:22px;border-radius:50% 50% 50% 0;background:' + PIN_COLOR + ';color:#fff;font:600 11px/22px system-ui,sans-serif;text-align:center;cursor:pointer;pointer-events:auto;box-shadow:0 2px 6px rgba(0,0,0,.35)}' +
      '.outline{position:fixed;border:2px solid ' + PIN_COLOR + ';pointer-events:none;border-radius:4px}' +
      '.panel,.pop,.toast{position:fixed;background:#1d1d1f;color:#f5f5f7;border:1px solid #424245;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);pointer-events:auto}' +
      '.panel{right:16px;bottom:16px;width:280px;padding:8px}' +
      '.list{max-height:40vh;overflow:auto;display:flex;flex-direction:column;gap:4px;margin-bottom:6px}' +
      '.list:empty{display:none}' +
      '.item{display:flex;gap:6px;align-items:flex-start;padding:4px 6px;border-radius:6px;cursor:pointer}' +
      '.item:hover{background:#2d2d2f}' +
      '.num{flex-shrink:0;width:18px;height:18px;border-radius:50%;background:' + PIN_COLOR + ';color:#fff;font-size:10px;font-weight:600;display:flex;align-items:center;justify-content:center}' +
      '.item-body{min-width:0}' +
      '.item-label{color:#aeaeb2;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.item-comment{white-space:pre-wrap;word-break:break-word}' +
      '.item-comment.empty{color:#86868b;font-style:italic}' +
      '.row{display:flex;gap:6px}' +
      'button{flex:1;font:inherit;font-size:12px;padding:6px 8px;border-radius:6px;border:1px solid #424245;background:#2d2d2f;color:#f5f5f7;cursor:pointer}' +
      'button:hover{border-color:#86868b}' +
      'button.primary{background:#0a84ff;border-color:#0a84ff}' +
      'button.on{background:' + PIN_COLOR + ';border-color:' + PIN_COLOR + '}' +
      'button:disabled{opacity:.4;cursor:default}' +
      '.hint{color:#86868b;font-size:11px;margin-top:6px;text-align:center}' +
      '.pop{width:300px;padding:10px}' +
      '.pop-title{color:#aeaeb2;font-size:11px;margin-bottom:6px;word-break:break-all}' +
      'textarea{width:100%;font:inherit;padding:6px;border-radius:6px;border:1px solid #424245;background:#2d2d2f;color:#f5f5f7;resize:vertical;margin-bottom:8px}' +
      '.toast{left:50%;bottom:16px;transform:translateX(-50%);padding:8px 14px}' +
      '[hidden]{display:none!important}' +
      '</style>' +
      '<div class="hover" hidden></div>' +
      '<div class="outline" hidden></div>' +
      '<div class="markers"></div>' +
      '<div class="pop" hidden><div class="pop-title"></div>' +
      '<textarea rows="3" placeholder="What should change? Enter saves, Shift+Enter for a new line"></textarea>' +
      '<div class="row"><button data-act="delete">Delete</button><button data-act="cancel">Cancel</button><button data-act="save" class="primary">Save</button></div></div>' +
      '<div class="panel"><div class="list"></div>' +
      '<div class="row"><button data-act="toggle">Pin (P)</button><button data-act="copy" class="primary">Copy</button><button data-act="clear">Clear</button></div>' +
      '<div class="hint"></div></div>' +
      '<div class="toast" hidden></div>';

    const $ = (s) => root.querySelector(s);
    const hoverBox = $('.hover');
    const outlineBox = $('.outline');
    const markers = $('.markers');
    const pop = $('.pop');
    const popTitle = $('.pop-title');
    const textarea = $('textarea');
    const list = $('.list');
    const hint = $('.hint');
    const toast = $('.toast');
    const toggleBtn = $('[data-act="toggle"]');
    const copyBtn = $('[data-act="copy"]');
    const clearBtn = $('[data-act="clear"]');

    function loadPins() {
      try { return JSON.parse(window.sessionStorage.getItem(storeKey)) || []; } catch (e) { return []; }
    }

    function savePins() {
      try { window.sessionStorage.setItem(storeKey, JSON.stringify(pins)); } catch (e) {}
    }

    function esc(s) {
      return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^\w-]/g, '\\$&');
    }

    function isUnique(sel) {
      try { return document.querySelectorAll(sel).length === 1; } catch (e) { return false; }
    }

    function selectorFor(el) {
      const parts = [];
      let node = el;
      while (node && node.nodeType === 1 && node !== document.documentElement && parts.length < SELECTOR_MAX_DEPTH) {
        if (node.id) { parts.unshift('#' + esc(node.id)); break; }
        const choice = node.dataset && node.dataset.choice;
        let part = node.tagName.toLowerCase();
        if (choice) {
          part += '[data-choice="' + choice.replace(/"/g, '\\"') + '"]';
        } else {
          const cls = Array.from(node.classList).filter((c) => c !== 'selected').slice(0, 2);
          if (cls.length) part += '.' + cls.map(esc).join('.');
        }
        const parent = node.parentElement;
        if (parent && node !== document.body && !choice) {
          const sameTag = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
          if (sameTag.length > 1) part += ':nth-child(' + (Array.from(parent.children).indexOf(node) + 1) + ')';
        }
        parts.unshift(part);
        if (isUnique(parts.join(' > '))) break;
        node = parent;
      }
      return parts.join(' > ');
    }

    function textOf(el) {
      const t = (el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '')
        .replace(/\s+/g, ' ').trim();
      return t.length > TEXT_SNIPPET_MAX ? t.slice(0, TEXT_SNIPPET_MAX - 1) + '…' : t;
    }

    function find(pin) {
      try { return document.querySelector(pin.selector); } catch (e) { return null; }
    }

    function placeBox(box, el) {
      if (!el) { box.hidden = true; return; }
      const r = el.getBoundingClientRect();
      Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      box.hidden = false;
    }

    function layout() {
      markers.innerHTML = '';
      pins.forEach((pin, i) => {
        const el = find(pin);
        if (!el) return;
        const r = el.getBoundingClientRect();
        const m = document.createElement('div');
        m.className = 'marker';
        m.textContent = String(i + 1);
        m.title = pin.comment || pin.selector;
        m.style.left = Math.max(2, Math.min(window.innerWidth - 24, r.right - 11)) + 'px';
        m.style.top = Math.max(2, r.top - 11) + 'px';
        m.addEventListener('click', () => openEditor(i));
        markers.appendChild(m);
      });
      const current = editing >= 0 ? find(pins[editing]) : null;
      placeBox(outlineBox, current);
      if (editing >= 0) positionPop(current);
    }

    function renderList() {
      list.innerHTML = '';
      pins.forEach((pin, i) => {
        const item = document.createElement('div');
        item.className = 'item';
        const num = document.createElement('div');
        num.className = 'num';
        num.textContent = String(i + 1);
        const body = document.createElement('div');
        body.className = 'item-body';
        const label = document.createElement('div');
        label.className = 'item-label';
        label.textContent = (find(pin) ? '' : '(gone) ') + (pin.text ? '"' + pin.text + '"' : pin.selector);
        const comment = document.createElement('div');
        comment.className = 'item-comment' + (pin.comment ? '' : ' empty');
        comment.textContent = pin.comment || 'no comment';
        body.append(label, comment);
        item.append(num, body);
        item.addEventListener('click', () => openEditor(i));
        list.appendChild(item);
      });
      copyBtn.disabled = clearBtn.disabled = pins.length === 0;
      copyBtn.textContent = pins.length ? 'Copy ' + pins.length : 'Copy';
      toggleBtn.classList.toggle('on', pinMode);
      toggleBtn.textContent = pinMode ? 'Pinning' : 'Pin (P)';
      hint.textContent = pinMode ? 'Click any element to pin it. Esc to stop.'
        : pins.length ? 'Copy, then paste into the chat.' : 'Press P, click an element, add a note.';
      layout();
    }

    function positionPop(el) {
      const r = el ? el.getBoundingClientRect() : { left: 16, top: 16, bottom: 16 };
      const w = pop.offsetWidth || 300;
      const h = pop.offsetHeight || 140;
      let top = r.bottom + 8;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 8);
      pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
      pop.style.top = top + 'px';
    }

    function openEditor(i) {
      editing = i;
      const pin = pins[i];
      popTitle.textContent = '#' + (i + 1) + '  ' + pin.selector;
      textarea.value = pin.comment || '';
      pop.hidden = false;
      layout();
      textarea.focus();
    }

    function closeEditor() {
      editing = -1;
      textarea.blur();
      pop.hidden = true;
      outlineBox.hidden = true;
      renderList();
    }

    function saveEditor() {
      if (editing >= 0) {
        pins[editing].comment = textarea.value.trim();
        savePins();
      }
      closeEditor();
    }

    function addPin(el) {
      pins.push({ selector: selectorFor(el), text: textOf(el), comment: '' });
      savePins();
      renderList();
      openEditor(pins.length - 1);
    }

    function setPinMode(on) {
      pinMode = on;
      if (!on) hoverBox.hidden = true;
      document.documentElement.style.cursor = on ? 'crosshair' : '';
      renderList();
    }

    function formatPins() {
      const tick = String.fromCharCode(96);
      const lines = ['Mockup feedback on ' + tick + screen + tick + ':', ''];
      pins.forEach((pin, i) => {
        lines.push((i + 1) + '. ' + tick + pin.selector + tick + (pin.text ? ' "' + pin.text + '"' : ''));
        (pin.comment || '(no comment)').split('\n').forEach((l) => lines.push('   ' + l));
      });
      return lines.join('\n');
    }

    function copyText(text) {
      if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
      return new Promise((resolve, reject) => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0';
        root.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (ok) resolve(); else reject(new Error('copy failed'));
      });
    }

    let toastTimer = null;
    function showToast(msg) {
      toast.textContent = msg;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toast.hidden = true; }, 2000);
    }

    function isOwnUi(e) {
      return e.composedPath().includes(host);
    }

    root.addEventListener('click', (e) => {
      const act = e.target.closest && e.target.closest('[data-act]');
      if (!act) return;
      const a = act.dataset.act;
      if (a === 'toggle') setPinMode(!pinMode);
      else if (a === 'clear') { pins = []; savePins(); closeEditor(); }
      else if (a === 'copy') {
        const text = formatPins();
        copyText(text).then(
          () => showToast('Copied ' + pins.length + ' pin' + (pins.length === 1 ? '' : 's') + '. Paste it into the chat.'),
          () => { console.log(text); showToast('Copy failed. The text is in the browser console.'); }
        );
      }
      else if (a === 'save') saveEditor();
      else if (a === 'cancel') closeEditor();
      else if (a === 'delete') { pins.splice(editing, 1); savePins(); closeEditor(); }
    });

    textarea.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEditor(); }
      else if (e.key === 'Escape') closeEditor();
    });

    window.addEventListener('mousemove', (e) => {
      if (!pinMode || isOwnUi(e)) { hoverBox.hidden = true; return; }
      placeBox(hoverBox, e.target);
    }, true);

    ['mousedown', 'mouseup', 'click'].forEach((type) => {
      window.addEventListener(type, (e) => {
        if (!pinMode || isOwnUi(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (type === 'click') addPin(e.target);
      }, true);
    });

    window.addEventListener('keydown', (e) => {
      if (isOwnUi(e)) return;
      const t = e.target;
      const typing = t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName));
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'p' || e.key === 'P') setPinMode(!pinMode);
      else if (e.key === 'Escape') { if (editing >= 0) closeEditor(); else if (pinMode) setPinMode(false); }
    });

    window.addEventListener('scroll', layout, true);
    window.addEventListener('resize', layout);

    (document.body || document.documentElement).appendChild(host);
    renderList();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installPins);
  else installPins();

  connect();
})();
