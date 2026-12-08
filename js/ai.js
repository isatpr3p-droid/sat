/* isatprep · AI (ai.html) — a chat with the SAT coach, like other AI apps (design "A + C's build card").
   Talking: Gemini through the Apps Script backend (action "coach", see apps-script.gs), with a short summary of this
   student's results so its advice is personal. "Build me a full mock" is real work done on this device: it reads the
   finished mocks and Practice answers, keeps only questions the student has never answered (today: the Practice bank
   and packs; later: the isatprep originals bank), lays out a full adaptive mock (54 Reading and Writing + 44 Math, with
   easy and hard second modules) and opens it in the normal mock player as index.html?t=my-… The test is kept in
   isatprep:mytest:<id>; its attempt in isatprep:myattempt:<id>, apart from the daily mocks and the leaderboards. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {}, C = window.SATCore;
  var $app = document.getElementById('app');
  var KEY = 'isatprep:ai:v1', USED = 'isatprep:ai:used', MOCKS_PER_DAY = 1, KEEP_TESTS = 5;
  var BANK_VER = (document.querySelector('meta[name="bank-version"]') || {}).content || '1';
  var KHEX = '3ecfa63da7d6047e8b1b5b694cac2db0bc8f1335bbf514537a0acf2ac2bf13b0';
  var KB = (function () { var a = []; for (var i = 0; i < KHEX.length; i += 2) a.push(parseInt(KHEX.substr(i, 2), 16)); return a; })();
  var reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var touch = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);

  /* ------------------------------------------------------------------ helpers */
  var Store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { } },
    keys: function (pre) { var out = []; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(pre) === 0) out.push(k); } } catch (e) { } return out; }
  };
  function json(k) { try { return JSON.parse(Store.get(k) || 'null'); } catch (e) { return null; } }
  function $(s) { return $app.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function now() { return Date.now(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function uid(n) { var s = '', a = 'abcdefghijkmnpqrstuvwxyz23456789'; for (var i = 0; i < n; i++) s += a.charAt(Math.floor(Math.random() * a.length)); return s; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, reduced ? Math.min(ms, 120) : ms); }); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function node(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }
  function deviceId() { var id = Store.get('isatprep:device'); if (!id) { id = 'd-' + uid(14); Store.set('isatprep:device', id); } return id; }
  function acct() { return window.IsatAccount && IsatAccount.on && IsatAccount.on() ? IsatAccount : null; }
  function userId() { var a = acct(), me = a && a.me && a.me(); return (a && a.username && a.username()) || (me && me.id) || deviceId(); }
  function math(el) {
    if (!el || !window.renderMathInElement) return;
    try { renderMathInElement(el, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }], throwOnError: false }); } catch (e) { }
  }
  // the AI's text: paragraphs, "- " bullets, **bold**; everything else stays plain text
  function md(t) {
    return String(t || '').trim().split(/\n{2,}/).map(function (block) {
      var lines = block.split('\n'), bul = lines.every(function (l) { return /^\s*([-*•]|\d+\.)\s+/.test(l); });
      var inl = function (s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); };
      if (bul) return '<ul>' + lines.map(function (l) { return '<li>' + inl(l.replace(/^\s*([-*•]|\d+\.)\s+/, '')) + '</li>'; }).join('') + '</ul>';
      return '<p>' + lines.map(inl).join('<br>') + '</p>';
    }).join('');
  }

  var I = {
    menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h8"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>',
    target: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
    help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><path d="M12 17h.01"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    mocks: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>'
  };
  var SUGG = [
    { label: 'Build me a full mock', icon: I.doc, build: true },
    { label: 'Practice my weak spots', icon: I.target },
    { label: 'Explain a question I missed', icon: I.help },
    { label: 'Make me a 4-week study plan', icon: I.cal }
  ];

  /* ------------------------------------------------------------------ saved chats (this device) */
  var A = json(KEY);
  if (!A || A.v !== 1) A = { v: 1, chats: [], cur: null, days: {} };
  function save() {
    A.chats = A.chats.slice(0, 30);
    A.chats.forEach(function (c) { c.msgs = c.msgs.slice(-80); });
    Object.keys(A.days || {}).forEach(function (d) { if (d < today()) delete A.days[d]; });
    Store.set(KEY, JSON.stringify(A));
  }
  function cur() { for (var i = 0; i < A.chats.length; i++) if (A.chats[i].id === A.cur) return A.chats[i]; return null; }
  function mocksToday() { return (A.days && A.days[today()]) || 0; }
  var busy = false, left = null;

  /* ------------------------------------------------------------------ the screen */
  function frame() {
    $app.innerHTML = '<div class="ai" id="ai">' +
      '<header class="ai-top"><button class="ib" data-a="menu" aria-label="Your chats">' + I.menu + '</button>' +
        '<div class="ai-ttl" id="aiTtl">isatprep AI</div><button class="ib" data-a="new" aria-label="New chat">' + I.edit + '</button></header>' +
      '<main class="ai-scroll" id="aiScroll"><div class="ai-col" id="aiCol" aria-live="polite"></div></main>' +
      '<div class="ai-comp"><form class="box" id="aiForm"><label class="sr" for="aiIn">Message</label>' +
        '<textarea id="aiIn" rows="1" placeholder="Message isatprep AI" enterkeyhint="send"></textarea>' +
        '<div class="row"><span class="quota" id="aiQuota"></span><button class="ai-send" id="aiSend" type="submit" aria-label="Send" disabled>' + I.send + '</button></div></form>' +
        '<p class="ai-note">isatprep AI can make mistakes. The explanations in each mock are checked.</p></div>' +
      '<div class="dr-bg" data-a="close"></div>' +
      '<nav class="dr" id="aiDr" aria-label="Chats"><button class="c" data-a="new">' + I.edit + '<span>New chat</span></button>' +
        '<a href="home.html">' + I.home + 'Home</a><a href="mocks.html">' + I.mocks + 'Mocks</a><a href="practice.html">' + I.target + 'Practice</a>' +
        '<h2>Recent chats</h2><div class="list" id="aiList"></div></nav>' +
      '</div>';
  }
  function hello() {
    return '<section class="ai-hello"><div><div class="mark" aria-hidden="true">i</div><h1>What should we work on today?</h1>' +
      '<p>Ask anything about the SAT, or ask for a mock made just for you.</p></div>' +
      '<div class="sugg">' + SUGG.map(function (s, i) { return '<button type="button" data-s="' + i + '"><i class="' + (s.build ? 'g' : '') + '">' + s.icon + '</i>' + esc(s.label) + '</button>'; }).join('') + '</div></section>';
  }
  function msgHtml(m) {
    if (m.r === 'u') return '<div class="m-u">' + esc(m.t) + '</div>';
    if (m.r === 'b') return buildHtml(m);
    var acts = (m.acts || []).map(function (a) { return '<a class="pill' + (a.dark ? ' dark' : '') + '" href="' + esc(a.href) + '">' + esc(a.label) + '</a>'; }).join('');
    return '<div class="m-a"><div class="mark sm" aria-hidden="true">i</div><div class="txt' + (m.err ? ' err' : '') + '">' + md(m.t) + '</div>' + (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div>';
  }
  function paint() {
    var c = cur(), col = $('#aiCol');
    $('#ai').classList.toggle('talking', !!c);
    $('#aiTtl').textContent = c ? c.title : 'isatprep AI';
    col.innerHTML = c ? c.msgs.map(msgHtml).join('') : hello();
    math(col); toBottom(); quota(); paintList();
  }
  function paintList() {
    var el = $('#aiList'); if (!el) return;
    el.innerHTML = A.chats.length ? A.chats.map(function (c) {
      return '<button class="c' + (c.id === A.cur ? ' on' : '') + '" data-c="' + esc(c.id) + '"><span>' + esc(c.title) + '</span></button>';
    }).join('') : '<p class="empty">Your chats show up here.</p>';
  }
  function quota() {
    var el = $('#aiQuota'); if (!el) return;
    var m = MOCKS_PER_DAY - mocksToday(), t = m > 0 ? m + ' free mock' + (m > 1 ? 's' : '') + ' left today' : 'Today’s free mock is used';
    if (left != null && left <= 5) t += ' · ' + left + ' message' + (left === 1 ? '' : 's') + ' left';
    el.textContent = t;
  }
  function toBottom() { var s = $('#aiScroll'); if (s) s.scrollTop = s.scrollHeight; }
  function setSend() { var b = $('#aiSend'), i = $('#aiIn'); if (b) b.disabled = busy || !i || !i.value.trim(); }
  function grow() { var i = $('#aiIn'); if (!i) return; i.style.height = 'auto'; i.style.height = Math.min(160, i.scrollHeight) + 'px'; }

  /* ------------------------------------------------------------------ talking */
  function ensureChat(first) {
    var c = cur(); if (c) return c;
    c = { id: uid(8), title: first.replace(/\s+/g, ' ').slice(0, 48), at: now(), msgs: [] };
    A.chats.unshift(c); A.cur = c.id; save();
    $('#ai').classList.add('talking'); $('#aiTtl').textContent = c.title; $('#aiCol').innerHTML = ''; paintList();
    return c;
  }
  function push(c, m) {
    c.msgs.push(m); c.at = now();
    var i = A.chats.indexOf(c); if (i > 0) { A.chats.splice(i, 1); A.chats.unshift(c); paintList(); }
    save();
    var el = node(msgHtml(m)); $('#aiCol').appendChild(el); math(el); toBottom();
    return el;
  }
  function wantsMock(t) { return /\b(mock|full (sat|test|exam)|practice (test|exam))\b/i.test(t) && /\b(make|build|give|create|start|want|need|generate|new|another)\b/i.test(t); }
  function send(text, build) {
    text = String(text || '').trim(); if (!text || busy) return;
    var c = ensureChat(text);
    push(c, { r: 'u', t: text });
    if (build) { push(c, { r: 'a', t: 'On it. I’ll build a full adaptive mock from questions you’ve never answered.' }); runBuild(c); return; }
    ask(c, text);
  }
  function call(body) {
    if (!CFG.resultsUrl) return Promise.resolve({ ok: false, error: 'off' });
    var ctrl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 40000);
    return fetch(CFG.resultsUrl, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: 'network' }; })
      .then(function (r) { clearTimeout(to); return r || { ok: false }; });
  }
  function ask(c, text) {
    busy = true; setSend();
    var typing = node('<div class="m-a"><div class="mark sm" aria-hidden="true">i</div><div class="dots3" role="status" aria-label="isatprep AI is typing"><b></b><b></b><b></b></div></div>');
    $('#aiCol').appendChild(typing); toBottom();
    var hist = c.msgs.slice(0, -1).filter(function (m) { return (m.r === 'u' || m.r === 'a') && !m.err; }).slice(-8)
      .map(function (m) { return { role: m.r === 'u' ? 'user' : 'model', text: m.t }; });
    call({ action: 'coach', user: userId(), deviceId: deviceId(), message: text, history: hist, profile: profileText() }).then(function (r) {
      typing.remove(); busy = false; setSend();
      if (r.ok && r.reply) {
        if (r.left != null) left = r.left;
        push(c, { r: 'a', t: r.reply }); quota();
        if (r.build) runBuild(c);
        return;
      }
      if (r.error === 'limit') left = 0;
      if (wantsMock(text) && r.error !== 'limit') { push(c, { r: 'a', t: 'I’ll build your mock now.' }); runBuild(c); return; }   // building doesn't need the chat
      push(c, { r: 'a', err: true, t: r.error === 'limit' ? 'That’s all the AI messages for today. Mocks and Practice still work, and I’m back tomorrow.' :
        r.error === 'rate' ? 'That was fast. Wait a few seconds and send it again.' : 'I can’t answer right now. Try again in a minute.' });
      quota();
    });
  }

  /* ------------------------------------------------------------------ what this device knows about the student */
  function finished() {   // finished mocks, oldest first
    var out = [];
    Store.keys('isatprep:attempt:').concat(Store.keys('isatprep:myattempt:')).forEach(function (k) {
      var s = json(k), r = s && s.result;
      if (s && s.status === 'done' && r && r.total) out.push({ at: s.finishedAt || s.savedAt || 0, total: r.total, rw: r.rw, math: r.math, domains: r.domains || {} });
    });
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  function practiceLog() { var p = json('isatprep:practice:v1'); return (p && p.at) || {}; }
  function profileText() {
    var h = finished(), at = practiceLog(), L = [];
    L.push('Finished mocks (oldest to newest): ' + (h.length ? h.slice(-5).map(function (x) { return x.total + ' (Reading and Writing ' + x.rw + ', Math ' + x.math + ')'; }).join(', ') : 'none yet'));
    if (h.length) {
      var dom = {};
      h.slice(-3).forEach(function (x) { Object.keys(x.domains).forEach(function (d) { var v = x.domains[d], o = dom[d] || (dom[d] = { c: 0, t: 0 }); o.c += v.c || 0; o.t += v.t || 0; }); });
      L.push('Right answers by area in the last mocks: ' + Object.keys(dom).map(function (d) { return d + ' ' + dom[d].c + '/' + dom[d].t; }).join('; '));
    }
    var pr = { rw: { t: 0, c: 0 }, math: { t: 0, c: 0 } };
    Object.keys(at).forEach(function (k) { var s = k.split(':')[0], r = at[k]; if (!pr[s] || !r || !r.s) return; pr[s].t++; if (r.s === 'ok') pr[s].c++; });
    L.push('Practice questions answered: Reading and Writing ' + pr.rw.t + (pr.rw.t ? ' (' + Math.round(100 * pr.rw.c / pr.rw.t) + '% right first time)' : '') +
      ', Math ' + pr.math.t + (pr.math.t ? ' (' + Math.round(100 * pr.math.c / pr.math.t) + '% right first time)' : ''));
    if (A.weak && A.weak.length) L.push('Weakest Practice skills: ' + A.weak.join('; '));
    L.push('Personal mocks left today: ' + Math.max(0, MOCKS_PER_DAY - mocksToday()));
    return L.join('\n');
  }

  /* ------------------------------------------------------------------ the question bank (Practice for now) */
  var BANK = {}, INDEX = {};
  function prot() { var a = acct(); return !!(a && a.protected && a.protected()); }
  function script(src) {
    return new Promise(function (res) { var s = document.createElement('script'); s.src = src; s.onload = function () { res(true); }; s.onerror = function () { res(false); }; document.head.appendChild(s); });
  }
  function normText(s) { return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 300); }
  function loadSec(sec) {
    if (BANK[sec]) return Promise.resolve(BANK[sec]);
    var base = prot()
      ? IsatAccount.loadContent('practice/bank-' + sec, BANK_VER).then(function (b) { return Array.isArray(b) ? b : null; }, function () { return null; })
      : script('practice/bank-' + sec + '.js?v=' + BANK_VER).then(function () { return (window.PRACTICE_BANK || {})[sec] || null; });
    return base.then(function (b) {
      if (!b) return null;
      var meta = (window.PRACTICE_PACKS_META || []).filter(function (p) { return p.sec === sec; });
      return Promise.all(meta.map(function (p) {
        var got = prot()
          ? IsatAccount.loadContent('practice/pack-' + p.id, p.v).then(function (x) { return x; }, function () { return null; })
          : script('practice/pack-' + p.id + '.js?v=' + p.v).then(function () { return (window.PRACTICE_PACKS || {})[p.id] || null; });
        return got.then(function (pk) { return pk && pk.qs ? pk.qs : []; });
      })).then(function (packs) {
        var seen = {}, all = [], idx = {};
        [b].concat(packs).forEach(function (list) {
          list.forEach(function (q) {
            var k = normText(q.p + ' ' + q.q); if (seen[k] || q.n == null) return; seen[k] = 1;
            all.push(q); idx[q.n] = q;
          });
        });
        BANK[sec] = all; INDEX[sec] = idx;
        return all;
      });
    });
  }
  function keyOf(q) {
    var bin = atob(q.k), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) ^ KB[i % KB.length];
    var s = new TextDecoder('utf-8').decode(bytes);
    if (q.t === 'mcq') return s;
    var v = JSON.parse(s); return (Array.isArray(v) ? v : [v]).map(String);
  }
  function usable(q) {   // what the mock player can show and grade
    if (!q.k || !q.q || !q.sk || !q.dom || 'EMH'.indexOf(q.d) < 0) return false;
    try {
      var a = keyOf(q);
      if (q.t === 'mcq') return Array.isArray(q.c) && q.c.length === 4 && 'ABCD'.indexOf(a) >= 0 && a.length === 1;
      if (q.t !== 'spr' || !a.length || !C.parseRational(a[0])) return false;
      return C.isSprCorrect(C.sanitizeSpr(a[0]), a) || C.isSprCorrect(String(a[0]), a);
    } catch (e) { return false; }
  }

  /* ------------------------------------------------------------------ building a mock */
  var RW_PLAN = [['Words in Context', 4], ['Text Structure and Purpose', 2], ['Cross-Text Connections', 1], ['Central Ideas and Details', 2], ['Command of Evidence', 4],
    ['Inferences', 2], ['Form, Structure, and Sense', 3], ['Boundaries', 3], ['Transitions', 3], ['Rhetorical Synthesis', 3]];
  var MATH_PLAN = ['Lines, angles, and triangles', 'Systems of two linear equations in two variables', 'Linear inequalities in one or two variables', 'Equivalent expressions',
    'Ratios, rates, proportional relationships, and units', 'Linear equations in one variable', 'Percentages', 'Linear inequalities in one or two variables', 'Linear functions',
    'Nonlinear functions', 'Linear equations in two variables', 'Nonlinear functions', 'Two-variable data: Models and scatterplots',
    'Nonlinear equations in one variable and systems of equations in two variables', 'One-variable data: Distributions and measures of center and spread', 'Nonlinear functions',
    'Probability and conditional probability', 'Area and volume', 'Right triangles and trigonometry', 'Equivalent expressions', 'Circles',
    'Nonlinear equations in one variable and systems of equations in two variables'];
  // how many easy / medium / hard questions each module gets: the first modules are mixed, the second ones easier or harder
  var MIX = { rw: { m1: [9, 10, 8], easy: [13, 11, 3], hard: [3, 11, 13] }, math: { m1: [7, 8, 7], easy: [11, 8, 3], hard: [3, 8, 11] } };
  var DL = 'EMH';

  function weakSpots() {
    var at = practiceLog(), by = {};
    Object.keys(at).forEach(function (k) {
      var r = at[k], p = k.split(':'), q = INDEX[p[0]] && INDEX[p[0]][p[1]];
      if (!r || !r.s || !q) return;
      var s = by[q.sk] || (by[q.sk] = { sk: q.sk, dom: q.dom, sec: p[0], c: 0, t: 0 }); s.t++; if (r.s === 'ok') s.c++;
    });
    var list = Object.keys(by).map(function (k) { return by[k]; }).filter(function (s) { return s.t >= 4 && s.c / s.t < 0.7; })
      .sort(function (a, b) { return a.c / a.t - b.c / b.t; });
    return { rw: list.filter(function (s) { return s.sec === 'rw'; }).slice(0, 2), math: list.filter(function (s) { return s.sec === 'math'; }).slice(0, 2) };
  }
  function unseen() {
    var at = practiceLog(), used = json(USED) || {}, out = {};
    ['rw', 'math'].forEach(function (sec) {
      out[sec] = BANK[sec].filter(function (q) { var k = sec + ':' + q.n, r = at[k]; return !(r && (r.s || r.tries)) && !used[k] && usable(q); });
    });
    return out;
  }
  function slotsFor(sec, weak) {
    var plan = [];
    if (sec === 'rw') RW_PLAN.forEach(function (p) { for (var i = 0; i < p[1]; i++) plan.push(p[0]); });
    else plan = MATH_PLAN.slice();
    var domOf = {}; BANK[sec].forEach(function (q) { domOf[q.sk] = q.dom; });
    var extra = [];
    weak.forEach(function (w) {   // one more question of each weak skill, in place of one from the same area
      var j = -1;
      for (var i = plan.length - 1; i >= 0; i--) if (plan[i] !== w.sk && domOf[plan[i]] === w.dom && !weak.some(function (x) { return x.sk === plan[i]; }) && plan.indexOf(plan[i]) !== i) { j = i; break; }
      if (j < 0) for (var i2 = plan.length - 1; i2 >= 0; i2--) if (plan[i2] !== w.sk && domOf[plan[i2]] === w.dom && !weak.some(function (x) { return x.sk === plan[i2]; })) { j = i2; break; }
      if (j >= 0) { plan.splice(j, 1); var at = plan.lastIndexOf(w.sk); plan.splice(at >= 0 ? at + 1 : j, 0, w.sk); extra.push(w.sk); }
    });
    return { plan: plan, domOf: domOf, extra: extra };
  }
  function diffsFor(plan, mix) {
    var d = [];
    mix.forEach(function (n, i) { for (var k = 0; k < n; k++) d.push(i); });
    for (var i = d.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = d[i]; d[i] = d[j]; d[j] = t; }
    // inside each run of the same skill, easier questions come first (as on the real test)
    for (var s = 0; s < plan.length;) {
      var e = s; while (e < plan.length && plan[e] === plan[s]) e++;
      var part = d.slice(s, e).sort(); for (var q = s; q < e; q++) d[q] = part[q - s];
      s = e;
    }
    return d;
  }
  function pick(pool, used, sk, dom, want) {
    var best = null, score = 1e9;
    for (var i = 0; i < pool.length; i++) {
      var q = pool[i]; if (used[q.n]) continue;
      var sc = (q.sk === sk ? 0 : q.dom === dom ? 10 : 100) + Math.abs(DL.indexOf(q.d) - want) * 3 + Math.random();
      if (sc < score) { score = sc; best = q; }
    }
    if (best) used[best.n] = 1;
    return best;
  }
  function toItem(sec, q, i) {
    return { id: (sec === 'rw' ? 'r' : 'm') + i + '-' + (q.id || q.n), type: q.t, domain: q.dom, skill: q.sk, passage: q.p || '', prompt: q.q,
      choices: q.t === 'mcq' ? q.c.slice() : [], answer: keyOf(q), explanation: q.x || '', src: 'Practice bank' };
  }
  function compose(pool, weak) {
    var id = 'my-' + today().replace(/-/g, '') + '-' + uid(5), d = new Date();
    var T = { id: id, title: 'Your mock · ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }), personal: true, opensAt: null, closesAt: null,
      revealAnswers: 'afterSubmit', revealAt: null, routing: { rw: 18, math: 15 }, modules: {}, extra: [] };
    var n = 0;
    [['rw', 'rw1', 'rw2Easy', 'rw2Hard'], ['math', 'math1', 'math2Easy', 'math2Hard']].forEach(function (s) {
      var sec = s[0], used = {}, sl = slotsFor(sec, weak[sec]);
      T.extra = T.extra.concat(sl.extra);
      [[s[1], 'm1'], [s[2], 'easy'], [s[3], 'hard']].forEach(function (m) {
        var diffs = diffsFor(sl.plan, MIX[sec][m[1]]);
        T.modules[m[0]] = sl.plan.map(function (sk, i) {
          var q = pick(pool[sec], used, sk, sl.domOf[sk], diffs[i]);
          if (!q) throw new Error('few');
          return toItem(sec, q, n++);
        });
      });
      T['_' + sec] = Object.keys(used);
    });
    return T;
  }
  function keepTest(T) {
    var used = json(USED) || {};
    ['rw', 'math'].forEach(function (sec) { T['_' + sec].forEach(function (nn) { used[sec + ':' + nn] = 1; }); delete T['_' + sec]; });
    Store.set(USED, JSON.stringify(used));
    var old = Store.keys('isatprep:mytest:').map(function (k) { return k; }).sort();   // ids start with the date: oldest first
    while (old.length >= KEEP_TESTS) Store.del(old.shift());
    return Store.set('isatprep:mytest:' + T.id, JSON.stringify(T));
  }

  var STEPS = ['Read your finished mocks', 'Found your weak spots', 'Kept only questions you haven’t answered', 'Placing questions', 'Set the timer'];
  function stepHtml(i, state, detail) {
    return '<div class="st ' + state + '" data-st="' + i + '"><span class="ic" aria-hidden="true">' + (state === 'done' ? I.check : state === 'fail' ? I.x : '') + '</span>' +
      '<span class="tx"><b>' + esc(STEPS[i]) + '</b><span>' + esc(detail || '') + '</span>' + (i === 3 ? gridHtml(state === 'done' ? 98 : 0, state === 'wait') : '') + '</span></div>';
  }
  function gridHtml(on, hidden) {
    var h = '';
    for (var i = 0; i < 98; i++) h += '<i class="' + (i < 54 ? 'rw' : 'mt') + (i < on ? ' on' : '') + '"></i>';
    return '<span class="grid98"' + (hidden ? ' hidden' : '') + ' aria-hidden="true">' + h + '</span>' +
      '<span class="legend"' + (hidden ? ' hidden' : '') + '><em>Reading and Writing</em><em>Math</em></span>';
  }
  function buildHtml(m) {
    var steps = STEPS.map(function (s, i) { return m ? stepHtml(i, 'done', (m.det || [])[i]) : stepHtml(i, 'wait', ''); }).join('');
    return '<div class="bc" role="group" aria-label="Building your mock">' + steps + (m ? readyHtml(m) : '') + '</div>';
  }
  function readyHtml(m) {
    var T = json('isatprep:mytest:' + m.test), att = json('isatprep:myattempt:' + m.test);
    var label = !att ? 'Start mock' : att.status === 'done' ? 'See results' : 'Continue mock';
    var extra = (m.extra || []).map(function (s) { return '<span class="g">+1 ' + esc(s) + ' per module</span>'; }).join('');
    return '<div class="ready"><h3>' + (T ? 'Your mock is ready' : 'This mock is no longer on this device') + '</h3>' +
      '<div class="meta"><span>98 questions</span><span>2 h 14 min</span><span>Adaptive</span>' + extra + '</div>' +
      (T ? '<div class="acts"><a class="pill dark" href="index.html?t=' + esc(m.test) + '">' + label + '</a></div>' : '') + '</div>';
  }
  function memberOk(c) {
    var a = acct();
    if (!a || !a.isMember || a.isMember()) return true;
    push(c, { r: 'a', t: 'Personal mocks are for members. Unlock daily mocks first, then ask me again.', acts: [{ label: 'Unlock daily mocks', href: 'mocks.html', dark: true }] });
    return false;
  }
  function runBuild(c) {
    if (!memberOk(c)) return;
    if (mocksToday() >= MOCKS_PER_DAY) {
      var last = null; for (var k = c.msgs.length - 1; k >= 0 && !last; k--) if (c.msgs[k].r === 'b') last = c.msgs[k];
      push(c, { r: 'a', t: 'You’ve used today’s free mock. Come back tomorrow for a new one' + (last ? ', or finish the one you have.' : '.') });
      return;
    }
    busy = true; setSend();
    var el = node(buildHtml(null)); $('#aiCol').appendChild(el); toBottom();
    var det = [];
    function set(i, state, detail) {
      var old = el.querySelector('[data-st="' + i + '"]'); if (detail != null) det[i] = detail;
      var fresh = node(stepHtml(i, state, detail));
      if (i === 3 && old.querySelector('.grid98') && state !== 'wait') { var g = old.querySelector('.grid98'), lg = old.querySelector('.legend'); g.hidden = false; lg.hidden = false; fresh.querySelector('.grid98').replaceWith(g); fresh.querySelector('.legend').replaceWith(lg); }
      old.replaceWith(fresh); toBottom();
    }
    var running = 0, loading = Promise.all([loadSec('rw'), loadSec('math')]), weak, T;
    set(0, 'run');
    var h = finished();
    wait(900).then(function () {
      set(0, 'done', h.length ? 'Scores: ' + h.slice(-3).map(function (x) { return x.total; }).join(' → ') : 'No finished mocks yet, so I’ll start from a balanced mix');
      running = 1; set(1, 'run');
      return loading;
    }).then(function (b) {
      if (!b[0] || !b[1]) throw new Error('bank');
      weak = weakSpots();
      var all = weak.rw.concat(weak.math);
      A.weak = all.map(function (s) { return s.sk + ' ' + s.c + ' of ' + s.t + ' right'; }); save();
      return wait(700).then(function () {
        set(1, 'done', all.length ? all.map(function (s) { return s.sk + ' ' + s.c + ' of ' + s.t; }).join(' · ') : 'Not enough Practice answers yet: an even mix');
        running = 2; set(2, 'run');
        return wait(700);
      });
    }).then(function () {
      var pool = unseen();
      if (pool.rw.length < 81 || pool.math.length < 66) throw new Error('few');
      T = compose(pool, weak);
      var probs = C.validateTest(T);
      if (probs.length) { console.error('Personal mock problems', probs); throw new Error('check'); }
      set(2, 'done', fmt(pool.rw.length + pool.math.length) + ' new questions to choose from');
      running = 3; set(3, 'run', '0 of 98');
      return fill(el);
    }).then(function () {
      set(3, 'done', '98 of 98 · easier and harder second modules ready');
      running = 4; set(4, 'run');
      return wait(600);
    }).then(function () {
      if (!keepTest(T)) throw new Error('space');
      set(4, 'done', '2 h 14 min, like the real SAT');
      A.days = A.days || {}; A.days[today()] = mocksToday() + 1;
      var m = { r: 'b', test: T.id, title: T.title, det: det.slice(), extra: T.extra.filter(function (s, i, a) { return a.indexOf(s) === i; }) };
      c.msgs.push(m); c.at = now(); save();
      el.insertAdjacentHTML('beforeend', readyHtml(m));
      busy = false; setSend(); quota(); toBottom();
    }).catch(function (e) {
      var why = e && e.message;
      set(running, 'fail', why === 'bank' ? 'Could not open the question bank. Check your connection.' : why === 'few' ? 'Not enough new questions left for a full mock.' :
        why === 'space' ? 'This device is out of storage space.' : 'Something went wrong.');
      busy = false; setSend();
      push(c, { r: 'a', err: true, t: why === 'few' ? 'You’ve answered almost every Practice question. New questions are coming soon.' : 'I couldn’t build the mock this time. Try again in a minute.' });
    });
  }
  function fill(el) {
    var dots = el.querySelectorAll('.grid98 i'), tx = el.querySelector('[data-st="3"] .tx > span');
    return new Promise(function (res) {
      if (reduced) { Array.prototype.forEach.call(dots, function (d) { d.classList.add('on'); }); return res(); }
      var i = 0;
      (function step() {
        for (var k = 0; k < 2 && i < 98; k++, i++) { var d = dots[i]; d.classList.add('on', 'pop'); setTimeout(function (x) { x.classList.remove('pop'); }.bind(null, d), 220); }
        if (tx) tx.textContent = i + ' of 98';
        if (i < 98) setTimeout(step, 34); else setTimeout(res, 250);
      })();
    });
  }

  /* ------------------------------------------------------------------ events */
  function bind() {
    $app.addEventListener('click', function (e) {
      var t = e.target.closest('[data-a],[data-s],[data-c]'); if (!t) return;
      var a = t.getAttribute('data-a'), ai = $('#ai');
      if (a === 'menu') { ai.classList.add('open'); return; }
      if (a === 'close') { ai.classList.remove('open'); return; }
      if (a === 'new') { if (busy) return; A.cur = null; save(); ai.classList.remove('open'); paint(); $('#aiIn').focus(); return; }
      if (t.hasAttribute('data-s')) { var s = SUGG[+t.getAttribute('data-s')]; send(s.label, !!s.build); return; }
      if (t.hasAttribute('data-c')) { if (busy) return; A.cur = t.getAttribute('data-c'); save(); ai.classList.remove('open'); paint(); }
    });
    $('#aiForm').addEventListener('submit', function (e) {
      e.preventDefault(); var i = $('#aiIn'), v = i.value;
      if (!v.trim() || busy) return;
      i.value = ''; grow(); setSend(); send(v);
    });
    var input = $('#aiIn');
    input.addEventListener('input', function () { grow(); setSend(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); $('#aiForm').requestSubmit ? $('#aiForm').requestSubmit() : $('#aiSend').click(); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('#ai').classList.remove('open'); });
    // phones: keep the chat exactly the visible height while the keyboard is open
    if (window.visualViewport) {
      var vv = function () { document.documentElement.style.setProperty('--vvh', window.visualViewport.height + 'px'); };
      visualViewport.addEventListener('resize', vv); vv();
    }
  }

  function start() { frame(); bind(); paint(); }
  if (window.IsatGate) IsatGate(start); else start();
})();
