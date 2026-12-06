/* isatprep · landing page (welcome.html). Logged-out visitors from any page land here (account.js sends them with
   ?next=<page>). The login buttons use account.js ([data-acct="google"] / [data-acct="login"]). This file fills in the
   live numbers, runs the sample questions and the scroll animations, and finishes a Google sign-in (?code=…). */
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

  /* ------------------------------------------------------------------ latest mock */
  var cat = (window.SAT_CATALOG || []).slice().sort(function (a, b) { return (b.n || 0) - (a.n || 0); });
  if (cat.length) {
    var last = cat[0];
    $('#nMocks').setAttribute('data-count', cat.length);
    $('#nMocks').textContent = cat.length;
    $('#liveMock span:last-child').textContent = 'Mock #' + last.n + ' is out · ' + (last.questions || 98) + ' questions';
    $('#repMock').textContent = 'Mock #' + last.n;
  }

  /* ------------------------------------------------------------------ count-up numbers */
  function countUp(el) {
    var to = +el.getAttribute('data-count') || 0, from = +el.getAttribute('data-from') || 0, plus = el.hasAttribute('data-plus') ? '+' : '';
    if (!to) return;
    if (calm) { el.textContent = fmt(to) + plus; return; }
    var t0 = null, dur = 1200;
    var step = function (t) {
      if (t0 == null) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(from + (to - from) * e)) + (k === 1 ? plus : '');
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(function () { el.textContent = fmt(to) + plus; }, dur + 600);   // lands on the real number even if frames are throttled
  }

  /* ------------------------------------------------------------------ live numbers (rk_teaser: no usernames) */
  function paintLive(t) {
    var c = (t && t.counts) || {};
    if (+c.members > 0) {
      var m = $('#nMembers b'); m.setAttribute('data-count', c.members); m.textContent = fmt(c.members);
      if (seen.nums) countUp(m);
    } else $('#nMembers').hidden = true;
    $('#bActive').textContent = fmt(c.active);
    $('#bMocks').textContent = fmt(c.mocks);
    $('#bMsgs').textContent = fmt(c.messages);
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
  var cur = 0;
  function drawQ(i) {
    cur = i;
    var d = QS[i], L = 'ABCD';
    $('#sampleQ').innerHTML =
      '<div class="q-top"><span class="cap">' + d.sec + '</span><span class="cap">' + d.skill + '</span></div>' +
      '<div class="q-body">' + (d.pass ? '<div class="q-pass">' + d.pass + '</div>' : '') +
      '<p class="q-stem">' + d.stem + '</p>' +
      '<div class="q-ch">' + d.ch.map(function (c, k) { return '<button type="button" data-k="' + k + '"><span class="l">' + L[k] + '</span><span>' + c + '</span><span class="m"></span></button>'; }).join('') + '</div>' +
      '<div class="q-out"></div></div>';
    $$('[role="tab"]', $('.wl-tabs')).forEach(function (b) { b.setAttribute('aria-selected', String(+b.getAttribute('data-q') === i)); });
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('.wl-tabs [data-q]');
    if (t) return drawQ(+t.getAttribute('data-q'));
    var b = ev.target.closest('.q-ch button');
    if (b && !b.disabled) {
      var d = QS[cur], k = +b.getAttribute('data-k');
      $$('.q-ch button').forEach(function (x) {
        var j = +x.getAttribute('data-k'); x.disabled = true;
        if (j === d.a) { x.classList.add('right'); x.querySelector('.m').textContent = 'Correct'; }
        else if (j === k) { x.classList.add('wrong'); x.querySelector('.m').textContent = 'Your pick'; }
      });
      var other = cur === 0 ? 1 : 0;
      $('.q-out').innerHTML = '<div class="q-ex"><p>' + (k === d.a ? 'Nice. ' : 'Not quite. ') + d.ex + '</p>' +
        '<div class="q-again"><button type="button" data-q="' + other + '">Try the ' + (other ? 'Math' : 'Reading & Writing') + ' one</button><button type="button" data-redo>Answer again</button></div></div>';
      return;
    }
    var o = ev.target.closest('.q-again [data-q]'); if (o) return drawQ(+o.getAttribute('data-q'));
    if (ev.target.closest('[data-redo]')) return drawQ(cur);
  });
  drawQ(0);

  /* ------------------------------------------------------------------ top bar line, scroll reveal, animations */
  var bar = $('.wl-bar');
  var onScroll = function () { bar.classList.toggle('scrolled', window.scrollY > 8); };
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  var seen = {};
  var anim = [$('.wl-report'), $('.wl-skills'), $('.wl-vs')].filter(Boolean);
  if (!calm) anim.forEach(function (el) { el.classList.add('pre'); });
  $$('.wl-head, .wl-flow, .wl-feat, .wl-card, .wl-vs, .wl-plan, .wl-path li, .wl-q').forEach(function (el) { if (!calm) el.classList.add('rv'); });
  if (!('IntersectionObserver' in window)) {
    $$('.rv').forEach(function (el) { el.classList.add('in'); }); anim.forEach(function (el) { el.classList.remove('pre'); });
    return;
  }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      var el = e.target; io.unobserve(el);
      el.classList.add('in'); el.classList.remove('pre');
      if (el.classList.contains('wl-nums')) { seen.nums = 1; $$('[data-count]', el).forEach(countUp); }
      if (el.classList.contains('wl-report')) countUp($('.wr-score b'));
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  $$('.rv').concat(anim, [$('.wl-nums')]).forEach(function (el) { io.observe(el); });
})();
