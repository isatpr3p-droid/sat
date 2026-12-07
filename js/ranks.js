/* isatprep · leaderboards.
   ranks.html: daily mock boards, the marathon board (average of 3+ mocks), and the Battle league (this week / all-time).
   Also used by Home (IsatRanks.homeCard) for the "Leaderboard" and "Talk to other students" cards.
   Data comes from rk_mock / rk_overall (supabase/ranks.sql) and bm_leaderboard (supabase/battle.sql), members only.
   Views (address hash):  #mock=<test id>  ·  #overall  ·  #week  ·  #all */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  var MOCKS = (window.SAT_CATALOG || []).slice().sort(function (a, b) { return b.n - a.n; });
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rpc(fn, args) { return IsatAccount.rpc(fn, args); }
  function signedIn() { return !!(window.IsatAccount && IsatAccount.on() && IsatAccount.me()); }
  function mockOf(id) { for (var i = 0; i < MOCKS.length; i++) if (MOCKS[i].id === id) return MOCKS[i]; return null; }
  function mockName(id) { var m = mockOf(id); return m ? 'Mock #' + m.n : 'this mock'; }
  var cache = {};
  function load(key, fn, args) {
    var c = cache[key];
    if (c && Date.now() - c.at < 60000) return Promise.resolve(c.data);
    return rpc(fn, args).then(function (d) { cache[key] = { at: Date.now(), data: d }; return d; });
  }
  function boardMock(id) { return load('m:' + id, 'rk_mock', { p_test: id }); }
  function boardOverall() { return load('overall', 'rk_overall', {}); }
  function boardBattle(scope) { return load('b:' + scope, 'bm_leaderboard', { p_scope: scope }); }
  // The newest mock with at least 3 finishers (falls back to the newest one).
  function latestMock() {
    var i = 0;
    function next() {
      if (i >= Math.min(MOCKS.length, 3)) return Promise.resolve(MOCKS[0] ? { id: MOCKS[0].id, data: null } : null);
      var m = MOCKS[i++];
      return boardMock(m.id).then(function (d) { return d && d.n >= 3 ? { id: m.id, data: d } : next(); }, next);
    }
    return next();
  }
  // Monday 00:00 Tashkent (UTC+5): when the weekly Battle league starts again.
  function weekLeft() {
    var t = new Date(Date.now() + 5 * 3600e3), day = (t.getUTCDay() + 6) % 7;
    var reset = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - day + 7) - 5 * 3600e3;
    var s = Math.max(0, reset - Date.now()) / 1000, d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + m + 'm' : m + 'm';
  }
  var MEDAL = ['g', 's', 'b'];
  function who(x) {
    if (!x.name) return '<span class="rk-hidden">Hidden student</span>';
    return x.id ? '<a href="user.html?id=' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a>' : esc(x.name);
  }
  function battleWho(x) { return x.nick ? '<a href="user.html?nick=' + encodeURIComponent(x.nick) + '">' + esc(x.nick) + '</a>' : '—'; }
  function pos(p) { return '<span class="rk-pos' + (p <= 3 ? ' ' + MEDAL[p - 1] : '') + '">' + p + '</span>'; }

  /* ------------------------------------------------------------------ Home cards */
  function mini(rows, kind) {
    if (!rows || !rows.length) return '<p class="rk-none">' + (kind === 'b' ? 'No Quick Match wins yet this week. Be the first.' : 'Nobody has finished it yet.') + '</p>';
    return '<ol class="rk-mini">' + rows.slice(0, 3).map(function (x) {
      return '<li' + (x.me ? ' class="is-me"' : '') + '>' + pos(x.pos) + '<span class="rk-n">' + (kind === 'b' ? battleWho(x) : who(x)) + '</span><b>' + (kind === 'b' ? x.pts + ' pts' : x.total) + '</b></li>';
    }).join('') + '</ol>';
  }
  // Home's "Leaderboard" tile: the latest mock board and this week's Battle league, one at a time (a two-way switch).
  function homeCard(el) {
    if (!el) return;
    if (!signedIn()) { el.innerHTML = ''; return; }
    el.innerHTML = '<section class="bn-tile rk-card"><div class="bn-head"><h3>Leaderboard</h3><a href="ranks.html">See all</a></div>' +
      '<div class="rk-seg" role="tablist" aria-label="Board"><button type="button" role="tab" id="rkTabM" aria-selected="true" aria-controls="rkM" data-b="rkM">Latest mock</button>' +
      '<button type="button" role="tab" aria-selected="false" aria-controls="rkB" data-b="rkB">Battle this week</button></div>' +
      '<div class="rk-col" id="rkM" role="tabpanel"><p class="rk-none">Loading…</p></div><div class="rk-col" id="rkB" role="tabpanel" hidden><p class="rk-none">Loading…</p></div></section>';
    el.querySelector('.rk-seg').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-b]'); if (!b) return;
      el.querySelectorAll('.rk-seg [data-b]').forEach(function (x) {
        var on = x === b, pn = document.getElementById(x.getAttribute('data-b'));
        x.setAttribute('aria-selected', on ? 'true' : 'false'); if (pn) pn.hidden = !on;
      });
    });
    var guest = window.IsatAccount && IsatAccount.isMember && !IsatAccount.isMember();
    latestMock().then(function (lm) {
      var c = document.getElementById('rkM'); if (!c) return;
      if (!lm) { c.innerHTML = '<p class="rk-none">No mocks yet.</p>'; return; }
      var d = lm.data, me = d && d.me, full = 'ranks.html#mock=' + encodeURIComponent(lm.id), tab = document.getElementById('rkTabM');
      if (tab) tab.textContent = mockName(lm.id);
      c.innerHTML = mini(d && d.top, 'm') +
        (me ? '<a class="rk-mebar" href="' + full + '"><span>#' + me.pos + '</span><b>You, of ' + d.n + '</b><b>' + me.total + '</b></a>'
          : '<p class="rk-you">' + (d && d.n ? d.n + ' finished. ' : '') + (guest ? 'Members of the marathon take the daily mocks. <a class="tl" href="index.html">Unlock them</a>'
            : 'Finish it to get your place. <a class="tl" href="' + full + '">See the board</a>') + '</p>');
    }, function () { var c = document.getElementById('rkM'); if (c) c.innerHTML = '<p class="rk-none">Couldn’t load the board.</p>'; });
    boardBattle('week').then(function (b) {
      var c = document.getElementById('rkB'); if (!c) return;
      var me = b && b.me, top = (b && b.top || []).map(function (x) { return { pos: x.pos, nick: x.nick, pts: x.pts, me: !!(me && me.pos && me.pos === x.pos) }; });
      c.innerHTML = mini(top, 'b') +
        (me && me.pos ? '<a class="rk-mebar" href="ranks.html"><span>#' + me.pos + '</span><b>You</b><b>' + me.pts + ' pts</b></a>'
          : '<p class="rk-you">Win a Quick Match to get on the board. <a class="tl" href="battle.html">Play</a></p>') +
        '<p class="rk-you">Resets in ' + weekLeft() + '.</p>';
    }, function () { var c = document.getElementById('rkB'); if (c) c.innerHTML = '<p class="rk-none">Couldn’t load the league.</p>'; });
  }
  // Home's "Talk to other students" card: who's active, the newest Community posts, and the way in.
  function talkCard(el) {
    if (!el) return;
    if (!signedIn()) { el.innerHTML = ''; return; }
    el.innerHTML = '<section class="bn-card ring rk-talk"><div class="bn-kick" id="rkAct">Community</div><h3>Talk to other students</h3>' +
      '<p class="rk-sub">Ask about a question, share your score, or message someone from the board.</p><ul class="rk-posts" id="rkPosts"></ul>' +
      '<div class="rk-acts"><a class="bn-btn sm light" href="community.html">See all posts</a><a class="bn-btn sm" href="community.html#new">Write a post</a></div></section>';
    rpc('rk_teaser', {}).then(function (t) {
      var c = t && t.counts, a = document.getElementById('rkAct');
      if (a && c && c.active) a.innerHTML = '<span class="bn-live"></span>' + c.active + (c.active === 1 ? ' student' : ' students') + ' active today';
    }, function () { });
    rpc('cm_feed', { p_sort: 'new', p_flair: null, p_page: 0 }).then(function (f) {
      var ul = document.getElementById('rkPosts'); if (!ul) return;
      var posts = (f && (f.posts || f)) || [];
      if (!posts.length) { ul.outerHTML = '<p class="rk-none">No posts yet. Be the first.</p>'; return; }
      ul.innerHTML = posts.slice(0, 3).map(function (p) {
        var nm = ((p.author && p.author.name) || '').split(' ')[0], n = p.comments || 0;
        return '<li><a href="community.html#p=' + p.id + '"><i class="rk-av" aria-hidden="true">' + esc((nm || '?').charAt(0).toUpperCase()) + '</i>' +
          '<span><b>' + esc(p.title) + '</b><small>' + (nm ? esc(nm) + ' · ' : '') + n + (n === 1 ? ' comment' : ' comments') + '</small></span></a></li>';
      }).join('');
    }, function () { var ul = document.getElementById('rkPosts'); if (ul) ul.remove(); });
  }

  /* ------------------------------------------------------------------ ranks.html */
  var $app = document.getElementById('app');
  var view = { tab: 'mock', mock: null };
  function header() {
    var tabs = (window.IsatNav && IsatNav.tabs) || [], nm = ((window.IsatAccount && IsatAccount.me()) || {}).first_name || '?';
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '"' + (t.id === 'ranks' ? ' class="on" aria-current="page"' : '') + '>' + t.label + '</a>'; }).join('') + '</nav>' +
      '<a class="me" href="profile.html" aria-label="Your profile">' + esc(nm.charAt(0).toUpperCase()) + '</a></header>';
  }
  function readHash() {
    var h = location.hash, m;
    if ((m = h.match(/^#mock=([A-Za-z0-9_-]+)/)) && mockOf(m[1])) { view.tab = 'mock'; view.mock = m[1]; }
    else if (h === '#overall') view.tab = 'overall';
    else if (h === '#week') view.tab = 'week';
    else if (h === '#all') view.tab = 'all';
    else { view.tab = 'mock'; view.mock = null; }
  }
  function shell(inner) {
    var t = function (id, label, href) { return '<a href="' + href + '" aria-current="' + (view.tab === id) + '">' + label + '</a>'; };
    $app.innerHTML = '<div class="wrap">' + header() +
      '<div class="cap">Leaderboards · updated live</div><h1 class="hello">Ranks</h1>' +
      '<p class="sub">Every finished mock and every Quick Match counts. Climb the board, then say hi to the people around you.</p>' +
      '<nav class="rk-tabs" aria-label="Boards">' + t('mock', 'Daily mocks', '#mock=' + (view.mock || (MOCKS[0] && MOCKS[0].id) || '')) + t('overall', 'Marathon', '#overall') +
        t('week', 'Battle · this week', '#week') + t('all', 'Battle · all-time', '#all') + '</nav>' +
      inner + '<p class="foot">Want to stay private? Switch on <a class="tl" href="profile.html">Hide me from leaderboards</a> on the Me page: you keep your place, your name is hidden.</p></div>';
  }
  // Top 3 on pillars (gold in the middle). In the winter season (html.xmas) the pillars get snow caps; snow is the only seasonal touch.
  var HAT = function (c) { return '<svg class="rk-hat" viewBox="0 0 40 30" aria-hidden="true"><path d="M5 24C8 12 17 3 29 5c3 1 5 5 7 10l-5-1c-3-3-7-3-10 1l-5 9z" fill="' + c + '"/><path d="M9 21c4-7 10-11 17-12" stroke="#fff" stroke-opacity=".28" stroke-width="1.4" fill="none"/><path d="M4 21c9-2 19-2 28 0v6c-9-2-19-2-28 0z" fill="#fff"/><path d="M4 21c9-2 19-2 28 0" stroke="#e4e4e4" stroke-width=".8" fill="none"/><circle cx="36" cy="16" r="3.6" fill="#fff"/></svg>'; };
  var HATS = ['#d33a2c', '#3a74d8', '#2f8f5b'];
  var CAP = '<svg class="rk-cap" viewBox="0 0 120 22" preserveAspectRatio="none" aria-hidden="true"><path d="M0 9c8-6 16-6 22-2s14 4 20 0 16-5 24 0 14 4 20 0 16-4 22 0 10 3 12 2v5H0z" fill="#fff"/><path d="M8 14l2 6 2-6M26 14l1.6 5 1.6-5M44 14l2 7 2-7M63 14l1.6 4.6 1.6-4.6M80 14l2 6.4 2-6.4M99 14l1.6 5 1.6-5M112 14l1.4 4 1.4-4" fill="#fff"/><path d="M0 9c8-6 16-6 22-2s14 4 20 0 16-5 24 0 14 4 20 0 16-4 22 0 10 3 12 2" stroke="#dfe8f2" stroke-width=".8" fill="none"/></svg>';
  var PLACE = ['1st', '2nd', '3rd'];
  function avaLetter(x) { var n = x.nick !== undefined ? x.nick : x.name; return esc(((n || '?').trim().charAt(0) || '?').toUpperCase()); }
  function podium(rows, val) {
    var p = rows.slice(0, 3); if (!p.length) return '';
    return '<div class="rk-podium">' + p.map(function (x, i) {
      var k = Math.min(2, x.pos - 1);
      return '<div class="rk-pod ' + MEDAL[k] + (x.me ? ' is-me' : '') + '"><div class="rk-who"><span class="rk-ava">' + avaLetter(x) + HAT(HATS[k]) + '</span>' +
        '<b class="rk-pn">' + (x.nick !== undefined ? battleWho(x) : who(x)) + '</b><span class="rk-pv">' + val(x) + '</span></div>' +
        '<div class="rk-pillar">' + CAP + '<span class="rk-place">' + PLACE[k] + '</span></div></div>';
    }).join('') + '</div>';
  }
  function table(rows, val, sub, meRow) {
    var body = rows.slice(3).map(function (x) {
      return '<div class="rk-row' + (x.me ? ' is-me' : '') + '">' + pos(x.pos) + '<span class="rk-n">' + (x.nick !== undefined ? battleWho(x) : who(x)) + (sub ? '<small>' + sub(x) + '</small>' : '') + '</span><b>' + val(x) + '</b></div>';
    }).join('');
    return (body ? '<div class="rk-table">' + body + '</div>' : '') + (meRow || '');
  }
  function youBar(text) { return '<div class="rk-youbar">' + text + '</div>'; }
  function screen() {
    readHash();
    if (view.tab === 'mock') {
      var id = view.mock || (MOCKS[0] && MOCKS[0].id);
      if (!id) return shell('<p class="empty">No mocks yet.</p>');
      var chips = '<div class="rk-chips" role="group" aria-label="Mock">' + MOCKS.map(function (m) {
        return '<a href="#mock=' + encodeURIComponent(m.id) + '" aria-current="' + (m.id === id) + '">#' + m.n + (m.tag ? ' <small>' + esc(m.tag) + '</small>' : '') + '</a>';
      }).join('') + '</div>';
      shell(chips + '<div id="rkBoard"><p class="empty">Loading the board…</p></div>');
      boardMock(id).then(function (d) {
        var el = document.getElementById('rkBoard'); if (!el) return;
        var me = d.me, mine = d.top.some(function (x) { return x.me; });
        var val = function (x) { return x.total; }, sub = function (x) { return 'R&amp;W ' + x.rw + ' · Math ' + x.math; };
        el.innerHTML = youBar(me ? 'You’re <b>#' + me.pos + '</b> of ' + d.n + ' on ' + esc(mockName(id)) + ' with <b>' + me.total + '</b>.' :
            d.n + (d.n === 1 ? ' student' : ' students') + ' finished ' + esc(mockName(id)) + '. ' +
            (window.IsatAccount && IsatAccount.isMember && !IsatAccount.isMember()
              ? 'The daily mocks are for marathon members. <a class="tl" href="index.html">Unlock them</a>'      // Google sign-ups can't open a mock yet
              : '<a class="tl" href="index.html?t=' + encodeURIComponent(id) + '">Take it</a> to get your place.')) +
          (d.top.length ? podium(d.top, val) + table(d.top, val, sub, me && !mine ? '<div class="rk-row is-me sep">' + pos(me.pos) + '<span class="rk-n">You<small>R&amp;W ' + me.rw + ' · Math ' + me.math + '</small></span><b>' + me.total + '</b></div>' : '')
            : '<p class="empty">Nobody has finished this mock yet.</p>');
      }, failed);
    } else if (view.tab === 'overall') {
      shell('<div id="rkBoard"><p class="empty">Loading the board…</p></div>');
      boardOverall().then(function (d) {
        var el = document.getElementById('rkBoard'); if (!el) return;
        var me = d.me || {}, mine = d.top.some(function (x) { return x.me; });
        var val = function (x) { return x.avg + '<small> avg</small>'; }, sub = function (x) { return x.mocks + ' mocks · best ' + x.best; };
        el.innerHTML = youBar(me.pos ? 'You’re <b>#' + me.pos + '</b> of ' + d.n + ' with an average of <b>' + me.avg + '</b> over ' + me.mocks + ' mocks.'
            : 'The marathon board ranks everyone by their average score over 3 or more mocks. ' + (me.mocks ? 'You’ve finished ' + me.mocks + '; ' + (3 - me.mocks) + ' more to join.' : 'Finish 3 mocks to join.')) +
          (d.top.length ? podium(d.top, val) + table(d.top, val, sub, me.pos && !mine ? '<div class="rk-row is-me sep">' + pos(me.pos) + '<span class="rk-n">You<small>' + me.mocks + ' mocks · best ' + me.best + '</small></span><b>' + me.avg + '<small> avg</small></b></div>' : '')
            : '<p class="empty">Nobody has 3 finished mocks yet.</p>');
      }, failed);
    } else {
      var sc = view.tab;
      shell('<div id="rkBoard"><p class="empty">Loading the league…</p></div>');
      boardBattle(sc).then(function (b) {
        var el = document.getElementById('rkBoard'); if (!el) return;
        var rows = (b.top || []).map(function (x) { return { pos: x.pos, nick: x.nick, pts: x.pts, rating: x.rating, me: !!(b.me && b.me.pos && b.me.pos === x.pos) }; });
        var val = sc === 'week' ? function (x) { return x.pts + '<small> pts</small>'; } : function (x) { return x.rating; };
        var me = b.me;
        el.innerHTML = youBar((me && me.pos ? 'You’re <b>#' + me.pos + '</b>' + (sc === 'week' ? ' this week with ' + me.pts + ' pts.' : ' with a rating of ' + me.pts + '.') : 'Win a Quick Match to get on this board.') +
            (sc === 'week' ? ' The league resets in <b>' + weekLeft() + '</b>.' : '') + ' <a class="tl" href="battle.html">Play now</a>') +
          (rows.length ? podium(rows, val) + table(rows, val, null, '') : '<p class="empty">' + (sc === 'week' ? 'No Quick Match wins yet this week. Be the first!' : 'No ranked players yet.') + '</p>') +
          (sc === 'week' ? '<p class="rk-note">Quick Match win = 3 pts, draw = 1.</p>' : '');
      }, failed);
    }
  }
  function failed() { var el = document.getElementById('rkBoard'); if (el) el.innerHTML = '<p class="empty">Couldn’t load the board. Check your connection and try again.</p>'; }

  window.IsatRanks = { homeCard: homeCard, talkCard: talkCard, mock: boardMock };

  if (document.body.getAttribute('data-page') !== 'ranks' || !$app) return;
  if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = '<div class="wrap">' + header() + '<p class="empty">Leaderboards need the Telegram login.</p></div>'; return; }
  IsatGate(function () {
    window.addEventListener('hashchange', function () { screen(); window.scrollTo(0, 0); });
    screen();
  });
})();
