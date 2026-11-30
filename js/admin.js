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
    IsatAccount.rpc('acct_admin_overview').then(draw, function (e) {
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
      '<div class="panel"><h3>Old-results claims</h3>' + (rows ? '<table class="tbl"><thead><tr><th>Student</th><th>Old username and its results</th><th class="act"><span class="sr">Decision</span></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="empty">No claims yet.</p>') + '</div>');
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-ok],[data-no]'); if (!b) return;
    var ok = b.hasAttribute('data-ok'), id = +(b.getAttribute('data-ok') || b.getAttribute('data-no'));
    b.disabled = true;
    IsatAccount.rpc('acct_admin_decide', { p_id: id, p_ok: ok }).then(load, function () { b.disabled = false; alert('Couldn’t save that. Try again.'); });
  });
  IsatGate(load);
})();
