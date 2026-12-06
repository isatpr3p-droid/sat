/* isatprep · landing page (welcome.html). Logged-out visitors from any page land here (account.js sends them with
   ?next=<page>). The login buttons use account.js ([data-acct="google"] / [data-acct="login"]). This file finishes a
   Google sign-in (?code=…), fills in today's date, the latest mock and the live numbers, runs the routing slider and
   the phone sign-in bar, and fades sections in. Snow, lights, hat, holly and stocking come from js/xmas.js + css/xmas.css. */
(function () {
  'use strict';
  var A = window.IsatAccount, CFG = window.SAT_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (n) { return (+n || 0).toLocaleString('en-US'); };
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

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

  /* ------------------------------------------------------------------ light / dark switch (the same isatprep:theme as inside) */
  var root = document.documentElement, tb = $('#themeBtn'), meta = $('meta[name="theme-color"]');
  function isDark() { return root.getAttribute('data-theme') === 'dark'; }
  function paintTheme() {
    tb.setAttribute('aria-label', isDark() ? 'Switch to light mode' : 'Switch to dark mode');
    if (meta) meta.setAttribute('content', isDark() ? '#121312' : '#f7f7f5');
  }
  tb.addEventListener('click', function () {
    var t = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('isatprep:theme', t); } catch (e) { }
    if (!calm) { root.classList.add('th-anim'); clearTimeout(tb._t); tb._t = setTimeout(function () { root.classList.remove('th-anim'); }, 450); }
    root.setAttribute('data-theme', t); paintTheme();
  });
  window.addEventListener('storage', function (ev) {   // switched in another tab
    if (ev.key === 'isatprep:theme') { root.setAttribute('data-theme', ev.newValue === 'dark' ? 'dark' : 'light'); paintTheme(); }
  });
  paintTheme();

  // the stocking hangs on the first sign-in button you can see (Google, or Telegram when Google is off)
  var first = $$('.hero .cta .btn').filter(function (b) { return !b.hidden; })[0];
  if (first) first.classList.add('xm-stocking');

  /* ------------------------------------------------------------------ today's date and the latest mock */
  try { $('#today').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { }
  var cat = (window.SAT_CATALOG || []).slice().sort(function (a, b) { return (b.n || 0) - (a.n || 0); });
  if (cat.length) {
    var last = cat[0], name = last.label && last.label !== 'Daily mock' ? last.label : '';
    $('#nMocks').textContent = cat.length;
    $('#liveMock span:last-child').textContent = 'Mock #' + last.n + ' is open' + (name ? ' · ' + name : '') + ' · ' + (last.questions || 98) + ' questions';
    $('#repMock').textContent = 'Mock #' + last.n;
  }

  /* ------------------------------------------------------------------ live numbers (rk_teaser: first names + initial only) */
  function noMembers() { $('#nMembers').hidden = true; $('.nums').classList.add('three'); }
  function paintLive(t) {
    var c = (t && t.counts) || {};
    if (+c.members > 0) $('#nMembers b').textContent = fmt(c.members); else noMembers();
    $('#bActive').textContent = fmt(c.active); $('#bMocks').textContent = fmt(c.mocks); $('#bMsgs').textContent = fmt(c.messages);
    var row = function (list, val) {
      return '<ol>' + list.map(function (x) { return '<li><span class="bd-pos p' + x.pos + '">' + x.pos + '</span><span>' + esc(x.name) + '</span><b>' + esc(val(x)) + '</b></li>'; }).join('') + '</ol>';
    };
    var mk = (t && t.mock) || [], bt = (t && t.battle) || [], ent = cat.filter(function (e) { return t && e.id === t.test; })[0];
    $('#bLists').innerHTML =
      (mk.length ? '<div><span class="cap">' + (ent ? 'Mock #' + ent.n : 'Latest mock') + ' · top 3</span>' + row(mk, function (x) { return x.total; }) + '</div>' : '') +
      (bt.length ? '<div><span class="cap">Battle league · this week</span>' + row(bt, function (x) { return x.pts + ' pts'; }) + '</div>' : '');
  }
  if (A && A.on()) A.teaser().then(paintLive, function () { noMembers(); $('#liveBoard').hidden = true; });
  else { noMembers(); $('#liveBoard').hidden = true; }

  /* ------------------------------------------------------------------ adaptive routing slider (same rule and formula as the mock: js/core.js) */
  var SIM = { rw: { n: 27, cut: 18 }, math: { n: 22, cut: 15 } }, simSec = 'rw';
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
    $('#simRoute').textContent = hard ? 'Harder' : 'Easier';
    $('#simScore').textContent = '~' + est;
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

  /* ------------------------------------------------------------------ phone sign-in bar: after the hero buttons, not over the sign-in sections */
  var dock = $('#dock'), heroCta = $('.hero .cta'), endZone = [$('#join'), $('.final')];
  function onScroll() {
    var r = heroCta.getBoundingClientRect();
    var show = r.bottom < 0 && !endZone.some(function (el) { var b = el.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; });
    if (dock.classList.contains('show') === show) return;
    dock.classList.toggle('show', show);
    dock.setAttribute('aria-hidden', String(!show));
    $$('button', dock).forEach(function (b) { b.tabIndex = show ? 0 : -1; });
  }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ------------------------------------------------------------------ bars fill once, sections fade in */
  requestAnimationFrame(function () { requestAnimationFrame(function () { $('.rp-secs').classList.add('go'); }); });
  if (calm || !('IntersectionObserver' in window)) { $('.sk').classList.add('go'); return; }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('in'); io.unobserve(e.target);
      var sk = e.target.querySelector && e.target.querySelector('.sk'); if (sk) sk.classList.add('go');
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
  $$('.sec .head, .sec .card, .sec .plans > .card').forEach(function (el) {
    var top = el.getBoundingClientRect().top;
    if (top < innerHeight) { var sk = el.querySelector('.sk'); if (sk) sk.classList.add('go'); return; }   // already on screen: no fade
    el.classList.add('rv'); io.observe(el);
  });
})();
