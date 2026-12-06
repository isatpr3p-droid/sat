/* isatprep · Word Match. Boards of 6 words and 6 meanings. Match them all to clear the board, then a fresh board comes in
   (no single-card refills, so the next word never gives the answer away). The last pair on a board fills itself in and
   scores nothing. 60 seconds on the clock: +1 s per pair, +4 s per cleared board (+2 s more with no mistakes), −3 s per
   mistake. Streaks raise the multiplier. Words and progress come from window.IsatVocab (js/vocab.js). */
(function () {
  'use strict';
  var V = window.IsatVocab, W = (V && V.words) || [];
  var N = 6, START = 60, MAX_T = 99, PAIR_T = 1, CLEAR_T = 4, PERFECT_T = 2, MINUS = 3;
  var BASE = 100, QUICK = 50, CLEAR_PTS = 250, PERFECT_PTS = 250;
  var KEYS_L = ['1', '2', '3', '4', '5', '6'], KEYS_R = ['A', 'B', 'C', 'D', 'E', 'F'];
  var app = document.getElementById('app');

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function now() { return performance.now(); }
  function applyTheme() { document.documentElement.setAttribute('data-theme', get('isatprep:theme') === 'dark' ? 'dark' : 'light'); }
  var POS = { verb: 'v.', noun: 'n.', 'adj.': 'adj.', 'adv.': 'adv.', preposition: 'prep.' };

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
    auto: function () { tone(440, 0.08, 'sine', 0.04); },
    clear: function (perfect) { (perfect ? [659, 784, 988, 1319] : [587, 740, 880]).forEach(function (f, k) { tone(f, 0.16, 'triangle', 0.07, k * 0.07); }); },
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
    if (deck.length < N * 3) deck = deck.concat(shuffle(list.filter(function (w) { return deck.indexOf(w) < 0; })));
  }
  function nextWord(onBoard) {
    var meanings = onBoard.map(function (w) { return short(w.m).toLowerCase(); }), words = onBoard.map(function (w) { return w.w.toLowerCase(); });
    for (var pass = 0; pass < 2; pass++) {
      for (var k = 0; k < deck.length; k++) {
        var w = deck[k];
        if (onBoard.indexOf(w) >= 0 || used[w.i]) continue;
        if (meanings.indexOf(short(w.m).toLowerCase()) >= 0 || words.indexOf(w.w.toLowerCase()) >= 0) continue;  // two cards alike would be unfair
        deck.splice(k, 1); used[w.i] = 1; return w;
      }
      used = {}; buildDeck();                                            // ran out: start the deck again
    }
    return deck.shift();
  }
  function dealBoard() {
    var b = []; for (var k = 0; k < N; k++) b.push(nextWord(b));
    G.left = shuffle(b.slice()); G.right = shuffle(b.slice());
    G.done = {}; G.order = 0; G.boardMiss = 0; G.sel = null; G.boardNo++;
  }

  /* ------------------------------------------------------------ game state */
  var G = null, timer = 0;
  function newGame() {
    V.load(); LV = V.level(); used = {}; buildDeck();
    G = { left: [], right: [], done: {}, order: 0, sel: null, score: 0, combo: 0, bestCombo: 0, hits: 0, misses: 0, t: START * 1000,
          prev: 0, missed: {}, learnedBefore: 0, paused: false, over: false, lock: true, lastTick: -1, lastMatch: 0,
          boardNo: 0, boardMiss: 0, cleared: 0, perfect: 0 };
    dealBoard();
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
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>'
  };
  function dots(l) { return '<span class="vl-dots l' + l + '"><i></i><i></i><i></i></span>'; }
  function bar(inGame) {
    return '<header class="wm-top"><a class="wm-ic" href="vocab.html" aria-label="Back to Vocabulary">' + ICON.close + '</a>' +
      (inGame ? '<div class="wm-hud"><div class="wm-score"><span class="cap">Score</span><b class="mono" id="wmScore">0</b></div>' +
        '<div class="wm-mult" id="wmMult" aria-live="polite"><b class="mono">×1</b><span><i></i><i></i><i></i></span></div></div>'
        : '<span class="wm-brand">Word Match</span>') +
      '<div class="wm-acts">' + (inGame ? '<button class="wm-ic" id="wmPause" aria-label="Pause">' + ICON.pause + '</button>' : '') +
      '<button class="wm-ic" id="wmSnd" aria-label="' + (soundOn() ? 'Sound on' : 'Sound off') + '" aria-pressed="' + soundOn() + '">' + (soundOn() ? ICON.snd : ICON.mute) + '</button></div></header>';
  }
  function renderStart() {
    V.load(); LV = V.level();
    var best = V.best('match');
    app.className = 'wm wm-start';
    // a small still of a board: two pairs done, one word picked
    var demoL = [['candid', 'adj.', 1], ['futile', 'adj.', 0], ['mitigate', 'v.', 0], ['verbose', 'adj.', 2]];
    var demoR = [['Using too many words', 2], ['Honest and direct', 1], ['Having no useful effect', 0], ['To make less severe', 0]];
    app.innerHTML = bar(false) + '<main class="wm-intro">' +
      '<div class="wm-sheet" aria-hidden="true">' +
        '<div class="wm-sheet-h"><span class="cap">Board 01</span><span class="wm-pips">' + [1, 1, 0, 0, 0, 0].map(function (p) { return '<i' + (p ? ' class="on"' : '') + '></i>'; }).join('') + '</span></div>' +
        '<div class="wm-demo"><div>' + demoL.map(function (d, k) {
          return '<span class="wm-c wm-l' + (d[2] ? ' ok' : '') + (k === 1 ? ' sel' : '') + '"><b>' + d[0] + '</b><i class="mono">' + d[1] + '</i><em class="wm-n mono">' + (d[2] || '') + '</em></span>';
        }).join('') + '</div><div>' + demoR.map(function (d) {
          return '<span class="wm-c wm-r' + (d[1] ? ' ok' : '') + '"><span>' + d[0] + '</span><em class="wm-n mono">' + (d[1] || '') + '</em></span>';
        }).join('') + '</div></div></div>' +
      '<h1>Word Match</h1><p>Match all 6 words to their meanings to clear the board. A fresh board comes in only when every pair is done.</p>' +
      '<div class="wm-lv" role="radiogroup" aria-label="Level">' + [1, 2, 3].map(function (l) {
        var all = V.byLevel(l), got = all.filter(function (w) { return V.learned(w.i); }).length;
        return '<button role="radio" data-lv="' + l + '" aria-checked="' + (l === LV) + '"><span class="wm-lv-h">' + dots(l) + LVN[l] + '</span>' +
          '<small class="mono">' + fmt(got) + ' / ' + fmt(all.length) + '</small><span class="wm-lv-bar"><i style="width:' + (all.length ? (got / all.length * 100).toFixed(1) : 0) + '%"></i></span></button>';
      }).join('') + '</div>' +
      '<dl class="wm-rules">' +
        '<div><dt class="mono">60 s</dt><dd>on the clock</dd></div>' +
        '<div><dt class="mono ok">+1 s</dt><dd>right pair</dd></div>' +
        '<div><dt class="mono ok">+4 s</dt><dd>board cleared</dd></div>' +
        '<div><dt class="mono no">−3 s</dt><dd>mistake</dd></div>' +
        '<div><dt class="mono">×5</dt><dd>top streak</dd></div>' +
      '</dl>' +
      '<button class="wm-go" id="wmGo">' + ICON.play + 'Start</button>' +
      '<p class="wm-bestline">' + (best ? 'Your best <b class="mono">' + fmt(best) + '</b>' : 'No best score yet') +
        '<span class="wm-keys"> · keys <kbd>1</kbd>–<kbd>6</kbd> and <kbd>A</kbd>–<kbd>F</kbd></span></p></main>';
  }
  function cardHtml(side, w, k) {
    var d = G.done[w.i], key = side === 'l' ? KEYS_L[k] : KEYS_R[k];
    var inner = side === 'l'
      ? '<b>' + esc(w.w) + '</b><i class="mono">' + esc(POS[w.p] || w.p || '') + '</i>'
      : '<span>' + esc(short(w.m)) + '</span>';
    return '<button class="wm-c wm-' + side + (d ? ' ok' + (d.auto ? ' auto' : '') : '') + '" style="--d:' + k + '" data-side="' + side + '" data-k="' + k + '"' +
      (d ? ' disabled' : '') + '><kbd class="wm-key" aria-hidden="true">' + key + '</kbd>' + inner + '<em class="wm-n mono">' + (d ? d.n : '') + '</em></button>';
  }
  function boardHtml() {
    return '<div class="wm-col" id="wmL">' + G.left.map(function (w, k) { return cardHtml('l', w, k); }).join('') + '</div>' +
      '<div class="wm-col" id="wmR">' + G.right.map(function (w, k) { return cardHtml('r', w, k); }).join('') + '</div>';
  }
  function renderGame() {
    app.className = 'wm wm-play';
    var ticks = ''; for (var s = 10; s < START; s += 10) ticks += '<i style="left:' + (s / START * 100).toFixed(3) + '%"></i>';
    app.innerHTML = bar(true) +
      '<div class="wm-strip"><span class="wm-bno"><span class="cap">Board</span><b class="mono" id="wmBno">01</b></span>' +
        '<span class="wm-pips" id="wmPips" role="img" aria-label="Pairs matched on this board">' + '<i></i>'.repeat(N) + '</span>' +
        '<span class="wm-tnum">' + ICON.clock + '<b class="mono" id="wmT">60</b></span></div>' +
      '<div class="wm-tbar"><i id="wmTbar"></i><span class="wm-ticks">' + ticks + '</span></div>' +
      '<main class="wm-board" id="wmBoard">' + boardHtml() + '</main>' +
      '<footer class="wm-foot mono"><span><b id="wmHits">0</b> pairs</span><span><b id="wmBoards">0</b> boards</span><span><b id="wmMiss">0</b> mistakes</span>' +
        '<span class="wm-lvtag">' + dots(LV) + LVN[LV] + '</span></footer>' +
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
    var p = document.getElementById('wmPips');
    if (p) [].forEach.call(p.children, function (el, k) { el.className = k < G.order ? 'on' : ''; });
    var put = function (id, v) { var e = document.getElementById(id); if (e) e.textContent = v; };
    put('wmBno', pad(G.boardNo)); put('wmHits', G.hits); put('wmBoards', G.cleared); put('wmMiss', G.misses);
  }
  function clock() {
    var sec = Math.max(0, G.t / 1000), el = document.getElementById('wmT'), b = document.getElementById('wmTbar');
    if (el) el.textContent = Math.ceil(sec);
    if (b) b.style.transform = 'scaleX(' + Math.min(1, sec / START).toFixed(4) + ')';
    app.classList.toggle('low', sec <= 10);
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
  function burst(el, n) {          // a few sparks from a matched card
    var fx = document.getElementById('wmFx'); if (!fx || !el) return;
    var r = el.getBoundingClientRect();
    for (var k = 0; k < (n || 10); k++) {
      var p = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 40;
      p.className = 'wm-spark'; p.style.left = (r.left + r.width / 2) + 'px'; p.style.top = (r.top + r.height / 2) + 'px';
      p.style.setProperty('--dx', (Math.cos(a) * d).toFixed(1) + 'px'); p.style.setProperty('--dy', (Math.sin(a) * d).toFixed(1) + 'px');
      fx.appendChild(p); (function (q) { setTimeout(function () { q.remove(); }, 650); })(p);
    }
  }

  /* ------------------------------------------------------------ play */
  function card(side, k) { return document.querySelector('.wm-c[data-side="' + side + '"][data-k="' + k + '"]'); }
  function pick(side, k) {
    if (!G || G.over || G.paused || G.lock) return;
    var w = (side === 'l' ? G.left : G.right)[k]; if (!w || G.done[w.i]) return;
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
    if (lw.i === rw.i) good(lw, lel, rel); else bad(lw, rw, lel, rel);
  }
  function lockPair(w, lel, rel, auto) {
    G.order++; G.done[w.i] = { n: G.order, auto: !!auto };
    [lel, rel].forEach(function (el) {
      if (!el) return;
      el.classList.add('ok', 'pop'); if (auto) el.classList.add('auto');
      el.disabled = true; el.querySelector('.wm-n').textContent = G.order;
      setTimeout(function () { el.classList.remove('pop'); }, 450);
    });
  }
  function good(w, lel, rel) {
    var t = now(), quick = G.lastMatch && t - G.lastMatch < 2500;
    G.lastMatch = t; G.combo++; G.bestCombo = Math.max(G.bestCombo, G.combo); G.hits++;
    var pts = BASE * mult() + (quick ? QUICK : 0);
    G.score += pts; G.t = Math.min(MAX_T * 1000, G.t + PAIR_T * 1000);
    V.record(w.i, true);
    SFX.right(G.combo);
    lockPair(w, lel, rel);
    burst(rel); floatText(rel, '+' + pts, 'pts'); floatText(document.getElementById('wmT'), '+' + PAIR_T + 's', 'tplus');
    if (quick) floatText(lel, 'quick', 'quick');
    if (G.combo % 3 === 0 && mult() > 1) floatText(document.getElementById('wmMult'), 'Streak ×' + mult(), 'combo');
    hud();
    var left = G.left.filter(function (x) { return !G.done[x.i]; });
    if (left.length === 1) {                               // the last pair is forced, so it fills itself in for no points
      G.lock = true;
      setTimeout(function () {
        if (!G || G.over) return;
        var lw = left[0];
        lockPair(lw, card('l', G.left.indexOf(lw)), card('r', G.right.indexOf(lw)), true);
        SFX.auto(); hud();
        setTimeout(boardClear, 420);
      }, 320);
    } else if (!left.length) { G.lock = true; setTimeout(boardClear, 420); }
  }
  function bad(lw, rw, lel, rel) {
    G.combo = 0; G.misses++; G.boardMiss++; G.t = Math.max(0, G.t - MINUS * 1000);
    V.record(lw.i, false); G.missed[lw.i] = 1; G.missed[rw.i] = G.missed[rw.i] || 0;
    SFX.wrong(); buzz(60);
    [lel, rel].forEach(function (el) { el.classList.remove('no'); void el.offsetWidth; el.classList.add('no'); setTimeout(function () { el.classList.remove('no'); }, 450); });
    floatText(document.getElementById('wmT'), '−' + MINUS + 's', 'tminus');
    app.classList.remove('hit'); void app.offsetWidth; app.classList.add('hit');
    hud(); clock();
  }
  function boardClear() {
    if (!G || G.over) return;
    var perfect = !G.boardMiss, pts = CLEAR_PTS + (perfect ? PERFECT_PTS : 0), sec = CLEAR_T + (perfect ? PERFECT_T : 0);
    G.cleared++; if (perfect) G.perfect++;
    G.score += pts; G.t = Math.min(MAX_T * 1000, G.t + sec * 1000);
    SFX.clear(perfect); hud(); clock();
    var board = document.getElementById('wmBoard'), fx = document.getElementById('wmFx');
    var ban = document.createElement('div');
    ban.className = 'wm-banner' + (perfect ? ' perfect' : '');
    ban.innerHTML = '<span class="cap">Board ' + pad(G.boardNo) + '</span><b>' + (perfect ? 'Perfect board' : 'Board clear') + '</b>' +
      '<span class="wm-banner-r mono"><em>+' + pts + '</em><em class="t">+' + sec + 's</em></span>';
    fx.appendChild(ban);
    if (perfect) [].forEach.call(board.querySelectorAll('.wm-r'), function (el) { burst(el, 6); });
    setTimeout(function () { board.classList.add('out'); }, 650);
    setTimeout(function () {
      ban.remove();
      if (!G || G.over) return;
      dealBoard(); board.innerHTML = boardHtml(); board.classList.remove('out'); board.classList.add('in');
      hud();
      setTimeout(function () { board.classList.remove('in'); if (G && !G.over) { G.lock = false; G.prev = now(); } }, 420);
    }, 1050);
  }
  // The clock runs on a 100 ms timer (not animation frames, which some browsers stop for pages they think are out of view).
  // It stands still while a board is being swapped.
  function tick() {
    if (!G || G.over) { clearInterval(timer); return; }
    var t = now();
    if (!G.paused && !G.lock) {
      G.t -= Math.min(300, t - (G.prev || t)); clock();
      if (G.t <= 0) { G.t = 0; clock(); finish(); return; }
    }
    G.prev = t;
  }
  function countdown() {
    var c = document.getElementById('wmCount'), n = 3, board = document.getElementById('wmBoard');
    board.classList.add('wait');
    var step = function () {
      if (!G || G.over) return;
      if (n === 0) {
        c.innerHTML = '<span class="go">Go!</span>'; SFX.go();
        board.classList.remove('wait'); board.classList.add('in');
        setTimeout(function () { c.innerHTML = ''; board.classList.remove('in'); }, 450);
        G.lock = false; G.prev = now(); clearInterval(timer); timer = setInterval(tick, 100); return;
      }
      c.innerHTML = '<span>' + n + '</span>'; SFX.count(); n--; setTimeout(step, 650);
    };
    step();
  }
  function start() { clearInterval(timer); newGame(); renderGame(); hud(); clock(); countdown(); }
  function pause(on) {
    if (!G || G.over) return;
    G.paused = on; G.prev = now();
    var ov = document.getElementById('wmPauseOv');
    if (on && !ov) {
      ov = document.createElement('div'); ov.id = 'wmPauseOv'; ov.className = 'wm-pause';
      ov.innerHTML = '<div><span class="cap">Board ' + pad(G.boardNo) + ' · ' + Math.ceil(G.t / 1000) + ' s left</span><h2>Paused</h2><p>The clock is stopped and the board is hidden.</p>' +
        '<button class="wm-go" id="wmResume">' + ICON.play + 'Resume</button><a class="wm-link" href="vocab.html">Quit</a></div>';
      app.appendChild(ov); document.getElementById('wmResume').focus();
    }
    if (!on && ov) ov.remove();
  }

  /* ------------------------------------------------------------ the end */
  function finish() {
    G.over = true; clearInterval(timer);
    V.save();
    var newBest = V.setBest('match', G.score);
    var acc = G.hits + G.misses ? Math.round(G.hits / (G.hits + G.misses) * 100) : 0;
    var nowLearned = V.byLevel(LV).filter(function (w) { return V.learned(w.i); }).length, gained = Math.max(0, nowLearned - G.learnedBefore);
    var missed = Object.keys(G.missed).filter(function (i) { return G.missed[i]; }).map(function (i) { return W[+i]; });
    var nb = newBest && G.score;
    (nb ? SFX.best : SFX.end)();
    app.className = 'wm wm-over';
    app.innerHTML = bar(false) + '<main class="wm-end">' +
      '<div class="wm-card">' +
        '<div class="cap wm-end-h">' + dots(LV) + LVN[LV] + ' words · time’s up</div>' +
        '<div class="wm-big"><b class="mono" id="wmFinal">0</b>' + (nb ? '<span class="wm-nb">New best!</span>' : '<span class="wm-pb mono">Best ' + fmt(V.best('match')) + '</span>') + '</div>' +
        '<div class="wm-stats">' +
          '<div><b class="mono">' + G.cleared + '</b><span>boards cleared</span></div>' +
          '<div><b class="mono">' + G.perfect + '</b><span>perfect boards</span></div>' +
          '<div><b class="mono">' + G.hits + '</b><span>pairs</span></div>' +
          '<div><b class="mono">' + acc + '%</b><span>accuracy</span></div>' +
          '<div><b class="mono">' + G.bestCombo + '</b><span>best streak</span></div>' +
          '<div><b class="mono">' + gained + '</b><span>newly learned</span></div>' +
        '</div>' +
        '<div class="wm-again"><button class="wm-go" id="wmAgain">' + ICON.play + 'Play again</button><a class="wm-link" href="vocab.html">Back to Vocabulary</a></div>' +
      '</div>' +
      (missed.length ? '<section class="wm-miss"><h2>Words to review <small class="mono">' + missed.length + '</small></h2><ul>' + missed.map(function (w) {
        var sv = V.isSaved(w.i);
        return '<li><div><b>' + esc(w.w) + '</b> <i>' + esc(w.p) + '</i><p>' + esc(w.m) + '</p>' + (w.x[0] ? '<q>' + esc(w.x[0]) + '</q>' : '') + '</div>' +
          '<button class="wm-star' + (sv ? ' on' : '') + '" data-star="' + w.i + '" aria-pressed="' + sv + '" aria-label="' + (sv ? 'Remove from saved' : 'Save word') + '">' + ICON.star + '</button></li>';
      }).join('') + '</ul></section>' : (G.hits ? '<p class="wm-clean">' + ICON.check + 'No mistakes. Clean run.</p>' : '')) +
      '</main>' + (nb ? '<canvas class="wm-confetti" id="wmConf" aria-hidden="true"></canvas>' : '');
    countUp(document.getElementById('wmFinal'), G.score);
    if (nb) confetti(document.getElementById('wmConf'));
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
    if ((b = t.closest('button.wm-c'))) { pick(b.getAttribute('data-side'), +b.getAttribute('data-k')); return; }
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
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === 'Escape' && G && !G.over) { pause(!G.paused); return; }
    if (G && !G.over && !G.paused && ev.key.length === 1) {
      var k = KEYS_L.indexOf(ev.key), r = KEYS_R.indexOf(ev.key.toUpperCase());
      if (k >= 0) { ev.preventDefault(); pick('l', k); return; }
      if (r >= 0) { ev.preventDefault(); pick('r', r); return; }
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && app.classList.contains('wm-start') && document.activeElement === document.body) { ev.preventDefault(); start(); }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden && G && !G.over && !G.paused) pause(true); });
  window.addEventListener('beforeunload', function () { if (G && !G.over) V.save(); });

  if (!V || !W.length) { app.innerHTML = '<p class="wm-err">Couldn’t load the words. Check your connection and reload.</p>'; return; }
  (window.IsatGate || function (f) { f(); })(function () { applyTheme(); renderStart(); });
})();
