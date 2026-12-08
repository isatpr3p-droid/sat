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
   notification for new messages (bell menu in the chat list).
   Speed and look (v4): switching chats never reloads the page; the last chats are kept on this device and shown at once
   while the newest messages load quietly; the top chats are preloaded with dm_peek (doesn't mark them read,
   supabase/messages_v4.sql). On phones an open chat fills the screen and slides in/out. Chat settings (⚙︎): wallpaper,
   bubble color and text size per light/night mode, Enter to send, sound, notifications, "Show my online status". */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {}, $app = document.getElementById('app');
  // In the chat dock (messages.html?dock=1 in a frame on the other pages, js/nav.js): just the chats, and switching
  // chats doesn't add history entries (the browser's Back button belongs to the page around it).
  var DOCK = window.parent !== window && /[?&]dock=1(?:&|$)/.test(location.search);
  var INBOX_URL = DOCK ? 'messages.html?dock=1' : 'messages.html';
  if (DOCK) document.documentElement.classList.add('in-dock');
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
    gear: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    reply: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v5"/></svg>',
    mute: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5ZM22 9l-6 6M16 9l6 6"/></svg>',
    smile: '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.2s1.3 2.1 3.5 2.1 3.5-2.1 3.5-2.1"/><path d="M9.2 9.6h.01M14.8 9.6h.01" stroke-width="2.6"/></svg>',
    fwd: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14l5-5-5-5M20 9H10a6 6 0 0 0-6 6v5"/></svg>',
    prev: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    save: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>'
  };
  var EMOJIS = '😀 😂 🤣 😊 😍 🥰 😘 😎 🤓 🤔 😅 😭 😢 😡 🥺 😴 🤯 😱 🙄 😏 😇 🤗 🤩 🥳 😬 🙃 😐 🫡 🫶 💀 👋 🤝 👍 👎 👏 🙏 💪 👀 ✌️ 🤞 👌 🙌 🔥 ❤️ 💔 💯 ✨ 🎉 🎯 🏆 🎓 📚 📝 ✍️ 🧠 ⏰ ✅ ❌ ⚡ 🌟 💡 ☕ 🍀 🚀'.split(' ');
  // sent / seen / sending marks
  var TK = {
    one: '<svg viewBox="0 0 16 11" width="16" height="11" aria-hidden="true"><path d="M2 6.2l3 3L11.5 1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    two: '<svg viewBox="0 0 20 11" width="19" height="11" aria-hidden="true"><path d="M1.5 6.2l3 3L11 1.6M8 8.6l.9.9L15.5 1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    clock: '<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 3.4V6l1.8 1.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>'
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
  function avc(id) { return ' c' + (Math.abs(+id || 0) % 7); }      // a color per member, like Telegram's avatars
  function fullDate(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  var BIG = null; try { BIG = new RegExp('^(?:\\p{Extended_Pictographic}(?:\\uFE0F|\\u200D\\p{Extended_Pictographic}|[\\u{1F3FB}-\\u{1F3FF}])*\\s*){1,3}$', 'u'); } catch (e) { }
  function bigEmoji(s) { s = String(s || '').trim(); return !!(BIG && s && s.length <= 24 && !/^[\d#*]/.test(s) && BIG.test(s)); }
  // the last message you saw in each chat (this device): the "Unread messages" line goes above the first newer one
  function readKey() { return 'isatprep:dm-read:' + (me().tg_id || 'x'); }
  function readMap() { try { return JSON.parse(localStorage.getItem(readKey()) || '{}') || {}; } catch (e) { return {}; } }
  function markSeen() {
    var c = view.cur, ms = c && c.messages; if (!c || !c.thread || !ms || !ms.length || document.hidden) return;
    var last = +ms[ms.length - 1].id, r = readMap(); if ((r[c.thread.id] || 0) >= last) return;
    r[c.thread.id] = last; var ks = Object.keys(r); if (ks.length > 300) delete r[ks[0]];
    try { localStorage.setItem(readKey(), JSON.stringify(r)); } catch (e) { }
  }
  function unreadStart(c) {
    if (!c || !c.thread) return null; var lr = readMap()[c.thread.id]; if (!lr) return null;
    var f = (c.messages || []).filter(function (m) { return !m.mine && +m.id > +lr; })[0]; return f ? f.id : null;
  }
  // connection: "Waiting for network…" / "Connecting…" like Telegram, and messages typed offline wait and go out by themselves
  var net = { rt: null, since: Date.now() }, outbox = [];
  function netText() {
    if (navigator.onLine === false) return 'Waiting for network…';
    if (net.rt && net.rt !== 'SUBSCRIBED' && Date.now() - net.since > 2500) return 'Connecting…';
    return '';
  }
  function paintNet() { var n = $('#dmNet'), s = netText(); if (n) { n.hidden = !s; n.textContent = s; } paintHead(); }
  function offline(e) { return navigator.onLine === false || /Failed to fetch|NetworkError|Load failed|network|timed? ?out/i.test(String((e && (e.message || e.error)) || e || '')); }
  function unreadN() { return view.inbox.filter(function (t) { return t.unread && !t.muted && !(t.incoming && !t.blocked_by_me) && !t.blocked_by_me; }).length; }
  function setTitle() {
    if (DOCK) return;
    var n = unreadN(), base = view.cur ? (CFG.brand || 'isatprep') + ' · ' + nameOf(view.cur.other) : BASE_TITLE;
    document.title = (n ? '(' + n + ') ' : '') + base;
    try { if (navigator.setAppBadge) { if (n) navigator.setAppBadge(n); else navigator.clearAppBadge(); } } catch (e) { }
  }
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
  function dk(x) { return 'isatprep:dm-draft:' + (me().tg_id || 'x') + ':' + x; }   // per member: two accounts on one phone keep their own drafts
  function draftKey() { var c = view.cur; return c ? dk(c.thread ? 't' + c.thread.id : 'to' + (c.other && c.other.id)) : null; }
  function getDraft(k) { try { return k ? localStorage.getItem(k) || '' : ''; } catch (e) { return ''; } }
  function setDraft(k, v) { try { if (!k) return; if (v && v.trim()) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { } }
  // ---- look: wallpaper and bubble color per mode, text size, Enter to send (this device)
  var LOOK_KEY = 'isatprep:dm-look', LOOK_DEF = { light: { wp: 'tg', bub: 'ink' }, dark: { wp: 'doodle', bub: 'green' } };
  var WALLS = [['doodle', 'Study doodles'], ['tg', 'Doodles on color'], ['mint', 'Mint gradient'], ['dots', 'Dot paper'], ['night', 'Night sky'], ['plain', 'Plain']];
  var BUBS = [['green', 'Green'], ['blue', 'Blue'], ['ink', 'Classic'], ['purple', 'Purple']];   // Classic: black in light mode, light grey at night
  function look() {
    var l = {}; try { l = JSON.parse(localStorage.getItem(LOOK_KEY) || '{}') || {}; } catch (e) { }
    return { light: { wp: (l.light || {}).wp || LOOK_DEF.light.wp, bub: (l.light || {}).bub || LOOK_DEF.light.bub },
             dark: { wp: (l.dark || {}).wp || LOOK_DEF.dark.wp, bub: (l.dark || {}).bub || LOOK_DEF.dark.bub }, ts: l.ts || 'm', enter: l.enter !== false };
  }
  function saveLook(l) { try { localStorage.setItem(LOOK_KEY, JSON.stringify(l)); } catch (e) { } applyLook(); }
  function modeNow() { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  function lookCls(mode) { var l = look(), m = l[mode || modeNow()]; return ' wp-' + m.wp + ' bub-' + m.bub + ' ts-' + l.ts; }
  function applyLook() { var c = $('#dmPane .dm-chat'); if (c) c.className = 'dm-chat' + lookCls(); }
  // ---- chats kept on this device: shown at once, then refreshed quietly
  var CACHE = null, cacheT = 0;
  function cacheName() { return 'isatprep:dm-cache:' + (me().tg_id || 'x'); }
  function cache() {
    if (CACHE) return CACHE;
    try { CACHE = JSON.parse(localStorage.getItem(cacheName()) || 'null'); } catch (e) { CACHE = null; }
    if (!CACHE || CACHE.v !== 1) CACHE = { v: 1, inbox: null, chats: {} };
    return CACHE;
  }
  function saveCache() {
    clearTimeout(cacheT);
    cacheT = setTimeout(function () {
      var C = cache(), ks = Object.keys(C.chats).sort(function (a, b) { return C.chats[b].at - C.chats[a].at; });
      ks.slice(15).forEach(function (k) { delete C.chats[k]; });
      try { localStorage.setItem(cacheName(), JSON.stringify(C)); } catch (e) { try { C.chats = {}; localStorage.setItem(cacheName(), JSON.stringify(C)); } catch (e2) { } }
    }, 400);
  }
  function putChat(c) {
    if (!c || !c.thread) return;
    var slim = JSON.parse(JSON.stringify(c));
    slim.messages = (slim.messages || []).filter(function (m) { return !m.pending && !m.failed; });
    if (slim.messages.length > 40) { slim.messages = slim.messages.slice(-40); slim.more = true; }
    cache().chats['t' + c.thread.id] = { at: Date.now(), c: slim }; saveCache();
  }
  function getChat(key) {
    var C = cache();
    if (key.t) return C.chats['t' + key.t] || null;
    for (var k in C.chats) if (C.chats[k].c.other && C.chats[k].c.other.id === key.to) return C.chats[k];
    return null;
  }
  // preload the top chats (dm_peek: doesn't mark them read) so they open instantly
  var peeking = {};
  function peek(t) {
    var e = cache().chats['t' + t.id];
    if (peeking[t.id] || (e && (!t.last_at || Date.parse(t.last_at) <= e.at))) return Promise.resolve();
    peeking[t.id] = 1;
    return rpc('dm_peek', { p_thread: t.id }).then(function (c) { putChat(c); }, function () { }).then(function () { delete peeking[t.id]; });
  }
  function prefetch(list) { list.slice(0, 8).reduce(function (p, t) { return p.then(function () { return peek(t); }); }, Promise.resolve()); }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { } }
  function alertNew(title, body, url, soft) { if (window.IsatNav && IsatNav.alert) IsatNav.alert(title, body, url, soft); }
  function short(iso) { var d = new Date(iso), now = new Date(); return d.toDateString() === now.toDateString() ? hm(d) : d.getDate() + ' ' + MON[d.getMonth()]; }
  // **bold**  __italic__  ~~strike~~  `code`  ||spoiler||  @username  links
  function rich(s) {
    var keep = [], put = function (h) { keep.push(h); return '\u0001' + (keep.length - 1) + '\u0002'; };
    var h = esc(s)
      .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, function (u) { return put('<a href="' + u + '" target="_blank" rel="noopener nofollow ugc">' + u + '</a>'); })
      .replace(/`([^`\n]+)`/g, function (_, c) { return put('<code>' + c + '</code>'); })
      .replace(/(^|[^\w@\/.])@([A-Za-z][A-Za-z0-9_]{2,31})\b/g, function (_, a, u) { return a + put('<a href="user.html?u=' + encodeURIComponent(u) + '">@' + u + '</a>'); })
      .replace(/\*\*([^*\n](?:[^\n]*?[^*\n])?)\*\*/g, '<b>$1</b>')
      .replace(/__([^_\n](?:[^\n]*?[^_\n])?)__/g, '<i>$1</i>')
      .replace(/~~([^~\n](?:[^\n]*?[^~\n])?)~~/g, '<s>$1</s>')
      .replace(/\|\|([^|\n](?:[^\n]*?[^|\n])?)\|\|/g, '<span class="dm-sp" tabindex="0" role="button" aria-label="Hidden text. Tap to show.">$1</span>')
      .replace(/\n/g, '<br>');
    return h.replace(/\u0001(\d+)\u0002/g, function (_, i) { return keep[+i]; });
  }
  function bare(s) { return String(s || '').replace(/\|\|[^|\n]+\|\|/g, '▒▒▒▒').replace(/\*\*|__|~~|`/g, ''); }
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
  function rowsHTML() {
    var reqs = view.inbox.filter(function (t) { return t.incoming && !t.blocked_by_me; });
    var chats = view.inbox.filter(function (t) { return !(t.incoming && !t.blocked_by_me); });
    var list = view.tab === 'requests' ? reqs : chats, q = (view.filter || '').trim().toLowerCase();
    if (q) list = list.filter(function (t) { var o = t.other || {}; return (nameOf(o) + ' ' + (o.username || '') + ' ' + (t.preview || '')).toLowerCase().indexOf(q) !== -1; });
    var curId = view.cur && view.cur.thread && view.cur.thread.id, typing = view.typingIn || {};
    var rows = list.map(function (t) {
      var o = t.other || {};
      var dr = getDraft(dk('t' + t.id));
      return '<a class="dm-row' + (t.unread ? ' unread' : '') + (t.muted ? ' muted' : '') + (t.id === curId ? ' on' : '') + '" href="messages.html?t=' + t.id + '" data-open="' + t.id + '" data-other="' + (o.id || '') + '">' +
        '<span class="pp-av' + (isOnline(o.id) ? ' on' : '') + avc(o.id) + '" aria-hidden="true">' + initial(nameOf(o)) + '</span><span class="dm-mid"><b>' + esc(nameOf(o)) +
          (t.pinned ? '<i class="dm-ic" title="Pinned">' + IC.pin + '</i>' : '') + (t.muted ? '<i class="dm-ic" title="Muted">' + IC.mute + '</i>' : '') + '</b>' +
        '<small>' + ((typing[t.id] || 0) > Date.now() ? '<span class="dm-typing">typing' + DOTS + '</span>' : dr && t.id !== curId ? '<em class="dm-draft">Draft:</em> ' + esc(plain(dr, 60)) : (t.outgoing ? 'Request sent · ' : t.status === 'declined' ? 'Not accepted · ' : '') + (t.last_mine ? 'You: ' : '') + esc(bare(t.preview || ''))) + '</small></span>' +
        '<span class="dm-when">' + (t.last_at ? short(t.last_at) : '') + (t.unread ? '<i class="dm-dot" aria-label="unread"></i>' : '') + '</span></a>';
    }).join('');
    return rows || '<p class="empty">' + (q ? 'No chats match “' + esc(view.filter) + '”.' : view.tab === 'requests' ? 'No message requests.' : 'No chats yet. Tap <b>New</b> to find someone.') + '</p>';
  }
  var DOTS = '<i class="dm-dots" aria-hidden="true"><i></i><i></i><i></i></i>';
  function reqTab() { var n = view.inbox.filter(function (t) { return t.incoming && !t.blocked_by_me; }).length; return 'Requests' + (n ? ' <span class="dm-n">' + n + '</span>' : ''); }
  function inboxHTML() {
    if (view.search != null) return searchHTML();
    return '<p class="dm-net" id="dmNet"' + (netText() ? '' : ' hidden') + '>' + esc(netText()) + '</p><div class="dm-ihead"><div class="dm-tabs filters" role="group" aria-label="Show">' +
        '<button data-tab="chats" aria-pressed="' + (view.tab === 'chats') + '">Chats</button>' +
        '<button data-tab="requests" aria-pressed="' + (view.tab === 'requests') + '">' + reqTab() + '</button></div>' +
        '<button class="icon-btn dm-bell" data-settings aria-label="Chat settings">' + IC.gear + '</button>' +
        '<button class="mini dm-new" data-new>' + IC.pen + ' New</button></div>' +
      (view.inbox.length > 3 || view.filter ? '<div class="dm-fbar"><label class="sr" for="dmFilter">Search chats</label><input id="dmFilter" class="dm-find dm-filter" type="search" autocomplete="off" placeholder="Search chats" value="' + esc(view.filter || '') + '"></div>' : '') +
      '<div id="dmRows">' + rowsHTML() + '</div>';
  }
  function paintRows() {
    var r = $('#dmRows'); if (!r || view.search != null) return paintInbox();
    r.innerHTML = rowsHTML(); var tb = $('[data-tab="requests"]'); if (tb) tb.innerHTML = reqTab(); setTitle();
  }
  function rowMenu(row) {
    var id = +row.getAttribute('data-open'), t = view.inbox.filter(function (x) { return x.id === id; })[0]; if (!t) return;
    buzz();
    openMenu(row, '<button data-rowcm="pin" data-t="' + id + '">' + (t.pinned ? 'Unpin' : 'Pin to top') + '</button>' +
      '<button data-rowcm="mute" data-t="' + id + '">' + (t.muted ? 'Unmute' : 'Mute') + '</button>' +
      (t.unread ? '<button data-rowcm="read" data-t="' + id + '">Mark as read</button>' : '') +
      '<button data-rowcm="hide" data-t="' + id + '" class="danger">Delete chat</button>', 'row');
  }
  function sortInbox() { view.inbox.sort(function (a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || Date.parse(b.last_at || 0) - Date.parse(a.last_at || 0); }); }
  function rowAct(what, id) {
    var t = view.inbox.filter(function (x) { return x.id === id; })[0]; if (!t) return;
    if (what === 'hide') {
      ask('Delete this chat?', '<p class="sub">It disappears from your list, with its messages. ' + esc(firstOf(t.other)) + ' still has their copy. If they write again, the chat comes back.</p>', 'Delete chat', true).then(function (r) {
        if (!r) return;
        view.inbox = view.inbox.filter(function (x) { return x !== t; }); paintRows();
        if (view.cur && view.cur.thread && view.cur.thread.id === id) go(null, true);
        rpc('dm_pref', { p_thread: id, p_pin: null, p_mute: null, p_hide: true }).then(null, function (e) { toast(errText(e)); loadInbox(); });
      });
      return;
    }
    if (what === 'read') {
      t.unread = false; paintRows();
      rpc('dm_chat', { p_thread: id, p_with: null, p_from: null }).then(function (c) { putChat(c); if (window.IsatNav && IsatNav.refreshBadge) IsatNav.refreshBadge(); }, function (e) { toast(errText(e)); loadInbox(); });
      return;
    }
    var pin = what === 'pin', on = pin ? !t.pinned : !t.muted;
    if (pin) t.pinned = on; else t.muted = on;
    sortInbox(); paintRows(); if (view.cur && view.cur.thread && view.cur.thread.id === id) { view.cur.thread.pinned = t.pinned; view.cur.thread.muted = t.muted; paintHead(); }
    rpc('dm_pref', { p_thread: id, p_pin: pin ? on : null, p_mute: pin ? null : on, p_hide: null }).then(function () {
      toast(pin ? (on ? 'Pinned to the top.' : 'Unpinned.') : (on ? 'Muted.' : 'Unmuted.'));
      if (window.IsatNav && IsatNav.refreshBadge) IsatNav.refreshBadge();
    }, function (e) { toast(errText(e)); loadInbox(); });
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
        return '<a class="dm-row" href="messages.html?to=' + p.id + '" data-to="' + p.id + '"><span class="pp-av' + avc(p.id) + '" aria-hidden="true">' + initial(nameOf(p)) + '</span>' +
          '<span class="dm-mid"><b>' + esc(nameOf(p)) + '</b><small>' + (p.username ? '@' + esc(p.username) : '') + '</small></span></a>';
      }).join('') : '<p class="empty">No member found.</p>';
    }, function (e) { var box = $('#dmFound'); if (box) box.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>'; });
  }
  function paintInbox() { var box = $('#dmInbox'); if (!box) return; box.innerHTML = inboxHTML(); if (view.search != null) { var i = $('#dmFind'); if (i) { i.focus(); runFind(); } } }
  var seenT = 0, seenC = 0;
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
      cache().inbox = view.inbox; saveCache();
      setTimeout(function () { prefetch(view.inbox); }, 600);
      if (Date.now() - seenT > 50000) { seenT = Date.now(); loadSeen(view.inbox.map(function (t) { return t.other && t.other.id; })); }
      if (view.search == null) paintRows(); else setTitle();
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
  function sendPhotos(files) {
    files = Array.prototype.filter.call(files || [], function (f) { return f && /^image\//.test(f.type || 'image/'); }).slice(0, 10);
    return files.reduce(function (p, f) { return p.then(function () { return sendPhoto(f); }); }, Promise.resolve());
  }
  function sendPhoto(file) {
    var c = view.cur, t = c && c.thread, tg = me().tg_id;
    if (!c || !tg) return Promise.resolve();
    if (!t) { toast('Send a text message first. Photos work once the chat has started.'); return Promise.resolve(); }
    var ta = $('#dmText'), caption = ta ? ta.value.trim() : '';
    var p = addPending({ body: caption, local: null });
    if (ta) { clearTimeout(draftT); ta.value = ''; grow(ta); setDraft(draftKey(), ''); }
    return shrink(file).then(function (blob) {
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
    var meta = '<span class="dm-meta" title="' + esc(fullDate(m.at)) + '">' + (m.edited ? 'edited · ' : '') + hm(new Date(m.at)) +
      (m.mine ? (m.failed ? ' · <b class="dm-fail">Not sent</b>' : m.pending ? '<i class="dm-tick" title="Sending">' + TK.clock + '</i>' : (seenAt ? Date.parse(seenAt) : 0) >= Date.parse(m.at) ? '<i class="dm-tick seen" title="Seen">' + TK.two + '</i>' : '<i class="dm-tick" title="Sent">' + TK.one + '</i>') : '') + '</span>';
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
      '<div class="dm-bub' + ((m.image || m.local !== undefined) && !m.body && !m.reply && !m.deleted ? ' photo' : '') + (!m.deleted && !m.image && m.local === undefined && !m.card && !m.reply && bigEmoji(m.body) ? ' big' : '') + '" tabindex="0">' + inner + '</div>' + rx +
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
      if (view.unreadFrom && +m.id === +view.unreadFrom) out.push({ k: 'unread', h: '<div class="dm-unread"><span>Unread messages</span></div>' });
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
    var un = (fresh || view.jumpUnread) && box.querySelector('.dm-unread'); view.jumpUnread = false;
    if (un) box.scrollTop += un.getBoundingClientRect().top - box.getBoundingClientRect().top - 10;
    else if (toBottom === 'keep') box.scrollTop = oldTop + (box.scrollHeight - oldH);
    else if (toBottom || atBottom || fresh) box.scrollTop = box.scrollHeight;
    else { box.scrollTop = oldTop; view.below += incoming; }
    paintDown();
  }
  // ↓ button: shows when you've scrolled up, with the number of new messages below
  function paintDown() {
    var box = $('#dmMsgs'), b = $('#dmDown'); if (!box || !b) return;
    var far = box.scrollHeight - box.scrollTop - box.clientHeight > 240;
    if (!far) { view.below = 0; markSeen(); }
    b.hidden = !far; b.querySelector('b').textContent = view.below ? (view.below > 99 ? '99+' : view.below) : '';
  }
  function headHTML() {
    var c = view.cur, o = c.other || {}, t = c.thread, typing = view.typingTill > Date.now();
    return (narrow() ? '<a class="dm-back" href="messages.html" data-back aria-label="Back to messages"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></a>' : '') +
      '<span class="pp-av' + (isOnline(o.id) ? ' on' : '') + avc(o.id) + '" aria-hidden="true">' + initial(nameOf(o)) + '</span><a class="dm-who" href="' + profileUrl(o) + '"><b>' + esc(nameOf(o)) + '</b>' +
      '<small>' + (netText() ? '<span class="dm-conn">' + esc(netText()) + '</span>' : typing ? '<span class="dm-typing">typing' + DOTS + '</span>' : isOnline(o.id) ? '<span class="dm-online">online</span>' : seenLabel(o.id) ? esc(seenLabel(o.id)) : o.username ? '@' + esc(o.username) : '') + '</small></a>' +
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
      '<input type="file" id="dmFile" accept="image/*" multiple hidden>' +
      '<label class="sr" for="dmText">Message</label><textarea id="dmText" rows="1" maxlength="20000" placeholder="' + (t && t.incoming ? 'Reply to accept…' : 'Message… (math: $x^2$)') + '"></textarea>' +
      '<button class="icon-btn dm-emoji" type="button" data-emopanel aria-label="Emoji" aria-haspopup="true">' + IC.smile + '</button>' +
      '<button class="btn dm-go" type="submit" aria-label="Send">' + IC.send + '</button></form>';
  }
  function paintBar() { var b = $('#dmBar'); if (b) b.innerHTML = composeBar(); }
  function paintChat() {   // full chat (first open of a chat)
    var pane = $('#dmPane'); if (!pane || !view.cur) return;
    pane.innerHTML = '<div class="dm-chat' + lookCls() + '"><div class="dm-chead" id="dmHead">' + headHTML() + '</div>' +
      '<div class="dm-mwrap"><div class="dm-msgs" id="dmMsgs" aria-live="polite"></div>' +
        '<button class="dm-down" id="dmDown" type="button" hidden aria-label="Jump to the newest message">' + IC.down + '<b></b></button></div>' +
      '<div id="dmBanner">' + bannerHTML(view.cur) + '</div>' +
      '<div id="dmCompose">' + (canSend() ? composeHTML() : '') + '</div></div>';
    paintMsgs(true); setTitle();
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
      if (!same) { view.from = null; view.more = false; view.reply = null; view.edit = null; keepWaiting(); view.pending = []; view.typingTill = 0; view.unreadFrom = undefined; view.jumpUnread = false; }
    }
    view.key = key;
    var pane = $('#dmPane'), my = ++seq, hit = !quiet && getChat(key), shown = false;
    if (hit && pane) {
      view.cur = JSON.parse(JSON.stringify(hit.c)); view.more = !!view.cur.more;
      var hm0 = view.cur.messages || []; view.from = hm0.length ? hm0[0].id : null;
      view.unreadFrom = unreadStart(view.cur);
      paintChat(); joinThread(view.cur.thread && view.cur.thread.id); loadSeen([view.cur.other && view.cur.other.id]); shown = true;
    } else if (pane && !quiet) pane.innerHTML = skeletonHTML(key);
    // a quiet refresh asks only for the newest 40 messages and merges them into what's loaded (edits, reactions, new ones)
    var had = quiet && same && view.cur && view.cur.thread ? (view.cur.messages || []) : [], win = had.length > 40 ? had[had.length - 40].id : null;
    return rpc('dm_chat', { p_thread: key.t || null, p_with: key.to || null, p_from: quiet && same ? (win || view.from) : null }).then(function (c) {
      if (my !== seq) return;
      var first = !shown && (!quiet || !same || !$('#dmMsgs'));
      var oldDraftKey = draftKey(), prevLast = view.cur && view.cur.messages && view.cur.messages.length ? view.cur.messages[view.cur.messages.length - 1].id : null;
      if (win && c.thread) { c.messages = had.filter(function (m) { return +m.id < +win; }).concat(c.messages || []); c.more = view.more; }
      if (!quiet && !same && view.unreadFrom == null) { var u0 = unreadStart(c); if (u0) { view.unreadFrom = u0; view.jumpUnread = !first; } }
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
      setTitle();
      if (first) paintChat(); else paintParts();
      putChat(c);
      joinThread(c.thread && c.thread.id);
      if (!quiet || !same || Date.now() - seenC > 45000) { seenC = Date.now(); loadSeen([c.other && c.other.id]); }
      if (c.thread && c.thread.unread) ping('read');
      if (window.IsatNav && IsatNav.refreshBadge && (!quiet || (c.thread && c.thread.unread))) IsatNav.refreshBadge();
    }, function (e) { if (pane && !quiet && !shown) pane.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>'; });
  }
  // while a chat that isn't saved yet loads: its header (name from the chat list) and grey bubbles, never a bare "Loading…"
  function skeletonHTML(key) {
    var t = key.t ? view.inbox.filter(function (x) { return x.id === key.t; })[0] : null, o = (t && t.other) || {};
    return '<div class="dm-chat' + lookCls() + '"><div class="dm-chead">' + (narrow() ? '<a class="dm-back" href="messages.html" data-back aria-label="Back to messages"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></a>' : '') +
      '<span class="pp-av' + avc(o.id) + '" aria-hidden="true">' + initial(nameOf(o)) + '</span><span class="dm-who"><b>' + (o.name || o.username ? esc(nameOf(o)) : '&nbsp;') + '</b><small>&nbsp;</small></span></div>' +
      '<div class="dm-mwrap"><div class="dm-msgs dm-skel" aria-hidden="true"><i class="s1"></i><i class="s2 me"></i><i class="s3"></i><i class="s4 me"></i></div></div>' +
      '<div class="dm-send"><div class="dm-skel-in"></div></div></div>';
  }
  function loadOlder() {
    var c = view.cur; if (!c || !c.thread || !view.more) return Promise.resolve();
    if (view.older) return new Promise(function (r) { setTimeout(r, 350); });
    view.older = true; paintMsgs('keep');
    return rpc('dm_older', { p_thread: c.thread.id, p_before: view.from }).then(function (r) {
      view.older = false;
      var older = (r && r.messages) || [];
      if (older.length) { c.messages = older.concat(c.messages || []); view.from = older[0].id; }
      view.more = !!(r && r.more);
      paintMsgs('keep');
    }, function (e) { view.older = false; paintMsgs('keep'); toast(errText(e)); });
  }
  function jumpTo(id, n) {
    var el = document.getElementById('m' + id);
    if (el) { el.scrollIntoView({ block: 'center', behavior: n ? 'auto' : 'smooth' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1400); return; }
    if (view.more && (n || 0) < 15) { loadOlder().then(function () { jumpTo(id, (n || 0) + 1); }); return; }
    toast('That message isn’t in this chat anymore.');
  }

  /* ------------------------------------------------------------------ sending */
  function addPending(o) {
    var p = { id: 'p' + (++seq), mine: true, pending: true, at: new Date().toISOString(), body: o.body || '', reacts: [], to: view.cur && view.cur.other && view.cur.other.id,
      reply: view.reply ? { id: view.reply.id, mine: view.reply.mine, body: view.reply.body, image: !!view.reply.image, card: !!view.reply.card } : null,
      replyId: view.reply ? view.reply.id : null };
    if ('local' in o) p.local = o.local;
    view.pending.push(p); view.reply = null; paintBar(); paintMsgs(true);
    return p;
  }
  function failPending(p, msg) { p.pending = false; p.failed = true; p.err = msg; paintMsgs(); toast(msg); }
  var waitToast = 0;
  function waitPending(p) {      // no connection: keep the clock, send it when the connection is back
    p.wait = true; p.pending = true; if (outbox.indexOf(p) === -1) outbox.push(p); paintMsgs(); paintNet();
    if (Date.now() - waitToast > 8000) { waitToast = Date.now(); toast('No connection. It will send as soon as you’re back online.'); }
  }
  function keepWaiting() { view.pending.forEach(function (p) { if (p.wait && outbox.indexOf(p) === -1) outbox.push(p); }); }
  function flushOutbox() {
    var list = outbox.splice(0);
    list.reduce(function (pr, p) { return pr.then(function () { p.wait = false; return post(p, p.args ? { p_image: p.args.p_image, p_card: p.args.p_card } : {}); }); }, Promise.resolve());
  }
  function post(p, extra) {
    var c = view.cur;
    var args = { p_to: p.to || c.other.id, p_body: p.body, p_reply: p.replyId && /^\d+$/.test(String(p.replyId)) ? +p.replyId : null, p_image: null, p_card: null };
    for (var k in extra) args[k] = extra[k];
    p.args = args;
    if (navigator.onLine === false) { waitPending(p); return Promise.resolve(); }
    return rpc('dm_post', args).then(function (r) {
      notify(r.thread);
      p.sentId = r.id; alias[r.id] = p.id; outbox = outbox.filter(function (x) { return x !== p; });
      var cur = view.cur;
      if (cur && cur.thread && +cur.thread.id === +r.thread) {
        // the tick shows at once: the bubble becomes a sent message without waiting for the chat to reload
        var list = cur.messages || (cur.messages = []);
        if (!list.some(function (m) { return +m.id === +r.id; })) list.push({ id: r.id, mine: true, at: p.at, body: p.body, deleted: false, edited: false, image: args.p_image || null, card: args.p_card || null, reply: p.reply, reacts: [] });
        view.pending = view.pending.filter(function (x) { return x !== p; });
        paintMsgs(true); putChat(cur);
        openChat({ t: r.thread }, true, true); if ($('#dmInbox')) loadInbox();
        return;
      }
      if (!cur || !cur.other || +cur.other.id !== +args.p_to) { if ($('#dmInbox')) loadInbox(); return; }
      return openChat({ t: r.thread }, true, true).then(function () {
        view.pending = view.pending.filter(function (x) { return x !== p; });
        paintMsgs(true); if ($('#dmInbox')) loadInbox();
      });
    }, function (e) { if (offline(e)) waitPending(p); else failPending(p, errText(e)); });
  }
  function splitLong(s, n) {
    var out = [];
    while (s.length > n) {
      var cut = s.lastIndexOf('\n', n); if (cut < n * 0.5) cut = s.lastIndexOf(' ', n); if (cut < n * 0.5) cut = n;
      out.push(s.slice(0, cut).trim()); s = s.slice(cut).trim();
    }
    if (s) out.push(s);
    return out;
  }
  function submit() {
    var ta = $('#dmText'), c = view.cur; if (!ta || !c) return;
    var txt = ta.value.trim(); if (!txt) return;
    if (view.edit) {
      if (txt.length > 2000) { toast(ERR.too_long); return; }
      var m = view.edit; view.edit = null; paintBar();
      var old = m.body; m.body = txt; m.edited = true; ta.value = ''; grow(ta); paintMsgs();
      rpc('dm_edit', { p_msg: m.id, p_body: txt }).then(function () { openChat(view.key, true); loadInbox(); }, function (e) { m.body = old; paintMsgs(); toast(errText(e)); });
      return;
    }
    clearTimeout(draftT); ta.value = ''; grow(ta); lastTyping = 0; ping('stop'); setDraft(draftKey(), '');
    closeMenu();
    // longer than 2000 characters: sent as several messages in a row, like Telegram does
    var parts = splitLong(txt, 2000), ps = parts.map(function (b) { return addPending({ body: b }); });
    ps.reduce(function (pr, p) { return pr.then(function () { return post(p, {}); }); }, Promise.resolve());
  }

  /* ------------------------------------------------------------------ live: row changes + typing / seen pings */
  var rt = null, room = null, roomId = null, lastTyping = 0, queued = null;
  function live() {
    var tg = me().tg_id; if (!tg) return;
    client().then(function (sb) {
      var t = null;
      rt = sb.channel('dm-' + tg).on('postgres_changes', { event: '*', schema: 'public', table: 'dm_messages' }, function (ev) {
        var quick = false; try { quick = applyRow(ev); } catch (e) { }
        clearTimeout(t); t = setTimeout(function () { refresh(true); }, quick ? 1500 : 250);
      }).subscribe(function (s) { net.rt = s; net.since = Date.now(); paintNet(); setTimeout(paintNet, 2700); });
      // my own channel: others say "typing…" here, so it shows in the chat list too
      sb.channel('dmu-' + tg, { config: { broadcast: { self: false } } }).on('broadcast', { event: 'ping' }, function (ev) {
        var p = ev && ev.payload || {}, th = +p.thread; if (!th || p.from === tg) return;
        var row = view.inbox.filter(function (x) { return x.id === th; })[0]; if (!row || !row.other || +row.other.id !== +p.from) return;
        view.typingIn = view.typingIn || {};
        view.typingIn[th] = p.kind === 'typing' ? Date.now() + 4500 : 0;
        if (view.search == null) paintRows();
        if (p.kind === 'typing') setTimeout(function () { if (view.search == null) paintRows(); }, 4700);
      }).subscribe();
    }, function () { });
  }
  function iso(x) { return String(x || '').replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d\d)$/, '$1:00'); }
  function rowMsg(r) {      // a dm_messages row (from Realtime) in the shape dm_chat gives
    var tg = String(me().tg_id), del = !!r.deleted, rx = {}, reacts = r.reacts || {}, card = r.card || null;
    if (typeof reacts === 'string') try { reacts = JSON.parse(reacts); } catch (e) { reacts = {}; }
    if (typeof card === 'string') try { card = JSON.parse(card); } catch (e) { card = null; }
    Object.keys(reacts).forEach(function (k) { var e = reacts[k]; if (!rx[e]) rx[e] = { e: e, n: 0, mine: false }; rx[e].n++; if (String(k) === tg) rx[e].mine = true; });
    var q = r.reply_to ? findMsg(r.reply_to) : null;
    return { id: +r.id, mine: String(r.sender) === tg, at: iso(r.created_at), body: del ? '' : r.body || '', deleted: del, edited: !!r.edited_at && !del,
      image: del ? null : r.image || null, card: del ? null : card,
      reply: r.reply_to ? (q ? { id: q.id, mine: q.mine, deleted: !!q.deleted, body: q.deleted ? '' : String(q.body || '').slice(0, 140), image: !!q.image && !q.deleted, card: !!q.card && !q.deleted } : { id: +r.reply_to, mine: false, body: '…' }) : null,
      reacts: Object.keys(rx).map(function (e) { return rx[e]; }).sort(function (a, b) { return b.n - a.n; }) };
  }
  function applyRow(ev) {
    var r = ev && ev.new, kind = ev && ev.eventType; if (!r || !r.id || !r.thread || (kind !== 'INSERT' && kind !== 'UPDATE')) return false;
    var c = view.cur, open = !!(c && c.thread && +c.thread.id === +r.thread), mine = String(r.sender) === String(me().tg_id);
    var t = view.inbox.filter(function (x) { return +x.id === +r.thread; })[0];
    if (kind === 'INSERT' && t) {
      t.last_at = iso(r.created_at); t.last_mine = mine;
      t.preview = String((r.image ? '📷 Photo' + (r.body ? ': ' + r.body : '') : r.card ? '📝 Question' + (r.body ? ': ' + r.body : '') : r.body) || '').slice(0, 120);
      if (!mine && !(open && !document.hidden)) t.unread = true;
      if (view.typingIn) view.typingIn[t.id] = 0;
      sortInbox(); if (view.search == null) paintRows();
    }
    if (!open) return !!t;
    var list = c.messages || (c.messages = []), have = null, nm = rowMsg(r);
    list.forEach(function (m) { if (+m.id === +r.id) have = m; });
    if (have) { if (kind === 'UPDATE') { have.body = nm.body; have.deleted = nm.deleted; have.edited = nm.edited; have.image = nm.image; have.card = nm.card; have.reacts = nm.reacts; } }
    else if (kind === 'INSERT') {
      if (mine && !alias[nm.id]) { var p = view.pending.filter(function (x) { return !x.sentId && x.body === nm.body; })[0]; if (p) { p.sentId = nm.id; alias[nm.id] = p.id; } }
      list.push(nm); list.sort(function (a, b) { return a.id - b.id; });
      if (!mine) {
        view.typingTill = 0; paintHead();
        if (!(c.thread && c.thread.muted)) alertNew(nameOf(c.other), nm.body || (nm.image ? '📷 Photo' : nm.card ? '📝 Question' : 'New message'), 'messages.html?t=' + c.thread.id, !document.hidden);
      }
    } else return true;
    paintMsgs(); putChat(c);
    // a reply can accept a request: reload the chat's state right away, not after the usual pause
    return !(kind === 'INSERT' && !mine && (c.why_not || (c.thread && (c.thread.outgoing || c.thread.incoming))));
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
        if (p.kind === 'read' && view.cur) {
          var lm = allMsgs().filter(function (m) { return m.mine && !m.pending; }).pop();
          view.cur.their_read = new Date(Math.max(Date.now(), lm ? Date.parse(lm.at) + 1 : 0)).toISOString(); paintMsgs();
        }
      }).subscribe(function (status) { if (status === 'SUBSCRIBED' && queued && room) { ping(queued); queued = null; } });
    }, function () { });
  }
  var outCh = null, outTo = null;
  function pingList(kind) {
    var c = view.cur, o = c && c.other && c.other.id, th = c && c.thread && c.thread.id; if (!o || !th) return;
    client().then(function (sb) {
      if (outTo !== o) { if (outCh) try { sb.removeChannel(outCh); } catch (e) { } outTo = o; outCh = sb.channel('dmu-' + o); outCh.subscribe(); }
      try { outCh.send({ type: 'broadcast', event: 'ping', payload: { kind: kind, from: me().tg_id, thread: th } }); } catch (e) { }
    }, function () { });
  }
  function ping(kind) {
    if (kind === 'typing' || kind === 'stop') pingList(kind);
    if (!room) { if (kind === 'read') queued = kind; return; }
    try { room.send({ type: 'broadcast', event: 'ping', payload: { kind: kind, from: me().tg_id } }); } catch (e) { }
  }
  function refresh(force) {
    if (document.hidden && !force) return;
    if ($('#dmInbox')) loadInbox();
    if (view.key && $('#dmPane') && !document.hidden) openChat(view.key, true);
  }

  /* ------------------------------------------------------------------ page */
  function keyFromUrl() {
    var sp = new URLSearchParams(location.search), t = sp.get('t'), to = sp.get('to');
    return t && /^\d+$/.test(t) ? { t: +t } : to && /^\d+$/.test(to) ? { to: +to } : null;
  }
  var PICK = '<p class="empty dm-pick">Pick a chat, or tap <b>New</b> to message someone.</p>', BASE_TITLE = document.title;
  function screen() {
    var key = keyFromUrl();
    view.search = null;
    $app.innerHTML = '<div class="wrap">' + header() +
      '<div class="cap">Private</div><h1 class="hello">Messages</h1><p class="sub">Chats with other members. Admins can read a chat only if someone in it reports it.</p>' +
      '<div class="dm-layout"><aside class="dm-inbox" id="dmInbox"><p class="empty">Loading…</p></aside><section class="dm-pane" id="dmPane">' + PICK + '</section></div></div>';
    var C = cache(); if (C.inbox && C.inbox.length) { view.inbox = C.inbox; paintInbox(); }
    loadInbox();
    showKey(key, true);
  }
  // open (or close) a chat in place: history entry, full-screen slide on phones, nothing reloads
  function go(key, replace) {
    var url = key ? 'messages.html?' + (key.t ? 't=' + key.t : 'to=' + key.to) + (DOCK ? '&dock=1' : '') : INBOX_URL;
    if (DOCK) replace = true;
    try { history[replace ? 'replaceState' : 'pushState']({ dm: key ? 1 : 0 }, '', url); } catch (e) { }
    if (key && !replace) view.pushed = true;
    showKey(key);
  }
  function showKey(key, first) {
    var lay = $('.dm-layout'), pane = $('#dmPane'); if (!lay || !pane) return;
    if (key) {
      var was = lay.classList.contains('has-chat');
      lay.classList.add('has-chat'); document.body.classList.toggle('dm-open', narrow());
      if (narrow() && !was && !first) { pane.classList.remove('dm-out'); pane.classList.add('dm-in'); setTimeout(function () { pane.classList.remove('dm-in'); }, 280); }
      return openChat(key).then(function () { paintInbox(); loadInbox(); });
    }
    var close = function () {
      lay.classList.remove('has-chat'); document.body.classList.remove('dm-open'); pane.classList.remove('dm-out', 'dm-in');
      pane.innerHTML = PICK; pane.style.transform = ''; view.key = null; view.cur = null; view.reply = view.edit = null; joinThread(null);
      setTitle(); paintInbox();
    };
    var quick = view.noAnim; view.noAnim = false;
    if (narrow() && lay.classList.contains('has-chat') && !quick) { pane.classList.add('dm-out'); setTimeout(close, 190); } else close();
    return Promise.resolve();
  }
  function msgMenu(bub) {
    var row = bub.closest('.dm-msg'), m = findMsg(row.getAttribute('data-id'));
    if (!m || m.pending || m.failed || m.deleted) return;
    var can = canSend(), mine = m.mine, editable = mine && m.body && Date.now() - Date.parse(m.at) < 48 * 3600000;
    openMenu(bub, (can ? '<div class="dm-emo">' + EMOJI.map(function (e) { return '<button data-react="' + e + '" data-id="' + m.id + '" aria-label="React ' + e + '">' + e + '</button>'; }).join('') + '</div>' : '') +
      (can ? '<button data-act="reply" data-id="' + m.id + '">Reply</button>' : '') +
      (m.body ? '<button data-act="copy" data-id="' + m.id + '">Copy text</button>' : '') +
      (m.body || m.image || m.card ? '<button data-act="fwd" data-id="' + m.id + '">Forward</button>' : '') +
      (editable && can ? '<button data-act="edit" data-id="' + m.id + '">Edit</button>' : '') +
      (mine ? '<button data-act="unsend" data-id="' + m.id + '" class="danger">Delete for everyone</button>' : ''), 'msg');
  }
  function chatMenu(btn) {
    var t = view.cur && view.cur.thread; if (!t) return;
    openMenu(btn, '<button data-cm="pin">' + (t.pinned ? 'Unpin chat' : 'Pin chat') + '</button>' +
      '<button data-cm="mute">' + (t.muted ? 'Unmute alerts' : 'Mute alerts') + '</button>' +
      '<button data-cm="hide">Delete chat</button>' +
      (t.blocked_by_me ? '<button data-unblock>Unblock</button>' : '<button data-block class="danger">Block</button>') +
      '<button data-report class="danger">Report</button><button data-settings>Chat settings</button>', 'chat');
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
  function emojiPanel(btn) {
    openMenu(btn, '<div class="dm-emogrid">' + EMOJIS.map(function (e) { return '<button type="button" data-ins="' + e + '" aria-label="' + e + '">' + e + '</button>'; }).join('') + '</div>', 'emo');
    var ta = $('#dmText'); if (ta && !narrow()) ta.focus({ preventScroll: true });
  }
  function insertText(x) {
    var ta = $('#dmText'); if (!ta) return;
    var a = ta.selectionStart == null ? ta.value.length : ta.selectionStart, b = ta.selectionEnd == null ? a : ta.selectionEnd;
    ta.value = ta.value.slice(0, a) + x + ta.value.slice(b); var k = a + x.length;
    try { ta.setSelectionRange(k, k); } catch (e) { }
    ta.dispatchEvent(new Event('input', { bubbles: true })); if (!narrow()) ta.focus({ preventScroll: true });
  }
  function bellMenu(btn) {
    var N = window.Notification, perm = N ? N.permission : 'unsupported', snd = !(window.IsatNav && IsatNav.soundOn) || IsatNav.soundOn();
    openMenu(btn, (perm === 'default' ? '<button data-notif>🔔 Turn on notifications</button>' : perm === 'granted' ? '<button disabled>🔔 Notifications are on</button>' :
        perm === 'denied' ? '<button disabled>🔕 Notifications are blocked in this browser’s site settings</button>' : '<button disabled>This browser can’t show notifications</button>') +
      '<button data-sound>' + (snd ? '🔊 Message sound: on' : '🔈 Message sound: off') + '</button>', 'bell');
  }
  // ---- Chat settings (⚙︎ in the chat list, or "Chat settings" in a chat's menu)
  var SET = { mode: null, online: null };
  function openSettings() {
    if ($('.dm-set')) return;
    SET.mode = modeNow();
    var d = document.createElement('div'); d.className = 'dm-set'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Chat settings');
    document.body.appendChild(d); paintSettings();
    if (SET.online == null) rpc('dm_online_setting').then(function (v) { SET.online = v !== false; paintSettings(); }, function () { SET.online = 'n/a'; paintSettings(); });
  }
  function sw(on, attr, label) { return '<button class="dm-sw" role="switch" aria-checked="' + !!on + '" ' + attr + ' aria-label="' + esc(label) + '"></button>'; }
  function paintSettings() {
    var d = $('.dm-set'); if (!d) return;
    var l = look(), m = l[SET.mode], N = window.Notification, perm = N ? N.permission : 'unsupported', snd = !(window.IsatNav && IsatNav.soundOn) || IsatNav.soundOn();
    var mt = function (id, label) { return '<button data-smode="' + id + '" aria-pressed="' + (SET.mode === id) + '">' + label + '</button>'; };
    d.innerHTML = '<div class="dm-set-card"><div class="dm-set-head"><h2>Chat settings</h2><button class="icon-btn" data-set-close aria-label="Close">✕</button></div>' +
      '<div class="dm-set-body">' +
      '<div class="dm-set-sec"><div class="dm-set-row"><b>Look</b><span class="dm-seg">' + mt('light', 'Light mode') + mt('dark', 'Night mode') + '</span></div>' +
        '<div class="dm-prev ' + (SET.mode === 'dark' ? 'is-dark' : 'is-light') + '"><div class="dm-chat' + lookCls(SET.mode) + '"><div class="dm-msgs">' +
          '<div class="dm-day"><span>Today</span></div>' +
          '<div class="dm-msg tail"><div class="dm-bub"><div class="dm-text">Did you finish Day 8? 👀</div><span class="dm-meta">21:04</span></div></div>' +
          '<div class="dm-msg mine"><div class="dm-bub"><button class="dm-quote" type="button" tabindex="-1"><b>Aziza</b><span>Did you finish Day 8? 👀</span></button><div class="dm-text">Yes! Got 1450 🎉 <a href="#" tabindex="-1">see my report</a></div><span class="dm-meta">21:05<i class="dm-tick seen">' + TK.two + '</i></span></div></div>' +
          '<div class="dm-msg mine tail cont"><div class="dm-bub"><div class="dm-text">Q21 took me 6 minutes</div><span class="dm-meta">21:05<i class="dm-tick">' + TK.one + '</i></span></div><div class="dm-rxs"><span class="dm-rx">❤️</span></div></div>' +
        '</div></div></div>' +
        '<p class="dm-set-cap">Wallpaper · ' + (SET.mode === 'dark' ? 'night' : 'light') + ' mode</p><div class="dm-walls">' + WALLS.map(function (w) {
          return '<button class="dm-wall ' + (SET.mode === 'dark' ? 'is-dark' : 'is-light') + '" data-wp="' + w[0] + '" aria-pressed="' + (m.wp === w[0]) + '"><span class="dm-chat wp-' + w[0] + '"><span class="dm-msgs"></span></span><small>' + w[1] + '</small></button>';
        }).join('') + '</div>' +
        '<p class="dm-set-cap">Your bubbles</p><div class="dm-bubs">' + BUBS.map(function (b) {
          return '<button class="dm-bubsw ' + (SET.mode === 'dark' ? 'is-dark' : 'is-light') + '" data-bub="' + b[0] + '" aria-pressed="' + (m.bub === b[0]) + '"><span class="dm-chat bub-' + b[0] + '"><i></i></span><small>' + b[1] + '</small></button>';
        }).join('') + '</div>' +
        '<p class="dm-set-cap">Text size</p><span class="dm-seg">' + [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']].map(function (x) { return '<button data-ts="' + x[0] + '" aria-pressed="' + (l.ts === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</span>' +
        '<p class="dm-set-fine"><button class="cm-link" data-look-reset>Reset to the default look</button></p></div>' +
      '<div class="dm-set-sec"><div class="dm-set-row"><span><b>Send with Enter</b><small>On a computer. Shift + Enter makes a new line. Off: Enter makes a new line.</small></span>' + sw(l.enter, 'data-enter', 'Send with Enter') + '</div></div>' +
      '<div class="dm-set-sec"><div class="dm-set-row"><span><b>Message sound</b><small>A soft chime for new messages.</small></span>' + sw(snd, 'data-snd', 'Message sound') + '</div>' +
        '<div class="dm-set-row"><span><b>Notifications</b><small>' + (perm === 'granted' ? 'On. You get one for new messages while isatprep is open in a tab.' : perm === 'denied' ? 'Blocked in this browser. Allow them in the site settings (the lock icon in the address bar).' : perm === 'default' ? 'Get a notification for new messages while isatprep is open in a tab.' : 'This browser can’t show notifications.') + '</small></span>' +
          (perm === 'default' ? '<button class="mini" data-notif>Turn on</button>' : perm === 'granted' ? '<span class="pill o">On</span>' : '') + '</div></div>' +
      '<div class="dm-set-sec"><div class="dm-set-row"><span><b>Show my online status</b><small>Off: nobody sees “online” or “last seen” for you.</small></span>' +
        (SET.online === 'n/a' ? '<small>Not available yet</small>' : SET.online == null ? '<small>…</small>' : sw(SET.online, 'data-online', 'Show my online status')) + '</div></div>' +
      '</div></div>';
  }
  document.addEventListener('click', function (ev) {
    var d = $('.dm-set'); if (!d || !ev.target.closest) return;
    var t = ev.target;
    if (t === d || t.closest('[data-set-close]')) { d.remove(); return; }
    var l = look(), m = l[SET.mode], x;
    if ((x = t.closest('[data-smode]'))) { SET.mode = x.getAttribute('data-smode'); paintSettings(); return; }
    if ((x = t.closest('[data-wp]'))) { m.wp = x.getAttribute('data-wp'); saveLook(l); paintSettings(); return; }
    if ((x = t.closest('[data-bub]'))) { m.bub = x.getAttribute('data-bub'); saveLook(l); paintSettings(); return; }
    if ((x = t.closest('[data-ts]'))) { l.ts = x.getAttribute('data-ts'); saveLook(l); paintSettings(); return; }
    if (t.closest('[data-look-reset]')) { try { localStorage.removeItem(LOOK_KEY); } catch (e) { } applyLook(); paintSettings(); toast('Back to the default look.'); return; }
    if (t.closest('[data-enter]')) { l.enter = !l.enter; saveLook(l); paintSettings(); return; }
    if (t.closest('[data-snd]')) { var on = !(IsatNav.soundOn && IsatNav.soundOn()); IsatNav.setSound(on); if (on) IsatNav.chime(true); paintSettings(); return; }
    if (t.closest('[data-online]')) {
      var want = !SET.online; SET.online = want; paintSettings();
      rpc('dm_set_online', { p_show: want }).then(function () { toast(want ? 'Others can see when you’re online.' : 'Your online status is hidden.'); }, function (e) { SET.online = !want; paintSettings(); toast(errText(e)); });
      return;
    }
    if (t.closest('[data-notif]') && window.Notification) { Notification.requestPermission().then(paintSettings); }
  }, true);
  // photo viewer: arrows (and swipes) between the chat's photos, save, swipe down or Esc to close
  function lightbox(img) {
    var all = Array.prototype.filter.call(document.querySelectorAll('#dmMsgs img.dm-img'), function (i) { return i.getAttribute('src'); });
    var at = Math.max(0, all.indexOf(img)), d = document.createElement('div');
    d.className = 'dm-lb'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Photo');
    var show = function () {
      var src = all[at] ? all[at].getAttribute('src') : img.getAttribute('src');
      d.innerHTML = '<img alt="Photo" src="' + esc(src) + '">' +
        '<div class="dm-lb-top">' + (all.length > 1 ? '<span>' + (at + 1) + ' of ' + all.length + '</span>' : '<span></span>') +
        '<a class="icon-btn" data-lbsave href="' + esc(src) + '" download="isatprep-photo" target="_blank" rel="noopener" aria-label="Save photo">' + IC.save + '</a><button class="icon-btn" data-lbx aria-label="Close">✕</button></div>' +
        (at > 0 ? '<button class="icon-btn dm-lb-nav l" data-lbn="-1" aria-label="Previous photo">' + IC.prev + '</button>' : '') +
        (at < all.length - 1 ? '<button class="icon-btn dm-lb-nav r" data-lbn="1" aria-label="Next photo">' + IC.next + '</button>' : '') ;
    };
    d.step = function (n) { var k = at + n; if (k >= 0 && k < all.length) { at = k; show(); } };
    show();
    d.addEventListener('click', function (e) {
      var n = e.target.closest('[data-lbn]'); if (n) { d.step(+n.getAttribute('data-lbn')); return; }
      if (e.target.closest('[data-lbsave]')) return;
      if (e.target.tagName !== 'IMG' || e.target.closest('[data-lbx]')) d.remove();
    });
    var sx = 0, sy = 0;
    d.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    d.addEventListener('touchmove', function (e) { var dy = e.touches[0].clientY - sy, i = d.querySelector('img'); if (i && dy > 0 && Math.abs(dy) > Math.abs(e.touches[0].clientX - sx)) { i.style.transform = 'translateY(' + dy + 'px)'; d.style.background = 'rgba(0,0,0,' + Math.max(.3, .9 - dy / 600) + ')'; } }, { passive: true });
    d.addEventListener('touchend', function (e) {
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy, i = d.querySelector('img');
      if (dy > 110 && dy > Math.abs(dx)) { d.remove(); return; }
      if (i) i.style.transform = ''; d.style.background = '';
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) d.step(dx < 0 ? 1 : -1);
    });
    document.body.appendChild(d);
  }
  function fwdDialog(m) {
    var list = view.inbox.filter(function (t) { return t.status === 'active' && !t.blocked_by_me; });
    if (!list.length) { toast('Start a chat first. Then you can forward messages to it.'); return; }
    var d = document.createElement('div'); d.className = 'cm-dlg dm-fwd'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Forward to');
    d.innerHTML = '<div class="cm-dlg-card"><h2>Forward to…</h2><label class="sr" for="dmFwdQ">Search chats</label><input id="dmFwdQ" class="dm-find" type="search" autocomplete="off" placeholder="Search chats">' +
      '<div class="dm-fwdl">' + list.map(function (t) {
        var o = t.other || {};
        return '<button class="dm-row" type="button" data-fwdt="' + t.id + '" data-name="' + esc((nameOf(o) + ' ' + (o.username || '')).toLowerCase()) + '"><span class="pp-av' + avc(o.id) + '" aria-hidden="true">' + initial(nameOf(o)) + '</span><span class="dm-mid"><b>' + esc(nameOf(o)) + '</b><small>' + (o.username ? '@' + esc(o.username) : '') + '</small></span></button>';
      }).join('') + '</div><div class="cm-dlg-row"><button class="mini" data-no>Cancel</button></div></div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-no]')) { d.remove(); return; }
      var x = e.target.closest('[data-fwdt]'); if (!x) return;
      var id = +x.getAttribute('data-fwdt'); d.remove();
      forwardTo(m, list.filter(function (t) { return t.id === id; })[0]);
    });
    d.addEventListener('input', function (e) {
      var q = String(e.target.value || '').trim().toLowerCase();
      Array.prototype.forEach.call(d.querySelectorAll('[data-fwdt]'), function (b) { b.hidden = !!q && b.getAttribute('data-name').indexOf(q) === -1; });
    });
    if (!narrow()) d.querySelector('input').focus();
  }
  function forwardTo(m, t) {
    if (!m || !t) return;
    var o = t.other || {}, args = { p_to: o.id, p_body: m.body || '', p_reply: null, p_image: null, p_card: m.card || null };
    var first = Promise.resolve();
    if (m.image) first = photoUrls([m.image]).then(function () {      // a photo is copied into that chat's folder
      var u = urls[m.image]; if (!u) throw new Error('bad_image');
      return fetch(u.u).then(function (r) { return r.blob(); });
    }).then(function (blob) {
      var path = t.id + '/' + me().tg_id + '/' + rid() + (blob.type === 'image/jpeg' ? '.jpg' : '.webp');
      return client().then(function (sb) { return sb.storage.from('dm').upload(path, blob, { contentType: blob.type || 'image/webp', upsert: false }); }).then(function (r) {
        if (r && r.error) throw r.error; urls[path] = { u: URL.createObjectURL(blob), exp: Date.now() + 864e5 }; args.p_image = path;
      });
    });
    toast('Forwarding to ' + firstOf(o) + '…');
    first.then(function () { return rpc('dm_post', args); }).then(function (r) {
      notify(r.thread); toast('Forwarded to ' + firstOf(o) + '.'); if ($('#dmInbox')) loadInbox();
    }, function (e) { toast(errText(e)); });
  }

  document.addEventListener('click', function (ev) {
    var tgt = ev.target;
    if (!tgt.closest) return;
    var pop = tgt.closest('.dm-pop');
    if (!pop && $('.dm-pop') && !tgt.closest('[data-chatmenu]') && !tgt.closest('[data-emopanel]')) closeMenu();
    var sp = tgt.closest('.dm-sp'); if (sp && !sp.classList.contains('on')) { sp.classList.add('on'); return; }
    var ins = tgt.closest('[data-ins]'); if (ins) { insertText(ins.getAttribute('data-ins')); return; }
    var ep = tgt.closest('[data-emopanel]'); if (ep) { if ($('.dm-pop.emo')) closeMenu(); else emojiPanel(ep); return; }
    var rc = tgt.closest('[data-rowcm]'); if (rc) { closeMenu(); rowAct(rc.getAttribute('data-rowcm'), +rc.getAttribute('data-t')); return; }
    if (Date.now() - rowPress < 700 && tgt.closest('.dm-row[data-open]')) { ev.preventDefault(); return; }
    var c = view.cur, other = (c && c.other) || {};
    var dn = tgt.closest('#dmDown');
    if (dn) { var bx = $('#dmMsgs'); if (bx) bx.scrollTo({ top: bx.scrollHeight, behavior: 'smooth' }); view.below = 0; return; }
    if (tgt.closest('[data-bell]')) { if ($('.dm-pop.bell')) closeMenu(); else bellMenu(tgt.closest('[data-bell]')); return; }
    if (tgt.closest('.dm-pop [data-notif]')) { closeMenu(); if (window.Notification && Notification.requestPermission) Notification.requestPermission().then(function (p) { toast(p === 'granted' ? 'Notifications on. You’ll get one for new messages while isatprep is open.' : 'Notifications stay off. You can allow them in the browser’s site settings.'); }); return; }
    if (tgt.closest('.dm-pop [data-sound]')) { closeMenu(); var on = !(window.IsatNav && IsatNav.soundOn && IsatNav.soundOn()); if (window.IsatNav && IsatNav.setSound) IsatNav.setSound(on); toast(on ? 'Message sound on.' : 'Message sound off.'); if (on && IsatNav.chime) IsatNav.chime(true); return; }
    var bk = tgt.closest('[data-back]');
    if (bk) { ev.preventDefault(); if (view.pushed && history.state && history.state.dm === 1) history.back(); else go(null, true); return; }
    if (tgt.closest('[data-settings]')) { closeMenu(); openSettings(); return; }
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
    if (b.matches('img.dm-img')) { if (b.getAttribute('src')) lightbox(b); return; }
    if (b.hasAttribute('data-tab')) { view.tab = b.getAttribute('data-tab'); paintInbox(); return; }
    if (b.hasAttribute('data-new')) { view.search = ''; paintInbox(); return; }
    if (b.hasAttribute('data-new-close')) { view.search = null; loadInbox(); paintInbox(); return; }
    if (b.hasAttribute('data-open') || b.hasAttribute('data-to')) {
      ev.preventDefault();
      var key = b.hasAttribute('data-open') ? { t: +b.getAttribute('data-open') } : { to: +b.getAttribute('data-to') };
      if (view.search != null) { view.search = null; }
      var curK = view.cur && (view.cur.thread ? { t: view.cur.thread.id } : null);
      if (curK && key.t === curK.t && $('.dm-layout.has-chat')) return;
      go(key); return;
    }
    if (b.hasAttribute('data-older')) { loadOlder(); return; }
    if (b.hasAttribute('data-jump')) { jumpTo(b.getAttribute('data-jump'), 0); return; }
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
      if (act === 'fwd') fwdDialog(m);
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
          if (r) rpc('dm_pref', { p_thread: t.id, p_pin: null, p_mute: null, p_hide: true }).then(function () { location.href = INBOX_URL; }, function (e) { toast(errText(e)); });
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
      rpc('dm_answer', { p_thread: c.thread.id, p_accept: yes }).then(function () { if (yes) openChat({ t: c.thread.id }); else location.href = INBOX_URL; }, function (e) { toast(errText(e)); });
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
    if (ev.target.id === 'dmText' && ev.key === 'Enter' && !ev.shiftKey && !narrow() && look().enter) { ev.preventDefault(); submit(); }
    if (ev.key === 'Escape' && $('.dm-set')) { $('.dm-set').remove(); return; }
    if (ev.key === 'Escape' && $('.dm-fwd')) { $('.dm-fwd').remove(); return; }
    if ($('.dm-lb') && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) { $('.dm-lb').step(ev.key === 'ArrowLeft' ? -1 : 1); return; }
    if (ev.key === 'Escape' && view.key && !narrow() && !DOCK && !$('.cm-dlg') && !(ev.target.id === 'dmText' && ev.target.value)) { go(null, true); return; }
    if (ev.target.id === 'dmText' && ev.key === 'ArrowUp' && !ev.target.value && view.cur) {   // ↑ in an empty box edits your last message
      var mine = (view.cur.messages || []).filter(function (m) { return m.mine && !m.deleted && m.body && Date.now() - Date.parse(m.at) < 48 * 3600000; }).pop();
      if (mine) { ev.preventDefault(); view.reply = null; view.edit = mine; paintBar(); ev.target.value = mine.body; grow(ev.target); }
    }
  });
  var draftT = 0, chipT = 0;
  function dayChips(box) {
    box.classList.add('scrolling'); clearTimeout(chipT);
    chipT = setTimeout(function () {
      box.classList.remove('scrolling');
      var top = box.getBoundingClientRect().top;
      Array.prototype.forEach.call(box.querySelectorAll('.dm-day'), function (d) { d.classList.toggle('float', box.scrollTop > 0 && d.getBoundingClientRect().top - top < 26); });
    }, 1100);
  }
  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'dmText') {
      grow(ev.target);
      if (!view.edit) { clearTimeout(draftT); var k = draftKey(), v = ev.target.value; draftT = setTimeout(function () { setDraft(k, v); }, 300); }
      if (Date.now() - lastTyping > 2500 && ev.target.value) { lastTyping = Date.now(); ping('typing'); }
    }
    if (ev.target.id === 'dmFind') { view.search = ev.target.value; clearTimeout(findT); findT = setTimeout(runFind, 250); }
    if (ev.target.id === 'dmFilter') { view.filter = ev.target.value; var r = $('#dmRows'); if (r) r.innerHTML = rowsHTML(); }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'dmFile' && ev.target.files && ev.target.files[0]) { var fs = Array.prototype.slice.call(ev.target.files); ev.target.value = ''; sendPhotos(fs); }
  });
  document.addEventListener('dragover', function (ev) {
    var pane = ev.target.closest && ev.target.closest('#dmPane'); if (!pane || !$('#dmSend') || !(view.cur && view.cur.thread)) return;
    if (Array.prototype.some.call(ev.dataTransfer && ev.dataTransfer.types || [], function (t) { return t === 'Files'; })) { ev.preventDefault(); pane.classList.add('drop'); }
  });
  document.addEventListener('dragleave', function (ev) { var pane = $('#dmPane'); if (pane && (!ev.relatedTarget || !pane.contains(ev.relatedTarget))) pane.classList.remove('drop'); });
  document.addEventListener('drop', function (ev) {
    var pane = ev.target.closest && ev.target.closest('#dmPane'); if (!pane) return;
    pane.classList.remove('drop'); if (!$('#dmSend') || !(view.cur && view.cur.thread)) return;
    ev.preventDefault(); sendPhotos(ev.dataTransfer && ev.dataTransfer.files);
  });
  document.addEventListener('paste', function (ev) {
    if (ev.target.id !== 'dmText' || !ev.clipboardData) return;
    var f = Array.prototype.filter.call(ev.clipboardData.items || [], function (i) { return i.kind === 'file' && /^image\//.test(i.type); })[0];
    if (f) { ev.preventDefault(); sendPhotos(Array.prototype.filter.call(ev.clipboardData.items, function (i) { return i.kind === 'file' && /^image\//.test(i.type); }).map(function (i) { return i.getAsFile(); })); }
  });
  // A photo that finishes loading makes the chat taller: stay at the newest message if the student was there.
  document.addEventListener('load', function (ev) {
    var i = ev.target; if (!i || !i.classList || !i.classList.contains('dm-img')) return;
    var box = $('#dmMsgs'); if (box && box.scrollHeight - box.scrollTop - box.clientHeight < i.offsetHeight + 140) box.scrollTop = box.scrollHeight;
  }, true);
  document.addEventListener('submit', function (ev) { if (ev.target.id === 'dmSend') { ev.preventDefault(); submit(); } });
  document.addEventListener('scroll', function (ev) {
    if (ev.target && ev.target.id === 'dmMsgs' && ev.target.scrollTop < 60 && view.more && !view.older) loadOlder();
    if (ev.target && ev.target.id === 'dmMsgs') { paintDown(); dayChips(ev.target); }
    if ($('.dm-pop') && !$('.dm-pop.emo') && !(ev.target && ev.target.nodeType === 1 && ev.target.closest('.dm-pop'))) closeMenu();
  }, true);

  document.addEventListener('pointerdown', function (e) {
    var r = e.target.closest && e.target.closest('.dm-row[data-open]'); if (!r) return;
    var id = +r.getAttribute('data-open'), t = view.inbox.filter(function (x) { return x.id === id; })[0]; if (t) peek(t);
  }, true);
  var tch = null, edge = null, rowLp = null, rowPress = 0;   // phones: swipe a bubble left to reply (like Telegram), hold it for the menu
  document.addEventListener('touchstart', function (e) {
    var t0 = e.touches[0], pane = e.target.closest && e.target.closest('#dmPane');
    // from the left edge of an open chat: drag it right to go back to the list
    if (pane && narrow() && e.touches.length === 1 && t0.clientX < 26 && $('.dm-layout.has-chat') && !DOCK) { edge = { x: t0.clientX, y: t0.clientY, dx: 0, pane: pane, on: false }; tch = null; return; }
    var rw = e.target.closest && e.target.closest('.dm-row[data-open]');
    if (rw && e.touches.length === 1) { var rx0 = t0.clientX, ry0 = t0.clientY; rowLp = { x: rx0, y: ry0, t: setTimeout(function () { rowPress = Date.now(); rowMenu(rw); rowLp = null; }, 480) }; }
    var bub = e.target.closest && e.target.closest('.dm-bub');
    if (!bub || e.touches.length !== 1 || e.target.closest('a,button,img')) { tch = null; return; }
    var t = e.touches[0];
    tch = { bub: bub, row: bub.closest('.dm-msg'), x: t.clientX, y: t.clientY, dx: 0, swiping: false };
    tch.lp = setTimeout(function () { if (!tch || tch.swiping) return; buzz(); suppressClick = Date.now(); msgMenu(tch.bub); tch = null; }, 450);
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    var tm = e.touches[0];
    if (rowLp && (Math.abs(tm.clientX - rowLp.x) > 8 || Math.abs(tm.clientY - rowLp.y) > 8)) { clearTimeout(rowLp.t); rowLp = null; }
    if (edge) {
      var ex = tm.clientX - edge.x, ey = tm.clientY - edge.y;
      if (!edge.on) { if (Math.abs(ey) > 14 && Math.abs(ey) > ex) { edge = null; return; } if (ex > 10) edge.on = true; }
      if (edge.on) { edge.dx = Math.max(0, ex); edge.pane.style.transition = 'none'; edge.pane.style.transform = 'translateX(' + edge.dx + 'px)'; }
      return;
    }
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
  function edgeDone(apply) {
    var g = edge; edge = null; if (!g || !g.on) return;
    var p = g.pane; suppressClick = Date.now();
    if (apply && g.dx > 90) {
      p.style.transition = 'transform .18s ease-out'; p.style.transform = 'translateX(100%)';
      setTimeout(function () { p.style.transition = ''; view.noAnim = true; if (view.pushed && history.state && history.state.dm === 1) history.back(); else go(null, true); }, 180);
    } else { p.style.transition = 'transform .18s ease-out'; p.style.transform = ''; setTimeout(function () { p.style.transition = ''; }, 200); }
  }
  document.addEventListener('touchend', function () { if (rowLp) { clearTimeout(rowLp.t); rowLp = null; } edgeDone(true); touchDone(true); });
  document.addEventListener('touchcancel', function () { if (rowLp) { clearTimeout(rowLp.t); rowLp = null; } edgeDone(false); touchDone(false); });
  document.addEventListener('contextmenu', function (e) {
    var row = e.target.closest && e.target.closest('.dm-row[data-open]');
    if (row) { e.preventDefault(); if (!('ontouchstart' in window)) rowMenu(row); return; }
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
    window.addEventListener('popstate', function () { if ($('.dm-layout')) showKey(keyFromUrl()); else screen(); });
    // the theme can change on another tab or page: follow it
    new MutationObserver(applyLook).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    // phones: keep the chat exactly the size of what's visible when the keyboard opens
    if (window.visualViewport) {
      var vv = function () {
        var v = window.visualViewport, r = document.documentElement.style, box = $('#dmMsgs');
        var low = box && box.scrollHeight - box.scrollTop - box.clientHeight < 80;
        r.setProperty('--vvh', v.height + 'px'); r.setProperty('--vvt', v.offsetTop + 'px');
        if (low && box) box.scrollTop = box.scrollHeight;
      };
      visualViewport.addEventListener('resize', vv); visualViewport.addEventListener('scroll', vv); vv();
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { refresh(true); markSeen(); } });
    window.addEventListener('offline', paintNet);
    window.addEventListener('online', function () { paintNet(); flushOutbox(); refresh(true); });
  });
})();
