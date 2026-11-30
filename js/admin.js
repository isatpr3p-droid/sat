/* isatprep · admin page: accounts count and "my old results were under another username" claims.
   Only accounts with tg_accounts.is_admin = true can load the data (checked in the database, supabase/accounts.sql). */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {}, $app = document.getElementById('app');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function shell(inner) {
    return '<div class="wrap"><header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a><span class="cap" style="margin-left:auto">Admin</span></header>' + inner + '</div>';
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
    $app.innerHTML = shell(
      '<h1 class="hello">Accounts</h1><p class="sub">Approve a claim only if the names in the results match the person asking.</p>' +
      '<section class="metrics">' +
        '<div class="m"><div class="cap">Accounts</div><div class="val">' + d.accounts + '</div></div>' +
        '<div class="m"><div class="cap">In the group</div><div class="val">' + d.members + '</div></div>' +
        '<div class="m"><div class="cap">Imported sheet rows</div><div class="val">' + d.sheet_rows + '</div></div>' +
        '<div class="m"><div class="cap">Claims waiting</div><div class="val">' + open.length + '</div></div>' +
      '</section>' +
      communityHTML(d.cm) + dmHTML(d.dm) +
      '<div class="panel"><h3>Old-results claims</h3>' + (rows ? '<table class="tbl"><thead><tr><th>Student</th><th>Old username and its results</th><th class="act"><span class="sr">Decision</span></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="empty">No claims yet.</p>') + '</div>');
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
      var names = {}; names[r.a.id] = r.a; names[r.b.id] = r.b;
      var msgs = (r.messages || []).map(function (m) { var a = names[m.from] || {}; return '<div class="ad-msg"><b>' + esc(a.name || a.username || '?') + '</b> <small>' + day(m.at) + '</small><div>' + esc(m.body) + '</div></div>'; }).join('');
      var reps = (r.reports || []).map(function (x) { return who(x.by) + (x.reason ? ': “' + esc(x.reason) + '”' : ''); }).join('<br>');
      return '<details class="ad-dm"><summary><b>' + who(r.a) + '</b> ↔ <b>' + who(r.b) + '</b><small>Reported by ' + reps + '</small></summary><div class="ad-msgs">' + (msgs || '<p class="empty">No messages.</p>') + '</div>' +
        '<div class="cm-row"><button class="mini" data-dmclose="' + r.thread + '">Close report</button><button class="mini" data-cmlift-ban="' + r.a.id + '">Ban ' + esc((r.a.name || '').split(' ')[0] || 'A') + ' 7 days</button><button class="mini" data-cmlift-ban="' + r.b.id + '">Ban ' + esc((r.b.name || '').split(' ')[0] || 'B') + ' 7 days</button></div></details>';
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
  IsatGate(load);
})();
