/* isatprep · Word Match. Tap a word, then its meaning (or the other way round). 60 seconds on the clock:
   a right pair adds 2 s, a wrong one takes 3 s off. Streaks raise the multiplier. Words and progress come from
   window.IsatVocab (js/vocab.js): every answer counts toward "learned", missed words are listed at the end. */
(function () {
  'use strict';
  var V = window.IsatVocab, W = (V && V.words) || [];
  var SLOTS = 5, START = 60, MAX_T = 99, PLUS = 2, MINUS = 3, BASE = 100;
  var app = document.getElementById('app');

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function now() { return performance.now(); }
  function applyTheme() { document.documentElement.setAttribute('data-theme', get('isatprep:theme') === 'dark' ? 'dark' : 'light'); }

  // The meaning shown on a card: the first sense, kept short enough for a phone card.
  function short(m) {
    var s = m.split(/;\s*/)[0].trim();
    if (s.length > 64) { var cut = s.lastIndexOf(',', 64); s = cut > 24 ? s.slice(0, cut) : s.slice(0, s.lastIndexOf(' ', 62)) + '…'; }
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /* ------------------------------------------------------------ sound (Web Audio, no files) */
  var SKEY = 'isatprep:vocab:sound', actx = null;
  function soundOn() { return get(SKEY) !== 'off'; }
  function tone(freq, dur, type, vol, when, slide) {
    if (!soundOn()) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      var t = actx.currentTime + (when || 0), o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.08, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { }
  }
  var SFX = {
    tap: function () { tone(660, 0.06, 'triangle', 0.035); },
    right: function (combo) { var f = 523 * Math.pow(1.0595, Math.min(combo, 12) * 2); tone(f, 0.12, 'triangle', 0.08); tone(f * 1.5, 0.16, 'sine', 0.05, 0.07); },
    wrong: function () { tone(180, 0.22, 'sawtooth', 0.05, 0, 110); },
    tick: function () { tone(1200, 0.04, 'square', 0.025); },
    go: function () { tone(784, 0.1, 'triangle', 0.07); tone(1046, 0.18, 'triangle', 0.07, 0.1); },
    count: function () { tone(523, 0.09, 'triangle', 0.06); },
    end: function () { [784, 659, 523].forEach(function (f, k) { tone(f, 0.2, 'triangle', 0.06, k * 0.12); }); },
    best: function () { [523, 659, 784, 1046].forEach(function (f, k) { tone(f, 0.22, 'triangle', 0.07, k * 0.09); }); }
  };
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { } }

  /* ------------------------------------------------------------ word picking */
  var LV = 1, deck = [], used = {};
  function buildDeck() {
    var list = V.byLevel(LV).slice(), review = [], fresh = [], rest = [];
    list.forEach(function (w) {
      var s = V.stat(w.i);
      if (V.shaky(w.i)) review.push(w); else if (!s[0] && !s[3]) fresh.push(w); else if (!V.learned(w.i)) rest.push(w);
      else if (Math.random() < 0.15) rest.push(w);              // learned words come back now and then
    });
    shuffle(review); shuffle(fresh); shuffle(rest);
    // about one review word in four, the rest new words first
    deck = []; var r = 0;
    while (review.length || fresh.length || rest.length) {
      if (review.length && (r++ % 4 === 0 || (!fresh.length && !rest.length))) deck.push(review.shift());
      else deck.push(fresh.shift() || rest.shift() || review.shift());
    }
    if (deck.length < SLOTS * 3) deck = deck.concat(shuffle(list.filter(function (w) { return deck.indexOf(w) < 0; })));
  }
  function nextWord(onBoard) {
    var meanings = onBoard.map(function (w) { return short(w.m).toLowerCase(); });
    for (var k = 0; k < deck.length; k++) {
      var w = deck[k];
      if (onBoard.indexOf(w) >= 0 || used[w.i]) continue;
      if (meanings.indexOf(short(w.m).toLowerCase()) >= 0) continue;    // two cards with the same meaning would be unfair
      deck.splice(k, 1); used[w.i] = 1; return w;
    }
    used = {}; buildDeck(); return deck.shift();                         // ran out: start the deck again
  }

  /* ------------------------------------------------------------ game state */
  var G = null, raf = 0;
  function newGame() {
    V.load(); LV = V.level(); used = {}; buildDeck();
    G = { left: [], right: [], sel: null, score: 0, combo: 0, bestCombo: 0, hits: 0, misses: 0, t: START * 1000, last: 0,
          prev: 0, missed: {}, learnedBefore: 0, paused: false, over: false, lastTick: -1, lastMatch: 0, busy: {} };
    var board = []; for (var k = 0; k < SLOTS; k++) board.push(nextWord(board));
    G.left = board.slice(); G.right = shuffle(board.slice());
    G.learnedBefore = V.byLevel(LV).filter(function (w) { return V.learned(w.i); }).length;
  }
  function mult() { return Math.min(5, 1 + Math.floor(G.combo / 3)); }

  /* ------------------------------------------------------------ screens */
  var LVN = ['', 'Easy', 'Medium', 'Hard'];
  var ICON = {
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    snd: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
    mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>'
  };
  function bar(inGame) {
    return '<header class="wm-top"><a class="wm-ic" href="vocab.html" aria-label="Back to Vocabulary">' + ICON.close + '</a>' +
      (inGame ? '<div class="wm-hud"><div class="wm-score"><span class="cap">Score</span><b class="mono" id="wmScore">0</b></div>' +
        '<div class="wm-mult" id="wmMult" aria-live="polite"><b class="mono">×1</b><span><i></i><i></i><i></i></span></div></div>' : '<span class="wm-brand">Word Match</span>') +
      '<div class="wm-acts">' + (inGame ? '<button class="wm-ic" id="wmPause" aria-label="Pause">' + ICON.pause + '</button>' : '') +
      '<button class="wm-ic" id="wmSnd" aria-label="' + (soundOn() ? 'Sound on' : 'Sound off') + '" aria-pressed="' + soundOn() + '">' + (soundOn() ? ICON.snd : ICON.mute) + '</button></div></header>';
  }
  function renderStart() {
    V.load(); LV = V.level();
    var best = V.best('match');
    app.className = 'wm wm-start';
    app.innerHTML = bar(false) + '<main class="wm-intro">' +
      '<div class="wm-demo" aria-hidden="true"><span class="d1">candid</span><span class="d2">Honest and direct</span><span class="d3">futile</span><span class="d4">Having no useful effect</span><i class="dl"></i></div>' +
      '<h1>Word Match</h1><p>Tap a word, then its meaning. You have <b>60 seconds</b>, and every right pair buys you more time.</p>' +
      '<div class="wm-lv" role="radiogroup" aria-label="Level">' + [1, 2, 3].map(function (l) {
        return '<button role="radio" data-lv="' + l + '" aria-checked="' + (l === LV) + '">' + LVN[l] + '<small>' + fmt(V.byLevel(l).length) + ' words</small></button>';
      }).join('') + '</div>' +
      '<ul class="wm-rules"><li><b>+2 s</b>for a right pair</li><li><b>−3 s</b>for a wrong one</li><li><b>×5</b>multiplier on long streaks</li></ul>' +
      '<button class="wm-go" id="wmGo">' + ICON.play + 'Start</button>' +
      (best ? '<p class="wm-bestline">Your best: <b class="mono">' + fmt(best) + '</b></p>' : '') + '</main>';
  }
  function cardHtml(side, w, k) {
    var txt = side === 'l' ? esc(w.w) : esc(short(w.m));
    return '<button class="wm-c wm-' + side + '" data-side="' + side + '" data-k="' + k + '" data-i="' + w.i + '"><span>' + txt + '</span></button>';
  }
  function renderGame() {
    app.className = 'wm wm-play';
    app.innerHTML = bar(true) +
      '<div class="wm-time"><div class="wm-tbar"><i id="wmTbar"></i></div><b class="mono" id="wmT">60</b></div>' +
      '<main class="wm-board" id="wmBoard"><div class="wm-col" id="wmL">' + G.left.map(function (w, k) { return cardHtml('l', w, k); }).join('') + '</div>' +
      '<div class="wm-col" id="wmR">' + G.right.map(function (w, k) { return cardHtml('r', w, k); }).join('') + '</div></main>' +
      '<div class="wm-fx" id="wmFx" aria-hidden="true"></div>' +
      '<div class="wm-count" id="wmCount" aria-live="assertive"></div>';
  }
  function hud() {
    var s = document.getElementById('wmScore'); if (s) s.textContent = fmt(G.score);
    var m = document.getElementById('wmMult');
    if (m) {
      var x = mult(), step = G.combo % 3;
      m.querySelector('b').textContent = '×' + x;
      m.className = 'wm-mult x' + x;
      [].forEach.call(m.querySelectorAll('i'), function (el, k) { el.className = x >= 5 || k < step ? 'on' : ''; });
    }
  }
  function clock() {
    var sec = Math.max(0, G.t / 1000), el = document.getElementById('wmT'), b = document.getElementById('wmTbar');
    if (el) el.textContent = Math.ceil(sec);
    if (b) { b.style.transform = 'scaleX(' + Math.min(1, sec / START).toFixed(4) + ')'; b.parentNode.parentNode.className = 'wm-time' + (sec <= 10 ? ' low' : ''); }
    var whole = Math.ceil(sec);
    if (whole <= 5 && whole > 0 && whole !== G.lastTick) { G.lastTick = whole; SFX.tick(); }
  }
  function floatText(el, text, cls) {
    var fx = document.getElementById('wmFx'); if (!fx || !el) return;
    var r = el.getBoundingClientRect(), d = document.createElement('span');
    d.className = 'wm-float ' + (cls || ''); d.textContent = text;
    d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.top + r.height / 2) + 'px';
    fx.appendChild(d); setTimeout(function () { d.remove(); }, 900);
  }
  function burst(el) {          // a few sparks from a matched card
    var fx = document.getElementById('wmFx'); if (!fx || !el) return;
    var r = el.getBoundingClientRect();
    for (var k = 0; k < 10; k++) {
      var p = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 40;
      p.className = 'wm-spark'; p.style.left = (r.left + r.width / 2) + 'px'; p.style.top = (r.top + r.height / 2) + 'px';
      p.style.setProperty('--dx', (Math.cos(a) * d).toFixed(1) + 'px'); p.style.setProperty('--dy', (Math.sin(a) * d).toFixed(1) + 'px');
      fx.appendChild(p); (function (n) { setTimeout(function () { n.remove(); }, 650); })(p);
    }
  }

  /* ------------------------------------------------------------ play */
  function card(side, k) { return document.querySelector('.wm-c[data-side="' + side + '"][data-k="' + k + '"]'); }
  function pick(side, k) {
    if (!G || G.over || G.paused || G.busy[side + k]) return;
    var el = card(side, k); if (!el) return;
    if (G.sel && G.sel.side === side) {                   // switch the choice on the same side
      var old = card(G.sel.side, G.sel.k); if (old) old.classList.remove('sel');
      if (G.sel.k === k) { G.sel = null; return; }
      G.sel = { side: side, k: k }; el.classList.add('sel'); SFX.tap(); return;
    }
    if (!G.sel) { G.sel = { side: side, k: k }; el.classList.add('sel'); SFX.tap(); return; }
    // one card from each side: check
    var lk = side === 'l' ? k : G.sel.k, rk = side === 'r' ? k : G.sel.k;
    var lw = G.left[lk], rw = G.right[rk], lel = card('l', lk), rel = card('r', rk);
    var first = card(G.sel.side, G.sel.k); if (first) first.classList.remove('sel');
    G.sel = null;
    if (lw.i === rw.i) good(lw, lk, rk, lel, rel); else bad(lw, rw, lel, rel);
  }
  function good(w, lk, rk, lel, rel) {
    var t = now(), quick = G.lastMatch && t - G.lastMatch < 2500;
    G.lastMatch = t; G.combo++; G.bestCombo = Math.max(G.bestCombo, G.combo); G.hits++;
    var pts = BASE * mult() + (quick ? 50 : 0);
    G.score += pts; G.t = Math.min(MAX_T * 1000, G.t + PLUS * 1000);
    V.record(w.i, true);
    SFX.right(G.combo);
    lel.classList.add('ok'); rel.classList.add('ok');
    burst(rel); floatText(rel, '+' + pts, 'pts'); floatText(document.getElementById('wmT'), '+' + PLUS + 's', 'tplus');
    if (G.combo % 3 === 0 && mult() > 1) floatText(document.getElementById('wmMult'), 'Combo ×' + mult() + '!', 'combo');
    hud();
    G.busy['l' + lk] = G.busy['r' + rk] = 1;
    setTimeout(function () {
      if (!G || G.over) return;
      var board = G.left.filter(function (x) { return x !== w; }), nw = nextWord(board);
      G.left[lk] = nw;
      // the new meaning goes into the freed right slot or swaps with another one, so position never gives the answer away
      G.right[rk] = nw;
      var swap = Math.floor(Math.random() * SLOTS);
      if (swap !== rk && !G.busy['r' + swap] && !(G.sel && G.sel.side === 'r' && (G.sel.k === swap || G.sel.k === rk))) {
        var tmp = G.right[swap]; G.right[swap] = G.right[rk]; G.right[rk] = tmp;
        replace('r', swap, G.right[swap]);
      }
      replace('l', lk, nw); replace('r', rk, G.right[rk]);
      delete G.busy['l' + lk]; delete G.busy['r' + rk];
    }, 380);
  }
  function replace(side, k, w) {
    var el = card(side, k); if (!el) return;
    var tmp = document.createElement('div'); tmp.innerHTML = cardHtml(side, w, k);
    var n = tmp.firstChild; n.classList.add('in'); el.parentNode.replaceChild(n, el);
    setTimeout(function () { n.classList.remove('in'); }, 400);
  }
  function bad(lw, rw, lel, rel) {
    G.combo = 0; G.misses++; G.t = Math.max(0, G.t - MINUS * 1000);
    V.record(lw.i, false); G.missed[lw.i] = 1; G.missed[rw.i] = G.missed[rw.i] || 0;
    SFX.wrong(); buzz(60);
    [lel, rel].forEach(function (el) { el.classList.remove('no'); void el.offsetWidth; el.classList.add('no'); setTimeout(function () { el.classList.remove('no'); }, 450); });
    floatText(document.getElementById('wmT'), '−' + MINUS + 's', 'tminus');
    document.body.classList.remove('wm-hit'); void document.body.offsetWidth; document.body.classList.add('wm-hit');
    hud(); clock();
  }
  // The clock runs on a 100 ms timer (not animation frames, which some browsers stop for pages they think are out of view).
  function tick() {
    if (!G || G.over) { clearInterval(raf); return; }
    var t = now();
    if (!G.paused) {
      G.t -= Math.min(300, t - (G.prev || t)); clock();
      if (G.t <= 0) { G.t = 0; clock(); finish(); return; }
    }
    G.prev = t;
  }
  function countdown() {
    var c = document.getElementById('wmCount'), n = 3;
    document.getElementById('wmBoard').classList.add('wait');
    var step = function () {
      if (!G) return;
      if (n === 0) {
        c.innerHTML = '<span class="go">Go!</span>'; SFX.go();
        document.getElementById('wmBoard').classList.remove('wait');
        setTimeout(function () { c.innerHTML = ''; }, 450);
        G.prev = now(); clearInterval(raf); raf = setInterval(tick, 100); return;
      }
      c.innerHTML = '<span>' + n + '</span>'; SFX.count(); n--; setTimeout(step, 650);
    };
    step();
  }
  function start() { newGame(); renderGame(); hud(); clock(); countdown(); }
  function pause(on) {
    if (!G || G.over) return;
    G.paused = on; G.prev = now();
    var ov = document.getElementById('wmPauseOv');
    if (on && !ov) {
      ov = document.createElement('div'); ov.id = 'wmPauseOv'; ov.className = 'wm-pause';
      ov.innerHTML = '<div><h2>Paused</h2><p>The clock is stopped.</p><button class="wm-go" id="wmResume">' + ICON.play + 'Resume</button><a class="wm-link" href="vocab.html">Quit</a></div>';
      app.appendChild(ov); document.getElementById('wmResume').focus();
    }
    if (!on && ov) ov.remove();
  }

  /* ------------------------------------------------------------ the end */
  function finish() {
    G.over = true; clearInterval(raf);
    V.save();
    var newBest = V.setBest('match', G.score);
    var acc = G.hits + G.misses ? Math.round(G.hits / (G.hits + G.misses) * 100) : 0;
    var nowLearned = V.byLevel(LV).filter(function (w) { return V.learned(w.i); }).length, gained = Math.max(0, nowLearned - G.learnedBefore);
    var missed = Object.keys(G.missed).filter(function (i) { return G.missed[i]; }).map(function (i) { return W[+i]; });
    (newBest && G.score ? SFX.best : SFX.end)();
    app.className = 'wm wm-over';
    app.innerHTML = bar(false) + '<main class="wm-end">' +
      '<div class="cap">' + LVN[LV] + ' words · time’s up</div>' +
      '<div class="wm-big"><b class="mono" id="wmFinal">0</b>' + (newBest && G.score ? '<span class="wm-nb">New best!</span>' : '<span class="wm-pb">Best ' + fmt(V.best('match')) + '</span>') + '</div>' +
      '<div class="wm-stats"><div><b class="mono">' + G.hits + '</b><span>pairs</span></div><div><b class="mono">' + acc + '%</b><span>accuracy</span></div>' +
        '<div><b class="mono">' + G.bestCombo + '</b><span>best streak</span></div><div><b class="mono">' + gained + '</b><span>newly learned</span></div></div>' +
      '<div class="wm-again"><button class="wm-go" id="wmAgain">' + ICON.play + 'Play again</button><a class="wm-link" href="vocab.html">Back to Vocabulary</a></div>' +
      (missed.length ? '<section class="wm-miss"><h2>Words to review <small>' + missed.length + '</small></h2><ul>' + missed.map(function (w) {
        var sv = V.isSaved(w.i);
        return '<li><div><b>' + esc(w.w) + '</b> <i>' + esc(w.p) + '</i><p>' + esc(w.m) + '</p>' + (w.x[0] ? '<q>' + esc(w.x[0]) + '</q>' : '') + '</div>' +
          '<button class="wm-star' + (sv ? ' on' : '') + '" data-star="' + w.i + '" aria-pressed="' + sv + '" aria-label="' + (sv ? 'Remove from saved' : 'Save word') + '">' + ICON.star + '</button></li>';
      }).join('') + '</ul></section>' : (G.hits ? '<p class="wm-clean">No mistakes. Clean run.</p>' : '')) +
      '</main>' + (newBest && G.score ? '<canvas class="wm-confetti" id="wmConf" aria-hidden="true"></canvas>' : '');
    countUp(document.getElementById('wmFinal'), G.score);
    if (newBest && G.score) confetti(document.getElementById('wmConf'));
    var again = document.getElementById('wmAgain'); if (again) again.focus({ preventScroll: true });
  }
  function countUp(el, to) {
    var t0 = now(), d = Math.min(1200, 300 + to / 4);
    (function f() { var p = Math.min(1, (now() - t0) / d), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(Math.round(to * e)); if (p < 1) requestAnimationFrame(f); })();
  }
  function confetti(cv) {
    if (!cv || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.width = innerWidth * dpr, h = cv.height = innerHeight * dpr, x = cv.getContext('2d');
    var cols = ['#2fb37a', '#f2c230', '#e76f51', '#4c8dff', '#141414'], P = [];
    for (var k = 0; k < 140; k++) P.push({ x: w / 2 + (Math.random() - .5) * w * .3, y: h * .32, vx: (Math.random() - .5) * 14 * dpr, vy: (-Math.random() * 13 - 4) * dpr, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3, s: (5 + Math.random() * 6) * dpr, c: cols[k % cols.length] });
    var t0 = now();
    (function f() {
      var el = now() - t0; x.clearRect(0, 0, w, h);
      P.forEach(function (p) { p.vy += .35 * dpr; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.globalAlpha = Math.max(0, 1 - el / 2600); x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); });
      if (el < 2600 && cv.isConnected) requestAnimationFrame(f); else cv.remove();
    })();
  }

  /* ------------------------------------------------------------ events */
  document.addEventListener('click', function (ev) {
    var t = ev.target, b;
    if ((b = t.closest('.wm-c'))) { pick(b.getAttribute('data-side'), +b.getAttribute('data-k')); return; }
    if ((b = t.closest('[data-lv]'))) { LV = +b.getAttribute('data-lv'); V.setLevel(LV); [].forEach.call(document.querySelectorAll('[data-lv]'), function (x) { x.setAttribute('aria-checked', x === b); }); SFX.tap(); return; }
    if (t.closest('#wmGo') || t.closest('#wmAgain')) { start(); return; }
    if (t.closest('#wmPause')) { pause(true); return; }
    if (t.closest('#wmResume')) { pause(false); return; }
    if ((b = t.closest('#wmSnd'))) {
      set(SKEY, soundOn() ? 'off' : 'on');
      b.innerHTML = soundOn() ? ICON.snd : ICON.mute; b.setAttribute('aria-pressed', soundOn()); b.setAttribute('aria-label', soundOn() ? 'Sound on' : 'Sound off');
      return;
    }
    if ((b = t.closest('[data-star]'))) {
      var on = V.toggleSave(+b.getAttribute('data-star'));
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Remove from saved' : 'Save word');
    }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && G && !G.over) pause(!G.paused);
    if ((ev.key === 'Enter' || ev.key === ' ') && app.classList.contains('wm-start') && document.activeElement === document.body) { ev.preventDefault(); start(); }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden && G && !G.over && !G.paused) pause(true); });
  window.addEventListener('beforeunload', function () { if (G && !G.over) V.save(); });

  if (!V || !W.length) { app.innerHTML = '<p class="wm-err">Couldn’t load the words. Check your connection and reload.</p>'; return; }
  (window.IsatGate || function (f) { f(); })(function () { applyTheme(); renderStart(); });
})();
