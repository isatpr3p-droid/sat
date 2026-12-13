/* isatprep · Today's 10 (today.html): ten questions a day, the same for everyone, checked on the server.
   The day's questions come in a locked file (practice/t10/<file>.enc) whose key the server gives out only on that day
   (supabase/daily.sql → t10_today); the explanations unlock after the last answer. Right on the first try = green,
   on the second try = yellow, wrong or skipped = red. The result is a shareable grid and a place on the day's board.
   today.html?c=<id> plays a group challenge from Messages the same way (supabase/phase2.sql → gc_*): 5 or 10 questions from
   the Practice bank, checked on the server, 24 hours for everyone in the group, a board that the chat card mirrors.
   Signed out, it's a taste: the first 3 questions, checked by t10_guest. The tries are kept on the device (GKEY), and once the
   visitor signs in, Start plays them again for the account (t10_answer, in the same order), so the set goes on from question 4. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  var C = window.SATCore || {};
  var TZ = CFG.timeZone || 'Asia/Tashkent';
  var $app = document.getElementById('app');
  var view = { data: null, qs: null, xs: null, me: null, picked: null, tried: [], last: null, busy: false, board: null, open: {} };
  var SEC = { rw: 'Reading and Writing', math: 'Math' }, DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
  var TIMER = 0;
  var GUEST = false, G_N = 3, GKEY = 'isatprep:t10:guest';
  if (!$app || document.body.getAttribute('data-page') !== 'today') return;
  var CH = +((location.search.match(/[?&]c=(\d{1,12})(?:&|$)/) || [])[1] || 0);      // a group challenge
  var BANK_VER = (document.querySelector('meta[name="bank-version"]') || {}).content || '1';
  function N() { return CH && view.ch ? view.ch.n : 10; }

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rpc(fn, args) { return IsatAccount.rpc(fn, args || {}); }
  // a guest's tries on today's first 3: { day, log: [[first try, second try?], …], marks }
  function gGet(day) { try { var g = JSON.parse(localStorage.getItem(GKEY) || 'null'); return g && g.day === day && g.log && g.log.length ? g : null; } catch (e) { return null; } }
  function gSave() { try { localStorage.setItem(GKEY, JSON.stringify({ day: view.data.day, log: view.glog, marks: view.me.marks })); } catch (e) { } }
  function gClear() { try { localStorage.removeItem(GKEY); } catch (e) { } }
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
      (GUEST ? '<a class="me t10-in" href="welcome.html?next=today.html">Sign in</a>' : '<a class="me" href="profile.html" aria-label="Your profile">' + esc(nm.charAt(0).toUpperCase()) + '</a>') + '</header>';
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
  function left(ms) { var m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60); return h ? h + 'h ' + (m % 60) + 'm' : m + 'm'; }
  function fmtName(f) { return { rw: 'Reading and Writing', math: 'Math', mixed: 'Mixed' }[f] || ''; }
  function groupUrl() { return 'messages.html?t=' + view.ch.thread; }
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
    if (CH) return paintCh();
    if (!d) body = '<p class="t10-wait">Loading today’s questions…</p>';
    else if (d.none) body = '<section class="bn-card t10-intro"><div class="bn-kick">Today’s 10</div><h2>Not ready yet.</h2><p>Today’s set isn’t out yet. Check back a little later.</p></section>';
    else if (me && me.done) body = doneHTML();
    else if (GUEST && me && me.idx >= G_N) body = guestEndHTML();
    else if (me && view.qs) body = playHTML();
    else body = introHTML();
    var playing = me && !me.done && view.qs && !(GUEST && me.idx >= G_N);
    var hello = playing ? '' : '<h1 class="hello">Today’s 10.<span>' + (me && me.done ? 'Back tomorrow with ten new ones.' : 'The same ten for everyone.') + '</span></h1>';
    $app.innerHTML = '<div class="wrap t10' + (playing ? ' playing' : '') + '">' + header() + hello + body + '</div>';
    document.body.classList.toggle('t10-on', !!playing);
    if (playing) { renderMath($('.t10-q')); tick(); TIMER = setInterval(tick, 1000); var inp = $('#t10In'); if (inp && matchMedia('(pointer: fine)').matches) inp.focus(); }
    if (me && me.done) { renderMath($('.t10-review')); }
  }
  // ---- group challenge screens
  function paintCh() {
    var c = view.ch, me = view.me, body;
    var playing = !!(c && me && !me.done && view.qs && !c.closed);
    if (!c) body = '<p class="t10-wait">' + (view.err || 'Loading the challenge…') + '</p>';
    else if (me && me.done) body = doneHTML();
    else if (playing) body = playHTML();
    else body = chIntroHTML();
    var hello = playing ? '' : '<h1 class="hello">Group challenge.<span>' + (c ? esc(c.title || 'Your group') : 'From your group chat.') + '</span></h1>';
    $app.innerHTML = '<div class="wrap t10 gc' + (playing ? ' playing' : '') + '">' + header() + hello + body + '</div>';
    document.body.classList.toggle('t10-on', playing);
    if (playing) { renderMath($('.t10-q')); tick(); TIMER = setInterval(tick, 1000); var inp = $('#t10In'); if (inp && matchMedia('(pointer: fine)').matches) inp.focus(); }
    if (me && me.done) renderMath($('.t10-review'));
  }
  function chBoardHTML(title) {
    var c = view.ch, b = c.board || [];
    if (!b.length) return '';
    return '<section class="bn-card ring t10-board"><div class="bn-head"><h3>' + title + '</h3><small>' + b.length + ' played</small></div><ol>' +
      b.slice(0, 50).map(function (r) {
        return '<li' + (r.me ? ' class="mine"' : '') + '><b>' + (r.rank === 1 && c.closed ? '🏆' : r.rank) + '</b><span class="nm">' + esc(r.me ? 'You' : r.name) + '</span>' + cells(r.marks, c.n, 'sm') + '<em>' + clock(r.ms) + '</em></li>';
      }).join('') + '</ol></section>';
  }
  function chIntroHTML() {
    var c = view.ch, me = view.me, parts = c.items.reduce(function (a, it) { a[it.sec] = (a[it.sec] || 0) + 1; return a; }, {});
    var ms = Date.parse(c.ends) - Date.parse(c.now), back = '<a class="bn-btn light" href="' + groupUrl() + '">Back to the group</a>';
    if (c.closed) {
      return '<section class="bn-card t10-intro"><div class="bn-kick">Challenge from ' + esc(c.by_name) + ' · ' + fmtName(c.fmt) + '</div>' +
        '<h2>This challenge is over.</h2><p>' + (me ? 'Time ran out before you finished. ' : '') + (c.board && c.board.length ? 'Here’s how the group did.' : 'Nobody played it in time.') + '</p>' +
        '<div class="t10-share">' + back + '</div></section>' + chBoardHTML('Final results');
    }
    return '<section class="bn-card t10-intro"><div class="bn-kick">Challenge from ' + esc(c.by_name) + ' · ' + fmtName(c.fmt) + '</div>' +
      '<h2>' + c.n + ' questions. Same for the whole group.</h2>' +
      '<p>' + (parts.rw ? parts.rw + ' Reading and Writing' + (parts.math ? ', then ' : '') : '') + (parts.math ? parts.math + ' Math' : '') + ', easy to hard. Right on the first try is green, on the second try yellow. Fewer mistakes wins; time breaks a tie.</p>' +
      cells('', c.n, 'big') +
      '<div class="bn-chips"><span>' + (c.board && c.board.length ? c.board.length + ' played' : 'Be the first') + '</span><span>Ends in ' + left(ms) + '</span><span>About ' + Math.max(3, c.n) + ' minutes</span></div>' +
      '<button class="bn-btn" type="button" data-act="start"' + (view.busy ? ' disabled' : '') + '>' + (view.busy ? 'Opening…' : me ? 'Continue' : 'Start') + ' <span aria-hidden="true">→</span></button>' +
      '<p class="t10-small">One go each. The clock runs from Start to your last answer. <a href="' + groupUrl() + '">Back to the group</a></p></section>' +
      chBoardHTML('So far');
  }
  function introHTML() {
    var d = view.data, st = d.streak || {};
    var parts = d.items.reduce(function (a, it) { a[it.sec] = (a[it.sec] || 0) + 1; return a; }, {});
    var kick = '<div class="bn-kick">Today’s 10 · ' + esc(dayLong(d.day)) + '</div>', btn = function (t) { return '<button class="bn-btn" type="button" data-act="start"' + (view.busy ? ' disabled' : '') + '>' + (view.busy ? 'Opening…' : t) + ' <span aria-hidden="true">→</span></button>'; };
    if (GUEST) {
      return '<section class="bn-card t10-intro">' + kick + '<h2>Try the first 3. No sign-in.</h2>' +
        '<p>Today’s set: ' + (parts.rw || 0) + ' Reading and Writing, then ' + (parts.math || 0) + ' Math, easy to hard. Answer the first 3 now. Sign in to finish the other 7 and get your place on today’s board.</p>' +
        cells('', 10, 'big') +
        '<div class="bn-chips"><span>' + (d.played ? d.played + ' played today' : 'Be the first today') + '</span><span>About 3 minutes</span><span>Free</span></div>' +
        btn('Try 3 questions') +
        '<p class="t10-small">Right on the first try is green, on the second try yellow. Have an account? <a href="welcome.html?next=today.html">Sign in</a></p></section>';
    }
    var g = gGet(d.day);
    if (g && !(view.me && (view.me.marks || view.me.done))) {
      return '<section class="bn-card t10-intro">' + kick + '<h2>Carry on from question ' + (g.log.length + 1) + '.</h2>' +
        '<p>Your first ' + g.log.length + ' answers are saved: ' + solved(g.marks || '') + ' of ' + g.log.length + ' right. The clock starts when you carry on, and the rest is ' + (10 - g.log.length) + ' questions.</p>' +
        cells(g.marks || '', 10, 'big') + btn('Carry on') +
        '<p class="t10-small">One go per day. The clock runs from here to your last answer.</p></section>';
    }
    return '<section class="bn-card t10-intro"><div class="bn-kick">Today’s 10 · ' + esc(dayLong(d.day)) + '</div>' +
      '<h2>Ten questions. Same for everyone.</h2>' +
      '<p>' + (parts.rw || 0) + ' Reading and Writing, then ' + (parts.math || 0) + ' Math, easy to hard. Right on the first try is green, on the second try yellow.</p>' +
      cells('', 10, 'big') +
      '<div class="bn-chips"><span>' + (d.played ? d.played + ' played today' : 'Be the first today') + '</span><span>About 10 minutes</span>' +
      (st.streak ? '<span class="t10-fire">' + st.streak + '-day streak</span>' : '') + '</div>' +
      btn('Start') +
      '<p class="t10-small">One go per day. The clock runs from Start to your last answer.</p></section>';
  }
  // after the guest's third question
  function guestEndHTML() {
    var m = view.me.marks, got = solved(m), google = !!(window.IsatAccount && IsatAccount.google);
    return '<section class="bn-card t10-res t10-guest"><div class="bn-kick">Today’s 10 · your first 3</div>' +
      '<div class="t10-score"><b>' + got + '<small>/3</small></b><span>' + (got === 3 ? 'A perfect start' : got === 2 ? 'A good start' : 'Seven more to go') + '</span></div>' +
      cells(m, 10, 'big') +
      '<h2>Sign in to finish the other 7.</h2>' +
      '<p>Your 3 answers come with you. Then you get your grid, your place on today’s board and the explanations, and a new set every day.</p>' +
      '<div class="t10-share">' + (google ? '<button class="bn-btn" type="button" data-acct="google">Continue with Google</button>' : '') +
      '<button class="bn-btn' + (google ? ' light' : '') + '" type="button" data-acct="login">Log in with Telegram</button></div>' +
      '<p class="t10-small">Free forever. No card.</p></section>';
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
      ? '<button class="bn-btn" type="button" data-act="next">' + (GUEST && i === G_N - 1 ? 'See how I did' : i === N() - 1 ? 'See my result' : 'Next') + ' <span aria-hidden="true">→</span></button>'
      : '<button class="t10-skip" type="button" data-act="skip"' + (view.busy ? ' disabled' : '') + '>Skip</button>' +
        '<button class="bn-btn" type="button" data-act="check"' + (view.busy || !view.picked ? ' disabled' : '') + '>' + (view.busy ? 'Checking…' : 'Check') + '</button>';
    return '<div class="t10-bar">' + cells(me.marks, N(), 'bar') + '<span class="t10-clock" id="t10Clock" aria-label="Time">0:00</span></div>' +
      '<section class="t10-q ' + q.sec + '"><div class="t10-meta"><b>' + (i + 1) + ' of ' + (GUEST ? G_N + ' free' : N()) + '</b><span>' + SEC[q.sec] + '</span><span class="d-' + q.d + '">' + DIFF[q.d] + '</span><span class="sk">' + esc(it.sk || q.sk || '') + '</span></div>' +
      pass + '<div class="t10-stem">' + q.q + '</div>' + ans + '</section>' +
      '<div class="t10-foot">' + fb + '<div class="t10-btns">' + foot + '</div></div>';
  }
  function doneHTML() {
    if (CH) return chDoneHTML();
    var me = view.me, d = view.data, b = view.board;
    var st = view.streak || d.streak || {};
    var board = '';
    if (b && b.top) {
      board = '<section class="bn-card ring t10-board"><div class="bn-head"><h3>Today’s board</h3><small>' + b.n + ' finished</small></div><ol>' +
        b.top.slice(0, 20).map(function (r) {
          return '<li' + (r.me ? ' class="mine"' : '') + '><b>' + r.rank + '</b><span class="nm">' + esc(r.name || 'You') + '</span>' + cells(r.marks, 10, 'sm') + '<em>' + clock(r.ms) + '</em></li>';
        }).join('') + '</ol>' + (b.me && b.me.rank > 20 ? '<p class="t10-small">You: #' + b.me.rank + '</p>' : '') + '</section>';
    }
    var rev = reviewHTML();
    var miss = me.marks.replace(/g/g, '').length;
    return '<section class="bn-card t10-res"><div class="bn-kick">Today’s 10 · ' + esc(dayLong(d.day)) + '</div>' +
      '<div class="t10-score"><b>' + solved(me.marks) + '<small>/10</small></b><span>' + clock(me.ms || 0) + '</span>' + (me.rank ? '<span>#' + me.rank + ' of ' + me.n + ' today</span>' : '') + '</div>' +
      cells(me.marks, 10, 'big') +
      (st.streak ? '<p class="t10-fire big">' + st.streak + '-day streak' + (st.freezes ? ' · ' + st.freezes + (st.freezes === 1 ? ' freeze' : ' freezes') + ' saved' : '') + '</p>' : '') +
      '<div class="t10-share"><button class="bn-btn" type="button" data-act="share">Share my grid</button><a class="bn-btn light" data-act="tg" target="_blank" rel="noopener" href="https://t.me/share/url?url=' + encodeURIComponent(location.href.replace(/[?#].*$/, '')) + '&text=' + encodeURIComponent(shareText()) + '"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21.5 4.2 2.9 11.4c-1.3.5-1.2 1.2-.2 1.5l4.8 1.5 1.8 5.6c.2.6.4.8.8.8s.6-.2.9-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.4-1.9zM9 14.1l8.6-5.4c.4-.3.8-.1.5.2l-7.3 6.6-.3 3.2z"/></svg>Telegram</a></div>' +
      (miss ? '<p class="t10-small">' + (miss === 1 ? 'The one you didn’t get on the first try is' : 'The ' + miss + ' you didn’t get on the first try are') + ' in your <a href="practice.html?deck=1">mistake deck</a>. ' + (miss === 1 ? 'It comes' : 'They come') + ' back tomorrow.</p>' : '<p class="t10-small">A clean sweep. Nothing for the mistake deck today.</p>') +
      '<p class="t10-next">Next set in <b id="t10Next">--:--:--</b></p></section>' + board + rev;
  }
  function reviewHTML() {
    var me = view.me;
    return '<section class="bn-card ring t10-review"><div class="bn-head"><h3>Your answers</h3></div>' + (view.qs || []).map(function (q, i) {
      var m = me.marks.charAt(i), a = (me.ans[i] || []).filter(Boolean), x = CH ? q.x : view.xs && view.xs[i];
      var key = me.keys[i];
      var mine = a.length ? a.map(function (v) { return esc(v); }).join(' → ') : 'skipped';
      return '<details' + (view.open[i] ? ' open' : '') + ' data-i="' + i + '"><summary><i class="m-' + m + '"></i><span>' + (i + 1) + '. ' + esc(q.sk) + '<small>' + SEC[q.sec] + ' · ' + DIFF[q.d] + '</small></span></summary>' +
        '<div class="t10-rq">' + (q.p ? '<div class="t10-pass">' + q.p + '</div>' : '') + '<div class="t10-stem">' + q.q + '</div>' +
        (q.t === 'mcq' ? '<ol class="t10-rch">' + q.c.map(function (c, k) { var L = 'ABCD'.charAt(k); return '<li class="' + (L === key ? 'key' : a.indexOf(L) >= 0 ? 'bad' : '') + '"><b>' + L + '</b><span>' + c + '</span></li>'; }).join('') + '</ol>' : '') +
        '<p class="t10-keyline">You: <b>' + mine + '</b> · Answer: <b>' + esc(key) + '</b></p>' +
        (x ? '<div class="t10-x"><b>Explanation</b>' + (window.IsatSolve ? IsatSolve.btn(x, { sec: q.sec, choices: q.t === 'mcq' ? q.c : null, title: q.sk }) : '') + x + '</div>' : '<p class="t10-small">No written explanation for this one. <a href="ai.html">Ask the AI Coach</a> to walk you through it.</p>') +
        '</div></details>';
    }).join('') + '</section>';
  }
  function chDoneHTML() {
    var me = view.me, c = view.ch, st = view.streak || {}, n = c.board ? c.board.length : me.n;
    var mine = (c.board || []).filter(function (r) { return r.me; })[0] || {}, rank = mine.rank || me.rank;
    var lead = rank === 1 ? (c.closed ? 'You won this challenge! 🏆' : 'You’re in the lead.') : rank ? (c.closed ? 'You finished #' + rank + '.' : 'You’re #' + rank + ' so far.') : '';
    return '<section class="bn-card t10-res"><div class="bn-kick">Challenge from ' + esc(c.by_name) + ' · ' + fmtName(c.fmt) + '</div>' +
      '<div class="t10-score"><b>' + solved(me.marks) + '<small>/' + c.n + '</small></b><span>' + clock(me.ms || 0) + '</span>' + (rank ? '<span>#' + rank + ' of ' + n + '</span>' : '') + '</div>' +
      cells(me.marks, c.n, 'big') +
      (lead ? '<p class="gc-lead">' + lead + '</p>' : '') +
      (st.streak ? '<p class="t10-fire big">' + st.streak + '-day streak</p>' : '') +
      '<div class="t10-share"><a class="bn-btn" href="' + groupUrl() + '">Back to the group <span aria-hidden="true">→</span></a></div>' +
      '<p class="t10-small">' + (c.closed ? 'The challenge is over.' : 'Results stay open until ' + new Date(c.ends).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) + '. The card in the chat updates as others finish.') + '</p></section>' +
      chBoardHTML(c.closed ? 'Final results' : 'The board') + reviewHTML();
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
      var g = GUEST && gGet(d.day);
      if (g) { view.glog = g.log; view.me = { marks: g.marks || '', idx: (g.marks || '').length, done: false, started: new Date().toISOString() }; }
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
  // ---- group challenge: the card from gc_get, the questions from the Practice bank (explanations included)
  function bank(sec) {
    var B = window.PRACTICE_BANK = window.PRACTICE_BANK || {};
    if (B[sec]) return Promise.resolve(B[sec]);
    if (IsatAccount.protected && IsatAccount.protected()) return IsatAccount.loadContent('practice/bank-' + sec, BANK_VER).then(function (b) { if (!Array.isArray(b)) throw new Error('bank'); B[sec] = b; return b; });
    return new Promise(function (res, rej) {
      var sc = document.createElement('script'); sc.src = 'practice/bank-' + sec + '.js?v=' + BANK_VER;
      sc.onload = function () { if (B[sec]) res(B[sec]); else rej(new Error('bank')); }; sc.onerror = function () { rej(new Error('bank')); };
      document.head.appendChild(sc);
    });
  }
  function chLoad() {
    return rpc('gc_get', { p_id: CH }).then(function (c) {
      view.ch = c; view.me = c.me; view.data = { items: c.items };
      var secs = {}; c.items.forEach(function (it) { secs[it.sec] = 1; });
      return Promise.all(Object.keys(secs).map(bank)).then(function () {
        var B = window.PRACTICE_BANK;
        view.qs = c.items.map(function (it) {
          var arr = B[it.sec] || [], q = arr[it.n - 1] && arr[it.n - 1].id === it.id ? arr[it.n - 1] : arr.filter(function (x) { return x.id === it.id; })[0];
          if (!q) throw new Error('bank');
          return { sec: it.sec, id: q.id, d: q.d, sk: q.sk, t: q.t, p: q.p, q: q.q, c: q.c, x: q.x };
        });
        paint();
      });
    }).catch(function (e) {
      var m = String((e && e.message) || '');
      view.err = /gc_not_found/.test(m) ? 'This challenge isn’t in one of your groups.' : 'Couldn’t open the challenge. Check your connection and try again.';
      $app.innerHTML = '<div class="wrap t10 gc">' + header() + '<section class="bn-card t10-intro"><div class="bn-kick">Group challenge</div><h2>' + (/gc_not_found/.test(m) ? 'Not found.' : 'Couldn’t open it.') + '</h2><p>' + view.err + '</p>' +
        '<div class="t10-share"><a class="bn-btn light" href="messages.html">Open Messages</a>' + (/gc_not_found/.test(m) ? '' : '<button class="bn-btn" type="button" data-act="reload">Try again</button>') + '</div></section></div>';
    });
  }
  function chFinished() {
    clearInterval(TIMER);
    rpc('gc_get', { p_id: CH }).then(function (c) { view.ch = c; if (c.me) view.me = c.me; paint(); }, function () { });
  }
  function finished() {
    if (CH) return chFinished();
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
    if (GUEST) { view.me = { marks: '', idx: 0, done: false, started: new Date().toISOString() }; view.glog = []; view.picked = null; view.tried = []; view.last = null; paint(); return; }
    var g = !CH && view.data && gGet(view.data.day);
    if (g) { if (view.me && (view.me.marks || view.me.done)) gClear(); else return replay(g); }
    view.busy = true; paint();
    (CH ? rpc('gc_start', { p_id: CH }) : rpc('t10_start')).then(function (me) { view.busy = false; view.me = me; view.picked = null; view.tried = []; view.last = null; paint(); if (me.done) finished(); },
      function (e) {
        view.busy = false;
        if (CH && /gc_closed/.test(String(e && e.message))) { toast('This challenge just ended.'); view.ch = null; paint(); chLoad(); return; }
        paint(); toast('Couldn’t start. Check your connection and try again.');
      });
  }
  // signed in after a guest taste: start, then send the guest's tries again in the same order (same marks), go on from there
  function replay(g) {
    view.busy = true; paint();
    var steps = [], last = null;
    g.log.forEach(function (tries, i) { tries.forEach(function (a) { steps.push([i, a]); }); });
    rpc('t10_start').then(function (me) {
      last = { me: me };
      if (me.marks || me.done) return;          // played on another device already: keep that
      return steps.reduce(function (p, st) {
        return p.then(function () { return rpc('t10_answer', { p_idx: st[0], p_answer: st[1] }).then(function (r) { last = r; if (r.stale) throw new Error('stale'); }); });
      }, Promise.resolve());
    }).then(function () {
      gClear(); view.busy = false; view.me = last.me; view.picked = null; view.tried = []; view.last = null; paint();
      if (view.me.done) finished();
    }, function () {
      gClear(); view.busy = false; view.data = null; paint(); load();
    });
  }
  function guestAnswer(a) {
    var i = view.me.idx, t = view.tried.length + 1;
    view.busy = true; paint();
    rpc('t10_guest', { p_idx: i, p_answer: a, p_try: t }).then(function (r) {
      view.busy = false;
      var mark = r.ok ? (t === 1 ? 'g' : 'y') : (t >= 2 || a === '' ? 'r' : null);
      if (!mark) { view.tried.push(a); view.picked = null; paint(); var q = $('.t10-q'); if (q) { q.classList.remove('shake'); void q.offsetWidth; q.classList.add('shake'); } return; }
      view.glog[i] = view.tried.concat([a]);
      var marks = view.me.marks + mark;
      view.last = { mark: mark, key: r.key, idx: i };
      view.full = Object.assign({}, view.me, { marks: marks, idx: i + 1 });
      view.me = Object.assign({}, view.me, { marks: marks, idx: i });
      gSave(); paint();
    }, function () { view.busy = false; paint(); toast('Couldn’t check that. Try again.'); });
  }
  function answer(a) {
    if (view.busy || view.last) return;
    if (GUEST) return guestAnswer(a);
    var i = view.me.idx;
    view.busy = true; paint();
    (CH ? rpc('gc_answer', { p_id: CH, p_idx: i, p_answer: a }) : rpc('t10_answer', { p_idx: i, p_answer: a })).then(function (r) {
      view.busy = false;
      if (r.closed) { toast('Time’s up: this challenge has ended.'); view.ch = null; view.me = null; paint(); chLoad(); return; }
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
    if (view.me.done) {
      finished();
      // the phone app ask (js/install.js): only for the daily set, at the moment it's finished
      if (!CH && !GUEST && window.IsatInstall) IsatInstall.afterWin({ streak: (view.streak || view.data && view.data.streak || {}).streak || 0, score: solved(view.me.marks) });
    }
  }
  function share() {
    var text = shareText();
    rpc('t10_shared').catch(function () { });
    // the picture card (js/sharecard.js), with the text version one tap away inside it
    if (window.IsatShareCard && !CH && view.data && view.data.day) {
      var st = view.streak || view.data.streak || {};
      IsatShareCard.open({ kind: 't10', day: view.data.day, marks: view.me.marks, ms: view.me.ms, rank: view.me.rank, n: view.me.n, streak: st.streak || 0,
        secs: (view.qs || []).map(function (q) { return q.sec; }) }, text);
      return;
    }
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
    else if (a === 'reload') { view.data = null; view.ch = null; view.err = null; paint(); if (CH) chLoad(); else load(); }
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
    if (e.target.id === 't10In' || view.last || (GUEST && view.me.idx >= G_N)) return;
    var q = view.qs[view.me.idx]; if (!q || q.t !== 'mcq') return;
    var L = { 1: 'A', 2: 'B', 3: 'C', 4: 'D', a: 'A', b: 'B', c: 'C', d: 'D' }[e.key.toLowerCase()];
    if (L && view.tried.indexOf(L) < 0) { view.picked = L; paint(); }
  });

  (window.IsatGate || function (f) { f(); })(function () {
    if (GUEST) {      // signed in on this page (Telegram): start over as the account, the guest's tries come along
      GUEST = false; view.data = null; view.qs = null; view.me = null; view.full = null; view.picked = null; view.tried = []; view.last = null; view.busy = false;
    }
    if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = '<div class="wrap t10">' + header() + '<p class="empty">' + (CH ? 'Group challenges need an account.' : 'Today’s 10 needs an account.') + '</p></div>'; return; }
    if (CH) { document.title = 'isatprep · Group challenge'; paint(); chLoad(); return; }
    paint(); load();
  }, CH ? null : function () { GUEST = true; paint(); load(); });
})();
