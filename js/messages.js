/* isatprep · Messages (messages.html): private chats between members.
     messages.html              inbox (Chats / Requests, New message search)
     messages.html?t=<id>       one chat
     messages.html?to=<tg id>   start or open a chat with a member (the Message button on profiles)
   Server: the dm_* functions in supabase/messages.sql + messages_v2.sql. Photos: private Storage bucket "dm"
   (<chat id>/<sender id>/<random>.webp), shown through short-lived signed links.
   Live: Supabase Realtime row changes on dm_messages (new, edited, reacted, unsent) plus a per-chat broadcast channel
   for "typing…" and "seen" pings; a refresh every 15 s is the fallback. After sending, the server function sends the
   other person a Telegram alert unless they turned alerts off or muted the chat.
   Feel (v3): only changed bubbles are redrawn (new ones slide in), sticky day chips, bubbles grouped by sender, a ↓ button
   with the count of new messages, drafts kept per chat, swipe left to reply / long-press for the menu / double-tap ❤️
   on phones (swipe left), "online" and "last seen" (dm_heartbeat / dm_seen in supabase/messages_v3.sql), a soft sound and a browser
   notification for new messages (bell menu in the chat list). */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {}, $app = document.getElementById('app');
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var EMOJI = ['👍', '❤️', '😂', '😮', '🔥', '🙏'];
  var ERR = {
    blocked: 'You can’t message this member.', dm_off: 'This member isn’t taking new messages.', declined: 'They didn’t accept your request.',
    wait_accept: 'Wait until they accept your request.', banned: 'A moderator paused your account, so you can’t send messages.',
    slow_down: 'You’re sending very fast. Wait a moment.', too_long: 'That message is too long (2000 characters max).',
    too_old: 'Messages can only be edited for 48 hours.', bad_image: 'That photo didn’t upload. Try again.',
    not_found: 'That chat isn’t available.', not_member: 'Only members of the marathon group can send messages.'
  };
  var IC = {
    clip: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5 12.6 20a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    more: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    pen: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M15 3l6 6-3 1-4 4 1 5-2 1-4-5-5 5-1-1 5-5-5-4 1-2 5 1 4-4z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    reply: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v5"/></svg>',
    mute: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5ZM22 9l-6 6M16 9l6 6"/></svg>'
  };
  var view = { tab: 'chats', inbox: [], cur: null, key: null, from: null, more: false, older: false,
               reply: null, edit: null, pending: [], search: null, typingTill: 0, seen: {}, below: 0 };
  var alias = {};                // server message id -> key of the bubble shown while it was sending (no flicker on "sent")
  var urls = {};                 // photo path -> { u: signed or local url, exp: ms }
  var seq = 0;
  var narrow = function () { return window.matchMedia('(max-width: 899px)').matches; };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s) { return document.querySelector(s); }
  function rpc(fn, a) { return IsatAccount.rpc(fn, a); }
  function me() { return (window.IsatAccount && IsatAccount.me()) || {}; }
  function errText(e) { var m = String((e && e.message) || e || ''); for (var k in ERR) if (m.indexOf(k) !== -1) return ERR[k]; return 'Something went wrong. Check your connection and try again.'; }
  function initial(n) { return esc(((n || '?').trim().charAt(0) || '?').toUpperCase()); }
  function nameOf(p) { return p ? (p.name || (p.username ? '@' + p.username : 'Member')) : 'Member'; }
  function firstOf(p) { return nameOf(p).split(' ')[0]; }
  function profileUrl(p) { return 'user.html?' + (p.username ? 'u=' + encodeURIComponent(p.username) : 'id=' + p.id); }
  function hm(d) { return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function when(iso) {
    var d = new Date(iso), now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Today ' + hm(d);
    var y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'Yesterday ' + hm(d);
    return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + hm(d);
  }
  function dayKey(iso) { return new Date(iso).toDateString(); }
  function dayLabel(iso) {
    var d = new Date(iso), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    var days = (now - d) / 864e5;
    if (days < 6) return d.toLocaleDateString('en-GB', { weekday: 'long' });
    return d.getDate() + ' ' + MON[d.getMonth()] + (d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : '');
  }
  // online / last seen (dm_seen): online = on the site in the last 2.5 minutes
  function isOnline(id) { var t = view.seen[id]; return !!t && Date.now() - Date.parse(t) < 150000; }
  function seenLabel(id) {
    var t = view.seen[id]; if (!t) return '';
    var d = new Date(t), ago = (Date.now() - d) / 60000, now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
    if (ago < 2.5) return 'online';
    if (ago < 60) return 'last seen ' + Math.max(1, Math.round(ago)) + ' min ago';
    if (d.toDateString() === now.toDateString()) return 'last seen today at ' + hm(d);
    if (d.toDateString() === y.toDateString()) return 'last seen yesterday at ' + hm(d);
    return 'last seen ' + d.getDate() + ' ' + MON[d.getMonth()];
  }
  function loadSeen(ids) {
    ids = ids.filter(function (x) { return x; }); if (!ids.length) return Promise.resolve();
    return rpc('dm_seen', { p_ids: ids }).then(function (m) {
      Object.keys(m || {}).forEach(function (k) { view.seen[k] = m[k]; });
      paintHead(); if (view.search == null && $('#dmInbox')) paintDots();
    }, function () { });
  }
  function paintDots() { Array.prototype.forEach.call(document.querySelectorAll('.dm-row[data-other]'), function (r) { var a = r.querySelector('.pp-av'); if (a) a.classList.toggle('on', isOnline(r.getAttribute('data-other'))); }); }
  // drafts: what you typed but didn't send stays with that chat (this device)
  function draftKey() { var c = view.cur; return c ? 'isatprep:dm-draft:' + (c.thread ? 't' + c.thread.id : 'to' + (c.other && c.other.id)) : null; }
  function getDraft(k) { try { return k ? localStorage.getItem(k) || '' : ''; } catch (e) { return ''; } }
  function setDraft(k, v) { try { if (!k) return; if (v && v.trim()) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { } }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { } }
  function alertNew(title, body, url, soft) { if (window.IsatNav && IsatNav.alert) IsatNav.alert(title, body, url, soft); }
  function short(iso) { var d = new Date(iso), now = new Date(); return d.toDateString() === now.toDateString() ? hm(d) : d.getDate() + ' ' + MON[d.getMonth()]; }
  function rich(s) { return esc(s).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener nofollow ugc">$1</a>').replace(/\n/g, '<br>'); }
  function plain(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function math(el) {
    if (!el || !window.renderMathInElement) return;
    try { renderMathInElement(el, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }], throwOnError: false }); } catch (e) { }
  }
  function header() {
    var tabs = (window.IsatNav && IsatNav.tabs) || [];
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '"' + (t.id === 'messages' ? ' class="on" aria-current="page"' : '') + '>' + t.label + '</a>'; }).join('') + '</nav>' +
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
  function client() { return IsatAccount.client(); }
  function session() { return client().then(function (sb) { return sb.auth.getSession(); }).then(function (r) { return r.data && r.data.session; }, function () { return null; }); }
  function notify(thread) {   // Telegram alert for the other person (best effort; the server decides whether to send)
    session().then(function (s) {
      if (s) fetch(CFG.supabaseUrl + '/functions/v1/isatprep', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseKey, Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify({ action: 'dm_notify', thread: thread }) }).catch(function () { });
    });
  }

  /* ------------------------------------------------------------------ popover menus */
  function closeMenu() { var m = $('.dm-pop'); if (m) m.remove(); }
  function openMenu(anchor, html, cls) {
    closeMenu();
    var m = document.createElement('div'); m.className = 'dm-pop ' + (cls || ''); m.setAttribute('role', 'menu'); m.innerHTML = html;
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight, vw = document.documentElement.clientWidth;
    var top = r.bottom + 6 + h > window.innerHeight - 8 ? r.top - h - 6 : r.bottom + 6;
    var left = Math.max(8, Math.min(vw - w - 8, (anchor.closest('.mine') ? r.right - w : r.left)));
    m.style.top = Math.max(8, top) + 'px'; m.style.left = left + 'px';
    var f = m.querySelector('button'); if (f && !narrow()) f.focus({ preventScroll: true });
    return m;
  }

  /* ------------------------------------------------------------------ inbox */
  function inboxHTML() {
    if (view.search != null) return searchHTML();
    var reqs = view.inbox.filter(function (t) { return t.incoming && !t.blocked_by_me; });
    var chats = view.inbox.filter(function (t) { return !(t.incoming && !t.blocked_by_me); });
    var list = view.tab === 'requests' ? reqs : chats;
    var curId = view.cur && view.cur.thread && view.cur.thread.id;
    var rows = list.map(function (t) {
      var o = t.other || {};
      var dr = getDraft('isatprep:dm-draft:t' + t.id);
      return '<a class="dm-row' + (t.unread ? ' unread' : '') + (t.muted ? ' muted' : '') + (t.id === curId ? ' on' : '') + '" href="messages.html?t=' + t.id + '" data-open="' + t.id + '" data-other="' + (o.id || '') + '">' +
        '<span class="pp-av' + (isOnline(o.id) ? ' on' : '') + '" aria-hidden="true">' + initial(nameOf(o)) + '</span><span class="dm-mid"><b>' + esc(nameOf(o)) +
          (t.pinned ? '<i class="dm-ic" title="Pinned">' + IC.pin + '</i>' : '') + (t.muted ? '<i class="dm-ic" title="Muted">' + IC.mute + '</i>' : '') + '</b>' +
        '<small>' + (dr && t.id !== curId ? '<em class="dm-draft">Draft:</em> ' + esc(plain(dr, 60)) : (t.outgoing ? 'Request sent · ' : t.status === 'declined' ? 'Not accepted · ' : '') + (t.last_mine ? 'You: ' : '') + esc(t.preview || '')) + '</small></span>' +
        '<span class="dm-when">' + (t.last_at ? short(t.last_at) : '') + (t.unread ? '<i class="dm-dot" aria-label="unread"></i>' : '') + '</span></a>';
    }).join('');
    return '<div class="dm-ihead"><div class="dm-tabs filters" role="group" aria-label="Show">' +
        '<button data-tab="chats" aria-pressed="' + (view.tab === 'chats') + '">Chats</button>' +
        '<button data-tab="requests" aria-pressed="' + (view.tab === 'requests') + '">Requests' + (reqs.length ? ' <span class="dm-n">' + reqs.length + '</span>' : '') + '</button></div>' +
        '<button class="icon-btn dm-bell" data-bell aria-label="Notifications and sound" aria-haspopup="menu">' + IC.bell + '</button>' +
        '<button class="mini dm-new" data-new>' + IC.pen + ' New</button></div>' +
      (rows || '<p class="empty">' + (view.tab === 'requests' ? 'No message requests.' : 'No chats yet. Tap <b>New</b> to find someone.') + '</p>');
  }
  function searchHTML() {
    return '<div class="dm-ihead"><label class="sr" for="dmFind">Find a member</label><input id="dmFind" class="dm-find" type="search" autocomplete="off" placeholder="Name or @username" value="' + esc(view.search) + '">' +
      '<button class="mini" data-new-close>Cancel</button></div><div id="dmFound"><p class="empty">Searching…</p></div>';
  }
  var findT = null, findSeq = 0;
  function runFind() {
    var q = view.search || '', my = ++findSeq;
    rpc('pf_search', { p_q: q }).then(function (list) {
      if (my !== findSeq) return;
      var mine = me().tg_id, box = $('#dmFound'); if (!box) return;
      list = (list || []).filter(function (p) { return p.id !== mine; });
      box.innerHTML = list.length ? '<p class="dm-hint">' + (q ? 'Members' : 'Recently active') + '</p>' + list.map(function (p) {
        return '<a class="dm-row" href="messages.html?to=' + p.id + '" data-to="' + p.id + '"><span class="pp-av" aria-hidden="true">' + initial(nameOf(p)) + '</span>' +
          '<span class="dm-mid"><b>' + esc(nameOf(p)) + '</b><small>' + (p.username ? '@' + esc(p.username) : '') + '</small></span></a>';
      }).join('') : '<p class="empty">No member found.</p>';
    }, function (e) { var box = $('#dmFound'); if (box) box.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>'; });
  }
  function paintInbox() { var box = $('#dmInbox'); if (!box) return; box.innerHTML = inboxHTML(); if (view.search != null) { var i = $('#dmFind'); if (i) { i.focus(); runFind(); } } }
  function loadInbox() {
    if (view.search != null) return Promise.resolve();
    return rpc('dm_inbox').then(function (list) {
      var before = view.lastAt;
      view.lastAt = {};
      (list || []).forEach(function (t) {
        view.lastAt[t.id] = t.last_at;
        var cur = view.cur && view.cur.thread && view.cur.thread.id === t.id && !document.hidden;
        if (before && t.unread && !t.last_mine && !t.muted && !cur && t.last_at && (!before[t.id] || Date.parse(t.last_at) > Date.parse(before[t.id])))
          alertNew(nameOf(t.other), t.preview || 'New message', 'messages.html?t=' + t.id);
      });
      view.inbox = list || [];
      loadSeen(view.inbox.map(function (t) { return t.other && t.other.id; }));
      if (view.search == null) paintInbox();
    }, function (e) { var box = $('#dmInbox'); if (box) box.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>'; });
  }

  /* ------------------------------------------------------------------ photos */
  function photoUrls(paths) {
    var now = Date.now(), need = paths.filter(function (p) { return p && !(urls[p] && urls[p].exp > now + 60000); });
    if (!need.length) return Promise.resolve();
    return client().then(function (sb) { return sb.storage.from('dm').createSignedUrls(need, 3600); }).then(function (r) {
      (r && r.data || []).forEach(function (x) { if (x.signedUrl && x.path) urls[x.path] = { u: x.signedUrl, exp: Date.now() + 3500000 }; });
    }, function () { });
  }
  function fillPhotos(root) {
    var els = Array.prototype.slice.call((root || document).querySelectorAll('img[data-path]'));
    var paths = els.map(function (i) { return i.getAttribute('data-path'); });
    photoUrls(paths).then(function () {
      els.forEach(function (i) { var u = urls[i.getAttribute('data-path')]; if (u && i.getAttribute('src') !== u.u) i.src = u.u; });
    });
  }
  function encode(c, type, q) { return new Promise(function (res) { c.toBlob(function (b) { res(b); }, type, q); }); }
  function shrink(file) {   // at most 1600 px, WebP (JPEG fallback), under ~950 KB (bucket limit 1 MB)
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); res(img); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('not_an_image')); };
      img.src = url;
    }).then(function (img) {
      var side = 1600, tries = [0.82, 0.7, 0.58];
      var attempt = function () {
        var s = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        return encode(c, 'image/webp', 0.82).then(function (w) {
          var type = w && w.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
          return tries.reduce(function (p, q) {
            return p.then(function (best) { return best && best.size <= 950000 ? best : encode(c, type, q); });
          }, Promise.resolve(type === 'image/webp' ? w : null));
        }).then(function (blob) {
          if (blob && blob.size <= 950000) return blob;
          if (side <= 700) throw new Error('too_big');
          side = Math.round(side * 0.75); return attempt();
        });
      };
      return attempt();
    });
  }
  function rid() { var a = new Uint8Array(12); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function sendPhoto(file) {
    var c = view.cur, t = c && c.thread, tg = me().tg_id;
    if (!c || !tg) return;
    if (!t) { toast('Send a text message first. Photos work once the chat has started.'); return; }
    var ta = $('#dmText'), caption = ta ? ta.value.trim() : '';
    var p = addPending({ body: caption, local: null });
    if (ta) { clearTimeout(draftT); ta.value = ''; grow(ta); setDraft(draftKey(), ''); }
    shrink(file).then(function (blob) {
      p.local = URL.createObjectURL(blob); paintMsgs(true);
      var path = t.id + '/' + tg + '/' + rid() + (blob.type === 'image/webp' ? '.webp' : '.jpg');
      return client().then(function (sb) { return sb.storage.from('dm').upload(path, blob, { contentType: blob.type, upsert: false }); }).then(function (r) {
        if (r && r.error) throw r.error;
        urls[path] = { u: p.local, exp: Date.now() + 864e5 };
        return post(p, { p_image: path });
      });
    }).catch(function (e) {
      var m = String((e && (e.message || e.error)) || '');
      failPending(p, /not_an_image/.test(m) ? 'That file isn’t an image the browser can open.' : /too_big/.test(m) ? 'That image is too large. Try a screenshot.' : errText(e));
    });
  }

  /* ------------------------------------------------------------------ one chat */
  function bannerHTML(c) {
    var t = c.thread, o = nameOf(c.other), w = c.why_not, first = esc(firstOf(c.other));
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
  function canSend() { var c = view.cur; return !!c && !c.why_not && !(c.thread && c.thread.blocked_by_me); }
  function quoteHTML(r, who) {
    if (!r) return '';
    var txt = r.deleted ? 'Message deleted' : (r.image ? '📷 ' : '') + (r.card ? '📝 ' : '') + (r.body ? plain(r.body, 90) : r.image ? 'Photo' : r.card ? 'Question' : '');
    return '<button class="dm-quote" type="button" data-jump="' + r.id + '"><b>' + esc(who) + '</b><span>' + esc(txt) + '</span></button>';
  }
  function cardHTML(k) {
    if (!k) return '';
    var D = { E: 'Easy', M: 'Medium', H: 'Hard' };
    return '<a class="dm-card" href="practice.html?sec=' + encodeURIComponent(k.sec) + '&q=' + encodeURIComponent(k.id) + '">' +
      '<small>Practice · ' + (k.sec === 'rw' ? 'Reading & Writing' : 'Math') + (k.d ? ' · ' + D[k.d] : '') + (k.n ? ' · #' + k.n : '') + '</small>' +
      (k.sk ? '<em>' + esc(k.sk) + '</em>' : '') + '<span>' + esc(k.text || '') + '</span><b>Open question →</b></a>';
  }
  function joined(a, b) { return !!(a && b && a.mine === b.mine && dayKey(a.at) === dayKey(b.at) && Math.abs(Date.parse(b.at) - Date.parse(a.at)) < 5 * 60000); }
  function msgHTML(m, prev, next, seenAt, otherFirst) {
    var cont = joined(prev, m), tail = !joined(m, next);
    var who = m.mine ? 'You' : otherFirst;
    var meta = '<span class="dm-meta">' + (m.edited ? 'edited · ' : '') + hm(new Date(m.at)) +
      (m.mine ? (m.failed ? ' · <b class="dm-fail">Not sent</b>' : m.pending ? ' · <i class="dm-tick" title="Sending">◷</i>' : (seenAt ? Date.parse(seenAt) : 0) >= Date.parse(m.at) ? ' · <i class="dm-tick seen" title="Seen">✓✓</i>' : ' · <i class="dm-tick" title="Sent">✓</i>') : '') + '</span>';
    var inner;
    if (m.deleted) inner = '<span class="dm-del">Message deleted</span>' + meta;
    else {
      var img = m.image ? '<img class="dm-img" alt="Photo" data-path="' + esc(m.image) + '"' + (urls[m.image] ? ' src="' + esc(urls[m.image].u) + '"' : '') + '>'
        : m.local !== undefined ? (m.local ? '<img class="dm-img" alt="Photo" src="' + esc(m.local) + '">' : '<span class="dm-img loading">Uploading photo…</span>') : '';
      inner = quoteHTML(m.reply, m.reply ? (m.reply.mine ? 'You' : otherFirst) : '') + img + cardHTML(m.card) + (m.body ? '<div class="dm-text">' + rich(m.body) + '</div>' : '') + meta;
    }
    var rx = (m.reacts || []).length ? '<div class="dm-rxs">' + m.reacts.map(function (r) {
      return '<button class="dm-rx' + (r.mine ? ' mine' : '') + '" data-rx="' + esc(r.e) + '" data-id="' + m.id + '" aria-label="' + esc(r.e) + ' ' + r.n + (r.mine ? ', yours' : '') + '">' + r.e + (r.n > 1 ? ' ' + r.n : '') + '</button>';
    }).join('') + '</div>' : '';
    return '<div class="dm-msg' + (m.mine ? ' mine' : '') + (cont ? ' cont' : '') + (tail ? ' tail' : '') + (m.pending ? ' pending' : '') + (m.failed ? ' failed' : '') + (m.deleted ? ' deleted' : '') + '" id="m' + m.id + '" data-id="' + m.id + '"><i class="dm-swipe" aria-hidden="true">' + IC.reply + '</i>' +
      '<div class="dm-bub' + ((m.image || m.local !== undefined) && !m.body && !m.reply && !m.deleted ? ' photo' : '') + '" tabindex="0">' + inner + '</div>' + rx +
      (m.failed ? '<div class="dm-retry"><button class="cm-link" data-retry="' + m.id + '">Retry</button><button class="cm-link" data-drop="' + m.id + '">Remove</button></div>' : '') + '</div>';
  }
  function allMsgs() {     // server messages + bubbles still being sent (a sent one is dropped once the server copy is here)
    var have = {}, list = (view.cur && view.cur.messages) || [];
    list.forEach(function (m) { have[m.id] = 1; });
    return list.concat(view.pending.filter(function (p) { return !(p.sentId && have[p.sentId]); }));
  }
  function findMsg(id) { var a = allMsgs(); for (var i = 0; i < a.length; i++) if (String(a[i].id) === String(id)) return a[i]; return null; }
  function chatKey() { var c = view.cur; return c ? (c.thread ? 't' + c.thread.id : 'to' + (c.other && c.other.id)) : ''; }
  function itemsFor(list, c) {
    var of = firstOf(c.other), out = [];
    if (view.more) out.push({ k: 'older', h: '<button class="mini dm-older" data-older>' + (view.older ? 'Loading…' : 'Load earlier messages') + '</button>' });
    if (!list.length) out.push({ k: 'empty', h: '<p class="dm-empty">No messages yet. Say hi 👋</p>' });
    list.forEach(function (m, i) {
      var prev = list[i - 1];
      if (!prev || dayKey(prev.at) !== dayKey(m.at)) out.push({ k: 'd' + dayKey(m.at), h: '<div class="dm-day"><span>' + dayLabel(m.at) + '</span></div>' });
      out.push({ k: 'm' + (alias[m.id] || m.id), h: msgHTML(m, prev, list[i + 1], c.their_read, of), m: m });
    });
    return out;
  }
  function paintMsgs(toBottom) {
    var box = $('#dmMsgs'), c = view.cur; if (!box || !c) return;
    var atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80, oldH = box.scrollHeight, oldTop = box.scrollTop;
    var ck = chatKey(), fresh = box._ck !== ck;
    if (fresh) { box.innerHTML = ''; box._ck = ck; view.below = 0; }
    var items = itemsFor(allMsgs(), c), old = {}, changed = [], incoming = 0;
    Array.prototype.forEach.call(box.children, function (n) { if (n._k) old[n._k] = n; });
    items.forEach(function (it, i) {
      var n = old[it.k];
      if (n && n._h === it.h) delete old[it.k];
      else {
        var t = document.createElement('div'); t.innerHTML = it.h;
        var nn = t.firstElementChild; nn._k = it.k; nn._h = it.h;
        if (n) { delete old[it.k]; n.replaceWith(nn); }
        else if (it.m && !fresh && toBottom !== 'keep') { nn.classList.add('enter'); if (!it.m.mine) incoming++; }
        changed.push(nn); n = nn;
      }
      if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
    });
    Object.keys(old).forEach(function (k) { old[k].remove(); });
    changed.forEach(function (n) { math(n); });
    if (changed.length) fillPhotos(box);
    if (toBottom === 'keep') box.scrollTop = oldTop + (box.scrollHeight - oldH);
    else if (toBottom || atBottom || fresh) box.scrollTop = box.scrollHeight;
    else { box.scrollTop = oldTop; view.below += incoming; }
    paintDown();
  }
  // ↓ button: shows when you've scrolled up, with the number of new messages below
  function paintDown() {
    var box = $('#dmMsgs'), b = $('#dmDown'); if (!box || !b) return;
    var far = box.scrollHeight - box.scrollTop - box.clientHeight > 240;
    if (!far) view.below = 0;
    b.hidden = !far; b.querySelector('b').textContent = view.below ? (view.below > 99 ? '99+' : view.below) : '';
  }
  function headHTML() {
    var c = view.cur, o = c.other || {}, t = c.thread, typing = view.typingTill > Date.now();
    return (narrow() ? '<a class="dm-back" href="messages.html" aria-label="Back to messages">←</a>' : '') +
      '<span class="pp-av' + (isOnline(o.id) ? ' on' : '') + '" aria-hidden="true">' + initial(nameOf(o)) + '</span><a class="dm-who" href="' + profileUrl(o) + '"><b>' + esc(nameOf(o)) + '</b>' +
      '<small>' + (typing ? '<span class="dm-typing">typing…</span>' : isOnline(o.id) ? '<span class="dm-online">online</span>' : seenLabel(o.id) ? esc(seenLabel(o.id)) : o.username ? '@' + esc(o.username) : '') + '</small></a>' +
      (t && t.pinned ? '<i class="dm-ic" title="Pinned">' + IC.pin + '</i>' : '') + (t && t.muted ? '<i class="dm-ic" title="Muted">' + IC.mute + '</i>' : '') +
      (t ? '<button class="icon-btn dm-more" data-chatmenu aria-label="Chat options" aria-haspopup="menu">' + IC.more + '</button>' : '');
  }
  function paintHead() { var h = $('#dmHead'); if (h && view.cur) h.innerHTML = headHTML(); }
  function composeBar() {
    if (view.edit) return '<div class="dm-bar"><span><b>Editing</b> ' + esc(plain(view.edit.body, 80)) + '</span><button class="icon-btn" data-bar-close aria-label="Cancel editing">✕</button></div>';
    if (view.reply) return '<div class="dm-bar"><span><b>Replying to ' + esc(view.reply.mine ? 'yourself' : firstOf(view.cur.other)) + '</b> ' +
      esc(view.reply.body ? plain(view.reply.body, 80) : view.reply.image ? '📷 Photo' : view.reply.card ? '📝 Question' : '') + '</span><button class="icon-btn" data-bar-close aria-label="Cancel reply">✕</button></div>';
    return '';
  }
  function composeHTML() {
    var t = view.cur.thread;
    return '<div id="dmBar">' + composeBar() + '</div><form class="dm-send" id="dmSend">' +
      '<button class="icon-btn dm-attach" type="button" data-attach aria-label="Send a photo"' + (t ? '' : ' disabled title="Photos work once the chat has started"') + '>' + IC.clip + '</button>' +
      '<input type="file" id="dmFile" accept="image/*" hidden>' +
      '<label class="sr" for="dmText">Message</label><textarea id="dmText" rows="1" maxlength="2000" placeholder="' + (t && t.incoming ? 'Reply to accept…' : 'Message… (math: $x^2$)') + '"></textarea>' +
      '<button class="btn dm-go" type="submit" aria-label="Send">' + IC.send + '</button></form>';
  }
  function paintBar() { var b = $('#dmBar'); if (b) b.innerHTML = composeBar(); }
  function paintChat() {   // full chat (first open of a chat)
    var pane = $('#dmPane'); if (!pane || !view.cur) return;
    pane.innerHTML = '<div class="dm-chat"><div class="dm-chead" id="dmHead">' + headHTML() + '</div>' +
      '<div class="dm-mwrap"><div class="dm-msgs" id="dmMsgs" aria-live="polite"></div>' +
        '<button class="dm-down" id="dmDown" type="button" hidden aria-label="Jump to the newest message">' + IC.down + '<b></b></button></div>' +
      '<div id="dmBanner">' + bannerHTML(view.cur) + '</div>' +
      '<div id="dmCompose">' + (canSend() ? composeHTML() : '') + '</div></div>';
    paintMsgs(true);
    var ta = $('#dmText');
    if (ta) { var d = getDraft(draftKey()); if (d) { ta.value = d; grow(ta); } if (!narrow()) ta.focus(); }
  }
  function paintParts() {   // refresh without touching what the student is typing
    paintHead(); paintMsgs();
    var b = $('#dmBanner'); if (b) b.innerHTML = bannerHTML(view.cur);
    var comp = $('#dmCompose'), has = !!$('#dmSend');
    if (comp && has !== canSend()) comp.innerHTML = canSend() ? composeHTML() : '';
    var ta = $('#dmText'), t = view.cur.thread, at = $('[data-attach]');
    if (ta) ta.placeholder = t && t.incoming ? 'Reply to accept…' : 'Message… (math: $x^2$)';
    if (at && t) { at.disabled = false; at.removeAttribute('title'); }
  }
  function grow(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; }
  // quiet: refresh in place (keeps loaded history, drafts, reply/edit). keep: same chat even if it only just got its id.
  function openChat(key, quiet, keep) {
    var same = !!(view.cur && (keep || (key.t && view.cur.thread && key.t === view.cur.thread.id) || (key.to && view.cur.other && key.to === view.cur.other.id)));
    if (!quiet || !same) {
      if (!same) { view.from = null; view.more = false; view.reply = null; view.edit = null; view.pending = []; view.typingTill = 0; }
    }
    view.key = key;
    var pane = $('#dmPane'), my = ++seq;
    if (pane && !quiet) pane.innerHTML = '<p class="empty">Loading…</p>';
    return rpc('dm_chat', { p_thread: key.t || null, p_with: key.to || null, p_from: quiet && same ? view.from : null }).then(function (c) {
      if (my !== seq) return;
      var first = !quiet || !same || !$('#dmMsgs');
      var oldDraftKey = draftKey(), prevLast = view.cur && view.cur.messages && view.cur.messages.length ? view.cur.messages[view.cur.messages.length - 1].id : null;
      view.cur = c;
      if (oldDraftKey && oldDraftKey !== draftKey() && same) { setDraft(draftKey(), getDraft(oldDraftKey)); setDraft(oldDraftKey, ''); }
      var msgs = c.messages || [];
      // a new message from them in the open chat: soft sound (or a notification if the page is in the background)
      if (quiet && same && prevLast) {
        var fresh = msgs.filter(function (m) { return !m.mine && !m.deleted && m.id > prevLast; });
        if (fresh.length && !(c.thread && c.thread.muted)) { var lm = fresh[fresh.length - 1]; alertNew(nameOf(c.other), lm.body || (lm.image ? '📷 Photo' : lm.card ? '📝 Question' : 'New message'), 'messages.html?t=' + c.thread.id, !document.hidden); }
      }
      if (msgs.length) view.from = msgs[0].id;
      view.more = !!c.more;
      if (c.thread) { view.key = { t: c.thread.id }; if (!/[?&]t=\d/.test(location.search)) try { history.replaceState(null, '', 'messages.html?t=' + c.thread.id); } catch (e) { } }
      document.title = (CFG.brand || 'isatprep') + ' · ' + nameOf(c.other);
      if (first) paintChat(); else paintParts();
      joinThread(c.thread && c.thread.id);
      loadSeen([c.other && c.other.id]);
      if (c.thread && c.thread.unread) ping('read');
      if (window.IsatNav && IsatNav.refreshBadge) IsatNav.refreshBadge();
    }, function (e) { if (pane && !quiet) pane.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>'; });
  }
  function loadOlder() {
    var c = view.cur; if (!c || !c.thread || !view.more || view.older) return;
    view.older = true; paintMsgs('keep');
    rpc('dm_older', { p_thread: c.thread.id, p_before: view.from }).then(function (r) {
      view.older = false;
      var older = (r && r.messages) || [];
      if (older.length) { c.messages = older.concat(c.messages || []); view.from = older[0].id; }
      view.more = !!(r && r.more);
      paintMsgs('keep');
    }, function (e) { view.older = false; paintMsgs('keep'); toast(errText(e)); });
  }

  /* ------------------------------------------------------------------ sending */
  function addPending(o) {
    var p = { id: 'p' + (++seq), mine: true, pending: true, at: new Date().toISOString(), body: o.body || '', reacts: [],
      reply: view.reply ? { id: view.reply.id, mine: view.reply.mine, body: view.reply.body, image: !!view.reply.image, card: !!view.reply.card } : null,
      replyId: view.reply ? view.reply.id : null };
    if ('local' in o) p.local = o.local;
    view.pending.push(p); view.reply = null; paintBar(); paintMsgs(true);
    return p;
  }
  function failPending(p, msg) { p.pending = false; p.failed = true; p.err = msg; paintMsgs(); toast(msg); }
  function post(p, extra) {
    var c = view.cur;
    var args = { p_to: c.other.id, p_body: p.body, p_reply: p.replyId && /^\d+$/.test(String(p.replyId)) ? +p.replyId : null, p_image: null, p_card: null };
    for (var k in extra) args[k] = extra[k];
    p.args = args;
    return rpc('dm_post', args).then(function (r) {
      notify(r.thread);
      var key = { t: r.thread };
      p.sentId = r.id; alias[r.id] = p.id;
      return openChat(key, true, true).then(function () {
        view.pending = view.pending.filter(function (x) { return x !== p; });
        paintMsgs(true); if ($('#dmInbox')) loadInbox();
      });
    }, function (e) { failPending(p, errText(e)); });
  }
  function submit() {
    var ta = $('#dmText'), c = view.cur; if (!ta || !c) return;
    var txt = ta.value.trim(); if (!txt) return;
    if (view.edit) {
      var m = view.edit; view.edit = null; paintBar();
      var old = m.body; m.body = txt; m.edited = true; ta.value = ''; grow(ta); paintMsgs();
      rpc('dm_edit', { p_msg: m.id, p_body: txt }).then(function () { openChat(view.key, true); loadInbox(); }, function (e) { m.body = old; paintMsgs(); toast(errText(e)); });
      return;
    }
    clearTimeout(draftT); ta.value = ''; grow(ta); lastTyping = 0; ping('stop'); setDraft(draftKey(), '');
    post(addPending({ body: txt }), {});
  }

  /* ------------------------------------------------------------------ live: row changes + typing / seen pings */
  var rt = null, room = null, roomId = null, lastTyping = 0, queued = null;
  function live() {
    var tg = me().tg_id; if (!tg) return;
    client().then(function (sb) {
      var t = null;
      rt = sb.channel('dm-' + tg).on('postgres_changes', { event: '*', schema: 'public', table: 'dm_messages' }, function (ev) {
        clearTimeout(t); t = setTimeout(function () { refresh(true); }, 250);
      }).subscribe();
    }, function () { });
  }
  function joinThread(id) {
    id = id || null;
    if (id === roomId) return;
    roomId = id;
    client().then(function (sb) {
      if (room) { try { sb.removeChannel(room); } catch (e) { } room = null; }
      if (!id || id !== roomId) return;
      room = sb.channel('dmt-' + id, { config: { broadcast: { self: false } } }).on('broadcast', { event: 'ping' }, function (ev) {
        var p = ev && ev.payload || {}; if (p.from === me().tg_id) return;
        if (p.kind === 'typing') { view.typingTill = Date.now() + 4500; paintHead(); setTimeout(paintHead, 4700); }
        if (p.kind === 'stop') { view.typingTill = 0; paintHead(); }
        if (p.kind === 'read') openChat(view.key, true);
      }).subscribe(function (status) { if (status === 'SUBSCRIBED' && queued && room) { ping(queued); queued = null; } });
    }, function () { });
  }
  function ping(kind) {
    if (!room) { if (kind === 'read') queued = kind; return; }
    try { room.send({ type: 'broadcast', event: 'ping', payload: { kind: kind, from: me().tg_id } }); } catch (e) { }
  }
  function refresh(force) {
    if (document.hidden && !force) return;
    if ($('#dmInbox')) loadInbox();
    if (view.key && $('#dmPane') && !document.hidden) openChat(view.key, true);
  }

  /* ------------------------------------------------------------------ page */
  function screen() {
    var sp = new URLSearchParams(location.search), t = sp.get('t'), to = sp.get('to');
    var key = t && /^\d+$/.test(t) ? { t: +t } : to && /^\d+$/.test(to) ? { to: +to } : null;
    var chatOnly = key && narrow();
    view.search = null;
    $app.innerHTML = '<div class="wrap">' + header() +
      (chatOnly ? '' : '<div class="cap">Private</div><h1 class="hello">Messages</h1><p class="sub">Chats with other members. Admins can read a chat only if someone in it reports it.</p>') +
      '<div class="dm-layout' + (key ? ' has-chat' : '') + '">' +
        (chatOnly ? '' : '<aside class="dm-inbox" id="dmInbox"><p class="empty">Loading…</p></aside>') +
        '<section class="dm-pane" id="dmPane">' + (key ? '' : '<p class="empty dm-pick">Pick a chat, or tap <b>New</b> to message someone.</p>') + '</section>' +
      '</div></div>';
    if (!chatOnly) loadInbox();
    if (key) openChat(key); else { view.key = null; view.cur = null; joinThread(null); }
  }
  function msgMenu(bub) {
    var row = bub.closest('.dm-msg'), m = findMsg(row.getAttribute('data-id'));
    if (!m || m.pending || m.failed || m.deleted) return;
    var can = canSend(), mine = m.mine, editable = mine && m.body && Date.now() - Date.parse(m.at) < 48 * 3600000;
    openMenu(bub, (can ? '<div class="dm-emo">' + EMOJI.map(function (e) { return '<button data-react="' + e + '" data-id="' + m.id + '" aria-label="React ' + e + '">' + e + '</button>'; }).join('') + '</div>' : '') +
      (can ? '<button data-act="reply" data-id="' + m.id + '">Reply</button>' : '') +
      (m.body ? '<button data-act="copy" data-id="' + m.id + '">Copy text</button>' : '') +
      (editable && can ? '<button data-act="edit" data-id="' + m.id + '">Edit</button>' : '') +
      (mine ? '<button data-act="unsend" data-id="' + m.id + '" class="danger">Delete for everyone</button>' : ''), 'msg');
  }
  function chatMenu(btn) {
    var t = view.cur && view.cur.thread; if (!t) return;
    openMenu(btn, '<button data-cm="pin">' + (t.pinned ? 'Unpin chat' : 'Pin chat') + '</button>' +
      '<button data-cm="mute">' + (t.muted ? 'Unmute alerts' : 'Mute alerts') + '</button>' +
      '<button data-cm="hide">Delete chat</button>' +
      (t.blocked_by_me ? '<button data-unblock>Unblock</button>' : '<button data-block class="danger">Block</button>') +
      '<button data-report class="danger">Report</button>', 'chat');
  }
  function react(id, e) {
    var m = findMsg(id); if (!m) return;
    var rs = (m.reacts || []).map(function (r) { return { e: r.e, n: r.n, mine: r.mine }; }), had = null;
    rs.forEach(function (r) { if (r.mine) { had = r.e; r.n--; r.mine = false; } });
    if (had !== e) { var f = rs.filter(function (r) { return r.e === e; })[0]; if (f) { f.n++; f.mine = true; } else rs.push({ e: e, n: 1, mine: true }); }
    m.reacts = rs.filter(function (r) { return r.n > 0; }); paintMsgs();
    rpc('dm_react', { p_msg: +id, p_emoji: e }).then(function () { openChat(view.key, true); }, function (err) { toast(errText(err)); openChat(view.key, true); });
  }
  var tap = null, suppressClick = 0;
  // double-tap: ❤️ (tap again to take it back), with a little burst
  function heart(id, bub) {
    var m = findMsg(id); if (!m || m.pending || m.failed || m.deleted || !canSend()) return;
    buzz(); react(id, '❤️');
    var h = document.createElement('i'); h.className = 'dm-heart'; h.textContent = '❤️'; h.setAttribute('aria-hidden', 'true');
    var row = document.getElementById('m' + id); if (row) { row.appendChild(h); setTimeout(function () { h.remove(); }, 700); }
  }
  function bellMenu(btn) {
    var N = window.Notification, perm = N ? N.permission : 'unsupported', snd = !(window.IsatNav && IsatNav.soundOn) || IsatNav.soundOn();
    openMenu(btn, (perm === 'default' ? '<button data-notif>🔔 Turn on notifications</button>' : perm === 'granted' ? '<button disabled>🔔 Notifications are on</button>' :
        perm === 'denied' ? '<button disabled>🔕 Notifications are blocked in this browser’s site settings</button>' : '<button disabled>This browser can’t show notifications</button>') +
      '<button data-sound>' + (snd ? '🔊 Message sound: on' : '🔈 Message sound: off') + '</button>', 'bell');
  }
  function lightbox(src) {
    var d = document.createElement('div'); d.className = 'dm-lb'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Photo');
    d.innerHTML = '<img alt="Photo" src="' + esc(src) + '"><button class="icon-btn" aria-label="Close">✕</button>';
    d.addEventListener('click', function () { d.remove(); });
    document.body.appendChild(d);
  }

  document.addEventListener('click', function (ev) {
    var tgt = ev.target;
    if (!tgt.closest) return;
    var pop = tgt.closest('.dm-pop');
    if (!pop && $('.dm-pop') && !tgt.closest('[data-chatmenu]')) closeMenu();
    var c = view.cur, other = (c && c.other) || {};
    var dn = tgt.closest('#dmDown');
    if (dn) { var bx = $('#dmMsgs'); if (bx) bx.scrollTo({ top: bx.scrollHeight, behavior: 'smooth' }); view.below = 0; return; }
    if (tgt.closest('[data-bell]')) { if ($('.dm-pop.bell')) closeMenu(); else bellMenu(tgt.closest('[data-bell]')); return; }
    if (tgt.closest('[data-notif]')) { closeMenu(); if (window.Notification && Notification.requestPermission) Notification.requestPermission().then(function (p) { toast(p === 'granted' ? 'Notifications on. You’ll get one for new messages while isatprep is open.' : 'Notifications stay off. You can allow them in the browser’s site settings.'); }); return; }
    if (tgt.closest('[data-sound]')) { closeMenu(); var on = !(window.IsatNav && IsatNav.soundOn && IsatNav.soundOn()); if (window.IsatNav && IsatNav.setSound) IsatNav.setSound(on); toast(on ? 'Message sound on.' : 'Message sound off.'); if (on && IsatNav.chime) IsatNav.chime(true); return; }
    var b = tgt.closest('[data-tab],[data-open],[data-new],[data-new-close],[data-to],[data-accept],[data-decline],[data-block],[data-unblock],[data-report],[data-chatmenu],[data-cm],[data-react],[data-act],[data-rx],[data-jump],[data-older],[data-attach],[data-bar-close],[data-retry],[data-drop],img.dm-img');
    if (!b) {
      var bub = tgt.closest('.dm-bub');
      var sel = window.getSelection && String(window.getSelection());
      if (Date.now() - suppressClick < 650) return;              // the end of a swipe or long-press
      if (bub && !tgt.closest('a') && !sel) {
        var mid = bub.closest('.dm-msg').getAttribute('data-id');
        if (tap && tap.id === mid && Date.now() - tap.at < 320) { clearTimeout(tap.t); tap = null; closeMenu(); heart(mid, bub); return; }
        if (tap) clearTimeout(tap.t);
        tap = { id: mid, at: Date.now(), t: setTimeout(function () { tap = null; if (bub.isConnected) msgMenu(bub); }, 260) };
      }
      return;
    }
    if (b.matches('img.dm-img')) { if (b.src) lightbox(b.src); return; }
    if (b.hasAttribute('data-tab')) { view.tab = b.getAttribute('data-tab'); paintInbox(); return; }
    if (b.hasAttribute('data-new')) { view.search = ''; paintInbox(); return; }
    if (b.hasAttribute('data-new-close')) { view.search = null; loadInbox(); paintInbox(); return; }
    if (b.hasAttribute('data-open') || b.hasAttribute('data-to')) {
      if (narrow()) return;                       // phones follow the link to a chat-only page
      ev.preventDefault();
      var key = b.hasAttribute('data-open') ? { t: +b.getAttribute('data-open') } : { to: +b.getAttribute('data-to') };
      try { history.pushState(null, '', 'messages.html?' + (key.t ? 't=' + key.t : 'to=' + key.to)); } catch (e) { }
      if (view.search != null) { view.search = null; }
      openChat(key).then(loadInbox); return;
    }
    if (b.hasAttribute('data-older')) { loadOlder(); return; }
    if (b.hasAttribute('data-jump')) {
      var el = document.getElementById('m' + b.getAttribute('data-jump'));
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1400); }
      else toast('That message is further up. Load earlier messages to see it.');
      return;
    }
    if (!c) return;
    if (b.hasAttribute('data-chatmenu')) { if ($('.dm-pop.chat')) closeMenu(); else chatMenu(b); return; }
    if (b.hasAttribute('data-attach')) { var f = $('#dmFile'); if (f) f.click(); return; }
    if (b.hasAttribute('data-bar-close')) { if (view.edit) { var ta0 = $('#dmText'); if (ta0) { ta0.value = ''; grow(ta0); } } view.edit = null; view.reply = null; paintBar(); return; }
    if (b.hasAttribute('data-retry')) {
      var p = findMsg(b.getAttribute('data-retry')); if (!p) return;
      if (p.local !== undefined && !p.args) { view.pending = view.pending.filter(function (x) { return x !== p; }); paintMsgs(); toast('Pick the photo again to resend it.'); return; }
      p.failed = false; p.pending = true; paintMsgs();
      post(p, p.args ? { p_image: p.args.p_image, p_card: p.args.p_card } : {});
      return;
    }
    if (b.hasAttribute('data-drop')) { var dropId = b.getAttribute('data-drop'); view.pending = view.pending.filter(function (x) { return String(x.id) !== dropId; }); paintMsgs(); return; }
    if (b.hasAttribute('data-react') || b.hasAttribute('data-rx')) {
      closeMenu(); if (!canSend()) return;
      react(b.getAttribute('data-id'), b.getAttribute('data-react') || b.getAttribute('data-rx')); return;
    }
    if (b.hasAttribute('data-act')) {
      closeMenu();
      var act = b.getAttribute('data-act'), m = findMsg(b.getAttribute('data-id')); if (!m) return;
      var ta = $('#dmText');
      if (act === 'reply') { view.edit = null; view.reply = m; paintBar(); if (ta) ta.focus(); }
      if (act === 'copy') { try { navigator.clipboard.writeText(m.body).then(function () { toast('Copied.'); }); } catch (e) { } }
      if (act === 'edit' && ta) { view.reply = null; view.edit = m; paintBar(); ta.value = m.body; grow(ta); ta.focus(); }
      if (act === 'unsend') {
        ask('Delete this message?', '<p class="sub">It disappears for both of you.</p>', 'Delete', true).then(function (r) {
          if (!r) return;
          rpc('dm_unsend', { p_msg: m.id }).then(function (path) {
            if (path) client().then(function (sb) { sb.storage.from('dm').remove([path]); }).catch(function () { });
            openChat(view.key, true); loadInbox();
          }, function (e) { toast(errText(e)); });
        });
      }
      return;
    }
    if (b.hasAttribute('data-cm')) {
      closeMenu();
      var what = b.getAttribute('data-cm'), t = c.thread;
      if (what === 'hide') {
        ask('Delete this chat?', '<p class="sub">It disappears from your list, with its messages. ' + esc(firstOf(other)) + ' still has their copy. If they write again, the chat comes back.</p>', 'Delete chat', true).then(function (r) {
          if (r) rpc('dm_pref', { p_thread: t.id, p_pin: null, p_mute: null, p_hide: true }).then(function () { location.href = 'messages.html'; }, function (e) { toast(errText(e)); });
        });
        return;
      }
      var args = { p_thread: t.id, p_pin: what === 'pin' ? !t.pinned : null, p_mute: what === 'mute' ? !t.muted : null, p_hide: null };
      rpc('dm_pref', args).then(function () {
        toast(what === 'pin' ? (t.pinned ? 'Unpinned.' : 'Pinned to the top.') : (t.muted ? 'Alerts on for this chat.' : 'Muted. No Telegram alerts for this chat.'));
        openChat(view.key, true); loadInbox(); if (window.IsatNav && IsatNav.refreshBadge) IsatNav.refreshBadge();
      }, function (e) { toast(errText(e)); });
      return;
    }
    if (b.hasAttribute('data-accept') || b.hasAttribute('data-decline')) {
      var yes = b.hasAttribute('data-accept');
      rpc('dm_answer', { p_thread: c.thread.id, p_accept: yes }).then(function () { if (yes) openChat({ t: c.thread.id }); else location.href = 'messages.html'; }, function (e) { toast(errText(e)); });
      return;
    }
    if (b.hasAttribute('data-block')) {
      closeMenu();
      ask('Block ' + nameOf(other) + '?', '<p class="sub">Neither of you can send messages in this chat. You can unblock later.</p>', 'Block', true).then(function (r) {
        if (r) rpc('dm_block', { p_user: other.id, p_on: true }).then(function () { toast('Blocked.'); openChat(view.key); loadInbox(); }, function (e) { toast(errText(e)); });
      });
      return;
    }
    if (b.hasAttribute('data-unblock')) { closeMenu(); rpc('dm_block', { p_user: other.id, p_on: false }).then(function () { openChat(view.key); }, function (e) { toast(errText(e)); }); return; }
    if (b.hasAttribute('data-report')) {
      closeMenu();
      ask('Report this chat', '<p class="sub">An admin will read this conversation to check it. What happened?</p><label class="sr" for="rp">Reason</label><textarea id="rp" rows="3" maxlength="300" placeholder="e.g. spam, rude, scam, selling answers…"></textarea>', 'Report').then(function (r) {
        if (r) rpc('dm_report', { p_thread: c.thread.id, p_reason: r.text }).then(function () { toast('Thanks. An admin will check it. You can also block ' + firstOf(other) + '.'); }, function (e) { toast(errText(e)); });
      });
    }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if ($('.dm-lb')) { $('.dm-lb').remove(); return; }
      if ($('.dm-pop')) { closeMenu(); return; }
      if (view.reply || view.edit) { if (view.edit && $('#dmText')) $('#dmText').value = ''; view.reply = view.edit = null; paintBar(); return; }
    }
    if (ev.target.classList && ev.target.classList.contains('dm-bub') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); msgMenu(ev.target); return; }
    if (ev.target.id === 'dmText' && ev.key === 'Enter' && !ev.shiftKey && !narrow()) { ev.preventDefault(); submit(); }
    if (ev.target.id === 'dmText' && ev.key === 'ArrowUp' && !ev.target.value && view.cur) {   // ↑ in an empty box edits your last message
      var mine = (view.cur.messages || []).filter(function (m) { return m.mine && !m.deleted && m.body && Date.now() - Date.parse(m.at) < 48 * 3600000; }).pop();
      if (mine) { ev.preventDefault(); view.reply = null; view.edit = mine; paintBar(); ev.target.value = mine.body; grow(ev.target); }
    }
  });
  var draftT = 0;
  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'dmText') {
      grow(ev.target);
      if (!view.edit) { clearTimeout(draftT); var k = draftKey(), v = ev.target.value; draftT = setTimeout(function () { setDraft(k, v); }, 300); }
      if (Date.now() - lastTyping > 2500 && ev.target.value) { lastTyping = Date.now(); ping('typing'); }
    }
    if (ev.target.id === 'dmFind') { view.search = ev.target.value; clearTimeout(findT); findT = setTimeout(runFind, 250); }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'dmFile' && ev.target.files && ev.target.files[0]) { sendPhoto(ev.target.files[0]); ev.target.value = ''; }
  });
  document.addEventListener('paste', function (ev) {
    if (ev.target.id !== 'dmText' || !ev.clipboardData) return;
    var f = Array.prototype.filter.call(ev.clipboardData.items || [], function (i) { return i.kind === 'file' && /^image\//.test(i.type); })[0];
    if (f) { ev.preventDefault(); sendPhoto(f.getAsFile()); }
  });
  // A photo that finishes loading makes the chat taller: stay at the newest message if the student was there.
  document.addEventListener('load', function (ev) {
    var i = ev.target; if (!i || !i.classList || !i.classList.contains('dm-img')) return;
    var box = $('#dmMsgs'); if (box && box.scrollHeight - box.scrollTop - box.clientHeight < i.offsetHeight + 140) box.scrollTop = box.scrollHeight;
  }, true);
  document.addEventListener('submit', function (ev) { if (ev.target.id === 'dmSend') { ev.preventDefault(); submit(); } });
  document.addEventListener('scroll', function (ev) {
    if (ev.target && ev.target.id === 'dmMsgs' && ev.target.scrollTop < 60 && view.more && !view.older) loadOlder();
    if (ev.target && ev.target.id === 'dmMsgs') paintDown();
    if ($('.dm-pop')) closeMenu();
  }, true);

  var tch = null;   // phones: swipe a bubble left to reply (like Telegram), hold it for the menu
  document.addEventListener('touchstart', function (e) {
    var bub = e.target.closest && e.target.closest('.dm-bub');
    if (!bub || e.touches.length !== 1 || e.target.closest('a,button,img')) { tch = null; return; }
    var t = e.touches[0];
    tch = { bub: bub, row: bub.closest('.dm-msg'), x: t.clientX, y: t.clientY, dx: 0, swiping: false };
    tch.lp = setTimeout(function () { if (!tch || tch.swiping) return; buzz(); suppressClick = Date.now(); msgMenu(tch.bub); tch = null; }, 450);
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!tch) return;
    var t = e.touches[0], dx = t.clientX - tch.x, dy = t.clientY - tch.y;
    if (!tch.swiping) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { clearTimeout(tch.lp); tch = null; return; }      // scrolling
      if (dx < -12 && Math.abs(dy) < 18 && canSend()) { tch.swiping = true; clearTimeout(tch.lp); tch.row.classList.add('swiping'); }
      else if (Math.abs(dx) > 10) clearTimeout(tch.lp);
    }
    if (tch.swiping) {
      tch.dx = Math.max(0, Math.min(84, -dx * 0.8));
      tch.row.style.transform = 'translateX(' + (-tch.dx) + 'px)';
      var ok = tch.dx >= 56; tch.row.classList.toggle('swipe-ok', ok);
      if (ok && !tch.buzzed) { tch.buzzed = true; buzz(); }
    }
  }, { passive: true });
  function touchDone(apply) {
    if (!tch) return;
    clearTimeout(tch.lp);
    if (tch.swiping) {
      var row = tch.row, go = apply && tch.dx >= 56;
      row.style.transition = 'transform .18s ease-out'; row.style.transform = '';
      setTimeout(function () { row.style.transition = ''; row.classList.remove('swiping', 'swipe-ok'); }, 200);
      suppressClick = Date.now();
      if (go) {
        var m = findMsg(row.getAttribute('data-id'));
        if (m && !m.pending && !m.failed && !m.deleted) { view.edit = null; view.reply = m; paintBar(); var ta = $('#dmText'); if (ta) ta.focus(); }
      }
    }
    tch = null;
  }
  document.addEventListener('touchend', function () { touchDone(true); });
  document.addEventListener('touchcancel', function () { touchDone(false); });
  document.addEventListener('contextmenu', function (e) {
    var bub = e.target.closest && e.target.closest('.dm-bub');
    if (!bub || e.target.closest('a,img') || 'ontouchstart' in window) return;
    e.preventDefault(); msgMenu(bub);
  });

  /* ------------------------------------------------------------------ boot */
  if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = '<div class="wrap">' + header() + '<p class="empty">Messages need the Telegram login, which is switched off.</p></div>'; return; }
  IsatGate(function () {
    screen(); live();
    setInterval(function () { refresh(false); }, 15000);
    setInterval(function () { if (!document.hidden) { var ids = view.inbox.map(function (t) { return t.other && t.other.id; }); if (view.cur && view.cur.other) ids.push(view.cur.other.id); loadSeen(ids); } }, 60000);
    window.addEventListener('popstate', screen);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(true); });
  });
})();
