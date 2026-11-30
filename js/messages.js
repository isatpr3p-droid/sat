/* isatprep · Messages (messages.html): private chats between members.
     messages.html              inbox (Chats / Requests)
     messages.html?t=<id>       one chat
     messages.html?to=<tg id>   start or open a chat with a member (the Message button on profiles)
   Everything goes through the dm_* functions in supabase/messages.sql. New messages arrive live through Supabase
   Realtime (with a refresh every 15 s as a fallback). After sending, the server function sends the other person a
   Telegram alert unless they turned alerts off. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {}, $app = document.getElementById('app');
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var ERR = {
    blocked: 'You can’t message this member.', dm_off: 'This member isn’t taking new messages.', declined: 'They didn’t accept your request.',
    wait_accept: 'Wait until they accept your request.', banned: 'A moderator paused your account, so you can’t send messages.',
    slow_down: 'You’re sending very fast. Wait a moment.', too_long: 'That message is too long (2000 characters max).',
    not_found: 'That chat isn’t available.', not_member: 'Only members of the marathon group can send messages.'
  };
  var view = { tab: 'chats', inbox: [], cur: null, key: null };   // key: {t} or {to}
  var narrow = function () { return window.matchMedia('(max-width: 899px)').matches; };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s) { return document.querySelector(s); }
  function rpc(fn, a) { return IsatAccount.rpc(fn, a); }
  function me() { return (window.IsatAccount && IsatAccount.me()) || {}; }
  function errText(e) { var m = String((e && e.message) || ''); for (var k in ERR) if (m.indexOf(k) !== -1) return ERR[k]; return 'Something went wrong. Check your connection and try again.'; }
  function initial(n) { return esc(((n || '?').trim().charAt(0) || '?').toUpperCase()); }
  function nameOf(p) { return p ? (p.name || (p.username ? '@' + p.username : 'Member')) : 'Member'; }
  function profileUrl(p) { return 'user.html?' + (p.username ? 'u=' + encodeURIComponent(p.username) : 'id=' + p.id); }
  function when(iso) {
    var d = new Date(iso), now = new Date(), hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    if (d.toDateString() === now.toDateString()) return hm;
    var y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'Yesterday ' + hm;
    return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + hm;
  }
  function short(iso) { var d = new Date(iso), now = new Date(); return d.toDateString() === now.toDateString() ? when(iso) : d.getDate() + ' ' + MON[d.getMonth()]; }
  function rich(s) { return esc(s).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener nofollow ugc">$1</a>').replace(/\n/g, '<br>'); }
  function math(el) {
    if (!el || !window.renderMathInElement) return;
    try { renderMathInElement(el, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }], throwOnError: false }); } catch (e) { }
  }
  function header() {
    var tabs = (window.IsatNav && IsatNav.tabs) || [];
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '">' + t.label + '</a>'; }).join('') + '</nav>' +
      '<a class="me" href="profile.html" aria-label="Your profile">' + initial(me().first_name) + '</a></header>';
  }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'cm-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.classList.add('show'); }, 10);
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 3200);
  }
  function ask(title, body, label, danger) {
    return new Promise(function (res) {
      var d = document.createElement('div'); d.className = 'cm-dlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
      d.innerHTML = '<div class="cm-dlg-card"><h2>' + esc(title) + '</h2>' + body + '<div class="cm-dlg-row"><button class="btn' + (danger ? ' danger' : '') + '" data-ok>' + esc(label) + '</button><button class="mini" data-no>Cancel</button></div></div>';
      document.body.appendChild(d);
      var done = function (v) { d.remove(); res(v); };
      d.addEventListener('click', function (e) {
        if (e.target === d || e.target.closest('[data-no]')) return done(null);
        if (e.target.closest('[data-ok]')) { var i = d.querySelector('textarea'); done({ text: i ? i.value : '' }); }
      });
      var f = d.querySelector('textarea, [data-ok]'); if (f) f.focus();
    });
  }

  /* ------------------------------------------------------------------ inbox */
  function inboxHTML() {
    var reqs = view.inbox.filter(function (t) { return t.incoming && !t.blocked_by_me; });
    var chats = view.inbox.filter(function (t) { return !(t.incoming && !t.blocked_by_me); });
    var list = view.tab === 'requests' ? reqs : chats;
    var curId = view.cur && view.cur.thread && view.cur.thread.id;
    var rows = list.map(function (t) {
      var o = t.other || {};
      return '<a class="dm-row' + (t.unread ? ' unread' : '') + (t.id === curId ? ' on' : '') + '" href="messages.html?t=' + t.id + '" data-open="' + t.id + '">' +
        '<span class="pp-av" aria-hidden="true">' + initial(nameOf(o)) + '</span><span class="dm-mid"><b>' + esc(nameOf(o)) + '</b>' +
        '<small>' + (t.outgoing ? 'Request sent · ' : t.status === 'declined' ? 'Not accepted · ' : '') + (t.last_mine ? 'You: ' : '') + esc(t.preview || '') + '</small></span>' +
        '<span class="dm-when">' + (t.last_at ? short(t.last_at) : '') + (t.unread ? '<i class="dm-dot" aria-label="unread"></i>' : '') + '</span></a>';
    }).join('');
    return '<div class="dm-tabs filters" role="group" aria-label="Show">' +
        '<button data-tab="chats" aria-pressed="' + (view.tab === 'chats') + '">Chats</button>' +
        '<button data-tab="requests" aria-pressed="' + (view.tab === 'requests') + '">Requests' + (reqs.length ? ' <span class="dm-n">' + reqs.length + '</span>' : '') + '</button></div>' +
      (rows || '<p class="empty">' + (view.tab === 'requests' ? 'No message requests.' : 'No chats yet. Open someone’s profile and tap <b>Message</b>.') + '</p>');
  }
  function loadInbox() {
    return rpc('dm_inbox').then(function (list) {
      view.inbox = list || [];
      var box = $('#dmInbox'); if (box) box.innerHTML = inboxHTML();
    }, function (e) { var box = $('#dmInbox'); if (box) box.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>'; });
  }

  /* ------------------------------------------------------------------ one chat */
  function bannerHTML(c) {
    var t = c.thread, o = nameOf(c.other), w = c.why_not, first = esc(o.split(' ')[0]);
    if (t && t.blocked_by_me) return '<div class="dm-banner">You blocked ' + first + '. <button class="mini" data-unblock>Unblock</button></div>';
    if (w === 'blocked') return '<div class="dm-banner">You can’t message ' + first + '.</div>';
    if (w === 'banned') return '<div class="dm-banner">A moderator paused your account, so you can’t send messages.</div>';
    if (t && t.incoming) return '<div class="dm-banner req"><b>' + esc(o) + ' wants to message you.</b> Reply or accept to chat. They can’t send more until you do.' +
      '<div class="cm-row"><button class="btn" data-accept>Accept</button><button class="mini" data-decline>Decline</button><button class="mini danger" data-block>Block</button></div></div>';
    if (w === 'wait_accept') return '<div class="dm-banner">Request sent. You can write again once ' + first + ' accepts.</div>';
    if (w === 'declined') return '<div class="dm-banner">' + first + ' didn’t accept your request.</div>';
    if (w === 'dm_off') return '<div class="dm-banner">' + first + ' isn’t taking new messages.</div>';
    if (!t) return '<div class="dm-banner">Your first message goes to ' + first + ' as a request. They can accept or decline it.</div>';
    return '';
  }
  function chatHTML() {
    var c = view.cur, o = c.other || {}, t = c.thread, canSend = !c.why_not && !(t && t.blocked_by_me);
    var msgs = (c.messages || []).map(function (m, i, a) {
      var gap = i === 0 || Date.parse(m.at) - Date.parse(a[i - 1].at) > 15 * 60000;
      return (gap ? '<div class="dm-time">' + when(m.at) + '</div>' : '') + '<div class="dm-msg' + (m.mine ? ' mine' : '') + '"><div class="dm-bub">' + rich(m.body) + '</div></div>';
    }).join('');
    return '<div class="dm-chat">' +
      '<div class="dm-chead">' + (narrow() ? '<a class="dm-back" href="messages.html" aria-label="Back to messages">←</a>' : '') +
        '<span class="pp-av" aria-hidden="true">' + initial(nameOf(o)) + '</span><a class="dm-who" href="' + profileUrl(o) + '"><b>' + esc(nameOf(o)) + '</b>' + (o.username ? '<small>@' + esc(o.username) + '</small>' : '') + '</a>' +
        (t ? '<button class="cm-link" data-report>Report</button>' + (t.blocked_by_me ? '' : '<button class="cm-link" data-block>Block</button>') : '') + '</div>' +
      '<div class="dm-msgs" id="dmMsgs">' + (msgs || '<p class="dm-empty">No messages yet. Say hi 👋</p>') + '</div>' +
      bannerHTML(c) +
      (canSend ? '<form class="dm-send" id="dmSend"><label class="sr" for="dmText">Message</label><textarea id="dmText" rows="1" maxlength="2000" placeholder="' + (t && t.incoming ? 'Reply to accept…' : 'Message… (math: $x^2$)') + '"></textarea><button class="btn" type="submit">Send</button></form>' : '') +
      '</div>';
  }
  function paintChat(keepDraft) {
    var pane = $('#dmPane'); if (!pane || !view.cur) return;
    var draft = keepDraft && $('#dmText') ? $('#dmText').value : '';
    pane.innerHTML = chatHTML(); math(pane);
    var box = $('#dmMsgs'); if (box) box.scrollTop = box.scrollHeight;
    var ta = $('#dmText'); if (ta) { ta.value = draft; grow(ta); if (!narrow()) ta.focus(); }
  }
  function grow(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; }
  function openChat(key, quiet) {
    view.key = key;
    var pane = $('#dmPane'); if (pane && !quiet) pane.innerHTML = '<p class="empty">Loading…</p>';
    return rpc('dm_open', { p_thread: key.t || null, p_with: key.to || null }).then(function (c) {
      view.cur = c;
      if (c.thread && !key.t) { view.key = { t: c.thread.id }; try { history.replaceState(null, '', 'messages.html?t=' + c.thread.id); } catch (e) { } }
      document.title = (CFG.brand || 'isatprep') + ' · ' + nameOf(c.other);
      paintChat(quiet);
      if (window.IsatNav && IsatNav.refreshBadge) IsatNav.refreshBadge();
    }, function (e) { if (pane) pane.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>'; });
  }

  /* ------------------------------------------------------------------ page */
  function screen() {
    var sp = new URLSearchParams(location.search), t = sp.get('t'), to = sp.get('to');
    var key = t && /^\d+$/.test(t) ? { t: +t } : to && /^\d+$/.test(to) ? { to: +to } : null;
    var chatOnly = key && narrow();
    $app.innerHTML = '<div class="wrap">' + header() +
      (chatOnly ? '' : '<div class="cap">Private</div><h1 class="hello">Messages</h1><p class="sub">Chats with other members. Admins can read a chat only if someone in it reports it.</p>') +
      '<div class="dm-layout' + (key ? ' has-chat' : '') + '">' +
        (chatOnly ? '' : '<aside class="dm-inbox" id="dmInbox"><p class="empty">Loading…</p></aside>') +
        '<section class="dm-pane" id="dmPane">' + (key ? '' : '<p class="empty dm-pick">Pick a chat, or open someone’s profile and tap <b>Message</b>.</p>') + '</section>' +
      '</div></div>';
    if (!chatOnly) loadInbox();
    if (key) openChat(key);
  }
  function refresh() {
    if (document.hidden) return;
    if ($('#dmInbox')) loadInbox();
    if (view.key && $('#dmPane') && !($('#dmText') && $('#dmText').value)) openChat(view.key, true);
  }
  var rt = null;
  function live() {
    var tg = me().tg_id; if (!tg) return;
    IsatAccount.client().then(function (sb) {
      var t = null;
      rt = sb.channel('dm-' + tg).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_messages' }, function () {
        clearTimeout(t); t = setTimeout(refresh, 250);
      }).subscribe();
    }, function () { });
  }

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-tab],[data-open],[data-accept],[data-decline],[data-block],[data-unblock],[data-report]'); if (!b) return;
    var c = view.cur;
    if (b.hasAttribute('data-tab')) { view.tab = b.getAttribute('data-tab'); $('#dmInbox').innerHTML = inboxHTML(); return; }
    if (b.hasAttribute('data-open')) {
      if (narrow()) return;                       // phones follow the link to a chat-only page
      ev.preventDefault(); var id = +b.getAttribute('data-open');
      try { history.pushState(null, '', 'messages.html?t=' + id); } catch (e) { }
      openChat({ t: id }).then(loadInbox); return;
    }
    if (!c) return;
    var other = c.other || {}, first = esc(nameOf(other).split(' ')[0]);
    if (b.hasAttribute('data-accept') || b.hasAttribute('data-decline')) {
      var yes = b.hasAttribute('data-accept');
      rpc('dm_answer', { p_thread: c.thread.id, p_accept: yes }).then(function () { if (yes) openChat({ t: c.thread.id }); else location.href = 'messages.html'; }, function (e) { toast(errText(e)); });
      return;
    }
    if (b.hasAttribute('data-block')) {
      ask('Block ' + nameOf(other) + '?', '<p class="sub">Neither of you can send messages in this chat. You can unblock later.</p>', 'Block', true).then(function (r) {
        if (r) rpc('dm_block', { p_user: other.id, p_on: true }).then(function () { toast('Blocked.'); openChat(view.key); loadInbox(); }, function (e) { toast(errText(e)); });
      });
      return;
    }
    if (b.hasAttribute('data-unblock')) { rpc('dm_block', { p_user: other.id, p_on: false }).then(function () { openChat(view.key); }, function (e) { toast(errText(e)); }); return; }
    if (b.hasAttribute('data-report')) {
      ask('Report this chat', '<p class="sub">An admin will read this conversation to check it. What happened?</p><label class="sr" for="rp">Reason</label><textarea id="rp" rows="3" maxlength="300" placeholder="e.g. spam, rude, scam, selling answers…"></textarea>', 'Report').then(function (r) {
        if (r) rpc('dm_report', { p_thread: c.thread.id, p_reason: r.text }).then(function () { toast('Thanks. An admin will check it. You can also block ' + first + '.'); }, function (e) { toast(errText(e)); });
      });
    }
  });
  document.addEventListener('input', function (ev) { if (ev.target.id === 'dmText') grow(ev.target); });
  document.addEventListener('keydown', function (ev) {
    if (ev.target.id === 'dmText' && ev.key === 'Enter' && !ev.shiftKey && !narrow()) { ev.preventDefault(); $('#dmSend').requestSubmit ? $('#dmSend').requestSubmit() : $('#dmSend').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); }
  });
  document.addEventListener('submit', function (ev) {
    if (ev.target.id !== 'dmSend') return;
    ev.preventDefault();
    var ta = $('#dmText'), txt = ta.value.trim(), btn = ev.target.querySelector('button'), c = view.cur;
    if (!txt || !c) return;
    btn.disabled = true;
    rpc('dm_send', { p_to: c.other.id, p_body: txt }).then(function (r) {
      ta.value = '';
      session().then(function (s) {   // Telegram alert for the other person (best effort)
        if (s) fetch(CFG.supabaseUrl + '/functions/v1/isatprep', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseKey, Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify({ action: 'dm_notify', thread: r.thread }) }).catch(function () { });
      });
      return openChat({ t: r.thread }, true).then(function () { if ($('#dmInbox')) loadInbox(); });
    }, function (e) { btn.disabled = false; toast(errText(e)); });
  });
  function session() { return IsatAccount.client().then(function (sb) { return sb.auth.getSession(); }).then(function (r) { return r.data && r.data.session; }, function () { return null; }); }

  /* ------------------------------------------------------------------ boot */
  if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = '<div class="wrap">' + header() + '<p class="empty">Messages need the Telegram login, which is switched off.</p></div>'; return; }
  IsatGate(function () {
    screen(); live();
    setInterval(refresh, 15000);
    window.addEventListener('popstate', screen);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
  });
})();
