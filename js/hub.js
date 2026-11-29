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
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', theme() === 'dark' ? '#17141f' : '#f6f1ff');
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
  function name() {
    var n = (get('isatprep:name') || '').trim();
    if (!n) { var b = json('isatprep:battle:profile'); n = b && b.nick ? b.nick : ''; }
    return n.split(/\s+/)[0].slice(0, 24);
  }

  /* ------------------------------------------------------------ shared bits */
  function header(active) {
    var nm = name(), tabs = (window.IsatNav && IsatNav.tabs) || [];
    return '<header class="top"><a class="logo" href="home.html"><i>i</i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '"' + (t.id === active ? ' class="on" aria-current="page"' : '') + '>' + t.label + '</a>'; }).join('') + '</nav>' +
      '<a class="me" href="profile.html" aria-label="Your profile">' + esc((nm || '?').charAt(0).toUpperCase()) + '</a></header>';
  }
  function spark(scores, color) {
    if (scores.length < 2) return '';
    var lo = Math.min.apply(null, scores), hi = Math.max.apply(null, scores), span = Math.max(40, hi - lo), w = 120, h = 36;
    var pts = scores.map(function (s, i) { return [4 + i * (w - 8) / (scores.length - 1), h - 3 - (s - lo) / span * (h - 8)]; });
    var last = pts[pts.length - 1];
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') +
      '" fill="none" stroke="' + (color || '#111') + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="4" fill="' + (color || '#111') + '"/></svg>';
  }
  function shield(c) {
    return '<svg class="shield" viewBox="0 0 40 44" width="54" height="60" aria-hidden="true"><path d="M20 2l16 7v13c0 9.5-7 16-16 20C11 38 4 31.5 4 22V9z" fill="' + (c || '#fff') + '" stroke="#111" stroke-width="2.5"/>' +
      (c ? '<path d="M20 12l6 7-6 9-6-9z" fill="#fff" stroke="#111" stroke-width="2"/>' : '<text x="20" y="28" text-anchor="middle" font-size="16" font-weight="800" fill="#111" font-family="system-ui,sans-serif">?</text>') + '</svg>';
  }
  function ticket(m) {
    var e = m.e, big, small, badge;
    if (m.st === 'done') { big = String(m.score); small = m.ans.open ? 'Review answers' : m.ans.text; badge = 'Done'; }
    else if (m.st === 'testing') { big = 'Continue →'; small = 'Saved on this device'; badge = 'Started'; }
    else if (m.st === 'closed') { big = 'Closed'; small = 'Closed ' + fmtDay(dayKey(Date.parse(e.closesAt))); badge = ''; }
    else if (m.st === 'soon') { big = 'Soon'; small = 'Opens ' + fmtWhen(e.opensAt); badge = ''; }
    else { big = 'Start →'; small = m.ans.text; badge = dayKey(now()) === e.date ? 'New' : ''; }
    return '<a class="tk ' + m.st + '" href="' + m.href + '"><div class="no">#' + e.n + '</div>' + (badge ? '<span class="st">' + badge + '</span>' : '') +
      '<span class="lb">' + esc(e.label) + ' · ' + fmtDay(e.date) + '</span><hr><div class="sc">' + esc(big) + '</div><span class="sm">' + esc(small) + '</span></a>';
  }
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

    var hello;
    if (!tm) hello = 'Hey ' + esc(nm || 'there') + ',<br>welcome to <u>isatprep</u>.';
    else if (tm.st === 'done') hello = 'Nice work, ' + esc(nm || 'you') + '.<br>Mock #' + tm.e.n + ' is <u>done</u>.';
    else if (tm.st === 'testing') hello = 'Hey ' + esc(nm || 'there') + ',<br>let’s <u>finish</u> it.';
    else if (tm.e.tag) hello = 'Hey ' + esc(nm || 'there') + ',<br>today’s one is <u>spicy</u>.';
    else hello = 'Hey ' + esc(nm || 'there') + ',<br>mock #' + tm.e.n + ' is <u>live</u>.';

    // Today tile
    var today = '';
    if (tm) {
      var e = tm.e, cls = 'today ' + tm.st + (e.tag ? ' has-tag' : ''), lab, h2, p, cta, chips = '', clock = '';
      var hrs = Math.floor(e.minutes / 60) + 'h ' + (e.minutes % 60) + 'm';
      if (tm.st === 'done') {
        lab = 'Mock #' + e.n + ' · done'; h2 = 'You scored ' + tm.score + '.';
        p = 'Reading & Writing ' + tm.rw + ' · Math ' + tm.math + '.' + (best === tm.score && done.length > 1 ? ' Your best yet.' : '');
        cta = '<a class="btn" href="' + tm.href + '">See your results →</a>';
      } else if (tm.st === 'testing') {
        lab = 'Mock #' + e.n + ' · in progress'; h2 = 'You’re mid-test.';
        p = 'Your answers are saved on this device. Pick up right where you left off.';
        cta = '<a class="btn" href="' + tm.href + '">Continue →</a>';
      } else if (tm.st === 'closed') {
        lab = 'Mock #' + e.n + ' · closed'; h2 = 'This one has closed.'; p = 'A new mock drops every day. Older mocks are in the Mocks tab.';
        cta = '<a class="btn" href="mocks.html">All mocks →</a>';
      } else {
        lab = 'Mock #' + e.n + ' · ' + (tm.st === 'soon' ? 'opens ' + fmtWhen(e.opensAt) : 'open now'); h2 = esc(e.headline); p = esc(e.blurb);
        chips = '<div class="chips"><span>' + e.questions + ' questions</span><span>' + hrs + '</span><span>Adaptive</span></div>';
        cta = '<a class="btn" href="' + tm.href + '">Let’s go →</a>';
      }
      if (!tm.ans.open && tm.ans.at) clock = '<div class="clock">Answers drop in <b data-until="' + tm.ans.at + '">--:--:--</b></div>';
      today = '<section class="t ' + cls + '">' + (e.tag ? '<span class="sticker">' + esc(e.tag) + ' ★</span>' : '') +
        '<div class="lab">' + lab + '</div><h2>' + h2 + '</h2><p>' + p + '</p>' + chips + cta + clock + '<div class="blob"></div><div class="blob2"></div></section>';
    }

    // Score tile
    var score = '<section class="t score"><div class="lab">Last score</div>';
    if (last) {
      var delta = prev ? last.score - prev.score : null;
      score += '<span class="big-num">' + last.score + '</span><span class="cap">' + (delta == null ? 'Mock #' + last.e.n : (delta >= 0 ? '+' : '−') + Math.abs(delta) + ' vs #' + prev.e.n) + (last.score === best && done.length > 1 ? ' · your best' : '') + '</span>' +
        spark(list.filter(function (m) { return m.st === 'done'; }).map(function (m) { return m.score; }));
    } else score += '<span class="big-num">—</span><span class="cap">Finish a mock to get your score.</span>';
    score += '</section>';

    // Streak tile
    var flames = ''; for (var i = 6; i >= 0; i--) flames += '<i' + (seen[shiftDay(dayKey(now()), -i)] ? '' : ' class="off"') + ' title="' + fmtDay(shiftDay(dayKey(now()), -i)) + '"></i>';
    var streak = '<section class="t streak"><div class="lab">Streak</div><span class="big-num">' + sk.n + (sk.n === 1 ? ' day' : ' days') + '</span><span class="cap">' +
      (sk.n === 0 ? 'Do one thing today to start one.' : sk.today ? 'You showed up today.' : 'Don’t break it today.') + '</span><div class="flames" aria-label="Last 7 days">' + flames + '</div></section>';

    // Weak spots
    var weak = weakAreas(list), wk = '<section class="t weak wide"><div class="lab">Your weak spots</div>';
    if (weak.length) {
      var w0 = weak[0];
      wk += '<ul>' + weak.map(function (g) { return '<li><span>' + esc(DOMAIN_SHORT[g.d] || g.d) + '<small>' + (g.sec === 'math' ? 'Math' : 'Reading & Writing') + ' · ' + g.c + ' of ' + g.t + ' right</small></span><span class="p">' + Math.round(g.p * 100) + '%</span></li>'; }).join('') + '</ul>' +
        '<a class="mini" href="practice.html?sec=' + (w0.sec === 'math' ? 'math' : 'rw') + '">Practice ' + (w0.sec === 'math' ? 'Math' : 'R&amp;W') + ' →</a>';
    } else wk += '<p class="note">Finish a mock and your three weakest areas show up here.</p><a class="mini" href="practice.html">Open Practice →</a>';
    wk += '</section>';

    // Battle
    var bx = '<section class="t battle wide">';
    if (bt && bt.rank) {
      bx += shield(bt.rank.c) + '<div class="lab">Battle rank</div><b class="rank">' + esc(bt.rank.name) + ' · ' + bt.rating + '</b>' +
        '<p class="note" style="margin-bottom:4px">' + (bt.next ? (bt.next.min - bt.rating) + ' points to ' + bt.next.name + '.' : 'Top rank. Legend.') + ' Level ' + bt.level + '.</p>';
    } else if (bt && bt.battles) {
      bx += shield('') + '<div class="lab">Battle</div><b class="rank">Level ' + bt.level + '</b><p class="note" style="margin-bottom:4px">' + bt.w + ' wins so far. Play Quick Match to get a rank.</p>';
    } else {
      bx += shield('') + '<div class="lab">Battle mode</div><b class="rank">1v1 SAT battles</b><p class="note">Race a friend or a bot. Win XP, badges and a rank.</p>';
    }
    if (bt && bt.battles) bx += '<div class="xpbar" aria-label="XP to next level"><i style="width:' + Math.round(bt.into / bt.need * 100) + '%"></i></div>';
    bx += '<a class="mini" href="battle.html">' + (bt && bt.battles ? 'Battle again ⚔' : 'Start a battle ⚔') + '</a></section>';

    var tickets = list.slice().reverse().map(ticket).join('');
    document.getElementById('app').innerHTML = '<div class="wrap">' + header('home') +
      '<h1 class="hello">' + hello + '</h1>' +
      '<div class="bento">' + today + score + streak + wk + bx + '</div>' +
      '<div class="sec"><h3>Your mocks</h3><a class="mini" href="mocks.html">See all</a></div>' +
      '<div class="tickets">' + tickets + '</div>' +
      '<p class="foot">Your progress is saved on this device.</p></div>';
  }

  /* ------------------------------------------------------------ Mocks */
  var filter = 'all';
  function renderMocks() {
    var list = allMocks().reverse();
    var done = list.filter(function (m) { return m.st === 'done'; });
    var best = done.reduce(function (b, m) { return Math.max(b, m.score); }, 0);
    var shown = list.filter(function (m) { return filter === 'all' ? true : filter === 'done' ? m.st === 'done' : (m.st === 'open' || m.st === 'testing'); });
    var f = function (id, label) { return '<button data-filter="' + id + '" aria-pressed="' + (filter === id) + '">' + label + '</button>'; };
    document.getElementById('app').innerHTML = '<div class="wrap">' + header('mocks') +
      '<h1 class="hello">Every <u>mock</u>,<br>one place.</h1>' +
      '<p class="sub">' + done.length + ' of ' + list.length + ' done' + (best ? ' · best ' + best : '') + ' · a new one every day</p>' +
      '<div class="filters" role="group" aria-label="Show">' + f('all', 'All') + f('todo', 'To do') + f('done', 'Done') + '</div>' +
      (shown.length ? '<div class="tgrid">' + shown.map(ticket).join('') + '</div>' : '<div class="empty">' + (filter === 'done' ? 'Nothing finished yet. Start with the newest mock.' : 'You’re all caught up. The next mock drops tomorrow.') + '</div>') +
      '<p class="foot">Tap a mock to start, continue or review it. Each mock link you’ve shared before still works.</p></div>';
  }

  /* ------------------------------------------------------------ Me */
  function renderMe() {
    var list = allMocks(), pr = practice(), bt = battle(), seen = activeDays(list, pr, bt), sk = streakOf(seen), nm = name();
    var done = list.filter(function (m) { return m.st === 'done'; });
    var best = done.reduce(function (b, m) { return Math.max(b, m.score); }, 0);
    var stat = function (cls, lab, big, cap) { return '<section class="t ' + cls + '"><div class="lab">' + lab + '</div><b>' + big + '</b><span class="cap">' + cap + '</span></section>'; };
    var hist = done.length ? '<div class="hist">' + done.slice().reverse().map(function (m) {
      var w = Math.max(4, Math.min(100, (m.score - 400) / 12));
      return '<a class="hrow" href="' + m.href + '"><span class="n">#' + m.e.n + '</span><span><div class="bar"><i style="width:' + w.toFixed(1) + '%"></i></div><div class="meta">' + esc(m.e.label) + ' · ' + fmtDay(m.e.date) + ' · R&amp;W ' + m.rw + ' · Math ' + m.math + '</div></span><span class="s">' + m.score + '</span></a>';
    }).join('') + '</div>' : '<div class="empty">No finished mocks on this device yet.</div>';
    document.getElementById('app').innerHTML = '<div class="wrap">' + header('me') +
      '<div class="idrow"><span class="me big" aria-hidden="true">' + esc((nm || '?').charAt(0).toUpperCase()) + '</span><div><h1>' + esc(nm || 'You') + '</h1>' +
      '<form class="namefm" id="nameFm" style="margin-top:10px"><label class="sr" for="nameIn">Your name</label><input id="nameIn" maxlength="40" autocomplete="name" placeholder="Your name" value="' + esc(get('isatprep:name') || '') + '"><button class="mini" type="submit">Save</button></form></div></div>' +
      '<div class="stat4">' +
        stat('score', 'Best score', best || '—', done.length + ' of ' + list.length + ' mocks done') +
        stat('streak', 'Streak', sk.n + (sk.n === 1 ? ' day' : ' days'), sk.today ? 'Active today' : 'Not yet today') +
        stat('weak', 'Practice', pr.answered, pr.answered ? Math.round(pr.ok / pr.answered * 100) + '% right' : 'questions answered') +
        stat('battle', 'Battle', bt && bt.rank ? esc(bt.rank.name) : bt && bt.battles ? 'Lvl ' + bt.level : '—', bt && bt.battles ? bt.w + 'W · ' + bt.l + 'L · ' + bt.d + 'D' : 'No battles yet') +
      '</div>' +
      '<div class="sec"><h3>Score history</h3></div>' + hist +
      '<div class="sec"><h3>Settings</h3></div>' +
      '<section class="t plain">' +
        '<div class="setrow"><span><b>Night mode</b><br><span class="cap" style="color:var(--soft)">Same setting as the mocks, Practice and Battle.</span></span><button class="switch" role="switch" id="themeSw" aria-checked="' + (theme() === 'dark') + '" aria-label="Night mode"></button></div>' +
        (CFG.telegram ? '<div class="setrow"><span><b>Telegram channel</b><br><span class="cap" style="color:var(--soft)">New mocks are posted there every day.</span></span><a class="mini" href="' + esc(CFG.telegram) + '" target="_blank" rel="noopener">Open ↗</a></div>' : '') +
        '<div class="setrow"><span><b>Where your progress lives</b><br><span class="cap" style="color:var(--soft)">On this device and browser only, for now. Accounts that sync across devices are coming.</span></span></div>' +
      '</section><p class="foot">isatprep</p></div>';
    $('#nameFm').addEventListener('submit', function (ev) {
      ev.preventDefault(); var v = ($('#nameIn').value || '').trim().slice(0, 40);
      if (v) set('isatprep:name', v); else { try { localStorage.removeItem('isatprep:name'); } catch (e) { } }
      render();
    });
    $('#themeSw').addEventListener('click', function () { set('isatprep:theme', theme() === 'dark' ? 'light' : 'dark'); applyTheme(); render(); });
  }

  /* ------------------------------------------------------------ boot */
  function render() {
    applyTheme();
    if (PAGE === 'home') renderHome(); else if (PAGE === 'mocks') renderMocks(); else if (PAGE === 'me') renderMe();
    tickClocks();
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-filter]'); if (!b) return;
    filter = b.getAttribute('data-filter'); renderMocks();
  });
  // Another tab (a mock, Practice, Battle) may change progress or the theme: refresh when we come back.
  window.addEventListener('storage', function (ev) { if (!ev.key || /^isatprep:/.test(ev.key)) render(); });
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) render(); });
  if (!CAT.length) { document.getElementById('app').innerHTML = '<div class="wrap"><p class="empty" style="margin-top:40px">Couldn’t load the list of mocks. Check your connection and reload.</p></div>'; return; }
  render();
  timers.push(setInterval(tickClocks, 1000));
})();
