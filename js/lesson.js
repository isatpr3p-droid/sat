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
  window.IsatLessons = { sec: sec, of: of, any: any, skills: skills, live: live, check: check, cached: cached, minutes: minutes, thumb: thumb, thumbHTML: thumbHTML, play: play, frame: frame };
})();
