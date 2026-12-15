/* isatprep · the lesson player (lesson.html?v=<video id>&sk=<skill>). The video sits on top with a timeline of its
   stops; the question panel sits under it on a phone and beside it on a computer, never over the video.
   At each stop the video pauses:
     try    the video's own question: answer it (A–D, a typed number, or on paper) before the teacher solves it
     check  one of our questions on what was just taught (locked pack practice/pack-lessons; signed-in students)
   Stops, labels and answers: js/lessons-data.js. Progress on this device: IsatLessons.store().
   The YouTube player (youtube-nocookie) loads only after a tap.
   Math stops carry the Desmos graphing calculator under the question (open by default on a computer, a tap away on a
   phone, where the video then stays pinned at the top so the question on it stays in view). */
(function () {
  'use strict';
  var L = window.IsatLessons, CFG = window.SAT_CONFIG || {};
  var app = document.getElementById('app');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function clock(t) { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }
  var ICON = {
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    no: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>',
    calc: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="2.5" width="15" height="19" rx="2.5"/><rect x="7.5" y="5.5" width="9" height="4" rx="1" class="f"/><circle cx="8.5" cy="13" r="1.1" class="f"/><circle cx="12" cy="13" r="1.1" class="f"/><circle cx="15.5" cy="13" r="1.1" class="f"/><circle cx="8.5" cy="17" r="1.1" class="f"/><circle cx="12" cy="17" r="1.1" class="f"/><circle cx="15.5" cy="17" r="1.1" class="f"/></svg>',
    yt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>'
  };

  var q = new URLSearchParams(location.search), found = L && L.find(q.get('v') || '', q.get('sk') || '');
  if (!found) {
    app.innerHTML = '<div class="wrap lp-miss"><h1 class="hello">This lesson moved.<span>Pick another one.</span></h1><a class="btn" href="lessons.html">All lessons</a></div>';
    return;
  }
  var V = found.v, SK = found.sk, SEC = L.sec(SK), STOPS = (V.st || []).slice().sort(function (a, b) { return a.t - b.t; }), LEN = V.s || (V.m || 5) * 60;
  var LIST = L.live(SK), IDX = Math.max(0, LIST.indexOf(V));
  // This video's progress. It counts as the one to continue (S.last) once it has played: save() sets that.
  var S = L.store(), P = S.v[V.id] = S.v[V.id] || {}; if (!P.s) P.s = {};
  function save() { var s = L.store(); s.v[V.id] = P; s.last = { id: V.id, sk: SK }; L.keep(s); }

  var GUEST = false, player = null, starting = false, timer = 0, prevT = null, lastSave = 0, active = null, answered = false, seenNow = {}, ended = false, failed = false;
  var pack = null, packP = null, el = {};

  /* ------------------------------------------------------------------ the next video */
  function nextLesson() {
    if (IDX + 1 < LIST.length) return { v: LIST[IDX + 1], sk: SK };
    var sks = L.skills().filter(function (k) { return L.sec(k) === SEC && L.live(k).length; }), i = sks.indexOf(SK);
    var k = sks[(i + 1) % sks.length]; return k && k !== SK ? { v: L.live(k)[0], sk: k } : null;
  }
  function href(v, sk) { return 'lesson.html?v=' + encodeURIComponent(v.id) + '&sk=' + encodeURIComponent(sk); }

  /* ------------------------------------------------------------------ page */
  function header() {
    var nm = (get('isatprep:name') || '').trim().charAt(0).toUpperCase() || '?';
    return '<header class="lp-top"><a class="lp-back" href="lessons.html?sec=' + SEC + '" aria-label="All lessons">' + ICON.back + '<span>Lessons</span></a>' +
      '<div class="lp-tt"><b>' + esc(L.short(SK)) + '</b><small>Video ' + (IDX + 1) + ' of ' + LIST.length + ' · ' + V.m + ' min</small></div>' +
      (GUEST ? '<a class="lp-in" href="welcome.html?next=' + encodeURIComponent(href(V, SK)) + '">Sign in</a>' : '<a class="me" href="profile.html" aria-label="Your profile">' + esc(nm) + '</a>') + '</header>';
  }
  function timeline() {
    return '<div class="lp-tl" aria-label="Stops in this video"><div class="lp-rail"><i class="lp-fill" style="width:' + (100 * Math.min(1, (P.at || 0) / LEN)).toFixed(1) + '%"></i></div>' +
      STOPS.map(function (s, i) {
        return '<button type="button" class="lp-dot ' + s.k + mark(s) + '" data-jump="' + i + '" style="left:' + (100 * s.t / LEN).toFixed(2) + '%" aria-label="' +
          esc((s.k === 'try' ? 'Try it first' : 'Check') + ' at ' + clock(s.t) + ': ' + s.l) + '"></button>';
      }).join('') + '</div>' +
      '<div class="lp-tlx"><span class="lp-key"><i class="try"></i>Try it first<i class="check"></i>Check</span><span class="mono">' + clock(LEN) + '</span></div>';
  }
  function mark(s) { var r = P.s[s.t]; return r === 1 ? ' right' : r === 2 ? ' wrong' : r ? ' done' : ''; }
  function page() {
    app.innerHTML = '<div class="wrap lp">' + header() +
      '<div class="lp-grid"><div class="lp-left">' +
        '<div class="lp-vid" id="lp-vid"><button type="button" class="lp-poster" data-start aria-label="Play the lesson">' +
          '<img src="' + L.thumb(V.id) + '" alt="" decoding="async"><span class="lp-big">' + ICON.play + '</span>' +
          (P.at > 20 && !P.fin ? '<span class="lp-resume">Continue from ' + clock(P.at) + '</span>' : '') + '</button></div>' +
        timeline() + '</div>' +
      '<section class="lp-panel" id="lp-panel" aria-live="polite"></section></div>' +
      '<p class="foot">Lesson videos play from YouTube. <a href="https://www.youtube.com/watch?v=' + encodeURIComponent(V.id) + '" target="_blank" rel="noopener">Open on YouTube ' + ICON.yt + '</a></p></div>';
    el.vid = document.getElementById('lp-vid'); el.panel = document.getElementById('lp-panel');
    el.fill = app.querySelector('.lp-fill');
    idle();
  }
  function refreshDots() { STOPS.forEach(function (s, i) { var d = app.querySelector('[data-jump="' + i + '"]'); if (d) d.className = 'lp-dot ' + s.k + mark(s) + (active === s ? ' now' : ''); }); }

  /* ------------------------------------------------------------------ panel states */
  function idle() {
    active = null; refreshDots(); if (app.firstChild && app.firstChild.classList) app.firstChild.classList.remove('calc-on');
    var nt = STOPS.filter(function (s) { return s.k === 'try'; }).length, nc = STOPS.length - nt;
    var intro = STOPS.length ? 'This video stops ' + STOPS.length + ' time' + (STOPS.length > 1 ? 's' : '') + '. ' +
      (nt ? 'When it says <b>Try it first</b>, solve the question on the video before the teacher does. ' : '') +
      (nc ? 'A <b>Check</b> is one of our questions on what was just taught.' : '') : 'Watch and take notes. This video has no stops yet.';
    el.panel.innerHTML = '<div class="lp-idle"><span class="lp-kick">' + (P.fin ? 'Watched' : 'How it works') + '</span><p>' + intro + '</p>' +
      (STOPS.length ? '<ol class="lp-list">' + STOPS.map(function (s, i) {
        var r = P.s[s.t], st = r === 1 ? ICON.ok : r === 2 ? ICON.no : r ? ICON.skip : '';
        return '<li><button type="button" data-jump="' + i + '"><span class="mono">' + clock(s.t) + '</span><span class="lp-k ' + s.k + '">' + (s.k === 'try' ? 'Try' : 'Check') + '</span>' +
          '<span class="lp-l">' + esc(s.l) + '</span><span class="lp-st' + (r === 1 ? ' right' : r === 2 ? ' wrong' : '') + '">' + st + '</span></button></li>';
      }).join('') + '</ol>' : '') +
      (player || starting ? '' : '<button type="button" class="btn lp-go" data-start>' + ICON.play + (P.at > 20 && !P.fin ? 'Continue the lesson' : 'Start the lesson') + '</button>') + '</div>';
  }
  function head(s, extra) {
    return '<div class="lp-sh"><span class="lp-kick ' + s.k + '">' + (s.k === 'try' ? 'Try it first' : 'Check') + '</span><span class="mono">' + clock(s.t) + '</span>' + (extra || '') +
      (SEC === 'math' ? '<button type="button" class="lp-cbtn" data-calc aria-expanded="' + calcOn() + '" aria-controls="lp-calc">' + ICON.calc + '<span>Desmos</span></button>' : '') + '</div>';
  }

  /* ------------------------------------------------------------------ Desmos (math stops) */
  var D = { state: 'idle', calc: null, el: null, waiters: [] };
  // Keep Desmos in step with night mode, whoever flips the theme (this page, the nav, the music corner, another tab).
  try { new MutationObserver(function () { if (D.calc) { try { D.calc.updateSettings({ invertedColors: document.documentElement.getAttribute('data-theme') === 'dark' }); } catch (e) { } } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); } catch (e) { }
  function calcOn() { var v = get('isatprep:lp:calc'); return v ? v === '1' : matchMedia('(min-width: 1000px)').matches; }
  function loadDesmos(cb) {
    if (D.state === 'ready') return cb(true); if (D.state === 'failed') return cb(false);
    D.waiters.push(cb); if (D.state === 'loading') return; D.state = 'loading';
    var s = document.createElement('script'), t = setTimeout(fail, 45000);
    function fail() { if (D.state !== 'loading') return; D.state = 'failed'; flush(false); }
    function flush(ok) { var w = D.waiters; D.waiters = []; w.forEach(function (f) { try { f(ok); } catch (e) { } }); }
    s.src = 'https://www.desmos.com/api/v1.11/calculator.js?apiKey=' + encodeURIComponent(CFG.desmosKey || ''); s.async = true;
    s.onload = function () {
      clearTimeout(t);
      try {
        D.el = document.createElement('div'); D.el.className = 'desmos-host';
        D.calc = window.Desmos.GraphingCalculator(D.el, { keypad: true, expressions: true, settingsMenu: true, zoomButtons: true, expressionsTopbar: true, border: false, links: false, pasteGraphLink: false, images: false, folders: false, notes: false,
          invertedColors: document.documentElement.getAttribute('data-theme') === 'dark' });
        D.state = 'ready'; flush(true);
      } catch (e) { D.state = 'failed'; flush(false); }
    };
    s.onerror = function () { clearTimeout(t); fail(); };
    document.head.appendChild(s);
  }
  // Put the calculator under the stop's question (or take it away), and pin the video on a phone while it is open.
  function calc() {
    var stop = el.panel.querySelector('.lp-stop'), box = el.panel.querySelector('.lp-calc'), on = SEC === 'math' && !!stop && calcOn();
    app.firstChild && app.firstChild.classList && app.firstChild.classList.toggle('calc-on', on);
    var b = el.panel.querySelector('[data-calc]'); if (b) { b.setAttribute('aria-expanded', on); b.classList.toggle('on', on); }
    if (!on) { if (box) box.remove(); return; }
    if (box) return;
    box = document.createElement('div'); box.className = 'lp-calc'; box.id = 'lp-calc'; box.setAttribute('aria-label', 'Desmos graphing calculator');
    box.innerHTML = '<div class="lp-cwait"><span class="lp-spin"></span>Loading the calculator…</div>';
    stop.appendChild(box);
    loadDesmos(function (ok) {
      if (!box.isConnected) return;
      if (ok) { box.innerHTML = ''; box.appendChild(D.el); setTimeout(function () { try { D.calc.resize(); } catch (e) { } }, 30); }
      else box.innerHTML = '<div class="lp-cwait">The calculator couldn’t load. <a href="https://www.desmos.com/calculator" target="_blank" rel="noopener">Open Desmos in a new tab</a></div>';
    });
  }
  function letters() { return ['A', 'B', 'C', 'D'].map(function (x) { return '<button type="button" class="lp-abcd" data-pick="' + x + '">' + x + '</button>'; }).join(''); }
  function showTry(s) {
    var a = s.a, typed = !!s.n, body;
    if (a == null) body = '<p class="lp-hint">Work it out on paper. The teacher solves it right after this.</p>' +
      '<div class="lp-row"><button type="button" class="btn" data-done="4">I have an answer</button><button type="button" class="btn line" data-skip>Skip</button></div>';
    else if (typed) body = '<p class="lp-hint">The question is on the video. Type your answer before the teacher solves it.</p>' +
      '<form class="lp-typed" data-typed><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" aria-label="Your answer" placeholder="Your answer"><button type="submit" class="btn">Check</button></form>' +
      '<div class="lp-row"><button type="button" class="btn line" data-skip>Skip</button></div>';
    else body = '<p class="lp-hint">The question is on the video. Pick your answer before the teacher solves it.</p>' +
      '<div class="lp-abcds">' + letters() + '</div><div class="lp-row"><button type="button" class="btn line" data-skip>Skip</button></div>';
    el.panel.innerHTML = '<div class="lp-stop try">' + head(s) + '<h2>' + esc(s.l) + '</h2>' + body + '<div class="lp-fb" hidden></div></div>';
    calc();
    var inp = el.panel.querySelector('input'); if (inp && matchMedia('(min-width: 1000px)').matches) inp.focus();
  }
  function num(x) {
    x = String(x).replace(/[\s,$%]/g, '').replace(/−/g, '-');
    var m = x.match(/^(-?\d*\.?\d+)\/(-?\d*\.?\d+)$/); if (m) return +m[1] / +m[2];
    return /^-?\d*\.?\d+$/.test(x) ? +x : NaN;
  }
  function same(given, key) {
    var a = num(given), b = num(key);
    if (!isNaN(a) && !isNaN(b)) return Math.abs(a - b) <= 0.0051 * Math.max(1, Math.abs(b));
    return String(given).trim().toLowerCase().replace(/\s+/g, '') === String(key).trim().toLowerCase().replace(/\s+/g, '');
  }
  function tryAnswer(given) {
    var s = active; if (!s || answered) return;
    var ok = same(given, s.a); answered = true; record(s, ok ? 1 : 2);
    el.panel.querySelectorAll('[data-pick]').forEach(function (b) {
      var x = b.getAttribute('data-pick'); b.disabled = true;
      if (x === s.a) b.classList.add('right'); else if (x === given) b.classList.add('wrong');
    });
    var f = el.panel.querySelector('[data-typed]'); if (f) { f.querySelector('input').disabled = true; f.querySelector('button').disabled = true; f.classList.add(ok ? 'right' : 'wrong'); }
    feedback(ok ? '<b>' + ICON.ok + 'Right.</b> Keep watching to see the teacher\'s way.'
      : '<b>' + ICON.no + 'Not quite.</b> The answer is ' + esc(s.a) + '. Watch how the teacher gets there.');
  }
  function feedback(html, extra) {
    var fb = el.panel.querySelector('.lp-fb'); if (!fb) return;
    var row = el.panel.querySelector('.lp-stop > .lp-row'); if (row) row.remove();
    fb.hidden = false; fb.innerHTML = '<p class="lp-say">' + html + '</p>' + (extra || '') + resumeRow();
    var b = fb.querySelector('[data-resume]'); if (b && !matchMedia('(min-width: 1000px)').matches) fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function resumeRow() {
    var last = active === STOPS[STOPS.length - 1];
    return '<div class="lp-row"><button type="button" class="btn" data-resume>' + ICON.play + 'Keep watching</button>' + (last ? '<button type="button" class="btn line" data-finish>Finish</button>' : '') + '</div>';
  }

  /* check questions */
  function loadPack() {
    if (packP) return packP;
    if (GUEST || !window.IsatAccount || !IsatAccount.loadContent) return (packP = Promise.resolve(null));
    packP = IsatAccount.loadContent('practice/pack-lessons', L.pack()).then(function (p) {
      var m = {}; ((p && p.qs) || []).forEach(function (x) { m[x.id] = x; }); return (pack = m);
    }, function () { return (pack = null); });
    return packP;
  }
  function showCheck(s) {
    el.panel.innerHTML = '<div class="lp-stop check">' + head(s) + '<h2>' + esc(s.l) + '</h2><div class="lp-q"><p class="lp-hint">Loading the question…</p></div><div class="lp-fb" hidden></div></div>';
    calc();
    if (GUEST) {
      el.panel.querySelector('.lp-q').innerHTML = '<p class="lp-hint">Check questions are for signed-in students. Sign in free to answer one here.</p>' +
        '<div class="lp-row"><a class="btn" href="welcome.html?next=' + encodeURIComponent(href(V, SK)) + '">Sign in</a><button type="button" class="btn line" data-skip>Keep watching</button></div>';
      return;
    }
    loadPack().then(function (m) {
      if (active !== s) return;
      var x = m && m[s.q], box = el.panel.querySelector('.lp-q');
      if (!x) { box.innerHTML = '<p class="lp-hint">This question did not load. Check your connection.</p><div class="lp-row"><button type="button" class="btn line" data-skip>Keep watching</button></div>'; return; }
      box.innerHTML = (x.p ? '<div class="lp-pass">' + x.p + '</div>' : '') + '<div class="lp-prompt">' + x.q + '</div>' +
        (x.ty === 'mc' ? '<div class="lp-chs">' + x.c.map(function (c, i) {
          var k = 'ABCD'[i]; return '<button type="button" class="lp-ch" data-ch="' + k + '" aria-pressed="false"><b>' + k + '</b><span>' + c + '</span></button>';
        }).join('') + '</div><div class="lp-row"><button type="button" class="btn" data-submit disabled>Check</button><button type="button" class="btn line" data-skip>Skip</button></div>'
          : '<form class="lp-typed" data-spr><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" aria-label="Your answer" placeholder="Your answer"><button type="submit" class="btn">Check</button></form>' +
            '<div class="lp-row"><button type="button" class="btn line" data-skip>Skip</button></div>');
    });
  }
  function checkAnswer(given) {
    var s = active, x = pack && pack[s && s.q]; if (!s || !x || answered) return;
    var ok = x.ty === 'mc' ? given === x.k : [].concat(x.k).some(function (k) { return same(given, k); });
    answered = true; record(s, ok ? 1 : 2);
    el.panel.querySelectorAll('[data-ch]').forEach(function (b) {
      var k = b.getAttribute('data-ch'); b.disabled = true;
      if (k === x.k) b.classList.add('right'); else if (k === given) b.classList.add('wrong');
    });
    var f = el.panel.querySelector('[data-spr]'); if (f) { f.querySelector('input').disabled = true; f.querySelector('button').disabled = true; f.classList.add(ok ? 'right' : 'wrong'); }
    var why = !ok && x.w && x.w[given] ? '<p class="lp-why"><b>Why not ' + esc(given) + ':</b> ' + x.w[given] + '</p>' : '';
    feedback(ok ? '<b>' + ICON.ok + 'Right.</b>' : '<b>' + ICON.no + 'Not quite.</b> The answer is ' + esc(x.ty === 'mc' ? x.k : [].concat(x.k)[0]) + '.',
      why + '<details class="lp-x"' + (ok ? '' : ' open') + '><summary>Explanation</summary><div>' + x.x + '</div></details>');
  }

  /* end */
  function showEnd() {
    if (active && !answered) record(active, 3);
    active = null; refreshDots(); P.fin = 1; save(); app.firstChild.classList.remove('calc-on');
    var right = STOPS.filter(function (s) { return P.s[s.t] === 1; }).length, graded = STOPS.filter(function (s) { return P.s[s.t] === 1 || P.s[s.t] === 2; }).length;
    var nx = nextLesson();
    el.panel.innerHTML = '<div class="lp-end"><span class="lp-kick">Lesson done</span>' +
      '<h2>' + (graded ? right + ' of ' + graded + ' right' : 'Watched to the end') + '</h2>' +
      '<p class="lp-hint">' + (graded && right === graded ? 'Every answer right. Lock it in with a few practice questions.' : 'Practice this skill now while the method is fresh.') + '</p>' +
      '<div class="lp-col">' +
        '<a class="btn" href="practice.html?sec=' + SEC + '&sk=' + encodeURIComponent(SK) + '&go=drill">Practice ' + esc(L.short(SK)) + '</a>' +
        (nx ? '<a class="btn line" href="' + href(nx.v, nx.sk) + '">Next video' + (nx.sk !== SK ? ': ' + esc(L.short(nx.sk)) : '') + '</a>' : '') +
        '<a class="btn line" href="lessons.html?sec=' + SEC + '">All lessons</a></div></div>';
    if (!matchMedia('(min-width: 1000px)').matches) el.panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  /* ------------------------------------------------------------------ stops */
  function record(s, r) { if (!s) return; if (!(P.s[s.t] === 1 || P.s[s.t] === 2) || r < 3) P.s[s.t] = r; save(); refreshDots(); }
  function hit(s) {
    if (active && !answered) record(active, 3);
    seenNow[s.t] = 1; active = s; answered = false;
    if (player && player.pauseVideo) player.pauseVideo();
    refreshDots();
    if (s.k === 'try') showTry(s); else showCheck(s);
    if (!matchMedia('(min-width: 1000px)').matches) {
      var r = el.panel.getBoundingClientRect(); if (r.top > innerHeight - 140 || r.top < 0) el.panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }
  function resume() {
    if (active && !answered) record(active, 3);
    idle();
    if (player && player.playVideo) player.playVideo(); else start(P.at || 0);
  }

  /* ------------------------------------------------------------------ the YouTube player */
  function tick() {
    if (!player || !player.getCurrentTime) return;
    var t = +player.getCurrentTime() || 0, st = player.getPlayerState ? player.getPlayerState() : -1;
    if (el.fill) el.fill.style.width = (100 * Math.min(1, t / LEN)).toFixed(2) + '%';
    if (st === 1) {
      if (prevT != null && t >= prevT && t - prevT < 2.5) {
        for (var i = 0; i < STOPS.length; i++) { var s = STOPS[i]; if (!seenNow[s.t] && prevT < s.t && s.t <= t + 0.12) { hit(s); break; } }
      }
      if (Math.abs(t - lastSave) >= 5) { P.at = Math.floor(t); save(); lastSave = t; }
    }
    prevT = t;
  }
  function loadApi(cb, bad) {
    if (window.YT && window.YT.Player) return cb();
    var prev = window.onYouTubeIframeAPIReady, done = false;
    window.onYouTubeIframeAPIReady = function () { done = true; if (prev) prev(); cb(); };
    if (!document.querySelector('script[data-yt-api]')) {
      var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; s.setAttribute('data-yt-api', '1');
      s.onerror = function () { if (!done) bad(); }; document.head.appendChild(s);
    }
    setTimeout(function () { if (!done) bad(); }, 12000);
  }
  // Without the player's API (blocked, offline): the plain video, with no stops.
  function plain(from) {
    if (failed || player) return; failed = true;
    var f = L.frame(V.id); f.src += '&start=' + Math.floor(from || 0);
    el.vid.innerHTML = ''; el.vid.appendChild(f);
    el.panel.innerHTML = '<div class="lp-idle"><span class="lp-kick">Stops are off</span><p>The video player did not connect, so this video will play without its stops. Reload the page to try again.</p></div>';
  }
  function start(from) {
    if (player || failed) { if (player && player.seekTo) { player.seekTo(Math.max(0, from), true); player.playVideo(); } return; }
    from = Math.max(0, from || 0); prevT = null; starting = true;
    save();
    el.vid.innerHTML = '<div class="lp-wait"><span class="lp-spin"></span></div><div id="lp-yt"></div>';
    loadApi(function () {
      if (player || failed) return;
      player = new YT.Player('lp-yt', {
        host: 'https://www.youtube-nocookie.com', videoId: V.id, width: '100%', height: '100%',
        playerVars: { autoplay: 1, rel: 0, playsinline: 1, modestbranding: 1, start: Math.floor(from), origin: location.origin },
        events: {
          onReady: function (e) {
            var w = el.vid.querySelector('.lp-wait'); if (w) w.remove();
            try { e.target.playVideo(); } catch (x) { }
            clearInterval(timer); timer = setInterval(tick, 150);
            if (!active) idle();
          },
          onStateChange: function (e) { if (e.data === 0 && !ended) { ended = true; showEnd(); } else if (e.data === 1) ended = false; },
          onError: function (e) {
            if (e.data === 100 || e.data === 101 || e.data === 150) {
              var nx = nextLesson();
              el.panel.innerHTML = '<div class="lp-idle"><span class="lp-kick">Not available</span><p>This video can no longer play here.</p><div class="lp-col">' +
                (nx ? '<a class="btn" href="' + href(nx.v, nx.sk) + '">Next video</a>' : '') + '<a class="btn line" href="lessons.html?sec=' + SEC + '">All lessons</a></div></div>';
            }
          }
        }
      });
    }, function () { plain(from); });
  }
  function jump(i) {
    var s = STOPS[i]; if (!s) return;
    seenNow[s.t] = 0; if (active && !answered) record(active, 3); active = null;
    var from = Math.max(0, s.t - 8);
    if (player && player.seekTo) { prevT = null; player.seekTo(from, true); player.playVideo(); idle(); }
    else start(from);
  }

  /* ------------------------------------------------------------------ taps */
  app.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target : e.target.parentNode, b;
    if ((b = t.closest('[data-start]'))) { e.preventDefault(); start(P.at > 20 && !P.fin ? P.at - 3 : 0); idle(); return; }
    if ((b = t.closest('[data-calc]'))) {
      var now = !calcOn(); try { localStorage.setItem('isatprep:lp:calc', now ? '1' : '0'); } catch (x) { }
      calc(); if (now) { var c = el.panel.querySelector('.lp-calc'); if (c && !matchMedia('(min-width: 1000px)').matches) setTimeout(function () { c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60); }
      return;
    }
    if ((b = t.closest('[data-jump]'))) { jump(+b.getAttribute('data-jump')); return; }
    if ((b = t.closest('[data-pick]'))) { tryAnswer(b.getAttribute('data-pick')); return; }
    if ((b = t.closest('[data-ch]'))) {
      if (answered) return;
      el.panel.querySelectorAll('[data-ch]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      var sb = el.panel.querySelector('[data-submit]'); if (sb) sb.disabled = false; return;
    }
    if ((b = t.closest('[data-submit]'))) { var on = el.panel.querySelector('[data-ch][aria-pressed="true"]'); if (on) checkAnswer(on.getAttribute('data-ch')); return; }
    if ((b = t.closest('[data-done]'))) { answered = true; record(active, 4); feedback('<b>Good.</b> Now watch the teacher solve it and compare.'); return; }
    if ((b = t.closest('[data-skip]')) || (b = t.closest('[data-resume]'))) { resume(); return; }
    if ((b = t.closest('[data-finish]'))) { if (player && player.pauseVideo) player.pauseVideo(); showEnd(); return; }
  });
  app.addEventListener('submit', function (e) {
    var f = e.target; e.preventDefault();
    var v = (f.querySelector('input') || {}).value || ''; if (!v.trim()) return;
    if (f.hasAttribute('data-typed')) tryAnswer(v); else if (f.hasAttribute('data-spr')) checkAnswer(v);
  });
  addEventListener('pagehide', function () { if (player && player.getCurrentTime) { P.at = Math.floor(+player.getCurrentTime() || P.at || 0); save(); } });

  (window.IsatGate || function (f) { f(); })(function () { GUEST = false; page(); loadPack(); }, function () { GUEST = true; page(); });
})();
