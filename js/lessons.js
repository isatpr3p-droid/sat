/* isatprep · Lessons (lessons.html): every approved lesson video, by section and skill, with how far you got in each.
   A video opens the lesson player (lesson.html), which stops at set moments to ask a question below the video.
   Videos and stops: js/lessons-data.js (build/lessons/make_lessons.mjs). Progress: IsatLessons.store() (this device).
   Signed-out visitors see the page too; the player keeps its check questions for signed-in students. */
(function () {
  'use strict';
  var L = window.IsatLessons, CFG = window.SAT_CONFIG || {};
  var app = document.getElementById('app');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }

  // The real test's order: domain, then skill.
  var DOMAINS = {
    rw: [['Craft and Structure', ['Words in Context', 'Text Structure and Purpose', 'Cross-Text Connections']],
      ['Information and Ideas', ['Central Ideas and Details', 'Command of Evidence', 'Inferences']],
      ['Standard English Conventions', ['Boundaries', 'Form, Structure, and Sense']],
      ['Expression of Ideas', ['Transitions', 'Rhetorical Synthesis']]],
    math: [['Algebra', ['Linear equations in one variable', 'Linear functions', 'Linear equations in two variables', 'Systems of two linear equations in two variables', 'Linear inequalities in one or two variables']],
      ['Advanced Math', ['Equivalent expressions', 'Nonlinear equations in one variable and systems of equations in two variables', 'Nonlinear functions']],
      ['Problem-Solving and Data Analysis', ['Ratios, rates, proportional relationships, and units', 'Percentages', 'One-variable data: Distributions and measures of center and spread',
        'Two-variable data: Models and scatterplots', 'Probability and conditional probability', 'Inference from sample statistics and margin of error', 'Evaluating statistical claims: Observational studies and experiments']],
      ['Geometry and Trigonometry', ['Area and volume', 'Lines, angles, and triangles', 'Right triangles and trigonometry', 'Circles']]]
  };
  var short = L.short;
  var PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
  var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

  function name() {
    var n = (get('isatprep:name') || '').trim();
    if (!n) { try { var b = JSON.parse(get('isatprep:battle:profile') || 'null'); n = b && b.nick ? b.nick : ''; } catch (e) { } }
    return n.split(/\s+/)[0].slice(0, 24);
  }
  function header(guest) {
    var tabs = (window.IsatNav && IsatNav.tabs) || [], nm = name();
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '"' + (t.id === 'practice' ? ' class="on" aria-current="page"' : '') + '>' + t.label + '</a>'; }).join('') + '</nav>' +
      (guest ? '<a class="btn ls-in" href="welcome.html?next=lessons.html">Sign in</a>'
        : '<a class="me" href="profile.html" aria-label="Your profile">' + esc((nm || '?').charAt(0).toUpperCase()) + '</a>') + '</header>';
  }
  function mins(n) { return n + ' min'; }
  function stopsText(v) {
    var t = (v.st || []).filter(function (s) { return s.k === 'try'; }).length, c = (v.st || []).length - t;
    var bits = []; if (t) bits.push(t + ' to try'); if (c) bits.push(c + ' check' + (c > 1 ? 's' : ''));
    return bits.join(' · ');
  }
  function videoTile(v, sk, i, S) {
    var p = L.progress(v, S), pct = p.of ? Math.round(100 * p.seen / p.of) : (p.at ? 30 : 0);
    var state = p.fin ? '<span class="lt-done">' + CHECK + 'Done' + (p.graded ? ' · ' + p.right + '/' + p.graded + ' right' : '') + '</span>'
      : p.seen || p.at ? '<span class="lt-go">Continue</span>' : '';
    return '<a class="lt" href="lesson.html?v=' + encodeURIComponent(v.id) + '&sk=' + encodeURIComponent(sk) + '">' +
      '<span class="lt-img"><img src="' + L.thumb(v.id) + '" alt="" loading="lazy" decoding="async"><span class="lt-play">' + PLAY + '</span><span class="lt-len">' + mins(v.m) + '</span>' +
      ((p.seen || p.at) && !p.fin ? '<span class="lt-bar"><i style="width:' + Math.max(6, pct) + '%"></i></span>' : '') + '</span>' +
      '<span class="lt-txt"><b>Video ' + (i + 1) + '</b><small>' + esc(stopsText(v) || 'Watch and take notes') + '</small>' + state + '</span></a>';
  }
  function skillRow(sk, S) {
    var vids = L.live(sk); if (!vids.length) return '';
    var all = vids.map(function (v) { return L.progress(v, S); }), done = all.filter(function (p) { return p.fin; }).length;
    return '<section class="ls-skill"><h3>' + esc(short(sk)) + (done ? '<span class="ls-n">' + done + '/' + vids.length + ' watched</span>' : '') + '</h3>' +
      '<div class="ls-vids">' + vids.map(function (v, i) { return videoTile(v, sk, i, S); }).join('') + '</div></section>';
  }
  function continueCard(S) {
    var last = S.last && L.find(S.last.id, S.last.sk); if (!last) return '';
    var p = L.progress(last.v, S); if (p.fin) return '';
    var i = L.of(last.sk).indexOf(last.v);
    return '<a class="ls-cont" href="lesson.html?v=' + encodeURIComponent(last.v.id) + '&sk=' + encodeURIComponent(last.sk) + '">' +
      '<span class="lt-img"><img src="' + L.thumb(last.v.id) + '" alt="" decoding="async"><span class="lt-play">' + PLAY + '</span></span>' +
      '<span class="ls-cont-t"><span class="cap">Continue</span><b>' + esc(short(last.sk)) + '</b><small>Video ' + (i + 1) + (p.of ? ' · ' + p.seen + ' of ' + p.of + ' stops' : '') + '</small></span>' + ARROW + '</a>';
  }
  function render(guest) {
    var q = new URLSearchParams(location.search), sec = q.get('sec') === 'math' || (!q.get('sec') && get('isatprep:lessons:sec') === 'math') ? 'math' : 'rw';
    var S = L.store(), n = 0, m = 0;
    L.skills().forEach(function (sk) { L.of(sk).forEach(function (v) { n++; m += v.m || 0; }); });
    app.innerHTML = '<div class="wrap ls">' + header(guest) +
      '<a class="ls-back" href="practice.html">' + ARROW + 'Practice</a>' +
      '<h1 class="hello">Lessons.<span>Videos that stop to ask you.</span></h1>' +
      '<p class="sub">' + n + ' short videos, two for every skill. Each one pauses so you can try the question before the teacher solves it, then checks you with a question of our own.</p>' +
      continueCard(S) +
      '<div class="ls-seg" role="tablist">' +
        '<button type="button" role="tab" data-sec="rw" aria-selected="' + (sec === 'rw') + '"' + (sec === 'rw' ? ' class="on"' : '') + '>Reading and Writing</button>' +
        '<button type="button" role="tab" data-sec="math" aria-selected="' + (sec === 'math') + '"' + (sec === 'math' ? ' class="on"' : '') + '>Math</button></div>' +
      DOMAINS[sec].map(function (d) {
        var rows = d[1].map(function (sk) { return skillRow(sk, S); }).join('');
        return rows ? '<h2 class="ls-dom">' + esc(d[0]) + '</h2>' + rows : '';
      }).join('') +
      '<p class="foot">Lesson videos are from YouTube. Your progress is saved on this device.</p></div>';
  }
  app.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-sec]'); if (!b) return;
    var sec = b.getAttribute('data-sec'); set('isatprep:lessons:sec', sec);
    history.replaceState(null, '', 'lessons.html?sec=' + sec);
    render(GUEST);
  });
  var GUEST = false;
  if (!L || !L.any()) { app.innerHTML = '<div class="wrap">' + header(false) + '<p class="sub">Lessons are being updated. Try again soon.</p></div>'; return; }
  (window.IsatGate || function (f) { f(); })(function () { GUEST = false; render(false); }, function () { GUEST = true; render(true); });
})();
