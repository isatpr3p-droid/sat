/* isatprep · admin page (admin.html). Tabs in the address hash:
     #overview          totals and the last 21 days (active students, mocks, new accounts, chat)
     #mocks             every mock side by side; #mock=<id> one mock: results table (search, sort, CSV), score spread,
                        integrity flags, and the most-missed questions (the test is unlocked here to mark answers)
     #students          search and sort every account; #student=<id> one student's mocks, practice, battle, activity
     #mod               old-results claims, Community reports, reported chats
   Only accounts with tg_accounts.is_admin = true can load any of it (checked in the database: supabase/admin.sql,
   accounts.sql, community.sql, messages.sql). */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {}, $app = document.getElementById('app');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  var TABS = [['overview', 'Overview'], ['mocks', 'Mocks'], ['students', 'Students'], ['mod', 'Moderation']];
  function shell(inner, tab) {
    return '<div class="wrap"><header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a><span class="cap" style="margin-left:auto">Admin</span></header>' +
      (tab ? '<nav class="filters ad-tabs" aria-label="Admin">' + TABS.map(function (t) { return '<a href="#' + t[0] + '" aria-current="' + (t[0] === tab) + '">' + t[1] + '</a>'; }).join('') + '</nav>' : '') + inner + '</div>';
  }
  if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = shell('<p class="empty">Telegram accounts are switched off in config.js.</p>'); return; }

  function load() {
    IsatAccount.rpc('acct_admin_overview').then(function (d) {
      return IsatAccount.rpc('cm_admin_reports').then(function (c) { d.cm = c; return d; }, function () { d.cm = null; return d; });
    }).then(function (d) {
      return IsatAccount.rpc('dm_admin_reports').then(function (m) { d.dm = m; return d; }, function () { d.dm = null; return d; });
    }).then(draw, function (e) {
      $app.innerHTML = shell('<p class="empty">' + (/not_admin/.test(String(e && e.message)) ? 'This account isn’t an admin. See ACCOUNTS_SETUP.md to make one.' : 'Couldn’t load. Check your connection and reload.') + '</p>');
    });
  }
  function draw(d) {
    var open = (d.claims || []).filter(function (c) { return c.status === 'open'; });
    var rows = (d.claims || []).map(function (c) {
      var found = (c.rows || []).map(function (r) { return esc(r.test) + ' · ' + esc(r.name || '?') + ' · ' + (r.total == null ? '—' : r.total) + ' · ' + day(r.at); }).join('<br>');
      return '<tr><td><b>' + (c.username ? '@' + esc(c.username) : esc(c.name || c.tg_id)) + '</b><small>' + esc(c.name) + ' · asked ' + day(c.at) + '</small>' + (c.note ? '<small>' + esc(c.note) + '</small>' : '') + '</td>' +
        '<td><b>@' + esc(c.old) + '</b><small>' + (found || 'No results under this username') + '</small></td>' +
        '<td class="act">' + (c.status === 'open'
          ? '<button class="mini" data-ok="' + c.id + '"' + ((c.rows || []).length ? '' : ' disabled') + '>Approve</button> <button class="mini" data-no="' + c.id + '">Reject</button>'
          : '<span class="pill' + (c.status === 'approved' ? ' o' : '') + '">' + esc(c.status) + '</span>') + '</td></tr>';
    }).join('');
    if (VIEW !== 'mod') return;
    $app.innerHTML = shell(
      '<h1 class="hello">Moderation</h1><p class="sub">Approve a claim only if the names in the results match the person asking.</p>' +
      '<section class="metrics">' +
        '<div class="m"><div class="cap">Accounts</div><div class="val">' + d.accounts + '</div></div>' +
        '<div class="m"><div class="cap">In the group</div><div class="val">' + d.members + '</div></div>' +
        '<div class="m"><div class="cap">Imported sheet rows</div><div class="val">' + d.sheet_rows + '</div></div>' +
        '<div class="m"><div class="cap">Claims waiting</div><div class="val">' + open.length + '</div></div>' +
      '</section>' +
      communityHTML(d.cm) + dmHTML(d.dm) +
      '<div class="panel"><h3>Old-results claims</h3>' + (rows ? '<table class="tbl"><thead><tr><th>Student</th><th>Old username and its results</th><th class="act"><span class="sr">Decision</span></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="empty">No claims yet.</p>') + '</div>', 'mod');
  }
  // Community board: open reports and current bans (supabase/community.sql).
  function communityHTML(c) {
    if (!c) return '<div class="panel"><h3>Community reports</h3><p class="empty">The Community board isn’t set up yet (supabase/community.sql).</p></div>';
    var who = function (a) { return a ? esc(a.name || '') + (a.username ? ' <small>@' + esc(a.username) + '</small>' : '') : '?'; };
    var rows = (c.reports || []).map(function (r) {
      var key = r.kind + ':' + r.target;
      return '<tr><td><b>' + (r.kind === 'post' ? esc(r.title || 'Post') : 'Comment') + '</b><small>' + esc(r.text || '') + '</small>' +
        '<small>by ' + who(r.author) + ' · ' + r.count + (r.count === 1 ? ' report' : ' reports') + (r.reasons && r.reasons.length ? ': ' + r.reasons.map(esc).join(' · ') : '') + '</small></td>' +
        '<td class="act"><a class="mini" href="community.html#p=' + r.post + '">Open</a> ' +
        (r.status === 'ok' ? '<button class="mini" data-cm="' + key + ':hide">Hide</button> ' : '<span class="pill">' + esc(r.status) + '</span> ') +
        '<button class="mini" data-cm="' + key + ':delete">Delete</button> <button class="mini" data-cm="' + key + ':dismiss">Keep</button> <button class="mini" data-cmban="' + key + '">Ban 7 days</button></td></tr>';
    }).join('');
    var bans = (c.bans || []).map(function (b) {
      return '<tr><td><b>' + who(b.author) + '</b><small>' + (b.until ? 'until ' + day(b.until) : 'until lifted') + (b.reason ? ' · ' + esc(b.reason) : '') + '</small></td>' +
        '<td class="act"><button class="mini" data-cmlift="' + (b.author && b.author.id) + '">Lift ban</button></td></tr>';
    }).join('');
    return '<div class="panel"><h3>Community reports <a class="tl" href="community.html">Open the board</a></h3>' +
      (rows ? '<table class="tbl"><tbody>' + rows + '</tbody></table>' : '<p class="empty">No open reports.</p>') + '</div>' +
      (bans ? '<div class="panel"><h3>Banned from posting</h3><table class="tbl"><tbody>' + bans + '</tbody></table></div>' : '');
  }
  // Reported private chats: the only chats an admin can read (supabase/messages.sql).
  function dmHTML(list) {
    if (list == null) return '';
    var who = function (a) { return a ? esc(a.name || '') + (a.username ? ' <small>@' + esc(a.username) + '</small>' : '') : '?'; };
    var items = list.map(function (r) {
      // A group report has no b: its people are everyone who wrote in it (supabase/messages_v6.sql).
      var people = r.group != null ? (r.people || []) : [r.a, r.b];
      var names = {}; people.forEach(function (p) { if (p && p.id != null) names[p.id] = p; });
      var msgs = (r.messages || []).map(function (m) { var a = names[m.from] || {}; return '<div class="ad-msg"><b>' + esc(a.name || a.username || '?') + '</b> <small>' + day(m.at) + '</small><div>' + esc(m.body) + '</div></div>'; }).join('');
      var reps = (r.reports || []).map(function (x) { return who(x.by) + (x.reason ? ': “' + esc(x.reason) + '”' : ''); }).join('<br>');
      var head = r.group != null ? '<b>Group “' + esc(r.group) + '”</b> <small>' + people.length + (people.length === 1 ? ' person' : ' people') + ' wrote here</small>'
        : '<b>' + who(r.a) + '</b> ↔ <b>' + who(r.b) + '</b>';
      var bans = people.filter(function (p) { return p && p.id != null; }).map(function (p) {
        return '<button class="mini" data-cmlift-ban="' + p.id + '">Ban ' + esc((p.name || p.username || '').split(' ')[0] || '#' + p.id) + ' 7 days</button>';
      }).join('');
      return '<details class="ad-dm"><summary>' + head + '<small>Reported by ' + reps + '</small></summary><div class="ad-msgs">' + (msgs || '<p class="empty">No messages.</p>') + '</div>' +
        '<div class="cm-row"><button class="mini" data-dmclose="' + r.thread + '">Close report</button>' + bans + '</div></details>';
    }).join('');
    return '<div class="panel"><h3>Reported chats</h3>' + (items || '<p class="empty">No reported chats. Private chats stay private unless someone reports them.</p>') + '</div>';
  }
  document.addEventListener('click', function (ev) {
    var dmb = ev.target.closest && ev.target.closest('[data-dmclose],[data-cmlift-ban]');
    if (dmb) {
      dmb.disabled = true;
      var call = dmb.hasAttribute('data-dmclose') ? IsatAccount.rpc('dm_admin_close', { p_thread: +dmb.getAttribute('data-dmclose') })
        : IsatAccount.rpc('cm_admin_ban', { p_kind: 'user', p_id: +dmb.getAttribute('data-cmlift-ban'), p_days: 7, p_reason: 'reported chat' });
      call.then(load, function () { dmb.disabled = false; alert('Couldn’t save that. Try again.'); });
      return;
    }
    var c = ev.target.closest && ev.target.closest('[data-cm],[data-cmban],[data-cmlift]');
    if (c) {
      var call;
      if (c.hasAttribute('data-cm')) { var p = c.getAttribute('data-cm').split(':'); call = IsatAccount.rpc('cm_admin_act', { p_kind: p[0], p_id: +p[1], p_action: p[2] }); }
      else if (c.hasAttribute('data-cmban')) { var q = c.getAttribute('data-cmban').split(':'); call = IsatAccount.rpc('cm_admin_ban', { p_kind: q[0], p_id: +q[1], p_days: 7, p_reason: 'reported' }); }
      else call = IsatAccount.rpc('cm_admin_ban', { p_kind: 'user', p_id: +c.getAttribute('data-cmlift'), p_days: 0, p_reason: '' });
      c.disabled = true;
      call.then(load, function () { c.disabled = false; alert('Couldn’t save that. Try again.'); });
      return;
    }
    var b = ev.target.closest && ev.target.closest('[data-ok],[data-no]'); if (!b) return;
    var ok = b.hasAttribute('data-ok'), id = +(b.getAttribute('data-ok') || b.getAttribute('data-no'));
    b.disabled = true;
    IsatAccount.rpc('acct_admin_decide', { p_id: id, p_ok: ok }).then(load, function () { b.disabled = false; alert('Couldn’t save that. Try again.'); });
  });
  /* ================================================================== statistics (supabase/admin.sql) */
  var VIEW = '', C = window.SATCore, CAT = (window.SAT_CATALOG || []).slice().sort(function (a, b) { return b.n - a.n; });
  var MOCK_STATE = { sort: 'total', dir: -1, q: '', flagged: false }, STU = { q: '', sort: 'last' };
  function rpc(fn, args) { return IsatAccount.rpc(fn, args || {}); }
  function num(n) { return n == null ? '—' : (+n).toLocaleString('en-US'); }
  function pct(a, b) { return b ? Math.round(100 * a / b) : 0; }
  function mockOf(id) { for (var i = 0; i < CAT.length; i++) if (CAT[i].id === id) return CAT[i]; return null; }
  function mockName(id) { var m = mockOf(id); return m ? 'Mock #' + m.n : id; }
  function mins(ms) { return ms == null ? '—' : Math.round(ms / 60000); }
  function failed(e, tab) {
    $app.innerHTML = shell('<p class="empty">' + (/not_admin/.test(String(e && e.message)) ? 'This account isn’t an admin. See ACCOUNTS_SETUP.md to make one.'
      : /function .* does not exist|ad_/.test(String(e && e.message)) ? 'The statistics need supabase/admin.sql. Run it in Supabase → SQL Editor, then reload.'
      : 'Couldn’t load. Check your connection and reload.') + '</p>', tab);
  }
  function loading(tab) { $app.innerHTML = shell('<p class="empty">Loading…</p>', tab); }
  // small bar chart: one bar per item, the value on hover and the largest value printed
  function bars(items, key, label) {
    var max = Math.max.apply(null, items.map(function (x) { return +x[key] || 0; }).concat([1])), W = 640, H = 120, bw = W / items.length;
    var b = items.map(function (x, i) {
      var v = +x[key] || 0, h = Math.round((H - 18) * v / max);
      return '<rect x="' + (i * bw + 2).toFixed(1) + '" y="' + (H - h) + '" width="' + Math.max(2, bw - 4).toFixed(1) + '" height="' + h + '" rx="2"><title>' + esc(label(x)) + ': ' + v + '</title></rect>' +
        (v && v === max ? '<text x="' + (i * bw + bw / 2).toFixed(1) + '" y="' + (H - h - 4) + '" text-anchor="middle">' + v + '</text>' : '');
    }).join('');
    return '<svg class="ad-bars" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img">' + b + '</svg>' +
      '<div class="ad-axis"><span>' + esc(label(items[0])) + '</span><span>' + esc(label(items[items.length - 1])) + '</span></div>';
  }
  function dlabel(x) { var d = new Date(x.d + 'T12:00:00'); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function metric(cap, val, sub) { return '<div class="m"><div class="cap">' + cap + '</div><div class="val">' + val + '</div>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '</div>'; }
  function csv(rows, name) {
    var text = rows.map(function (r) { return r.map(function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }

  /* ------------------------------------------------------------------ Overview */
  function overview() {
    loading('overview');
    Promise.all([rpc('ad_overview'), rpc('ad_mocks'), rpc('ds_admin_stats').then(null, function () { return null; }), rpc('ph_admin_stats').then(null, function () { return null; }),
      rpc('tn_admin_stats').then(null, function () { return null; })]).then(function (r) {
      var o = r[0], t = o.totals, days = o.days || [], mocks = r[1] || [];
      var last = mocks.slice().sort(function (a, b) { return (mockOf(b.test) || {}).n - (mockOf(a.test) || {}).n; })[0];
      var sum = function (k) { return days.slice(-7).reduce(function (s, x) { return s + (+x[k] || 0); }, 0); };
      $app.innerHTML = shell('<h1 class="hello">Overview</h1><p class="sub">Live numbers from the database. Days are Tashkent days.</p>' +
        '<section class="metrics ad-m4">' +
          metric('Members', num(t.members), num(t.accounts) + ' accounts · ' + num(t.left_group) + ' left the group') +
          metric('Active today', num(t.active_today), num(t.active_7d) + ' in the last 7 days') +
          metric('Mocks finished', num(t.mocks_finished), num(t.students_with_mock) + ' students · ' + sum('mocks') + ' this week') +
          metric('Practice answers', num(t.practice_answers), num(t.practicers) + ' students practiced') +
          metric('Battles', num(t.battles), num(t.battle_players) + ' players · ' + sum('battles') + ' this week') +
          metric('Messages', num(t.messages), num(t.chats) + ' chats · ' + sum('messages') + ' this week') +
          metric('Community', num(t.posts) + ' posts', num(t.comments) + ' comments') +
          metric('New accounts', num(sum('joined')), 'in the last 7 days') +
        '</section>' +
        dailyHTML(r[2]) + playHTML(r[3]) + sundayHTML(r[4]) + lessonsHTML() +
        '<div class="two">' +
          '<div class="panel"><h3>Active students per day</h3><div class="box">' + bars(days, 'active', dlabel) + '</div></div>' +
          '<div class="panel"><h3>Mocks finished per day</h3><div class="box">' + bars(days, 'mocks', dlabel) + '</div></div>' +
          '<div class="panel"><h3>New accounts per day</h3><div class="box">' + bars(days, 'joined', dlabel) + '</div></div>' +
          '<div class="panel"><h3>Messages per day</h3><div class="box">' + bars(days, 'messages', dlabel) + '</div></div>' +
        '</div>' +
        (last ? '<div class="panel"><h3>Latest mock: ' + esc(mockName(last.test)) + ' <a class="tl" href="#mock=' + encodeURIComponent(last.test) + '">Open its results</a></h3>' + mocksTable([last]) + '</div>' : '') +
        '<p class="foot">Hover a bar to see its day and number.</p>', 'overview');
      checkLessons(false);
    }, function (e) { failed(e, 'overview'); });
  }

  // Ghost battles, group challenges and friend streaks, last 7 days (supabase/phase2.sql → ph_admin_stats). Hidden until that file has been run.
  function playHTML(x) {
    if (!x) return '';
    return '<h2 class="ad-h2">Playing together</h2><section class="metrics ad-m4">' +
        metric('Ghost battles', num(x.ghost_week), num(x.revenge_week) + ' revenge · ' + num(x.live_week) + ' live battles this week') +
        metric('Recorded runs', num(x.ghosts), 'ghosts to play against') +
        metric('Group challenges', num(x.gc_week), num(x.gc_plays_week) + ' finished plays this week') +
        metric('Friend streaks', num(x.fs_on), x.fs_best ? 'longest is ' + num(x.fs_best) + (x.fs_best === 1 ? ' day' : ' days') : 'none going yet') +
      '</section>';
  }
  // The Sunday tournament (supabase/phase4.sql → tn_admin_stats). Hidden until that file has been run.
  function sundayHTML(x) {
    if (!x) return '';
    var kind = function (k) { return k === 'sprint' ? 'a sprint' : k === 'cup' ? 'the full tournament' : 'nobody played'; };
    return '<h2 class="ad-h2">Sunday tournament</h2><section class="metrics ad-m4">' +
        metric('Signed up', num(x.signed), 'for Sunday ' + esc(x.next_day) + (x.status === 'live' ? ' · live now' : x.status === 'done' ? ' · over' : '')) +
        metric('Last Sunday', x.last_day ? num(x.last_players) : '—', x.last_day ? esc(x.last_day) + ', ' + kind(x.last_kind) : 'none yet') +
        metric('Champions', num(x.champs), 'different winners so far') +
        metric('League this week', num(x.recap_week), 'players kept for Monday’s recap') +
      '</section>';
  }
  // Lesson videos (js/lessons-data.js, from build/lessons/approved.json). Each one is checked with YouTube (js/lesson.js);
  // students never see a video that was removed or can't be embedded any more, and this lists the ones to replace.
  function lessonsHTML() { return window.IsatLessons && IsatLessons.any() ? '<h2 class="ad-h2">Lesson videos</h2><div class="panel" id="adLessons"><p class="sub">Checking the videos…</p></div>' : ''; }
  function checkLessons(fresh) {
    var box = document.getElementById('adLessons'); if (!box) return;
    var L = IsatLessons, all = [], dead = [], unk = 0, at = 0, left;
    L.skills().forEach(function (sk) { L.of(sk).forEach(function (v, i) { all.push({ sk: sk, i: i, id: v.id }); }); });
    left = all.length;
    var paint = function () {
      var bad = {}; dead.forEach(function (d) { bad[d.sk] = 1; });
      var n = Object.keys(bad).length;
      box.innerHTML = (dead.length ? '<p><b>' + n + (n === 1 ? ' lesson needs' : ' lessons need') + ' a new video.</b></p><ul>' + dead.map(function (d) { return '<li>' + esc(d.sk) + ' · video ' + (d.i + 1) + ' (' + esc(d.id) + ')</li>'; }).join('') + '</ul>'
          : '<p>All ' + all.length + ' videos in ' + L.skills().length + ' lessons play.</p>') +
        (unk ? '<p class="sub">' + unk + ' couldn’t be checked: YouTube didn’t answer.</p>' : '') +
        '<p class="sub">Students never see a video that was removed or can’t be embedded any more. <a href="#" class="tl" id="adLsAgain">Check again</a></p>';
      document.getElementById('adLsAgain').onclick = function (e) { e.preventDefault(); box.innerHTML = '<p class="sub">Checking the videos…</p>'; checkLessons(true); };
    };
    var next = function () {
      if (at >= all.length) return;
      var v = all[at++];
      L.check(v.id, function (st) { if (st === 'dead') dead.push(v); else if (!st) unk++; if (--left === 0) paint(); else next(); }, fresh);
    };
    for (var k = 0; k < 4; k++) next();
  }
  // Today's 10, streaks and reminders (supabase/daily.sql → ds_admin_stats). Empty until that file has been run.
  function dailyHTML(x) {
    if (!x || !x.days) return '<p class="sub">Today’s 10 and streak numbers show here once supabase/daily.sql has been run.</p>';
    var ds = x.days.slice().reverse().map(function (r) { return { d: r.day, t10: +r.t10 || 0, shares: +r.shares || 0, back: +r.back || 0, active: +r.active || 0 }; });
    var td = ds[ds.length - 1] || { t10: 0, shares: 0, back: 0, active: 0 }, yd = ds[ds.length - 2] || { active: 0 };
    var wk = function (k) { return ds.slice(-7).reduce(function (a, r) { return a + r[k]; }, 0); };
    var left = x.schedule_until ? Math.round((new Date(x.schedule_until + 'T12:00:00Z') - new Date(ds[ds.length - 1].d + 'T12:00:00Z')) / 86400000) : 0;
    return '<h2 class="ad-h2">Daily habits</h2><section class="metrics ad-m4">' +
        metric('Today’s 10 today', num(td.t10), num(wk('t10')) + ' plays this week · ' + num(td.shares) + ' shares today') +
        metric('Came back', pct(td.back, yd.active) + '%', num(td.back) + ' of yesterday’s ' + num(yd.active) + ' active are back today') +
        metric('Streaks of 3+ days', num(x.streaks), num(x.reminders_off) + ' turned reminders off') +
        metric('Questions ready until', x.schedule_until ? day(x.schedule_until + 'T12:00:00') : '—', left < 21 ? '<b>Only ' + left + ' days of sets left. Time to make more.</b>' : left + ' days of sets left') +
      '</section><div class="two">' +
        '<div class="panel"><h3>Today’s 10 plays per day</h3><div class="box">' + bars(ds, 't10', dlabel) + '</div></div>' +
        '<div class="panel"><h3>Came back the next day</h3><div class="box">' + bars(ds, 'back', dlabel) + '</div></div>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ Mocks */
  function mocksTable(list) {
    return '<div class="ad-scroll"><table class="tbl ad-t"><thead><tr><th>Mock</th><th class="num">Finished</th><th class="num">Average</th><th class="num">Median</th><th class="num">Best</th>' +
      '<th class="num">R&amp;W</th><th class="num">Math</th><th class="num">Harder M2<small>R&amp;W · Math</small></th><th class="num">Minutes</th></tr></thead><tbody>' +
      list.map(function (m) {
        var c = mockOf(m.test);
        return '<tr class="ad-link" data-href="#mock=' + encodeURIComponent(m.test) + '"><td><b>' + esc(mockName(m.test)) + '</b><small>' + esc(c ? (c.tag ? c.tag + ' · ' : '') + c.date : m.test) + '</small></td>' +
          '<td class="num">' + num(m.n) + '</td><td class="num"><b>' + num(m.avg) + '</b></td><td class="num">' + num(Math.round(m.median)) + '</td><td class="num">' + num(m.best) + '</td>' +
          '<td class="num">' + num(m.rw) + '</td><td class="num">' + num(m.math) + '</td><td class="num">' + (m.hard_rw == null ? '—' : m.hard_rw + '%') + ' · ' + (m.hard_math == null ? '—' : m.hard_math + '%') + '</td>' +
          '<td class="num">' + num(m.minutes) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function mocks() {
    loading('mocks');
    rpc('ad_mocks').then(function (list) {
      list.sort(function (a, b) { return ((mockOf(b.test) || {}).n || 0) - ((mockOf(a.test) || {}).n || 0); });
      $app.innerHTML = shell('<h1 class="hello">Mocks</h1><p class="sub">Every finished mock saved to an account. Click a mock for its full results, flags and most-missed questions.</p>' +
        (list.length ? '<div class="panel">' + mocksTable(list) + '</div>' : '<p class="empty">No finished mocks yet.</p>'), 'mocks');
    }, function (e) { failed(e, 'mocks'); });
  }

  // integrity: very fast correct answers, long time away, many tab switches or full-screen exits, a high score in very little time
  function flagsOf(r) {
    var f = [], g = r.integrity || {}, away = Math.round((g.awayMs || 0) / 1000), m = mins(r.used);
    if (r.fast >= 12) f.push(r.fast + ' correct in under 10 s');
    if (away >= 300) f.push(Math.round(away / 60) + ' min away from the test');
    if ((g.tabSwitches || 0) >= 10) f.push(g.tabSwitches + ' tab switches');
    if ((g.fsExits || 0) >= 3) f.push(g.fsExits + ' full-screen exits');
    if (m !== '—' && m < 45 && r.total >= 1300) f.push(r.total + ' in ' + m + ' min');
    return f;
  }
  var MOCK_DATA = null;
  function mock(id) {
    loading('mocks');
    var T = null;
    var test = IsatAccount.loadContent('tests/' + id, Math.floor(Date.now() / 600000)).then(function (t) { T = C.prepareTest(t); }, function () { T = null; });
    Promise.all([rpc('ad_mock', { p_test: id }), rpc('ad_mocks'), test]).then(function (r) {
      var rows = r[0] || [], sum = (r[1] || []).filter(function (m) { return m.test === id; })[0] || {};
      var items = {};                                       // module key -> per-question tallies
      rows.forEach(function (a) {
        a.fast = 0;
        if (!T || !a.mods) return;
        Object.keys(a.mods).forEach(function (st) {
          var md = a.mods[st], qs = md && md.key && T.modules[md.key]; if (!qs) return;
          var it = items[md.key] || (items[md.key] = qs.map(function (q) { return { q: q, seen: 0, ok: 0, blank: 0, secs: 0, timed: 0, wrong: {} }; }));
          qs.forEach(function (q, i) {
            var ans = (md.answers || {})[q.id], ok = C.isCorrect(q, ans), ms = (md.time || {})[q.id] || 0, x = it[i];
            x.seen++; if (ok) x.ok++; else if (ans == null || ans === '') x.blank++; else x.wrong[ans] = (x.wrong[ans] || 0) + 1;
            if (ms) { x.secs += ms / 1000; x.timed++; }
            if (ok && ms && ms < 10000) a.fast++;
          });
        });
      });
      rows.forEach(function (a) { a.flags = flagsOf(a); });
      MOCK_DATA = { id: id, rows: rows, sum: sum, items: items, T: T };
      drawMock();
    }, function (e) { failed(e, 'mocks'); });
  }
  function drawMock() {
    var D = MOCK_DATA, s = D.sum, st = MOCK_STATE, c = mockOf(D.id);
    var q = st.q.trim().toLowerCase().replace(/^@/, '');
    var list = D.rows.filter(function (a) { return (!st.flagged || a.flags.length) && (!q || (a.name || '').toLowerCase().indexOf(q) > -1 || (a.username || '').toLowerCase().indexOf(q) > -1 || (a.typed || '').toLowerCase().indexOf(q) > -1); });
    var val = function (a, k) { var g = a.integrity || {}; return k === 'name' ? (a.name || '').toLowerCase() : k === 'away' ? (g.awayMs || 0) : k === 'tabs' ? (g.tabSwitches || 0) : k === 'min' ? (a.used || 0) : k === 'flags' ? a.flags.length : k === 'fast' ? a.fast : k === 'finished' ? Date.parse(a.finished) : (a[k] == null ? -1 : a[k]); };
    list.sort(function (a, b) { var x = val(a, st.sort), y = val(b, st.sort); return (x > y ? 1 : x < y ? -1 : 0) * st.dir; });
    var th = function (k, label, cls) { return '<th class="' + (cls || '') + '"><button class="ad-sort" data-sort="' + k + '">' + label + (st.sort === k ? (st.dir > 0 ? ' ↑' : ' ↓') : '') + '</button></th>'; };
    var flagged = D.rows.filter(function (a) { return a.flags.length; }).length;
    var tbody = list.map(function (a, i) {
      var g = a.integrity || {}, rt = a.routes || {};
      return '<tr' + (a.flags.length ? ' class="ad-flag"' : '') + '><td class="num">' + (i + 1) + '</td><td><a class="tl" href="#student=' + a.id + '">' + esc(a.name || '?') + '</a><small>' + (a.username ? '@' + esc(a.username) : '') + (a.typed && a.typed !== a.name ? ' · typed “' + esc(a.typed) + '”' : '') + (a.member ? '' : ' · left the group') + '</small></td>' +
        '<td class="num"><b>' + a.total + '</b></td><td class="num">' + a.rw + '</td><td class="num">' + a.math + '</td>' +
        '<td>' + (rt.rw ? (rt.rw === 'hard' ? 'H' : 'E') + ' · ' + (rt.math === 'hard' ? 'H' : 'E') : '—') + '</td><td class="num">' + mins(a.used) + '</td>' +
        '<td class="num">' + (g.tabSwitches == null ? '—' : g.tabSwitches) + '</td><td class="num">' + (g.awayMs == null ? '—' : Math.round(g.awayMs / 1000)) + '</td>' +
        '<td class="num">' + (D.T && a.mods ? a.fast : '—') + '</td><td>' + (a.flags.length ? '<span class="pill w" title="' + esc(a.flags.join('; ')) + '">Check</span><small>' + esc(a.flags.join('; ')) + '</small>' : '') + '</td>' +
        '<td><small>' + day(a.finished) + ' ' + new Date(a.finished).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '</small></td></tr>';
    }).join('');
    var bins = s.bins || [], binsItems = bins.map(function (v, i) { return { c: v, l: (400 + i * 100) + (i === bins.length - 1 ? '–1600' : '–' + (499 + i * 100)) }; });
    $app.innerHTML = shell('<p class="cap"><a class="tl" href="#mocks">← All mocks</a></p><h1 class="hello">' + esc(mockName(D.id)) + '</h1><p class="sub">' + esc(c ? c.title + ' · ' + c.date : D.id) + '</p>' +
      '<section class="metrics ad-m4">' + metric('Finished', num(D.rows.length), s.site != null ? num(s.site) + ' on the site' : '') + metric('Average', num(s.avg), 'median ' + num(Math.round(s.median || 0))) +
        metric('Best', num(s.best), 'lowest ' + num(s.worst)) + metric('Harder Module 2', (s.hard_rw == null ? '—' : s.hard_rw + '%') + ' · ' + (s.hard_math == null ? '—' : s.hard_math + '%'), 'R&amp;W · Math · avg ' + num(s.minutes) + ' min') + '</section>' +
      (bins.length ? '<div class="panel"><h3>Score spread</h3><div class="box">' + bars(binsItems, 'c', function (x) { return x.l; }) + '</div></div>' : '') +
      '<div class="panel"><h3>Results <span class="ad-tools"><input class="ad-in" id="mkQ" type="search" placeholder="Search name or @username" value="' + esc(st.q) + '">' +
        '<label class="ad-chk"><input type="checkbox" id="mkFlag"' + (st.flagged ? ' checked' : '') + '> Only flagged (' + flagged + ')</label><button class="mini" id="mkCsv">Download CSV</button></span></h3>' +
        '<div class="ad-scroll"><table class="tbl ad-t"><thead><tr><th class="num">#</th>' + th('name', 'Student') + th('total', 'Total', 'num') + th('rw', 'R&amp;W', 'num') + th('math', 'Math', 'num') + '<th>M2</th>' +
        th('min', 'Min', 'num') + th('tabs', 'Tabs', 'num') + th('away', 'Away s', 'num') + th('fast', 'Fast ✓', 'num') + th('flags', 'Flags') + th('finished', 'Finished') + '</tr></thead><tbody>' +
        (tbody || '<tr><td colspan="12"><p class="empty">Nobody matches.</p></td></tr>') + '</tbody></table></div>' +
        '<p class="foot ad-left">Fast ✓ = correct answers given less than 10 seconds after opening the question. A flag means “look closer”, not proof of cheating.</p></div>' +
      itemsHTML(D) , 'mocks');
    var inp = document.getElementById('mkQ'), t = 0;
    inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { MOCK_STATE.q = inp.value; drawMock(); var n = document.getElementById('mkQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200); });
    document.getElementById('mkFlag').addEventListener('change', function (e) { MOCK_STATE.flagged = e.target.checked; drawMock(); });
    document.getElementById('mkCsv').addEventListener('click', function () {
      csv([['Name', 'Username', 'Typed name', 'Total', 'R&W', 'Math', 'R&W M2', 'Math M2', 'Minutes', 'Tab switches', 'Seconds away', 'Full-screen exits', 'Fast correct', 'Flags', 'Finished']].concat(list.map(function (a) {
        var g = a.integrity || {}, rt = a.routes || {};
        return [a.name, a.username ? '@' + a.username : '', a.typed, a.total, a.rw, a.math, rt.rw, rt.math, mins(a.used), g.tabSwitches, g.awayMs == null ? '' : Math.round(g.awayMs / 1000), g.fsExits, D.T && a.mods ? a.fast : '', a.flags.join('; '), a.finished];
      })), 'isatprep-' + D.id + '-results.csv');
    });
  }
  var MOD_NAME = { rw1: 'R&W Module 1', rw2Easy: 'R&W Module 2 (easier)', rw2Hard: 'R&W Module 2 (harder)', math1: 'Math Module 1', math2Easy: 'Math Module 2 (easier)', math2Hard: 'Math Module 2 (harder)' };
  function itemsHTML(D) {
    if (!D.T) return '<div class="panel"><h3>Questions</h3><p class="empty">Couldn’t unlock this test to mark answers. Reload to try again.</p></div>';
    var all = [], dom = {};
    Object.keys(D.items).forEach(function (k) {
      D.items[k].forEach(function (x, i) {
        all.push({ k: k, i: i, x: x });
        var d = dom[x.q.domain] || (dom[x.q.domain] = { ok: 0, seen: 0, sec: /^rw/.test(k) ? 'R&W' : 'Math' }); d.ok += x.ok; d.seen += x.seen;
      });
    });
    if (!all.length) return '';
    // formulas as plain text for the short preview: \frac{a}{b} -> a/b, \le -> ≤, ^{2} -> ^2, {,} -> ,
    var plain = function (t) {
      for (var i = 0; i < 3; i++) t = t.replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
      return t.replace(/\\\(|\\\)/g, '').replace(/\{,\}/g, ',').replace(/\\(le|leq)\b/g, '≤').replace(/\\(ge|geq)\b/g, '≥').replace(/\\lt\b/g, '<').replace(/\\gt\b/g, '>')
        .replace(/\\ne\b/g, '≠').replace(/\\(circ)\b/g, '°').replace(/\\pi\b/g, 'π').replace(/\\sqrt/g, '√').replace(/\\cdot\b/g, '·').replace(/\\times\b/g, '×')
        .replace(/\\(left|right|text|mathrm|,|;|!)/g, '').replace(/\\%/g, '%').replace(/\\\$/g, '$').replace(/\\([a-zA-Z]+)/g, '$1').replace(/[{}]/g, '').replace(/\((\w+)\)\/\((\w+)\)/g, '$1/$2');
    };
    var snippet = function (q) { var t = (q.prompt || '') + ' ' + (q.passage || ''); return esc(plain(t.replace(/<[^>]+>/g, ' ')).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 140)); };
    var wrongTop = function (x) { var k = Object.keys(x.wrong).sort(function (a, b) { return x.wrong[b] - x.wrong[a]; })[0]; return k ? esc(k) + ' (' + pct(x.wrong[k], x.seen) + '%)' : '—'; };
    var row = function (o) {
      var x = o.x;
      return '<tr><td><b>' + esc(MOD_NAME[o.k] || o.k) + ' · Q' + (o.i + 1) + '</b><small>' + esc(x.q.skill || x.q.domain) + ' · ' + snippet(x.q) + '</small></td>' +
        '<td class="num"><b>' + pct(x.ok, x.seen) + '%</b><small>' + x.ok + ' of ' + x.seen + '</small></td><td class="num">' + esc(Array.isArray(x.q.answer) ? x.q.answer[0] : x.q.answer) + '</td>' +
        '<td class="num">' + wrongTop(x) + '</td><td class="num">' + (x.timed ? Math.round(x.secs / x.timed) + ' s' : '—') + '</td></tr>';
    };
    var hard = all.filter(function (o) { return o.x.seen >= 3; }).sort(function (a, b) { return a.x.ok / a.x.seen - b.x.ok / b.x.seen; }).slice(0, 12);
    var head = '<thead><tr><th>Question</th><th class="num">Correct</th><th class="num">Key</th><th class="num">Top wrong</th><th class="num">Avg time</th></tr></thead>';
    var mods = Object.keys(D.items).sort().map(function (k) {
      var list = all.filter(function (o) { return o.k === k; }), seen = list.reduce(function (s, o) { return s + o.x.seen; }, 0), ok = list.reduce(function (s, o) { return s + o.x.ok; }, 0);
      return '<details class="ad-dm"><summary><b>' + esc(MOD_NAME[k] || k) + '</b> · ' + (list[0] ? list[0].x.seen : 0) + ' students · ' + pct(ok, seen) + '% correct overall</summary>' +
        '<div class="ad-scroll"><table class="tbl ad-t">' + head + '<tbody>' + list.map(row).join('') + '</tbody></table></div></details>';
    }).join('');
    var doms = Object.keys(dom).sort(function (a, b) { return dom[a].ok / dom[a].seen - dom[b].ok / dom[b].seen; }).map(function (d) {
      var p = pct(dom[d].ok, dom[d].seen);
      return '<div class="wk"><span>' + esc(d) + '<small>' + dom[d].sec + ' · ' + dom[d].ok + ' of ' + dom[d].seen + ' answers right</small></span><b>' + p + '%</b><span class="bar"><i style="width:' + p + '%"></i></span></div>';
    }).join('');
    return '<div class="two"><div class="panel"><h3>Accuracy by domain</h3>' + doms + '</div>' +
      '<div class="panel"><h3>How to read this</h3><p class="sub">“Correct” counts the students who saw that question (a Module 2 is only seen by the students routed to it). “Top wrong” is the wrong answer chosen most, with the share of students who chose it. A question almost nobody gets right, or one where most pick the same wrong answer, is worth checking or explaining in the channel.</p></div></div>' +
      '<div class="panel"><h3>Most-missed questions</h3><div class="ad-scroll"><table class="tbl ad-t">' + head + '<tbody>' + hard.map(row).join('') + '</tbody></table></div></div>' +
      '<div class="panel"><h3>Every question, by module</h3>' + mods + '</div>';
  }

  /* ------------------------------------------------------------------ Students */
  var STU_LIST = null;
  function students() {
    if (!STU_LIST) loading('students');
    rpc('ad_students', { p_q: STU.q, p_sort: STU.sort }).then(function (list) { STU_LIST = list; drawStudents(); }, function (e) { failed(e, 'students'); });
  }
  function drawStudents() {
    var list = STU_LIST || [], o = function (v, l) { return '<option value="' + v + '"' + (STU.sort === v ? ' selected' : '') + '>' + l + '</option>'; };
    $app.innerHTML = shell('<h1 class="hello">Students</h1><p class="sub">' + list.length + (list.length === 1 ? ' account' : ' accounts') + (STU.q ? ' matching “' + esc(STU.q) + '”' : '') + '. Click a name for everything about that student.</p>' +
      '<div class="panel"><h3><span class="ad-tools"><input class="ad-in" id="stQ" type="search" placeholder="Search name or @username" value="' + esc(STU.q) + '">' +
        '<select class="ad-in" id="stSort">' + o('last', 'Last active') + o('avg', 'Mock average') + o('mocks', 'Mocks done') + o('practice', 'Practice answers') + o('joined', 'Newest accounts') + '</select>' +
        '<button class="mini" id="stCsv">Download CSV</button></span></h3>' +
      '<div class="ad-scroll"><table class="tbl ad-t"><thead><tr><th>Student</th><th class="num">Mocks</th><th class="num">Average</th><th class="num">Best</th><th class="num">Practice</th><th class="num">Battle</th><th>Last active</th><th class="num">Days</th><th>Joined</th></tr></thead><tbody>' +
      list.slice(0, 500).map(function (s) {
        return '<tr class="ad-link" data-href="#student=' + s.id + '"><td><b>' + esc(s.name || '?') + '</b><small>' + (s.username ? '@' + esc(s.username) : 'id ' + s.id) + (s.member ? '' : ' · <span class="ad-red">left the group</span>') + (s.admin ? ' · admin' : '') + '</small></td>' +
          '<td class="num">' + s.mocks + '</td><td class="num"><b>' + num(s.avg) + '</b></td><td class="num">' + num(s.best) + '</td><td class="num">' + num(s.practice) + '</td><td class="num">' + num(s.rating) + '</td>' +
          '<td>' + (s.last ? day(s.last + 'T12:00:00') : '—') + '</td><td class="num">' + (s.days || 0) + '</td><td><small>' + day(s.joined) + '</small></td></tr>';
      }).join('') + '</tbody></table></div>' + (list.length > 500 ? '<p class="foot ad-left">Showing the first 500. Search to narrow it down.</p>' : '') + '</div>', 'students');
    var inp = document.getElementById('stQ'), t = 0;
    inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { STU.q = inp.value; rpc('ad_students', { p_q: STU.q, p_sort: STU.sort }).then(function (l) { STU_LIST = l; drawStudents(); var n = document.getElementById('stQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 300); });
    document.getElementById('stSort').addEventListener('change', function (e) { STU.sort = e.target.value; students(); });
    document.getElementById('stCsv').addEventListener('click', function () {
      csv([['Name', 'Username', 'In group', 'Mocks', 'Average', 'Best', 'Practice answers', 'Battle rating', 'Last active', 'Active days', 'Joined']].concat(list.map(function (s) {
        return [s.name, s.username ? '@' + s.username : '', s.member ? 'yes' : 'no', s.mocks, s.avg, s.best, s.practice, s.rating, s.last, s.days, s.joined];
      })), 'isatprep-students.csv');
    });
  }
  function student(id) {
    loading('students');
    rpc('ad_student', { p_id: id }).then(function (s) {
      var mk = (s.mocks || []).filter(function (m) { return m.total != null; }).sort(function (a, b) { return ((mockOf(a.test) || {}).n || 0) - ((mockOf(b.test) || {}).n || 0); });
      var avg = mk.length ? Math.round(mk.reduce(function (t, m) { return t + m.total; }, 0) / mk.length) : null, best = mk.reduce(function (b, m) { return Math.max(b, m.total); }, 0);
      var pr = s.practice || {}, bt = s.battle, dset = {}; (s.days || []).forEach(function (d) { dset[d] = 1; });
      var sq = ''; for (var i = 34; i >= 0; i--) { var d = new Date(Date.now() + 5 * 3600e3 - i * 864e5).toISOString().slice(0, 10); sq += '<i' + (dset[d] ? ' class="on"' : '') + ' title="' + d + '"></i>'; }
      var rows = mk.map(function (m) {
        var g = m.integrity || {}, rt = m.routes || {}, f = flagsOf({ integrity: g, used: m.used, total: m.total, fast: 0 });
        return '<tr><td><a class="tl" href="#mock=' + encodeURIComponent(m.test) + '">' + esc(mockName(m.test)) + '</a><small>' + (m.source === 'sheet' ? 'from the results sheet' : day(m.finished)) + '</small></td>' +
          '<td class="num"><b>' + m.total + '</b></td><td class="num">' + m.rw + '</td><td class="num">' + m.math + '</td><td>' + (rt.rw ? (rt.rw === 'hard' ? 'H' : 'E') + ' · ' + (rt.math === 'hard' ? 'H' : 'E') : '—') + '</td>' +
          '<td class="num">' + mins(m.used) + '</td><td class="num">' + (g.tabSwitches == null ? '—' : g.tabSwitches) + '</td><td class="num">' + (g.awayMs == null ? '—' : Math.round(g.awayMs / 1000)) + '</td><td>' + (f.length ? '<span class="pill w">Check</span><small>' + esc(f.join('; ')) + '</small>' : '') + '</td>' +
          '<td><button class="mini" data-retake="' + esc(m.test) + '" data-who="' + s.id + '">Allow retake</button></td></tr>';
      }).join('');
      var acc = function (a, b) { return b ? pct(a, b) + '% right' : ''; };
      $app.innerHTML = shell('<p class="cap"><a class="tl" href="#students">← All students</a></p><h1 class="hello">' + esc(s.name || '?') + '</h1>' +
        '<p class="sub">' + (s.username ? '@' + esc(s.username) + ' · ' : '') + 'Telegram id ' + s.id + ' · joined ' + day(s.joined) + (s.member ? '' : ' · <span class="ad-red">not in the group now</span>') + (s.typed_name && s.typed_name !== s.name ? ' · types “' + esc(s.typed_name) + '” on mocks' : '') + '</p>' +
        '<p class="ad-acts"><a class="mini" href="user.html?id=' + s.id + '">Public profile</a>' + (s.username ? ' <a class="mini" href="https://t.me/' + encodeURIComponent(s.username) + '" target="_blank" rel="noopener">Open in Telegram ↗</a>' : '') + '</p>' +
        '<section class="metrics ad-m4">' + metric('Mocks', mk.length, avg != null ? 'average ' + avg + ' · best ' + best : 'none yet') +
          metric('Practice', num((pr.rw || 0) + (pr.math || 0) + (pr.other || 0)), 'R&amp;W ' + num(pr.rw) + ' (' + acc(pr.rw_ok, pr.rw) + ') · Math ' + num(pr.math) + ' (' + acc(pr.math_ok, pr.math) + ')' + (pr.other ? ' · banks ' + num(pr.other) : '')) +
          metric('Battle', bt ? num(bt.rating) : '—', bt ? esc(bt.nick) + ' · ' + bt.wins + 'W ' + bt.losses + 'L ' + bt.draws + 'D · ' + bt.games + ' games' : 'never played') +
          metric('Community', num(s.posts) + (s.posts === 1 ? ' post' : ' posts'), num(s.comments) + (s.comments === 1 ? ' comment' : ' comments') + ' · ' + num(s.messages) + ' messages sent') + '</section>' +
        '<div class="two"><div class="panel"><h3>Mock scores</h3><div class="box">' + (mk.length ? bars(mk, 'total', function (m) { return mockName(m.test); }) : '<p class="empty">No mocks yet.</p>') + '</div></div>' +
          '<div class="panel"><h3>Active days <span class="cap">' + (s.days || []).length + ' in total</span></h3><div class="box"><div class="sq ad-sq">' + sq + '</div><p class="sub">The last 35 days, oldest first.</p></div></div></div>' +
        '<div class="panel"><h3>Mocks</h3>' + (rows ? '<div class="ad-scroll"><table class="tbl ad-t"><thead><tr><th>Mock</th><th class="num">Total</th><th class="num">R&amp;W</th><th class="num">Math</th><th>M2</th><th class="num">Min</th><th class="num">Tabs</th><th class="num">Away s</th><th>Flags</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p class="empty">No mocks yet.</p>') + '</div>' +
        ((s.claims || []).length ? '<div class="panel"><h3>Old-username claims</h3><p class="sub">' + s.claims.map(function (c) { return '@' + esc(c.old) + ' · ' + esc(c.status); }).join('<br>') + '</p></div>' : ''), 'students');
    }, function (e) { failed(e, 'students'); });
  }

  /* ------------------------------------------------------------------ router */
  function route() {
    var h = location.hash || '#overview', m;
    window.scrollTo(0, 0);
    if ((m = h.match(/^#mock=([A-Za-z0-9_-]+)/))) { VIEW = 'mock'; return mock(m[1]); }
    if ((m = h.match(/^#student=(\d+)/))) { VIEW = 'student'; return student(+m[1]); }
    if (h === '#mocks') { VIEW = 'mocks'; return mocks(); }
    if (h === '#students') { VIEW = 'students'; return students(); }
    if (h === '#mod') { VIEW = 'mod'; loading('mod'); return load(); }
    VIEW = 'overview'; overview();
  }
  document.addEventListener('click', function (ev) {
    var rt = ev.target.closest && ev.target.closest('[data-retake]');
    if (rt) {
      var test = rt.getAttribute('data-retake'), who = +rt.getAttribute('data-who');
      if (!confirm('Allow a retake of ' + mockName(test) + '? Their current result for it is deleted from the site (the sheet keeps it). They start fresh the next time they open the site.')) return;
      rt.disabled = true;
      rpc('ad_allow_retake', { p_id: who, p_test: test }).then(function () { alert('Done. They can take ' + mockName(test) + ' again.'); student(who); },
        function (e) { rt.disabled = false; alert(/function .* does not exist/.test(String(e && e.message)) ? 'Run supabase/retake.sql in Supabase first.' : 'Couldn’t do that. Try again.'); });
      return;
    }
    var s = ev.target.closest && ev.target.closest('[data-sort]');
    if (s && MOCK_DATA) { var k = s.getAttribute('data-sort'); if (MOCK_STATE.sort === k) MOCK_STATE.dir = -MOCK_STATE.dir; else { MOCK_STATE.sort = k; MOCK_STATE.dir = k === 'name' ? 1 : -1; } drawMock(); return; }
    var tr = ev.target.closest && ev.target.closest('tr.ad-link');
    if (tr && !ev.target.closest('a,button,input,select')) location.hash = tr.getAttribute('data-href');
  });
  window.addEventListener('hashchange', function () { if (!/^#mock=/.test(location.hash)) MOCK_STATE.q = ''; route(); });
  IsatGate(route);
})();
