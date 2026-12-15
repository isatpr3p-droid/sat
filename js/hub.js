/* isatprep · Home, Mocks and Me pages.
   Everything shown here is read from this device: the mock attempts (isatprep:attempt:<id>), Practice
   (isatprep:practice:v1) and Battle Mode (isatprep:battle:profile). Nothing is sent anywhere from these pages. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  var CAT = (window.SAT_CATALOG || []).slice().sort(function (a, b) { return a.n - b.n; });
  var TZ = CFG.timeZone || 'Asia/Tashkent';
  var PAGE = document.body.getAttribute('data-page');
  var RANKS = [
    { name: 'Bronze', min: 0, c: '#c98a4b' }, { name: 'Silver', min: 1100, c: '#aab4c5' }, { name: 'Gold', min: 1250, c: '#f2c230' },
    { name: 'Diamond', min: 1400, c: '#56cdf5' }, { name: 'Mythic', min: 1550, c: '#b26cff' }, { name: 'Legendary', min: 1700, c: '#ff8a2a' },
    { name: '1600', min: 1850, c: '#ff4d6d' }
  ];
  var DOMAIN_SHORT = { 'Information and Ideas': 'Info & Ideas', 'Craft and Structure': 'Craft & Structure', 'Expression of Ideas': 'Expression of Ideas',
    'Standard English Conventions': 'Grammar (Conventions)', 'Algebra': 'Algebra', 'Advanced Math': 'Advanced Math',
    'Problem-Solving and Data Analysis': 'Data & Problem-Solving', 'Geometry and Trigonometry': 'Geometry & Trig' };

  /* ------------------------------------------------------------ helpers */
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function json(k) { try { var r = get(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function now() { return Date.now(); }
  function $(s) { return document.querySelector(s); }
  var dayFmt; try { dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { dayFmt = null; }
  function dayKey(t) { var d = new Date(t); return dayFmt ? dayFmt.format(d) : d.toISOString().slice(0, 10); }
  function shiftDay(key, n) { var d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDay(key) { var p = key.split('-'); return (+p[2]) + ' ' + MON[+p[1] - 1]; }
  function fmtWhen(iso) {
    var t = Date.parse(iso); if (isNaN(t)) return '';
    var opts = { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false };
    var hm; try { hm = new Intl.DateTimeFormat('en-GB', opts).format(new Date(t)); } catch (e) { hm = ''; }
    var k = dayKey(t), today = dayKey(now());
    if (k === today) return 'today ' + hm;
    if (k === shiftDay(today, 1)) return 'tomorrow ' + hm;
    var wd; try { wd = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short' }).format(new Date(t)); } catch (e) { wd = ''; }
    return (t - now() < 6 * 864e5 ? wd : fmtDay(k)) + ' ' + hm;
  }
  function countdown(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d ? d + 'd ' : '') + p(h) + ':' + p(m) + ':' + p(x);
  }
  function theme() { return get('isatprep:theme') === 'dark' ? 'dark' : 'light'; }
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', theme());
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', theme() === 'dark' ? '#0b0b0a' : '#fbfbfa');
  }

  /* ------------------------------------------------------------ data */
  function attempt(id) { var s = json('isatprep:attempt:' + id); return s && s.v === 1 && s.testId === id ? s : null; }
  function mock(e) {
    var a = attempt(e.id), t = now(), st;
    if (a && a.status === 'done' && a.result) st = 'done';
    else if (a && a.status === 'testing') st = 'testing';
    else if (e.opensAt && t < Date.parse(e.opensAt)) st = 'soon';
    else if (e.closesAt && t >= Date.parse(e.closesAt)) st = 'closed';
    else st = 'open';
    var ans;
    if (e.revealAt) { var r = Date.parse(e.revealAt); ans = t >= r ? { open: true, text: 'Answers open' } : { open: false, at: r, text: 'Answers ' + fmtWhen(e.revealAt) }; }
    else if (e.revealAnswers === 'afterSubmit' || !e.closesAt) ans = { open: true, text: st === 'done' ? 'Answers open' : 'Answers right after you finish' };
    else { var c = Date.parse(e.closesAt); ans = t >= c ? { open: true, text: 'Answers open' } : { open: false, at: c, text: 'Answers ' + fmtWhen(e.closesAt) }; }
    var res = st === 'done' ? a.result : null;
    return { e: e, a: a, st: st, score: res ? res.total : null, rw: res ? res.rw : null, math: res ? res.math : null, res: res, ans: ans,
      href: 'index.html?t=' + encodeURIComponent(e.id), finishedAt: a && a.finishedAt };
  }
  function allMocks() { return CAT.map(mock); }
  function todayMock(list) {
    var today = dayKey(now());
    for (var i = list.length - 1; i >= 0; i--) if (list[i].e.date === today) return list[i];
    return list[list.length - 1] || null;
  }
  function practice() {
    var P = json('isatprep:practice:v1'), o = { answered: 0, ok: 0, days: [] };
    if (!P || !P.at) return o;
    Object.keys(P.at).forEach(function (k) {
      var r = P.at[k]; if (!r || !r.s) return;
      if (r.s === 'ok' || r.s === 'okr' || r.s === 'bad' || r.s === 'to') { o.answered++; if (r.s === 'ok' || r.s === 'okr') o.ok++; }
      if (r.when) o.days.push(dayKey(r.when));
    });
    return o;
  }
  function battle() {
    var P = json('isatprep:battle:profile');
    if (!P || typeof P !== 'object') return null;
    var xp = P.xp || 0, L = 1, need = 100; while (xp >= need) { xp -= need; L++; need = 100 + 50 * (L - 1); }
    var rank = null; if (typeof P.rating === 'number') RANKS.forEach(function (r) { if (P.rating >= r.min) rank = r; });
    var next = rank ? RANKS[RANKS.indexOf(rank) + 1] : null;
    return { nick: P.nick || '', level: L, into: xp, need: need, rating: P.rating, rank: rank, next: next, w: P.w || 0, l: P.l || 0, d: P.d || 0,
      battles: P.battles || 0, days: (P.recent || []).map(function (r) { return r.at ? dayKey(r.at) : null; }).filter(Boolean) };
  }
  // Days with any activity (a mock, a practice answer, a battle). Kept in isatprep:days so history survives.
  function activeDays(list, pr, bt) {
    var seen = {}; (json('isatprep:days') || []).forEach(function (d) { if (/^\d{4}-\d\d-\d\d$/.test(d)) seen[d] = 1; });
    list.forEach(function (m) {
      var a = m.a; if (!a) return;
      [a.startedAt, a.finishedAt].forEach(function (t) { if (t) seen[dayKey(t)] = 1; });
      Object.keys(a.mods || {}).forEach(function (k) { var x = a.mods[k]; if (x && x.startedAt) seen[dayKey(x.startedAt)] = 1; });
    });
    pr.days.forEach(function (d) { seen[d] = 1; });
    if (bt) bt.days.forEach(function (d) { seen[d] = 1; });
    var days = Object.keys(seen).sort();
    set('isatprep:days', JSON.stringify(days.slice(-400)));
    return seen;
  }
  function streakOf(seen) {
    var today = dayKey(now()), d = seen[today] ? today : shiftDay(today, -1), n = 0;
    while (seen[d]) { n++; d = shiftDay(d, -1); }
    return { n: n, today: !!seen[today] };
  }
  function weakAreas(list) {
    var agg = {};
    list.forEach(function (m) {
      if (!m.res || !m.res.domains) return;
      Object.keys(m.res.domains).forEach(function (d) {
        var x = m.res.domains[d], g = agg[d] || (agg[d] = { d: d, c: 0, t: 0, sec: x.section });
        g.c += x.c || 0; g.t += x.t || 0;
      });
    });
    return Object.keys(agg).map(function (k) { var g = agg[k]; g.p = g.t ? g.c / g.t : 1; return g; })
      .filter(function (g) { return g.t >= 4; }).sort(function (a, b) { return a.p - b.p; }).slice(0, 3);
  }
  function ACC() { return window.IsatAccount && IsatAccount.on() && IsatAccount.me() ? IsatAccount.me() : null; }
  // Signed in with Google but not in the Telegram marathon: Practice, Vocabulary, Battle and Community are theirs,
  // the daily mocks are not, so Home and Mocks lead with what is open to them.
  function guest() { return !!(ACC() && IsatAccount.isMember && !IsatAccount.isMember()); }
  function vocabLearned() {
    var V = json('isatprep:vocab:v1'), n = 0;
    if (V && V.w) Object.keys(V.w).forEach(function (k) { var s = V.w[k]; if (s && s[2] >= 3) n++; });
    return n;
  }
  function startCard(pr) {
    var n = pr.answered;
    return '<section class="bn-card bn-today s-open"><div class="bn-kick">' + (n ? 'Keep going' : '<span class="bn-live"></span>Start here') + '</div>' +
      '<h2>' + (n ? 'Back to practice.' : 'Practice SAT questions.') + '</h2>' +
      '<p>' + (n ? 'You’ve answered ' + n + (n === 1 ? ' question' : ' questions') + ' so far. Pick up where you left off.'
        : 'Reading and Writing and Math, easy to hard, with an AI tutor when you’re stuck.') + '</p>' +
      '<div class="bn-chips"><span>3,600+ questions</span><span>AI tutor</span><span>Free</span></div>' +
      '<a class="bn-btn" href="practice.html">' + (n ? 'Continue practicing' : 'Start practicing') + ' <span aria-hidden="true">→</span></a></section>';
  }
  // The way into isatprep AI: looks like the chat's own message box, the whole card opens ai.html.
  // With a study plan (made in the chat, isatprep:ai:v1 .plan) it shows today's next task; without one, a quiz on the
  // weakest Practice skill the chat found (.top); otherwise a general invite. Same day rules as planDay() in ai.js.
  function aiTask() {
    var A = json('isatprep:ai:v1'); if (!A) return null;
    var P = A.plan, d = dayKey(now());
    if (P && P.w && P.start) {
      var p = P.start.split('-'), q = d.split('-');
      var i = Math.round((new Date(+q[0], +q[1] - 1, +q[2]) - new Date(+p[0], +p[1] - 1, +p[2])) / 864e5);
      if (i >= 0 && i < P.weeks * 7) {
        var w = P.w[Math.floor(i / 7)], k = i % 7, t;
        if (k === 5) t = !guest() ? [{ k: 'mock' }] : [{ k: 'quiz', sec: 'rw', sk: w.rw[0] }, { k: 'quiz', sec: 'math', sk: w.math[0] }];
        else if (k === 6) t = [];
        else t = [{ k: 'quiz', sec: 'rw', sk: w.rw[[0, 1, 0, 1, 0][k]] }, { k: 'quiz', sec: 'math', sk: w.math[[0, 1, 1, 0, 1][k]] }];
        var open = t.filter(function (x, j) { return !(P.done || {})[d + '|' + j] && !(x.k === 'mock' && mockDoneOn(d)); });
        var o = { kind: 'plan', day: i + 1, weeks: P.weeks, left: open.length, rest: k === 6 };
        if (open[0]) {
          var x = open[0];
          o.label = x.k === 'mock' ? 'A full mock' : '5 questions on ' + x.sk;
          o.cta = x.k === 'mock' ? 'Open mocks' : 'Start today’s quiz';
          o.href = x.k === 'mock' ? 'mocks.html' : 'ai.html?go=quiz&sec=' + x.sec + '&sk=' + encodeURIComponent(x.sk);
        }
        return o;
      }
    }
    var s = A.top && A.top[0];
    return s && s.t ? { kind: 'weak', sk: s.sk, pct: Math.round(100 * s.c / s.t), href: 'ai.html?go=quiz&sec=' + s.sec + '&sk=' + encodeURIComponent(s.sk) } : null;
  }
  function mockDoneOn(d) {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i); if (!/^isatprep:(my)?attempt:/.test(k)) continue;
      var s = json(k); if (s && s.status === 'done' && s.finishedAt && dayKey(s.finishedAt) === d) return true;
    }
    return false;
  }
  function aiCard() {
    var t = null; try { t = aiTask(); } catch (e) { t = null; }
    var kick = 'New · isatprep AI', h3 = 'Ask anything. Get a mock made for you.', href = 'ai.html', box = 'Message isatprep AI',
      p = 'Explain a question you missed, plan your weeks, or build a full adaptive mock from questions you haven’t seen.';
    if (t && t.kind === 'plan') {
      kick = 'isatprep AI · Today';
      if (t.label) { h3 = esc(t.label) + '.'; p = 'Day ' + t.day + ' of your ' + t.weeks + '-week plan' + (t.left > 1 ? ' · ' + t.left + ' tasks left today' : ' · last task today') + '.'; box = t.cta; href = t.href; }
      else { h3 = t.rest ? 'Rest day.' : 'Today’s plan is done.'; p = (t.rest ? 'Day ' + t.day + ' of your plan. A word game counts, if you like.' : 'Nice work. Tomorrow’s tasks show up here.'); }
    } else if (t && t.kind === 'weak') {
      kick = 'isatprep AI · Today'; h3 = '5 questions on ' + esc(t.sk) + '.'; box = 'Start the quiz'; href = t.href;
      p = 'You’re at ' + t.pct + '% on ' + esc(t.sk) + ' in Practice. A quick quiz in the chat, checked as you go, with explanations.';
    }
    return '<a class="bn-card bn-ai full" href="' + href + '"><div class="bn-ai-top"><span class="bn-ai-mark" aria-hidden="true">i</span><span class="bn-kick">' + kick + '</span></div>' +
      '<h3>' + h3 + '</h3><p>' + p + '</p>' +
      '<span class="bn-ai-box"><span>' + box + '</span><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg></i></span></a>';
  }
  function unlockCard() {
    return '<section class="unlock bn-card ring bn-unlock full"><div><h3>Daily full mocks</h3>' +
      '<p>A full adaptive SAT every day, with a score and a leaderboard. Free for members of our Telegram marathon: join the group and the channel, then log in with Telegram once.</p></div>' +
      '<a class="bn-btn sm light" href="index.html">Unlock daily mocks</a></section>';
  }
  function name() {
    var n = (get('isatprep:name') || '').trim();
    if (!n) { var b = json('isatprep:battle:profile'); n = b && b.nick ? b.nick : ''; }
    return n.split(/\s+/)[0].slice(0, 24);
  }

  /* ------------------------------------------------------------ shared bits */
  function header(active) {
    var nm = name(), tabs = (window.IsatNav && IsatNav.tabs) || [];
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '"' + (t.id === active ? ' class="on" aria-current="page"' : '') + '>' + t.label + '</a>'; }).join('') + '</nav>' +
      '<a class="me" href="profile.html" aria-label="Your profile">' + esc((nm || '?').charAt(0).toUpperCase()) + '</a></header>';
  }
  function todayLine() { try { return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()); } catch (e) { return ''; } }
  function greet() {
    var h; try { h = +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(new Date()); } catch (e) { h = new Date().getHours(); }
    return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening';
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  // Score line for finished mocks (oldest to newest by mock number). Colours come from hub.css so night mode works.
  // W: the drawing's width; the Me page passes the card's own width so the labels stay readable on a phone
  function chart(done, W) {
    W = W || 640;
    var pts = done.slice().sort(function (a, b) { return a.e.n - b.e.n; }).slice(-(W < 480 ? 6 : 10));
    if (pts.length < 2) return '<p class="empty">Finish two mocks to see your score line here.</p>';
    var sc = pts.map(function (m) { return m.score; });
    var lo = Math.floor((Math.min.apply(null, sc) - 20) / 50) * 50, hi = Math.ceil((Math.max.apply(null, sc) + 20) / 50) * 50;
    if (hi - lo < 100) hi = lo + 100;
    var H = W < 480 ? 170 : 210, L = 46, R = 64, T = 18, B = 34;
    var x = function (i) { return L + 10 + i * (W - L - R - 10) / (pts.length - 1); };
    var y = function (s) { return T + (hi - s) / (hi - lo) * (H - T - B); };
    var grid = '', ax = '';
    [hi, (hi + lo) / 2, lo].forEach(function (v) {
      grid += '<line x1="' + L + '" y1="' + y(v).toFixed(1) + '" x2="' + (W - 8) + '" y2="' + y(v).toFixed(1) + '"/>';
      ax += '<text x="0" y="' + (y(v) + 4).toFixed(1) + '">' + Math.round(v) + '</text>';
    });
    pts.forEach(function (m, i) { ax += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">#' + m.e.n + '</text>'; });
    var line = pts.map(function (m, i) { return x(i).toFixed(1) + ',' + y(m.score).toFixed(1); }).join(' ');
    var dots = pts.slice(0, -1).map(function (m, i) { return '<circle class="dt" cx="' + x(i).toFixed(1) + '" cy="' + y(m.score).toFixed(1) + '" r="4"/>'; }).join('');
    var lx = x(pts.length - 1), ly = y(sc[sc.length - 1]);
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scores: ' + pts.map(function (m) { return '#' + m.e.n + ' ' + m.score; }).join(', ') + '">' +
      '<g class="gl">' + grid + '</g><g class="ax">' + ax + '</g><polyline class="ln" points="' + line + '"/>' + dots +
      '<circle class="lt" cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="5"/><text class="lv" x="' + (lx + 12).toFixed(1) + '" y="' + (ly + 4).toFixed(1) + '">' + sc[sc.length - 1] + '</text></svg>';
  }
  function status(m) {
    var e = m.e;
    if (m.st === 'done') return { pill: 'Done', cls: '', note: m.ans.open ? '' : m.ans.text, act: m.ans.open ? 'Review' : 'Results' };
    if (m.st === 'testing') return { pill: 'In progress', cls: 'w', note: 'Saved on this device', act: 'Continue' };
    if (m.st === 'closed') return { pill: 'Closed', cls: '', note: 'Closed ' + fmtDay(dayKey(Date.parse(e.closesAt))), act: '' };
    if (m.st === 'soon') return { pill: 'Soon', cls: '', note: 'Opens ' + fmtWhen(e.opensAt), act: '' };
    return { pill: dayKey(now()) === e.date ? 'New' : 'Open', cls: 'o', note: m.ans.text, act: 'Start' };
  }
  function mockTable(list) {
    return '<table class="tbl"><thead><tr><th>No.</th><th>Mock</th><th class="hm">Date</th><th class="num">Score</th><th class="hm">Status</th><th class="act"><span class="sr">Action</span></th></tr></thead><tbody>' +
      list.map(function (m) {
        var s = status(m);
        return '<tr class="r-' + m.st + '"><td class="mono">' + pad2(m.e.n) + '</td>' +
          '<td><a class="rl" href="' + m.href + '">' + esc(m.e.label) + '</a>' + (s.note ? '<small>' + esc(s.note) + '</small>' : '') + '</td>' +
          '<td class="hm">' + fmtDay(m.e.date) + '</td><td class="num mono">' + (m.st === 'done' ? m.score : '—') + '</td>' +
          '<td class="hm"><span class="pill ' + s.cls + '">' + s.pill + '</span></td>' +
          '<td class="act">' + (s.act ? '<a href="' + m.href + '">' + s.act + '</a>' : '') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  function cell(lab, val, extra) { return '<div class="m"><div class="cap">' + lab + '</div><div class="val">' + val + '</div>' + (extra || '') + '</div>'; }
  var timers = [];
  function tickClocks() {
    document.querySelectorAll('[data-until]').forEach(function (el) {
      var left = +el.getAttribute('data-until') - now();
      if (left <= 0) { el.textContent = '00:00:00'; if (!el.hasAttribute('data-reloaded')) { el.setAttribute('data-reloaded', '1'); setTimeout(render, 1200); } return; }
      el.textContent = countdown(left);
    });
  }

  /* ------------------------------------------------------------ Home */
  function renderHome() {
    var list = allMocks(), pr = practice(), bt = battle(), seen = activeDays(list, pr, bt), sk = streakOf(seen);
    var nm = name(), tm = todayMock(list);
    var done = list.filter(function (m) { return m.st === 'done'; });
    var byFinish = done.slice().sort(function (a, b) { return (a.finishedAt || 0) - (b.finishedAt || 0); });
    var last = byFinish[byFinish.length - 1], prev = byFinish[byFinish.length - 2];
    var best = done.reduce(function (b, m) { return Math.max(b, m.score); }, 0);
    var gst = guest();

    // the grey second line of the greeting
    var sub;
    if (gst || !tm) sub = 'Let’s practice.';
    else if (tm.st === 'done') sub = 'Mock #' + tm.e.n + ' is done. Nice work.';
    else if (tm.st === 'testing') sub = 'You have a mock in progress.';
    else if (tm.st === 'closed') sub = 'Today’s mock has closed.';
    else if (tm.st === 'soon') sub = 'Mock #' + tm.e.n + ' opens ' + fmtWhen(tm.e.opensAt) + '.';
    else sub = 'Mock #' + tm.e.n + ' is open.';

    // Today's card: what it is, a few chips, one big button
    var today;
    if (gst || !tm) today = startCard(pr);
    else {
      var e = tm.e, kick, h2, p, chips = [], href = tm.href, label, clock = '';
      var hrs = Math.floor(e.minutes / 60) + 'h ' + (e.minutes % 60) + 'm';
      if (tm.st === 'done') {
        kick = 'Mock ' + e.n + ' · Done'; h2 = 'You scored ' + tm.score + '.';
        p = best === tm.score && done.length > 1 ? 'Your best score so far.' : 'Your score report is ready.';
        chips = ['Reading and Writing ' + tm.rw, 'Math ' + tm.math]; label = 'See results';
      } else if (tm.st === 'testing') {
        kick = 'Mock ' + e.n + ' · In progress'; h2 = 'You’re mid-test.';
        p = 'Your answers are saved on this device. Pick up right where you left off.'; label = 'Continue';
      } else if (tm.st === 'closed') {
        kick = 'Mock ' + e.n + ' · Closed'; h2 = 'This one has closed.'; p = 'A new mock opens every day. Older mocks are on the Mocks page.';
        href = 'mocks.html'; label = 'All mocks';
      } else {
        kick = (tm.st === 'open' ? '<span class="bn-live"></span>' : '') + 'Today · Mock ' + e.n + (e.tag ? ' · ' + esc(e.tag) : '') + (tm.st === 'soon' ? ' · opens ' + fmtWhen(e.opensAt) : '');
        h2 = esc(e.headline); p = esc(e.blurb);
        chips = [e.questions + ' questions', hrs, 'Adaptive']; label = 'Start mock';
      }
      if (!tm.ans.open && tm.ans.at) clock = '<p class="bn-clock">Answers open in <b data-until="' + tm.ans.at + '">--:--:--</b></p>';
      today = '<section class="bn-card bn-today s-' + tm.st + '"><div class="bn-kick">' + kick + '</div><h2>' + h2 + '</h2><p>' + p + '</p>' +
        '<div class="bn-chips">' + chips.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>' +
        '<a class="bn-btn" href="' + href + '">' + label + ' <span aria-hidden="true">→</span></a>' + clock + '</section>';
    }

    // Number tiles
    function stat(href, lab, val, note, word) {
      var tag = href ? 'a' : 'div';
      return '<' + tag + ' class="bn-tile bn-stat"' + (href ? ' href="' + href + '"' : '') + '><span class="bn-lbl">' + lab + '</span>' +
        '<b class="bn-num' + (word ? ' t' : '') + '">' + val + '</b>' + note + '</' + tag + '>';
    }
    function note(txt, cls) { return '<span class="bn-note' + (cls ? ' ' + cls : '') + '">' + txt + '</span>'; }
    var delta = last && prev ? last.score - prev.score : null;
    var tScore = stat('mocks.html', 'Last score', last ? last.score : '—',
      delta != null ? note((delta >= 0 ? '+' : '−') + Math.abs(delta) + ' since Mock #' + prev.e.n, delta < 0 ? 'down' : 'up')
        : note(last ? (last.score === best && done.length > 1 ? 'Your best so far' : 'Mock #' + last.e.n) : 'Finish a mock to get one'));
    var dots = '', on7 = 0;
    for (var i = 6; i >= 0; i--) {
      var dk = shiftDay(dayKey(now()), -i);
      if (seen[dk]) on7++;
      dots += '<i class="' + (seen[dk] ? 'on' : '') + (i === 0 ? ' now' : '') + '" title="' + fmtDay(dk) + '"></i>';
    }
    HS = { sk: sk, dots: dots, on7: on7 };
    var tStreak = streakTile();
    var due = deckDue();
    var tPractice = due ? stat('practice.html?deck=1', 'Practice', pr.answered, note(due + (due === 1 ? ' mistake' : ' mistakes') + ' due today', 'due'))
      : stat('practice.html', 'Practice', pr.answered,
      note(pr.answered ? 'answered · ' + Math.round(pr.ok / pr.answered * 100) + '% right' : 'Start with one question'));
    var bval, bsub, bword = true;
    if (bt && bt.rank) { bval = esc(bt.rank.name); bsub = bt.rating + ' rating' + (bt.next ? ' · ' + (bt.next.min - bt.rating) + ' to ' + bt.next.name : ''); }
    else if (bt && bt.battles) { bval = 'Level ' + bt.level; bsub = bt.w + (bt.w === 1 ? ' win' : ' wins') + ' so far'; }
    else { bval = '—'; bsub = 'Play your first battle'; bword = false; }
    var tBattle = stat('battle.html', 'Battle', bval, note(bsub), bword);
    var tiles;
    if (gst) {
      var vw = vocabLearned();
      tiles = tPractice + tStreak + stat('vocab.html', 'Words learned', vw, note(vw ? 'Keep them coming' : 'Play a word game')) + tBattle;
    } else tiles = tScore + tStreak + tPractice + tBattle;
    tiles = '<div class="bn-tiles">' + tiles + '</div>';

    // Weak spots + score history
    var weak = weakAreas(list), wk;
    if (weak.length) {
      var w0 = weak[0];
      wk = '<section class="bn-tile"><div class="bn-head"><h3>Weak spots</h3><a href="practice.html?sec=' + (w0.sec === 'math' ? 'math' : 'rw') + '">Practice ' + (w0.sec === 'math' ? 'Math' : 'R&amp;W') + '</a></div>' +
        weak.map(function (g) {
          var pc = Math.round(g.p * 100);
          return '<div class="wk"><span>' + esc(DOMAIN_SHORT[g.d] || g.d) + '<small>' + (g.sec === 'math' ? 'Math' : 'Reading and Writing') + ' · ' + g.c + ' of ' + g.t + ' right</small></span><b>' + pc + '%</b><span class="bar"><i style="width:' + pc + '%"></i></span></div>';
        }).join('') + '</section>';
    } else wk = '<section class="bn-tile"><div class="bn-head"><h3>Weak spots</h3><a href="practice.html">Open Practice</a></div><p class="empty">Finish a mock and your three weakest areas show up here.</p></section>';
    var hist = '<section class="bn-tile"><div class="bn-head"><h3>Score history</h3>' + (done.length ? '<small>' + done.length + ' finished</small>' : '') + '</div>' + chart(done) + '</section>';
    var mocks = '<section class="bn-card ring full"><div class="bn-head"><h3>Your mocks</h3><small>' + done.length + ' of ' + list.length + ' done</small><a href="mocks.html">See all</a></div>' +
      mockTable(list.slice().reverse().slice(0, 5)) + '</section>';

    var t10 = t10Card(), tn = tnCard() || '<div id="tnHome" hidden></div>', rcp = recapCard() || '<div id="wkHome" hidden></div>';
    var cards = gst
      ? rcp + t10 + tn + today + tiles + aiCard() + unlockCard() + '<div id="rkHome"></div><div id="rkTalk"></div>' + (done.length ? hist + wk : '')
      : rcp + t10 + tn + today + tiles + aiCard() + '<div id="rkHome"></div><div id="rkTalk"></div>' + hist + wk + mocks;
    document.getElementById('app').innerHTML = '<div class="wrap">' + header('home') +
      '<h1 class="hello">' + greet() + (nm ? ', ' + esc(nm) : '') + '.<span>' + sub + '</span></h1>' +
      '<div class="bento">' + cards + '</div>' +
      '<p class="foot">' + (ACC() ? 'Your progress is saved to your account.' : 'Your progress is saved on this device.') + '</p></div>';
    tnLoad(); recapLoad();
    if (window.IsatRanks) { IsatRanks.homeCard(document.getElementById('rkHome')); IsatRanks.talkCard(document.getElementById('rkTalk')); tour(); }
    carry();
  }

  // Practice's mistake deck (js/practice.js): cards due today
  function deckDue() {
    var P = json('isatprep:practice:v1'), d = dayKey(now()), n = 0;
    if (P && P.at) Object.keys(P.at).forEach(function (k) { var m = P.at[k] && P.at[k].md; if (m && m <= d) n++; });
    return n;
  }
  // Today's 10 (today.html): a strip at the top of Home. What it shows comes from this device's last result
  // (isatprep:t10:last, kept by js/today.js) and the streak the server keeps (js/nav.js asks act_me; IsatNav.streak()).
  var HS = null, carried = false;
  function stNow() { return window.IsatNav && IsatNav.streak ? IsatNav.streak() : null; }
  function t10Card() {
    if (!ACC()) return '';
    var s = stNow(), last = json('isatprep:t10:last'), day = dayKey(now()), mine = last && last.day === day && last.marks ? last : null;
    var played = mine || (s && s.t10);
    var cells = '';
    for (var i = 0; i < 10; i++) { var m = mine ? mine.marks.charAt(i) : ''; cells += '<i' + (m ? ' class="m-' + m + '"' : '') + '></i>'; }
    var right = mine ? (mine.marks.match(/[gy]/g) || []).length : 0, h3, p, cta;
    if (played) {
      h3 = mine ? right + '/10 today' + (mine.ms ? ' in ' + Math.floor(mine.ms / 60000) + ':' + ('0' + Math.round(mine.ms / 1000) % 60).slice(-2) : '') + '.' : 'Done for today.';
      p = (mine && mine.rank ? '#' + mine.rank + (mine.n ? ' of ' + mine.n : '') + ' on today’s board. ' : '') + 'A new set comes out at midnight.';
      cta = 'See the board';
    } else {
      h3 = 'Ten questions. Same for everyone.';
      p = 'Five Reading and Writing, five Math, easy to hard. Share your grid when you’re done.';
      cta = 'Play';
    }
    return '<a class="bn-card bn-t10 full' + (played ? ' done' : '') + '" id="t10Home" href="today.html"><div class="bn-t10-l"><div class="bn-kick">Today’s 10 · ' + fmtDay(day) +
      '</div><h3>' + h3 + '</h3><p>' + p + '</p></div>' +
      '<span class="bn-t10-g" role="img" aria-label="' + (mine ? right + ' of 10 right' : played ? 'Played today' : 'Not played yet') + '">' + cells + '</span>' +
      '<span class="bn-btn sm">' + cta + ' <span aria-hidden="true">→</span></span></a>';
  }
  // ---- Phase 4 (supabase/phase4.sql). The Sunday tournament card shows from Friday (signups open) to Sunday night (results);
  // "Your week" (js/recap.js) shows on Mondays, or with home.html?week=1.
  var TN = null, TNOFF = 0, tnAt = 0, RC = null, rcAt = 0;
  function tzWeekday() { try { return new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(new Date()); } catch (e) { return ''; } }
  function ord(n) { var s = ['th', 'st', 'nd', 'rd'], x = n % 100; return n + (s[(x - 20) % 10] || s[x] || s[0]); }
  function tnCard() {
    var t = TN; if (!t || !ACC() || (t.status === 'open' && !t.join) || t.kind === 'none') return '';
    var m = t.me || {}, h3, p, btn = '<span class="bn-btn sm">Open <span aria-hidden="true">→</span></span>', kick = 'Sunday tournament · ' + fmtDay(t.day) + ', 20:00';
    if (t.status === 'open') {
      h3 = 'Starts in <b class="mono" data-until="' + (Date.parse(t.starts) - TNOFF) + '">' + countdown(Date.parse(t.starts) - TNOFF - now()) + '</b>';
      p = (t.signed ? 'You’re in. ' : '') + '3 rounds of 5 questions, the same for everyone. The bottom half drops out each round. ' + (t.n ? t.n + (t.n === 1 ? ' player' : ' players') + ' signed up.' : 'Be the first to sign up.');
      btn = t.signed ? '<span class="bn-btn sm light">You’re in ✓</span>' : '<button class="bn-btn sm" type="button" data-tn="join">Sign me up</button>';
    } else if (t.status === 'live') {
      kick = 'Sunday tournament · live now';
      var at = Date.parse(t.round_at) - TNOFF, ends = Date.parse(t.round_ends) - TNOFF, brk = t.kind !== 'sprint' && at > now();
      h3 = t.kind === 'sprint' ? 'The Sunday sprint is on.' : brk ? (t.round === 3 ? 'The final' : 'Round ' + t.round) + ' starts in <b class="mono" data-until="' + at + '">' + countdown(at - now()) + '</b>'
        : (t.round === 3 ? 'The final is on.' : 'Round ' + t.round + ' of 3 is on.') + '<b hidden data-until="' + ends + '"></b>';
      p = t.kind === 'sprint' ? (t.signed ? 'Fewer than 4 signed up, so it’s a sprint: 15 questions against the clock and the ghosts.' : t.join ? 'Fewer than 4 signed up, so it’s a sprint. You can still join until 21:00.' : 'Fewer than 4 signed up, so it’s a sprint. Watch how it ends.')
        : !t.signed ? 'Signups closed at 20:00. Watch who drops out.' : m.out ? 'You’re out, but you can watch the rest.' : 'You’re still in. Go!';
      btn = '<span class="bn-btn sm">' + (t.signed && !m.out ? 'Play' : t.kind === 'sprint' && t.join ? 'Join' : 'Watch') + ' <span aria-hidden="true">→</span></span>';
    } else {
      h3 = m.place ? 'You finished ' + ord(m.place) + '.' : 'The results are in.';
      p = m.award === 'champ' ? 'You’re the Sunday champion! 🏆' : m.award === 'top3' ? 'Top 3! The badge is on your profile.' : m.award === 'sprint' ? 'You won the sprint! ⚡' : 'See who won. The next one is next Sunday.';
      btn = '<span class="bn-btn sm light">See the results</span>';
    }
    return '<a class="bn-card bn-sun full' + (t.status === 'live' ? ' live' : '') + '" id="tnHome" href="sunday.html"><div class="bn-sun-l"><div class="bn-kick">' + kick + '</div><h3>' + h3 + '</h3><p>' + p + '</p></div>' + btn + '</a>';
  }
  function tnPaint() { var el = document.getElementById('tnHome'); if (el) el.outerHTML = tnCard() || '<div id="tnHome" hidden></div>'; tickClocks(); }
  function tnLoad() {
    if (!ACC() || !IsatAccount.rpc || Date.now() - tnAt < 5000) return;
    var wd = tzWeekday(); if (wd !== 'Fri' && wd !== 'Sat' && wd !== 'Sun') return;
    tnAt = Date.now();
    IsatAccount.rpc('tn_get', { p_lite: true }).then(function (d) { TN = d; TNOFF = Date.parse(d.now) - Date.now(); tnPaint(); }, function () { });
  }
  function recapCard() { return RC && window.IsatRecap ? IsatRecap.cardHTML(RC) : ''; }
  function recapLoad() {
    var force = /[?&]week=1(&|$)/.test(location.search);
    if (!ACC() || !window.IsatRecap || (!force && tzWeekday() !== 'Mon') || Date.now() - rcAt < 60000) return;
    rcAt = Date.now();
    IsatRecap.get().then(function (d) {
      if (!IsatRecap.worth(d)) return;
      RC = d; var el = document.getElementById('wkHome'); if (el) el.outerHTML = recapCard();
      if (force) IsatRecap.open(RC, 0);
    }, function () { });
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-tn],#wkHome'); if (!b) return;
    ev.preventDefault();
    if (b.id === 'wkHome') { if (RC) IsatRecap.open(RC, 0); return; }
    b.disabled = true; b.textContent = 'Signing you up…';
    IsatAccount.rpc('tn_join').then(function (d) { TN = d; tnPaint(); }, function () { b.disabled = false; b.textContent = 'Sign me up'; location.href = 'sunday.html'; });
  });
  // The streak tile: the server's count once it has answered (a day = Today's 10, 10 Practice answers, a battle or a mock)
  function streakTile() {
    var s = stNow(), sk = HS.sk, n = s ? s.streak : sk.n, txt;
    if (!s) txt = n === 0 ? 'Do one thing today to start one' : sk.today ? 'You showed up today' : 'Keep it going today';
    else if (s.done) txt = 'Done for today' + (s.freezes ? ' · ' + s.freezes + (s.freezes === 1 ? ' freeze' : ' freezes') : '');
    else if (s.streak) txt = (s.uses_freeze ? 'A freeze covers yesterday. ' : '') + 'Today’s 10 keeps it going';
    else txt = 'Play Today’s 10 to start one';
    return '<a class="bn-tile bn-stat" id="tStreak" href="today.html"><span class="bn-lbl">Streak</span><b class="bn-num">' + n + (n === 1 ? ' day' : ' days') + '</b>' +
      '<span class="bn-dots" role="img" aria-label="Active on ' + HS.on7 + ' of the last 7 days">' + HS.dots + '</span><span class="bn-note">' + txt + '</span></a>';
  }
  // The streak counted on this device before the server kept one is brought over once (st_carry), so nobody drops to 0.
  function carry() {
    var s = stNow();
    if (!HS || !s || s.carried || carried || !ACC() || !IsatAccount.rpc) return;
    carried = true;
    IsatAccount.rpc('st_carry', { p_days: HS.sk.n, p_today: !!HS.sk.today }).then(function (v) { IsatNav.setStreak(v); }, function () { carried = false; });
  }
  // the Me page's streak cell follows the server's streak once it arrives
  window.addEventListener('isatprep:streak', function () { if (READY && PAGE === 'me' && !(document.activeElement && document.activeElement.id === 'nameIn')) renderMe(); });
  window.addEventListener('isatprep:streak', function () {
    if (!HS) return;
    var t = document.getElementById('tStreak'), c = document.getElementById('t10Home');
    if (t) t.outerHTML = streakTile();
    if (c) c.outerHTML = t10Card();
    carry();
  });

  // First visit with an account: three quick tips (leaderboard, Ranks, talking to others). Shown once.
  // Home can render more than once while it loads; only the first call may start the tour (two used to open at once).
  var touring = false;
  function tour() {
    if (touring || !ACC() || get('isatprep:tour') || document.querySelector('.rk-tour')) return;
    touring = true;
    var steps = [
      ['#rkHome .rk-card', 'Climb the leaderboard', 'Every mock you finish puts you on the board. See who’s on top and where you stand.'],
      [function () { var a = document.querySelector('.dnav a[href="ranks.html"]'); return a && a.offsetParent ? a : document.querySelector('.isat-rk'); }, 'Ranks, one tap away', 'Daily mock boards, the marathon and the Battle league. Your best place shows here once you’re on a board.'],
      ['#rkTalk .rk-talk', 'Talk to other students', 'Ask about a question, share your score, or message anyone from the leaderboard.'],
      ['.isat-dock-pill', 'Your chats, on every page', 'Open them from here without leaving what you’re doing.']
    ];
    var i = 0, box = document.createElement('div'), ring = document.createElement('div');
    box.className = 'rk-tour'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-live', 'polite'); ring.className = 'rk-tour-ring';
    function done() { set('isatprep:tour', '1'); box.remove(); ring.remove(); removeEventListener('resize', place); removeEventListener('scroll', place); }
    function target() { var t = steps[i][0]; return typeof t === 'function' ? t() : document.querySelector(t); }
    function place() {
      var el = target(); if (!el) return;
      var r = el.getBoundingClientRect();
      ring.style.left = (r.left - 6) + 'px'; ring.style.top = (r.top - 6) + 'px'; ring.style.width = (r.width + 12) + 'px'; ring.style.height = (r.height + 12) + 'px';
      var bw = Math.min(290, innerWidth - 24), below = r.bottom + 14 + 150 < innerHeight;
      box.style.width = bw + 'px'; box.style.left = Math.max(12, Math.min(innerWidth - bw - 12, r.left)) + 'px';
      box.style.top = (below ? r.bottom + 14 : Math.max(12, r.top - 14 - box.offsetHeight)) + 'px';
    }
    function show() {
      var el = target(); if (!el) { if (++i < steps.length) return show(); return done(); }
      el.scrollIntoView({ block: 'center' });
      box.innerHTML = '<b>' + steps[i][1] + '</b><p>' + steps[i][2] + '</p><div class="rk-tour-row"><span>' + (i + 1) + ' / ' + steps.length + '</span><span>' +
        '<button type="button" class="skip">Skip</button> <button type="button" class="next">' + (i === steps.length - 1 ? 'Got it' : 'Next') + '</button></span></div>';
      box.querySelector('.skip').onclick = done;
      box.querySelector('.next').onclick = function () { if (++i < steps.length) show(); else done(); };
      requestAnimationFrame(place); setTimeout(place, 60);
    }
    setTimeout(function () { if (!document.querySelector('#rkHome .rk-card')) { touring = false; return; } document.body.appendChild(ring); document.body.appendChild(box); addEventListener('resize', place); addEventListener('scroll', place, { passive: true }); show(); }, 700);
  }

  /* ------------------------------------------------------------ Mocks */
  var filter = 'all', kindF = 'all';
  // Mock type, from the catalog tag (build/catalog.py META). One chip per type on the Mocks page.
  var KINDS = [['daily', 'Daily'], ['hard', 'Hardest'], ['exam', 'Exam level'], ['new', 'New set']];
  function kindOf(e) {
    var t = (e.tag || '').toLowerCase();
    if (/hard/.test(t)) return 'hard';
    if (/exam|real/.test(t)) return 'exam';
    if (/new|december/.test(t)) return 'new';
    return 'daily';
  }
  function kindName(k) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i][0] === k) return KINDS[i][1]; return 'Daily'; }
  function dur(min) { return min ? Math.floor(min / 60) + ' h ' + (min % 60) + ' m' : ''; }
  function mockCard(m, primary) {
    var e = m.e, s = status(m), k = kindOf(e), today = dayKey(now()) === e.date;
    var tag = m.st === 'testing' ? '<span class="tg tg-w">In progress</span>'
      : today && m.st === 'open' ? '<span class="tg tg-o">New today</span>'
      : '<span class="tg tg-' + k + '">' + kindName(k) + '</span>';
    var head = '<div class="mc-h"><span class="mc-n mono">' + pad2(e.n) + '</span>' + tag + '</div>';
    var body, btn;
    if (m.st === 'done') {
      var rw = m.rw || 0, ma = m.math || 0;
      body = '<div class="mc-sc"><b class="mono">' + m.score + '</b><span>' + esc(e.label) + ' · ' + fmtDay(e.date) + '</span></div>' +
        (m.ans.open ? '<div class="mc-split"><span>R&amp;W <b class="mono">' + rw + '</b></span><span>Math <b class="mono">' + ma + '</b></span></div>'
          : '<div class="mc-note">' + esc(m.ans.text) + '</div>') +
        '<div class="mc-bar" role="img" aria-label="Reading and Writing ' + rw + ', Math ' + ma + '"><i class="rw" style="width:' + (rw / 16).toFixed(1) + '%"></i><i class="ma" style="width:' + (ma / 16).toFixed(1) + '%"></i></div>';
      btn = '<a class="mc-btn" href="' + m.href + '">' + (m.ans.open ? 'Review' : 'See results') + '</a>';
    } else {
      var meta = fmtDay(e.date) + (e.questions ? ' · ' + e.questions + ' Qs' : '') + (e.minutes ? ' · ' + dur(e.minutes) : '');
      body = '<div class="mc-t">' + esc(e.label) + '</div><div class="mc-meta">' + meta + '</div><div class="mc-note">' + esc(s.note) + '</div>';
      var act = s.act && guest() && m.st === 'open' ? 'Unlock' : s.act;
      btn = act ? '<a class="mc-btn' + (primary ? ' pri' : '') + (m.st === 'testing' ? ' warn' : '') + '" href="' + m.href + '">' + act + (primary ? ' <span aria-hidden="true">→</span>' : '') + '</a>'
        : '<span class="mc-btn off">' + s.pill + '</span>';
    }
    return '<article class="mc mc-' + m.st + ' k-' + k + (primary && m.st !== 'testing' ? ' hot' : '') + '">' + head + body + btn + '</article>';
  }
  // The mock to do next, big at the top of Mocks: the one in progress, else today's newest (option A, 2026-12-15).
  function heroCard(m) {
    var e = m.e, s = status(m), k = kindOf(e), today = dayKey(now()) === e.date, run = m.st === 'testing';
    var act = run ? 'Continue' : guest() ? 'Unlock and start' : 'Start';
    var kick = run ? 'In progress · saved on this device' : today ? 'Next up · open today' : 'Next up';
    var pills = [e.questions ? e.questions + ' questions' : '', e.minutes ? dur(e.minutes) : ''].filter(Boolean);
    return '<section class="mhero k-' + k + (run ? ' run' : '') + '"><div class="mh-l"><div class="mh-k">' + kick + '</div>' +
      '<h2>Mock ' + e.n + ' · ' + esc(e.label) + '</h2>' + (s.note && !run ? '<p>' + esc(s.note) + '</p>' : '') +
      '<div class="mh-p">' + pills.map(function (p) { return '<span>' + esc(p) + '</span>'; }).join('') + '<span class="mh-kind">' + kindName(k) + '</span></div>' +
      '<a class="mh-go" href="' + m.href + '">' + act + ' <span aria-hidden="true">→</span></a></div>' +
      '<div class="mh-r" aria-hidden="true"><span class="mh-tag">' + kindName(k) + '</span><span class="mh-n">' + e.n + '</span></div></section>';
  }
  function renderMocks() {
    var list = allMocks().reverse();
    var done = list.filter(function (m) { return m.st === 'done'; });
    var todo = list.filter(function (m) { return m.st === 'open' || m.st === 'testing'; });
    var best = done.reduce(function (b, m) { return m.score > b.score ? m : b; }, { score: 0 });
    var avg = done.length ? Math.round(done.reduce(function (t, m) { return t + m.score; }, 0) / done.length) : 0;
    var newest = todo.filter(function (m) { return m.st === 'open'; })[0];
    var next = todo.filter(function (m) { return m.st === 'testing'; })[0] || newest;
    var hero = kindF === 'all' && filter !== 'done' ? next : null;
    var shown = list.filter(function (m) {
      return m !== hero && (kindF === 'all' || kindOf(m.e) === kindF) &&
        (filter === 'all' ? true : filter === 'done' ? m.st === 'done' : (m.st === 'open' || m.st === 'testing'));
    });
    var cnt = function (k) { return list.filter(function (m) { return kindOf(m.e) === k; }).length; };
    var chip = function (attr, id, label, on) { return '<button class="chip" ' + attr + '="' + id + '" aria-pressed="' + on + '">' + label + '</button>'; };
    var stat = function (lab, val, extra) { return '<div class="ms"><div class="cap">' + lab + '</div><div class="ms-v mono">' + val + '</div>' + extra + '</div>'; };
    var pct = list.length ? Math.round(done.length / list.length * 100) : 0;
    document.getElementById('app').innerHTML = '<div class="wrap">' + header('mocks') +
      '<div class="cap">' + esc(todayLine()) + '</div>' +
      '<h1 class="hello">Mocks</h1><p class="sub">A new full SAT every day. Pick one to start, continue or review.</p>' +
      (hero ? heroCard(hero) : '') +
      (guest() ? unlockCard() : '') +
      '<section class="mstats">' +
        stat('Done', done.length + '<small>/' + list.length + '</small>', '<div class="mc-bar one"><i class="rw" style="width:' + pct + '%"></i></div>') +
        stat('Best', best.score || '—', '<small>' + (best.score ? 'Mock ' + pad2(best.e.n) : 'No score yet') + '</small>') +
        stat('Average', avg || '—', '<small>' + (done.length ? 'of ' + done.length + ' finished' : 'Finish one to see it') + '</small>') +
        stat('To do', todo.length, '<small>' + (next ? 'Next: Mock ' + pad2(next.e.n) : 'All caught up') + '</small>') +
      '</section>' +
      '<div class="mfilt"><div class="chips" role="group" aria-label="Type">' + chip('data-kind', 'all', 'All <i>' + list.length + '</i>', kindF === 'all') +
        KINDS.filter(function (k) { return cnt(k[0]); }).map(function (k) { return chip('data-kind', k[0], '<b class="kd kd-' + k[0] + '" aria-hidden="true"></b>' + k[1] + ' <i>' + cnt(k[0]) + '</i>', kindF === k[0]); }).join('') + '</div>' +
      '<div class="chips" role="group" aria-label="Status">' + chip('data-filter', 'all', 'Any', filter === 'all') + chip('data-filter', 'todo', 'To do', filter === 'todo') + chip('data-filter', 'done', 'Done', filter === 'done') + '</div></div>' +
      (shown.length ? '<div class="mgrid">' + shown.map(function (m) { return mockCard(m, !hero && (m === newest || m.st === 'testing')); }).join('') + '</div>'
        : hero ? '' : '<div class="empty">' + (filter === 'done' ? 'Nothing finished here yet. Start with the newest mock.' : filter === 'todo' ? 'You’re all caught up here. A new mock opens every day.' : 'No mocks of this type yet.') + '</div>') +
      (done.length ? '<p class="mlegend"><i class="rw"></i>Reading and Writing <i class="ma"></i>Math <span>each out of 800</span></p>' : '') +
      '<p class="foot">Every mock link you’ve shared before still works.</p></div>';
  }

  /* ------------------------------------------------------------ Me */
  // "Next step first": one task on top (the weakest skill's lesson, then practice on it), then the score trend,
  // the mistake deck and the other weak skills. The skills come from Practice's summary (P.sum in js/practice.js),
  // which follows the account; until Practice has made one, the weakest area of the finished mocks stands in.
  var MX = 0;     // which weak skill the card shows ("Another skill")
  function skillRows() {
    var P = json('isatprep:practice:v1'), out = [];
    ['rw', 'math'].forEach(function (sec) {
      var s = P && P.sum && P.sum[sec];
      if (s && Array.isArray(s.r)) s.r.forEach(function (x) {
        if (Array.isArray(x) && x[2] > 0) out.push({ sec: sec, sk: String(x[0]), dom: x[1], done: x[2], ok: Math.min(x[3] || 0, x[2]), p: Math.min(x[3] || 0, x[2]) / x[2] });
      });
    });
    return out.filter(function (r) { return r.done >= 3; }).sort(function (a, b) { return a.p - b.p || b.done - a.done; });
  }
  function secName(sec) { return sec === 'math' ? 'Math' : 'Reading and Writing'; }
  function lessonOf(sk) { var L = window.IsatLessons, v = L ? L.live(sk) : []; return v.length ? { n: v.length, min: L.minutes(v) } : null; }
  function skillHref(r, go) { return 'practice.html?sec=' + r.sec + '&sk=' + encodeURIComponent(r.sk) + '&go=' + go; }
  function nextSteps() {
    var rows = skillRows(), weak = rows.filter(function (r) { return r.p < 0.75; }).slice(0, 4);
    return weak.length ? { kind: 'weak', list: weak } : rows.length ? { kind: 'sharp', list: rows.slice(0, 1) } : { kind: 'none', list: [] };
  }
  function nextCard(ns, list, pr) {
    var kick, h2, p, acts, more = '';
    var btn = function (href, label, cls) { return '<a class="mx-btn' + (cls ? ' ' + cls : '') + '" href="' + href + '">' + label + ' <span aria-hidden="true">→</span></a>'; };
    if (ns.list.length) {
      var r = ns.list[MX % ns.list.length], ls = lessonOf(r.sk), score = r.ok + ' of ' + r.done + ' right on the first try. ';
      kick = 'Your next step · ' + secName(r.sec);
      h2 = (ns.kind === 'weak' ? 'Fix ' : 'Keep sharp: ') + esc(r.sk);
      p = score + (ns.kind === 'sharp' ? 'It’s your lowest skill, and every skill is above 75%. ' : '') +
        (ls ? 'Watch the lesson (' + (ls.n === 1 ? 'one video' : ls.n + ' short videos') + (ls.min ? ', ' + ls.min + ' min' : '') + '), then practice it.' : 'Practice just this skill.');
      acts = btn(skillHref(r, ls ? 'lesson' : 'drill'), ls ? 'Watch the lesson' : 'Practice it', 'go') +
        (ls ? btn(skillHref(r, 'drill'), 'Practice it', 'alt') : '');
      if (ns.list.length > 1) more = '<button type="button" class="mx-more" data-mx="next">Another skill</button>';
    } else {
      var wa = weakAreas(list)[0];
      kick = 'Your next step';
      if (wa) {
        h2 = 'Work on ' + esc(DOMAIN_SHORT[wa.d] || wa.d);
        p = 'Your weakest area in the mocks: ' + wa.c + ' of ' + wa.t + ' right. Practice it, and your weakest skills show up here.';
        acts = btn('practice.html?sec=' + (wa.sec === 'math' ? 'math' : 'rw'), 'Practice it', 'go');
      } else if (pr.answered) {
        h2 = 'Answer a few more';
        p = 'After three answers in a skill, your weakest ones show up here with a lesson for each.';
        acts = btn('practice.html', 'Open Practice', 'go');
      } else {
        h2 = 'Find your weak spots';
        p = 'Answer some questions and this card tells you which skill to fix first, with a short lesson for it.';
        acts = (ACC() && !guest() ? btn('today.html', 'Play Today’s 10', 'go') + btn('practice.html', 'Open Practice', 'alt') : btn('practice.html', 'Open Practice', 'go'));
      }
    }
    return '<section class="mx-next" id="mxNext" aria-live="polite"><div class="mx-top"><span class="mx-kick">' + kick + '</span>' + more + '</div><h2>' + h2 + '</h2><p>' + p + '</p><div class="mx-acts">' + acts + '</div></section>';
  }
  function trendCard(done) {
    if (!done.length) return guest() ? '' : '<section class="mx-card mx-deck"><div><h3>Score trend</h3><p>Your first mock gives you a starting score.</p></div>' +
      '<a class="bn-btn sm light" href="mocks.html">Open mocks</a></section>';
    var s = done.slice().sort(function (a, b) { return a.e.n - b.e.n; }), last = s[s.length - 1], prev = s[s.length - 2], d = prev ? last.score - prev.score : null;
    return '<section class="mx-card"><div class="mx-head"><h3>Score trend</h3><a class="mx-link" href="mocks.html">All mocks</a></div>' +
      '<div class="mx-big">' + last.score + (d != null ? '<span class="delta' + (d < 0 ? ' neg' : '') + '">' + (d < 0 ? '−' : '+') + Math.abs(d) + '</span>' : '') + '</div>' +
      '<p class="cap">Mock #' + last.e.n + ' · R&amp;W ' + last.rw + ' · Math ' + last.math + (prev ? '' : ' · your first mock') + '</p>' +
      (s.length >= 2 ? '<div class="mx-chart">' + chart(done) + '</div>' : '') + '</section>';
  }
  function deckCard() {
    var P = json('isatprep:practice:v1'), all = 0, due = deckDue();
    if (P && P.at) Object.keys(P.at).forEach(function (k) { if (P.at[k] && P.at[k].md) all++; });
    var h = due ? due + (due === 1 ? ' mistake' : ' mistakes') + ' due' : all ? 'No mistakes due today' : 'Your mistake deck';
    var p = due ? 'Questions you missed, back for another try.' : all ? all + (all === 1 ? ' card waits' : ' cards wait') + ' in your deck. Each comes back on its day.' : 'Questions you miss come back here to try again.';
    return '<section class="mx-card mx-deck"><div><h3>' + h + '</h3><p>' + p + '</p></div>' + (due ? '<a class="bn-btn sm" href="practice.html?deck=1">Review</a>' : '') + '</section>';
  }
  function weakCard(ns) {
    var rest = ns.kind === 'weak' ? ns.list.filter(function (r, i) { return i !== MX % ns.list.length; }) : [];
    if (!rest.length) return '';
    return '<section class="mx-card"><div class="mx-head"><h3>Also weak</h3><a class="mx-link" href="practice.html">Practice</a></div>' + rest.map(function (r) {
      var v = Math.round(r.p * 100);
      return '<a class="mx-wk" href="' + skillHref(r, lessonOf(r.sk) ? 'lesson' : 'drill') + '"><span><b>' + esc(r.sk) + '</b><small>' + secName(r.sec) + ' · ' + r.ok + ' of ' + r.done + '</small></span>' +
        '<em>' + v + '%</em><i class="mx-bar"><i style="width:' + Math.max(4, v) + '%"></i></i></a>';
    }).join('') + '</section>';
  }
  function paintMx() {
    var el = document.getElementById('mxTop'); if (!el) return;
    var list = allMocks(), done = list.filter(function (m) { return m.st === 'done'; }), ns = nextSteps();
    var side = '<div class="mx-side">' + deckCard() + weakCard(ns) + '</div>';      // no mocks yet: the trend's empty row goes last
    el.innerHTML = nextCard(ns, list, practice()) + (done.length ? trendCard(done) + side : side + trendCard(done));
    var c = el.querySelector('.mx-chart'); if (c && c.clientWidth) { mxW = c.clientWidth; c.innerHTML = chart(done, Math.max(300, Math.round(c.clientWidth))); }
  }
  var mxW = 0;
  window.addEventListener('resize', function () {
    var c = document.querySelector('.mx-chart'); if (!c || Math.abs(c.clientWidth - mxW) < 40) return;
    mxW = c.clientWidth; clearTimeout(window.__mxT); window.__mxT = setTimeout(paintMx, 150);
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-mx="next"]'); if (!b) return;
    MX++; paintMx();
    var n = document.getElementById('mxNext'), f = n && n.querySelector('[data-mx="next"]'); if (f) f.focus();
  });
  function renderMe() {
    var list = allMocks(), pr = practice(), bt = battle(), seen = activeDays(list, pr, bt), sk = streakOf(seen), nm = name(), st = stNow();
    var done = list.filter(function (m) { return m.st === 'done'; });
    var best = done.reduce(function (b, m) { return Math.max(b, m.score); }, 0);
    var sub = function (t) { return '<p class="sub">' + t + '</p>'; };
    var stN = st ? st.streak : sk.n, stToday = st ? st.done : sk.today;
    var rows = done.slice().reverse().map(function (m) {
      return '<tr><td class="mono">' + pad2(m.e.n) + '</td><td><a class="rl" href="' + m.href + '">' + esc(m.e.label) + '</a></td><td class="hm">' + fmtDay(m.e.date) + '</td>' +
        '<td class="num mono hm">' + m.rw + '</td><td class="num mono hm">' + m.math + '</td><td class="num mono">' + m.score + '</td><td class="act"><a href="' + m.href + '">Review</a></td></tr>';
    }).join('');
    var table = done.length ? '<table class="tbl"><thead><tr><th>No.</th><th>Mock</th><th class="hm">Date</th><th class="num hm">R&amp;W</th><th class="num hm">Math</th><th class="num">Total</th><th class="act"><span class="sr">Action</span></th></tr></thead><tbody>' + rows + '</tbody></table>'
      : '<p class="empty">No finished mocks yet.</p>';
    document.getElementById('app').innerHTML = '<div class="wrap">' + header('me') +
      '<div class="idrow"><span class="me big" aria-hidden="true">' + esc((nm || '?').charAt(0).toUpperCase()) + '</span><div><div class="cap">Your profile</div><h1>' + esc(nm || 'You') + '</h1></div></div>' +
      '<div class="mx" id="mxTop"></div>' +
      '<section class="metrics">' +
        cell('Streak', stN + (stN === 1 ? ' day' : ' days'), sub(stToday ? 'Active today' : 'Not yet today')) +
        cell('Practice', pr.answered, sub(pr.answered ? Math.round(pr.ok / pr.answered * 100) + '% right' : 'Questions answered')) +
        cell('Best score', best || '—', sub(done.length + ' of ' + list.length + ' mocks done')) +
        cell('Battle', bt && bt.rank ? esc(bt.rank.name) : bt && bt.battles ? 'Level ' + bt.level : '—', sub(bt && bt.battles ? bt.w + 'W · ' + bt.l + 'L · ' + bt.d + 'D' : 'No battles yet')) +
      '</section>' +
      (done.length ? '<div class="panel"><h3>Finished mocks</h3>' + table + '</div>' : '') +
      '<div class="panel"><h3>Settings</h3><div class="setbox">' + (window.IsatInstall ? IsatInstall.rowsHTML() : '') +
        '<div class="setrow"><span><b>Your name</b><small>How Home and this page greet you.</small>' +
          '<form class="namefm" id="nameFm"><label class="sr" for="nameIn">Your name</label><input id="nameIn" maxlength="40" autocomplete="name" placeholder="Your name" value="' + esc(get('isatprep:name') || '') + '"><button class="mini" type="submit">Save</button></form></span></div>' +
        '<div class="setrow"><span><b>Night mode</b><small>Same setting as the mocks, Practice and Battle.</small></span><button class="switch" role="switch" id="themeSw" aria-checked="' + (theme() === 'dark') + '" aria-label="Night mode"></button></div>' +
        (window.IsatXmas && IsatXmas.season ? '<div class="setrow"><span><b>Winter look</b><small>Snow and music until 10 January.</small></span><button class="switch" role="switch" id="xmasSw" aria-checked="' + IsatXmas.on() + '" aria-label="Christmas decorations"></button></div>' : '') +
        (CFG.telegram ? '<div class="setrow"><span><b>Telegram channel</b><small>New mocks are posted there every day.</small></span><a class="mini" href="' + esc(CFG.telegram) + '" target="_blank" rel="noopener">Open ↗</a></div>' : '') +
        (ACC() ? '' : '<div class="setrow"><span><b>Where your progress lives</b><small>On this device and browser only.</small></span></div>') +
      '</div></div>' + accountPanel() + '<p class="foot">isatprep</p></div>';
    paintMx();
    if (window.IsatInstall) IsatInstall.wire();
    if (ACC() && window.IsatNav && IsatNav.awards) IsatNav.awards(document.querySelector('.idrow'), null);
    // Profile and message settings (pf_settings in supabase/profiles.sql). data-invert: the switch shows the opposite of the stored value.
    var sws = document.querySelectorAll('[data-pf]');
    if (sws.length) {
      IsatAccount.rpc('pf_my_settings').then(function (st) {
        sws.forEach(function (sw) { var v = !!(st && st[sw.getAttribute('data-pf')]); if (sw.hasAttribute('data-invert')) v = !v; sw.setAttribute('aria-checked', String(v)); sw.disabled = false; });
      }, function () { });
      sws.forEach(function (sw) {
        sw.addEventListener('click', function () {
          var on = sw.getAttribute('aria-checked') !== 'true', key = sw.getAttribute('data-pf'), val = sw.hasAttribute('data-invert') ? !on : on;
          var args = { p_show_scores: null, p_dm_off: null, p_dm_alerts: null }; args['p_' + key] = val;
          sw.setAttribute('aria-checked', String(on)); sw.disabled = true;
          IsatAccount.rpc('pf_save_settings', args).then(function () { sw.disabled = false; }, function () { sw.setAttribute('aria-checked', String(!on)); sw.disabled = false; });
        });
      });
    }
    // Phase 2 alerts (al_prefs in supabase/phase2.sql). Before that SQL runs, the rows go away.
    var als = document.querySelectorAll('[data-al]');
    if (als.length) {
      IsatAccount.rpc('al_prefs_get').then(function (p) {
        als.forEach(function (sw) { sw.setAttribute('aria-checked', String(!!(p && p[sw.getAttribute('data-al')]))); sw.disabled = false; });
      }, function () { als.forEach(function (sw) { var r = sw.closest('.setrow'); if (r) r.parentNode.removeChild(r); }); });
      als.forEach(function (sw) {
        sw.addEventListener('click', function () {
          var on = sw.getAttribute('aria-checked') !== 'true', args = { p_ghost: null, p_friends: null }; args['p_' + sw.getAttribute('data-al')] = on;
          sw.setAttribute('aria-checked', String(on)); sw.disabled = true;
          IsatAccount.rpc('al_prefs_set', args).then(function () { sw.disabled = false; }, function () { sw.setAttribute('aria-checked', String(!on)); sw.disabled = false; });
        });
      });
    }
    var lb = $('#lbSw');
    if (lb) {
      IsatAccount.rpc('rk_my_hide').then(function (v) { lb.setAttribute('aria-checked', String(!!v)); lb.disabled = false; }, function () { });
      lb.addEventListener('click', function () {
        var on = lb.getAttribute('aria-checked') !== 'true';
        lb.setAttribute('aria-checked', String(on)); lb.disabled = true;
        IsatAccount.rpc('rk_set_hide', { p_hide: on }).then(function () { lb.disabled = false; }, function () { lb.setAttribute('aria-checked', String(!on)); lb.disabled = false; });
      });
    }
    var cf = $('#claimFm');
    if (cf) cf.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = ($('#claimIn').value || '').trim().replace(/^@+/, ''), msg = $('#claimMsg');
      if (!/^[A-Za-z0-9_]{3,40}$/.test(v)) { msg.textContent = 'Type the old username (letters, numbers or _).'; return; }
      msg.textContent = 'Sending…';
      IsatAccount.claim(v, '').then(function () { render(); }, function (e) {
        msg.textContent = /too_many/.test(String(e && e.message)) ? 'You already have 3 requests waiting. We’ll check them soon.' : 'Couldn’t send it. Check your connection and try again.';
      });
    });
    $('#nameFm').addEventListener('submit', function (ev) {
      ev.preventDefault(); var v = ($('#nameIn').value || '').trim().slice(0, 40);
      if (v) set('isatprep:name', v); else { try { localStorage.removeItem('isatprep:name'); } catch (e) { } }
      render();
    });
    $('#themeSw').addEventListener('click', function () { set('isatprep:theme', theme() === 'dark' ? 'light' : 'dark'); applyTheme(); render(); });
    var xs = $('#xmasSw'); if (xs) xs.addEventListener('click', function () { IsatXmas.set(!IsatXmas.on()); render(); });
  }

  // Me page: the Telegram account, log out, and "my old results were under another username".
  function accountPanel() {
    var me = ACC(); if (!me) return '';
    var pull = (IsatAccount.lastPull && IsatAccount.lastPull()) || {}, claims = pull.claims || [];
    var fromSheet = (pull.attempts || []).filter(function (a) { return a.source === 'sheet'; }).length;
    var st = { open: 'waiting for review', approved: 'approved, results added', rejected: 'not approved' };
    return '<div class="panel"><h3>Your account' + (me.is_admin ? ' <a class="tl" href="admin.html">Admin</a>' : '') + '</h3><div class="setbox">' +
      '<div class="setrow"><span><b>Telegram</b><small>Logged in as ' + (me.username ? '@' + esc(me.username) : esc(IsatAccount.displayName() || 'you')) +
        '. Your progress is saved to this account and opens on any device you log in on.</small></span><button class="mini" type="button" data-acct="logout">Log out</button></div>' +
      '<div class="setrow"><span><b>Public profile</b><small>What other members see when they tap your name in Community or Battle.</small></span><a class="mini" href="user.html?' + (me.username ? 'u=' + encodeURIComponent(me.username) : 'id=' + me.tg_id) + '">View</a></div>' +
      '<div class="setrow"><span><b>Show my scores</b><small>Let other members see your mock scores on your profile page. Off = only you see them there.</small></span><button class="switch" role="switch" id="scoresSw" data-pf="show_scores" aria-checked="false" aria-label="Show my scores" disabled></button></div>' +
      '<div class="setrow"><span><b>Hide me from leaderboards</b><small>You keep your place on the <a class="tl" href="ranks.html">Ranks</a> boards, but your name shows as “Hidden student”.</small></span><button class="switch" role="switch" id="lbSw" aria-checked="false" aria-label="Hide me from leaderboards" disabled></button></div>' +
      '<div class="setrow"><span><b>Messages</b><small>Private chats with other members.</small></span><a class="mini" href="messages.html">Open</a></div>' +
      '<div class="setrow"><span><b>Allow new messages</b><small>Off = nobody can start a new chat with you. Chats you already have keep working.</small></span><button class="switch" role="switch" data-pf="dm_off" data-invert="1" aria-checked="false" aria-label="Allow new messages" disabled></button></div>' +
      '<div class="setrow"><span><b>Telegram alerts</b><small>The isatprep bot tells you when someone messages you.</small></span><button class="switch" role="switch" data-pf="dm_alerts" aria-checked="false" aria-label="Telegram alerts for messages" disabled></button></div>' +
      (me.tg_id > 0 ? '<div class="setrow"><span><b>Ghost battle alerts</b><small>The bot tells you when someone beats your recorded run in Battle, with a link to take revenge.</small></span><button class="switch" role="switch" data-al="ghost" aria-checked="false" aria-label="Telegram alerts for ghost battles" disabled></button></div>' +
        '<div class="setrow"><span><b>Friend streak alerts</b><small>A nudge at 21:00 when a friend streak would end tonight.</small></span><button class="switch" role="switch" data-al="friends" aria-checked="false" aria-label="Telegram alerts for friend streaks" disabled></button></div>' : '') +
      '<div class="setrow"><span><b>Old results</b><small>' + (fromSheet ? fromSheet + (fromSheet === 1 ? ' mock' : ' mocks') + ' came from the marathon results list. ' : '') +
        'Took a mock under a different Telegram username? Send the old username and we’ll move those results here.</small>' +
        (claims.length ? '<small>' + claims.map(function (c) { return '@' + esc(c.old) + ': ' + (st[c.status] || c.status); }).join(' · ') + '</small>' : '') +
        '<form class="namefm" id="claimFm"><label class="sr" for="claimIn">Old Telegram username</label><input id="claimIn" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="old username"><button class="mini" type="submit">Send</button></form>' +
        '<small id="claimMsg" aria-live="polite"></small></span></div>' +
      '</div></div>';
  }

  /* ------------------------------------------------------------ boot */
  function render() {
    applyTheme();
    if (PAGE === 'home') renderHome(); else if (PAGE === 'mocks') renderMocks(); else if (PAGE === 'me') renderMe();
    tickClocks();
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-filter],[data-kind]'); if (!b) return;
    if (b.hasAttribute('data-kind')) kindF = b.getAttribute('data-kind'); else filter = b.getAttribute('data-filter');
    renderMocks();
  });
  // Another tab (a mock, Practice, Battle) may change progress or the theme: refresh when we come back.
  // only saved settings from another tab redraw the page (not this tab's session data, e.g. the music position saved every few seconds)
  window.addEventListener('storage', function (ev) { if (READY && ev.storageArea !== window.sessionStorage && (!ev.key || (/^isatprep:/.test(ev.key) && !/^isatprep:music/.test(ev.key)))) render(); });
  window.addEventListener('pageshow', function (ev) { if (READY && ev.persisted) render(); });
  window.addEventListener('isatprep:synced', function () { if (READY) render(); });   // the background sync brought newer progress
  if (!CAT.length) { document.getElementById('app').innerHTML = '<div class="wrap"><p class="empty" style="margin-top:40px">Couldn’t load the list of mocks. Check your connection and reload.</p></div>'; return; }
  // With Telegram accounts on, wait for the login and the account sync (js/account.js) before drawing.
  var READY = false;
  (window.IsatGate || function (f) { f(); })(function () {
    READY = true;
    render();
    timers.push(setInterval(tickClocks, 1000));
  });
})();
