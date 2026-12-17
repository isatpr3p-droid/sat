/* isatprep · landing page (index.html, the site's root). Logged-out visitors from any page land here (account.js sends them with
   ?next=<page>). The login buttons use account.js ([data-acct="google"] / [data-acct="login"]). Signed-in visitors see
   the same page with "Open isatprep" in place of the sign-in buttons ([data-in] / [data-out]). This file finishes a
   Google sign-in (?code=…), fills in the latest mock and the live numbers, runs the routing slider, the light/dark
   switch and the phone sign-in bar, and fades tiles in as they scroll up. The winter snow comes from js/xmas.js.
   Motion (picked 2026-12-07): the opening (CSS), the hero phone taking the test, tiles acting out what they say,
   rolling numbers, depth on scroll, night spreading from the switch, "Open isatprep" growing into the app, the
   section island, the vocabulary card turning over and the wordmark finale. None of it for reduced motion. */
(function () {
  'use strict';
  var A = window.IsatAccount, CFG = window.SAT_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (n) { return (+n || 0).toLocaleString('en-US'); };
  var root = document.documentElement;
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var canIO = 'IntersectionObserver' in window;
  var motion = !calm && canIO;   // every animation below; none for people who ask for reduced motion
  var replay = function (el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  var cat = (window.SAT_CATALOG || []).slice().sort(function (a, b) { return (b.n || 0) - (a.n || 0); });

  /* ------------------------------------------------------------------ login state */
  var q = new URLSearchParams(location.search);
  if (!(A && A.google)) $$('[data-google]').forEach(function (el) { el.hidden = true; });
  function signedIn(me) {
    if (!me) return;
    document.body.classList.add('wl-in');
    var name = (A.displayName() || (me.username ? '@' + me.username : '')).trim();
    $$('[data-me-name]').forEach(function (el) { el.textContent = name || 'you'; });
    $$('[data-me-i]').forEach(function (el) { el.textContent = (name.replace('@', '').charAt(0) || '·').toUpperCase(); });
    $$('[data-in-next]').forEach(function (a) {   // marathon members: today's mock; everyone else: Practice
      if (me.member) { a.href = cat.length ? 'mock.html?t=' + encodeURIComponent(cat[0].id) : 'mocks.html'; a.textContent = cat.length ? 'Take Mock #' + cat[0].n : 'Today’s mock'; }
      else { a.href = 'practice.html'; a.textContent = 'Practice'; }
    });
  }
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
      if (A.me()) signedIn(A.me());   // this device knows the account: show it signed in straight away, then check
      A.resume().then(function (st) {
        if (st === 'in') signedIn(A.me());
        else if (st === 'out') document.body.classList.remove('wl-in');
      });
    }
  }
  var grp = $('#grpLink'); if (grp) { if (CFG.telegramGroup) grp.href = CFG.telegramGroup; else grp.removeAttribute('href'); }
  var ch = $('#chLink'); if (ch && CFG.telegram) ch.href = CFG.telegram;

  /* ------------------------------------------------------------------ numbers: plain, or rolling digit strips (fx roll) */
  var DIG = ''; for (var d = 0; d < 20; d++) DIG += '<span>' + (d % 10) + '</span>';
  var opened = function () { return Math.max(0, 1700 - performance.now()); };   // after the opening
  var numIO = canIO && new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (!e.isIntersecting) return; numIO.unobserve(e.target); e.target._seen = true; roll(e.target); });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.2 });
  function roll(el) {
    setTimeout(function () {
      var cols = $$('.od-s', el); void el.offsetWidth;
      cols.forEach(function (c, i) {
        c.style.transitionDuration = (1.05 + i * 0.16) + 's';
        c.style.setProperty('--n', +c.getAttribute('data-d') + 10);
      });
    }, opened());
  }
  function setNum(el, text, instant) {
    if (!el) return;
    text = String(text);
    if (!motion) { el.textContent = text; return; }
    var same = el._od && el._od.replace(/\d/g, '0') === text.replace(/\d/g, '0');
    if (same) {
      $('.sr', el).textContent = text;
      var k = 0, cols = $$('.od-s', el);
      text.split('').forEach(function (c) { if (/\d/.test(c)) cols[k++].setAttribute('data-d', c); });
    } else {
      var h = '<span class="sr">' + esc(text) + '</span><span aria-hidden="true">';
      text.split('').forEach(function (c) {
        h += /\d/.test(c) ? '<span class="od-c"><span class="od-s" data-d="' + c + '">' + DIG + '</span></span>'
          : '<span class="od-c od-x"><span>' + esc(c) + '</span></span>';
      });
      el.innerHTML = h + '</span>';
    }
    el._od = text;
    if (instant) {
      $$('.od-s', el).forEach(function (c) { c.style.transition = 'none'; c.style.setProperty('--n', +c.getAttribute('data-d') + 10); });
      void el.offsetWidth;
      $$('.od-s', el).forEach(function (c) { c.style.transition = ''; });
      el._seen = true;
    } else if (el._seen) roll(el);
    else numIO.observe(el);
  }


  /* ------------------------------------------------------------------ light / dark switch (the same isatprep:theme as inside) */
  var tb = $('#themeBtn'), meta = $('meta[name="theme-color"]');
  function isDark() { return root.getAttribute('data-theme') === 'dark'; }
  function paintTheme() {
    tb.setAttribute('aria-label', isDark() ? 'Switch to light mode' : 'Switch to dark mode');
    if (meta) meta.setAttribute('content', isDark() ? '#0b0b0a' : '#fbfbfa');
  }
  tb.addEventListener('click', function () {
    var t = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('isatprep:theme', t); } catch (e) { }
    var apply = function () { root.setAttribute('data-theme', t); paintTheme(); };
    if (motion && document.startViewTransition && !document.hidden) {
      // night (or day) spreads out from the switch, with a soft edge
      var r = tb.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      var s1 = 2.85 * Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      replay(tb, 'spin'); setTimeout(function () { tb.classList.remove('spin'); }, 520);
      var vt = document.startViewTransition(apply);
      vt.updateCallbackDone.catch(apply); vt.finished.catch(function () { });   // aborted: still switch, quietly
      vt.ready.then(function () {
        var g = 'radial-gradient(closest-side, #000 72%, transparent)';
        root.animate({
          maskImage: [g, g], maskRepeat: ['no-repeat', 'no-repeat'],
          maskSize: ['0px 0px', s1 + 'px ' + s1 + 'px'],
          maskPosition: [x + 'px ' + y + 'px', (x - s1 / 2) + 'px ' + (y - s1 / 2) + 'px']
        }, { duration: 1000, easing: 'cubic-bezier(.45, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' });
      }).catch(function () { });
      return;
    }
    if (!calm) { root.classList.add('th-anim'); clearTimeout(tb._t); tb._t = setTimeout(function () { root.classList.remove('th-anim'); }, 450); }
    apply();
  });
  window.addEventListener('storage', function (ev) {   // switched in another tab
    if (ev.key === 'isatprep:theme') { root.setAttribute('data-theme', ev.newValue === 'dark' ? 'dark' : 'light'); paintTheme(); }
  });
  paintTheme();

  /* ------------------------------------------------------------------ the latest mock, and the numbers row */
  if (cat.length) {
    var last = cat[0];
    $('#nMocks').textContent = cat.length;
    $('#liveMock span:last-child').textContent = 'Mock #' + last.n + ' is open · ' + (last.questions || 98) + ' questions';
    $('#fMock').textContent = 'Mock #' + last.n + ' score';
  }
  if (motion) $$('.nums b, .zero .big').forEach(function (b) { if (/\d/.test(b.textContent)) setNum(b, b.textContent.trim()); });

  /* ------------------------------------------------------------------ live numbers (rk_teaser: first names + initial only) */
  function noMembers() { $('#nMembers').hidden = true; $('.nums').classList.add('three'); }
  function noLive() { noMembers(); $('#liveBoard').hidden = true; }
  function paintLive(t) {
    var c = (t && t.counts) || {};
    if (+c.members > 0) {
      setNum($('#nMembers b'), fmt(c.members));
      $('#heroNote').textContent = 'Free forever · no card · ' + fmt(c.members) + ' students so far';
    } else noMembers();
    setNum($('#bActive'), fmt(c.active)); setNum($('#bMocks'), fmt(c.mocks)); setNum($('#bMsgs'), fmt(c.messages));
    var row = function (list, val) {
      return '<ol>' + list.map(function (x) { return '<li><span class="bd-pos p' + x.pos + '">' + x.pos + '</span><span>' + esc(x.name) + '</span><b>' + esc(val(x)) + '</b></li>'; }).join('') + '</ol>';
    };
    var mk = (t && t.mock) || [], bt = (t && t.battle) || [], ent = cat.filter(function (e) { return t && e.id === t.test; })[0];
    $('#bLists').innerHTML =
      (mk.length ? '<div><span class="cap">' + (ent ? 'Mock #' + ent.n : 'Latest mock') + ' · top 3</span>' + row(mk, function (x) { return x.total; }) + '</div>' : '') +
      (bt.length ? '<div><span class="cap">Battle league · this week</span>' + row(bt, function (x) { return x.pts + ' pts'; }) + '</div>' : '');
  }
  if (A && A.on()) A.teaser().then(paintLive, noLive); else noLive();

  /* ------------------------------------------------------------------ adaptive routing slider (same rule and formula as the mock: js/core.js) */
  var SIM = { rw: { n: 27, cut: 18 }, math: { n: 22, cut: 15 } }, simSec = 'rw', simRoute = null, simTouched = false;
  var sim = $('#sim'), range = $('#simR');
  function simDraw() {
    var s = SIM[simSec], v = +range.value, hard = v >= s.cut;
    var est = Math.round((200 + (hard ? 600 : 430) * (v / s.n)) / 10) * 10;
    if (!hard) est = Math.min(est, 630);
    est = Math.max(200, Math.min(800, est));
    range.style.setProperty('--p', (v / s.n * 100) + '%');
    $('#simV').textContent = v; $('#simT').textContent = '/ ' + s.n; $('#simMax').textContent = s.n;
    var cut = $('#simCut'); cut.textContent = 'cut-off ' + s.cut; cut.style.setProperty('--at', (s.cut / s.n * 100) + '%');
    sim.classList.toggle('hard', hard); sim.classList.toggle('easy', !hard);
    var rt = $('#simRoute'), word = hard ? 'Harder' : 'Easier';
    rt.textContent = word;
    if (motion && simRoute && simRoute !== word) replay(rt, 'pop');
    simRoute = word;
    $('#simScore').textContent = '~' + est;
  }
  range.addEventListener('input', simDraw);
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (t) { sim.addEventListener(t, function () { simTouched = true; }, { passive: true }); });
  $$('#sim [data-sec]').forEach(function (b) {
    b.addEventListener('click', function () {
      var old = SIM[simSec], nu = b.getAttribute('data-sec'); if (nu === simSec) return;
      var frac = +range.value / old.n; simSec = nu;
      range.max = SIM[nu].n; range.value = Math.round(frac * SIM[nu].n);
      $$('#sim [data-sec]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      simDraw();
    });
  });
  if (motion) range.value = 9;   // it glides over the cut-off by itself when it scrolls in
  simDraw();
  function simGlide() {
    if (simTouched) return;
    var from = +range.value, to = 21, t0 = null;
    setTimeout(function () {
      requestAnimationFrame(function step(t) {
        if (simTouched) return;
        if (t0 == null) t0 = t;
        var k = Math.min(1, (t - t0) / 1800), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        var v = Math.round(from + (to - from) * e);
        if (+range.value !== v) { range.value = v; simDraw(); }
        if (k < 1) requestAnimationFrame(step);
      });
    }, 500);
  }

  /* ------------------------------------------------------------------ phone sign-in bar: after the hero buttons, not over the sign-in sections */
  var dock = $('#dock'), heroCta = $('.hero .cta'), endZone = [$('#join'), $('.final')];
  function onScroll() {
    var r = heroCta.getBoundingClientRect();
    var show = r.bottom < 0 && !endZone.some(function (el) { var b = el.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; });
    if (dock.classList.contains('show') === show) return;
    dock.classList.toggle('show', show);
    dock.setAttribute('aria-hidden', String(!show));
    $$('.btn', dock).forEach(function (b) { b.tabIndex = show ? 0 : -1; });
  }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ------------------------------------------------------------------ acts: tiles act out what they say, once */
  var chat = $('.chat'), vs = $('#battle'), gates = $('#vocab .gates div');
  var B = {};
  if (motion) {
    chat.classList.add('wait');
    B.sc = $('.vs-sc b', vs); B.tug = $('.vs-tug i', vs); B.combo = $('.vs-f span', vs); B.xp = $('.vs-f b', vs);
    B.silver = $$('.ranks li', vs)[1]; B.gold = $('.ranks li.on', vs);
    B.sc.textContent = '5'; B.tug.style.setProperty('--w', '50%'); B.combo.textContent = 'Combo ×2'; B.xp.style.opacity = '0';
    B.gold.classList.remove('on'); B.silver.classList.add('on');
    B.ok = $('.ok', gates); B.ok.classList.remove('ok');
    B.ring = document.createElement('i'); B.ring.className = 'ring'; gates.appendChild(B.ring);
  }
  function wrapWords(el) {
    Array.prototype.slice.call(el.childNodes).forEach(function (n) {
      if (n.nodeType === 1) { n.classList.add('sw'); return; }
      if (n.nodeType !== 3) return;
      var f = document.createDocumentFragment();
      n.textContent.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { f.appendChild(document.createTextNode(part)); return; }
        var s = document.createElement('span'); s.className = 'sw'; s.textContent = part; f.appendChild(s);
      });
      el.replaceChild(f, n);
    });
  }
  function chatPlay() {
    var b = $$('.bub', chat), ai = b[1], show = function (el) { el.classList.add('shw'); };
    chat.style.minHeight = chat.offsetHeight + 'px';   // the reply grows line by line inside the space it will end up using
    wrapWords(ai);
    var words = $$('.sw', ai), typing = document.createElement('div');
    typing.className = 'bub ai typing'; typing.innerHTML = '<i></i><i></i><i></i>';
    setTimeout(function () { show(b[0]); }, 200);
    setTimeout(function () { chat.insertBefore(typing, ai); void typing.offsetWidth; show(typing); }, 800);
    setTimeout(function () { typing.remove(); show(ai); words.forEach(function (w, i) { setTimeout(function () { w.classList.add('v'); }, i * 45); }); }, 2000);
    var end = 2000 + words.length * 45;
    setTimeout(function () { show(b[2]); }, end + 500);
    setTimeout(function () { show(b[3]); }, end + 1100);
  }
  function battlePlay() {
    setTimeout(function () { B.sc.textContent = '6'; replay(B.sc, 'flip'); B.tug.style.setProperty('--w', '60%'); }, 700);
    setTimeout(function () { B.combo.textContent = 'Combo ×3'; replay(B.combo, 'pop'); B.xp.style.opacity = ''; replay(B.xp, 'pop'); }, 1050);
    setTimeout(function () { B.silver.classList.remove('on'); B.gold.classList.add('on'); replay(B.gold, 'pop'); }, 1800);
  }
  function gatesPlay() {
    setTimeout(function () { B.ring.classList.add('l2'); }, 500);
    setTimeout(function () { B.ok.classList.add('ok'); replay(B.ok, 'pop'); B.ring.classList.add('gone'); }, 1300);
  }
  var sk = $('#skills');
  function act(el) {
    if (el.contains(sk)) setTimeout(function () { sk.classList.add('go'); }, 250);
    if (!motion) return;
    if (el === sim) simGlide();
    else if (el.contains(chat)) chatPlay();
    else if (el === vs) battlePlay();
    else if (el.contains(gates)) gatesPlay();
  }

  /* ------------------------------------------------------------------ tiles rise in as they scroll up (tiles in one row a beat apart) */
  if (calm || !canIO) sk.classList.add('go');
  else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('in'); io.unobserve(e.target); act(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });
    $$('.sec .head, .bento > .t, .plans > .plan, .faq-l, .final').forEach(function (el) {
      if (el.getBoundingClientRect().top < innerHeight) { act(el); return; }   // already on screen: no fade
      var sib = el.previousElementSibling, top = el.getBoundingClientRect().top;
      if (sib && Math.abs(sib.getBoundingClientRect().top - top) < 40 && sib.classList.contains('rv')) el.style.transitionDelay = (parseFloat(sib.style.transitionDelay || 0) + .08) + 's';
      el.classList.add('rv'); io.observe(el);
    });
  }

  /* ------------------------------------------------------------------ live: the phone in the hero takes the test by itself */
  if (motion) (function () {
    var scr = $('.phone .scr'), frs = $('.frs', scr), frames = $$('.fr', frs), tap = $('.tap', scr);
    var timer = $('#phT'), foot = $('#phN'), next = $('.qf b', scr), f1 = $('.f1'), f2 = $('.f2'), f1s = $('strong', f1);
    var pick = [$$('.ch > div', frames[0])[0], $$('.ch > div', frames[1])[1]];
    var T = [], tick = 0, secs = 0, loops = 0;
    $('#phMod').textContent = 'Section 1, Module 1'; $('small', f2).textContent = 'R&W · Module 2';
    pick[0].classList.remove('on');
    setNum(f1s, '1430', true);
    var at = function (ms, fn) { T.push(setTimeout(fn, ms)); };
    var clock = function () { timer.textContent = Math.floor(secs / 60) + ':' + ('0' + secs % 60).slice(-2); };
    function touch(el) {   // a tap mark where a finger would land
      var x = el.offsetWidth * (el === next ? 0.5 : 0.78), y = el.offsetHeight / 2, n = el;
      while (n && n !== scr) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
      tap.style.left = x + 'px'; tap.style.top = y + 'px'; replay(tap, 'go');
    }
    function show(i) {
      frames.forEach(function (f, k) {
        if (k === i) { f.classList.remove('out'); f.classList.add('on'); }
        else if (f.classList.contains('on')) { f.classList.remove('on'); f.classList.add('out'); }
        else f.classList.remove('out');
      });
    }
    function stop() { T.forEach(clearTimeout); T = []; clearInterval(tick); }
    function run() {
      stop();
      secs = 18 * 60 + 42; clock(); tick = setInterval(function () { secs--; clock(); }, 1000);
      at(1300, function () { touch(pick[0]); });
      at(1450, function () { pick[0].classList.add('on'); });
      at(2500, function () { touch(next); next.classList.add('press'); });
      at(2650, function () { next.classList.remove('press'); show(1); foot.textContent = 'Question 8 of 27'; });
      at(4100, function () { touch(pick[1]); });
      at(4250, function () { pick[1].classList.add('on'); });
      at(5300, function () { touch(next); next.classList.add('press'); });
      at(5450, function () { next.classList.remove('press'); show(2); foot.textContent = 'Module 1 submitted'; next.textContent = 'Continue'; });
      at(7200, function () {
        f2.classList.add('ping');
        if (loops++ === 0) { f1.classList.add('ping'); setNum(f1s, '1490'); }
      });
      at(9200, function () { f1.classList.remove('ping'); f2.classList.remove('ping'); });
      at(10200, function () {
        frs.classList.add('fade'); pick.forEach(function (p) { p.classList.remove('on'); });
        show(0); foot.textContent = 'Question 7 of 27'; next.textContent = 'Next';
      });
      at(10900, function () { frs.classList.remove('fade'); run(); });
    }
    var on = false, first = true;
    new IntersectionObserver(function (es) {
      var vis = es[0].isIntersecting;
      if (vis === on) return; on = vis;
      if (vis) { var wait = first ? 2100 : 300; first = false; stop(); T.push(setTimeout(run, wait)); }
      else stop();
    }, { threshold: 0.35 }).observe(scr);
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (on) run(); });
  })();

  /* ------------------------------------------------------------------ depth: the hero stage reacts to the scroll */
  if (motion) (function () {
    var stg = $('.stage'), queued = false;
    function draw() {
      queued = false;
      var r = stg.getBoundingClientRect(), top = r.top + scrollY;
      stg.style.setProperty('--p', Math.max(0, Math.min(1, scrollY / (top + r.height))).toFixed(4));
    }
    window.addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(draw); } }, { passive: true });
    draw();
  })();

  /* ------------------------------------------------------------------ into: "Open isatprep" grows into the app */
  if (motion) {
    document.addEventListener('click', function (ev) {
      var a = ev.target.closest && ev.target.closest('a[data-into]');
      if (!a || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      var scr = $('.phone .scr'), p = scr.getBoundingClientRect();
      var fromPhone = !!a.closest('.hero') && p.top < innerHeight - 120 && p.bottom > 120;   // the hero button: out of the phone
      var b = fromPhone ? p : a.getBoundingClientRect(), ov = document.createElement('div');
      ov.className = 'into'; ov.innerHTML = '<i></i>';
      ov.style.cssText = 'left:' + b.left + 'px;top:' + b.top + 'px;width:' + b.width + 'px;height:' + b.height + 'px;border-radius:' + (fromPhone ? '37px' : getComputedStyle(a).borderRadius);
      document.body.appendChild(ov); void ov.offsetWidth; ov.classList.add('go');
      setTimeout(function () { location.href = a.href; }, 600);
    });
    window.addEventListener('pageshow', function () { $$('.into').forEach(function (o) { o.remove(); }); });   // back button
  }
  /* ------------------------------------------------------------------ island: the section you're in, as a pill at the top (phone) or a sliding pill in the header (laptop) */
  if (motion) (function () {
    var SECS = [['mock', 'The daily mock'], ['practice', 'Practice'], ['play', 'Battle · Vocab'], ['join', 'Join free'], ['faq', 'FAQ']];
    var isl = document.createElement('nav'); isl.className = 'isl'; isl.setAttribute('aria-label', 'Sections');
    isl.innerHTML = '<button class="isl-b" type="button" aria-expanded="false"><i></i><span class="isl-t">isatprep</span>' +
      '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><circle class="pr" cx="10" cy="10" r="8"/></svg></button>' +
      '<div class="isl-m"><a href="#main" style="--k:0">Top</a>' + SECS.map(function (x, i) {
        return '<a href="#' + x[0] + '" style="--k:' + (i + 1) + '"' + (x[0] === 'join' ? ' data-out' : '') + '>' + x[1] + '</a>';
      }).join('') + '</div>';
    document.body.appendChild(isl);
    var btn = $('.isl-b', isl), txt = $('.isl-t', isl), meas = document.createElement('span');
    meas.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:600 13.5px/1 ' + getComputedStyle(document.body).fontFamily + ';letter-spacing:-.01em';
    document.body.appendChild(meas);
    var cur = '', open = false;
    var closedW = function (t) { meas.textContent = t; return Math.ceil(meas.offsetWidth) + 15 + 9 + 9 + 9 + 20 + 10 + 2; };
    function size() {
      if (open) {
        var n = $$('.isl-m a', isl).filter(function (a) { return a.offsetParent !== null || getComputedStyle(a).display !== 'none'; }).length;
        isl.style.setProperty('--w', Math.min(280, innerWidth - 24) + 'px');
        isl.style.setProperty('--h', (38 + n * 42 + 12) + 'px');
      } else { isl.style.setProperty('--w', closedW(cur || 'isatprep') + 'px'); isl.style.setProperty('--h', '38px'); }
    }
    function setOpen(v) { open = v; isl.classList.toggle('open', v); btn.setAttribute('aria-expanded', String(v)); size(); }
    btn.addEventListener('click', function () { setOpen(!open); });
    isl.addEventListener('click', function (e) { if (e.target.closest('.isl-m a')) setOpen(false); });
    document.addEventListener('click', function (e) { if (open && !isl.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) setOpen(false); });
    // laptop: a pill that slides under the header link of the section you're in
    var dnav = $('.dnav'), pill = document.createElement('i'); pill.className = 'dnav-pill'; dnav.insertBefore(pill, dnav.firstChild);
    var dmap = { mock: 'mock', practice: 'practice', play: 'play', faq: 'faq' };
    var queued = false, heroCtaEl = $('.hero .cta');
    function draw() {
      queued = false;
      var id = '', label = 'isatprep', line = innerHeight * 0.38;
      SECS.forEach(function (x) { var el = document.getElementById(x[0]); if (el && el.offsetParent !== null && el.getBoundingClientRect().top < line) { id = x[0]; label = x[1]; } });
      var max = document.documentElement.scrollHeight - innerHeight;
      isl.style.setProperty('--pr', max > 0 ? Math.min(1, scrollY / max).toFixed(3) : 0);
      var show = heroCtaEl.getBoundingClientRect().bottom < 0;
      if (show !== isl.classList.contains('show')) { isl.classList.toggle('show', show); if (!show) setOpen(false); }
      if (label !== (cur || 'isatprep')) {
        cur = label; txt.classList.add('swap'); size();
        clearTimeout(draw._t); draw._t = setTimeout(function () { txt.textContent = cur; txt.classList.remove('swap'); }, 180);
        $$('.isl-m a', isl).forEach(function (a) { a.classList.toggle('cur', a.getAttribute('href') === '#' + id); });
      }
      var link = dmap[id] && $('.dnav a[href="#' + dmap[id] + '"]');
      $$('.dnav a').forEach(function (a) { a.classList.toggle('cur', a === link); });
      if (link) {
        pill.style.width = (link.offsetWidth + 28) + 'px';
        pill.style.transform = 'translateX(' + (link.offsetLeft - 14) + 'px)';
        pill.style.opacity = '1';
      } else pill.style.opacity = '0';
    }
    window.addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(draw); } }, { passive: true });
    window.addEventListener('resize', function () { size(); draw(); });
    size(); draw();
  })();

  /* ------------------------------------------------------------------ words: the vocabulary card turns over to a new word (from js/vocab-data.js) */
  if (motion) (function () {
    var W = [
      ['meticulous', 1, 'adjective', 'Extremely careful about details.', 'The scientist kept meticulous records of every experiment.', 'Puxta; Mayda-chuydasigacha sinchkov'],
      ['intricate', 1, 'adjective', 'Very detailed and complicated.', 'The mosque’s walls are covered with intricate tile patterns.', 'Murakkab; Nozik tuzilgan'],
      ['exuberant', 2, 'adjective', 'Full of energy, excitement, and cheerfulness.', 'The crowd gave the returning team an exuberant welcome.', 'Joʻshqin; Shijoatli'],
      ['coherent', 2, 'adjective', 'Logical and well organized; easy to follow.', 'The essay presents a coherent argument supported by clear evidence.', 'Izchil; Mantiqan bogʻlangan'],
      ['tentative', 1, 'adjective', 'Not certain or final; put forward provisionally.', 'The team offered a tentative explanation pending more data.', 'Taxminiy; Qatʼiy boʻlmagan'],
      ['supplant', 3, 'verb', 'Take the place of something, especially by being better.', 'Steam gradually supplanted sail on the longer routes.', 'Oʻrnini egallamoq; Siqib chiqarmoq']
    ];
    var wd = $('.wd'), k = 0, timer = 0, on = false, EVERY = 4200;
    var dots = document.createElement('div'); dots.className = 'wd-dots'; dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML = W.map(function () { return '<i></i>'; }).join(''); wd.appendChild(dots);
    function fill(w) {
      var ex = esc(w[4]).replace(new RegExp('\\b(' + w[0].slice(0, Math.min(7, w[0].length)) + '\\w*)', 'i'), '<em>$1</em>');
      $('small', wd).textContent = 'Level ' + w[1] + ' · ' + w[2];
      $('b', wd).textContent = w[0];
      $('p:not(.ex):not(.uz)', wd).textContent = w[3];
      $('.ex', wd).innerHTML = '“' + ex + '”';
      $('.uz', wd).innerHTML = '<span>UZ</span>' + esc(w[5]);
    }
    function mark() {
      $$('i', dots).forEach(function (d, i) { d.classList.toggle('done', i < k); d.classList.remove('run'); d.style.removeProperty('--t'); });
      var d = $$('i', dots)[k]; void d.offsetWidth; d.style.setProperty('--t', EVERY + 'ms'); if (on) d.classList.add('run');
    }
    function next() {
      wd.classList.add('out');
      setTimeout(function () {
        k = (k + 1) % W.length; fill(W[k]);
        wd.classList.remove('out'); wd.classList.add('pre'); void wd.offsetWidth; wd.classList.remove('pre');
        mark();
      }, 430);
    }
    // keep the card the height of its tallest word, so nothing below it moves
    function reserve() {
      wd.style.minHeight = ''; var h = 0;
      W.forEach(function (w) { fill(w); h = Math.max(h, wd.offsetHeight); });
      fill(W[k]); wd.style.minHeight = h + 'px';
    }
    new IntersectionObserver(function (es) {
      var vis = es[0].isIntersecting; if (vis === on) return; on = vis;
      clearInterval(timer);
      if (vis) { reserve(); mark(); timer = setInterval(next, EVERY); } else mark();
    }, { threshold: 0.5 }).observe(wd);
  })();

  /* ------------------------------------------------------------------ finale: the wordmark rises letter by letter at the end of the page */
  if (motion) (function () {
    var wm = $('.wordmark'), queued = false;
    wm.innerHTML = wm.textContent.split('').map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('');
    var L = $$('span', wm);
    function draw() {
      queued = false;
      var left = document.documentElement.scrollHeight - (scrollY + innerHeight);   // px still to scroll
      var p = Math.max(0, Math.min(1, 1 - left / 320));
      L.forEach(function (s, i) { s.style.setProperty('--q', Math.max(0, Math.min(1, p * 1.7 - i * 0.09)).toFixed(3)); });
    }
    window.addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(draw); } }, { passive: true });
    window.addEventListener('resize', draw);
    draw();
  })();
})();
