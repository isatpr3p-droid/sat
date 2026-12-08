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
  // the AI's text: paragraphs, "- " and "1." lists (also right under a line of text), **bold**, *italic*; the rest stays plain
  function md(t) {
    var inl = function (s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w$\\])\*(?=\S)([^*\n]+?)\*(?![\w*])/g, '$1<i>$2</i>'); };
    return String(t || '').trim().split(/\n{2,}/).map(function (block) {
      var out = '', para = [], list = [], ord = false;
      function flushP() { if (para.length) out += '<p>' + para.map(inl).join('<br>') + '</p>'; para = []; }
      function flushL() { if (list.length) out += (ord ? '<ol>' : '<ul>') + list.map(function (l) { return '<li>' + inl(l) + '</li>'; }).join('') + (ord ? '</ol>' : '</ul>'); list = []; }
      block.split('\n').forEach(function (l) {
        var m = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(l);
        if (m) { flushP(); if (list.length && !!m[1] !== ord) flushL(); ord = !!m[1]; list.push(m[2]); }
        else { flushL(); if (l.trim()) para.push(l); }
      });
      flushP(); flushL();
      return out;
    }).join('');
  }

  var I = {
    menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h8"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>',
    target: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
    help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><path d="M12 17h.01"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    mocks: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    photo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5h3.2L9 6h6l1.8 2.5H20V19H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg>',
    quiz: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 11.5l3 3 8-8"/><path d="M20 12.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h10"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
    retry: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
    chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>',
    good: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v10H4V10zM7 10l4-6.5a1.9 1.9 0 0 1 3.4 1.5L13.5 10H19a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.8 20H7"/></svg>',
    bad: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 14V4h3v10zM17 14l-4 6.5a1.9 1.9 0 0 1-3.4-1.5l.9-5H5a2 2 0 0 1-2-2.3l1.2-6A2 2 0 0 1 6.2 4H17"/></svg>'
  };
  // start screen: where the student stands (last mock, target, test date, weakest skill) and three things to do next
  var IDEAS = [];
  // while the AI works: a changing word on top, the steps it is taking underneath
  var VERBS = ['Thinking', 'Pondering', 'Fathoming', 'Scrutinizing', 'Mulling it over', 'Connecting the dots', 'Double-checking'];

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
  var busy = false, left = null, pic = null, pending = null, warmed = 0, editing = null;

  // what the student is aiming for: a target score and an SAT date (this device). They set it on the start screen,
  // or the AI picks it up when they mention it in a chat.
  var GOAL = 'isatprep:goal';
  function goal() { var g = json(GOAL) || {}; return { score: +g.score || 0, date: /^\d{4}-\d\d-\d\d$/.test(g.date || '') ? g.date : '' }; }
  function setGoal(p) {
    if (!p) return false;
    var g = goal(), ch = false;
    if (+p.score >= 400 && +p.score <= 1600) { g.score = Math.round(+p.score / 10) * 10; ch = true; }
    if (/^\d{4}-\d\d-\d\d$/.test(p.date || '')) { var n = daysBetween(today(), p.date); if (n >= 0 && n <= 800) { g.date = p.date; ch = true; } }
    if (ch) { g.at = now(); Store.set(GOAL, JSON.stringify(g)); }
    return ch;
  }
  function daysLeft() { var g = goal(), n = g.date ? daysBetween(today(), g.date) : null; return n != null && n >= 0 ? n : null; }
  function planWeeks() { var d = daysLeft(); return d ? Math.max(1, Math.min(8, Math.ceil(d / 7))) : 4; }
  function firstName() { var a = acct(), n = Store.get('isatprep:name') || (a && a.displayName && a.displayName()) || ''; return String(n).trim().split(/\s+/)[0].slice(0, 20); }

  /* ------------------------------------------------------------------ the screen */
  function frame() {
    $app.innerHTML = '<div class="ai" id="ai">' +
      '<nav class="dr" id="aiDr" aria-label="Your chats"><div class="dr-hd"><a class="brand" href="home.html">isatprep</a></div>' +
        '<button class="c" data-a="new">' + I.edit + '<span>New chat</span></button>' +
        '<label class="dr-q">' + I.search + '<span class="sr">Search chats</span><input id="aiQ" type="search" placeholder="Search chats" autocomplete="off"></label>' +
        '<div class="list" id="aiList"></div>' +
        '<div class="dr-ft"><a href="home.html">' + I.home + 'Home</a><a href="mocks.html">' + I.mocks + 'Mocks</a><a href="practice.html">' + I.target + 'Practice</a></div></nav>' +
      '<div class="dr-bg" data-a="close"></div>' +
      '<div class="ai-main">' +
      '<header class="ai-top"><button class="ib mn" data-a="menu" aria-label="Your chats">' + I.menu + '</button>' +
        '<div class="ai-ttl" id="aiTtl">isatprep AI</div><button class="ib nw" data-a="new" aria-label="New chat">' + I.edit + '</button></header>' +
      '<main class="ai-scroll" id="aiScroll"><div class="ai-col" id="aiCol" aria-live="polite"></div></main>' +
      '<div class="ai-comp"><button type="button" class="ai-down" id="aiDown" data-a="down" aria-label="Go to the newest message" hidden>' + I.down + '</button>' +
        '<form class="box" id="aiForm"><div class="edn" id="aiEdn" hidden><span>' + I.edit + 'Editing your message</span><button type="button" data-a="edx">Cancel</button></div>' +
        '<div class="att" id="aiAtt" hidden></div><label class="sr" for="aiIn">Message</label>' +
        '<textarea id="aiIn" rows="1" placeholder="Ask anything about the SAT" enterkeyhint="send"></textarea>' +
        '<div class="row"><button type="button" class="ib ph" id="aiPlusBtn" data-a="plus" aria-label="Add a photo, quiz, plan or mock" aria-haspopup="menu" aria-expanded="false" aria-controls="aiPlus">' + I.plus + '</button>' +
        '<input type="file" id="aiFile" accept="image/*" hidden><span class="quota" id="aiQuota"></span><button class="ai-send" id="aiSend" type="submit" aria-label="Send" disabled>' + I.send + '</button></div>' +
        '<div class="plus" id="aiPlus" role="menu" aria-label="Add to your message" hidden></div></form>' +
        '<p class="ai-note">isatprep AI can make mistakes. The explanations in each mock are checked.</p></div>' +
      '</div></div>';
  }
  // the + menu in the message box
  function plusHtml() {
    var m = MOCKS_PER_DAY - mocksToday(), d = daysLeft();
    var it = function (a, ic, b, t) { return '<button type="button" role="menuitem" data-a="' + a + '"><span class="pi">' + ic + '</span><span class="pt"><b>' + b + '</b><span>' + t + '</span></span></button>'; };
    return it('photo', I.photo, 'Photo of a question', 'Take one or pick from your photos') +
      it('pquiz', I.target, 'Quiz me', '5 questions on your weak spot') +
      it('pplan', I.cal, 'Study plan', d != null ? 'Week by week until your test' : 'Two skills a week, from your results') +
      it('pmock', I.mocks, 'Build a full mock', m > 0 ? 'From questions you haven’t seen' : 'Today’s free mock is used');
  }
  function plus(open) {
    var p = $('#aiPlus'), b = $('#aiPlusBtn'); if (!p) return;
    if (open == null) open = p.hidden;
    if (open === !p.hidden) return;
    if (open) p.innerHTML = plusHtml();
    p.hidden = !open; b.setAttribute('aria-expanded', String(open)); b.classList.toggle('on', open);
    if (open && !touch) { var f = p.querySelector('button'); if (f) f.focus(); }
  }
  function greet() { var h = new Date().getHours(); return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening'; }
  function weakest() {   // Practice's weakest skill (saved when a mock is built), else the weakest area in the last mocks
    var m = A.weak && A.weak[0] && /^(.*) (\d+) of (\d+) right$/.exec(A.weak[0]);
    if (m && +m[3]) return { name: m[1], pct: Math.round(100 * m[2] / m[3]), skill: true };
    var dom = {}, best = null;
    finished().slice(-3).forEach(function (x) { Object.keys(x.domains).forEach(function (d) { var v = x.domains[d], o = dom[d] || (dom[d] = { c: 0, t: 0 }); o.c += v.c || 0; o.t += v.t || 0; }); });
    Object.keys(dom).forEach(function (d) { var o = dom[d]; if (o.t >= 4 && (!best || o.c / o.t < best.r)) best = { name: d, r: o.c / o.t }; });
    return best && best.r < 0.85 ? { name: best.name, pct: Math.round(100 * best.r) } : null;
  }
  function spark(list, w, h) {
    var lo = Math.min.apply(null, list), hi = Math.max.apply(null, list), span = Math.max(40, hi - lo), base = (hi + lo) / 2 - span / 2, n = list.length;
    var pts = list.map(function (v, i) { return [Math.round(4 + i * (w - 8) / Math.max(1, n - 1)), Math.round(h - 6 - (v - base) / span * (h - 12))]; });
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Your last ' + n + ' mocks: ' + list.join(', ') + '"><polyline points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '"/>' +
      pts.map(function (p, i) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (i === n - 1 ? 3.5 : 2.5) + '"' + (i === n - 1 ? ' class="on"' : '') + '/>'; }).join('') + '</svg>';
  }
  function hello() {
    var h = finished(), g = goal(), dl = daysLeft(), nm = firstName(), last = h[h.length - 1], prev = h[h.length - 2], wk = weakest(), weeks = planWeeks();
    var sub = dl === 0 ? 'Your SAT is today. You’ve got this.' : dl != null ? dl + ' day' + (dl === 1 ? '' : 's') + ' to your SAT.' : last ? 'Here’s where you are.' : 'Let’s get you ready for the SAT.';
    var lastH = last ? '<span class="lb">Last mock</span><b class="big">' + last.total + '</b>' +
        (prev ? '<span class="dl' + (last.total >= prev.total ? ' up' : '') + '">' + (last.total >= prev.total ? '+' : '−') + Math.abs(last.total - prev.total) + ' since ' + dayLabel(dayOf(prev.at)) + '</span>' : '<span class="dl">Your first mock</span>')
      : '<span class="lb">No mocks yet</span><span class="nm">Your first mock gives you a starting score.</span><a class="pill sm" href="mocks.html">Open mocks</a>';
    var trend = h.length >= 2 ? '<div class="cc-tr"><span class="lb">Your last ' + Math.min(5, h.length) + ' mocks</span>' + spark(h.slice(-5).map(function (x) { return x.total; }), 200, 64) + '</div>' : '';
    var goalH = g.score ? '<span class="lb">Target<button type="button" class="lk" data-a="goal">Edit</button></span><b class="mid">' + g.score +
        (last ? ' <span>· ' + (last.total >= g.score ? 'reached' : (g.score - last.total) + ' to go') + '</span>' : '') + '</b>' +
        (last ? '<span class="bar"><i style="width:' + Math.max(4, Math.min(100, Math.round(100 * (last.total - 400) / Math.max(1, g.score - 400)))) + '%"></i></span>' : '') +
        (g.date ? '' : '<button type="button" class="lk" data-a="goal">Add your SAT date</button>')
      : '<span class="lb">Target</span><button type="button" class="pill sm" data-a="goal">Set your target</button>';
    var weakH = wk ? '<span class="lb">' + (wk.skill ? 'Weakest skill' : 'Weakest area') + '</span><b class="mid sm">' + esc(wk.name) + '</b><span class="dl">' + wk.pct + '% right</span>' : '';
    IDEAS = [{ t: 'Quiz me on my weak spots', k: 'quiz' }, { k: 'photo' }, { t: 'Make me a ' + weeks + '-week study plan', k: 'plan' }];
    var tile = function (i, ic, b, t) { return '<button type="button" class="ti" data-s="' + i + '"><span class="ti-ic">' + ic + '</span><span class="ti-tx"><b>' + b + '</b><span>' + t + '</span></span><span class="ti-go">' + I.chev + '</span></button>'; };
    return '<section class="ai-hello"><h1>' + greet() + (nm ? ', ' + esc(nm) : '') + '<span>' + esc(sub) + (dl ? '<em> Here’s where you are.</em>' : '') + '</span></h1>' +
      '<section class="cc" aria-label="Your SAT so far"><div class="cc-a"><div class="cc-last">' + lastH + '</div>' + trend + '</div>' +
        '<div class="cc-b" id="aiGoalBox"><div class="cc-g">' + goalH + '</div>' + (weakH ? '<div class="cc-w">' + weakH + '</div>' : '') + '</div></section>' +
      '<div class="tiles">' + tile(0, I.target, 'Quiz my weak spot', '5 questions' + (wk && wk.skill ? ' on ' + esc(wk.name) : '') + ', easier first') +
        tile(1, I.photo, 'Explain a photo', 'Snap any question, get the steps') +
        tile(2, I.cal, 'Plan my ' + weeks + ' week' + (weeks > 1 ? 's' : ''), 'Two skills a week, from your results') + '</div></section>';
  }
  function goalForm() {
    var g = goal(), box = $('#aiGoalBox'); if (!box) return;
    box.innerHTML = '<form class="gf" id="aiGoalF"><label><span>Target score</span><input id="aiGs" type="number" inputmode="numeric" min="400" max="1600" step="10" placeholder="1500" value="' + (g.score || '') + '"></label>' +
      '<label><span>SAT date</span><input id="aiGd" type="date" min="' + today() + '" value="' + g.date + '"></label>' +
      '<div class="gf-b"><button type="submit" class="pill dark sm">Save</button><button type="button" class="pill sm" data-a="goalx">Cancel</button></div></form>';
    $('#aiGoalF').addEventListener('submit', function (e) {
      e.preventDefault(); var sc = +$('#aiGs').value, d = $('#aiGd').value;
      if (sc && (sc < 400 || sc > 1600)) { $('#aiGs').focus(); return; }
      setGoal({ score: sc, date: d }); paint();
    });
    if (!touch) $('#aiGs').focus();
  }
  function secs(ms) { var s = Math.max(1, Math.round(ms / 1000)); return s + ' second' + (s === 1 ? '' : 's'); }
  function stepsHtml(list) {
    return list.map(function (s) { return '<li class="ok"><i aria-hidden="true">' + I.check + '</i><span>' + esc(s) + '</span></li>'; }).join('');
  }
  function lastU(i, all) { if (!all) return true; for (var k = all.length - 1; k >= 0; k--) if (all[k].r === 'u') return k === i; return false; }
  function msgHtml(m, i, all) {
    if (m.r === 'u') return '<div class="m-uw"><div class="m-u' + (m.img || m.imgGone ? ' pic' : '') + '">' + (m.img ? '<img src="' + esc(m.img) + '" alt="Your photo">' : m.imgGone ? '<span class="gone">' + I.photo + ' Photo</span>' : '') +
      (m.t ? '<span>' + esc(m.t) + '</span>' : '') + '</div>' + (m.t && !m.img && !m.imgGone && lastU(i, all) ? '<div class="ut"><button type="button" class="tb" data-ed aria-label="Edit and resend">' + I.edit + '</button>' +
      (m.id ? '<button type="button" class="tb" data-cp="' + esc(m.id) + '" aria-label="Copy">' + I.copy + '</button>' : '') + '</div>' : '') + '</div>';
    if (m.r === 'b') return buildHtml(m);
    if (m.r === 'q') return quizHtml(m);
    if (m.r === 'p') return planHtml(m);
    if (m.r === 'x') return ctxHtml(m);
    var acts = (m.acts || []).map(function (a) { return '<a class="pill' + (a.dark ? ' dark' : '') + '" href="' + esc(a.href) + '">' + esc(a.label) + '</a>'; }).join('');
    var last = !all || i === all.length - 1;
    var head = m.th && m.th.s && m.th.s.length ? '<details class="th"><summary><span class="mark sm" aria-hidden="true">i</span><span class="th-now">Thought for ' + secs(m.th.ms) + '</span>' +
      '<span class="chev">' + I.chev + '</span></summary><ol class="th-st">' + stepsHtml(m.th.s || []) + '</ol></details>' : '<div class="mark sm" aria-hidden="true">i</div>';
    var tools = m.th ? '<div class="tl"><button type="button" class="tb" data-cp="' + esc(m.id || '') + '" aria-label="Copy">' + I.copy + '</button>' +
        '<button type="button" class="tb' + (m.fb > 0 ? ' on' : '') + '" data-fb="1" aria-pressed="' + (m.fb > 0) + '" aria-label="Good answer">' + I.good + '</button>' +
        '<button type="button" class="tb' + (m.fb < 0 ? ' on' : '') + '" data-fb="-1" aria-pressed="' + (m.fb < 0) + '" aria-label="Bad answer">' + I.bad + '</button>' +
        (last && m.rt ? '<button type="button" class="tb" data-rt aria-label="Try again">' + I.retry + '</button>' : '') + '</div>'
      : m.err && m.rt && last ? '<div class="tl"><button type="button" class="tb wide" data-rt>' + I.retry + '<span>Try again</span></button></div>' : '';
    var nx = last && m.nx && m.nx.length ? '<div class="nx">' + m.nx.map(function (x) { return '<button type="button" class="pill sm" data-nx>' + esc(x) + '</button>'; }).join('') + '</div>' : '';
    return '<div class="m-a"' + (m.id ? ' data-mid="' + esc(m.id) + '"' : '') + '>' + head + '<div class="txt' + (m.err ? ' err' : '') + '">' + md(m.t) + '</div>' + (acts ? '<div class="acts">' + acts + '</div>' : '') + tools + nx + '</div>';
  }
  function paint() {
    var c = cur(), col = $('#aiCol');
    if (editing && (!c || c.id !== editing.cid)) endEdit(true);
    plus(false);
    $('#ai').classList.toggle('talking', !!c);
    $('#aiTtl').textContent = c ? c.title : 'isatprep AI';
    col.innerHTML = c ? c.msgs.map(msgHtml).join('') : hello();
    math(col); toBottom(); quota(); paintList(); hydrate();
  }
  function paintList() {
    var el = $('#aiList'); if (!el) return;
    var q = (($('#aiQ') || {}).value || '').trim().toLowerCase();
    var list = A.chats.filter(function (c) { return !q || (c.title + ' ' + c.msgs.map(function (m) { return m.t || ''; }).join(' ')).toLowerCase().indexOf(q) >= 0; });
    if (!list.length) { el.innerHTML = '<p class="empty">' + (q ? 'No chats match that.' : 'Your chats show up here.') + '</p>'; return; }
    var d0 = new Date(); d0.setHours(0, 0, 0, 0); var t0 = d0.getTime(), G = [['Today', []], ['This week', []], ['Earlier', []]];
    list.forEach(function (c) { var at = c.at || 0; G[at >= t0 ? 0 : at >= t0 - 6 * 864e5 ? 1 : 2][1].push(c); });
    el.innerHTML = G.filter(function (g) { return g[1].length; }).map(function (g) {
      return '<h2>' + g[0] + '</h2>' + g[1].map(function (c) { return '<button class="c' + (c.id === A.cur ? ' on' : '') + '" data-c="' + esc(c.id) + '"><span>' + esc(c.title) + '</span></button>'; }).join('');
    }).join('');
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
  // while the AI is working the send button is a Stop button
  function setSend() {
    var b = $('#aiSend'), i = $('#aiIn'), stop = !!pending; if (!b) return;
    if (b.classList.contains('stop') !== stop) { b.classList.toggle('stop', stop); b.innerHTML = stop ? I.stop : I.send; b.setAttribute('aria-label', stop ? 'Stop' : 'Send'); }
    b.disabled = !stop && (busy || !i || (!i.value.trim() && !pic));
  }
  // wakes the server up while the student is still typing, so the first answer doesn't wait for it to start
  function warm() {
    if (!CFG.resultsUrl || !window.fetch || now() - warmed < 240000) return; warmed = now();
    try { fetch(CFG.resultsUrl + (CFG.resultsUrl.indexOf('?') < 0 ? '?' : '&') + 'warm=1', { mode: 'no-cors', cache: 'no-store' }).catch(function () { }); } catch (e) { }
  }
  function grow() { var i = $('#aiIn'); if (!i) return; i.style.height = 'auto'; i.style.height = Math.min(160, i.scrollHeight) + 'px'; }

  /* ------------------------------------------------------------------ talking */
  function ensureChat(first) {
    var c = cur(); if (c) return c;
    c = { id: uid(8), title: first.replace(/\s+/g, ' ').slice(0, 48), at: now(), msgs: [] };
    A.chats.unshift(c); A.cur = c.id; save();
    $('#ai').classList.add('talking'); $('#aiTtl').textContent = c.title; $('#aiCol').innerHTML = ''; paintList();
    return c;
  }
  // o.replace: the element it takes the place of (the thinking block); o.fresh: a new AI reply (steps fold away, words stream in)
  function push(c, m, o) {
    o = o || {};
    c.msgs.push(m); c.at = now();
    var i = A.chats.indexOf(c); if (i > 0) { A.chats.splice(i, 1); A.chats.unshift(c); paintList(); }
    save();
    var col = $('#aiCol'), rt = col.querySelectorAll('[data-rt], .nx' + (m.r === 'u' ? ', .ut' : ''));
    for (var j = 0; j < rt.length; j++) rt[j].remove();                                 // "Try again" and follow-ups only on the last message
    var el = node(msgHtml(m, c.msgs.length - 1, c.msgs));
    if (o.replace && o.replace.parentNode === col) col.replaceChild(el, o.replace); else col.appendChild(el);
    math(el);
    if (o.fresh) { var d = el.querySelector('details.th'); if (d) { d.open = true; fold(d); } follow(el.firstElementChild || el); } else toBottom();
    return el;
  }
  // only scrolls down, and never past the top of `top` (so a long reply starts on screen)
  function follow(el, top) {
    var s = $('#aiScroll'); if (!s || !el) return;
    var sr = s.getBoundingClientRect(), er = el.getBoundingClientRect(), tr = (top || el).getBoundingClientRect();
    if (er.bottom > sr.bottom - 8) s.scrollTop += Math.max(0, Math.min(er.bottom - sr.bottom + 20, tr.top - sr.top - 12));
  }
  function fold(d) {
    var ol = d.querySelector('.th-st');
    if (reduced || !ol) { d.open = false; return; }
    ol.style.maxHeight = ol.scrollHeight + 'px';
    requestAnimationFrame(function () { requestAnimationFrame(function () { d.classList.add('shut'); ol.style.maxHeight = '0px'; }); });
    setTimeout(function () { d.open = false; d.classList.remove('shut'); ol.style.maxHeight = ''; }, 340);
  }
  // the thinking block: a breathing mark and a changing word while the answer is on its way. Steps are only things that
  // really happened: what this page read for the AI (with its numbers) and, when the answer arrives, what the AI says it did.
  // done(extra) adds those and gives back the steps and how long the wait was.
  function wave(w) {
    return '<span class="wv" aria-hidden="true">' + w.split('').map(function (ch, i) { return '<span style="animation-delay:' + (i * 0.05).toFixed(2) + 's">' + (ch === ' ' ? '&nbsp;' : esc(ch)) + '</span>'; }).join('') + '</span><span class="sr">' + esc(w) + '</span>';
  }
  function thinker(steps) {
    steps = (steps || []).slice();
    var t0 = now(), shown = [], v = Math.floor(Math.random() * VERBS.length), k = 0, tm = null, iv = null;
    var el = node('<div class="m-a live"><div class="th"><div class="th-row"><span class="mark sm br" aria-hidden="true">i</span><span class="th-now" role="status">' + wave(VERBS[v] + '…') + '</span></div><ol class="th-st"></ol></div></div>');
    var col = $('#aiCol'), ol = el.querySelector('.th-st'), word = el.querySelector('.th-now');
    col.appendChild(el); follow(el);
    function add() { ol.insertAdjacentHTML('beforeend', stepsHtml([steps[k]])); shown.push(steps[k++]); follow(el); }
    (function next() { if (k < steps.length) { add(); tm = setTimeout(next, reduced ? 0 : 450); } })();
    if (!reduced) iv = setInterval(function () { v = (v + 1) % VERBS.length; word.innerHTML = wave(VERBS[v] + '…'); }, 1900);
    function stop() { clearTimeout(tm); clearInterval(iv); }
    return {
      el: el,
      remove: function () { stop(); el.remove(); },
      done: function (extra) {
        var ms = now() - t0; stop();
        steps = steps.concat((extra || []).filter(function (x) { return typeof x === 'string' && x.trim(); }).slice(0, 4));
        return new Promise(function (res) {
          (function fin() {
            if (k < steps.length) { add(); setTimeout(fin, reduced ? 0 : 280); return; }
            setTimeout(function () { res({ s: shown.slice(), ms: ms }); }, shown.length && !reduced ? 250 : 0);
          })();
        });
      }
    };
  }
  // greetings, thanks and other small talk: answered quickly, no steps
  function smallTalk(text) {
    var t = String(text || '').toLowerCase().trim(), n = t.split(/\s+/).filter(Boolean).length;
    return /^(hi+|hello|hey+|yo|salom|assalomu|privet|привет|здравствуй|how are (you|u)|how r u|how'?s it going|what'?s up|sup|thanks?|thank you|thx|rahmat|спасибо|ok(ay)?|cool|nice|great|good (morning|night|evening|afternoon)|bye|lol|haha)\b/.test(t) && n <= 8 || n <= 3 && !/[?\d]/.test(t);
  }
  // what this page actually read for the AI, with its real numbers, when the message is about it
  function dataSteps(c, text, opt) {
    var t = String(text || '').toLowerCase(), q = c.q, out = [];
    if (opt && opt.image || smallTalk(text)) return out;
    var prev = c.msgs[c.msgs.length - 2];
    if (q && prev && prev.r === 'x') {                                                     // just handed a question ("Ask AI why")
      out.push('Opened ' + (q.where || 'the question'));
      var ch = String(q.chosen || '').replace(' (correct)', '');
      if (q.correct) out.push(ch ? 'You picked ' + ch + ', the key is ' + q.correct : 'Left blank, the key is ' + q.correct);
      return out;
    }
    if (/\b(score|scores|mocks?|progress|weak\w*|strong\w*|improv\w*|results?|how am i|how did i|doing|ready|plan|focus|study)\b/.test(t)) {
      var h = finished(), at = practiceLog(), n = 0, ok = 0;
      if (h.length) out.push('Read your last ' + (h.length > 1 ? Math.min(3, h.length) + ' mocks: ' : 'mock: ') + h.slice(-3).reverse().map(function (x) { return x.total; }).join(', '));
      Object.keys(at).forEach(function (k) { var r = at[k]; if (r && r.s) { n++; if (r.s === 'ok') ok++; } });
      if (n) out.push('Read your Practice: ' + n + ' answered, ' + Math.round(100 * ok / n) + '% right first time');
      var D = A.plan && planDay(A.plan, today());
      if (D && /\b(plan|today|study|focus)\b/.test(t)) out.push('Checked your plan: day ' + (D.i + 1) + ' of ' + A.plan.weeks * 7);
      var g = goal(), dl = daysLeft();
      if (g.score || dl != null) out.push('Checked your goal: ' + [g.score ? g.score : '', dl != null ? dl + ' days to go' : ''].filter(Boolean).join(', '));
    }
    return out;
  }
  // a fresh reply appears word by word (KaTeX and pictures count as one word), with the chat following along
  function stream(el, done) {
    if (!el || reduced) { if (done) done(); return; }
    var units = [], msg = el.closest('.m-a');
    (function walk(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (k) {
        if (k.nodeType === 3) {
          var f = document.createDocumentFragment();
          k.nodeValue.split(/(\s+)/).forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { f.appendChild(document.createTextNode(p)); return; }
            var s = document.createElement('span'); s.className = 'w'; s.textContent = p; f.appendChild(s); units.push(s);
          });
          k.parentNode.replaceChild(f, k);
        } else if (k.nodeType === 1) {
          if (k.classList.contains('katex') || k.classList.contains('katex-display') || k.tagName === 'IMG') { k.classList.add('w'); units.push(k); } else walk(k);
        }
      });
    })(el);
    el.classList.add('streaming'); if (msg) msg.classList.add('typing');
    var gap = Math.max(12, Math.min(30, 1400 / Math.max(1, units.length))), i = 0;
    (function tick() {
      if (!el.isConnected) { if (done) done(); return; }
      var step = document.hidden ? units.length : gap < 20 ? 2 : 1;                         // in the background: show the rest at once
      for (var j = 0; j < step && i < units.length; j++) units[i++].classList.add('on');
      if (i % 4 === 0 || i >= units.length) follow(units[i - 1], msg);
      if (i < units.length) setTimeout(tick, gap);
      else setTimeout(function () { el.classList.remove('streaming'); if (msg) msg.classList.remove('typing'); var tl = msg && msg.querySelector('.tl'); if (tl) follow(tl, msg); if (done) done(); }, 260);
    })();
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
    push(c, { r: 'u', id: uid(6), t: text, img: opt.image ? opt.image.thumb : undefined });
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
  // Gemini sometimes sits in a queue for 5-15 s on a message it can answer in 1 s (a normal round trip is about 3 s). If the first try is slow, send the
  // same message once more (same id, so the server counts it once) and show whichever answer comes back first.
  function race(body, wait) {
    if (!wait) return call(body);
    body.rid = now().toString(36) + Math.random().toString(36).slice(2, 8);
    return new Promise(function (done) {
      var open = 1, over = false, t = setTimeout(function () { t = null; if (!over) { open++; call(body).then(got); } }, wait);
      function got(r) {
        if (over) return; open--;
        var soft = !r.ok && (r.error === 'failed' || r.error === 'network');               // the other try may still answer
        if (r.ok || !soft || !open) { over = true; if (t) clearTimeout(t); done(r); }
      }
      call(body).then(got);
    });
  }
  function ask(c, text, opt) {
    var th = thinker(dataSteps(c, text, opt)), canRetry = !(opt && opt.image), off = false;
    busy = true;
    pending = function () {                                                              // Stop: forget this answer
      off = true; pending = null; th.remove(); busy = false;
      push(c, { r: 'a', err: true, rt: canRetry, t: 'Stopped. Send it again or ask something else.' }); setSend();
    };
    setSend();
    var hist = c.msgs.slice(0, -1).filter(function (m) { return (m.r === 'u' || m.r === 'a') && !m.err; }).slice(-8)
      .map(function (m) { return { role: m.r === 'u' ? 'user' : 'model', text: m.t }; });
    var body = { action: 'coach', user: userId(), deviceId: deviceId(), message: text, history: hist, profile: profileText() };
    if (c.q) body.question = c.q;                                                       // this chat is about one question
    if (opt && opt.image) body.image = { mime: opt.image.mime, data: opt.image.data };
    race(body, opt && opt.image ? 0 : smallTalk(text) ? 5000 : 10000).then(function (r) {
      if (off) return;
      pending = null; setSend();
      if (r.ok && r.reply) {
        if (r.left != null) left = r.left;
        if (r.goal) setGoal(r.goal);                                                      // "my test is on March 13" → remembered
        th.done(r.steps).then(function (t) {
          var el = push(c, { r: 'a', id: uid(6), t: r.reply, th: t, rt: canRetry, nx: r.next && r.next.length ? r.next.slice(0, 3) : undefined }, { replace: th.el, fresh: true }); quota();
          stream(el.querySelector('.txt'), function () {
            busy = false; setSend();
            if (r.build) runBuild(c);
            else if (r.quiz) startQuiz(c, { sk: typeof r.quiz === 'string' ? r.quiz : '', quiet: true });
            else if (r.plan) makePlan(c, r.plan, true);
          });
        });
        return;
      }
      th.remove(); busy = false; setSend();
      if (r.error === 'limit') left = 0;
      if (r.error !== 'limit' && !(opt && opt.image)) {   // these don't need the AI
        if (wantsMock(text)) { push(c, { r: 'a', t: 'I’ll build your mock now.' }); runBuild(c); return; }
        if (wantsQuiz(text)) { startQuiz(c, {}); return; }
        if (wantsPlan(text)) { makePlan(c, weeksIn(text)); return; }
      }
      push(c, { r: 'a', err: true, rt: canRetry && r.error !== 'limit', t: r.error === 'limit' ? 'That’s all the AI messages for today. Mocks and Practice still work, and I’m back tomorrow.' :
        r.error === 'rate' ? 'That was fast. Wait a few seconds and send it again.' : 'I can’t answer right now. Try again in a minute.' });
      quota();
    });
  }
  // "Try again": drop the last answer and ask the same thing again
  function retry() {
    var c = cur(); if (!c || busy) return;
    var a = c.msgs[c.msgs.length - 1], u = c.msgs[c.msgs.length - 2];
    if (!a || a.r !== 'a' || !u || u.r !== 'u' || !u.t || u.img) return;
    c.msgs.pop(); save();
    var col = $('#aiCol'); if (col.lastElementChild) col.lastElementChild.remove();
    ask(c, u.t, {});
  }
  // edit and resend: the last message goes back into the box; sending it replaces it and everything after it
  function startEdit() {
    var c = cur(); if (!c || busy) return;
    for (var k = c.msgs.length - 1; k >= 0; k--) if (c.msgs[k].r === 'u') break;
    var m = c.msgs[k]; if (!m || !m.t || m.img) return;
    editing = { cid: c.id, k: k };
    var i = $('#aiIn'); i.value = m.t; grow(); setSend(); $('#aiEdn').hidden = false;
    var w = $app.querySelectorAll('.m-uw'); if (w.length) w[w.length - 1].classList.add('ed');
    i.focus(); try { i.setSelectionRange(i.value.length, i.value.length); } catch (e) { }
  }
  function endEdit(clear) {
    editing = null; var n = $('#aiEdn'); if (n) n.hidden = true;
    Array.prototype.forEach.call($app.querySelectorAll('.m-uw.ed'), function (x) { x.classList.remove('ed'); });
    if (clear) { var i = $('#aiIn'); if (i) { i.value = ''; grow(); setSend(); } }
  }
  // thumbs up / down: kept with the message, and sent once so bad answers can be found and fixed
  function rate(btn) {
    var box = btn.closest('[data-mid]'), m = box && msgById(box.getAttribute('data-mid')); if (!m) return;
    var v = +btn.getAttribute('data-fb'); m.fb = m.fb === v ? 0 : v;
    Array.prototype.forEach.call(box.querySelectorAll('[data-fb]'), function (b) { var on = +b.getAttribute('data-fb') === m.fb; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    if (m.fb && m.sent !== m.fb) {
      m.sent = m.fb;
      var c = cur(), k = c ? c.msgs.indexOf(m) : -1, q = '';
      for (var j = k - 1; j >= 0; j--) if (c.msgs[j].r === 'u') { q = c.msgs[j].t || '(a photo)'; break; }
      call({ action: 'aifb', user: userId(), deviceId: deviceId(), good: m.fb > 0, q: q.slice(0, 500), a: String(m.t).slice(0, 1500) });
    }
    save();
  }
  function copy(id, btn) {
    var m = msgById(id); if (!m) return;
    var ok = function () { btn.innerHTML = I.check; btn.classList.add('done'); setTimeout(function () { btn.innerHTML = I.copy; btn.classList.remove('done'); }, 1500); };
    var old = function () { var ta = document.createElement('textarea'); ta.value = m.t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) { } ta.remove(); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(m.t).then(ok, old); else old();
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
    var h = finished(), at = practiceLog(), L = [], g = goal(), dl = daysLeft();
    L.push(g.score || g.date ? 'Goal: ' + (g.score ? 'target score ' + g.score : 'no target score yet') + '; ' + (g.date ? 'SAT on ' + g.date + (dl != null ? ' (' + dl + ' days away)' : ' (this date has passed)') : 'no SAT date yet') :
      'Goal: the student has not told you a target score or SAT date yet.');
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
    var got = t.mix ? take('rw', 3).concat(take('math', 2)) : take(t.sec, QUIZ_N);
    got.fresh = t.mix ? pool('rw', true).length + pool('math', true).length : pool(t.sec, true).length;
    return got;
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
    var w = thinker([]), t, items;
    banks().then(function () {
      t = quizTarget(opt); items = pickQuiz(t);
      var name = t.mix ? '' : t.sk || t.dom;
      return w.done(['Opened the question bank: ' + (BANK.rw.length + BANK.math.length).toLocaleString('en-US') + ' questions',
        t.why === 'weak' ? 'Your weakest Practice skill: ' + name : t.why === 'mock' ? 'Cost you the most in recent mocks: ' + name : name ? 'Looked for ' + name : 'No weak spots yet, so a mix',
        'Found ' + items.fresh.toLocaleString('en-US') + ' you haven’t seen', items.length ? 'Picked ' + items.length + ', easier ones first' : '']);
    }).then(function () {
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
    var w = thinker([]), rw, mt;
    banks().then(function () {
      rw = rankSkills('rw'); mt = rankSkills('math'); if (!rw.length || !mt.length) throw new Error('bank');
      var said = function (list, name) { return list[0].acc < 0.62 ? 'Ranked your ' + name + ' skills: weakest is ' + list[0].sk : 'No ' + name + ' results yet, so an even spread'; };
      return w.done([said(rw, 'Reading and Writing'), said(mt, 'Math'),
        'Laid out ' + weeks + ' week' + (weeks > 1 ? 's' : '') + ', two skills each']);
    }).then(function () {
      w.remove();
      var P = { v: 1, id: uid(6), weeks: weeks, start: today(), at: now(), done: {}, w: [] };
      for (var w = 0; w < weeks; w++) P.w.push({ rw: [rw[(2 * w) % rw.length].sk, rw[(2 * w + 1) % rw.length].sk], math: [mt[(2 * w) % mt.length].sk, mt[(2 * w + 1) % mt.length].sk] });
      A.plan = P; save();
      busy = false; setSend();
      if (!quiet) push(c, { r: 'a', t: 'Here’s your ' + weeks + '-week plan, built from your results. Each weekday has two short quizzes on your weakest skills' +
        (member() ? ', and day 6 of every week is a full mock.' : '.') + ' Tasks tick off by themselves when you finish them, and Home shows what’s next.' });
      push(c, { r: 'p', pid: P.id });
    }).catch(function () { w.remove(); busy = false; setSend(); push(c, { r: 'a', err: true, t: 'I couldn’t make the plan right now. Check your connection and try again.' }); });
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
      var pl = $('#aiPlus');
      if (pl && !pl.hidden && !e.target.closest('#aiPlus, #aiPlusBtn')) plus(false);   // a click anywhere else closes the + menu
      var t = e.target.closest('[data-a],[data-s],[data-c],[data-cp],[data-rt],[data-qa],[data-qcheck],[data-qn],[data-qw],[data-qm],[data-pk],[data-pgo],[data-fb],[data-nx],[data-ed]'); if (!t) return;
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
      if (a === 'plus') { if (!busy) plus(); return; }
      if (a === 'photo') { plus(false); if (!busy) $('#aiFile').click(); return; }
      if (a === 'pquiz') { plus(false); send('Quiz me on my weak spots', 'quiz'); return; }
      if (a === 'pplan') { plus(false); send('Make me a ' + planWeeks() + '-week study plan', 'plan'); return; }
      if (a === 'pmock') { plus(false); send('Build me a full mock', 'build'); return; }
      if (a === 'goal') { goalForm(); return; }
      if (a === 'goalx') { paint(); return; }
      if (a === 'edx') { endEdit(true); return; }
      if (a === 'down') { var sc = $('#aiScroll'); sc.scrollTo({ top: sc.scrollHeight, behavior: reduced ? 'auto' : 'smooth' }); return; }
      if (t.hasAttribute('data-fb')) { rate(t); return; }
      if (t.hasAttribute('data-nx')) { send(t.textContent); return; }
      if (t.hasAttribute('data-ed')) { startEdit(); return; }
      if (a === 'unpic') { pic = null; paintAtt(); setSend(); return; }
      if (a === 'menu') { ai.classList.add('open'); return; }
      if (a === 'close') { ai.classList.remove('open'); return; }
      if (a === 'new') { if (busy) return; A.cur = null; save(); ai.classList.remove('open'); paint(); $('#aiIn').focus(); return; }
      if (t.hasAttribute('data-s')) { var s = IDEAS[+t.getAttribute('data-s')]; if (s && s.k === 'photo') { if (!busy) $('#aiFile').click(); } else if (s) send(s.t, s.k); return; }
      if (t.hasAttribute('data-cp')) { copy(t.getAttribute('data-cp'), t); return; }
      if (t.hasAttribute('data-rt')) { retry(); return; }
      if (t.hasAttribute('data-c')) { if (busy) return; A.cur = t.getAttribute('data-c'); save(); ai.classList.remove('open'); paint(); }
    });
    $('#aiForm').addEventListener('submit', function (e) {
      e.preventDefault(); var i = $('#aiIn'), v = i.value;
      if (pending) return;
      if ((!v.trim() && !pic) || busy) return;
      if (editing) { var c = cur(), E = editing; endEdit(); if (c && c.id === E.cid) { c.msgs = c.msgs.slice(0, E.k); save(); paint(); } }
      var p = pic; pic = null; paintAtt();
      i.value = ''; grow(); setSend(); send(v, null, p ? { image: p } : null);
    });
    $('#aiSend').addEventListener('click', function (e) { if (pending) { e.preventDefault(); pending(); } });
    $('#aiFile').addEventListener('change', function () { readPhoto(this.files && this.files[0]); this.value = ''; });
    $app.addEventListener('keydown', function (e) {   // Enter checks a typed (grid-in) quiz answer
      if (e.key !== 'Enter' || !e.target.classList || !e.target.classList.contains('qz-in')) return;
      e.preventDefault(); var b = e.target.parentNode.querySelector('[data-qcheck]'); if (b) b.click();
    });
    var input = $('#aiIn');
    input.addEventListener('input', function () { grow(); setSend(); warm(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); $('#aiForm').requestSubmit ? $('#aiForm').requestSubmit() : $('#aiSend').click(); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { $('#ai').classList.remove('open'); plus(false); } });
    $('#aiQ').addEventListener('input', paintList);
    var sc = $('#aiScroll'), dn = $('#aiDown');                                          // an arrow back to the newest message
    sc.addEventListener('scroll', function () { var far = sc.scrollHeight - sc.scrollTop - sc.clientHeight > 240; if (dn.hidden === far) dn.hidden = !far; }, { passive: true });
    // phones: keep the chat exactly the visible height while the keyboard is open
    if (window.visualViewport) {
      var vv = function () { document.documentElement.style.setProperty('--vvh', window.visualViewport.height + 'px'); };
      visualViewport.addEventListener('resize', vv); vv();
    }
  }

  function start() { frame(); bind(); paint(); entry(); warm(); }
  if (window.IsatGate) IsatGate(start); else start();
})();
