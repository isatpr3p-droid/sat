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
  // Top 3 on pillars (gold in the middle). In the winter season (html.xmas) the pillars get snow caps and the avatars Santa hats.
  var HAT = function (c) { return '<svg class="rk-hat" viewBox="0 0 40 30" aria-hidden="true"><path d="M5 24C8 12 17 3 29 5c3 1 5 5 7 10l-5-1c-3-3-7-3-10 1l-5 9z" fill="' + c + '"/><path d="M9 21c4-7 10-11 17-12" stroke="#fff" stroke-opacity=".28" stroke-width="1.4" fill="none"/><path d="M4 21c9-2 19-2 28 0v6c-9-2-19-2-28 0z" fill="#fff"/><path d="M4 21c9-2 19-2 28 0" stroke="#e4e4e4" stroke-width=".8" fill="none"/><circle cx="36" cy="16" r="3.6" fill="#fff"/></svg>'; };
  var HATS = ['#d33a2c', '#3a74d8', '#2f8f5b'];
  var CAP = '<svg class="rk-cap" viewBox="0 0 120 22" preserveAspectRatio="none" aria-hidden="true"><path d="M0 9c8-6 16-6 22-2s14 4 20 0 16-5 24 0 14 4 20 0 16-4 22 0 10 3 12 2v5H0z" fill="#fff"/><path d="M8 14l2 6 2-6M26 14l1.6 5 1.6-5M44 14l2 7 2-7M63 14l1.6 4.6 1.6-4.6M80 14l2 6.4 2-6.4M99 14l1.6 5 1.6-5M112 14l1.4 4 1.4-4" fill="#fff"/><path d="M0 9c8-6 16-6 22-2s14 4 20 0 16-5 24 0 14 4 20 0 16-4 22 0 10 3 12 2" stroke="#dfe8f2" stroke-width=".8" fill="none"/></svg>';
  var PLACE = ['1st', '2nd', '3rd'];
  function avaLetter(x) { var n = x.nick !== undefined ? x.nick : x.name; return esc(((n || '?').trim().charAt(0) || '?').toUpperCase()); }
  // ---- winter season: the top 3 glow in the windows of a snowy log cabin (light mode: dusk; night mode: stars and moon)
  var MET = { 1: ['#fbe7a1', '#e2bd4e', '#a87d14'], 2: ['#f6f8fa', '#c3cad1', '#7f8890'], 3: ['#f3c9a3', '#c98a57', '#8c5426'] };
  function cabin(rows, val) {
    var p = rows.slice(0, 3); if (!p.length) return '';
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var C = dark ? { sky: ['#070d1c', '#13223f', '#24375e'], hill1: '#1a2a44', hill2: '#22365a', snow: '#dfe7f1', snowSh: '#9fb0c6', pine: '#0f2a22', pine2: '#163a2e', wood: '#4a3322', wood2: '#33231a', wood3: '#5e422c', stone: '#4b4f57', stone2: '#3a3d44', ground: '#c9d5e3', glowA: .55 }
                 : { sky: ['#9fc3e0', '#d9e4ef', '#f6dcc6'], hill1: '#c3d4e4', hill2: '#a9bfd4', snow: '#ffffff', snowSh: '#c9d8e8', pine: '#2f5a49', pine2: '#3f7260', wood: '#8a5a3a', wood2: '#6b4429', wood3: '#a06c47', stone: '#8d9199', stone2: '#6f737b', ground: '#f4f8fc', glowA: .28 };
    var W = 640, H = 330, ORDER = [{ r: 2, cx: 150, w: 92, h: 78, y: 140 }, { r: 1, cx: 320, w: 116, h: 94, y: 124 }, { r: 3, cx: 490, w: 88, h: 72, y: 146 }];
    var byPos = {}; p.forEach(function (x) { byPos[Math.min(3, x.pos)] = byPos[Math.min(3, x.pos)] || x; });
    var g = '';
    // defs
    g += '<defs><linearGradient id="ckSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + C.sky[0] + '"/><stop offset=".6" stop-color="' + C.sky[1] + '"/><stop offset="1" stop-color="' + C.sky[2] + '"/></linearGradient>' +
      '<pattern id="ckLogs" width="64" height="20" patternUnits="userSpaceOnUse"><rect width="64" height="20" fill="' + C.wood + '"/><rect y="0" width="64" height="5" fill="' + C.wood3 + '" opacity=".5"/><path d="M0 19.2h64" stroke="' + C.wood2 + '" stroke-width="1.6"/><path d="M8 9q10 -2 20 0M38 12q8 -2 16 0" stroke="' + C.wood2 + '" stroke-width=".7" fill="none" opacity=".6"/></pattern>' +
      '<pattern id="ckStone" width="22" height="14" patternUnits="userSpaceOnUse"><rect width="22" height="14" fill="' + C.stone + '"/><path d="M0 7h22M11 0v7M4 7v7M17 7v7" stroke="' + C.stone2 + '" stroke-width="1.2"/></pattern>' +
      [1, 2, 3].map(function (r) { var m = MET[r]; return '<linearGradient id="ckM' + r + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + m[0] + '"/><stop offset=".45" stop-color="' + m[1] + '"/><stop offset="1" stop-color="' + m[2] + '"/></linearGradient>' +
        '<radialGradient id="ckL' + r + '" cx="50%" cy="42%" r="72%"><stop offset="0" stop-color="#fff6d6"/><stop offset=".5" stop-color="' + (r === 1 ? '#ffcf5a' : r === 2 ? '#f6d9a2' : '#f4b57c') + '"/><stop offset="1" stop-color="' + (r === 1 ? '#d6851c' : r === 2 ? '#c69a58' : '#b56832') + '"/></radialGradient>'; }).join('') +
      '<radialGradient id="ckSpill" cx="50%" cy="0%" r="100%"><stop offset="0" stop-color="#ffd37a" stop-opacity=".75"/><stop offset="1" stop-color="#ffd37a" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="ckSun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="' + (dark ? '#fdf6dc' : '#fff1d6') + '"/><stop offset="1" stop-color="' + (dark ? '#fdf6dc' : '#ffd9b0') + '" stop-opacity="0"/></radialGradient></defs>';
    // sky, moon/sun, stars or clouds
    g += '<rect width="' + W + '" height="' + H + '" fill="url(#ckSky)"/>';
    if (dark) {
      for (var i = 0; i < 34; i++) g += '<circle class="ck-tw" cx="' + ((i * 83) % W) + '" cy="' + (8 + (i * 47) % 120) + '" r="' + (.6 + (i % 3) * .45) + '" fill="#fff" style="animation-delay:' + (i % 7) * .4 + 's"/>';
      g += '<circle cx="548" cy="52" r="34" fill="url(#ckSun)" opacity=".5"/><circle cx="548" cy="52" r="15" fill="#f6efd2"/><circle cx="555" cy="47" r="13" fill="' + C.sky[0] + '" opacity=".92"/>';
    } else {
      g += '<circle cx="96" cy="176" r="70" fill="url(#ckSun)" opacity=".9"/>' +
        '<g fill="#fff" opacity=".75"><ellipse cx="470" cy="46" rx="44" ry="11"/><ellipse cx="498" cy="38" rx="26" ry="11"/><ellipse cx="160" cy="58" rx="36" ry="9"/><ellipse cx="182" cy="51" rx="20" ry="9"/></g>';
    }
    // hills + background pines
    g += '<path d="M0 196Q90 150 190 182T380 172T560 168T640 176V' + H + 'H0z" fill="' + C.hill1 + '"/>';
    var pine = function (x, y, s, c, sn) { return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><path d="M0 -46L-13 -22h7L-17 -4h8L-21 12h42L9 -4h8L6 -22h7z" fill="' + c + '"/><path d="M0 -46L-6 -34h12zM-6 -22h12l-3 -5h-6zM-9 -4h18l-3 -5h-12z" fill="' + sn + '"/><rect x="-2.5" y="12" width="5" height="7" fill="' + C.wood2 + '"/></g>'; };
    [[30, 192, .9], [62, 188, 1.15], [584, 186, 1.1], [616, 192, .85], [250, 180, .55], [400, 178, .6]].forEach(function (t, k) { g += pine(t[0], t[1], t[2], k % 2 ? C.pine2 : C.pine, C.snow); });
    g += '<path d="M0 214Q160 196 320 206T640 202V' + H + 'H0z" fill="' + C.hill2 + '" opacity=".7"/>';
    // chimney + smoke
    g += '<rect x="430" y="30" width="34" height="62" fill="url(#ckStone)"/><rect x="426" y="26" width="42" height="8" rx="2" fill="' + C.stone2 + '"/><path d="M424 26q8 -9 22 -4q10 -7 24 2v4h-46z" fill="' + C.snow + '"/>' +
      '<circle class="ck-smoke" cx="447" cy="18" r="7" fill="' + (dark ? '#9aa3b2' : '#e9eef3') + '"/><circle class="ck-smoke" cx="447" cy="18" r="7" fill="' + (dark ? '#9aa3b2' : '#e9eef3') + '" style="animation-delay:1.3s"/><circle class="ck-smoke" cx="447" cy="18" r="7" fill="' + (dark ? '#9aa3b2' : '#e9eef3') + '" style="animation-delay:2.6s"/>';
    // cabin wall, corner log ends, roof
    g += '<rect x="52" y="96" width="536" height="168" fill="url(#ckLogs)"/>';
    for (var r2 = 0; r2 < 8; r2++) { var yy = 104 + r2 * 20; g += '<circle cx="50" cy="' + yy + '" r="9" fill="' + C.wood3 + '" stroke="' + C.wood2 + '" stroke-width="1.5"/><circle cx="50" cy="' + yy + '" r="4" fill="none" stroke="' + C.wood2 + '" stroke-width="1"/><circle cx="590" cy="' + yy + '" r="9" fill="' + C.wood3 + '" stroke="' + C.wood2 + '" stroke-width="1.5"/><circle cx="590" cy="' + yy + '" r="4" fill="none" stroke="' + C.wood2 + '" stroke-width="1"/>'; }
    g += '<path d="M28 100L320 30L612 100z" fill="' + C.wood2 + '"/><path d="M40 96L320 34L600 96" stroke="' + C.wood3 + '" stroke-width="2" fill="none"/>' +
      '<path d="M18 102L320 24L622 102Q600 112 576 104Q548 114 520 104Q490 114 460 104Q430 114 400 104Q370 114 340 104Q310 114 280 104Q250 114 220 104Q190 114 160 104Q130 114 100 104Q70 114 40 104Q28 108 18 102z" fill="' + C.snow + '"/>' +
      '<path d="M18 102L320 24L622 102" stroke="' + C.snowSh + '" stroke-width="1.5" fill="none" opacity=".7"/>';
    for (var k2 = 0; k2 < 26; k2++) { var ix = 34 + k2 * 22, il = 6 + (k2 * 7) % 11; g += '<path d="M' + ix + ' 106l2.4 ' + il + 'l2.4 -' + il + 'z" fill="' + C.snow + '" opacity=".95"/>'; }
    // string lights along the eave
    var lc = ['#e0493c', '#f0b93f', '#3a9a63', '#4a86e0', '#c45ad1'];
    g += '<path d="M40 112Q180 128 320 114T600 112" stroke="' + (dark ? '#2a2a2a' : '#3d3d3a') + '" stroke-width="1.2" fill="none"/>';
    for (var b = 0; b < 19; b++) { var bx = 46 + b * 30, by = 113 + Math.sin(b / 18 * Math.PI * 2) * 4 + (b % 2) * 1.5; g += '<g class="ck-tw" style="animation-delay:' + (b % 5) * .35 + 's"><circle cx="' + bx + '" cy="' + (by + 6) + '" r="7" fill="' + lc[b % 5] + '" opacity=".22"/><path d="M' + (bx - 2.6) + ' ' + (by + 2) + 'q-3 5 2.6 9q5.6 -4 2.6 -9z" fill="' + lc[b % 5] + '"/></g><rect x="' + (bx - 2) + '" y="' + (by - 1) + '" width="4" height="3.4" rx=".6" fill="' + (dark ? '#8a8d88' : '#55554f') + '"/>'; }
    // wreath on the gable
    g += '<g transform="translate(320 68)"><circle r="15" fill="none" stroke="#2f6b45" stroke-width="7"/><circle r="15" fill="none" stroke="#3d8257" stroke-width="3" stroke-dasharray="3 4"/><circle cx="-9" cy="-9" r="2.2" fill="#d33a2c"/><circle cx="10" cy="-6" r="2.2" fill="#d33a2c"/><circle cx="4" cy="12" r="2.2" fill="#d33a2c"/><path d="M0 14l-7 7h14z" fill="#c0392b"/><circle cy="14" r="3" fill="#a52f24"/></g>';
    // windows
    ORDER.forEach(function (o) {
      var x = byPos[o.r]; if (!x) return;
      var L = o.cx - o.w / 2, T = o.y, w = o.w, h = o.h, me = x.me, cur = o.r === 1 ? ['#b8322a', '#8f231c'] : o.r === 2 ? ['#2e5d8f', '#24496f'] : ['#2f7a52', '#245f40'];
      g += '<rect class="ck-glow" x="' + (L - 16) + '" y="' + (T - 16) + '" width="' + (w + 32) + '" height="' + (h + 32) + '" rx="16" fill="#ffd37a" opacity="' + C.glowA + '"/>' +
        (me ? '<rect x="' + (L - 11) + '" y="' + (T - 11) + '" width="' + (w + 22) + '" height="' + (h + 22) + '" rx="7" fill="none" stroke="#2fbf71" stroke-width="3"/>' : '') +
        '<rect x="' + (L - 7) + '" y="' + (T - 7) + '" width="' + (w + 14) + '" height="' + (h + 14) + '" rx="5" fill="url(#ckM' + o.r + ')"/>' +
        '<rect x="' + L + '" y="' + T + '" width="' + w + '" height="' + h + '" rx="2" fill="url(#ckL' + o.r + ')"/>' +
        // room inside: a shelf and a tiny tree
        '<path d="M' + (L + 4) + ' ' + (T + h * .3) + 'h' + (w * .28) + '" stroke="' + C.wood2 + '" stroke-width="2" opacity=".5"/><path d="M' + (L + w - 14) + ' ' + (T + h * .62) + 'l-7 12h14z" fill="#2f6b45" opacity=".75"/>' +
        // the person
        '<circle cx="' + o.cx + '" cy="' + (T + h * .52) + '" r="' + (w * .23) + '" fill="' + (dark ? '#2b1d12' : '#5a3d26') + '" opacity=".92"/><path d="M' + (o.cx - w * .32) + ' ' + (T + h) + 'q' + (w * .32) + ' -' + (h * .32) + ' ' + (w * .64) + ' 0z" fill="' + (dark ? '#2b1d12' : '#5a3d26') + '" opacity=".92"/>' +
        '<text x="' + o.cx + '" y="' + (T + h * .52 + w * .08) + '" text-anchor="middle" font-size="' + (w * .22) + '" font-weight="700" fill="#ffe7a6" font-family="Geist,system-ui,sans-serif">' + avaLetter(x) + '</text>' +
        // curtains
        '<path d="M' + L + ' ' + T + 'h' + (w * .2) + 'q-' + (w * .05) + ' ' + (h * .5) + ' ' + (w * .02) + ' ' + h + 'h-' + (w * .22) + 'z" fill="' + cur[0] + '"/><path d="M' + (L + w) + ' ' + T + 'h-' + (w * .2) + 'q' + (w * .05) + ' ' + (h * .5) + ' -' + (w * .02) + ' ' + h + 'h' + (w * .22) + 'z" fill="' + cur[0] + '"/>' +
        '<path d="M' + (L + w * .1) + ' ' + T + 'v' + h + 'M' + (L + w * .9) + ' ' + T + 'v' + h + '" stroke="' + cur[1] + '" stroke-width="1.5" opacity=".6"/><rect x="' + (L - 2) + '" y="' + (T - 2) + '" width="' + (w + 4) + '" height="5" rx="2" fill="' + cur[1] + '"/>' +
        // mullions + glass shine
        '<path d="M' + o.cx + ' ' + T + 'v' + h + 'M' + L + ' ' + (T + h * .5) + 'h' + w + '" stroke="url(#ckM' + o.r + ')" stroke-width="3.5"/><path d="M' + (L + w * .26) + ' ' + (T + 6) + 'l' + (w * .16) + ' ' + (h * .26) + '" stroke="#fff" stroke-width="3" opacity=".35" stroke-linecap="round"/>' +
        // frost in the corners
        '<path d="M' + (L + 2) + ' ' + (T + h - 2) + 'q' + (w * .12) + ' -' + (h * .04) + ' ' + (w * .16) + ' -' + (h * .2) + 'q-' + (w * .08) + ' ' + (h * .1) + ' -' + (w * .16) + ' ' + (h * .1) + 'z" fill="#fff" opacity=".55"/>' +
        // sill, flower box, snow, icicles
        '<rect x="' + (L - 12) + '" y="' + (T + h + 6) + '" width="' + (w + 24) + '" height="7" rx="2" fill="url(#ckM' + o.r + ')"/>' +
        '<rect x="' + (L - 6) + '" y="' + (T + h + 13) + '" width="' + (w + 12) + '" height="13" rx="2" fill="' + C.wood2 + '"/>' +
        [0, 1, 2, 3, 4].map(function (q) { var fx = L + q * (w / 4); return '<path d="M' + fx + ' ' + (T + h + 13) + 'l-4 -8M' + fx + ' ' + (T + h + 13) + 'l4 -8M' + fx + ' ' + (T + h + 13) + 'v-9" stroke="#2f6b45" stroke-width="2.2" stroke-linecap="round"/><circle cx="' + (fx + 3) + '" cy="' + (T + h + 6) + '" r="1.8" fill="#d33a2c"/>'; }).join('') +
        '<path d="M' + (L - 14) + ' ' + (T + h + 7) + 'q' + (w * .25) + ' -10 ' + (w * .5 + 14) + ' -3q' + (w * .3) + ' -8 ' + (w * .5 + 14) + ' 3v3h-' + (w + 28) + 'z" fill="' + C.snow + '"/>' +
        [0, 1, 2, 3, 4, 5].map(function (q) { var ix2 = L - 4 + q * ((w + 8) / 5), il2 = 5 + (q * 5 + o.r) % 8; return '<path d="M' + ix2 + ' ' + (T + h + 26) + 'l2 ' + il2 + 'l2 -' + il2 + 'z" fill="' + C.snow + '" opacity=".9"/>'; }).join('') +
        '';
    });
    // lanterns between the windows
    [235, 405].forEach(function (lx) { g += '<g transform="translate(' + lx + ' 150)"><path d="M0 -14v8" stroke="' + C.wood2 + '" stroke-width="1.5"/><path d="M-7 -6h14l-2 3h-10z" fill="#2a2a2a"/><rect x="-6" y="-3" width="12" height="16" rx="2" fill="#2a2a2a"/><rect x="-4" y="-1" width="8" height="12" rx="1" fill="#ffcf5a" class="ck-glow"/><circle cy="5" r="14" fill="#ffd37a" opacity="' + C.glowA * .8 + '"/><path d="M-7 13h14l-2 3h-10z" fill="#2a2a2a"/></g>'; });
    // ground: snow drifts, footprints, light pools, front pines
    g += '<path d="M0 262Q120 250 240 260T480 258T640 262V' + H + 'H0z" fill="' + C.ground + '"/><path d="M0 262Q120 250 240 260T480 258T640 262" stroke="' + C.snowSh + '" stroke-width="2" fill="none" opacity=".6"/>' +
      [[300, 282], [312, 292], [296, 302], [310, 314], [298, 324]].map(function (f) { return '<ellipse cx="' + f[0] + '" cy="' + f[1] + '" rx="3.5" ry="2" fill="' + C.snowSh + '" opacity=".7"/>'; }).join('');
    // on the snow in front: warm light from each window, and a wooden sign post with the place
    ORDER.forEach(function (o) {
      if (!byPos[o.r]) return;
      g += '<ellipse cx="' + o.cx + '" cy="276" rx="' + (o.w * .85) + '" ry="13" fill="url(#ckSpill)" opacity="' + C.glowA * 1.8 + '"/>' +
        '<g transform="translate(' + (o.cx + o.w * .62) + ' 292)"><rect x="-2.5" y="-6" width="5" height="26" fill="' + C.wood2 + '"/><rect x="-25" y="-20" width="50" height="19" rx="3" fill="' + C.wood3 + '" stroke="url(#ckM' + o.r + ')" stroke-width="2"/>' +
        '<text y="-6.5" text-anchor="middle" font-size="11" font-weight="800" fill="#fff3d6" letter-spacing="1.5" font-family="Geist,system-ui,sans-serif">' + (o.r === 1 ? '1ST' : o.r === 2 ? '2ND' : '3RD') + '</text>' +
        '<path d="M-26 -20q13 -5 26 -2q13 -4 26 2v2h-52z" fill="' + C.snow + '"/><path d="M-6 20q6 -5 12 0z" fill="' + C.snow + '"/></g>';
    });
    // snow drifts against the wall, and the front pines
    g += '<path d="M52 266q40 -12 80 -2t90 -4 100 2 110 -6 156 4v10H52z" fill="' + C.snow + '"/>';
    g += pine(14, 300, 1.25, C.pine, C.snow) + pine(626, 302, 1.2, C.pine2, C.snow);
    // snow falling in front
    for (var f2 = 0; f2 < 30; f2++) g += '<circle class="ck-fall" cx="' + ((f2 * 61) % W) + '" cy="-6" r="' + (1 + (f2 % 3) * .6) + '" fill="#fff" opacity="' + (dark ? .9 : .95) + '" style="animation-duration:' + (5 + f2 % 5) + 's;animation-delay:' + ((f2 * .43) % 5) + 's"/>';
    var labels = ORDER.map(function (o) {
      var x = byPos[o.r]; if (!x) return '';
      return '<div class="ck-lab' + (x.me ? ' is-me' : '') + '" style="left:' + (o.cx / W * 100).toFixed(2) + '%"><b>' + (x.nick !== undefined ? battleWho(x) : who(x)) + '</b><span>' + val(x) + '</span></div>';
    }).join('');
    return '<div class="ck-wrap"><svg class="ck-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Top 3: ' + p.map(function (x) { return esc(x.name || x.nick || 'Hidden student'); }).join(', ') + '">' + g + '</svg><div class="ck-labels">' + labels + '</div></div>';
  }
  function podium(rows, val) {
    if (document.documentElement.classList.contains('xmas')) return cabin(rows, val);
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
            d.n + ' students finished ' + esc(mockName(id)) + '. <a class="tl" href="index.html?t=' + encodeURIComponent(id) + '">Take it</a> to get your place.') +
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
