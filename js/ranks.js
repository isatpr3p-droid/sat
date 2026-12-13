/* isatprep · leaderboards.
   ranks.html: daily mock boards, the marathon board (average of 3+ mocks), and the Battle league (this week / all-time).
   Also used by Home (IsatRanks.homeCard) for the "Leaderboard" and "Talk to other students" cards.
   Data comes from rk_mock / rk_overall (supabase/ranks.sql) and bm_leaderboard (supabase/battle.sql), members only.
   Home's card also has this week's Word Run board (wr_board, supabase/wordrun.sql); the tab hides itself if that fails.
   Views (address hash):  #mock=<test id>  ·  #overall  ·  #week  ·  #all
   Boards are kept on the device (localStorage, per account) so Ranks and Home's card show at once and refresh behind.
   "Your places" (latest mock, marathon, this week's league) are saved too; js/nav.js shows the best one in the header. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  var MOCKS = (window.SAT_CATALOG || []).slice().sort(function (a, b) { return b.n - a.n; });
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rpc(fn, args) { return IsatAccount.rpc(fn, args); }
  function signedIn() { return !!(window.IsatAccount && IsatAccount.on() && IsatAccount.me()); }
  function mockOf(id) { for (var i = 0; i < MOCKS.length; i++) if (MOCKS[i].id === id) return MOCKS[i]; return null; }
  function mockName(id) { var m = mockOf(id); return m ? 'Mock #' + m.n : 'this mock'; }
  function uid() { var m = window.IsatAccount && IsatAccount.me(); return (m && (m.tg_id || m.id)) || 'x'; }
  var cache = {};
  function lsKey(key) { return 'isatprep:rk:' + uid() + ':' + key; }
  // the last copy of a board: from this page's memory, else from the device (any age), else null
  function got(key) {
    if (cache[key]) return cache[key].data;
    try { var c = JSON.parse(localStorage.getItem(lsKey(key)) || 'null'); return c ? c.data : null; } catch (e) { return null; }
  }
  // Only the boards you see first are kept on the device: the latest mock, the marathon and the two Battle boards.
  var KEEP = { overall: 1, 'b:week': 1, 'b:all': 1, 'w:week': 1 };
  function load(key, fn, args) {
    var c = cache[key];
    if (c && Date.now() - c.at < 60000) return Promise.resolve(c.data);
    return rpc(fn, args).then(function (d) {
      cache[key] = { at: Date.now(), data: d };
      if (KEEP[key] || key === 'm:' + (places().mock || {}).id) { try { localStorage.setItem(lsKey(key), JSON.stringify({ at: Date.now(), data: d })); } catch (e) { } }
      return d;
    });
  }
  // Your places, for the tiles on Ranks, the header (js/nav.js) and the Play page.
  function plKey() { return 'isatprep:rk:places:' + uid(); }
  function places() { try { return JSON.parse(localStorage.getItem(plKey()) || 'null') || {}; } catch (e) { return {}; } }
  function savePlace(k, v) {
    var p = places(); p[k] = v;
    try { localStorage.setItem(plKey(), JSON.stringify(p)); } catch (e) { }
    if (window.IsatNav && IsatNav.paintRank) IsatNav.paintRank();
  }
  function noteMock(id, d) {
    if (!d) return;
    var was = places().mock || {};
    savePlace('mock', { id: id, n: d.n, pos: d.me ? d.me.pos : 0 });
    if (was.id !== id) { try { localStorage.setItem(lsKey('m:' + id), JSON.stringify({ at: Date.now(), data: d })); if (was.id) localStorage.removeItem(lsKey('m:' + was.id)); } catch (e) { } }
  }
  function noteOverall(d) { if (d) savePlace('overall', { n: d.n, pos: d.me && d.me.pos || 0 }); }
  function noteWeek(b) { if (b) savePlace('week', { pos: b.me && b.me.pos || 0, pts: b.me && b.me.pts || 0, until: weekEnd() }); }
  function boardMock(id) { return load('m:' + id, 'rk_mock', { p_test: id }); }
  function boardOverall() { return load('overall', 'rk_overall', {}); }
  function boardBattle(scope) { return load('b:' + scope, 'bm_leaderboard', { p_scope: scope }); }
  // The newest mock with at least 3 finishers (falls back to the newest one).
  function latestMock() {
    var i = 0;
    function next() {
      if (i >= Math.min(MOCKS.length, 3)) return Promise.resolve(MOCKS[0] ? { id: MOCKS[0].id, data: null } : null);
      var m = MOCKS[i++];
      return boardMock(m.id).then(function (d) { if (d && d.n >= 3) { noteMock(m.id, d); return { id: m.id, data: d }; } return next(); }, next);
    }
    return next();
  }
  // Monday 00:00 Tashkent (UTC+5): when the weekly Battle league starts again.
  function weekEnd() {
    var t = new Date(Date.now() + 5 * 3600e3), day = (t.getUTCDay() + 6) % 7;
    return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - day + 7) - 5 * 3600e3;
  }
  function weekLeft() {
    var s = Math.max(0, weekEnd() - Date.now()) / 1000, d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + m + 'm' : m + 'm';
  }
  var MEDAL = ['g', 's', 'b'];
  // a name that is only invisible characters (soft hyphens, zero-width spaces) counts as no name
  function shown(n) { return String(n || '').replace(/[\s\u00ad\u200b-\u200f\u2060\ufeff]/g, '') ? String(n) : ''; }
  function who(x) {
    if (!shown(x.name)) return x.name ? (x.id ? '<a class="rk-hidden" href="user.html?id=' + encodeURIComponent(x.id) + '">Student</a>' : '<span class="rk-hidden">Student</span>') : '<span class="rk-hidden">Hidden student</span>';
    return x.id ? '<a href="user.html?id=' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a>' : esc(x.name);
  }
  function num(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function battleWho(x) { return x.nick ? '<a href="user.html?nick=' + encodeURIComponent(x.nick) + '">' + esc(x.nick) + '</a>' : '—'; }
  function pos(p) { return '<span class="rk-pos' + (p <= 3 ? ' ' + MEDAL[p - 1] : '') + '">' + p + '</span>'; }

  /* ------------------------------------------------------------------ Home cards */
  function mini(rows, kind) {
    if (!rows || !rows.length) return '<p class="rk-none">' + (kind === 'b' ? 'No Quick Match wins yet this week. Be the first.' : kind === 'w' ? 'No runs yet this week. Be the first.' : 'Nobody has finished it yet.') + '</p>';
    return '<ol class="rk-mini">' + rows.slice(0, 3).map(function (x) {
      return '<li' + (x.me ? ' class="is-me"' : '') + '>' + pos(x.pos) + '<span class="rk-n">' + (kind === 'b' ? battleWho(x) : who(x)) + '</span><b>' + (kind === 'b' ? x.pts + ' pts' : kind === 'w' ? num(x.score) : x.total) + '</b></li>';
    }).join('') + '</ol>';
  }
  // Home's "Leaderboard" tile: the latest mock board and this week's Battle league, one at a time (a two-way switch).
  function homeCard(el) {
    if (!el) return;
    if (!signedIn()) { el.innerHTML = ''; return; }
    el.innerHTML = '<section class="bn-tile rk-card"><div class="bn-head"><h3>Leaderboard</h3><a href="ranks.html">See all</a></div>' +
      '<div class="rk-seg" role="tablist" aria-label="Board"><button type="button" role="tab" id="rkTabM" aria-selected="true" aria-controls="rkM" data-b="rkM">Latest mock</button>' +
      '<button type="button" role="tab" aria-selected="false" aria-controls="rkB" data-b="rkB">Battle</button>' +
      '<button type="button" role="tab" aria-selected="false" aria-controls="rkW" data-b="rkW" id="rkTabW">Word Run</button></div>' +
      '<div class="rk-col" id="rkM" role="tabpanel"><p class="rk-none">Loading…</p></div><div class="rk-col" id="rkB" role="tabpanel" hidden><p class="rk-none">Loading…</p></div>' +
      '<div class="rk-col" id="rkW" role="tabpanel" hidden><p class="rk-none">Loading…</p></div></section>';
    el.querySelector('.rk-seg').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-b]'); if (!b) return;
      el.querySelectorAll('.rk-seg [data-b]').forEach(function (x) {
        var on = x === b, pn = document.getElementById(x.getAttribute('data-b'));
        x.setAttribute('aria-selected', on ? 'true' : 'false'); if (pn) pn.hidden = !on;
      });
    });
    var guest = window.IsatAccount && IsatAccount.isMember && !IsatAccount.isMember();
    function paintM(lm) {
      var c = document.getElementById('rkM'); if (!c) return;
      if (!lm) { c.innerHTML = '<p class="rk-none">No mocks yet.</p>'; return; }
      var d = lm.data, me = d && d.me, full = 'ranks.html#mock=' + encodeURIComponent(lm.id), tab = document.getElementById('rkTabM');
      if (tab) tab.textContent = mockName(lm.id);
      c.innerHTML = mini(d && d.top, 'm') +
        (me ? '<a class="rk-mebar" href="' + full + '"><span>#' + me.pos + '</span><b>You, of ' + d.n + '</b><b>' + me.total + '</b></a>'
          : '<p class="rk-you">' + (d && d.n ? d.n + ' finished. ' : '') + (guest ? 'Members of the marathon take the daily mocks. <a class="tl" href="index.html">Unlock them</a>'
            : 'Finish it to get your place. <a class="tl" href="' + full + '">See the board</a>') + '</p>');
    }
    function paintB(b) {
      var c = document.getElementById('rkB'); if (!c) return;
      var me = b && b.me, top = (b && b.top || []).map(function (x) { return { pos: x.pos, nick: x.nick, pts: x.pts, me: !!(me && me.pos && me.pos === x.pos) }; });
      c.innerHTML = mini(top, 'b') +
        (me && me.pos ? '<a class="rk-mebar" href="ranks.html#week"><span>#' + me.pos + '</span><b>You</b><b>' + me.pts + ' pts</b></a>'
          : '<p class="rk-you">Win a Quick Match to get on the board. <a class="tl" href="battle.html">Play</a></p>') +
        '<p class="rk-you">Resets in ' + weekLeft() + '.</p>';
    }
    // Word Run: this week's best runs (a copy from before this week started is not shown)
    function paintW(b) {
      var c = document.getElementById('rkW'); if (!c || !b) return;
      var me = b.me;
      c.innerHTML = mini(b.top, 'w') +
        (me ? '<a class="rk-mebar" href="word-run.html"><span>#' + me.pos + '</span><b>You, of ' + b.n + ' this week</b><b>' + num(me.score) + '</b></a>'
          : '<p class="rk-you">Play a run to get on the board. <a class="tl" href="word-run.html">Play Word Run</a></p>') +
        '<p class="rk-you">Resets in ' + weekLeft() + '.</p>';
    }
    function noRun() { ['rkTabW', 'rkW'].forEach(function (id) { var x = document.getElementById(id); if (x) x.remove(); }); }
    var sw = null; try { sw = JSON.parse(localStorage.getItem(lsKey('w:week')) || 'null'); } catch (e) { }
    if (sw && sw.at > weekEnd() - 7 * 864e5) paintW(sw.data);
    load('w:week', 'wr_board', {}).then(paintW, function () { if (!sw) noRun(); });
    var pm = places().mock, sm = pm && got('m:' + pm.id), sb = got('b:week');
    if (sm) paintM({ id: pm.id, data: sm });
    if (sb && (places().week || {}).until > Date.now()) paintB(sb);
    latestMock().then(paintM, function () { if (!sm) { var c = document.getElementById('rkM'); if (c) c.innerHTML = '<p class="rk-none">Couldn’t load the board.</p>'; } });
    boardBattle('week').then(function (b) { noteWeek(b); paintB(b); }, function () { if (!sb) { var c = document.getElementById('rkB'); if (c) c.innerHTML = '<p class="rk-none">Couldn’t load the league.</p>'; } });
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

  /* ------------------------------------------------------------------ ranks.html
     "Your places" on top: three tiles (a mock, the marathon, Battle) with your place on each; they switch the board
     below. The board is one clean list: your own row first, with how far the next place is, then everyone (you
     highlighted). Saved boards show at once and the fresh ones replace them. */
  var $app = document.getElementById('app');
  var view = { tab: 'mock', mock: null, latest: null };
  function header() {
    var tabs = (window.IsatNav && IsatNav.tabs) || [], nm = ((window.IsatAccount && IsatAccount.me()) || {}).first_name || '?';
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '">' + t.label + '</a>'; }).join('') + '</nav>' +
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
  function guest() { return !!(window.IsatAccount && IsatAccount.isMember && !IsatAccount.isMember()); }
  function curMock() { return view.mock || view.latest || (places().mock || {}).id || (MOCKS[0] && MOCKS[0].id); }
  function nameOf(x) { return x.nick !== undefined ? battleWho(x) : who(x); }
  function avaLetter(x) { var n = shown(x.nick !== undefined ? x.nick : x.name); return esc((n.trim().charAt(0) || '?').toUpperCase()); }
  // "30 points to pass #13": the next place up, from the board's rows (sorted best first)
  function nextUp(rows, mine, myPos, val, step, unit) {
    if (myPos === 1) return 'You’re first. Hold on to it.';
    var ahead = null;
    (rows || []).forEach(function (x) { if (val(x) > mine) ahead = x; });
    if (!ahead) return '';
    var n = Math.ceil(val(ahead) - mine) + step;
    if (rows.length < myPos - 1 && ahead === rows[rows.length - 1]) return '<b>' + n + '</b> ' + unit + ' to reach the top ' + rows.length;
    return '<b>' + n + '</b> ' + unit + ' to pass #' + ahead.pos;
  }
  function tiles() {
    var mid = curMock(), md = mid ? got('m:' + mid) : null, ov = got('overall'), pw = places().week, bw = pw && pw.until > Date.now() ? got('b:week') : null;
    function tile(id, href, on, kick, big, small) {
      return '<a class="rk-tile' + (on ? ' on' : '') + '" role="tab" aria-selected="' + on + '" href="' + href + '" id="rkT-' + id + '">' +
        '<span class="rk-tk">' + kick + '</span><b class="rk-tb">' + big + '</b><span class="rk-ts">' + small + '</span></a>';
    }
    var load = ['…', 'Loading'];
    var m = !md ? load : md.me ? ['#' + md.me.pos, 'of ' + md.n] : guest() ? ['—', 'Members only'] : ['—', 'Not taken yet'];
    var o = !ov ? load : ov.me && ov.me.pos ? ['#' + ov.me.pos, 'of ' + ov.n] : ['—', ov.me && ov.me.mocks ? (3 - ov.me.mocks) + ' more ' + (3 - ov.me.mocks === 1 ? 'mock' : 'mocks') + ' to join' : '3 mocks to join'];
    var w = !bw ? load : bw.me && bw.me.pos ? ['#' + bw.me.pos, bw.me.pts + ' pts this week'] : ['—', 'Win a match'];
    return '<div class="rk-tiles" role="tablist" aria-label="Your places">' +
      tile('mock', '#mock=' + encodeURIComponent(mid || ''), view.tab === 'mock', esc(mid ? mockName(mid) : 'Mocks'), m[0], m[1]) +
      tile('overall', '#overall', view.tab === 'overall', 'Marathon', o[0], o[1]) +
      tile('battle', view.tab === 'all' ? '#all' : '#week', view.tab === 'week' || view.tab === 'all', 'Battle', w[0], w[1]) + '</div>';
  }
  function rowsHtml(rows, val, sub, empty) {
    if (!rows || !rows.length) return '<p class="rk-none">' + empty + '</p>';
    return '<ol class="rk-rows">' + rows.map(function (x) {
      return '<li' + (x.me ? ' class="is-me" id="rkMe"' : '') + '>' + pos(x.pos) + '<i class="rk-av" aria-hidden="true">' + avaLetter(x) + '</i>' +
        '<span class="rk-n">' + nameOf(x) + (sub ? '<small>' + sub(x) + '</small>' : '') + '</span><b>' + val(x) + '</b></li>';
    }).join('') + '</ol>';
  }
  function youCard(p, small, value, inList) {
    var tag = inList ? 'button type="button" data-jump' : 'div';
    return '<' + tag + ' class="rk-me"><span class="rk-mepos">#' + p + '</span><span class="rk-n"><b>You</b>' + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<b class="rk-mev">' + value + '</b></' + (inList ? 'button' : 'div') + '>';
  }
  var SKEL = '<ol class="rk-rows rk-skel" aria-hidden="true">' + new Array(7).join('<li><i></i><i></i><i></i></li>') + '</ol>';
  function board() {
    var head, body;
    if (view.tab === 'mock') {
      var id = curMock(), d = id ? got('m:' + id) : null;
      head = '<div class="rk-bh"><label class="rk-pickw"><span class="sr-only">Mock</span><select class="rk-pick" id="rkPick">' + MOCKS.map(function (m) {
          return '<option value="' + esc(m.id) + '"' + (m.id === id ? ' selected' : '') + '>Mock #' + m.n + (m.tag ? ' · ' + esc(m.tag) : '') + '</option>';
        }).join('') + '</select></label>' + (d ? '<small>' + d.n + (d.n === 1 ? ' student' : ' students') + ' finished</small>' : '') + '</div>';
      if (!d) body = SKEL;
      else {
        var me = d.me, inList = d.top.some(function (x) { return x.me; }), tv = function (x) { return x.total; };
        body = (me ? youCard(me.pos, nextUp(d.top, me.total, me.pos, tv, 10, 'points') || 'R&amp;W ' + me.rw + ' · Math ' + me.math, me.total, inList)
            : '<p class="rk-cta">' + (guest() ? 'The daily mocks are for marathon members. <a class="tl" href="index.html">Unlock them</a>'
              : '<a class="tl" href="index.html?t=' + encodeURIComponent(id) + '">Take ' + esc(mockName(id)) + '</a> to get your place on this board.') + '</p>') +
          rowsHtml(d.top, tv, function (x) { return 'R&amp;W ' + x.rw + ' · Math ' + x.math; }, 'Nobody has finished this mock yet.');
      }
    } else if (view.tab === 'overall') {
      var o = got('overall');
      head = '<div class="rk-bh"><h2>Marathon</h2><small>Average of 3 or more mocks</small></div>';
      if (!o) body = SKEL;
      else {
        var om = o.me || {}, oin = o.top.some(function (x) { return x.me; }), av = function (x) { return +x.avg; };
        body = (om.pos ? youCard(om.pos, nextUp(o.top, +om.avg, om.pos, av, 1, 'points') || om.mocks + ' mocks · best ' + om.best, om.avg + '<small> avg</small>', oin)
            : '<p class="rk-cta">' + (om.mocks ? 'You’ve finished ' + om.mocks + (om.mocks === 1 ? ' mock' : ' mocks') + '. ' + (3 - om.mocks) + ' more and you’re on this board.' : 'Finish 3 mocks to join this board.') + '</p>') +
          rowsHtml(o.top, function (x) { return x.avg + '<small> avg</small>'; }, function (x) { return x.mocks + ' mocks · best ' + x.best; }, 'Nobody has 3 finished mocks yet.');
      }
    } else {
      var sc = view.tab, bd = got('b:' + sc);
      if (sc === 'week' && !((places().week || {}).until > Date.now())) bd = cache['b:week'] ? bd : null;    // last week's saved board is over
      head = '<div class="rk-bh"><div class="rk-seg" role="tablist" aria-label="Battle board"><a role="tab" href="#week" aria-selected="' + (sc === 'week') + '">This week</a>' +
        '<a role="tab" href="#all" aria-selected="' + (sc === 'all') + '">All-time</a></div><small>' + (sc === 'week' ? 'Resets in ' + weekLeft() : 'By rating') + '</small></div>';
      if (!bd) body = SKEL;
      else {
        var bme = bd.me, rows = (bd.top || []).map(function (x) { return { pos: x.pos, nick: x.nick, pts: x.pts, rating: x.rating, me: !!(bme && bme.pos && bme.pos === x.pos) }; });
        var bv = sc === 'week' ? function (x) { return x.pts; } : function (x) { return x.rating; }, bin = rows.some(function (x) { return x.me; });
        body = (bme && bme.pos ? youCard(bme.pos, nextUp(rows, bme.pts, bme.pos, bv, 1, sc === 'week' ? 'pts' : 'points') || (sc === 'week' ? 'Quick Match win = 3 pts' : ''), bme.pts + (sc === 'week' ? '<small> pts</small>' : ''), bin)
            : '<p class="rk-cta">Win a Quick Match to get on this board. <a class="tl" href="battle.html">Play now</a></p>') +
          rowsHtml(rows, sc === 'week' ? function (x) { return x.pts + '<small> pts</small>'; } : function (x) { return x.rating; }, null,
            sc === 'week' ? 'No Quick Match wins yet this week. Be the first.' : 'No ranked players yet.') +
          (sc === 'week' ? '<p class="rk-note">A Quick Match win is 3 pts, a draw 1.</p>' : '');
      }
    }
    return '<section class="bn-card ring rk-board" role="tabpanel">' + head + body + '</section>';
  }
  function paint() {
    var t = document.getElementById('rkTiles'), b = document.getElementById('rkBoard');
    if (!t || !b) {
      $app.innerHTML = '<div class="wrap">' + header() + '<h1 class="hello">Ranks.<span>Where you stand.</span></h1>' +
        '<div id="rkTiles"></div><div id="rkBoard"></div>' +
        '<p class="foot">Want to stay private? Turn on <a class="tl" href="profile.html">Hide me from leaderboards</a> on the Me page. You keep your place; your name is hidden.</p></div>';
      t = document.getElementById('rkTiles'); b = document.getElementById('rkBoard');
    }
    var th = tiles(), bh = board();
    if (t.getAttribute('data-h') !== th) { t.innerHTML = th; t.setAttribute('data-h', th); }
    if (b.getAttribute('data-h') !== bh) { b.innerHTML = bh; b.setAttribute('data-h', bh); }
  }
  function failed() {
    var b = document.getElementById('rkBoard');
    if (b && b.querySelector('.rk-skel')) b.querySelector('.rk-skel').outerHTML = '<p class="rk-none">Couldn’t load the board. Check your connection and try again.</p>';
  }
  function screen() {
    readHash();
    paint();
    var mp = view.mock ? boardMock(view.mock).then(function (d) { if (view.mock === (places().mock || {}).id) noteMock(view.mock, d); }) : null;
    var lp = latestMock().then(function (lm) { if (lm) view.latest = lm.id; paint(); });
    if (mp) mp.then(paint, failed); else lp.then(null, failed);
    boardOverall().then(function (d) { noteOverall(d); paint(); }, view.tab === 'overall' ? failed : function () { });
    boardBattle('week').then(function (b) { noteWeek(b); paint(); }, view.tab === 'week' ? failed : function () { });
    if (view.tab === 'all') boardBattle('all').then(paint, failed);
  }

  window.IsatRanks = { homeCard: homeCard, talkCard: talkCard, mock: boardMock, places: places };

  if (document.body.getAttribute('data-page') !== 'ranks' || !$app) return;
  if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = '<div class="wrap">' + header() + '<p class="empty">Leaderboards need the Telegram login.</p></div>'; return; }
  IsatGate(function () {
    window.addEventListener('hashchange', screen);
    $app.addEventListener('change', function (e) { if (e.target && e.target.id === 'rkPick') location.hash = '#mock=' + e.target.value; });
    $app.addEventListener('click', function (e) {
      var j = e.target.closest && e.target.closest('[data-jump]'), me = document.getElementById('rkMe'); if (!j || !me) return;
      me.scrollIntoView({ block: 'center', behavior: 'smooth' }); me.classList.remove('flash'); void me.offsetWidth; me.classList.add('flash');
    });
    screen();
  });
})();
