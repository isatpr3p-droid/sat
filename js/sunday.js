/* isatprep · Sunday tournament (sunday.html). Every Sunday at 20:00 Tashkent (supabase/phase4.sql → tn_*). Signups open on
   Friday. 3 rounds of 5 questions, the same for everyone at the same time; after rounds 1 and 2 the bottom half drops out.
   With fewer than 4 signups it becomes a "Sunday sprint": 15 questions in one go against the clock and the ghosts of those
   who played before you. Answers are checked on the server and the clock is the server's; the answers and explanations
   open once a round is over. Question text comes from the Practice bank, like group challenges (js/today.js). */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  var C = window.SATCore || {};
  var $app = document.getElementById('app');
  if (!$app || document.body.getAttribute('data-page') !== 'sunday') return;
  var BANK_VER = (document.querySelector('meta[name="bank-version"]') || {}).content || '1';
  var SEC = { rw: 'Reading and Writing', math: 'Math' }, DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
  var MEDAL = { 1: '🥇', 2: '🥈', 3: '🥉' };
  var v = null, off = 0, qs = {}, err = null;
  var ui = { picked: null, tried: [], last: null, busy: false, open: {}, full: null };
  var POLL = 0, TICK = 0, loading = false;

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rpc(fn, args) { return IsatAccount.rpc(fn, args || {}); }
  function now() { return Date.now() + off; }
  function ms(iso) { return iso ? Date.parse(iso) : 0; }
  function clock(t) { var s = Math.max(0, Math.round(t / 1000)), m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }
  function until(t) {
    var s = Math.max(0, Math.ceil(t / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    if (d) return d + 'd ' + h + 'h ' + ('0' + m).slice(-2) + 'm';
    if (h) return h + ':' + ('0' + m).slice(-2) + ':' + ('0' + s % 60).slice(-2);
    return m + ':' + ('0' + s % 60).slice(-2);
  }
  function dayLong(d) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00Z')); } catch (e) { return d; } }
  function dayShort(d) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(d + 'T12:00:00Z')); } catch (e) { return d; } }
  function ord(n) { var s = ['th', 'st', 'nd', 'rd'], x = n % 100; return n + (s[(x - 20) % 10] || s[x] || s[0]); }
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
  function cells(marks, n, cls) {
    var h = '';
    for (var i = 0; i < n; i++) {
      var m = marks.charAt(i), cur = !m && i === marks.length && cls === 'bar';
      h += '<i class="' + (m ? 'm-' + m : '') + (cur ? ' now' : '') + '"></i>';
    }
    return '<span class="t10-grid sn-n' + n + ' ' + (cls || '') + '" role="img" aria-label="' + marks.length + ' of ' + n + ' answered">' + h + '</span>';
  }
  function size() { return v && v.kind === 'sprint' ? 15 : 5; }

  // ---- the Practice bank (question text and explanations)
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
  function need(items) {
    var miss = items.filter(function (it) { return !qs[it.id]; });
    if (!miss.length) return Promise.resolve();
    var secs = {}; miss.forEach(function (it) { secs[it.sec] = 1; });
    return Promise.all(Object.keys(secs).map(bank)).then(function () {
      var B = window.PRACTICE_BANK;
      miss.forEach(function (it) {
        var arr = B[it.sec] || [], q = arr[it.n - 1] && arr[it.n - 1].id === it.id ? arr[it.n - 1] : arr.filter(function (x) { return x.id === it.id; })[0];
        if (q) qs[it.id] = { sec: it.sec, id: q.id, d: q.d, sk: q.sk, t: q.t, p: q.p, q: q.q, c: q.c, x: q.x };
      });
    });
  }
  function allItems() {
    var list = (v.items || []).slice();
    (v.mine || []).forEach(function (r) { list = list.concat(r.items || []); });
    return list;
  }

  // ---- state
  function me() { return (v && v.me) || null; }
  function play() { return v && v.play; }
  function playing() {
    var p = play();
    return !!(v && v.status === 'live' && p && !p.done && v.items && now() >= ms(v.round_at) && now() < ms(p.ends));
  }

  // ---- screens
  function paint() {
    var body, act = playing() || !!ui.last;
    if (err) body = err;
    else if (!v) body = '<p class="t10-wait">Loading the tournament…</p>';
    else if (act) body = playHTML();
    else if (v.status === 'open') body = v.join ? signupHTML() : soonHTML();
    else if (v.status === 'live') body = v.kind === 'sprint' ? sprintHTML() : liveHTML();
    else body = doneHTML();
    var hello = act ? '' : '<h1 class="hello">Sunday tournament.<span>' + esc(sub()) + '</span></h1>';
    $app.innerHTML = '<div class="wrap t10 sn' + (act ? ' playing' : '') + '">' + header() + hello + body + '</div>';
    document.body.classList.toggle('t10-on', act);
    if (act) { renderMath($('.t10-q')); var inp = $('#t10In'); if (inp && matchMedia('(pointer: fine)').matches && !ui.last) inp.focus(); }
    renderMath($('.sn-review'));
    tick();
  }
  function sub() {
    if (!v) return 'Every Sunday at 20:00.';
    if (v.status === 'open') return 'Every Sunday at 20:00.';
    if (v.status === 'live') return v.kind === 'sprint' ? 'The Sunday sprint is on.' : 'Live now · round ' + v.round + ' of 3.';
    if (v.kind === 'none') return 'Nobody played this week.';
    return 'Results · ' + dayLong(v.day) + '.';
  }
  function rules(short) {
    var li = [
      'Sunday at 20:00 Tashkent. About 25 minutes.',
      '3 rounds of 5 questions. Everyone gets the same ones at the same time.',
      'After rounds 1 and 2 the bottom half drops out. The final decides the champion.',
      '2 points for right on the first try, 1 on the second. Time breaks a tie, counted from when the round opens.',
      'The winner gets a Sunday champion badge. The top 3 wear a gold, silver or bronze frame on their profile for a week.',
      'Fewer than 4 players? It becomes a Sunday sprint: 15 questions against the clock and the ghosts of the others.'
    ];
    return '<section class="bn-card ring sn-rules"><div class="bn-head"><h3>How it works</h3></div><ul>' + (short ? li.slice(1, 4) : li).map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul></section>';
  }
  function lastHTML() {
    var l = v.last; if (!l || !l.top || !l.top.length) return '';
    return '<section class="bn-card ring sn-last"><div class="bn-head"><h3>Last Sunday</h3><small>' + esc(dayShort(l.day)) + ' · ' + l.n + ' played' + (l.kind === 'sprint' ? ' · sprint' : '') + '</small></div>' +
      '<ol class="sn-pod sm">' + l.top.map(function (r) { return '<li' + (r.me ? ' class="mine"' : '') + '><b>' + MEDAL[r.place] + '</b><span>' + esc(r.me ? 'You' : r.name) + '</span></li>'; }).join('') + '</ol>' +
      (l.me && l.me > 3 ? '<p class="t10-small">You finished ' + ord(l.me) + '.</p>' : '') + '</section>';
  }
  function soonHTML() {
    return '<section class="bn-card t10-intro sn-hero"><div class="bn-kick">Sunday tournament · ' + esc(dayLong(v.day)) + '</div>' +
      '<h2>Signups open on Friday.</h2><p>Then come back and sign up. The tournament starts on Sunday at 20:00.</p>' +
      '<div class="sn-count"><small>Starts in</small><b data-until="' + v.starts + '">' + until(ms(v.starts) - now()) + '</b></div></section>' + lastHTML() + rules();
  }
  function signupHTML() {
    var signed = v.signed, left = ms(v.starts) - now();
    return '<section class="bn-card t10-intro sn-hero"><div class="bn-kick">Sunday tournament · ' + esc(dayLong(v.day)) + ', 20:00</div>' +
      '<h2>' + (signed ? 'You’re in.' : '3 rounds. Half drop out each time.') + '</h2>' +
      '<p>' + (signed ? (v.telegram ? 'We’ll message you on Telegram 15 minutes before it starts.' : 'Be here at 20:00. The first round opens on the dot.') : 'Same questions for everyone at the same time. Free to enter, and the winner is the Sunday champion.') + '</p>' +
      '<div class="sn-count"><small>Starts in</small><b data-until="' + v.starts + '">' + until(left) + '</b></div>' +
      '<div class="bn-chips"><span>' + (v.n ? v.n + (v.n === 1 ? ' player' : ' players') + ' signed up' : 'Be the first to sign up') + '</span><span>15 questions</span><span>About 25 minutes</span></div>' +
      (signed ? '<button class="bn-btn light" type="button" data-act="leave"' + (ui.busy ? ' disabled' : '') + '>I can’t make it</button>'
              : '<button class="bn-btn" type="button" data-act="join"' + (ui.busy ? ' disabled' : '') + '>' + (ui.busy ? 'Signing you up…' : 'Sign me up') + ' <span aria-hidden="true">→</span></button>') +
      '</section>' + lastHTML() + rules();
  }
  function boardHTML(list, title, n, opts) {
    if (!list || !list.length) return '';
    opts = opts || {};
    var cut = opts.cut || 0;
    return '<section class="bn-card ring t10-board sn-board"><div class="bn-head"><h3>' + title + '</h3>' + (n != null ? '<small>' + n + '</small>' : '') + '</div><ol>' +
      list.map(function (r) {
        var cls = (r.me ? 'mine ' : '') + (cut && r.k === cut ? 'sn-cut' : '');
        return '<li' + (cls ? ' class="' + cls.trim() + '"' : '') + '><b>' + r.k + '</b><span class="nm">' + esc(r.me ? 'You' : r.name) + '</span>' +
          cells(r.marks, size(), 'sm') + '<em>' + (r.done || (opts.closed && r.marks.length) ? r.pts + ' pts' : r.marks.length ? r.pts + ' pts…' : '—') + '</em></li>';
      }).join('') + '</ol>' + (opts.note ? '<p class="t10-small">' + opts.note + '</p>' : '') + '</section>';
  }
  function keepOf(n, played) { return Math.min(Math.max(2, Math.ceil(n / 2)), played == null ? n : played); }
  function liveHTML() {
    var m = me(), p = play(), r = v.round, t = now(), openAt = ms(v.round_at), ends = ms(v.round_ends);
    var nIn = v.alive;
    var keep = r < 3 ? keepOf(v.alive) : 1;
    var boardNote = r < 3 ? 'The top ' + keep + ' go through to ' + (r === 2 ? 'the final' : 'round 2') + '.' : 'The final: the best score wins.';
    var board = boardHTML(v.board, r === 3 ? 'The final' : 'Round ' + r, v.finished + ' of ' + nIn + ' finished', { cut: r < 3 ? keep : 0, note: boardNote });
    var prev = r > 1 ? boardHTML(v.prev, 'Round ' + (r - 1) + ' results', null, { closed: true }) : '';
    var rev = reviewHTML();
    if (!m) {
      return '<section class="bn-card t10-intro"><div class="bn-kick">Live now · round ' + r + ' of 3</div><h2>The tournament is on.</h2>' +
        '<p>Signups closed at 20:00. ' + nIn + ' players are still in. Sign up for next Sunday from Friday.</p></section>' + board + prev;
    }
    if (m.out) {
      return '<section class="bn-card t10-intro"><div class="bn-kick">Live now · round ' + r + ' of 3</div><h2>Out in round ' + m.out + '.</h2>' +
        '<p>Thanks for playing. Your final place shows here when the tournament ends. ' + nIn + ' players are still in.</p></section>' + rematchHTML() + board + prev + rev;
    }
    if (t < openAt) {
      return '<section class="bn-card t10-intro sn-hero"><div class="bn-kick">Round ' + (r - 1) + ' is over</div><h2>' + (r === 3 ? 'You’re in the final!' : 'You’re through to round ' + r + '!') + '</h2>' +
        '<p>' + nIn + ' players left. The questions get harder.</p><div class="sn-count"><small>Round ' + r + ' starts in</small><b data-until="' + v.round_at + '" data-reload="1">' + until(openAt - t) + '</b></div></section>' + prev + rev;
    }
    if (!p) {
      return '<section class="bn-card t10-intro sn-hero"><div class="bn-kick">' + (r === 3 ? 'The final' : 'Round ' + r + ' of 3') + ' · ' + nIn + ' players</div><h2>' + (r === 3 ? 'The final is on.' : 'Round ' + r + ' is on.') + '</h2>' +
        '<p>Your time counts from when the round opened, so start now.</p>' + cells('', 5, 'big') +
        '<div class="sn-count sm"><small>Ends in</small><b data-until="' + v.round_ends + '" data-reload="1">' + until(ends - t) + '</b></div>' +
        '<button class="bn-btn" type="button" data-act="start"' + (ui.busy ? ' disabled' : '') + '>' + (ui.busy ? 'Opening…' : r === 3 ? 'Start the final' : 'Start round ' + r) + ' <span aria-hidden="true">→</span></button></section>' + board;
    }
    // finished this round, the others are still playing
    var mine = (v.board || []).filter(function (x) { return x.me; })[0];
    return '<section class="bn-card t10-res"><div class="bn-kick">' + (r === 3 ? 'The final' : 'Round ' + r + ' of 3') + '</div>' +
      '<div class="t10-score"><b>' + p.pts + '<small> pts</small></b><span>' + clock(p.ms || 0) + '</span>' + (mine ? '<span>' + ord(mine.k) + ' so far</span>' : '') + '</div>' + cells(p.marks, 5, 'big') +
      '<p class="t10-small">Waiting for the others. The round ends when everyone is done, or in <b data-until="' + v.round_ends + '" data-reload="1">' + until(ends - t) + '</b>. The answers open then.</p></section>' + board;
  }
  function sprintHTML() {
    var m = me(), p = play(), t = now(), startEnd = ms(v.starts) + 3600000;
    var board = boardHTML(v.board, 'The sprint so far', v.played + (v.played === 1 ? ' player' : ' players'), {});
    var intro = function (title, text, btn) {
      return '<section class="bn-card t10-intro sn-hero"><div class="bn-kick">Sunday sprint · ' + v.n + (v.n === 1 ? ' player' : ' players') + '</div><h2>' + title + '</h2><p>' + text + '</p>' +
        cells('', 15, 'big') + '<div class="bn-chips"><span>15 questions</span><span>25 minutes</span>' + ((v.ghosts || []).length ? '<span>👻 ' + v.ghosts.length + (v.ghosts.length === 1 ? ' ghost' : ' ghosts') + ' to race</span>' : '<span>Your run becomes the ghost</span>') + '</div>' +
        (btn || '') + '<p class="t10-small">Starting closes in <b data-until="' + new Date(startEnd).toISOString() + '">' + until(startEnd - t) + '</b>.</p></section>';
    };
    if (!m) {
      if (!v.join) return '<section class="bn-card t10-intro"><div class="bn-kick">Sunday sprint</div><h2>Starting has closed.</h2><p>The results show here soon.</p></section>' + board;
      return intro('Fewer than 4 signed up, so it’s a sprint.', 'Play the 15 questions against the clock and race the ghosts of those who played before you. You can still join.',
        '<button class="bn-btn" type="button" data-act="joinstart"' + (ui.busy ? ' disabled' : '') + '>' + (ui.busy ? 'Opening…' : 'Join and start') + ' <span aria-hidden="true">→</span></button>') + board;
    }
    if (!p) {
      if (t >= startEnd) return '<section class="bn-card t10-intro"><div class="bn-kick">Sunday sprint</div><h2>Starting has closed.</h2><p>The results show here soon.</p></section>' + board;
      return intro('It’s a sprint this week.', 'Fewer than 4 signed up, so there are no rounds: 15 questions against the clock, and the ghosts of those who played before you.',
        '<button class="bn-btn" type="button" data-act="start"' + (ui.busy ? ' disabled' : '') + '>' + (ui.busy ? 'Opening…' : 'Start the sprint') + ' <span aria-hidden="true">→</span></button>') + board;
    }
    var mine = (v.board || []).filter(function (x) { return x.me; })[0];
    return '<section class="bn-card t10-res"><div class="bn-kick">Sunday sprint</div>' +
      '<div class="t10-score"><b>' + p.pts + '<small> pts</small></b><span>' + (p.done ? clock(p.ms || 0) : 'Time ran out') + '</span>' + (mine ? '<span>' + ord(mine.k) + ' so far</span>' : '') + '</div>' + cells(p.marks, 15, 'big') +
      '<p class="t10-small">The final results show here once starting closes and everyone is done. Your run is now a ghost for the others.</p></section>' + board;
  }
  function rematchHTML() {
    var m = me(); if (!m || !m.rematch) return '';
    return '<section class="bn-card sn-rematch"><div class="bn-kick">👻 Ghost rematch</div><h3>Last place in round 1 isn’t the end.</h3>' +
      '<p>Take on a ghost in Battle: a real player’s recorded run, at your level.</p>' +
      '<a class="bn-btn" href="battle.html' + (m.run ? '?ghost=' + m.run : '') + '">Play the rematch <span aria-hidden="true">→</span></a></section>';
  }
  function awardText(a, place) {
    if (a === 'champ') return 'You’re the Sunday champion! The badge and a gold frame are on your profile for the week.';
    if (a === 'top3') return 'Top 3! A Sunday top 3 badge and a ' + (place === 2 ? 'silver' : 'bronze') + ' frame are on your profile for the week.';
    if (a === 'sprint') return 'You won the sprint! A Sprint winner badge is on your profile.';
    return '';
  }
  function doneHTML() {
    if (v.kind === 'none') return '<section class="bn-card t10-intro"><div class="bn-kick">' + esc(dayLong(v.day)) + '</div><h2>Nobody signed up this time.</h2><p>Signups for next Sunday open on Friday.</p></section>' + rules();
    var res = v.results || [], m = me(), top = res.filter(function (r) { return r.place <= 3; }), sprint = v.kind === 'sprint';
    var pod = '<section class="bn-card sn-podium"><div class="bn-kick">' + (sprint ? 'Sunday sprint' : 'Sunday tournament') + ' · ' + esc(dayShort(v.day)) + ' · ' + res.filter(function (r) { return r.place; }).length + ' played</div>' +
      '<ol class="sn-pod">' + top.map(function (r) { return '<li class="p' + r.place + (r.me ? ' mine' : '') + '"><b>' + MEDAL[r.place] + '</b><span>' + esc(r.me ? 'You' : r.name) + '</span><small>' + (sprint ? r.pts + ' pts · ' + clock(r.ms || 0) : r.reached === 3 ? r.pts + ' pts in the final' : 'Round ' + r.reached) + '</small></li>'; }).join('') + '</ol>';
    var mine = res.filter(function (r) { return r.me; })[0];
    if (mine) {
      var a = awardText(mine.award, mine.place);
      pod += '<p class="sn-you">' + (mine.place <= 3 ? '' : 'You finished ' + ord(mine.place) + (sprint ? '' : mine.reached === 3 ? ', in the final.' : ', out in round ' + mine.reached + '.')) + (a ? '<b>' + a + '</b>' : '') + '</p>' +
        '<div class="t10-share"><button class="bn-btn" type="button" data-act="share">Share my result</button><a class="bn-btn light" href="profile.html">My profile</a></div>';
    } else if (m) pod += '<p class="sn-you">You signed up but didn’t play this time.</p>';
    pod += '<p class="t10-small">The next tournament is next Sunday at 20:00. Signups open on Friday.</p></section>';
    var list = res.filter(function (r) { return r.place > 3; });
    var rest = list.length ? '<section class="bn-card ring t10-board sn-board"><div class="bn-head"><h3>Everyone</h3></div><ol>' + list.map(function (r) {
      return '<li' + (r.me ? ' class="mine"' : '') + '><b>' + r.place + '</b><span class="nm">' + esc(r.me ? 'You' : r.name) + '</span><em class="sn-r">' + (sprint ? r.pts + ' pts' : r.reached === 3 ? 'Final' : 'Round ' + r.reached) + '</em></li>';
    }).join('') + '</ol></section>' : '';
    return pod + rematchHTML() + rest + reviewHTML();
  }
  function reviewHTML() {
    var rounds = (v.mine || []).filter(function (r) { return r.items && r.items.length; });
    if (!rounds.length) return '';
    return '<section class="bn-card ring t10-review sn-review"><div class="bn-head"><h3>Your answers</h3></div>' + rounds.map(function (r) {
      var head = v.kind === 'sprint' ? '' : '<p class="sn-rh">' + (r.round === 3 ? 'The final' : 'Round ' + r.round) + ' · ' + r.pts + ' pts</p>';
      return head + r.items.map(function (it, i) {
        var q = qs[it.id], k = r.round + ':' + i, m = r.marks.charAt(i) || 'r', a = (r.ans[i] || []).filter(Boolean), key = it.key;
        if (!q) return '';
        var mine = a.length ? a.map(esc).join(' → ') : i < r.marks.length ? 'skipped' : 'not reached';
        return '<details' + (ui.open[k] ? ' open' : '') + ' data-k="' + k + '"><summary><i class="m-' + (i < r.marks.length ? m : 'e') + '"></i><span>' + (i + 1) + '. ' + esc(q.sk) + '<small>' + SEC[q.sec] + ' · ' + DIFF[q.d] + '</small></span></summary>' +
          '<div class="t10-rq">' + (q.p ? '<div class="t10-pass">' + q.p + '</div>' : '') + '<div class="t10-stem">' + q.q + '</div>' +
          (q.t === 'mcq' ? '<ol class="t10-rch">' + q.c.map(function (c, j) { var L = 'ABCD'.charAt(j); return '<li class="' + (L === key ? 'key' : a.indexOf(L) >= 0 ? 'bad' : '') + '"><b>' + L + '</b><span>' + c + '</span></li>'; }).join('') + '</ol>' : '') +
          '<p class="t10-keyline">You: <b>' + mine + '</b> · Answer: <b>' + esc(key) + '</b></p>' +
          (q.x ? '<div class="t10-x"><b>Explanation</b>' + (window.IsatSolve ? IsatSolve.btn(q.x, { sec: q.sec, choices: q.t === 'mcq' ? q.c : null, title: q.sk }) : '') + q.x + '</div>' : '') +
          '</div></details>';
      }).join('');
    }).join('') + '</section>';
  }
  function ghostsHTML() {
    if (v.kind !== 'sprint') return '';
    var g = v.ghosts || [];
    if (!g.length) return '<p class="sn-ghosts"><span>👻 You’re first. Your run becomes the ghost for the others.</span></p>';
    return '<p class="sn-ghosts" id="snGhosts">' + ghostChips() + '</p>';
  }
  function ghostChips() {
    var p = play(), el = p ? now() - ms(p.started) : 0, mineN = p ? p.marks.length : 0;
    return (v.ghosts || []).slice(0, 3).map(function (g) {
      var n = 0; (g.at || []).forEach(function (x) { if (x <= el) n++; });
      var fin = n >= 15, cls = n > mineN ? ' ahead' : n < mineN ? ' behind' : '';
      return '<span class="' + cls + '">👻 ' + esc(g.name) + ' · ' + (fin ? 'done, ' + g.pts + ' pts' : 'on ' + Math.min(15, n + 1)) + '</span>';
    }).join('');
  }
  function playHTML() {
    var p = ui.full || play(), i = ui.last ? ui.last.idx : p.idx, it = v.items[i], q = it && qs[it.id], closed = !!ui.last, n = size();
    if (!q) return '<p class="t10-wait">Loading the question…</p>';
    var marks = (ui.full || play()).marks;
    var ans;
    if (q.t === 'mcq') {
      ans = '<div class="t10-choices" role="radiogroup" aria-label="Answer choices">' + q.c.map(function (c, k) {
        var L = 'ABCD'.charAt(k), sel = ui.picked === L, tried = ui.tried.indexOf(L) >= 0;
        var cls = 't10-ch' + (sel ? ' sel' : '') + (tried ? ' tried' : '') + (closed && sel ? (ui.last.mark === 'r' ? ' bad' : ' key') : '');
        return '<button type="button" class="' + cls + '" role="radio" aria-checked="' + sel + '" data-pick="' + L + '"' + (closed || tried ? ' disabled' : '') + '><b>' + L + '</b><span>' + c + '</span></button>';
      }).join('') + '</div>';
    } else {
      ans = '<div class="t10-spr"><label for="t10In">Your answer</label><input id="t10In" type="text" inputmode="decimal" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="6" value="' + esc(ui.picked || '') + '"' + (closed ? ' disabled' : '') + '>' +
        '<p class="t10-prev" id="t10Prev"></p>' + (ui.tried.length ? '<p class="t10-tried">Tried: ' + ui.tried.map(esc).join(', ') + '</p>' : '') + '</div>';
    }
    var fb = '';
    if (closed) fb = { g: '<p class="t10-fb g">Right on the first try. +2</p>', y: '<p class="t10-fb y">Right on the second try. +1</p>', r: '<p class="t10-fb r">' + (ui.picked ? 'Not this time.' : 'Skipped.') + ' The answer opens after the round.</p>' }[ui.last.mark];
    else if (ui.tried.length) fb = '<p class="t10-fb y">Not quite. One more try.</p>';
    var foot = closed
      ? '<button class="bn-btn" type="button" data-act="next">' + (i === n - 1 ? 'See where I stand' : 'Next') + ' <span aria-hidden="true">→</span></button>'
      : '<button class="t10-skip" type="button" data-act="skip"' + (ui.busy ? ' disabled' : '') + '>Skip</button>' +
        '<button class="bn-btn" type="button" data-act="check"' + (ui.busy || !ui.picked ? ' disabled' : '') + '>' + (ui.busy ? 'Checking…' : 'Check') + '</button>';
    var lbl = v.kind === 'sprint' ? 'Sprint' : v.round === 3 ? 'Final' : 'Round ' + v.round;
    return '<div class="t10-bar sn-bar">' + cells(marks, n, 'bar') + '<span class="t10-clock sn-clock" id="snClock" aria-label="Time left">' + clock(ms(play().ends) - now()) + '</span></div>' + ghostsHTML() +
      '<section class="t10-q ' + q.sec + '"><div class="t10-meta"><b>' + lbl + ' · ' + (i + 1) + ' of ' + n + '</b><span>' + SEC[q.sec] + '</span><span class="d-' + q.d + '">' + DIFF[q.d] + '</span><span class="sk">' + esc(q.sk || '') + '</span></div>' +
      (q.p ? '<div class="t10-pass">' + q.p + '</div>' : '') + '<div class="t10-stem">' + q.q + '</div>' + ans + '</section>' +
      '<div class="t10-foot">' + fb + '<div class="t10-btns">' + foot + '</div></div>';
  }

  // ---- the clock: countdowns tick here; a deadline that passes asks the server again
  function tick() {
    var t = now();
    document.querySelectorAll('[data-until]').forEach(function (el) {
      var left = ms(el.getAttribute('data-until')) - t;
      el.textContent = until(left);
      if (left <= 0 && el.hasAttribute('data-reload') && !loading) { el.removeAttribute('data-reload'); setTimeout(load, 400); }
    });
    var c = $('#snClock'), p = play();
    if (c && p) {
      var left = ms(p.ends) - t;
      c.textContent = clock(left); c.classList.toggle('low', left < 60000);
      if (left <= 0 && !ui.busy && !ui.last && !loading) { toast('Time’s up for this round.'); ui.picked = null; ui.tried = []; setTimeout(load, 300); }
    }
    var g = $('#snGhosts'); if (g) g.innerHTML = ghostChips();
    if (v && v.status === 'open' && ms(v.starts) - t <= 0 && !loading) { v.starts = new Date(t + 86400000).toISOString(); setTimeout(load, 800); }
  }
  function schedule() {
    clearTimeout(POLL);
    if (!v || document.hidden) return;
    var wait = 0, t = now();
    if (v.status === 'live' && !playing() && !ui.last) wait = 3000;
    else if (v.status === 'open' && v.join) wait = ms(v.starts) - t < 180000 ? 5000 : 60000;
    if (wait) POLL = setTimeout(function () { load(true); }, wait);
  }

  // ---- calls
  function got(d) {
    v = d; off = Date.parse(d.now) - Date.now(); err = null;
    return need(allItems()).then(function () { }, function () { err = '<section class="bn-card t10-intro"><div class="bn-kick">Sunday tournament</div><h2>Couldn’t load the questions.</h2><p>Check your connection and try again.</p><button class="bn-btn" type="button" data-act="reload">Try again</button></section>'; });
  }
  function load(quiet) {
    if (loading) return; loading = true;
    rpc('tn_get').then(function (d) {
      var wasPlaying = playing();
      return got(d).then(function () {
        loading = false;
        if (quiet && wasPlaying && playing()) { schedule(); return; }      // don't redraw a question someone is answering
        if (!ui.last) paint(); schedule();
      });
    }).catch(function (e) {
      loading = false;
      if (quiet && v) { schedule(); return; }
      var m = String((e && e.message) || '');
      err = '<section class="bn-card t10-intro"><div class="bn-kick">Sunday tournament</div><h2>' + (/function|does not exist|tn_get/.test(m) ? 'Not open yet.' : 'Couldn’t open it.') + '</h2><p>' +
        (/function|does not exist|tn_get/.test(m) ? 'The Sunday tournament is coming soon.' : 'Check your connection and try again.') + '</p><button class="bn-btn" type="button" data-act="reload">Try again</button></section>';
      paint();
    });
  }
  function call(fn, args, fail) {
    ui.busy = true; paint();
    return rpc(fn, args).then(function (d) { ui.busy = false; return got(d).then(function () { ui.picked = null; ui.tried = []; ui.last = null; ui.full = null; paint(); schedule(); window.scrollTo(0, 0); }); },
      function (e) {
        ui.busy = false; var m = String((e && e.message) || '');
        toast(fail[(m.match(/tn_[a-z_]+/) || [''])[0]] || 'Something went wrong. Try again.'); load();
      });
  }
  var FAIL = { tn_not_open: 'Signups open on Friday.', tn_closed: 'Signups have closed.', tn_started: 'It has already started.', tn_break: 'The next round hasn’t opened yet.',
    tn_out: 'You’re out of this one.', tn_not_live: 'It isn’t on right now.', tn_not_signed: 'You didn’t sign up for this one.' };
  function answer(a) {
    var p = play(); if (ui.busy || ui.last || !p) return;
    var i = p.idx;
    ui.busy = true; paint();
    rpc('tn_answer', { p_idx: i, p_answer: a }).then(function (r) {
      ui.busy = false;
      if (r.closed) { toast('Time’s up for this round.'); ui.picked = null; ui.tried = []; load(); return; }
      if (r.stale) { v.play = r.play; ui.picked = null; ui.tried = []; ui.last = null; paint(); return; }
      if (r.retry) { ui.tried.push(a); ui.picked = null; paint(); var q = $('.t10-q'); if (q) { q.classList.remove('shake'); void q.offsetWidth; q.classList.add('shake'); } return; }
      if (r.streak && window.IsatNav && IsatNav.setStreak) IsatNav.setStreak(r.streak);
      ui.last = { mark: r.mark, idx: i };
      ui.full = r.play; v.play = Object.assign({}, r.play, { idx: i, done: false });
      paint();
    }, function () { ui.busy = false; paint(); toast('Couldn’t check that. Try again.'); });
  }
  function next() {
    if (ui.full) v.play = ui.full;
    var done = v.play && v.play.done;
    ui.full = null; ui.picked = null; ui.tried = []; ui.last = null;
    window.scrollTo(0, 0);
    if (done) { paint(); load(); } else paint();
  }
  function share() {
    var mine = (v.results || []).filter(function (r) { return r.me; })[0]; if (!mine) return;
    var n = (v.results || []).length, url = location.href.replace(/[?#].*$/, '');
    var text = 'isatprep · Sunday ' + (v.kind === 'sprint' ? 'sprint' : 'tournament') + ' · ' + dayShort(v.day) + '\n' + (MEDAL[mine.place] || '🏁') + ' ' + ord(mine.place) + ' of ' + n + '\n' + url;
    if (window.IsatShareCard) {      // the picture card (js/sharecard.js), with this text one tap away inside it
      IsatShareCard.open({ kind: 'sunday', sprint: v.kind === 'sprint', day: v.day, place: mine.place, n: n, reached: mine.reached || 1, pts: mine.pts || 0, ms: mine.ms || 0,
        marks: mine.marks || '' }, text);
      return;
    }
    if (navigator.share) { navigator.share({ text: text }).catch(function () { }); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied. Paste it anywhere.'); }, function () { toast('Couldn’t copy.'); });
  }

  $app.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act],[data-pick]'); if (!b) return;
    if (b.hasAttribute('data-pick')) { if (ui.last || b.disabled) return; ui.picked = b.getAttribute('data-pick'); paint(); return; }
    var a = b.getAttribute('data-act');
    if (a === 'join') call('tn_join', {}, FAIL);
    else if (a === 'leave') call('tn_leave', {}, FAIL);
    else if (a === 'start') call('tn_start', {}, FAIL);
    else if (a === 'joinstart') { ui.busy = true; paint(); rpc('tn_join').then(function () { ui.busy = false; call('tn_start', {}, FAIL); }, function (x) { ui.busy = false; toast(FAIL[(String(x && x.message).match(/tn_[a-z_]+/) || [''])[0]] || 'Couldn’t join. Try again.'); load(); }); }
    else if (a === 'check' && ui.picked) answer(ui.picked);
    else if (a === 'skip') answer('');
    else if (a === 'next') next();
    else if (a === 'share') share();
    else if (a === 'reload') { err = null; v = null; paint(); load(); }
  });
  $app.addEventListener('toggle', function (e) { var d = e.target; if (d.tagName === 'DETAILS' && d.hasAttribute('data-k')) ui.open[d.getAttribute('data-k')] = d.open; }, true);
  $app.addEventListener('input', function (e) {
    if (e.target.id !== 't10In') return;
    var val = C.sanitizeSpr ? C.sanitizeSpr(e.target.value) : e.target.value;
    if (val !== e.target.value) e.target.value = val;
    ui.picked = val || null;
    var p = C.sprPreview ? C.sprPreview(val) : null, prev = $('#t10Prev');
    if (prev) { prev.innerHTML = !p || p.kind === 'empty' ? '' : p.kind === 'invalid' ? 'Not a complete number yet' : 'You entered \\(' + p.tex + '\\)'; renderMath(prev); }
    var ck = $('[data-act="check"]'); if (ck) ck.disabled = ui.busy || !ui.picked;
  });
  document.addEventListener('keydown', function (e) {
    if (!(playing() || ui.last) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter') {
      if (ui.last) { e.preventDefault(); next(); } else if (ui.picked) { e.preventDefault(); answer(ui.picked); }
      return;
    }
    if (e.target.id === 't10In' || ui.last) return;
    var p = play(), it = p && v.items[p.idx], q = it && qs[it.id]; if (!q || q.t !== 'mcq') return;
    var L = { 1: 'A', 2: 'B', 3: 'C', 4: 'D', a: 'A', b: 'B', c: 'C', d: 'D' }[e.key.toLowerCase()];
    if (L && ui.tried.indexOf(L) < 0) { ui.picked = L; paint(); }
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && v) load(true); else clearTimeout(POLL); });

  (window.IsatGate || function (f) { f(); })(function () {
    if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = '<div class="wrap t10 sn">' + header() + '<p class="empty">The Sunday tournament needs an account.</p></div>'; return; }
    paint(); load();
    TICK = setInterval(tick, 1000);
  });
})();
