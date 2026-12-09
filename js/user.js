/* isatprep · People: member profiles and search (user.html).
     user.html               search members by name or @handle
     user.html?u=<handle>    a member's profile        (also ?id=<telegram id>, or ?nick=<Battle nickname> from Battle)
   Data comes from pf_* functions in supabase/profiles.sql (members only). Mock scores show only if that member switched
   "Show my scores" on (Me page). The Message button opens a chat on messages.html. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {}, $app = document.getElementById('app');
  var TZ = CFG.timeZone || 'Asia/Tashkent';
  var RANKS = [{ name: 'Bronze', min: 0 }, { name: 'Silver', min: 1100 }, { name: 'Gold', min: 1250 }, { name: 'Diamond', min: 1400 }, { name: 'Mythic', min: 1550 }, { name: 'Legendary', min: 1700 }, { name: '1600', min: 1850 }];
  var FLAIR = { help: 'SAT help', scores: 'Scores & wins', tips: 'Study tips', offtopic: 'Off-topic' };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s) { return document.querySelector(s); }
  function rpc(fn, a) { return IsatAccount.rpc(fn, a); }
  function me() { return (window.IsatAccount && IsatAccount.me()) || {}; }
  function rankOf(r) { var x = RANKS[0]; RANKS.forEach(function (k) { if (r >= k.min) x = k; }); return x.name; }
  function initial(n) { return esc(((n || '?').trim().charAt(0) || '?').toUpperCase()); }
  function profileUrl(p) { return 'user.html?' + (p.username ? 'u=' + encodeURIComponent(p.username) : 'id=' + p.id); }
  function month(iso) { var d = new Date(iso); return isNaN(d) ? '' : MON[d.getMonth()] + ' ' + d.getFullYear(); }
  function day(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getDate() + ' ' + MON[d.getMonth()]; }
  var dayFmt; try { dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { dayFmt = null; }
  function dayKey(t) { var d = new Date(t); return dayFmt ? dayFmt.format(d) : d.toISOString().slice(0, 10); }
  function shift(k, n) { var d = new Date(k + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function streak(days) {
    var seen = {}; (days || []).forEach(function (d) { seen[d] = 1; });
    var today = dayKey(Date.now()), d = seen[today] ? today : shift(today, -1), n = 0;
    while (seen[d]) { n++; d = shift(d, -1); }
    return n;
  }
  function header(active) {
    var tabs = (window.IsatNav && IsatNav.tabs) || [];
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '"' + (t.id === active ? ' class="on" aria-current="page"' : '') + '>' + t.label + '</a>'; }).join('') + '</nav>' +
      '<a class="me" href="profile.html" aria-label="Your profile">' + initial(me().first_name) + '</a></header>';
  }
  function cell(lab, val, sub) { return '<div class="m"><div class="cap">' + lab + '</div><div class="val">' + val + '</div>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '</div>'; }
  function errText(e) { return /not_found/.test(String(e && e.message)) ? 'This member wasn’t found. They may not have logged in yet.' : 'Couldn’t load. Check your connection and try again.'; }

  /* ------------------------------------------------------------------ search */
  var timer = null;
  function personRow(p) {
    return '<a class="pp-row" href="' + profileUrl(p) + '"><span class="pp-av" aria-hidden="true">' + initial(p.name || p.username) + '</span>' +
      '<span class="pp-who"><b>' + esc(p.name || ('@' + p.username)) + (p.admin ? ' <span class="pill o">admin</span>' : '') + '</b>' + (p.username ? '<small>@' + esc(p.username) + '</small>' : '') + '</span>' +
      (p.rating != null ? '<span class="pp-rank"><span class="cap">' + rankOf(p.rating) + '</span><b>' + p.rating + '</b></span>' : '') + '</a>';
  }
  function runSearch(q) {
    var box = $('#ppList');
    rpc('pf_search', { p_q: q }).then(function (list) {
      if (!box || $('#ppQ').value.trim() !== q) return;
      box.innerHTML = (list || []).length ? (q ? '' : '<p class="cap pp-note">Recently active</p>') + list.map(personRow).join('') : '<p class="empty">Nobody found for “' + esc(q) + '”.</p>';
    }, function (e) { if (box) box.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>'; });
  }
  function screenSearch() {
    $app.innerHTML = '<div class="wrap">' + header('community') +
      '<div class="cap">Members only</div><h1 class="hello">People</h1><p class="sub">Find anyone in the marathon by name or @handle.</p>' +
      '<label class="sr" for="ppQ">Search people</label><input id="ppQ" class="pp-search" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search by name or @handle">' +
      '<div id="ppList" class="pp-list" aria-live="polite"><p class="empty">Loading…</p></div><p class="foot"><a class="tl" href="community.html">Back to Community</a></p></div>';
    var q = $('#ppQ');
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { runSearch(q.value.trim()); }, 250); });
    runSearch('');
  }

  /* ------------------------------------------------------------------ profile */
  function battleCell(b) {
    if (!b) return cell('Battle', '—', 'No battles yet');
    if (b.ranked) return cell('Battle rank', esc(rankOf(b.rating)), b.rating + ' · ' + b.w + 'W ' + b.l + 'L');
    return cell('Battle', b.games ? b.games + ' played' : '—', 'Not ranked yet');
  }
  function profileHTML(p) {
    if (p.battle_only) {
      var b = p.battle;
      return '<div class="wrap">' + header('battle') + '<a class="cm-back" href="battle.html">← Battle</a>' +
        '<div class="idrow"><span class="me big" aria-hidden="true">' + initial(b.nick) + '</span><div><div class="cap">Battle player</div><h1>' + esc(b.nick) + '</h1></div></div>' +
        '<section class="metrics">' + battleCell(b) + cell('Battles', b.games || 0, '') + '</section>' +
        '<p class="empty">This player hasn’t logged in with Telegram yet, so there’s no full profile.</p></div>';
    }
    var nm = p.name || ('@' + p.username), st = streak(p.days);
    var msg = p.self ? '<a class="mini" href="profile.html">Edit privacy on Me</a>'
      : p.dm_off ? '<span class="pp-off">Not taking messages</span>'
      : '<a class="btn" href="messages.html?to=' + p.id + '">Message</a>';
    var scores = !p.scores_shown ? '<p class="empty">' + esc(nm.split(' ')[0]) + ' keeps mock scores private.</p>'
      : (p.scores || []).length ? '<table class="tbl"><thead><tr><th>Mock</th><th class="num hm">R&amp;W</th><th class="num hm">Math</th><th class="num">Total</th><th class="hm">Date</th></tr></thead><tbody>' +
          p.scores.slice().reverse().map(function (s) { return '<tr><td class="mono">' + esc(s.test.replace(/^mock(\d+).*$/, 'Mock $1')) + '</td><td class="num mono hm">' + (s.rw == null ? '—' : s.rw) + '</td><td class="num mono hm">' + (s.math == null ? '—' : s.math) + '</td><td class="num mono">' + s.total + '</td><td class="hm">' + (s.at ? day(s.at) : '') + '</td></tr>'; }).join('') + '</tbody></table>'
        : '<p class="empty">No finished mocks yet.</p>';
    var best = p.scores_shown && (p.scores || []).length ? Math.max.apply(null, p.scores.map(function (s) { return s.total; })) : null;
    var posts = (p.recent || []).length ? p.recent.map(function (x) {
      return '<a class="pp-post" href="community.html#p=' + x.id + '"><span class="pill' + (x.flair === 'help' ? ' o' : '') + '">' + esc(FLAIR[x.flair] || x.flair) + '</span><b>' + esc(x.title) + '</b><small>' + x.score + ' upvotes · ' + x.comments + ' comments · ' + day(x.at) + '</small></a>';
    }).join('') : '<p class="empty">No posts yet.</p>';
    return '<div class="wrap">' + header('community') + '<a class="cm-back" href="user.html">← People</a>' +
      '<div class="pp-head"><div class="idrow"><span class="me big" aria-hidden="true">' + initial(nm) + '</span><div>' +
        '<div class="cap">' + (p.self ? 'Your public profile' : 'Member since ' + month(p.joined)) + '</div>' +
        '<h1>' + esc(nm) + (p.admin ? ' <span class="pill o">admin</span>' : '') + '</h1>' + (p.username ? '<p class="sub pp-handle">@' + esc(p.username) + '</p>' : '') +
      '</div></div><div class="pp-act">' + msg + '</div></div>' +
      (p.self && !p.show_scores ? '<p class="pp-tip">Only you can see your scores here. Others see “private” until you switch on <a class="tl" href="profile.html">Show my scores</a>.</p>' : '') +
      '<section class="metrics">' + battleCell(p.battle) + cell('Streak', st + (st === 1 ? ' day' : ' days'), '') +
        cell('Best score', best != null ? best : p.scores_shown ? '—' : 'Private', p.scores_shown ? p.mocks + (p.mocks === 1 ? ' mock done' : ' mocks done') : '') +
        cell('Community', p.posts + (p.posts === 1 ? ' post' : ' posts'), p.comments + ' comments') + '</section>' +
      '<div class="two"><div class="panel"><h3>Mock scores</h3>' + scores + '</div><div class="panel"><h3>Posts</h3>' + posts + '</div></div></div>';
  }
  // Friend streak with this member (supabase/phase2.sql fs_with): a chip under the name. Started from the chat menu in Messages.
  function friendStreak(p) {
    rpc('fs_with', { p_id: p.id }).then(function (f) {
      var box = document.querySelector('.pp-head .idrow > div'); if (!f || !box) return;
      var first = (p.name || p.username || '').split(' ')[0], t;
      if (f.status === 'on') t = f.streak ? '🔥 ' + f.streak + '-day friend streak' + (f.done ? ' · you both played today' : f.risk ? ' · play today to keep it' : '') : '🔥 Friend streak on · it starts the first day you both play';
      else if (f.status === 'asked') t = f.mine ? '🔥 Friend streak invite sent' : '🔥 ' + first + ' invited you to a friend streak. Answer in your chat.';
      if (!t) return;
      var el = document.createElement('a'); el.className = 'pp-fs' + (f.status === 'on' && f.risk ? ' risk' : ''); el.href = 'messages.html?to=' + p.id; el.textContent = t;
      box.appendChild(el);
    }, function () { });
  }
  function screenProfile(q) {
    $app.innerHTML = '<div class="wrap">' + header('community') + '<p class="empty">Loading…</p></div>';
    rpc('pf_get', q).then(function (p) {
      document.title = (CFG.brand || 'isatprep') + ' · ' + (p.battle_only ? p.battle.nick : (p.name || '@' + p.username));
      $app.innerHTML = profileHTML(p);
      if (!p.self && !p.battle_only && p.id) friendStreak(p);
      if (!p.battle_only && p.id && window.IsatNav && IsatNav.awards) IsatNav.awards(document.querySelector('.pp-head .idrow'), p.id);
    }, function (e) { $app.innerHTML = '<div class="wrap">' + header('community') + '<a class="cm-back" href="user.html">← People</a><p class="empty">' + esc(errText(e)) + '</p></div>'; });
  }

  /* ------------------------------------------------------------------ boot */
  if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = '<div class="wrap">' + header('community') + '<p class="empty">Profiles need the Telegram login, which is switched off.</p></div>'; return; }
  IsatGate(function () {
    var sp = new URLSearchParams(location.search), u = sp.get('u'), id = sp.get('id'), nick = sp.get('nick');
    if (u || id || nick) screenProfile({ p_username: u || null, p_id: id && /^\d+$/.test(id) ? +id : null, p_nick: nick || null });
    else screenSearch();
  });
})();
