/* isatprep · winter look, on until mid-January (styles in css/xmas.css).
   Loaded in <head> so the loading screen already shows the snowflake. Adds:
   - snow behind the page (dots and drawn crystals on one canvas), only on Home/Mocks/Me/Community/Messages and on the
     start/results screens of the mock, Practice and Battle pages (the ones tagged .stk), never during a test,
     a break, a practice question or a battle;
   - on the landing page (index.html, the site's root): snow (body[data-xm-snow]), no music.
   Students can turn it all off on the Me page (key isatprep:xmas = "off"). Reduced-motion users get no snow. */
(function () {
  'use strict';
  // The chat dock's frame (messages.html?dock=1 inside another page, js/nav.js) has no snow and no music of its own.
  if (window.parent !== window && /[?&]dock=1(?:&|$)/.test(location.search)) return;
  var END = new Date(2027, 0, 11);                       // gone by itself after 10 January
  var KEY = 'isatprep:xmas';
  function off() { try { return localStorage.getItem(KEY) === 'off'; } catch (e) { return false; } }
  var root = document.documentElement;
  var inSeason = Date.now() < END.getTime();
  window.IsatXmas = {
    season: inSeason,
    on: function () { return inSeason && !off(); },
    set: function (on) { try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch (e) { } apply(); }
  };
  if (!inSeason) return;

  /* ---------------------------------------------------------------- one page that never reloads (so the music never stops)
     While music plays, a click on a link to another student page doesn't reload this page: the page hides itself and
     opens the next one in a full-window frame. This page keeps the music and the music button; every later page change
     happens inside the frame. The address bar, the title and the back button follow the frame. Mock tests and other pages
     (admin, result check) always open as normal pages: they break out of the frame. */
  var PAGES = ['home.html', 'mocks.html', 'profile.html', 'community.html', 'messages.html', 'user.html', 'practice.html', 'battle.html', 'ranks.html',
    'vocab.html', 'word-run.html', 'word-match.html'];
  function pageOf(u) { return (u.pathname.split('/').pop() || 'index.html').toLowerCase(); }
  var SH = null;                                         // the host page, when this page runs inside its frame
  try { if (window.parent !== window && parent.IsatXmas && parent.IsatXmas.host) SH = parent.IsatXmas; } catch (e) { SH = null; }
  if (SH && PAGES.indexOf(pageOf(location)) < 0) { try { top.location.replace(location.href); } catch (e) { } return; }
  if (!SH) IsatXmas.host = true;

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cv = null, cx = null, W = 0, H = 0, DPR = 1, P = [], running = false, raf = 0, sprites = {};

  /* ---------------------------------------------------------------- where the snow may fall */
  function snowAllowed() {
    if (!IsatXmas.on() || reduce || IsatXmas.shell) return false;
    if (document.body && document.body.classList.contains('wrb')) return false;   // Word Run draws its own moving scene
    if (document.body && (document.body.classList.contains('hub') || document.body.hasAttribute('data-xm-snow'))) return true;   // data-xm-snow: the landing page (snow, no music)
    var app = document.getElementById('app');
    if (!app) return false;
    if (app.querySelector(':scope > .boot')) return true;
    return app.classList.contains('stk') && !app.classList.contains('break-page');
  }
  function dark() { return root.getAttribute('data-theme') === 'dark'; }

  /* ---------------------------------------------------------------- snow */
  function sprite(color) {                                // one crystal, drawn once per colour and reused
    if (sprites[color]) return sprites[color];
    var c = document.createElement('canvas'), s = 64; c.width = c.height = s;
    var g = c.getContext('2d'); g.translate(s / 2, s / 2); g.strokeStyle = color; g.lineWidth = 3; g.lineCap = 'round';
    var r = 28;
    for (var i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3); g.beginPath();
      g.moveTo(0, 0); g.lineTo(0, -r);
      g.moveTo(0, -r * .5); g.lineTo(r * .3, -r * .78); g.moveTo(0, -r * .5); g.lineTo(-r * .3, -r * .78);
      g.stroke();
    }
    return (sprites[color] = c);
  }
  function flake(anywhere) {
    var crystal = Math.random() < .3;
    return { x: Math.random() * W, y: anywhere ? Math.random() * H : -14, r: crystal ? 4.5 + Math.random() * 5 : 1 + Math.random() * 1.9, c: crystal,
      v: .25 + Math.random() * .6, d: Math.random() * 6.28, s: (Math.random() - .5) * .015, a: Math.random() * 6.28, o: .45 + Math.random() * .55 };
  }
  function size() {
    if (!cv) return;
    DPR = Math.min(window.devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    var n = Math.max(30, Math.min(110, Math.round(W * H / 10000)));   // about the same density on a phone and a laptop
    while (P.length < n) P.push(flake(true));
    P.length = n;
    for (var i = 0; i < P.length; i++) if (P[i].x > W) P[i].x = Math.random() * W;
  }
  function frame() {
    raf = 0; if (!running) return;
    cx.clearRect(0, 0, W, H);
    var dk = dark(), base = dk ? '236,241,246' : '120,145,175', k = dk ? .78 : .58, spr = sprite(dk ? '#eef2f6' : '#7891af');
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      p.y += p.v * (p.c ? .75 : 1); p.d += .01; p.x += Math.sin(p.d) * .35; p.a += p.s;
      if (p.y > H + 14) { P[i] = flake(false); continue; }
      if (p.c) {
        cx.save(); cx.globalAlpha = k * p.o; cx.translate(p.x, p.y); cx.rotate(p.a);
        cx.drawImage(spr, -p.r, -p.r, p.r * 2, p.r * 2); cx.restore();
      } else {
        cx.fillStyle = 'rgba(' + base + ',' + (k * p.o).toFixed(2) + ')';
        cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.283); cx.fill();
      }
    }
    raf = requestAnimationFrame(frame);
  }
  function snow() {
    var want = snowAllowed() && !document.hidden;
    root.classList.toggle('xm-snowing', snowAllowed());
    if (want && !cv) {
      cv = document.createElement('canvas'); cv.className = 'xm-snow'; cv.setAttribute('aria-hidden', 'true');
      cx = cv.getContext('2d'); document.body.insertBefore(cv, document.body.firstChild); size();
    }
    if (cv) cv.style.display = snowAllowed() ? '' : 'none';
    if (want && !running) { running = true; if (!raf) raf = requestAnimationFrame(frame); }
    if (!want && running) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; if (cx) cx.clearRect(0, 0, W, H); }
  }

  /* ---------------------------------------------------------------- background music (audio/*.m4a, a playlist)
     Two audio players take turns, so songs flow into each other with no gap: near the end of a song the next one starts
     and the two crossfade (12 s for the winter song, which already fades out; 4 s for the others). After the last song
     the list starts over. Only the song that plays is downloaded; the next one loads 20 s before it is needed.
     Next / previous / a pick from the list fade over in 1.5 s. The chosen song is remembered (isatprep:music-track).
     Volume goes through Web Audio gain nodes, because iPhones ignore audio.volume. Browsers only allow sound after a tap
     or key press, so it starts on the first one. Plays only where the snow may fall (never during a test or a practice
     question), pauses in a hidden tab, and carries on from the same song and second on the next page.
     A round button (drag it anywhere) holds the off switch, the songs and the volume. */
  var MK = 'isatprep:music', VK = 'isatprep:music-vol', PK = 'isatprep:music-pos', TK = 'isatprep:music-t', IK = 'isatprep:music-track';
  var TRACKS = [
    { id: 'winter', t: 'Winter music', x: 12 },
    { id: 'track2', t: 'Track 2' },
    { id: 'interlinked', t: 'Interlinked (Slowed)', a: 'Lonely Lies, GOLDKID$' },
    { id: 'september', t: 'September', a: 'Earth, Wind & Fire' },
    { id: 'loser', t: 'Loser', a: 'Tame Impala' },
    { id: 'track6', t: 'Track 6' },
    { id: 'still-love-u', t: 'still love u' },
    { id: 'track8', t: 'Track 8' },
    { id: 'sunflower', t: 'Sunflower', a: 'Post Malone, Swae Lee' },
    { id: 'feet-dont-fail-me-now', t: 'Feet Don\'t Fail Me Now', a: 'Joy Crookes' }
  ];
  var N = TRACKS.length, CROSS = 4, FADE_IN = 8, SWITCH = 1.5;
  function srcOf(i) { return 'audio/' + TRACKS[i].id + '.m4a'; }
  function crossOf(i) { return TRACKS[i].x || CROSS; }
  function sget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } }
  function idxOf(id) { for (var i = 0; i < N; i++) if (TRACKS[i].id === id) return i; return -1; }
  var M = { ctx: null, master: null, t: [], cur: 0, playing: false, crossing: false, iv: 0, ui: null,
    idx: Math.max(0, idxOf(sget(IK))),
    vol: (function () { var v = parseFloat(sget(VK)); return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.35; })() };
  function savePos() { var a = M.t[M.cur]; if (a && a.i === M.idx) try { sessionStorage.setItem(TK, TRACKS[M.idx].id + '|' + a.el.currentTime); } catch (e) { } }
  function musicWanted() { return sget(MK) !== 'off'; }
  // A heads-up the first time music would start: "Play music" or "No music". Nothing plays before an answer
  // (isatprep:music-asked). Turning music on or off any other way counts as an answer too.
  var AK = 'isatprep:music-asked';
  function asked() { return sget(AK) === '1' || sget(MK) === 'off'; }
  function markAsked() { sset(AK, '1'); dropAsk(); }
  function dropAsk() { var h = document.querySelector('.xm-ask'); if (h && h.parentNode) h.parentNode.removeChild(h); }
  function askMusic() {
    if (asked() || !document.body || document.querySelector('.xm-ask')) return;
    var d = document.createElement('div'); d.className = 'xm-ask'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-labelledby', 'xmAskT');
    d.innerHTML = '<span class="xm-ask-i">' + NOTE + '</span>' +
      '<div class="xm-ask-t"><b id="xmAskT">This site plays music</b><p>Calm winter music plays while you look around. It stops during tests and questions. Turn it off any time with the music button.</p></div>' +
      '<div class="xm-ask-b"><button type="button" class="xm-ask-no">No music</button><button type="button" class="xm-ask-yes">Play music</button></div>';
    d.querySelector('.xm-ask-no').addEventListener('click', function () { markAsked(); sset(MK, 'off'); pause(); paintMusic(); paintDock(); });
    d.querySelector('.xm-ask-yes').addEventListener('click', function () { markAsked(); sset(MK, null); play(); paintMusic(); paintDock(); });
    document.body.appendChild(d);
    requestAnimationFrame(function () { d.classList.add('in'); });
  }
  var shellOK = true;                                    // set by the page inside the frame
  function musicAllowed() {
    if (!IsatXmas.on() || !document.body) return false;
    if (IsatXmas.shell) return shellOK;
    return screenAllowed();
  }
  function screenAllowed() {
    if (document.body.classList.contains('hub')) return true;
    var app = document.getElementById('app');
    if (!app) return false;
    if (app.querySelector(':scope > .boot')) return true;
    return app.classList.contains('stk') && !app.classList.contains('break-page');
  }
  function track() {
    var el = new Audio(); el.preload = 'auto'; el.setAttribute('playsinline', '');
    var tr = { el: el, g: null, i: -1 };
    if (M.ctx) { try { tr.g = M.ctx.createGain(); tr.g.gain.value = 0; M.ctx.createMediaElementSource(el).connect(tr.g); tr.g.connect(M.master); } catch (e) { tr.g = null; } }
    el.addEventListener('ended', function () { if (M.playing && M.t[M.cur] === tr && !M.crossing) go(M.idx + 1); });   // safety net if the crossfade never ran
    return tr;
  }
  function load(tr, i) { if (tr.i !== i) { tr.i = i; tr.el.src = srcOf(i); } }
  function setup() {
    if (M.t.length) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { try { M.ctx = new AC(); M.master = M.ctx.createGain(); M.master.gain.value = M.vol; M.master.connect(M.ctx.destination); } catch (e) { M.ctx = null; } }
    M.t = [track(), track()];
    load(M.t[0], M.idx);
    var saved = (function () { try { return sessionStorage.getItem(TK) || ''; } catch (e) { return ''; } })().split('|');
    var at = parseFloat(saved[1]);
    if (saved[0] === TRACKS[M.idx].id && isFinite(at) && at > 0) { var el = M.t[0].el; var seek = function () { if (at < (el.duration || 0) - crossOf(M.idx) - 1) el.currentTime = at; }; if (el.readyState >= 1) seek(); else el.addEventListener('loadedmetadata', seek, { once: true }); }
  }
  function ramp(tr, to, secs) {                          // fade one copy's level
    if (tr.g && M.ctx) { var g = tr.g.gain, now = M.ctx.currentTime; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(to, now + secs); return; }
    var el = tr.el, from = el.volume, steps = Math.max(1, Math.round(secs * 20)), i = 0;   // no Web Audio: step the element volume
    clearInterval(tr.fi); tr.fi = setInterval(function () { i++; el.volume = Math.max(0, Math.min(1, (from + (to - from) * i / steps))) * (tr.g ? 1 : M.vol); if (i >= steps) clearInterval(tr.fi); }, 50);
  }
  function tick() {
    var a = M.t[M.cur], b = M.t[1 - M.cur], d = a.el.duration;
    if (!M.playing) return;
    var nowS = Date.now();                              // the position is saved every 2 s (and when the page closes), not every tick
    if (!M.savedAt || nowS - M.savedAt > 2000) { M.savedAt = nowS; savePos(); }
    if (M.crossing || !d) return;
    var X = crossOf(M.idx), nx = (M.idx + 1) % N;
    if (a.el.currentTime >= d - X - 20) load(b, nx);   // fetch the next song a little ahead
    if (a.el.currentTime >= d - X) {
      M.crossing = true;
      load(b, nx); b.el.currentTime = 0; var p = b.el.play(); if (p && p.catch) p.catch(function () { });
      ramp(b, 1, Math.min(FADE_IN, X)); ramp(a, 0, X);
      M.cur = 1 - M.cur; M.idx = nx; sset(IK, TRACKS[nx].id); M.savedAt = 0; paintMusic();
      var tok = M.tok = (M.tok || 0) + 1;
      setTimeout(function () { if (M.tok !== tok) return; a.el.pause(); M.crossing = false; }, X * 1000);
    }
  }
  // next / previous / a pick from the list: a quick fade into the chosen song (and the music turns on if it was off)
  function go(i) {
    i = ((i % N) + N) % N; M.idx = i; sset(IK, TRACKS[i].id);
    try { sessionStorage.removeItem(TK); } catch (e) { }
    if (!M.t.length || !M.playing) {
      if (M.t.length) { M.tok = (M.tok || 0) + 1; M.crossing = false; M.t.forEach(function (tr) { tr.el.pause(); }); M.cur = 0; load(M.t[0], i); M.t[0].el.currentTime = 0; }
      if (!musicWanted()) sset(MK, null);
      markAsked(); play(); paintMusic(); return;
    }
    var a = M.t[M.cur], b = M.t[1 - M.cur];
    var tok = M.tok = (M.tok || 0) + 1; M.crossing = true;
    load(b, i); b.el.currentTime = 0; var p = b.el.play(); if (p && p.catch) p.catch(function () { });
    ramp(b, 1, SWITCH); ramp(a, 0, SWITCH);
    M.cur = 1 - M.cur; M.savedAt = 0; paintMusic();
    setTimeout(function () { if (M.tok !== tok) return; a.el.pause(); M.crossing = false; }, SWITCH * 1000 + 100);
  }
  function play() {
    if (M.playing || !musicWanted() || !musicAllowed() || document.hidden) return;
    if (!asked()) { askMusic(); return; }
    setup();
    if (M.ctx && M.ctx.state === 'suspended') { M.ctx.resume(); }
    var a = M.t[M.cur], p = a.el.play();
    M.playing = true; paintMusic();
    ramp(a, 1, 1.5);
    if (p && p.catch) p.catch(function () { M.playing = false; paintMusic(); });   // blocked until the first tap
    clearInterval(M.iv); M.iv = setInterval(tick, 250);
  }
  function pause() {
    if (!M.playing) return;
    M.playing = false; M.crossing = false; M.tok = (M.tok || 0) + 1; clearInterval(M.iv); paintMusic();
    var both = M.t.slice();
    both.forEach(function (tr) { ramp(tr, 0, .5); });
    setTimeout(function () { if (!M.playing) both.forEach(function (tr) { tr.el.pause(); }); }, 550);
  }
  function setVol(v) {
    M.vol = v; sset(VK, String(v));
    if (M.master && M.ctx) M.master.gain.setTargetAtTime(v, M.ctx.currentTime, .05);
    else M.t.forEach(function (tr) { if (!tr.g) tr.el.volume = v; });
  }
  // the first tap / key press anywhere starts it (browsers block sound before that)
  function onGesture() { if (SH) { try { SH.kick(); } catch (e) { } return; } if (musicWanted() && musicAllowed()) play(); if (M.playing) ['pointerup', 'touchend', 'keydown', 'click'].forEach(function (e) { removeEventListener(e, onGesture, true); }); }
  ['pointerup', 'touchend', 'keydown', 'click'].forEach(function (e) { addEventListener(e, onGesture, true); });

  var NOTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>';
  var BARS = '<span class="xm-eq" aria-hidden="true"><i></i><i></i><i></i></span>';
  var PREV = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 6h2v12H7zM20 6v12l-9-6z"/></svg>';
  var NEXT = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15 6h2v12h-2zM4 6v12l9-6z"/></svg>';
  var MUTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/><path d="M3 3l18 18"/></svg>';
  function placeMusic(x, y) {
    var w = M.ui, s = 46, W2 = innerWidth, H2 = innerHeight;
    x = Math.max(8, Math.min(W2 - s - 8, x)); y = Math.max(8, Math.min(H2 - s - 8, y));
    w.style.left = x + 'px'; w.style.top = y + 'px';
    w.classList.toggle('xm-right', x > W2 / 2); w.classList.toggle('xm-low', y > H2 / 2);
    return { x: x, y: y };
  }
  function savedPlace() {
    var p = null; try { p = JSON.parse(sget(PK) || 'null'); } catch (e) { }
    if (p && isFinite(p.x) && isFinite(p.y)) return { x: p.x * innerWidth, y: p.y * innerHeight };
    return { x: innerWidth - 46 - 16, y: innerHeight - 46 - (innerWidth < 900 || document.body.classList.contains('has-tabbar') ? 96 : 24) };
  }
  function paintMusic() {
    if (!M.ui) return;
    var on = musicWanted();
    var b = M.ui.querySelector('.xm-mbtn');
    b.innerHTML = !on ? MUTE : (M.playing ? BARS : NOTE);
    b.classList.toggle('on', on && M.playing);
    M.ui.querySelector('.xm-msw').setAttribute('aria-checked', String(on));
    var hint = M.ui.querySelector('.xm-mhint');
    hint.textContent = on && !M.playing ? 'Tap anywhere on the page to start it.' : M.ui.classList.contains('docked') ? '' : 'Drag the button to move it.';
    var tk = TRACKS[M.idx];
    M.ui.querySelector('.xm-mnow b').textContent = tk.t;
    M.ui.querySelector('.xm-mnow small').textContent = tk.a || ('Song ' + (M.idx + 1) + ' of ' + N);
    var items = M.ui.querySelectorAll('.xm-mlist button');
    for (var i = 0; i < items.length; i++) { if (i === M.idx) items[i].setAttribute('aria-current', 'true'); else items[i].removeAttribute('aria-current'); }
    paintDock();                                         // the header buttons: this page's and the framed page's
    try { var fw = IsatXmas.frame && IsatXmas.frame.contentWindow; if (fw && fw.IsatXmas && fw.IsatXmas.paintDock) fw.IsatXmas.paintDock(); } catch (e) { }
  }
  function escH(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function buildMusic() {
    var w = document.createElement('div'); w.className = 'xm-music';
    w.innerHTML = '<button type="button" class="xm-mbtn" aria-label="Background music" aria-expanded="false" title="Background music"></button>' +
      '<div class="xm-mpanel" role="dialog" aria-label="Background music" hidden>' +
        '<div class="xm-mrow"><b>Music</b><button type="button" class="xm-msw" role="switch" aria-label="Music on"></button></div>' +
        '<div class="xm-mtrk"><button type="button" class="xm-mskip" data-d="-1" aria-label="Previous song" title="Previous song">' + PREV + '</button>' +
          '<div class="xm-mnow" aria-live="polite"><b></b><small></small></div>' +
          '<button type="button" class="xm-mskip" data-d="1" aria-label="Next song" title="Next song">' + NEXT + '</button></div>' +
        '<ol class="xm-mlist" aria-label="Songs">' + TRACKS.map(function (tk, i) {
          return '<li><button type="button" data-i="' + i + '"><span class="xm-mn">' + (i + 1) + '</span><span class="xm-mt">' + escH(tk.t) + (tk.a ? '<small>' + escH(tk.a) + '</small>' : '') + '</span></button></li>'; }).join('') + '</ol>' +
        '<label class="xm-mvolrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>' +
        '<input type="range" class="xm-mvol" min="0" max="100" step="1" aria-label="Volume"></label>' +
        '<small class="xm-mhint"></small></div>';
    document.body.appendChild(w); M.ui = w;
    var btn = w.querySelector('.xm-mbtn'), panel = w.querySelector('.xm-mpanel'), vol = w.querySelector('.xm-mvol');
    vol.value = Math.round(M.vol * 100);
    [].forEach.call(w.querySelectorAll('.xm-mskip'), function (b) { b.addEventListener('click', function () { go(M.idx + +b.getAttribute('data-d')); }); });
    w.querySelector('.xm-mlist').addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button[data-i]'); if (!b) return;
      var i = +b.getAttribute('data-i');
      if (i === M.idx && M.playing) return;           // already playing: leave it
      go(i);
    });
    vol.addEventListener('input', function () { setVol(vol.value / 100); if (!M.playing && musicWanted()) { markAsked(); play(); } });
    w.querySelector('.xm-msw').addEventListener('click', function () {
      markAsked();
      if (musicWanted()) { sset(MK, 'off'); pause(); } else { sset(MK, null); play(); }
      paintMusic();
    });
    function openPanel(o) { if (!o && !panel.hidden) M.closedAt = Date.now(); panel.hidden = !o; btn.setAttribute('aria-expanded', String(o)); }
    M.open = openPanel;
    // drag to move; a tap without moving opens the panel
    var st = null;
    btn.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      var r = w.getBoundingClientRect(); st = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
      try { btn.setPointerCapture(e.pointerId); } catch (er) { }
    });
    btn.addEventListener('pointermove', function (e) {
      if (!st) return;
      if (!st.moved && Math.abs(e.clientX - st.x) + Math.abs(e.clientY - st.y) < 6) return;
      if (!st.moved) { st.moved = true; openPanel(false); w.classList.add('drag'); }
      placeMusic(e.clientX - st.dx, e.clientY - st.dy);
    });
    function up() {
      if (!st) return;
      var moved = st.moved; st = null; w.classList.remove('drag');
      if (moved) { var r = w.getBoundingClientRect(); sset(PK, JSON.stringify({ x: r.left / innerWidth, y: r.top / innerHeight })); }
      else openPanel(panel.hidden);
    }
    btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', function () { st = null; w.classList.remove('drag'); });
    btn.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel(panel.hidden); } });
    document.addEventListener('pointerdown', function (e) { if (!w.contains(e.target)) openPanel(false); }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') openPanel(false); });
    var p = savedPlace(); placeMusic(p.x, p.y); paintMusic();
  }
  /* ---------------------------------------------------------------- the music button sits in the page header
     (next to Ranks and Messages; js/nav.js keeps the order), not floating over the page. Every page, the host or the one
     in its frame, draws its own header button; a tap opens the host's panel right under it. A page with no header
     (the word games) gets the old floating button. */
  // where the music button goes: the page header, or the top bar of the word games (Word Match: before its sound button,
  // Word Run: at the end, after Pause)
  function headerOf(doc) { return doc.querySelector('#app .top') || doc.querySelector('#app.stk .brandbar') || doc.querySelector('.wm-top .wm-acts') || doc.querySelector('.wr-top'); }
  function paintDock() {
    var b = document.querySelector('.isat-mu'); if (!b) return;
    var st; try { st = (SH || IsatXmas).musicState(); } catch (e) { st = { on: musicWanted(), playing: false }; }
    var k = !st.on ? 'm' : st.playing ? 'p' : 's';
    if (b.getAttribute('data-st') === k) return;         // only touch the page when something changed
    b.setAttribute('data-st', k);
    b.innerHTML = k === 'm' ? MUTE : k === 'p' ? BARS : NOTE;
    b.classList.toggle('on', k === 'p');
    b.setAttribute('aria-label', k === 'p' ? 'Music is playing. Music controls' : 'Background music');
  }
  IsatXmas.paintDock = paintDock;
  var scrollHooked = false;
  function dock() {
    var h = document.body && headerOf(document), b = h && h.querySelector('.isat-mu');
    if (!(IsatXmas.on() && screenAllowed()) || !h) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'isat-mu'; b.setAttribute('aria-haspopup', 'dialog');
      b.addEventListener('click', function () { try { (SH || IsatXmas).musicPanel(b); } catch (e) { } });
      var gref = h.querySelector(':scope > #wmSnd');
      if (gref) h.insertBefore(b, gref); else if (window.IsatNav && IsatNav.place) IsatNav.place(h, b); else h.appendChild(b);
    }
    paintDock();
    if (!scrollHooked) { scrollHooked = true; addEventListener('scroll', function () { try { (SH || IsatXmas).musicClose(); } catch (e) { } }, { passive: true }); }
  }
  function frameDoc() { try { return IsatXmas.frame && IsatXmas.frame.contentDocument; } catch (e) { return null; } }
  function setDocked() {                                 // host only: hide the floating button while a header button is on screen
    if (!M.ui) return;
    var d = IsatXmas.shell ? frameDoc() : document, on = !!(d && d.querySelector('.isat-mu')), was = M.ui.classList.contains('docked');
    if (on === was) return;
    M.ui.classList.toggle('docked', on);
    if (M.open) M.open(false);
    if (!on) { var p = savedPlace(); placeMusic(p.x, p.y); }
    paintMusic();
  }
  IsatXmas.redock = function () { setDocked(); };
  IsatXmas.musicState = function () { return { on: musicWanted(), playing: !!M.playing }; };
  // Word Run's one sound button turns the music on or off with the game's own sounds
  IsatXmas.musicSet = function (on) {
    if (SH) { try { SH.musicSet(on); } catch (e) { } return; }
    markAsked();
    if (on) { sset(MK, null); play(); } else { sset(MK, 'off'); pause(); }
    paintMusic(); paintDock();
  };
  IsatXmas.musicClose = function () { if (M.ui && M.open && M.ui.classList.contains('docked')) M.open(false); };
  IsatXmas.musicPanel = function (anchor) {
    if (!M.ui) buildMusic();
    setDocked();
    var panel = M.ui.querySelector('.xm-mpanel');
    if (!panel.hidden || Date.now() - (M.closedAt || 0) < 400) { M.open(false); return; }   // a second tap on the button closes it
    var r = anchor.getBoundingClientRect();             // the frame fills the window, so its page's coordinates are ours too
    M.ui.hidden = false; M.ui.style.left = r.left + 'px'; M.ui.style.top = r.top + 'px';
    M.ui.classList.toggle('xm-right', r.left + r.width / 2 > innerWidth / 2); M.ui.classList.remove('xm-low');
    M.open(true);
  };
  function music() {
    dock();
    if (SH) { try { SH.frameAllow(IsatXmas.on() && screenAllowed()); SH.frameSync(); SH.redock(); } catch (e) { } return; }
    var ok = musicAllowed();
    if (ok && !M.ui) buildMusic();
    if (M.ui) M.ui.hidden = !ok;
    setDocked();
    if (!ok) dropAsk(); else if (musicWanted() && !asked()) askMusic();
    if (!ok || document.hidden) pause(); else if (musicWanted() && (M.t.length || navigator.userActivation && navigator.userActivation.hasBeenActive)) play();
  }
  IsatXmas.kick = function () { onGesture(); };
  IsatXmas.frameAllow = function (ok) { if (shellOK !== ok) { shellOK = ok; music(); } };
  function frameSync() {
    var f = IsatXmas.frame; if (!f) return;
    try {
      var w = f.contentWindow, h = w.location.href;
      if (h && h !== 'about:blank' && h !== location.href) history.replaceState(history.state, '', h);
      if (w.document.title && w.document.title !== document.title) document.title = w.document.title;
      var th = w.document.documentElement.getAttribute('data-theme');
      if (th && th !== root.getAttribute('data-theme')) { root.setAttribute('data-theme', th); paintMusic(); }
    } catch (e) { }
  }
  IsatXmas.frameSync = frameSync;
  // The next page loads in the frame unseen, over this one; once it has drawn itself (its #isat-ready marker, after its
  // scripts, or the end of parsing) it fades in, and only then does this page hide. So the switch never shows an empty
  // screen, whatever the phone's speed.
  function toShell(href) {
    if (IsatXmas.frame) return;
    var f = document.createElement('iframe'); f.className = 'xm-frame xm-wait'; f.title = document.title || 'isatprep';
    f.setAttribute('allow', 'fullscreen; autoplay; clipboard-write'); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    document.body.appendChild(f); IsatXmas.frame = f;
    f.addEventListener('load', frameSync);
    f.src = href;
    var t0 = Date.now(), shown = false;
    function drawn() {
      try {
        var d = f.contentDocument; if (!d || d.URL === 'about:blank' || !d.body) return false;
        return !!d.getElementById('isat-ready') || d.readyState !== 'loading';
      } catch (e) { return true; }
    }
    function reveal() {
      if (shown) return; shown = true;
      IsatXmas.shell = true;
      try { history.pushState({ xm: 1 }, '', href); } catch (e) { }
      f.classList.remove('xm-wait'); f.removeAttribute('aria-hidden'); f.removeAttribute('tabindex');
      setTimeout(function () { root.classList.add('xm-shell'); apply(); frameSync(); }, 220);
    }
    (function wait() {
      if (shown) return;
      if (drawn() || Date.now() - t0 > 4000) requestAnimationFrame(function () { requestAnimationFrame(reveal); });
      else requestAnimationFrame(wait);
    })();
  }
  // back/forward past the first page change: show that page in the frame
  addEventListener('popstate', function () {
    var f = IsatXmas.frame; if (!f) return;
    try { if (f.contentWindow.location.href !== location.href) f.contentWindow.location.replace(location.href); } catch (e) { }
  });
  addEventListener('blur', function () { if (M.ui && IsatXmas.shell && M.open) M.open(false); });
  // link clicks (after the page's own handlers)
  addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest && e.target.closest('a[href]'); if (!a) return;
    if ((a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    var u; try { u = new URL(a.getAttribute('href'), location.href); } catch (er) { return; }
    if (u.origin !== location.origin) return;
    if (u.pathname === location.pathname && u.search === location.search && u.hash) return;   // a link inside the same page
    var student = PAGES.indexOf(pageOf(u)) >= 0;
    if (SH) { if (!student) { e.preventDefault(); try { top.location.href = u.href; } catch (er) { location.href = u.href; } } return; }
    if (!student || IsatXmas.shell || !(IsatXmas.on() && musicWanted() && M.playing)) return;
    e.preventDefault(); toShell(u.href);
  });
  IsatXmas.music = function () { return { track: TRACKS[M.idx].id, playing: M.playing, crossing: M.crossing, cur: M.cur, vol: M.vol, ctx: M.ctx && M.ctx.state, t: M.t.map(function (tr) { return { at: +tr.el.currentTime.toFixed(1), paused: tr.el.paused, dur: tr.el.duration, src: tr.i >= 0 ? TRACKS[tr.i].id : null, g: tr.g ? +tr.g.gain.value.toFixed(2) : null }; }) }; };   // status, for checking
  IsatXmas.musicSeek = function (secs) { var a = M.t[M.cur]; if (a && a.el.duration) a.el.currentTime = secs < 0 ? a.el.duration + secs : secs; };   // for checking the crossfade
  addEventListener('pagehide', savePos);

  /* ---------------------------------------------------------------- keep it in step with the page */
  function apply() {
    root.classList.toggle('xmas', IsatXmas.on());
    if (!document.body) return;
    snow(); music();
  }
  root.classList.toggle('xmas', IsatXmas.on());
  var queued = false;
  function soon() { if (queued) return; queued = true; setTimeout(function () { queued = false; apply(); }, 40); }
  function start() {
    apply();
    if (window.MutationObserver) {
      new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }
    var t = 0;
    addEventListener('resize', function () { clearTimeout(t); t = setTimeout(size, 150); });
    document.addEventListener('visibilitychange', function () { snow(); music(); });
    addEventListener('resize', function () { if (M.ui) { var r = M.ui.getBoundingClientRect(); placeMusic(r.left, r.top); } });
    addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
