/* isatprep · AI (ai.html) — a chat with the SAT coach, like other AI apps (design "A + C's build card").
   Talking: Gemini through the Apps Script backend (action "coach", see apps-script.gs), with a short summary of this
   student's results so its advice is personal. "Build me a full mock" is real work done on this device: it reads the
   finished mocks and Practice answers, keeps only questions the student has never answered (today: the Practice bank
   and packs; later: the isatprep originals bank), lays out a full adaptive mock (54 Reading and Writing + 44 Math, with
   easy and hard second modules) and opens it in the normal mock player as index.html?t=my-… The test is kept in
   isatprep:mytest:<id>; its attempt in isatprep:myattempt:<id>, apart from the daily mocks and the leaderboards.
   Also here: 5-question quizzes answered right in the chat (they count in Practice), study plans kept as a daily
   checklist (Home shows today's task), photos of a question, and "Ask AI why" from a mock review or a quiz
   (ai.html?go=ask reads the question from isatprep:ai:handoff). Links: ?go=quiz&sec=&sk=, ?go=plan, ?go=ask. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {}, C = window.SATCore;
  var $app = document.getElementById('app');
  var KEY = 'isatprep:ai:v1', USED = 'isatprep:ai:used', HAND = 'isatprep:ai:handoff', MOCKS_PER_DAY = 1, KEEP_TESTS = 5, QUIZ_N = 5;
  var DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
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
    mocks: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    photo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5h3.2L9 6h6l1.8 2.5H20V19H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg>',
    quiz: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 11.5l3 3 8-8"/><path d="M20 12.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h10"/></svg>'
  };
  var SUGG = [
    { label: 'Build me a full mock', icon: I.doc, kind: 'build', g: 1 },
    { label: 'Quiz me on my weak spots', icon: I.quiz, kind: 'quiz' },
    { label: 'Explain a question from a photo', icon: I.photo, kind: 'photo' },
    { label: 'Make me a 4-week study plan', icon: I.cal, kind: 'plan' }
  ];

  /* ------------------------------------------------------------------ saved chats (this device) */
  var A = json(KEY);
  if (!A || A.v !== 1) A = { v: 1, chats: [], cur: null, days: {} };
  function save() {
    A.chats = A.chats.slice(0, 30);
    A.chats.forEach(function (c) { c.msgs = c.msgs.slice(-80); });
    var pics = 0;   // photos are big: keep the newest few on this device
    A.chats.forEach(function (c) { for (var i = c.msgs.length - 1; i >= 0; i--) { var m = c.msgs[i]; if (m.img && ++pics > 6) { delete m.img; m.imgGone = 1; } } });
    Object.keys(A.days || {}).forEach(function (d) { if (d < today()) delete A.days[d]; });
    Store.set(KEY, JSON.stringify(A));
  }
  function cur() { for (var i = 0; i < A.chats.length; i++) if (A.chats[i].id === A.cur) return A.chats[i]; return null; }
  function mocksToday() { return (A.days && A.days[today()]) || 0; }
  var busy = false, left = null, pic = null;

  /* ------------------------------------------------------------------ the screen */
  function frame() {
    $app.innerHTML = '<div class="ai" id="ai">' +
      '<header class="ai-top"><button class="ib" data-a="menu" aria-label="Your chats">' + I.menu + '</button>' +
        '<div class="ai-ttl" id="aiTtl">isatprep AI</div><button class="ib" data-a="new" aria-label="New chat">' + I.edit + '</button></header>' +
      '<main class="ai-scroll" id="aiScroll"><div class="ai-col" id="aiCol" aria-live="polite"></div></main>' +
      '<div class="ai-comp"><form class="box" id="aiForm"><div class="att" id="aiAtt" hidden></div><label class="sr" for="aiIn">Message</label>' +
        '<textarea id="aiIn" rows="1" placeholder="Message isatprep AI" enterkeyhint="send"></textarea>' +
        '<div class="row"><button type="button" class="ib ph" data-a="photo" aria-label="Add a photo of a question">' + I.photo + '</button>' +
        '<input type="file" id="aiFile" accept="image/*" hidden><span class="quota" id="aiQuota"></span><button class="ai-send" id="aiSend" type="submit" aria-label="Send" disabled>' + I.send + '</button></div></form>' +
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
      '<div class="sugg">' + SUGG.map(function (s, i) { return '<button type="button" data-s="' + i + '"><i class="' + (s.g ? 'g' : '') + '">' + s.icon + '</i>' + esc(s.label) + '</button>'; }).join('') + '</div></section>';
  }
  function msgHtml(m) {
    if (m.r === 'u') return '<div class="m-u' + (m.img || m.imgGone ? ' pic' : '') + '">' + (m.img ? '<img src="' + esc(m.img) + '" alt="Your photo">' : m.imgGone ? '<span class="gone">' + I.photo + ' Photo</span>' : '') +
      (m.t ? '<span>' + esc(m.t) + '</span>' : '') + '</div>';
    if (m.r === 'b') return buildHtml(m);
    if (m.r === 'q') return quizHtml(m);
    if (m.r === 'p') return planHtml(m);
    if (m.r === 'x') return ctxHtml(m);
    var acts = (m.acts || []).map(function (a) { return '<a class="pill' + (a.dark ? ' dark' : '') + '" href="' + esc(a.href) + '">' + esc(a.label) + '</a>'; }).join('');
    return '<div class="m-a"><div class="mark sm" aria-hidden="true">i</div><div class="txt' + (m.err ? ' err' : '') + '">' + md(m.t) + '</div>' + (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div>';
  }
  function paint() {
    var c = cur(), col = $('#aiCol');
    $('#ai').classList.toggle('talking', !!c);
    $('#aiTtl').textContent = c ? c.title : 'isatprep AI';
    col.innerHTML = c ? c.msgs.map(msgHtml).join('') : hello();
    math(col); toBottom(); quota(); paintList(); hydrate();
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
  // scroll only the chat (scrollIntoView would also move the page and push the composer up): 'start' puts el at the top,
  // 'end' brings its bottom into view
  function reveal(el, mode) {
    var s = $('#aiScroll'); if (!s || !el) return;
    var sr = s.getBoundingClientRect(), er = el.getBoundingClientRect(), y = s.scrollTop;
    if (mode === 'start' || er.top < sr.top) y += er.top - sr.top - 12;
    else if (er.bottom > sr.bottom) y += Math.min(er.bottom - sr.bottom + 16, er.top - sr.top - 12);
    if (s.scrollTo) s.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' }); else s.scrollTop = y;
  }
  function setSend() { var b = $('#aiSend'), i = $('#aiIn'); if (b) b.disabled = busy || !i || (!i.value.trim() && !pic); }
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
  function wantsQuiz(t) { return /\b(quiz|drill|test me|practice questions?|give me (some |a few )?questions)\b/i.test(t); }
  function wantsPlan(t) { return /\b(study plan|plan|schedule|timetable)\b/i.test(t) && /\b(make|build|give|create|want|need|new|my)\b/i.test(t); }
  function weeksIn(t) { var m = /(\d{1,2})\s*-?\s*weeks?/i.exec(t || ''); return m ? Math.max(1, Math.min(8, +m[1])) : 4; }
  // kind: 'build' | 'quiz' | 'plan' run here without the AI; anything else goes to the AI. opt: { image, sec, sk, title }
  function send(text, kind, opt) {
    text = String(text || '').trim(); opt = opt || {};
    if ((!text && !opt.image) || busy) return;
    var c = ensureChat(opt.title || text || 'Photo question');
    push(c, { r: 'u', t: text, img: opt.image ? opt.image.thumb : undefined });
    if (kind === 'build') { push(c, { r: 'a', t: 'On it. I’ll build a full adaptive mock from questions you’ve never answered.' }); runBuild(c); return; }
    if (kind === 'quiz') { startQuiz(c, opt); return; }
    if (kind === 'plan') { makePlan(c, weeksIn(text)); return; }
    ask(c, text || 'Explain this question step by step.', opt);
  }
  function call(body) {
    if (!CFG.resultsUrl) return Promise.resolve({ ok: false, error: 'off' });
    var ctrl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 40000);
    return fetch(CFG.resultsUrl, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: 'network' }; })
      .then(function (r) { clearTimeout(to); return r || { ok: false }; });
  }
  function ask(c, text, opt) {
    busy = true; setSend();
    var typing = node('<div class="m-a"><div class="mark sm" aria-hidden="true">i</div><div class="dots3" role="status" aria-label="isatprep AI is typing"><b></b><b></b><b></b></div></div>');
    $('#aiCol').appendChild(typing); toBottom();
    var hist = c.msgs.slice(0, -1).filter(function (m) { return (m.r === 'u' || m.r === 'a') && !m.err; }).slice(-8)
      .map(function (m) { return { role: m.r === 'u' ? 'user' : 'model', text: m.t }; });
    var body = { action: 'coach', user: userId(), deviceId: deviceId(), message: text, history: hist, profile: profileText() };
    if (c.q) body.question = c.q;                                                       // this chat is about one question
    if (opt && opt.image) body.image = { mime: opt.image.mime, data: opt.image.data };
    call(body).then(function (r) {
      typing.remove(); busy = false; setSend();
      if (r.ok && r.reply) {
        if (r.left != null) left = r.left;
        push(c, { r: 'a', t: r.reply }); quota();
        if (r.build) runBuild(c);
        else if (r.quiz) startQuiz(c, { sk: typeof r.quiz === 'string' ? r.quiz : '', quiet: true });
        else if (r.plan) makePlan(c, r.plan, true);
        return;
      }
      if (r.error === 'limit') left = 0;
      if (r.error !== 'limit' && !(opt && opt.image)) {   // these don't need the AI
        if (wantsMock(text)) { push(c, { r: 'a', t: 'I’ll build your mock now.' }); runBuild(c); return; }
        if (wantsQuiz(text)) { startQuiz(c, {}); return; }
        if (wantsPlan(text)) { makePlan(c, weeksIn(text)); return; }
      }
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
    var D = A.plan && planDay(A.plan, today());
    if (D) L.push('Study plan: day ' + (D.i + 1) + ' of ' + A.plan.weeks * 7 + '. Today: ' + D.tasks.map(function (t) { return taskText(t) + (t.done ? ' (done)' : ''); }).join('; ') + '.');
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

  /* ------------------------------------------------------------------ quizzes in the chat (5 questions, checked here) */
  function qOf(key) { var p = String(key).split(':'); return INDEX[p[0]] && INDEX[p[0]][p[1]]; }
  function banks() {
    return Promise.all([loadSec('rw'), loadSec('math')]).then(function (b) { if (!b[0] || !b[1]) throw new Error('bank'); remember(); return b; });
  }
  // what Home shows on its AI card when there is no plan: the weakest Practice skills
  function remember() {
    var w = weakSpots(), all = w.rw.concat(w.math).sort(function (a, b) { return a.c / a.t - b.c / b.t; });
    A.top = all.slice(0, 3).map(function (s) { return { sec: s.sec, sk: s.sk, c: s.c, t: s.t }; }); save();
  }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function overlap(a, b) { var w = a.split(' ').filter(function (x) { return x.length > 3; }), n = 0; if (!w.length) return 0; w.forEach(function (x) { if ((' ' + b + ' ').indexOf(' ' + x) >= 0) n++; }); return n / w.length; }
  function findSkill(name) {   // a skill or area named by the student, the AI or a link → { sec, sk } or { sec, dom }
    var n = norm(name), best = null, score = 0; if (!n) return null;
    ['rw', 'math'].forEach(function (sec) {
      var seen = {};
      BANK[sec].forEach(function (q) {
        [[q.sk, 'sk'], [q.dom, 'dom']].forEach(function (x) {
          if (!x[0] || seen[x[1] + x[0]]) return; seen[x[1] + x[0]] = 1;
          var v = norm(x[0]), sc = v === n ? 3 : (v.indexOf(n) >= 0 || n.indexOf(v) >= 0) ? 2 : overlap(v, n);
          if (x[1] === 'dom') sc -= 0.1;
          if (sc > score) { score = sc; best = x[1] === 'sk' ? { sec: sec, sk: x[0] } : { sec: sec, dom: x[0] }; }
        });
      });
    });
    return score >= 0.6 ? best : null;
  }
  function weakDomain() {
    var agg = {};
    finished().slice(-3).forEach(function (x) { Object.keys(x.domains).forEach(function (d) { var v = x.domains[d], o = agg[d] || (agg[d] = { d: d, c: 0, t: 0 }); o.c += v.c || 0; o.t += v.t || 0; }); });
    var list = Object.keys(agg).map(function (k) { return agg[k]; }).filter(function (o) { return o.t >= 4 && o.c / o.t < 0.8; }).sort(function (a, b) { return a.c / a.t - b.c / b.t; });
    if (!list.length) return null;
    var d = list[0].d, sec = BANK.math.some(function (q) { return q.dom === d; }) ? 'math' : BANK.rw.some(function (q) { return q.dom === d; }) ? 'rw' : '';
    return sec ? { sec: sec, dom: d } : null;
  }
  function quizTarget(opt) {
    if (opt.sk) { var f = findSkill(opt.sk); if (f) return f; }
    var w = weakSpots(), all = w.rw.concat(w.math).sort(function (a, b) { return a.c / a.t - b.c / b.t; });
    if (all.length) return { sec: all[0].sec, sk: all[0].sk, why: 'weak' };
    var d = weakDomain(); if (d) { d.why = 'mock'; return d; }
    return { mix: true };
  }
  function pickQuiz(t) {
    var at = practiceLog(), used = json(USED) || {};
    function pool(sec, fresh) {
      return BANK[sec].filter(function (q) {
        if (t.sk && q.sk !== t.sk || t.dom && q.dom !== t.dom || !usable(q)) return false;
        var k = sec + ':' + q.n, r = at[k];
        return fresh ? !(r && (r.s || r.tries)) && !used[k] : !!(r && r.s === 'bad');   // never seen; else a second go at a miss
      });
    }
    function take(sec, n) {
      var list = shuffle(pool(sec, true)); if (list.length < n) list = list.concat(shuffle(pool(sec, false)));
      var got = [];
      ['E', 'M', 'M', 'H', 'H'].slice(0, n).forEach(function (d) {
        if (!list.length) return;
        var i = 0; for (var j = 0; j < list.length; j++) if (list[j].d === d) { i = j; break; }
        got.push(list.splice(i, 1)[0]);
      });
      return got.sort(function (a, b) { return DL.indexOf(a.d) - DL.indexOf(b.d); }).map(function (q) { return sec + ':' + q.n; });
    }
    return t.mix ? take('rw', 3).concat(take('math', 2)) : take(t.sec, QUIZ_N);
  }
  function quizIntro(t, n) {
    if (t.mix) return 'Here’s a ' + n + '-question warm-up from both sections. Once you’ve answered some Practice questions, I’ll aim quizzes at your weak spots.';
    var name = '**' + (t.sk || t.dom) + '**';
    return (t.why === 'weak' ? 'Your weakest skill right now is ' + name + '. ' : t.why === 'mock' ? name + ' cost you the most in your recent mocks. ' : '') +
      'Here ' + (n === 1 ? 'is 1 question' : 'are ' + n + ' questions') + (t.why ? '' : ' on ' + name) + ' you haven’t seen, easier ones first. Tap an answer to check it.';
  }
  function startQuiz(c, opt) {
    opt = opt || {};
    busy = true; setSend();
    var w = node('<div class="m-a"><div class="mark sm" aria-hidden="true">i</div><div class="dots3" role="status" aria-label="Getting your questions"><b></b><b></b><b></b></div></div>');
    $('#aiCol').appendChild(w); toBottom();
    banks().then(function () {
      var t = quizTarget(opt), items = pickQuiz(t);
      w.remove(); busy = false; setSend();
      if (!items.length) { push(c, { r: 'a', t: 'You’ve answered every ' + (t.sk || t.dom || '') + ' question I have. Try another skill, or ask me for a full mock.' }); return; }
      if (!opt.quiet) push(c, { r: 'a', t: quizIntro(t, items.length) });
      var m = { r: 'q', id: uid(6), title: t.mix ? 'Warm-up quiz' : (t.sk || t.dom), sec: t.sec || '', sk: t.sk || '', dom: t.dom || '', items: items, i: 0, ans: {}, at: now() };
      reveal(push(c, m), 'start');
    }, function () {
      w.remove(); busy = false; setSend();
      push(c, { r: 'a', err: true, t: 'I couldn’t open the questions. Check your connection and try again.' });
    });
  }
  function quizHtml(m) {
    var n = m.items.length, ok = 0, dots = '', loaded = !!(INDEX.rw && INDEX.math), ready = m.items.every(function (k) { return qOf(k); });
    m.items.forEach(function (k, j) { var a = m.ans[j]; if (a && a.ok) ok++; dots += '<i class="' + (a ? (a.ok ? 'ok' : 'bad') : '') + (j === m.i ? ' now' : '') + '"></i>'; });
    var head = '<div class="qz-top"><span class="qz-ic" aria-hidden="true">' + I.quiz + '</span><div><b>' + esc(m.title) + '</b><span>' +
      (m.i >= n ? ok + ' of ' + n + ' right' : 'Question ' + (m.i + 1) + ' of ' + n) + '</span></div><span class="qz-dots" aria-hidden="true">' + dots + '</span></div>';
    var body = !ready ? '<p class="qz-load">' + (loaded ? 'These questions aren’t available any more.' : 'Opening your questions…') + '</p>' : m.i >= n ? quizSum(m, ok) : quizQ(m);
    return '<div class="qz" data-qz="' + esc(m.id) + '" role="group" aria-label="Quiz: ' + esc(m.title) + '">' + head + body + '</div>';
  }
  function quizQ(m) {
    var key = m.items[m.i], q = qOf(key), got = m.ans[m.i], k = keyOf(q), h = '';
    h += '<div class="qz-q"><div class="qz-meta"><span>' + DIFF[q.d] + '</span>' + (m.sk ? '' : '<span>' + esc(q.sk) + '</span>') + '</div>' +
      (q.p ? '<div class="qz-p">' + q.p + '</div>' : '') + '<div class="qz-prompt">' + q.q + '</div>';
    if (q.t === 'mcq') {
      h += '<div class="qz-cs">' + q.c.map(function (c, j) {
        var L = 'ABCD'.charAt(j), cls = got ? (L === k ? ' ok' : L === got.a ? ' bad' : ' dim') : '';
        return '<button type="button" class="qz-c' + cls + '" data-qa="' + L + '"' + (got ? ' disabled' : '') + '><span class="L">' + L + '</span><span class="ct">' + c + '</span></button>';
      }).join('') + '</div>';
    } else if (got) {
      h += '<div class="qz-spr"><span class="' + (got.ok ? 'ok' : 'bad') + '">Your answer: <b>' + esc(got.a) + '</b></span>' + (got.ok ? '' : '<span class="ok">Correct: <b>' + esc(k[0]) + '</b></span>') + '</div>';
    } else {
      h += '<div class="qz-spr"><input class="qz-in" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="7" placeholder="Your answer" aria-label="Your answer"><button type="button" class="pill dark" data-qcheck>Check</button></div>';
    }
    if (got) {
      var last = m.i === m.items.length - 1;
      h += '<div class="qz-fb ' + (got.ok ? 'ok' : 'bad') + '" role="status"><span class="ic" aria-hidden="true">' + (got.ok ? I.check : I.x) + '</span><b>' +
        (got.ok ? ['Correct!', 'Nice, that’s right.', 'Yes, that’s it.'][m.i % 3] : 'Not quite. The answer is ' + esc(q.t === 'mcq' ? k : k[0]) + '.') + '</b></div>' +
        (q.x ? '<details class="qz-x"' + (got.ok ? '' : ' open') + '><summary>Explanation</summary><div>' + q.x + '</div></details>' : '') +
        '<div class="acts"><button type="button" class="pill dark" data-qn>' + (last ? 'See my score' : 'Next question') + '</button>' +
        (got.ok ? '' : '<button type="button" class="pill" data-qw="' + m.i + '">Ask AI why</button>') + '</div>';
    }
    return h + '</div>';
  }
  function quizSum(m, ok) {
    var n = m.items.length;
    var rows = m.items.map(function (key, j) {
      var a = m.ans[j] || {}, q = qOf(key);
      return '<div class="qz-row ' + (a.ok ? 'ok' : 'bad') + '"><span class="ic" aria-hidden="true">' + (a.ok ? I.check : I.x) + '</span><span class="t">Question ' + (j + 1) + ' · ' + DIFF[q.d] + (m.sk ? '' : ' · ' + esc(q.sk)) + '</span>' +
        (a.ok ? '' : '<button type="button" class="pill" data-qw="' + j + '">Ask AI why</button>') + '</div>';
    }).join('');
    return '<div class="qz-sum"><h3>' + ok + ' of ' + n + ' right</h3><p>' + (ok === n ? 'Perfect. Ready for a few more?' : ok / n >= 0.6 ? 'Good work. Ask me about the ones you missed.' : 'This one needs more practice. Ask me why you missed them, then try a few more.') + '</p>' +
      '<div class="qz-rows">' + rows + '</div><div class="acts"><button type="button" class="pill dark" data-qm>' + (m.sk || m.dom ? '5 more on ' + esc(m.sk || m.dom) : '5 more questions') + '</button></div>' +
      '<p class="qz-note">These answers count in your Practice progress.</p></div>';
  }
  function msgById(id) { var c = cur(); if (!c) return null; for (var i = 0; i < c.msgs.length; i++) if (c.msgs[i].id === id) return c.msgs[i]; return null; }
  function redraw(m, focus) {
    var old = $app.querySelector('[data-qz="' + m.id + '"]'); if (!old) return null;
    var el = node(quizHtml(m)); old.replaceWith(el); math(el);
    var to = focus === 'top' ? el : focus === 'fb' ? el.querySelector('.qz-q .acts') || el.querySelector('.qz-fb') : null;   // feedback, explanation and Next in view
    if (to) reveal(to, focus === 'top' ? 'start' : 'end');
    return el;
  }
  function answerQuiz(m, a) {
    var key = m.items[m.i], q = qOf(key); if (!q || m.ans[m.i]) return;
    var k = keyOf(q), ok = q.t === 'mcq' ? a === k : C.isSprCorrect(a, k);
    m.ans[m.i] = { a: a, ok: !!ok };
    recordPractice(key, a, !!ok);
    save(); redraw(m, 'fb');
  }
  function nextQuiz(m) {
    m.i = Math.min(m.items.length, m.i + 1); save();
    if (m.i >= m.items.length) planQuizDone(m);
    redraw(m, 'top');
  }
  // a quiz answer is a Practice answer too (first try counts), so Practice, Home and weak spots see it
  function recordPractice(key, a, ok) {
    var P = json('isatprep:practice:v1'); if (!P || P.v !== 1) P = { v: 1, at: {} };
    P.at = P.at || {};
    var r = P.at[key] || (P.at[key] = { s: '', ms: 0 });
    if (r.s === 'ok' || r.s === 'okr') return;
    r.a = a; r.tries = (r.tries || 0) + 1; r.m = 'ai'; r.when = now(); r.rev = true;
    if (ok) { r.s = r.wrongOnce ? 'okr' : 'ok'; if (r.first == null) r.first = 'ok'; r.last = 'ok'; }
    else { r.wrongOnce = true; if (r.first == null) r.first = 'bad'; if (r.s !== 'to') r.s = 'bad'; r.last = 'bad'; r.wr = (r.wr || []).concat([a]); r.showX = true; }
    if (P.sync) P.sync.dirty = true;
    Store.set('isatprep:practice:v1', JSON.stringify(P));
  }
  function hydrate() {   // a saved chat with a quiz needs the question bank to show it
    var c = cur(); if (!c || !c.msgs.some(function (m) { return m.r === 'q'; }) || INDEX.rw && INDEX.math) return;
    banks().then(function () { if (cur() !== c) return; c.msgs.forEach(function (m) { if (m.r === 'q') redraw(m); }); toBottom(); }, function () {
      Array.prototype.forEach.call($app.querySelectorAll('.qz-load'), function (p) { p.textContent = 'Couldn’t open these questions. Check your connection, then open this chat again.'; });
    });
  }

  /* ------------------------------------------------------------------ "Ask AI why": a chat about one question */
  function plain(html) {
    var d = document.createElement('div');
    d.innerHTML = String(html || '').replace(/<img[^>]*>/gi, ' [figure] ').replace(/<\/(p|div|li|tr|h\d)>|<br\s*\/?>/gi, '\n')
      .replace(/<u>/gi, '[underlined: ').replace(/<\/u>/gi, ']');
    return d.textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  }
  function rightOf(h) { return h.ok != null ? !!h.ok : !!h.chosen && h.chosen === h.correct; }   // the mock says; quizzes compare letters
  function aiQuestion(h) {
    return { where: h.where || '', section: h.section || '', skill: h.skill || h.domain || '', passage: plain(h.passage).slice(0, 3000), prompt: plain(h.prompt).slice(0, 1200),
      choices: (h.choices || []).map(function (x) { return plain(x).slice(0, 400); }), correct: String(h.correct || ''), chosen: String(h.chosen || '') + (h.chosen && rightOf(h) ? ' (correct)' : ''),
      explanation: plain(h.explanation).slice(0, 2500) };
  }
  function askAbout(h, here) {
    if (busy || !h || !h.prompt) return;
    if (!here) A.cur = null;
    var text = !h.chosen ? 'How do I solve this one?' : rightOf(h) ? 'Explain this question to me' : 'Why is my answer wrong?';
    var c = ensureChat('Question · ' + (h.skill || h.where || 'SAT'));
    c.q = aiQuestion(h);
    push(c, { r: 'x', h: h });
    push(c, { r: 'u', t: text });
    ask(c, text);
  }
  function quizAsk(m, j) {
    var key = m.items[j], q = qOf(key), a = m.ans[j] || {}; if (!q) return;
    var k = keyOf(q);
    askAbout({ where: 'Quiz · ' + m.title + ' · Question ' + (j + 1), section: key.indexOf('rw:') === 0 ? 'Reading and Writing' : 'Math', skill: q.sk, domain: q.dom,
      passage: q.p || '', prompt: q.q, choices: q.t === 'mcq' ? q.c.slice() : [], correct: q.t === 'mcq' ? k : k[0], chosen: a.a || '', ok: !!a.ok, explanation: q.x || '' }, true);
  }
  function ctxHtml(m) {
    var h = m.h || {}, wrong = !!h.chosen && !rightOf(h);
    var ch = (h.choices || []).map(function (c, j) { var L = 'ABCD'.charAt(j); return '<li class="' + (L === h.correct ? 'ok' : L === h.chosen ? 'bad' : '') + '"><b>' + L + '</b><span>' + c + '</span></li>'; }).join('');
    return '<div class="qx"><div class="qz-top"><span class="qz-ic" aria-hidden="true">' + I.help + '</span><div><b>' + esc(h.where || 'A question') + '</b><span>' + esc([h.section, h.skill].filter(Boolean).join(' · ')) + '</span></div></div>' +
      '<details class="qx-d"><summary>Show the question</summary><div class="qx-body">' + (h.passage ? '<div class="qz-p">' + h.passage + '</div>' : '') + '<div class="qz-prompt">' + h.prompt + '</div>' +
      (ch ? '<ol class="qx-cs">' + ch + '</ol>' : '') + '</div></details>' +
      '<div class="qx-ans"><span class="' + (wrong ? 'bad' : h.chosen ? 'ok' : '') + '">Your answer: <b>' + esc(h.chosen || 'blank') + '</b></span>' + (wrong || !h.chosen ? '<span class="ok">Correct: <b>' + esc(h.correct) + '</b></span>' : '') + '</div></div>';
  }

  /* ------------------------------------------------------------------ study plans (a daily checklist; Home shows today) */
  function addDays(d, n) { var p = d.split('-'), x = new Date(+p[0], +p[1] - 1, +p[2] + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); }
  function daysBetween(a, b) { var p = a.split('-'), q = b.split('-'); return Math.round((new Date(+q[0], +q[1] - 1, +q[2]) - new Date(+p[0], +p[1] - 1, +p[2])) / 864e5); }
  function dayLabel(d) { var p = d.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function dayOf(ts) { var x = new Date(ts); return isNaN(x) ? '' : x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); }
  function member() { var a = acct(); return !a || !a.isMember || a.isMember(); }
  function rankSkills(sec) {   // weakest first: Practice first tries, else the area's mock results, else unknown (in the middle)
    var have = {}, at = practiceLog(), by = {}, dom = {};
    BANK[sec].forEach(function (q) { if (usable(q)) { var s = have[q.sk] || (have[q.sk] = { sk: q.sk, dom: q.dom, n: 0 }); s.n++; } });
    Object.keys(at).forEach(function (k) { var r = at[k], p = k.split(':'), q = p[0] === sec && INDEX[sec][p[1]]; if (!q || !r || !r.s) return; var o = by[q.sk] || (by[q.sk] = { c: 0, t: 0 }); o.t++; if (r.s === 'ok') o.c++; });
    finished().slice(-3).forEach(function (x) { Object.keys(x.domains).forEach(function (d) { var v = x.domains[d], o = dom[d] || (dom[d] = { c: 0, t: 0 }); o.c += v.c || 0; o.t += v.t || 0; }); });
    return Object.keys(have).map(function (k) { return have[k]; }).filter(function (s) { return s.n >= 8; }).map(function (s) {
      var p = by[s.sk], d = dom[s.dom]; s.acc = p && p.t >= 3 ? p.c / p.t : d && d.t >= 4 ? d.c / d.t : 0.62; return s;
    }).sort(function (a, b) { return a.acc - b.acc || b.n - a.n; });
  }
  function makePlan(c, weeks, quiet) {
    weeks = Math.max(1, Math.min(8, +weeks || 4));
    busy = true; setSend();
    banks().then(function () {
      var rw = rankSkills('rw'), mt = rankSkills('math'); if (!rw.length || !mt.length) throw new Error('bank');
      var P = { v: 1, id: uid(6), weeks: weeks, start: today(), at: now(), done: {}, w: [] };
      for (var w = 0; w < weeks; w++) P.w.push({ rw: [rw[(2 * w) % rw.length].sk, rw[(2 * w + 1) % rw.length].sk], math: [mt[(2 * w) % mt.length].sk, mt[(2 * w + 1) % mt.length].sk] });
      A.plan = P; save();
      busy = false; setSend();
      if (!quiet) push(c, { r: 'a', t: 'Here’s your ' + weeks + '-week plan, built from your results. Each weekday has two short quizzes on your weakest skills' +
        (member() ? ', and day 6 of every week is a full mock.' : '.') + ' Tasks tick off by themselves when you finish them, and Home shows what’s next.' });
      push(c, { r: 'p', pid: P.id });
    }).catch(function () { busy = false; setSend(); push(c, { r: 'a', err: true, t: 'I couldn’t make the plan right now. Check your connection and try again.' }); });
  }
  // the tasks of one date: weekdays two quizzes (Reading and Writing + Math), day 6 a full mock, day 7 rest
  function planDay(P, d) {
    var i = daysBetween(P.start, d); if (i < 0 || i >= P.weeks * 7 || !P.w) return null;
    var w = P.w[Math.floor(i / 7)], k = i % 7, t;
    if (k === 5) t = member() ? [{ k: 'mock' }] : [{ k: 'quiz', sec: 'rw', sk: w.rw[0] }, { k: 'quiz', sec: 'math', sk: w.math[0] }];
    else if (k === 6) t = [{ k: 'rest' }];
    else t = [{ k: 'quiz', sec: 'rw', sk: w.rw[[0, 1, 0, 1, 0][k]] }, { k: 'quiz', sec: 'math', sk: w.math[[0, 1, 1, 0, 1][k]] }];
    t.forEach(function (x, j) { x.id = d + '|' + j; x.done = x.k === 'rest' || !!(P.done || {})[x.id] || x.k === 'mock' && finished().some(function (f) { return dayOf(f.at) === d; }); });
    return { i: i, week: Math.floor(i / 7) + 1, tasks: t };
  }
  function taskText(t) { return t.k === 'quiz' ? '5 questions: ' + t.sk : t.k === 'mock' ? 'A full mock' : 'Rest day. A word game counts, if you like.'; }
  function planHtml(m) {
    var P = A.plan;
    if (!P || P.id !== m.pid) return '<div class="pl gone"><p>This plan was replaced by a newer one.</p></div>';
    var d = today(), D = planDay(P, d), end = addDays(P.start, P.weeks * 7 - 1);
    var tasks = D ? D.tasks.map(function (t) {
      var go = t.done || t.k === 'rest' ? '' : t.k === 'mock' ? '<a class="pill dark" href="mocks.html">Open mocks</a>' : '<button type="button" class="pill dark" data-pgo="' + esc(t.sec + '|' + t.sk) + '">Start</button>';
      return '<div class="pl-t' + (t.done ? ' done' : '') + '">' + (t.k === 'rest' ? '<span class="ck" aria-hidden="true">' + I.check + '</span>' :
        '<button type="button" class="ck" data-pk="' + esc(t.id) + '" aria-pressed="' + t.done + '" aria-label="' + (t.done ? 'Mark as not done' : 'Mark as done') + '">' + I.check + '</button>') +
        '<span class="lb">' + esc(taskText(t)) + '</span>' + go + '</div>';
    }).join('') : '<p class="pl-none">' + (d > end ? 'This plan is finished. Ask me for a new one.' : 'Your plan starts on ' + dayLabel(P.start) + '.') + '</p>';
    var weeksH = P.w.map(function (w, j) { return '<li' + (D && D.week === j + 1 ? ' class="on"' : '') + '><b>Week ' + (j + 1) + '</b><span>' + esc(w.rw.join(', ')) + '</span><span>' + esc(w.math.join(', ')) + '</span></li>'; }).join('');
    return '<div class="pl" data-pl="' + esc(P.id) + '"><div class="qz-top"><span class="qz-ic" aria-hidden="true">' + I.cal + '</span><div><b>Your ' + P.weeks + '-week plan</b><span>' + dayLabel(P.start) + ' to ' + dayLabel(end) + '</span></div></div>' +
      '<h4>' + (D ? 'Today · day ' + (D.i + 1) + ' of ' + P.weeks * 7 : 'Today') + '</h4><div class="pl-ts">' + tasks + '</div>' +
      '<details class="pl-w"><summary>See all ' + P.weeks + ' weeks</summary><ol>' + weeksH + '</ol></details></div>';
  }
  function repaintPlans() { Array.prototype.forEach.call($app.querySelectorAll('.pl[data-pl]'), function (el) { el.replaceWith(node(planHtml({ pid: el.getAttribute('data-pl') }))); }); }
  function togglePlan(id) { var P = A.plan; if (!P) return; P.done = P.done || {}; if (P.done[id]) delete P.done[id]; else P.done[id] = 1; save(); repaintPlans(); }
  function planQuizDone(m) {
    var P = A.plan, D = P && planDay(P, today()); if (!D) return;
    for (var j = 0; j < D.tasks.length; j++) { var t = D.tasks[j]; if (t.k === 'quiz' && !t.done && t.sk === m.sk) { P.done[t.id] = 1; save(); repaintPlans(); return; } }
  }

  /* ------------------------------------------------------------------ photos of a question */
  function shrink(img, max, q) {
    var w = img.naturalWidth, h = img.naturalHeight, s = Math.min(1, max / Math.max(w, h)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(h * s));
    var x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', q);
  }
  function readPhoto(file) {
    if (!file || !/^image\//.test(file.type || 'image/')) return;
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var big = shrink(img, 1600, 0.82); if (big.length > 2000000) big = shrink(img, 1200, 0.7);
      pic = { mime: 'image/jpeg', data: big.split(',')[1], thumb: shrink(img, 360, 0.72) };
      URL.revokeObjectURL(url); paintAtt(); setSend(); var i = $('#aiIn'); if (i && !touch) i.focus();
    };
    img.onerror = function () { URL.revokeObjectURL(url); };
    img.src = url;
  }
  function paintAtt() {
    var el = $('#aiAtt'); if (!el) return;
    el.hidden = !pic;
    el.innerHTML = pic ? '<span class="att-img"><img src="' + pic.thumb + '" alt="Your photo"><button type="button" data-a="unpic" aria-label="Remove the photo">' + I.x + '</button></span><span class="att-tx">Add a note, or just send it</span>' : '';
  }

  /* ------------------------------------------------------------------ links into the chat: ?go=quiz | plan | ask */
  function entry() {
    var p; try { p = new URLSearchParams(location.search); } catch (e) { return; }
    var go = p.get('go'); if (!go) return;
    try { history.replaceState(history.state, '', location.pathname); } catch (e) { }
    A.cur = null; save(); paint();
    if (go === 'quiz') send(p.get('sk') ? 'Quiz me on ' + p.get('sk') : 'Quiz me on my weak spots', 'quiz', { sec: p.get('sec') || '', sk: p.get('sk') || '' });
    else if (go === 'plan') send('Make me a ' + weeksIn((p.get('weeks') || '4') + ' weeks') + '-week study plan', 'plan');
    else if (go === 'ask') { var h = json(HAND); Store.del(HAND); if (h && h.q && now() - (h.at || 0) < 3600000) askAbout(h.q); }
  }

  /* ------------------------------------------------------------------ events */
  function bind() {
    $app.addEventListener('click', function (e) {
      var t = e.target.closest('[data-a],[data-s],[data-c],[data-qa],[data-qcheck],[data-qn],[data-qw],[data-qm],[data-pk],[data-pgo]'); if (!t) return;
      var a = t.getAttribute('data-a'), ai = $('#ai');
      var qz = t.closest('[data-qz]'), qm = qz && msgById(qz.getAttribute('data-qz'));
      if (qm) {
        if (t.hasAttribute('data-qa')) { answerQuiz(qm, t.getAttribute('data-qa')); return; }
        if (t.hasAttribute('data-qcheck')) { var inp = qz.querySelector('.qz-in'), v = inp && inp.value.trim(); if (v) answerQuiz(qm, v); else if (inp) inp.focus(); return; }
        if (t.hasAttribute('data-qn')) { nextQuiz(qm); return; }
        if (t.hasAttribute('data-qw')) { quizAsk(qm, +t.getAttribute('data-qw')); return; }
        if (t.hasAttribute('data-qm')) { if (!busy) startQuiz(cur(), { sk: qm.sk || qm.dom, quiet: true }); return; }
      }
      if (t.hasAttribute('data-pk')) { togglePlan(t.getAttribute('data-pk')); return; }
      if (t.hasAttribute('data-pgo')) { var g = t.getAttribute('data-pgo').split('|'); send('Quiz me on ' + g[1], 'quiz', { sec: g[0], sk: g[1] }); return; }
      if (a === 'photo') { if (!busy) $('#aiFile').click(); return; }
      if (a === 'unpic') { pic = null; paintAtt(); setSend(); return; }
      if (a === 'menu') { ai.classList.add('open'); return; }
      if (a === 'close') { ai.classList.remove('open'); return; }
      if (a === 'new') { if (busy) return; A.cur = null; save(); ai.classList.remove('open'); paint(); $('#aiIn').focus(); return; }
      if (t.hasAttribute('data-s')) { var s = SUGG[+t.getAttribute('data-s')]; if (s.kind === 'photo') { if (!busy) $('#aiFile').click(); } else send(s.label, s.kind); return; }
      if (t.hasAttribute('data-c')) { if (busy) return; A.cur = t.getAttribute('data-c'); save(); ai.classList.remove('open'); paint(); }
    });
    $('#aiForm').addEventListener('submit', function (e) {
      e.preventDefault(); var i = $('#aiIn'), v = i.value;
      if ((!v.trim() && !pic) || busy) return;
      var p = pic; pic = null; paintAtt();
      i.value = ''; grow(); setSend(); send(v, null, p ? { image: p } : null);
    });
    $('#aiFile').addEventListener('change', function () { readPhoto(this.files && this.files[0]); this.value = ''; });
    $app.addEventListener('keydown', function (e) {   // Enter checks a typed (grid-in) quiz answer
      if (e.key !== 'Enter' || !e.target.classList || !e.target.classList.contains('qz-in')) return;
      e.preventDefault(); var b = e.target.parentNode.querySelector('[data-qcheck]'); if (b) b.click();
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

  function start() { frame(); bind(); paint(); entry(); }
  if (window.IsatGate) IsatGate(start); else start();
})();
