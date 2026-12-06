/* isatprep · landing page (welcome.html). Logged-out visitors from any page land here (account.js sends them with
   ?next=<page>). The login buttons use account.js ([data-acct="google"] / [data-acct="login"]). This file finishes a
   Google sign-in (?code=…), fills in the live numbers, and runs the page: the animated test screen in the hero, the
   routing simulator, the sample questions, the tutor, battle and word demos, the phone sign-in bar and the reveals. */
(function () {
  'use strict';
  var A = window.IsatAccount, CFG = window.SAT_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (n) { return (+n || 0).toLocaleString('en-US'); };
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement;

  /* ------------------------------------------------------------------ login state */
  var q = new URLSearchParams(location.search);
  if (!(A && A.google)) $$('[data-google]').forEach(function (el) { el.hidden = true; });
  if (A && A.on()) {
    if (q.get('code')) {
      // back from Google: keep only ?next in the address bar while we finish
      history.replaceState(null, '', location.pathname + (q.get('next') ? '?next=' + encodeURIComponent(q.get('next')) : ''));
      document.body.classList.add('wl-busy');
      A.finishGoogle(q.get('code')).catch(function () {
        A.showError('The Google sign-in didn’t finish. Please try again.', 'google');
      });
    } else if (q.get('error_description') || q.get('error')) {
      history.replaceState(null, '', location.pathname);
      A.showError('Google sign-in was cancelled or failed: ' + (q.get('error_description') || q.get('error')), 'google');
    } else {
      A.resume();
    }
  }
  var grp = $('#grpLink'); if (grp) { if (CFG.telegramGroup) grp.href = CFG.telegramGroup; else grp.removeAttribute('href'); }
  var ch = $('#chLink'); if (ch && CFG.telegram) ch.href = CFG.telegram;

  /* ------------------------------------------------------------------ helpers */
  // run fn once when el scrolls into view (or right away without IntersectionObserver)
  function whenSeen(el, fn, margin) {
    if (!el) return;
    if (!('IntersectionObserver' in window)) return fn(el);
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); fn(el); } }); }, { rootMargin: margin || '0px 0px -12% 0px', threshold: 0.15 });
    io.observe(el);
  }
  // keep a flag up to date: is el on screen now?
  function watch(el, cb) {
    if (!el) return;
    if (!('IntersectionObserver' in window)) return cb(true);
    new IntersectionObserver(function (es) { es.forEach(function (e) { cb(e.isIntersecting); }); }, { threshold: 0.05 }).observe(el);
  }
  function tween(from, to, dur, each) {
    if (calm) return each(to);
    var t0 = null;
    var step = function (t) {
      if (t0 == null) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      each(Math.round(from + (to - from) * e));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(function () { each(to); }, dur + 400);   // lands on the real number even if frames are throttled
  }
  function countUp(el) {
    var to = +el.getAttribute('data-count') || 0, from = +el.getAttribute('data-from') || 0, plus = el.hasAttribute('data-plus') ? '+' : '';
    if (!to) return;
    tween(from, to, 1400, function (v) { el.textContent = fmt(v) + (v === to ? plus : ''); });
  }

  /* ------------------------------------------------------------------ latest mock */
  var cat = (window.SAT_CATALOG || []).slice().sort(function (a, b) { return (b.n || 0) - (a.n || 0); });
  if (cat.length) {
    var last = cat[0];
    $('#nMocks').setAttribute('data-count', cat.length);
    $('#nMocks').textContent = cat.length;
    $('#liveMock .lp-t').textContent = 'Mock #' + last.n + ' is live · ' + (last.questions || 98) + ' questions';
    $('#repMock').textContent = 'Mock #' + last.n;
  }

  /* ------------------------------------------------------------------ live numbers (rk_teaser: first names + initial only) */
  var numsSeen = false;
  function paintLive(t) {
    var c = (t && t.counts) || {};
    if (+c.members > 0) {
      var m = $('#nMembers b'); m.setAttribute('data-count', c.members); m.textContent = fmt(c.members);
      if (numsSeen) countUp(m);
    } else $('#nMembers').hidden = true;
    [['#bActive', c.active], ['#bMocks', c.mocks], ['#bMsgs', c.messages]].forEach(function (p) { $(p[0]).setAttribute('data-count', +p[1] || 0); $(p[0]).textContent = fmt(p[1]); });
    whenSeen($('#liveBoard'), function () { $$('#liveBoard [data-count]').forEach(countUp); });
    var row = function (list, val) {
      return '<ol>' + list.map(function (x) { return '<li><span class="bd-pos p' + x.pos + '">' + x.pos + '</span><span>' + esc(x.name) + '</span><b>' + esc(val(x)) + '</b></li>'; }).join('') + '</ol>';
    };
    var mk = (t && t.mock) || [], bt = (t && t.battle) || [], ent = cat.filter(function (e) { return t && e.id === t.test; })[0];
    $('#bLists').innerHTML =
      (mk.length ? '<div><span class="cap">' + (ent ? 'Mock #' + ent.n : 'Latest mock') + ' · top 3</span>' + row(mk, function (x) { return x.total; }) + '</div>' : '') +
      (bt.length ? '<div><span class="cap">Battle league · this week</span>' + row(bt, function (x) { return x.pts + ' pts'; }) + '</div>' : '');
  }
  if (A && A.on()) A.teaser().then(paintLive, function () { $('#nMembers').hidden = true; $('#liveBoard').hidden = true; });
  else { $('#nMembers').hidden = true; $('#liveBoard').hidden = true; }
  whenSeen($('.nums'), function (el) { numsSeen = true; $$('[data-count]', el).forEach(countUp); });

  /* ------------------------------------------------------------------ marquee: two copies for a seamless loop */
  var mq = $('.marq-t'); if (mq) mq.innerHTML += mq.innerHTML;

  /* ------------------------------------------------------------------ hero: intro, the animated test screen, tilt */
  requestAnimationFrame(function () { requestAnimationFrame(function () { root.classList.remove('pre'); }); });

  var scr = $('#scr'), cur = $('#tCur'), choices = $$('.t-ch span'), nextBtn = $('#tNext');
  var heroOn = true;
  watch($('#stage'), function (v) { heroOn = v; });

  var clockS = 31 * 60 + 42;
  setInterval(function () {
    if (!heroOn || document.hidden) return;
    clockS = clockS > 60 ? clockS - 1 : 32 * 60;
    $('#tClock').textContent = Math.floor(clockS / 60) + ':' + ('0' + clockS % 60).slice(-2);
  }, 1000);

  function at(el, fx, fy) {   // a point inside el, in the screen's own (untransformed) coordinates
    var x = 0, y = 0, n = el;
    while (n && n !== scr) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    return { x: x + el.offsetWidth * fx, y: y + el.offsetHeight * fy };
  }
  function moveCur(el, fx, fy) { var p = at(el, fx, fy); cur.style.opacity = 1; cur.style.left = p.x + 'px'; cur.style.top = p.y + 'px'; }
  function click() { cur.classList.remove('click'); void cur.offsetWidth; cur.classList.add('click'); }
  var timers = [];
  function later(ms, fn) { timers.push(setTimeout(fn, ms)); }
  function resetScreen() {
    choices.forEach(function (c) { c.classList.remove('sel'); });
    $('#tRoute').classList.remove('on'); $('#tScore').classList.remove('on'); $('.tr-out').classList.remove('on');
    $('#tBar').style.width = '0'; $('#tRaw').textContent = '0'; $('#tTotal').textContent = '400';
    cur.style.opacity = 0; cur.style.left = '82%'; cur.style.top = '104%';
  }
  function play() {
    timers.forEach(clearTimeout); timers = [];
    if (!heroOn || document.hidden) { later(800, play); return; }
    resetScreen();
    later(900, function () { moveCur(choices[1], .34, .55); });
    later(1900, function () { click(); choices[1].classList.add('sel'); });
    later(2800, function () { moveCur(nextBtn, .55, .6); });
    later(3700, function () { click(); nextBtn.classList.add('press'); });
    later(3950, function () {
      nextBtn.classList.remove('press'); cur.style.opacity = 0;
      $('#tRoute').classList.add('on');
      $('#tBar').style.width = (24 / 27 * 100) + '%';
      tween(0, 24, 1300, function (v) { $('#tRaw').textContent = v; });
    });
    later(5500, function () { $('.tr-out').classList.add('on'); });
    later(7600, function () {
      $('#tScore').classList.add('on');
      tween(400, 1490, 1500, function (v) { $('#tTotal').textContent = v; });
    });
    later(8200, function () { $('#tRoute').classList.remove('on'); });
    later(12600, function () { $('#tScore').classList.remove('on'); });
    later(13300, play);
  }
  if (calm) { choices[1].classList.add('sel'); cur.style.opacity = 0; }
  else later(1200, play);

  // tilt: the screen lies back a little and straightens as you scroll; on a desktop it follows the pointer
  var dev = $('.dev'), tx = 0, ty = 0, raf = 0;
  function tilt() {
    raf = 0;
    var k = Math.min(1, window.scrollY / 520);
    dev.style.setProperty('--rx', (10 * (1 - k) - ty * 5).toFixed(2) + 'deg');
    dev.style.setProperty('--ry', (tx * 7).toFixed(2) + 'deg');
  }
  function queueTilt() { if (!raf) raf = requestAnimationFrame(tilt); }
  if (!calm && dev) {
    window.addEventListener('scroll', queueTilt, { passive: true });
    if (window.matchMedia('(pointer: fine)').matches) {
      $('.hero').addEventListener('pointermove', function (e) {
        tx = e.clientX / window.innerWidth - 0.5; ty = e.clientY / window.innerHeight - 0.5; queueTilt();
      });
      $('.hero').addEventListener('pointerleave', function () { tx = 0; ty = 0; queueTilt(); });
    }
    tilt();
  } else if (dev) dev.style.setProperty('--rx', '0deg');

  /* ------------------------------------------------------------------ adaptive routing simulator (same rule and formula as the mock: js/core.js) */
  var SIM = { rw: { n: 27, cut: 18 }, math: { n: 22, cut: 15 } }, simSec = 'rw';
  var sim = $('#sim'), range = $('#simR');
  function simDraw() {
    var s = SIM[simSec], v = +range.value, hard = v >= s.cut;
    var est = Math.round((200 + (hard ? 600 : 430) * (v / s.n)) / 10) * 10;
    if (!hard) est = Math.min(est, 630);
    est = Math.max(200, Math.min(800, est));
    range.style.setProperty('--p', (v / s.n * 100) + '%');
    $('#simV').textContent = v; $('#simT').textContent = '/ ' + s.n;
    sim.classList.toggle('hard', hard); sim.classList.toggle('easy', !hard);
    $('#simRoute').textContent = hard ? 'Harder' : 'Easier';
    $('#simScore').textContent = '~' + est;
    $('#simNote').textContent = 'Cut-off: ' + s.cut + ' of ' + s.n + '. The estimate assumes Module 2 goes the same way; an easier Module 2 caps the section at 630.';
  }
  range.addEventListener('input', simDraw);
  $$('#sim [data-sec]').forEach(function (b) {
    b.addEventListener('click', function () {
      var old = SIM[simSec], nu = b.getAttribute('data-sec'); if (nu === simSec) return;
      var frac = +range.value / old.n; simSec = nu;
      range.max = SIM[nu].n; range.value = Math.round(frac * SIM[nu].n);
      $$('#sim [data-sec]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      simDraw();
    });
  });
  simDraw();
  // a short demo the first time it comes into view: slide down past the cut-off and back up
  if (!calm) whenSeen(sim, function () {
    var path = [21, 19, 17, 15, 14, 15, 17, 19, 21, 23, 24, 22], i = 0, touched = false;
    range.addEventListener('pointerdown', function () { touched = true; }, { once: true });
    range.addEventListener('keydown', function () { touched = true; }, { once: true });
    (function step() { if (touched || simSec !== 'rw' || i >= path.length) return; range.value = path[i++]; simDraw(); setTimeout(step, 170); })();
  });

  /* ------------------------------------------------------------------ sample questions (written for this page, not from any mock) */
  var QS = [
    { sec: 'Reading and Writing', skill: 'Words in Context',
      pass: 'When the city redesigned its central library, the architects made the building deliberately <u>______</u>: walls slide on rails, shelves roll aside, and the reading rooms can become a lecture hall or a market in an afternoon.',
      stem: 'Which choice completes the text with the most logical and precise word or phrase?',
      ch: ['rigid', 'adaptable', 'ornate', 'temporary'], a: 1,
      ex: '<b>B is right.</b> Walls that slide, shelves that roll and rooms that turn into other spaces describe a building that can change easily: <b>adaptable</b>. “Rigid” says the opposite, “ornate” is about decoration, and “temporary” would mean the building won’t last, which the text never says.' },
    { sec: 'Math', skill: 'Linear equations in one variable',
      pass: '', stem: 'If 3<i>x</i> + 7 = 2<i>x</i> + 19, what is the value of 5<i>x</i>?',
      ch: ['12', '26', '60', '95'], a: 2,
      ex: '<b>C is right.</b> Subtract 2<i>x</i> from both sides: <i>x</i> + 7 = 19, so <i>x</i> = 12. The question asks for 5<i>x</i>, not <i>x</i>: 5 × 12 = <b>60</b>. A is the trap: it’s the value of <i>x</i>.' }
  ];
  var curQ = 0;
  function drawQ(i) {
    curQ = i;
    var d = QS[i], L = 'ABCD';
    $('#sampleQ').innerHTML =
      '<div class="qp"><div class="qp-top"><span>' + d.sec + '</span><span>' + d.skill + '</span></div>' +
      '<div class="qp-body' + (d.pass ? '' : ' solo') + '">' + (d.pass ? '<div class="qp-pass">' + d.pass + '</div>' : '') +
      '<div class="qp-q"><p class="qp-stem">' + d.stem + '</p>' +
      '<div class="qp-ch">' + d.ch.map(function (c, k) { return '<button type="button" data-k="' + k + '"><span class="l">' + L[k] + '</span><span>' + c + '</span><span class="m"></span></button>'; }).join('') + '</div>' +
      '<div class="qp-out"></div></div></div></div>';
    $$('.try [data-q]').forEach(function (b) { b.setAttribute('aria-selected', String(+b.getAttribute('data-q') === i)); });
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('.try .seg [data-q], .qp-again [data-q]');
    if (t) return drawQ(+t.getAttribute('data-q'));
    var b = ev.target.closest('.qp-ch button');
    if (b && !b.disabled) {
      var d = QS[curQ], k = +b.getAttribute('data-k');
      $$('.qp-ch button').forEach(function (x) {
        var j = +x.getAttribute('data-k'); x.disabled = true;
        if (j === d.a) { x.classList.add('right'); x.querySelector('.m').textContent = 'Correct'; }
        else if (j === k) { x.classList.add('wrong'); x.querySelector('.m').textContent = 'Your pick'; }
        else x.classList.add('dim');
      });
      var other = curQ === 0 ? 1 : 0;
      $('.qp-out').innerHTML = '<div class="qp-ex' + (k === d.a ? '' : ' no') + '"><p>' + (k === d.a ? 'Nice. ' : 'Not quite. ') + d.ex + '</p>' +
        '<div class="qp-again"><button type="button" data-q="' + other + '">Try the ' + (other ? 'Math' : 'Reading & Writing') + ' one</button><button type="button" data-redo>Answer again</button></div></div>';
      return;
    }
    if (ev.target.closest('[data-redo]')) return drawQ(curQ);
  });
  drawQ(0);

  /* ------------------------------------------------------------------ AI tutor: types its answer when you get there */
  var say = $('#chat .say');
  whenSeen($('#chat'), function (chat) {
    var txt = say.getAttribute('data-say');
    if (calm) { chat.classList.add('done'); say.textContent = txt; return; }
    setTimeout(function () {
      chat.classList.add('done'); say.classList.add('caret');
      var i = 0;
      (function type() { i += 2; say.textContent = txt.slice(0, i); if (i < txt.length) setTimeout(type, 24); else setTimeout(function () { say.classList.remove('caret'); }, 1600); })();
    }, 1100);
  });

  /* ------------------------------------------------------------------ battle: a few rounds on a loop while it's on screen */
  var vs = $('#vs'), vsOn = false, vsT = 0;
  watch(vs, function (v) { vsOn = v; if (v && !vsT && !calm) vsTick(); });
  var ROUNDS = ['a', 'a', 'b', 'a'], ri = 0, sa = 6, sb = 4, combo = 2, rnd = 7;
  function vsTick() {
    vsT = 0;
    if (!vsOn || document.hidden) return;
    if (ri >= ROUNDS.length) { ri = 0; sa = 6; sb = 4; combo = 2; rnd = 7; paintVs(); vsT = setTimeout(vsTick, 2200); return; }
    var w = ROUNDS[ri++]; rnd = Math.min(10, rnd + 1);
    vs.classList.add('hit');
    setTimeout(function () {
      if (w === 'a') { sa++; combo++; } else { sb++; combo = 1; }
      paintVs(w);
      setTimeout(function () { vs.classList.remove('hit'); }, 900);
    }, 650);
    vsT = setTimeout(vsTick, 2600);
  }
  function paintVs(w) {
    $('#vsA').textContent = sa; $('#vsB').textContent = sb; $('#vsRound').textContent = rnd;
    $('#vsTug').style.setProperty('--w', Math.max(15, Math.min(85, 50 + (sa - sb) * 5)) + '%');
    $('#vsX').textContent = combo; $('#vsXP').textContent = '+' + combo * 10 + ' XP';
    if (w) {
      var el = w === 'a' ? $('#vsA') : $('#vsB');
      el.classList.add('bump'); setTimeout(function () { el.classList.remove('bump'); }, 450);
      var cb = $('#vsCombo'); cb.classList.remove('pop'); void cb.offsetWidth; cb.classList.add('pop');
    }
  }

  /* ------------------------------------------------------------------ vocabulary: real entries from the word list */
  var WORDS = [
    { w: 'ubiquitous', p: 'adjective', l: 2, s: '/yoo-BIK-wih-tus/', m: 'Found everywhere.', x: 'Smartphones have become <em>ubiquitous</em> in modern life.' },
    { w: 'meticulous', p: 'adjective', l: 1, s: '/muh-TIK-yuh-lus/', m: 'Extremely careful about details.', x: 'The scientist kept <em>meticulous</em> records of every experiment.', u: 'Puxta; Mayda-chuydasigacha sinchkov' },
    { w: 'corroborate', p: 'verb', l: 2, s: '/kuh-ROB-uh-rayt/', m: 'To confirm with additional evidence.', x: 'Satellite images <em>corroborate</em> the villagers’ reports of a shrinking lake.' },
    { w: 'ephemeral', p: 'adjective', l: 3, s: '/ih-FEM-er-ul/', m: 'Lasting a very short time.', x: 'Fame on social media is often <em>ephemeral</em>.' },
    { w: 'pragmatic', p: 'adjective', l: 1, s: '/prag-MAT-ik/', m: 'Dealing with things sensibly and realistically.', x: 'His <em>pragmatic</em> approach to saving money helped him buy a car quickly.' }
  ];
  var wcard = $('#wcard'), wi = 0, wOn = false;
  watch(wcard, function (v) { wOn = v; });
  if (!calm) setInterval(function () {
    if (!wOn || document.hidden) return;
    wcard.classList.add('flip');
    setTimeout(function () {
      var d = WORDS[wi = (wi + 1) % WORDS.length];
      $('#wLvl').textContent = 'Level ' + d.l + ' · ' + d.p; $('#wWord').textContent = d.w; $('#wSay').textContent = d.s;
      $('#wDef').textContent = d.m; $('#wEx').innerHTML = '“' + d.x + '”';
      $('#wUz').hidden = !d.u; $('#wUz').textContent = d.u || '';
      wcard.classList.remove('flip');
    }, 450);
  }, 3800);

  /* ------------------------------------------------------------------ top bar, phone sign-in bar */
  var bar = $('.wl-bar'), dock = $('#dock');
  var heroBottom = function () { var c = $('.hero .cta'); return c ? c.getBoundingClientRect().bottom : 0; };
  var endZone = [$('#join'), $('#final')];
  function onScroll() {
    bar.classList.toggle('scrolled', window.scrollY > 10);
    var show = heroBottom() < 0 && !endZone.some(function (el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 0; });
    if (dock.classList.contains('show') !== show) {
      dock.classList.toggle('show', show);
      dock.setAttribute('aria-hidden', String(!show));
      $$('button', dock).forEach(function (b) { b.tabIndex = show ? 0 : -1; });
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ------------------------------------------------------------------ cards: a soft light that follows the pointer */
  if (window.matchMedia('(pointer: fine)').matches) {
    document.addEventListener('pointermove', function (e) {
      var c = e.target.closest && e.target.closest('.card, .tile'); if (!c) return;
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
  }

  /* ------------------------------------------------------------------ scroll reveal */
  if (calm || !('IntersectionObserver' in window)) { $$('.tile, .t-skills, .t-trend').forEach(function (el) { el.classList.add('in'); }); return; }
  var groups = [['.sec .head', 0], ['.mock-grid > *', 0.1], ['.tools li', 0.05], ['.qbox', 0], ['.seg-lg', 0], ['.bento > *', 0.08], ['.vs', 0], ['.ranks li', 0.04], ['.voc > *', 0.1], ['.live', 0], ['.trio > *', 0.08], ['.plans > *', 0.1], ['.path li', 0.1], ['.faq-l details', 0.04], ['.final h2, .final p, .final .cta', 0.1]];
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });
  groups.forEach(function (g) {
    $$(g[0]).forEach(function (el, i) { el.classList.add('rv'); el.style.setProperty('--d', Math.min(i * g[1], 0.5) + 's'); io.observe(el); });
  });
})();
