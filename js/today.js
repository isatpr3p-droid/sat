/* isatprep · Today's 10 (today.html): ten questions a day, the same for everyone, checked on the server.
   The day's questions come in a locked file (practice/t10/<file>.enc) whose key the server gives out only on that day
   (supabase/daily.sql → t10_today); the explanations unlock after the last answer. Right on the first try = green,
   on the second try = yellow, wrong or skipped = red. The result is a shareable grid and a place on the day's board. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  var C = window.SATCore || {};
  var TZ = CFG.timeZone || 'Asia/Tashkent';
  var $app = document.getElementById('app');
  var view = { data: null, qs: null, xs: null, me: null, picked: null, tried: [], last: null, busy: false, board: null, open: {} };
  var SEC = { rw: 'Reading and Writing', math: 'Math' }, DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
  var TIMER = 0;
  if (!$app || document.body.getAttribute('data-page') !== 'today') return;

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rpc(fn, args) { return IsatAccount.rpc(fn, args || {}); }
  function clock(ms) { var s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }
  function dayLong(d) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00Z')); } catch (e) { return d; } }
  function dayShort(d) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(d + 'T12:00:00Z')); } catch (e) { return d; } }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 't10-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.classList.add('out'); }, 2600); setTimeout(function () { t.remove(); }, 3100);
  }
  function header() {
    var tabs = (window.IsatNav && IsatNav.tabs) || [], nm = ((window.IsatAccount && IsatAccount.me()) || {}).first_name || '?';
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '"' + (t.id === 'home' ? ' class="on"' : '') + '>' + t.label + '</a>'; }).join('') + '</nav>' +
      '<a class="me" href="profile.html" aria-label="Your profile">' + esc(nm.charAt(0).toUpperCase()) + '</a></header>';
  }
  function renderMath(el) {
    if (!el || !window.renderMathInElement) return;
    try { window.renderMathInElement(el, { delimiters: [{ left: '\\(', right: '\\)', display: false }, { left: '\\[', right: '\\]', display: true }], throwOnError: false }); } catch (e) { }
  }

  // ---- the locked files
  function bytes(b64) { var b = atob(b64), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function unlock(file, key) {
    return fetch('practice/t10/' + file + '.enc').then(function (r) { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); }).then(function (buf) {
      var all = new Uint8Array(buf);
      return crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['decrypt']).then(function (k) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, k, all.subarray(12));
      });
    }).then(function (plain) {
      return new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    }).then(function (t) { return JSON.parse(t); });
  }

  // ---- the grid
  function cells(marks, n, cls) {
    var h = '';
    for (var i = 0; i < n; i++) {
      var m = marks.charAt(i), now = !m && i === marks.length && cls === 'bar';
      h += '<i class="' + (m ? 'm-' + m : '') + (now ? ' now' : '') + '"' + (m ? ' title="' + { g: 'Right', y: 'Right on the 2nd try', r: 'Wrong' }[m] + '"' : '') + '></i>';
    }
    return '<span class="t10-grid ' + (cls || '') + '" role="img" aria-label="' + marks.length + ' of ' + n + ' answered">' + h + '</span>';
  }
  function solved(m) { return (m.match(/[gy]/g) || []).length; }
  function shareText() {
    var m = view.me.marks, sq = m.split('').map(function (c) { return { g: '🟩', y: '🟨', r: '🟥' }[c]; });
    var url = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, 'today.html');
    return 'isatprep · Today’s 10 · ' + dayShort(view.data.day) + '\n' + sq.slice(0, 5).join('') + '\n' + sq.slice(5).join('') + '\n' +
      solved(m) + '/10 · ' + clock(view.me.ms || 0) + '\n' + url;
  }

  // ---- screens
  function paint() {
    clearInterval(TIMER);
    var d = view.data, me = view.me;
    var body;
    if (!d) body = '<p class="t10-wait">Loading today’s questions…</p>';
    else if (d.none) body = '<section class="bn-card t10-intro"><div class="bn-kick">Today’s 10</div><h2>Not ready yet.</h2><p>Today’s set isn’t out yet. Check back a little later.</p></section>';
    else if (me && me.done) body = doneHTML();
    else if (me && view.qs) body = playHTML();
    else body = introHTML();
    var playing = me && !me.done && view.qs;
    var hello = playing ? '' : '<h1 class="hello">Today’s 10.<span>' + (me && me.done ? 'Back tomorrow with ten new ones.' : 'The same ten for everyone.') + '</span></h1>';
    $app.innerHTML = '<div class="wrap t10' + (playing ? ' playing' : '') + '">' + header() + hello + body + '</div>';
    document.body.classList.toggle('t10-on', !!playing);
    if (me && !me.done && view.qs) { renderMath($('.t10-q')); tick(); TIMER = setInterval(tick, 1000); var inp = $('#t10In'); if (inp && matchMedia('(pointer: fine)').matches) inp.focus(); }
    if (me && me.done) { renderMath($('.t10-review')); }
  }
  function introHTML() {
    var d = view.data, st = d.streak || {};
    var parts = d.items.reduce(function (a, it) { a[it.sec] = (a[it.sec] || 0) + 1; return a; }, {});
    return '<section class="bn-card t10-intro"><div class="bn-kick">Today’s 10 · ' + esc(dayLong(d.day)) + '</div>' +
      '<h2>Ten questions. Same for everyone.</h2>' +
      '<p>' + (parts.rw || 0) + ' Reading and Writing, then ' + (parts.math || 0) + ' Math, easy to hard. Right on the first try is green, on the second try yellow.</p>' +
      cells('', 10, 'big') +
      '<div class="bn-chips"><span>' + (d.played ? d.played + ' played today' : 'Be the first today') + '</span><span>About 10 minutes</span>' +
      (st.streak ? '<span class="t10-fire">' + st.streak + '-day streak</span>' : '') + '</div>' +
      '<button class="bn-btn" type="button" data-act="start"' + (view.busy ? ' disabled' : '') + '>' + (view.busy ? 'Opening…' : 'Start') + ' <span aria-hidden="true">→</span></button>' +
      '<p class="t10-small">One go per day. The clock runs from Start to your last answer.</p></section>';
  }
  function playHTML() {
    var me = view.me, i = me.idx, q = view.qs[i], it = view.data.items[i], closed = !!view.last;
    var pass = q.p ? '<div class="t10-pass">' + q.p + '</div>' : '';
    var ans;
    if (q.t === 'mcq') {
      ans = '<div class="t10-choices" role="radiogroup" aria-label="Answer choices">' + q.c.map(function (c, k) {
        var L = 'ABCD'.charAt(k), sel = view.picked === L, tried = view.tried.indexOf(L) >= 0, key = closed && view.last.key === L;
        var cls = 't10-ch' + (sel ? ' sel' : '') + (tried ? ' tried' : '') + (key ? ' key' : '') + (closed && sel && !key ? ' bad' : '');
        return '<button type="button" class="' + cls + '" role="radio" aria-checked="' + sel + '" data-pick="' + L + '"' + (closed || tried ? ' disabled' : '') + '>' +
          '<b>' + L + '</b><span>' + c + '</span></button>';
      }).join('') + '</div>';
    } else {
      ans = '<div class="t10-spr"><label for="t10In">Your answer</label><input id="t10In" type="text" inputmode="decimal" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="6" value="' + esc(view.picked || '') + '"' + (closed ? ' disabled' : '') + '>' +
        '<p class="t10-prev" id="t10Prev"></p>' + (view.tried.length ? '<p class="t10-tried">Tried: ' + view.tried.map(esc).join(', ') + '</p>' : '') +
        (closed ? '<p class="t10-keyline">Answer: <b>' + esc(view.last.key) + '</b></p>' : '') + '</div>';
    }
    var fb = '';
    if (closed) fb = { g: '<p class="t10-fb g">Right on the first try.</p>', y: '<p class="t10-fb y">Right on the second try.</p>', r: '<p class="t10-fb r">' + (view.picked ? 'Not this time.' : 'Skipped.') + ' The answer is ' + esc(view.last.key) + '.</p>' }[view.last.mark];
    else if (view.tried.length) fb = '<p class="t10-fb y">Not quite. One more try.</p>';
    var foot = closed
      ? '<button class="bn-btn" type="button" data-act="next">' + (i === 9 ? 'See my result' : 'Next') + ' <span aria-hidden="true">→</span></button>'
      : '<button class="t10-skip" type="button" data-act="skip"' + (view.busy ? ' disabled' : '') + '>Skip</button>' +
        '<button class="bn-btn" type="button" data-act="check"' + (view.busy || !view.picked ? ' disabled' : '') + '>' + (view.busy ? 'Checking…' : 'Check') + '</button>';
    return '<div class="t10-bar">' + cells(me.marks, 10, 'bar') + '<span class="t10-clock" id="t10Clock" aria-label="Time">0:00</span></div>' +
      '<section class="t10-q ' + q.sec + '"><div class="t10-meta"><b>' + (i + 1) + ' of 10</b><span>' + SEC[q.sec] + '</span><span class="d-' + q.d + '">' + DIFF[q.d] + '</span><span class="sk">' + esc(it.sk || q.sk || '') + '</span></div>' +
      pass + '<div class="t10-stem">' + q.q + '</div>' + ans + '</section>' +
      '<div class="t10-foot">' + fb + '<div class="t10-btns">' + foot + '</div></div>';
  }
  function doneHTML() {
    var me = view.me, d = view.data, b = view.board;
    var st = view.streak || d.streak || {};
    var board = '';
    if (b && b.top) {
      board = '<section class="bn-card ring t10-board"><div class="bn-head"><h3>Today’s board</h3><small>' + b.n + ' finished</small></div><ol>' +
        b.top.slice(0, 20).map(function (r) {
          return '<li' + (r.me ? ' class="mine"' : '') + '><b>' + r.rank + '</b><span class="nm">' + esc(r.name || 'You') + '</span>' + cells(r.marks, 10, 'sm') + '<em>' + clock(r.ms) + '</em></li>';
        }).join('') + '</ol>' + (b.me && b.me.rank > 20 ? '<p class="t10-small">You: #' + b.me.rank + '</p>' : '') + '</section>';
    }
    var rev = '<section class="bn-card ring t10-review"><div class="bn-head"><h3>Your answers</h3></div>' + (view.qs || []).map(function (q, i) {
      var m = me.marks.charAt(i), a = (me.ans[i] || []).filter(Boolean), x = view.xs && view.xs[i];
      var key = me.keys[i];
      var mine = a.length ? a.map(function (v) { return esc(v); }).join(' → ') : 'skipped';
      return '<details' + (view.open[i] ? ' open' : '') + ' data-i="' + i + '"><summary><i class="m-' + m + '"></i><span>' + (i + 1) + '. ' + esc(q.sk) + '<small>' + SEC[q.sec] + ' · ' + DIFF[q.d] + '</small></span></summary>' +
        '<div class="t10-rq">' + (q.p ? '<div class="t10-pass">' + q.p + '</div>' : '') + '<div class="t10-stem">' + q.q + '</div>' +
        (q.t === 'mcq' ? '<ol class="t10-rch">' + q.c.map(function (c, k) { var L = 'ABCD'.charAt(k); return '<li class="' + (L === key ? 'key' : a.indexOf(L) >= 0 ? 'bad' : '') + '"><b>' + L + '</b><span>' + c + '</span></li>'; }).join('') + '</ol>' : '') +
        '<p class="t10-keyline">You: <b>' + mine + '</b> · Answer: <b>' + esc(key) + '</b></p>' +
        (x ? '<div class="t10-x"><b>Explanation</b>' + x + '</div>' : '<p class="t10-small">No written explanation for this one. <a href="ai.html">Ask the AI Coach</a> to walk you through it.</p>') +
        '</div></details>';
    }).join('') + '</section>';
    var miss = me.marks.replace(/g/g, '').length;
    return '<section class="bn-card t10-res"><div class="bn-kick">Today’s 10 · ' + esc(dayLong(d.day)) + '</div>' +
      '<div class="t10-score"><b>' + solved(me.marks) + '<small>/10</small></b><span>' + clock(me.ms || 0) + '</span>' + (me.rank ? '<span>#' + me.rank + ' of ' + me.n + ' today</span>' : '') + '</div>' +
      cells(me.marks, 10, 'big') +
      (st.streak ? '<p class="t10-fire big">' + st.streak + '-day streak' + (st.freezes ? ' · ' + st.freezes + (st.freezes === 1 ? ' freeze' : ' freezes') + ' saved' : '') + '</p>' : '') +
      '<div class="t10-share"><button class="bn-btn" type="button" data-act="share">Share my grid</button><a class="bn-btn light" data-act="tg" target="_blank" rel="noopener" href="https://t.me/share/url?url=' + encodeURIComponent(location.href.replace(/[?#].*$/, '')) + '&text=' + encodeURIComponent(shareText()) + '"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21.5 4.2 2.9 11.4c-1.3.5-1.2 1.2-.2 1.5l4.8 1.5 1.8 5.6c.2.6.4.8.8.8s.6-.2.9-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.4-1.9zM9 14.1l8.6-5.4c.4-.3.8-.1.5.2l-7.3 6.6-.3 3.2z"/></svg>Telegram</a></div>' +
      (miss ? '<p class="t10-small">' + (miss === 1 ? 'The one you didn’t get on the first try is' : 'The ' + miss + ' you didn’t get on the first try are') + ' in your <a href="practice.html?deck=1">mistake deck</a>. ' + (miss === 1 ? 'It comes' : 'They come') + ' back tomorrow.</p>' : '<p class="t10-small">A clean sweep. Nothing for the mistake deck today.</p>') +
      '<p class="t10-next">Next set in <b id="t10Next">--:--:--</b></p></section>' + board + rev;
  }
  function tick() {
    var el = $('#t10Clock'); if (el && view.me && view.me.started) el.textContent = clock(Date.now() - Date.parse(view.me.started));
  }
  function nextIn() {
    var el = $('#t10Next'); if (!el) return;
    var now = new Date(), t = new Date(now.toLocaleString('en-US', { timeZone: TZ })), left = 86400000 - (t.getHours() * 3600 + t.getMinutes() * 60 + t.getSeconds()) * 1000;
    var s = Math.floor(left / 1000); el.textContent = Math.floor(s / 3600) + ':' + ('0' + Math.floor(s % 3600 / 60)).slice(-2) + ':' + ('0' + s % 60).slice(-2);
  }

  // ---- actions
  function load() {
    return rpc('t10_today').then(function (d) {
      view.data = d; view.me = d.me; view.streak = d.streak;
      if (d.none) return paint();
      return unlock(d.file, d.key).then(function (f) {
        view.qs = f.qs; paint();
        if (view.me && view.me.done) finished();
      });
    }).catch(function (e) {
      $app.innerHTML = '<div class="wrap t10">' + header() + '<section class="bn-card t10-intro"><div class="bn-kick">Today’s 10</div><h2>Couldn’t open today’s set.</h2><p>' +
        (window.DecompressionStream && window.crypto && crypto.subtle ? 'Check your connection and try again.' : 'Your browser is too old for this page. Update it and try again.') +
        '</p><button class="bn-btn" type="button" data-act="reload">Try again</button></section></div>';
    });
  }
  function finished() {
    var me = view.me;
    var p1 = me.xfile ? unlock(me.xfile, me.xkey).then(function (f) { view.xs = f.xs; }, function () { }) : Promise.resolve();
    var p2 = rpc('t10_board').then(function (b) { view.board = b; }, function () { });
    Promise.all([p1, p2]).then(function () { paint(); nextIn(); });
    clearInterval(TIMER); TIMER = setInterval(nextIn, 1000); nextIn();
    try { localStorage.setItem('isatprep:t10:last', JSON.stringify({ day: view.data.day, marks: me.marks, ms: me.ms, rank: me.rank || null, n: me.n || null })); } catch (e) { }
  }
  function streakChanged(s) {
    if (!s) return;
    view.streak = s;
    if (window.IsatNav && IsatNav.setStreak) IsatNav.setStreak(s);
  }
  function start() {
    view.busy = true; paint();
    rpc('t10_start').then(function (me) { view.busy = false; view.me = me; view.picked = null; view.tried = []; view.last = null; paint(); if (me.done) finished(); },
      function () { view.busy = false; paint(); toast('Couldn’t start. Check your connection and try again.'); });
  }
  function answer(a) {
    if (view.busy || view.last) return;
    var i = view.me.idx;
    view.busy = true; paint();
    rpc('t10_answer', { p_idx: i, p_answer: a }).then(function (r) {
      view.busy = false;
      if (r.stale) { view.me = r.me; view.picked = null; view.tried = []; view.last = null; paint(); if (r.me.done) finished(); return; }
      if (r.retry) { view.tried.push(a); view.picked = null; paint(); var q = $('.t10-q'); if (q) { q.classList.remove('shake'); void q.offsetWidth; q.classList.add('shake'); } return; }
      view.last = { mark: r.mark, key: r.key, idx: i };
      if (r.streak) streakChanged(r.streak);
      // keep the question on screen with its answer until "Next" (even after the last one)
      view.full = r.me; view.me = Object.assign({}, r.me, { idx: i, done: false });
      paint();
    }, function () { view.busy = false; paint(); toast('Couldn’t check that. Try again.'); });
  }
  function next() {
    view.me = view.full || view.me; view.full = null; view.picked = null; view.tried = []; view.last = null;
    paint(); window.scrollTo(0, 0);
    if (view.me.done) finished();
  }
  function share() {
    var text = shareText();
    rpc('t10_shared').catch(function () { });
    if (navigator.share) { navigator.share({ text: text }).catch(function () { }); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied. Paste it anywhere.'); }, function () { toast('Couldn’t copy. Use Send on Telegram.'); });
  }

  $app.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act],[data-pick]'); if (!b) return;
    if (b.hasAttribute('data-pick')) { if (view.last || b.disabled) return; view.picked = b.getAttribute('data-pick'); paint(); return; }
    var a = b.getAttribute('data-act');
    if (a === 'start') start();
    else if (a === 'check' && view.picked) answer(view.picked);
    else if (a === 'skip') answer('');
    else if (a === 'next') next();
    else if (a === 'share') share();
    else if (a === 'tg') rpc('t10_shared').catch(function () { });
    else if (a === 'reload') { view.data = null; paint(); load(); }
  });
  $app.addEventListener('toggle', function (e) { var d = e.target; if (d.tagName === 'DETAILS') view.open[d.getAttribute('data-i')] = d.open; }, true);
  $app.addEventListener('input', function (e) {
    if (e.target.id !== 't10In') return;
    var v = C.sanitizeSpr ? C.sanitizeSpr(e.target.value) : e.target.value;
    if (v !== e.target.value) e.target.value = v;
    view.picked = v || null;
    var p = C.sprPreview ? C.sprPreview(v) : null, prev = $('#t10Prev');
    if (prev) { prev.innerHTML = !p || p.kind === 'empty' ? '' : p.kind === 'invalid' ? 'Not a complete number yet' : 'You entered \\(' + p.tex + '\\)'; renderMath(prev); }
    var ck = $('[data-act="check"]'); if (ck) ck.disabled = view.busy || !view.picked;
  });
  document.addEventListener('keydown', function (e) {
    if (!view.me || view.me.done || !view.qs || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter') {
      if (view.last) { e.preventDefault(); next(); } else if (view.picked) { e.preventDefault(); answer(view.picked); }
      return;
    }
    if (e.target.id === 't10In' || view.last) return;
    var q = view.qs[view.me.idx]; if (!q || q.t !== 'mcq') return;
    var L = { 1: 'A', 2: 'B', 3: 'C', 4: 'D', a: 'A', b: 'B', c: 'C', d: 'D' }[e.key.toLowerCase()];
    if (L && view.tried.indexOf(L) < 0) { view.picked = L; paint(); }
  });

  (window.IsatGate || function (f) { f(); })(function () {
    if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = '<div class="wrap t10">' + header() + '<p class="empty">Today’s 10 needs an account.</p></div>'; return; }
    paint(); load();
  });
})();
