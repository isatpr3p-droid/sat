/* isatprep · Shorts: a full-screen feed you swipe up through. Four kinds of card:
     q  a quick question: tap an answer and the explanation slides up right away
     w  "Watch the solution": a question with its solution playing as steps (js/solve.js), about 20 seconds
     v  a vocab word: pick its meaning
     l  a short lesson video for a skill you miss (js/lesson.js), only once lessons are approved
     y  "Watch, then try": a short YouTube video the site owner approved (js/clips-data.js) with one of our questions on
        the same skill right under it. On a phone the video shrinks into the corner while you scroll down to answer; on a
        computer they sit side by side. The video loads only after a tap, in YouTube's privacy-enhanced player.
   The feed leans toward the skills you miss and mixes in your mistake deck. Long-press a card (or tap ⋯) to see less of
   that skill or kind. Cards are made three at a time. Answers go into the same Practice record (js/practice.js passes
   its API in), so they count for the report, the mistake deck and the day's streak.
   Math question cards carry the Desmos calculator (Practice's own, through the API): a sheet over the lower half of a
   phone, a panel on the right of a computer. Each card keeps its own graph. Plain ES5. */
(function () {
  'use strict';
  var A = null, root = null, feed = null, io = null, cards = [], made = 0, active = -1, sec = 'mix', pools = {}, bySk = {};
  var seen = {}, pressT = null, pushed = false, vocabAsked = false, lastSpecial = -1;
  var calcBox = null, calcCard = null, calcPre = null, D = null;
  var LETTERS = 'ABCD';
  var ICO = {
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg>',
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    bad: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 14l6-6 6 6"/></svg>',
    calc: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="2.5" width="15" height="19" rx="2.5" class="o"/><rect x="7.5" y="5.5" width="9" height="4" rx="1"/><circle cx="8.5" cy="13" r="1.1"/><circle cx="12" cy="13" r="1.1"/><circle cx="15.5" cy="13" r="1.1"/><circle cx="8.5" cy="17" r="1.1"/><circle cx="12" cy="17" r="1.1"/><circle cx="15.5" cy="17" r="1.1"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10l6 6 6-6"/></svg>',
    big: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4.5h5.5V10M10 19.5H4.5V14M19.5 4.5l-6 6M4.5 19.5l6-6"/></svg>'
  };

  function esc(s) { return A.esc(s); }
  function $(sel, el) { return (el || root).querySelector(sel); }
  function plainLen(h) { return String(h || '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/\\\(|\\\)/g, '').length; }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pick(list) { return list[rnd(list.length)]; }

  /* ------------------------------------------------------------------ today's counter and "show less" */
  function sh() {
    var P = A.P(), t = A.tday();
    if (!P.sh || typeof P.sh !== 'object') P.sh = { d: t, n: 0, ok: 0, less: {} };
    if (P.sh.d !== t) { P.sh.d = t; P.sh.n = 0; P.sh.ok = 0; }
    if (!P.sh.less) P.sh.less = {};
    return P.sh;
  }
  function paintCount() {
    var s = sh(), el = $('.sh-count'); if (!el) return;
    el.innerHTML = '<span><b>' + s.n + '</b> answered</span><span>' + (s.n ? '<b>' + Math.round(s.ok / s.n * 100) + '%</b> right' : 'today') + '</span>';
  }
  function less(key) { return !!sh().less[key]; }

  /* ------------------------------------------------------------------ question pools */
  // Questions that fit on a phone screen: multiple choice with an explanation, short passages, no tables.
  function fits(q, s) {
    if (!q || q.t !== 'mcq' || !q.x || !q.c || q.c.length !== 4) return false;
    var body = (q.p || '') + q.q, n = plainLen(q.p) + plainLen(q.q) + q.c.reduce(function (t, c) { return t + plainLen(c); }, 0);
    if (/<table/i.test(body)) return false;
    return s === 'rw' ? n <= 820 && !/<svg|<img/i.test(body) : n <= 720;
  }
  function pool(s) {
    if (pools[s]) return pools[s];
    var L = A.qs(s).filter(function (q) { return fits(q, s); }), by = {};
    L.forEach(function (q) { (by[q.sk] = by[q.sk] || []).push(q); });
    bySk[s] = by; pools[s] = L;
    return L;
  }
  function secs() { return sec === 'mix' ? ['rw', 'math'] : [sec]; }
  // Skill weights: skills you miss come up more; "show less" turns one down to a quarter.
  function skillPick(s) {
    var by = bySk[s] || {}, rows = A.skillTable(s), W = [], tot = 0;
    rows.forEach(function (r) {
      if (!by[r.sk] || !by[r.sk].length) return;
      var miss = r.done >= 3 ? 1 - r.ok / r.done : 0.35, w = (0.6 + miss * 2.4) * (less('sk:' + r.sk) ? 0.25 : 1);
      W.push({ sk: r.sk, w: w }); tot += w;
    });
    var x = Math.random() * tot;
    for (var i = 0; i < W.length; i++) { x -= W[i].w; if (x <= 0) return W[i].sk; }
    return W.length ? W[W.length - 1].sk : null;
  }
  function freshQ(s, sk) {
    pool(s);
    var L = (bySk[s] || {})[sk] || [];
    var open = L.filter(function (q) { return !seen[s + ':' + q.n]; });
    if (!open.length) return null;
    var untried = open.filter(function (q) { return !A.status(s, q.n); });
    var wrong = open.filter(function (q) { var st = A.status(s, q.n); return st === 'bad' || st === 'to'; });
    var r = Math.random();
    return pick(r < 0.72 && untried.length ? untried : r < 0.9 && wrong.length ? wrong : open);
  }
  function pickQ() {
    var S = secs();
    // the mistake deck first: about every other question while cards are due
    if (Math.random() < 0.5) {
      var due = [];
      S.forEach(function (s) {
        A.dueKeys(s).forEach(function (k) { var n = +k.split(':')[1], q = A.qAt(s, n); if (q && fits(q, s) && !seen[s + ':' + n]) due.push({ s: s, q: q }); });
      });
      if (due.length) { var d = pick(due); return { k: 'q', s: d.s, q: d.q, sk: d.q.sk, deck: true }; }
    }
    for (var tries = 0; tries < 6; tries++) {
      var s = pick(S); if (!pool(s).length) continue;
      var sk = skillPick(s), q = sk && freshQ(s, sk);
      if (q) return { k: 'q', s: s, q: q, sk: q.sk };
    }
    var all = [];
    S.forEach(function (s) { pool(s).forEach(function (q) { if (!seen[s + ':' + q.n]) all.push({ s: s, q: q }); }); });
    if (!all.length) { seen = {}; return null; }
    var a = pick(all); return { k: 'q', s: a.s, q: a.q, sk: a.q.sk };
  }
  // A question to watch solved: one you missed before, or one from a skill you miss; it needs a few real steps.
  function pickW() {
    if (!window.IsatSolve) return null;
    var S = secs(), P = A.P(), cand = [];
    S.forEach(function (s) {
      Object.keys(P.at).forEach(function (k) {
        if (k.indexOf(s + ':') !== 0) return;
        var r = P.at[k]; if (r.s !== 'bad' && r.s !== 'okr' && r.s !== 'to') return;
        var q = A.qAt(s, +k.split(':')[1]); if (q && fits(q, s) && !seen['w' + s + ':' + q.n]) cand.push({ s: s, q: q });
      });
    });
    for (var i = 0; i < 8 && !cand.length; i++) {
      var s = S.length > 1 && Math.random() < 0.65 ? 'math' : pick(S), sk = pool(s).length && skillPick(s), q = sk && freshQ(s, sk);
      if (q) cand.push({ s: s, q: q });
    }
    for (var j = 0; j < cand.length; j++) {
      var c = pick(cand), st = IsatSolve.steps(c.q.x, { sec: c.s });
      if (st.list.length >= 2 && st.ans) return { k: 'w', s: c.s, q: c.q, sk: c.q.sk };
    }
    return null;
  }
  function pickV() {
    var V = window.VOCAB; if (!V || !V.length) return null;
    var hard = Math.random() < 0.7;      // mostly level 2–3 words; level 1 is the easy third of the list
    for (var t = 0; t < 30; t++) {
      var w = pick(V); if (!w || !w.m || seen['v' + w.w] || (hard && w.l < 2)) continue;
      var others = [], tries = 0;
      while (others.length < 3 && tries++ < 80) { var o = pick(V); if (o && o.m && o.w !== w.w && o.p === w.p && others.indexOf(o.m) < 0 && o.m !== w.m) others.push(o.m); }
      if (others.length < 3) continue;
      var ch = others.concat([w.m]).sort(function () { return Math.random() - 0.5; });
      return { k: 'v', w: w, ch: ch, key: LETTERS.charAt(ch.indexOf(w.m)) };
    }
    return null;
  }
  function pickL() {
    var L = window.IsatLessons; if (!L || !L.any()) return null;
    var S = secs(), best = null;
    S.forEach(function (s) {
      A.skillTable(s).forEach(function (r) {
        if (!L.live(r.sk).length || seen['l' + r.sk] || less('sk:' + r.sk)) return;
        var miss = r.done >= 3 ? 1 - r.ok / r.done : 0.3, w = miss + Math.random() * 0.25;
        if (!best || w > best.w) best = { w: w, s: s, sk: r.sk };
      });
    });
    return best ? { k: 'l', s: best.s, sk: best.sk, v: L.live(best.sk) } : null;
  }
  // A short video and a question on its skill. Skills you miss come first, and videos you haven't watched before the ones
  // you have. A video YouTube no longer plays (js/lesson.js keeps that answer for a day) is skipped.
  function missRate(s, sk) { var r = A.skillTable(s).filter(function (x) { return x.sk === sk; })[0]; return r && r.done >= 3 ? 1 - r.ok / r.done : 0.3; }
  function pickY() {
    var C = (window.ISAT_CLIPS && window.ISAT_CLIPS.clips) || [], LS = window.IsatLessons; if (!C.length || !LS) return null;
    var S = secs(), cw = A.P().cw || {}, list = [];
    C.forEach(function (v) {
      var s = LS.sec(v.sk);
      if (S.indexOf(s) < 0 || seen['y' + v.id] || less('sk:' + v.sk) || LS.cached(v.id) === 'dead') return;
      list.push({ w: missRate(s, v.sk) + Math.random() * 0.35 - (cw[v.id] ? 0.6 : 0), v: v, s: s });
    });
    list.sort(function (a, b) { return b.w - a.w; });
    for (var i = 0; i < list.length && i < 6; i++) {
      var q = freshQ(list[i].s, list[i].v.sk);
      if (q) { LS.check(list[i].v.id, function () { }); return { k: 'y', s: list[i].s, sk: list[i].v.sk, q: q, v: list[i].v }; }
    }
    return null;
  }
  // Every fifth card is something else: a solution to watch, a word or a lesson, in turn. "Show less" skips a kind
  // three times out of four.
  var SPECIAL = ['w', 'v', 'l'], spi = 0;
  function nextCard() {
    // a video comes third, then every seventh card ("show less" skips them three times out of four)
    if ((made + 1) % 7 === 3 && !(less('kind:y') && Math.random() < 0.75)) { var y = pickY(); if (y) return y; }
    if ((made + 1) % 5 === 0) {
      for (var i = 0; i < SPECIAL.length; i++) {
        var k = SPECIAL[(spi + i) % SPECIAL.length];
        if (less('kind:' + k) && Math.random() < 0.75) continue;
        var c = k === 'w' ? pickW() : k === 'v' ? pickV() : pickL();
        if (c) { spi = (spi + i + 1) % SPECIAL.length; return c; }
      }
    }
    return pickQ();
  }

  /* ------------------------------------------------------------------ cards */
  var KIND = { w: 'Watch the solution', v: 'Word', l: 'Lesson', y: ICO.play + 'Watch, then try' };
  function head(c) {
    var lab = c.k === 'q' ? (c.deck ? 'From your mistake deck' : A.SEC[c.s].name) : KIND[c.k];
    return '<div class="sh-tags"><span class="sh-kind' + (c.deck ? ' deck' : '') + '">' + lab + '</span>' +
      (c.sk ? '<span class="sh-sk">' + esc(c.sk) + '</span>' : c.k === 'v' ? '<span class="sh-sk">' + esc(c.w.p || '') + '</span>' : '') +
      (isMath(c) ? '<button type="button" class="sh-cbtn" data-sh="calc" aria-expanded="false" aria-controls="sh-calc">' + ICO.calc + '<span>Desmos</span></button>' : '') +
      '<button type="button" class="sh-more" data-sh="less" aria-label="Show less like this">' + ICO.more + '</button></div>';
  }
  function choiceHTML(list) {
    return '<div class="sh-ch" role="group" aria-label="Answer choices">' + list.map(function (t, i) {
      var L = LETTERS.charAt(i);
      return '<button type="button" class="sh-c" data-sh="ans" data-l="' + L + '"><i>' + L + '</i><span>' + t + '</span></button>';
    }).join('') + '</div>';
  }
  function cardHTML(c) {
    if (c.k === 'q') {
      var q = c.q;
      return head(c) + '<div class="sh-body">' + (q.p ? '<div class="sh-pass">' + q.p + '</div>' : '') + '<div class="sh-stem">' + q.q + '</div>' +
        choiceHTML(q.c) + '<div class="sh-res" hidden></div></div>';
    }
    if (c.k === 'w') {
      var w = c.q;
      return head(c) + '<div class="sh-body sh-wbody">' + (w.p ? '<div class="sh-pass clip">' + w.p + '</div>' : '') + '<div class="sh-stem small">' + w.q + '</div>' +
        '<div class="sh-player"></div><button type="button" class="sh-link" data-sh="tryq">Try one like this</button></div>';
    }
    if (c.k === 'y') {
      var yq = c.q;
      return head(c) + '<div class="sh-body sh-ybody"><div class="sh-yv"><div class="sh-ybox">' + clipThumb(c.v) + '</div>' +
        '<button type="button" class="sh-ybig" data-sh="ybig" aria-label="Make the video big again">' + ICO.big + '</button></div>' +
        '<div class="sh-yq"><h2 class="sh-ytitle">' + esc(c.v.t) + '</h2><p class="sh-yhint">' + ICO.down + 'The question is right below the video</p>' +
        (yq.p ? '<div class="sh-pass">' + yq.p + '</div>' : '') + '<div class="sh-stem">' + yq.q + '</div>' + choiceHTML(yq.c) + '<div class="sh-res" hidden></div></div></div>';
    }
    if (c.k === 'v') {
      return head(c) + '<div class="sh-body sh-vbody"><p class="sh-vq">What does it mean?</p><h2 class="sh-word">' + esc(c.w.w) + '</h2>' +
        choiceHTML(c.ch.map(esc)) + '<div class="sh-res" hidden></div></div>';
    }
    var L = window.IsatLessons, v = c.v[0], m = L.minutes(c.v);
    return head(c) + '<div class="sh-body sh-lbody"><h2 class="sh-ltitle">' + esc(c.sk) + '</h2><p class="sh-lsub">' + (c.v.length === 1 ? 'A short video' : c.v.length + ' short videos') + (m ? ', ' + m + ' min' : '') + '</p>' +
      '<div class="sh-lv">' + L.thumbHTML(v, 'lesson video') + '</div>' +
      (c.v.length > 1 ? '<div class="sh-lmore">' + c.v.map(function (x, i) { return '<button type="button" class="sh-link" data-sh="lnext" data-i="' + i + '" aria-pressed="' + (i === 0) + '">' + ICO.play + ' Video ' + (i + 1) + (x.m ? ' · ' + x.m + ' min' : '') + '</button>'; }).join('') + '</div>' : '') +
      '<button type="button" class="sh-go" data-sh="drill">Practice ' + esc(c.sk) + '</button></div>';
  }
  function clipThumb(v) {
    return '<button type="button" class="sh-ythumb" data-sh="yplay" aria-label="Play the video: ' + esc(v.t) + '"><img src="' + IsatLessons.thumb(v.id) + '" alt="" loading="lazy" decoding="async">' +
      '<span class="sh-yplay" aria-hidden="true">' + ICO.play + '</span></button>';
  }
  // The tap that plays it: YouTube's privacy-enhanced player, looping like a short, and marked watched on this account.
  function playClip(c) {
    var box = $('.sh-ybox', c.el); if (!box || box.querySelector('iframe')) return;
    var f = IsatLessons.frame(c.v.id);
    f.src += '&enablejsapi=1&loop=1&playlist=' + encodeURIComponent(c.v.id); f.title = 'Video: ' + c.v.t;
    box.innerHTML = ''; box.appendChild(f);
    var P = A.P(); P.cw = P.cw || {}; P.cw[c.v.id] = A.tday(); P.sync.dirty = true; A.save();
  }
  function pauseClip(c) {
    var f = c.el && c.el.querySelector('.sh-ybox iframe');
    if (f && f.contentWindow) try { f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*'); } catch (e) { }
  }
  // On a phone the video and the question are one column: once the video has mostly scrolled away, it moves to the top
  // corner and keeps playing there.
  function clipScroll(c) {
    var body = $('.sh-body', c.el), v = $('.sh-yv', c.el); if (!body || !v) return;
    body.addEventListener('scroll', function () {
      var mini = body.scrollTop > v.offsetHeight * 0.8 && getComputedStyle(body).flexDirection !== 'row';
      if (mini !== !!c.mini) { c.mini = mini; c.el.classList.toggle('ymini', mini); }
    }, { passive: true });
  }
  function addCards(n) {
    for (var i = 0; i < n; i++) {
      var c = nextCard(); if (!c) break;
      made++;
      if (c.q) seen[(c.k === 'w' ? 'w' : '') + c.s + ':' + c.q.n] = 1;
      if (c.k === 'v') seen['v' + c.w.w] = 1;
      if (c.k === 'l') seen['l' + c.sk] = 1;
      if (c.k === 'y') seen['y' + c.v.id] = 1;
      if (c.k === 'q' && c.deck) {      // a card from the deck opens as a fresh question
        var r = A.rec(c.s, c.q.n, true);
        if (r.rev || r.tout) { r.rev = false; r.gave = false; r.showX = false; r.tout = false; r.wr = []; r.last = ''; r.a = null; r.x = {}; r.rl = null; }
      }
      var el = document.createElement('article');
      el.className = 'sh-card sh-' + c.k; el.setAttribute('data-i', cards.length);
      el.setAttribute('aria-roledescription', 'card');
      el.innerHTML = '<div class="sh-in">' + cardHTML(c) + '</div>';
      c.el = el; cards.push(c);
      feed.insertBefore(el, $('.sh-end', feed));
      A.renderMath(el);
      if (c.k === 'y') clipScroll(c);
      io.observe(el);
    }
    if (!cards.length) feed.insertBefore(emptyCard(), $('.sh-end', feed));
  }
  function emptyCard() {
    var el = document.createElement('article'); el.className = 'sh-card sh-empty';
    el.innerHTML = '<div class="sh-in"><div class="sh-body"><h2 class="sh-ltitle">Nothing to show here yet</h2><p class="sh-lsub">Try another section, or practice for a while and come back.</p></div></div>';
    return el;
  }

  /* ------------------------------------------------------------------ answering */
  function answerQ(c, L) {
    if (c.done) return;
    c.done = true;
    var P = A.P(), s = c.s, q = c.q, r = A.rec(s, q.n, true), ok = A.isRight(s, q, L), t = Date.now();
    r.ms = (r.ms || 0) + Math.min(t - (c.t0 || t), 10 * 60000); P.sessionMs = (P.sessionMs || 0) + Math.min(t - (c.t0 || t), 10 * 60000);
    r.a = L; r.tries = (r.tries || 0) + 1; r.m = 'untimed'; r.when = t; r.rev = true; r.x = {};
    if (ok) {
      if (r.s !== 'ok' && r.s !== 'okr') r.s = (r.wrongOnce || r.tout) ? 'okr' : 'ok';
      if (r.first == null) r.first = 'ok';
      r.last = 'ok'; r.gave = false; r.wr = []; P.streak = (P.streak || 0) + 1; if (P.streak > (P.best || 0)) P.best = P.streak;
    } else {
      r.wrongOnce = true; if (r.first == null) r.first = 'bad';
      if (r.s !== 'ok' && r.s !== 'okr' && r.s !== 'to') r.s = 'bad';
      r.last = 'bad'; r.wr = [L]; r.gave = true; r.showX = true; P.streak = 0;
    }
    A.deckAfter(r, ok);
    if (window.IsatNav && IsatNav.act) IsatNav.act('q', 1, ok ? 1 : 0, 0, q.sk);      // counts toward the day's streak (10 a day) and the week's skills
    var S = sh(); S.n++; if (ok) S.ok++;
    P.sync.dirty = true; A.save(); A.maybeSync();
    markChoices(c, L, ok ? L : String(A.keyText(s, q)));
    var res = $('.sh-res', c.el);
    res.innerHTML = '<div class="sh-verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? ICO.ok : ICO.bad) + '<b>' + (ok ? (P.streak > 2 ? P.streak + ' in a row!' : 'Correct!') : 'The answer is ' + esc(A.keyText(s, q))) + '</b>' +
      (window.IsatSolve ? IsatSolve.btn(q.x, { sec: s, steps: q.steps, choices: q.c, title: q.sk }) : '') + '</div>' +
      '<div class="sh-exp' + (plainLen(q.x) > 650 ? ' fold' : '') + '">' + q.x + '</div>' + (plainLen(q.x) > 650 ? '<button type="button" class="sh-link sh-unfold" data-sh="unfold">Read the whole explanation</button>' : '') + nextHint();
    res.hidden = false; A.renderMath(res);
    reveal(c, res);
    paintCount();
  }
  function answerV(c, L) {
    if (c.done) return;
    c.done = true;
    var ok = L === c.key, S = sh(); S.n++; if (ok) S.ok++; A.save();
    markChoices(c, L, c.key);
    var w = c.w, ex = (w.x || [])[0] || '';
    var hl = ex ? esc(ex).replace(new RegExp('\\b(' + w.w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\w*)', 'i'), '<b>$1</b>') : '';
    var res = $('.sh-res', c.el);
    res.innerHTML = '<div class="sh-verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? ICO.ok : ICO.bad) + '<b>' + (ok ? 'Correct!' : 'It means: ' + esc(w.m)) + '</b></div>' +
      (hl ? '<p class="sh-ex">“' + hl + '”</p>' : '') + ((w.a || []).length ? '<p class="sh-ant">Opposite: ' + esc(w.a.slice(0, 2).join(', ')) + '</p>' : '') + nextHint();
    res.hidden = false;
    reveal(c, res);
    paintCount();
  }
  function markChoices(c, mine, key) {
    Array.prototype.forEach.call(c.el.querySelectorAll('.sh-c'), function (b) {
      var L = b.getAttribute('data-l');
      b.disabled = true;
      if (L === key) b.classList.add('key'); else if (L === mine) b.classList.add('bad'); else b.classList.add('dim');
    });
  }
  function nextHint() { return '<button type="button" class="sh-next" data-sh="next">' + ICO.up + '<span>Next</span></button>'; }
  function reveal(c, res) {
    var body = $('.sh-body', c.el);
    requestAnimationFrame(function () {
      res.classList.add('in');
      var top = res.offsetTop - body.offsetTop - 120;
      if (top > body.scrollTop) body.scrollTo ? body.scrollTo({ top: top, behavior: 'smooth' }) : (body.scrollTop = top);
    });
  }

  /* ------------------------------------------------------------------ Desmos on math questions */
  function isMath(c) { return !!c && (c.k === 'q' || c.k === 'y') && c.s === 'math'; }
  function calcWanted() { var v = sh().calc; return v == null ? matchMedia('(min-width: 900px)').matches : !!v; }
  // Show the calculator for the active card (or hide it), and give each card its own graph.
  function syncCalc() {
    if (!root) return;
    var c = cards[active], on = isMath(c) && calcWanted();
    root.classList.toggle('calc-on', on);
    Array.prototype.forEach.call(root.querySelectorAll('[data-sh="calc"]'), function (b) { b.setAttribute('aria-expanded', on); });
    if (calcCard && calcCard !== c && D && D.calc) { try { calcCard.cs = D.calc.getState(); } catch (e) { } calcCard = null; }
    if (!on) { if (calcBox) calcBox.hidden = true; return; }
    if (!calcBox) {
      calcBox = document.createElement('aside'); calcBox.className = 'sh-calc'; calcBox.id = 'sh-calc'; calcBox.setAttribute('aria-label', 'Desmos graphing calculator');
      calcBox.innerHTML = '<div class="sh-calc-h"><b>' + ICO.calc + 'Desmos</b><button type="button" class="sh-x" data-sh="calc" aria-label="Close the calculator">' + ICO.x + '</button></div><div class="sh-calc-b"><p class="sh-calc-w">Loading the calculator…</p></div>';
      root.appendChild(calcBox);
      var fit = function () { setTimeout(function () { if (D && D.calc) try { D.calc.resize(); } catch (e) { } }, 40); };
      calcBox.addEventListener('focusin', fit); calcBox.addEventListener('focusout', fit);
    }
    calcBox.hidden = false;
    var body = $('.sh-calc-b', calcBox);
    if (!A.desmos) { body.innerHTML = '<p class="sh-calc-w">The calculator isn’t available here.</p>'; return; }
    A.desmos(function (d) {
      if (!root || cards[active] !== c || !calcBox) return;
      if (!d) { body.innerHTML = '<p class="sh-calc-w">The calculator couldn’t load. <a href="https://www.desmos.com/calculator" target="_blank" rel="noopener">Open Desmos in a new tab</a></p>'; return; }
      D = d;
      if (calcPre == null) { try { calcPre = D.calc.getState(); } catch (e) { calcPre = false; } }
      if (D.el.parentNode !== body) { body.innerHTML = ''; body.appendChild(D.el); }
      try {
        D.calc.updateSettings({ invertedColors: document.documentElement.getAttribute('data-theme') === 'dark' });
        if (calcCard !== c) { if (c.cs) D.calc.setState(c.cs, { allowUndo: false }); else D.calc.setBlank(); }
      } catch (e) { }
      calcCard = c;
      setTimeout(function () { try { D.calc.resize(); } catch (e) { } }, 30);
    });
  }
  // Leaving Shorts: Practice's calculator gets back whatever it had before.
  function calcDone() {
    if (D && D.calc) { try { if (calcPre) D.calc.setState(calcPre, { allowUndo: false }); else D.calc.setBlank(); } catch (e) { } }
    if (D && D.el && D.el.parentNode) D.el.parentNode.removeChild(D.el);
    calcBox = null; calcCard = null; calcPre = null; D = null;
  }

  /* ------------------------------------------------------------------ the active card */
  function setActive(i) {
    if (i === active) return;
    var old = cards[active];
    if (old && old.player) old.player.pause();
    if (old && old.k === 'l') stopVideo(old);
    if (old && old.k === 'y') pauseClip(old);
    active = i;
    var c = cards[i]; if (!c) return;
    if (!c.t0) c.t0 = Date.now();
    if (i > 0) root.classList.add('moved');
    if (c.k === 'w') {
      if (!c.player) c.player = IsatSolve.mount($('.sh-player', c.el), c.q.x, { sec: c.s, steps: c.q.steps, choices: c.q.c, inline: true });
      if (!c.player.done) c.player.play();
    }
    if (i >= cards.length - 2) addCards(3);
    if (!vocabAsked && i >= 1) loadVocab();
    syncCalc();
  }
  // A lesson video stops when you swipe away: the player is swapped back for its thumbnail.
  function stopVideo(c) {
    var box = $('.sh-lv', c.el); if (!box || !box.querySelector('iframe')) return;
    box.innerHTML = IsatLessons.thumbHTML(c.v[c.vi || 0], 'lesson video');
  }
  function loadVocab() {
    vocabAsked = true;
    if (window.VOCAB) return;
    // the word list (400 KB) loads only for Shorts, from its versioned address in practice.html, so it stays cached
    var l = document.getElementById('vocabSrc'), s = document.createElement('script'); s.src = l ? l.getAttribute('href') : 'js/vocab-data.js'; s.async = true;
    document.head.appendChild(s);
  }
  function go(d) {
    var c = cards[active + d]; if (!c) return;
    feed.scrollTo({ top: c.el.offsetTop, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  /* ------------------------------------------------------------------ show less */
  function lessSheet(c) {
    if (!c) return;
    var opts = [];
    if (c.sk) opts.push({ key: 'sk:' + c.sk, label: 'Fewer ' + c.sk + (c.k === 'l' ? ' lessons' : ' questions') });
    if (c.k !== 'q') opts.push({ key: 'kind:' + c.k, label: { w: 'Fewer solutions to watch', v: 'Fewer word cards', l: 'Fewer lessons', y: 'Fewer videos' }[c.k] });
    var on = Object.keys(sh().less);
    var box = document.createElement('div');
    box.className = 'sh-sheet-wrap';
    box.innerHTML = '<div class="sh-sheet" role="dialog" aria-modal="true" aria-label="Show less"><b>Show me less of this</b>' +
      opts.map(function (o) { return '<button type="button" class="sh-opt" data-k="' + esc(o.key) + '">' + esc(o.label) + '</button>'; }).join('') +
      (on.length ? '<button type="button" class="sh-opt reset" data-k="">Show everything again <small>(' + on.length + ' turned down)</small></button>' : '') +
      '<button type="button" class="sh-opt cancel" data-k="cancel">Cancel</button></div>';
    root.appendChild(box);
    requestAnimationFrame(function () { box.classList.add('in'); });
    var shut = function () { box.classList.remove('in'); setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 200); };
    box.addEventListener('click', function (e) {
      if (e.target === box) return shut();
      var b = e.target.closest('.sh-opt'); if (!b) return;
      var k = b.getAttribute('data-k');
      if (k === 'cancel') return shut();
      if (!k) { sh().less = {}; A.save(); A.toast('Showing everything again.', 'ok'); return shut(); }
      sh().less[k] = 1; A.save();
      A.toast('Got it. ' + b.textContent + ' from now on.', 'ok', 3000);
      shut();
      // the cards not seen yet are made again without it
      var keep = cards.slice(0, active + 1), drop = cards.slice(active + 1);
      drop.forEach(function (d) { io.unobserve(d.el); if (d.el.parentNode) d.el.parentNode.removeChild(d.el); if (d.q) delete seen[(d.k === 'w' ? 'w' : '') + d.s + ':' + d.q.n]; });
      cards = keep; addCards(3);
    });
    var first = box.querySelector('.sh-opt'); if (first) first.focus();
  }

  /* ------------------------------------------------------------------ open / close */
  function open(api) {
    A = api;
    if (root) return;
    sec = sh().sec || 'mix';
    root = document.createElement('div');
    root.className = 'sh';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Shorts');
    root.innerHTML = '<header class="sh-top"><button type="button" class="sh-x" data-sh="close" aria-label="Close Shorts">' + ICO.x + '</button>' +
      '<div class="sh-seg" role="tablist" aria-label="Section">' + [['mix', 'Mixed'], ['rw', 'R&W'], ['math', 'Math']].map(function (o) {
        return '<button type="button" role="tab" data-sh="sec" data-sec="' + o[0] + '" aria-selected="' + (o[0] === sec) + '">' + o[1] + '</button>';
      }).join('') + '</div><div class="sh-count" aria-live="polite"></div></header>' +
      '<div class="sh-feed" tabindex="-1"><div class="sh-end" aria-hidden="true"></div></div>';
    document.body.appendChild(root);
    document.documentElement.classList.add('sh-lock');
    feed = $('.sh-feed');
    io = new IntersectionObserver(function (ents) {
      ents.forEach(function (e) { if (e.isIntersecting && e.intersectionRatio >= 0.6) setActive(+e.target.getAttribute('data-i')); });
    }, { root: feed, threshold: [0.6] });
    root.addEventListener('click', onClick);
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointerup', cancelPress); root.addEventListener('pointercancel', cancelPress);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('contextmenu', function (e) { var card = e.target.closest('.sh-card'); if (!card || e.target.closest('a,iframe')) return; e.preventDefault(); lessSheet(cards[+card.getAttribute('data-i')]); });
    document.addEventListener('keydown', onKey);
    try { history.pushState({ shorts: 1 }, '', location.pathname + location.search + '#shorts'); pushed = true; } catch (e) { pushed = false; }
    window.addEventListener('popstate', onPop);
    paintCount();
    requestAnimationFrame(function () { root.classList.add('in'); });
    start();
  }
  function start() {
    var S = secs(), left = S.length, okAny = false;
    feed.insertBefore(loadingCard(), $('.sh-end', feed));
    S.forEach(function (s) {
      A.loadBank(s, function (ok) {
        okAny = okAny || ok;
        if (--left) return;
        if (!root) return;
        var l = $('.sh-loading', feed); if (l) l.parentNode.removeChild(l);
        if (!okAny) { feed.insertBefore(emptyCard(), $('.sh-end', feed)); return; }
        addCards(3);
        setTimeout(function () { if (root) loadVocab(); }, 2500);
      });
    });
  }
  function loadingCard() { var el = document.createElement('article'); el.className = 'sh-card sh-loading'; el.innerHTML = '<div class="sh-in"><div class="sh-body"><p class="sh-lsub">Loading questions…</p></div></div>'; return el; }
  function restart() {
    cards.forEach(function (c) { io.unobserve(c.el); if (c.player) c.player.pause(); });
    Array.prototype.forEach.call(feed.querySelectorAll('.sh-card'), function (el) { el.parentNode.removeChild(el); });
    cards = []; made = 0; active = -1; feed.scrollTop = 0;
    start();
  }
  function close() {
    if (!root) return;
    cards.forEach(function (c) { if (c.player) c.player.pause(); });
    if (io) io.disconnect();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('popstate', onPop);
    if (window.IsatSolve) IsatSolve.close();
    calcDone();
    document.documentElement.classList.remove('sh-lock');
    var r = root; root = null; feed = null; cards = []; made = 0; active = -1; seen = {};
    r.classList.remove('in'); setTimeout(function () { if (r.parentNode) r.parentNode.removeChild(r); }, 200);
    A.save(); A.maybeSync(); A.closed();
  }
  function onPop() { if (root) { pushed = false; close(); } }
  function shut() { if (pushed) { pushed = false; history.back(); } else close(); }

  /* ------------------------------------------------------------------ input */
  function onClick(e) {
    var b = e.target.closest('[data-sh], [data-lv]'); if (!b) return;
    var card = b.closest('.sh-card'), c = card ? cards[+card.getAttribute('data-i')] : null;
    if (b.hasAttribute('data-lv') && c) { IsatLessons.play(b); markWatched(b); return; }
    var act = b.getAttribute('data-sh');
    if (act === 'close') return shut();
    if (act === 'sec') {
      var s = b.getAttribute('data-sec'); if (s === sec) return;
      sec = s; sh().sec = s; A.save();
      Array.prototype.forEach.call(root.querySelectorAll('.sh-seg button'), function (x) { x.setAttribute('aria-selected', x.getAttribute('data-sec') === s ? 'true' : 'false'); });
      return restart();
    }
    if (act === 'calc') {      // the pill on a math card, or the sheet's close button
      sh().calc = calcWanted() ? 0 : 1; A.save(); syncCalc();
      var ac = cards[active]; if (sh().calc && ac && ac.el) { var bd = $('.sh-body', ac.el); if (bd) bd.scrollTop = 0; }
      return;
    }
    if (!c) return;
    if (act === 'ans') return c.k === 'v' ? answerV(c, b.getAttribute('data-l')) : answerQ(c, b.getAttribute('data-l'));
    if (act === 'next') return go(1);
    if (act === 'yplay') return playClip(c);
    if (act === 'ybig') { var yb = $('.sh-body', c.el); if (yb) yb.scrollTo ? yb.scrollTo({ top: 0, behavior: 'smooth' }) : (yb.scrollTop = 0); return; }
    if (act === 'unfold') { var ex = $('.sh-exp', c.el); if (ex) ex.classList.remove('fold'); b.parentNode.removeChild(b); return; }
    if (act === 'less') return lessSheet(c);
    if (act === 'drill') { var cs = c.s, sk = c.sk; shut(); setTimeout(function () { A.drill(cs, sk); }, 60); return; }
    if (act === 'tryq') {      // a question from the same skill, right after this card
      var q = freshQ(c.s, c.sk); if (!q) { A.toast('No more questions from this skill right now.', 'info'); return; }
      seen[c.s + ':' + q.n] = 1;
      insertAfter(c, { k: 'q', s: c.s, q: q, sk: q.sk }); go(1); return;
    }
    if (act === 'lnext') {
      var v = c.v[+b.getAttribute('data-i')], box = $('.sh-lv', c.el); if (!v || !box) return;
      c.vi = +b.getAttribute('data-i');
      Array.prototype.forEach.call(c.el.querySelectorAll('[data-sh="lnext"]'), function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      box.innerHTML = IsatLessons.thumbHTML(v, 'lesson video'); var t = $('[data-lv]', box); IsatLessons.play(t); markWatchedId(v.id); return;
    }
  }
  function insertAfter(c, n) {
    var i = cards.indexOf(c);
    var el = document.createElement('article'); el.className = 'sh-card sh-' + n.k;
    el.innerHTML = '<div class="sh-in">' + cardHTML(n) + '</div>'; n.el = el;
    cards.splice(i + 1, 0, n);
    feed.insertBefore(el, c.el.nextSibling);
    cards.forEach(function (x, j) { x.el.setAttribute('data-i', j); });
    A.renderMath(el); io.observe(el);
  }
  function markWatched(b) { markWatchedId(b.getAttribute('data-lv')); }
  function markWatchedId(id) { var P = A.P(); P.lw = P.lw || {}; P.lw[id] = A.tday(); P.sync.dirty = true; A.save(); }
  var downAt = null;
  function onDown(e) {
    var card = e.target.closest('.sh-card'); if (!card || e.target.closest('button,a,iframe,.sv-player') || e.button > 0) return;
    downAt = { x: e.clientX, y: e.clientY };
    clearTimeout(pressT);
    pressT = setTimeout(function () { pressT = null; downAt = null; if (navigator.vibrate) try { navigator.vibrate(12); } catch (x) { } lessSheet(cards[+card.getAttribute('data-i')]); }, 560);
  }
  function onMove(e) { if (downAt && (Math.abs(e.clientX - downAt.x) > 10 || Math.abs(e.clientY - downAt.y) > 10)) cancelPress(); }
  function cancelPress() { clearTimeout(pressT); pressT = null; downAt = null; }
  function onKey(e) {
    if (!root || document.querySelector('.sv-sheet-wrap') || root.querySelector('.sh-sheet-wrap')) return;
    var tag = (e.target.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea') return;
    var c = cards[active];
    if (e.key === 'Escape') { e.preventDefault(); shut(); }
    else if (e.key === 'ArrowDown' || e.key === 'j' || e.key === 'PageDown') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowUp' || e.key === 'k' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
    else if (c && /^[a-dA-D]$/.test(e.key) && (c.k === 'q' || c.k === 'v' || c.k === 'y')) { var L = e.key.toUpperCase(); if (c.k === 'v') answerV(c, L); else answerQ(c, L); }
  }

  window.IsatShorts = { open: open, close: close };
})();
