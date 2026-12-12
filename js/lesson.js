/* isatprep · lesson videos: helpers shared by Practice, Shorts and Admin.
   The approved list is js/lessons-data.js (window.ISAT_LESSONS, written by build/lessons/make.py from the list the
   site owner approved): for each skill 1–3 YouTube videos { id, m: minutes }. Our own text never names a channel.
   Videos play in YouTube's privacy-enhanced player (youtube-nocookie.com) and only load after a tap.
   A video that was removed or can't be embedded any more is skipped: YouTube's oEmbed answers 401/403/404 for those.
   The answer is kept on this device for a day, so each video is checked at most once a day per person; Admin checks
   them all fresh and lists the lessons that need a new video. */
(function () {
  'use strict';
  var KEY = 'isatprep:vid:', DAY = 86400000;
  function data() { return (window.ISAT_LESSONS && window.ISAT_LESSONS.skills) || {}; }
  function of(sk) { return data()[sk] || []; }
  function any() { return Object.keys(data()).length > 0; }
  function skills() { return Object.keys(data()); }
  function cached(id) {
    try { var v = JSON.parse(localStorage.getItem(KEY + id) || 'null'); if (v && Date.now() - v.t < DAY) return v.s; } catch (e) { }
    return '';
  }
  // 'ok', 'dead' or '' (unknown: offline, or YouTube didn't answer). cb(state).
  function check(id, cb, fresh) {
    var c = fresh ? '' : cached(id); if (c) { cb(c); return; }
    if (!window.fetch) { cb(''); return; }
    fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) {
        var s = r.status === 200 ? 'ok' : (r.status === 400 || r.status === 401 || r.status === 403 || r.status === 404) ? 'dead' : '';
        if (s) try { localStorage.setItem(KEY + id, JSON.stringify({ s: s, t: Date.now() })); } catch (e) { }
        cb(s);
      }, function () { cb(''); });
  }
  // The videos of a skill that aren't known to be dead.
  function live(sk) { return of(sk).filter(function (v) { return cached(v.id) !== 'dead'; }); }
  function minutes(list) { return list.reduce(function (t, v) { return t + (v.m || 0); }, 0); }
  function thumb(id) { return 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/hqdefault.jpg'; }
  function frame(id) {
    var f = document.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0&playsinline=1&modestbranding=1';
    f.title = 'Lesson video';
    f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
    f.setAttribute('allowfullscreen', '');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    return f;
  }
  // A tappable thumbnail; data-lv carries the id. The page swaps it for frame(id) on tap.
  function thumbHTML(v, label) {
    var id = String(v.id).replace(/[^A-Za-z0-9_-]/g, '');
    return '<button type="button" class="lv-thumb" data-lv="' + id + '" aria-label="Play ' + (label || 'video') + '">' +
      '<img src="' + thumb(id) + '" alt="" loading="lazy" decoding="async">' +
      '<span class="lv-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></span>' +
      (v.m ? '<span class="lv-len">' + v.m + ' min</span>' : '') + '</button>';
  }
  function play(btn) {
    var id = btn.getAttribute('data-lv'), wrap = document.createElement('div');
    wrap.className = 'lv-frame'; wrap.appendChild(frame(id));
    btn.parentNode.replaceChild(wrap, btn);
    return id;
  }
  // which section a skill belongs to (lesson lists are keyed by skill name only)
  var RW = ['Central Ideas and Details', 'Command of Evidence', 'Inferences', 'Words in Context', 'Text Structure and Purpose', 'Cross-Text Connections',
    'Rhetorical Synthesis', 'Transitions', 'Boundaries', 'Form, Structure, and Sense'];
  function sec(sk) { return RW.indexOf(sk) >= 0 ? 'rw' : 'math'; }
  // The lesson pages (lessons.html, lesson.html): where each video was left and how its stops went, on this device.
  // { v: { <video id>: { at: seconds, s: { <stop time>: 1 right | 2 wrong | 3 skipped | 4 seen }, fin: 1 } }, last: { id, sk } }
  // Long official skill names, shortened for rows and headings.
  var SHORT = { 'Systems of two linear equations in two variables': 'Systems of linear equations', 'Linear inequalities in one or two variables': 'Linear inequalities',
    'Nonlinear equations in one variable and systems of equations in two variables': 'Nonlinear equations', 'Ratios, rates, proportional relationships, and units': 'Ratios, rates and units',
    'One-variable data: Distributions and measures of center and spread': 'One-variable data', 'Two-variable data: Models and scatterplots': 'Two-variable data',
    'Probability and conditional probability': 'Probability', 'Inference from sample statistics and margin of error': 'Margin of error',
    'Evaluating statistical claims: Observational studies and experiments': 'Studies and experiments' };
  function short(sk) { return SHORT[sk] || sk; }
  var PKEY = 'isatprep:lessons';
  function store() { try { var s = JSON.parse(localStorage.getItem(PKEY) || 'null'); if (s && s.v) return s; } catch (e) { } return { v: {} }; }
  function keep(s) { try { localStorage.setItem(PKEY, JSON.stringify(s)); } catch (e) { } }
  // A video and the skill it is listed under (the given skill first: two skills can share a video).
  function find(id, sk) {
    var d = data(), list = sk && d[sk] ? [sk].concat(Object.keys(d)) : Object.keys(d);
    for (var i = 0; i < list.length; i++) { var v = (d[list[i]] || []).filter(function (x) { return x.id === id; })[0]; if (v) return { v: v, sk: list[i] }; }
    return null;
  }
  // How far a video has got: stops answered (any way) out of its stops, and whether it was watched to the end.
  function progress(v, S) {
    var p = (S || store()).v[v.id] || {}, st = v.st || [], seen = st.filter(function (s) { return p.s && p.s[s.t]; }).length;
    return { seen: seen, of: st.length, right: st.filter(function (s) { return p.s && p.s[s.t] === 1; }).length,
      graded: st.filter(function (s) { return p.s && (p.s[s.t] === 1 || p.s[s.t] === 2); }).length, fin: !!p.fin, at: p.at || 0 };
  }
  window.IsatLessons = { sec: sec, of: of, any: any, skills: skills, live: live, check: check, cached: cached, minutes: minutes, thumb: thumb, thumbHTML: thumbHTML, play: play, frame: frame,
    store: store, keep: keep, find: find, progress: progress, short: short, pack: function () { return (window.ISAT_LESSONS && window.ISAT_LESSONS.pack) || '1'; } };
})();
