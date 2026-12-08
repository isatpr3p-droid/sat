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
    gc_too_many: 'This group already has 3 challenges going. Wait until one ends.', gc_closed: 'That challenge has ended.',
    fs_need_chat: 'Chat with them first. Then you can start a friend streak.', bad_format: 'Pick a subject.',
    blocked: 'You can’t message this member.', dm_off: 'This member isn’t taking new messages.', declined: 'They didn’t accept your request.',
    wait_accept: 'Wait until they accept your request.', banned: 'A moderator paused your account, so you can’t send messages.',
    slow_down: 'You’re sending very fast. Wait a moment.', too_long: 'That message is too long (2000 characters max).',
    too_old: 'Messages can only be edited for 48 hours.', bad_image: 'That photo didn’t upload. Try again.',
    not_found: 'That chat isn’t available.', not_member: 'Only members of the marathon group can send messages.',
    bad_voice: 'That voice message didn’t upload. Try again.', bad_file: 'That file didn’t upload. Try again.', bad_sticker: 'That sticker isn’t available.',
    bad_title: 'Give the group a name.', no_members: 'Pick at least one person.', cant_add: 'You can add only people you already chat with.',
    too_many: 'A group can have up to 50 people.', not_owner: 'Only the person who made the group can do that.'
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
    save: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    saved: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6.5 3h11A1.5 1.5 0 0 1 19 4.5V21l-7-4.2L5 21V4.5A1.5 1.5 0 0 1 6.5 3Z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
    file: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
    photo: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>',
    up: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    group: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.3c1.6.7 2.6 2.4 3 4.7"/></svg>'
  };
  var EMOJIS = '😀 😂 🤣 😊 😍 🥰 😘 😎 🤓 🤔 😅 😭 😢 😡 🥺 😴 🤯 😱 🙄 😏 😇 🤗 🤩 🥳 😬 🙃 😐 🫡 🫶 💀 👋 🤝 👍 👎 👏 🙏 💪 👀 ✌️ 🤞 👌 🙌 🔥 ❤️ 💔 💯 ✨ 🎉 🎯 🏆 🎓 📚 📝 ✍️ 🧠 ⏰ ✅ ❌ ⚡ 🌟 💡 ☕ 🍀 🚀'.split(' ');
  // sent / seen / sending marks
  var TK = {
    one: '<svg viewBox="0 0 16 11" width="16" height="11" aria-hidden="true"><path d="M2 6.2l3 3L11.5 1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    two: '<svg viewBox="0 0 20 11" width="19" height="11" aria-hidden="true"><path d="M1.5 6.2l3 3L11 1.6M8 8.6l.9.9L15.5 1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    clock: '<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 3.4V6l1.8 1.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>'
  };
  var view = { tab: 'chats', inbox: [], cur: null, key: null, from: null, more: false, older: false,
               reply: null, edit: null, pending: [], search: null, typingTill: 0, seen: {}, below: 0, v5: false, sel: null, cs: null, emoTab: 'emoji', v6: false, typingWho: null };
  var alias = {};                // server message id -> key of the bubble shown while it was sending (no flicker on "sent")
  var urls = {};                 // photo path -> { u: signed or local url, exp: ms }
  var seq = 0;
  var narrow = function () { return window.matchMedia('(max-width: 899px)').matches; };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s) { return document.querySelector(s); }
  function rpc(fn, a) { return IsatAccount.rpc(fn, a); }
  function me() { return (window.IsatAccount && IsatAccount.me()) || {}; }
  function errText(e) { if (e && e.user) return e.message; var m = String((e && e.message) || e || ''); for (var k in ERR) if (m.indexOf(k) !== -1) return ERR[k]; return 'Something went wrong. Check your connection and try again.'; }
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
    var n = unreadN(), base = view.cur ? (CFG.brand || 'isatprep') + ' · ' + chatName(view.cur) : BASE_TITLE;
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
  function applyLook() { var c = $('#dmPane .dm-chat'); if (c) c.className = 'dm-chat' + lookCls() + (isGroup() ? ' grp' : ''); }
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
    (c.members || []).concat(c.people || []).forEach(function (p) { if (p && p.id) NAMES[p.id] = p; });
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
        if (e.target.closest('[data-ok]')) { var i = d.querySelector('textarea'), cb = d.querySelector('input[type=checkbox]'); done({ text: i ? i.value : '', check: cb ? cb.checked : null }); }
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

  /* ------------------------------------------------------------------ v5: Saved Messages, voice, files, stickers, link previews */
  function v5() { return !!(view.v5 || (view.cur && view.cur.v >= 5)); }     // supabase/messages_v5.sql is on the server
  function myId() { return +me().tg_id || 0; }
  function isSelf(c) { c = c || view.cur; return !!(c && ((c.thread && c.thread.self) || (c.other && +c.other.id === myId()))); }
  function chatName(c) { return isGroup(c) ? (c.thread && c.thread.title) || 'Group' : isSelf(c) ? 'Saved Messages' : nameOf(c && c.other); }
  function rowName(t) { return t.group ? t.title || 'Group' : t.self ? 'Saved Messages' : nameOf(t.other); }
  function savedAv() { return '<span class="pp-av sv" aria-hidden="true">' + IC.saved + '</span>'; }
  function seenWhen(iso) { var d = new Date(iso), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1); return (d.toDateString() === now.toDateString() ? 'today' : d.toDateString() === y.toDateString() ? 'yesterday' : d.getDate() + ' ' + MON[d.getMonth()]) + ' at ' + hm(d); }
  function fmtSize(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
  function dur(t) { t = Math.max(0, Math.round(+t || 0)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }
  function extOf(n) { var m = /\.([A-Za-z0-9]{1,8})$/.exec(String(n || '')); return m ? m[1].toLowerCase() : 'bin'; }
  function fileName(f) { return f ? (typeof f === 'string' ? f : f.name || 'File') : ''; }
  // one line about a message: chat list, reply quotes, the pinned bar, alerts
  function snippet(m, n) {
    if (!m) return '';
    if (m.sys) return sysText(m);
    if (m.deleted) return 'Message deleted';
    var f = fileName(m.file), b = m.body ? plain(bare(m.body), n || 90) : '';
    if (m.sticker) return 'Sticker';
    if (m.voice || m.voiceLocal) return '🎤 Voice message';
    if (f) return '📎 ' + f + (b ? ': ' + b : '');
    if (m.image || m.local !== undefined) return '📷 ' + (b || 'Photo');
    if (m.card && m.card.kind === 'gc') return '🏆 Challenge: ' + (FMT[m.card.fmt] || 'SAT') + ', ' + m.card.n + ' questions';
    if (m.card && m.card.kind === 'fs') return '🔥 Friend streak' + (m.card.status === 'on' ? ' started' : m.card.status === 'asked' ? ' invite' : m.card.status === 'ended' ? ' ended' : '');
    if (m.card) return '📝 ' + (b || 'Question');
    return b;
  }
  var STK = [['good-luck', 'Good luck'], ['lets-study', 'Let’s study'], ['1600', '1600'], ['done', 'Done'], ['coffee', 'Coffee break'], ['focus', 'Focus mode'], ['thanks', 'Thanks'], ['good-night', 'Good night']];
  function stkName(x) { var f = STK.filter(function (k) { return k[0] === x; })[0]; return f ? f[1] : x; }
  // uploads: a ring that fills up, with ✕ to cancel (XHR to Storage so there is progress; supabase-js if that isn't possible)
  var UP_TYPES = ('image/webp image/jpeg image/png image/gif audio/webm audio/ogg audio/mp4 audio/mpeg audio/aac audio/x-m4a audio/wav application/pdf text/plain text/csv application/zip ' +
    'application/octet-stream application/msword application/vnd.openxmlformats-officedocument.wordprocessingml.document application/vnd.ms-excel ' +
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet application/vnd.ms-powerpoint application/vnd.openxmlformats-officedocument.presentationml.presentation').split(' ');
  function upType(t) { t = String(t || '').split(';')[0].trim().toLowerCase(); return UP_TYPES.indexOf(t) !== -1 ? t : 'application/octet-stream'; }
  function upload(path, blob, p) {
    var type = upType(blob.type), body = blob.type === type ? blob : new Blob([blob], { type: type });
    var viaJs = function () { return client().then(function (sb) { return sb.storage.from('dm').upload(path, body, { contentType: type, upsert: false }); }).then(function (r) { if (r && r.error) throw r.error; }); };
    return session().then(function (s) {
      if (!s || !CFG.supabaseUrl || !window.XMLHttpRequest || !window.FormData) return viaJs();
      return new Promise(function (res, rej) {
        var x = new XMLHttpRequest(); if (p) p.xhr = x;
        x.open('POST', CFG.supabaseUrl + '/storage/v1/object/dm/' + path.split('/').map(encodeURIComponent).join('/'));
        x.setRequestHeader('Authorization', 'Bearer ' + s.access_token); x.setRequestHeader('apikey', CFG.supabaseKey); x.setRequestHeader('x-upsert', 'false');
        x.upload.onprogress = function (e) { if (p && e.lengthComputable) { p.prog = e.loaded / e.total; paintProg(p); } };
        x.onload = function () { if (p) p.xhr = null; if (x.status >= 200 && x.status < 300) res(); else viaJs().then(res, rej); };
        x.onerror = function () { if (p) p.xhr = null; rej(new Error('network')); };
        x.onabort = function () { if (p) p.xhr = null; rej(new Error('cancelled')); };
        var fd = new FormData(); fd.append('cacheControl', '3600'); fd.append('', body); x.send(fd);
      });
    });
  }
  function upHTML(m) { return '<button type="button" class="dm-up" data-cancel="' + m.id + '" aria-label="Cancel upload"><svg viewBox="0 0 36 36" class="dm-ring" aria-hidden="true"><circle cx="18" cy="18" r="15"/><circle class="v" cx="18" cy="18" r="15" pathLength="100"/></svg><i aria-hidden="true">✕</i></button>'; }
  function paintProg(p) { var v = document.querySelector('#m' + p.id + ' .dm-ring .v'); if (v) v.style.strokeDashoffset = String(100 - Math.max(6, Math.round((p.prog || 0) * 100))); }
  function cancelUp(id) {
    var p = view.pending.filter(function (x) { return String(x.id) === String(id); })[0]; if (!p) return;
    p.cancelled = true; if (p.xhr) try { p.xhr.abort(); } catch (e) { }
    view.pending = view.pending.filter(function (x) { return x !== p; }); paintMsgs();
  }
  function mediaFail(p, e, msg) {
    if (p.cancelled || /cancelled/.test(String(e && e.message))) {
      if (p.uppath) client().then(function (sb) { return sb.storage.from('dm').remove([p.uppath]); }).catch(function () { });    // in case it finished uploading
      view.pending = view.pending.filter(function (x) { return x !== p; }); paintMsgs(); return;
    }
    p.up = false; failPending(p, msg || errText(e));
  }
  // photos, voice and files need the chat to exist; Saved Messages makes its own
  function ensureThread() {
    var c = view.cur; if (c && c.thread) return Promise.resolve(c.thread);
    if (c && isSelf(c) && v5()) return rpc('dm_saved').then(function (id) { return openChat({ t: +id }, true, true).then(function () { return view.cur && view.cur.thread; }); }, function (e) { toast(errText(e)); return null; });
    toast('Send a text message first. Photos, files and voice messages work once the chat has started.'); return Promise.resolve(null);
  }
  // ---- files (up to 10 MB)
  function fileHTML(m) {
    var f = m.file || {}, ext = extOf(f.name).toUpperCase().slice(0, 4), ready = f.path && !m.up && !m.pending;
    return '<div class="dm-file"' + (ready ? ' data-file="' + esc(f.path) + '" data-name="' + esc(f.name || 'file') + '" role="button" tabindex="0" aria-label="Download ' + esc(f.name || 'file') + '"' : '') + '>' +
      (m.up ? upHTML(m) : '<i class="dm-fic" aria-hidden="true">' + IC.save + '</i>') +
      '<span><b>' + esc(f.name || 'File') + '</b><small>' + esc(fmtSize(+f.size || 0)) + (ext !== 'BIN' ? ' · ' + esc(ext) : '') + '</small></span></div>';
  }
  function sendFiles(files) {
    files = Array.prototype.slice.call(files || []).slice(0, 10);
    return files.reduce(function (pr, f) { return pr.then(function () { return /^image\/(png|jpe?g|webp|gif|heic|heif)$/.test(f.type || '') ? sendPhoto(f) : sendFile(f); }); }, Promise.resolve());
  }
  function sendFile(file) {
    if (!file || !view.cur) return Promise.resolve();
    if (!v5()) { toast('Files work after the next Messages update.'); return Promise.resolve(); }
    if (file.size > 10485760) { toast('“' + plain(file.name || 'That file', 40) + '” is over 10 MB. Files can be up to 10 MB.'); return Promise.resolve(); }
    if (!file.size) { toast('That file is empty.'); return Promise.resolve(); }
    return ensureThread().then(function (t) {
      if (!t) return;
      var ta = $('#dmText'), caption = ta ? ta.value.trim() : '';
      var path = t.id + '/' + me().tg_id + '/' + rid() + '.' + extOf(file.name);
      var info = { path: path, name: String(file.name || 'file').slice(0, 120), size: file.size, type: upType(file.type) };
      var p = addPending({ body: caption.slice(0, 2000), file: info, up: true }); p.uppath = path;
      if (ta && caption) { clearTimeout(draftT); ta.value = ''; grow(ta); setDraft(draftKey(), ''); micState(); }
      return upload(path, file, p).then(function () {
        if (p.cancelled) throw new Error('cancelled');
        p.up = false; return post(p, { p_file: info });
      }).catch(function (e) { mediaFail(p, e); });
    });
  }
  function dlFile(f) {
    if (!f || !f.path) return;
    photoUrls([f.path]).then(function () {
      var u = urls[f.path]; if (!u) throw new Error('gone');
      return fetch(u.u).then(function (r) { if (!r.ok) throw new Error('gone'); return r.blob(); });
    }).then(function (b) {
      var a = document.createElement('a'), url = URL.createObjectURL(b); a.href = url; a.download = f.name || 'file'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    }, function () { toast('That file isn’t available anymore.'); });
  }
  // ---- voice messages: tap the mic, talk, tap send (Cancel or Esc throws it away)
  function waveBars(seed, n) {
    var h = 7, out = ''; String(seed || 'x').split('').forEach(function (ch) { h = (h * 31 + ch.charCodeAt(0)) >>> 0; });
    for (var i = 0; i < n; i++) { h = (h * 1103515245 + 12345) >>> 0; out += '<i style="height:' + (24 + (h >>> 16) % 76) + '%"></i>'; }
    return out;
  }
  function voiceHTML(m) {
    var k = m.voice || m.vpath || m.id;
    return '<div class="dm-voice" data-vk="' + esc(k) + '"' + (m.voice ? ' data-voice="' + esc(m.voice) + '"' : m.voiceLocal ? ' data-vsrc="' + esc(m.voiceLocal) + '"' : '') + ' data-dur="' + (+m.voice_dur || 0) + '">' +
      (m.up ? upHTML(m) : '<button class="dm-vplay" type="button" data-vplay aria-label="Play voice message">' + IC.play + '</button>') +
      '<span class="dm-vmid"><span class="dm-wave" aria-hidden="true">' + waveBars(k, 32) + '</span><small><span class="dm-vt">' + dur(m.voice_dur) + '</span><button type="button" class="dm-vspd" data-vspeed aria-label="Playback speed">' + vRate + '×</button></small></span></div>';
  }
  var AU = null, vKey = null, vRate = 1, rec = null;
  function voiceBox(k) { if (!k) return null; var all = document.querySelectorAll('#dmMsgs .dm-voice[data-vk]'); for (var i = 0; i < all.length; i++) if (all[i].getAttribute('data-vk') === k) return all[i]; return null; }
  function vDur(b) { var d = AU && isFinite(AU.duration) && AU.duration > 0 ? AU.duration : 0; return d || (b ? +b.getAttribute('data-dur') : 0) || 0; }
  function voiceProg(b, t, d) {
    var bars = b.querySelectorAll('.dm-wave i'), k = d ? Math.round(bars.length * Math.min(1, t / d)) : 0;
    for (var i = 0; i < bars.length; i++) bars[i].classList.toggle('p', i < k);
    var s = b.querySelector('.dm-vt'); if (s) s.textContent = dur(t > 0 ? t : d);
    var on = !!(AU && !AU.paused && vKey === b.getAttribute('data-vk')), pl = b.querySelector('[data-vplay]');
    b.classList.toggle('on', on); b.classList.toggle('used', !!(vKey === b.getAttribute('data-vk')));
    if (pl && pl._on !== on) { pl._on = on; pl.innerHTML = on ? IC.pause : IC.play; pl.setAttribute('aria-label', on ? 'Pause' : 'Play voice message'); }
  }
  function player() {
    if (AU) return AU;
    AU = new Audio(); AU.preload = 'auto';
    var upd = function () { var bx = voiceBox(vKey); if (bx) voiceProg(bx, AU.currentTime, vDur(bx)); };
    ['timeupdate', 'play', 'pause'].forEach(function (e) { AU.addEventListener(e, upd); });
    AU.addEventListener('loadedmetadata', function () { AU.playbackRate = vRate; });
    AU.addEventListener('ended', function () { var k = vKey; vKey = null; var bx = voiceBox(k); if (bx) voiceProg(bx, 0, +bx.getAttribute('data-dur')); nextVoice(k); });
    return AU;
  }
  function playVoice(b) {
    if (!b) return;
    var k = b.getAttribute('data-vk'), a = player();
    if (vKey === k) { if (a.paused) a.play().catch(function () { }); else a.pause(); return; }
    var old = voiceBox(vKey); vKey = null; a.pause(); if (old) voiceProg(old, 0, +old.getAttribute('data-dur'));
    var path = b.getAttribute('data-voice'), u = b.getAttribute('data-vsrc') || (path && urls[path] && urls[path].u);
    var start = function (src) {
      vKey = k; a.src = src; a.defaultPlaybackRate = vRate; a.playbackRate = vRate;
      a.play().catch(function (e) { if (e && e.name === 'AbortError') return; if (vKey === k) vKey = null; toast('This voice message can’t play in this browser.'); });
    };
    if (u) start(u); else photoUrls([path]).then(function () { if (urls[path]) start(urls[path].u); else toast('This voice message isn’t available.'); });
  }
  function nextVoice(k) {      // like Telegram: the next voice message plays by itself
    var all = Array.prototype.slice.call(document.querySelectorAll('#dmMsgs .dm-voice[data-voice]')), i = all.indexOf(voiceBox(k));
    if (i !== -1 && all[i + 1]) playVoice(all[i + 1]);
  }
  function cycleSpeed() {
    vRate = vRate === 1 ? 1.5 : vRate === 1.5 ? 2 : 1; if (AU) { AU.defaultPlaybackRate = vRate; AU.playbackRate = vRate; }
    Array.prototype.forEach.call(document.querySelectorAll('[data-vspeed]'), function (x) { x.textContent = vRate + '×'; });
  }
  function canVoice() { var c = view.cur; return !!(c && v5() && navigator.mediaDevices && window.MediaRecorder && (c.thread || isSelf(c))); }
  function micBtn() { return '<button class="btn dm-go dm-mic" type="button" data-mic aria-label="Record a voice message">' + IC.mic + '</button>'; }
  function micState() { var f = $('#dmSend'), ta = $('#dmText'); if (f && ta) f.classList.toggle('empty', !ta.value.trim() && !view.edit && !!f.querySelector('[data-mic]')); }
  function startRec() {
    if (rec) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('This browser can’t record voice messages.'); return; }
    rec = { wait: true };
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (!rec || !rec.wait) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      var mt = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].filter(function (t) { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } })[0] || '';
      var mr; try { mr = new MediaRecorder(stream, mt ? { mimeType: mt, audioBitsPerSecond: 48000 } : undefined); } catch (e) { mr = new MediaRecorder(stream); }
      var r = rec = { mr: mr, stream: stream, chunks: [], at: Date.now(), send: false };
      mr.ondataavailable = function (e) { if (e.data && e.data.size) r.chunks.push(e.data); };
      mr.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        if (rec === r) rec = null; paintRec();
        if (!r.send) return;
        var secs = Math.max(1, Math.round((r.end - r.at) / 1000)), blob = new Blob(r.chunks, { type: (mr.mimeType || mt || 'audio/webm').split(';')[0] });
        if (r.end - r.at < 800 || blob.size < 300) { toast('Too short. Tap the mic, talk, then tap send.'); return; }
        sendVoice(blob, secs);
      };
      mr.start(250); paintRec(); buzz();
      r.tick = setInterval(paintRecTime, 250); r.max = setTimeout(function () { stopRec(true); }, 300000);     // 5 minutes at most
    }, function () { rec = null; paintRec(); toast('Allow the microphone to record voice messages.'); });
  }
  function stopRec(send) {
    var r = rec; if (!r) return;
    if (r.wait) { rec = null; paintRec(); return; }
    r.send = !!send; r.end = Date.now(); clearInterval(r.tick); clearTimeout(r.max);
    try { r.mr.stop(); } catch (e) { rec = null; paintRec(); }
  }
  function paintRec() {
    var f = $('#dmSend'), bar = $('#dmRec'), mic = $('[data-mic]'), on = !!(rec && !rec.wait); if (!f) return;
    f.classList.toggle('rec', on); if (bar) bar.hidden = !on;
    if (mic) { mic.innerHTML = on ? IC.send : IC.mic; mic.setAttribute('aria-label', on ? 'Send voice message' : 'Record a voice message'); }
    paintRecTime();
  }
  function paintRecTime() { var t = $('#dmRecT'); if (t && rec && rec.at) t.textContent = dur((Date.now() - rec.at) / 1000); }
  function sendVoice(blob, secs) {
    return ensureThread().then(function (t) {
      if (!t) return;
      var ext = /mp4|m4a|aac/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
      var path = t.id + '/' + me().tg_id + '/' + rid() + '.' + ext;
      var p = addPending({ body: '', voiceLocal: URL.createObjectURL(blob), voice_dur: secs, vpath: path, up: true }); p.uppath = path;
      return upload(path, blob, p).then(function () {
        if (p.cancelled) throw new Error('cancelled');
        p.up = false; urls[path] = { u: p.voiceLocal, exp: Date.now() + 864e5 };
        return post(p, { p_voice: path, p_voice_dur: secs });
      }).catch(function (e) { mediaFail(p, e, 'That voice message didn’t upload. Try again.'); });
    });
  }
  function sendSticker(name) { if (!view.cur || !v5()) return; var p = addPending({ body: '', sticker: name }); post(p, { p_sticker: name }); }
  // ---- pinned message (either person can pin one)
  function pinHTML() {
    var p = view.cur && view.cur.pinned; if (!p) return '';
    return '<div class="dm-pinbar"><button type="button" class="dm-pinb" data-jump="' + p.id + '"><b>Pinned message</b><span>' + esc(snippet(p, 90)) + '</span></button>' +
      (canSend() ? '<button type="button" class="icon-btn" data-unpin aria-label="Unpin message">✕</button>' : '') + '</div>';
  }
  function paintPin() { var pn = $('#dmPin'); if (!pn) return; var h = pinHTML(); if (pn._h !== h) { pn.innerHTML = h; pn._h = h; } }
  function pinMsg(m) {
    var c = view.cur; if (!c || !c.thread) return;
    var old = c.pinned; c.pinned = m ? JSON.parse(JSON.stringify(m)) : null; paintPin();
    rpc('dm_pin_msg', { p_thread: c.thread.id, p_msg: m ? +m.id : null }).then(function () { ping('pin'); toast(m ? 'Pinned at the top of the chat.' : 'Unpinned.'); putChat(c); }, function (e) { c.pinned = old; paintPin(); toast(errText(e)); });
  }
  // ---- delete: for me, or for both of you (your own messages)
  function delDialog(ms, onlyMe, done) {
    ms = ms.filter(function (m) { return m && !m.pending && !m.failed; }); if (!ms.length || !view.cur) return;
    var five = v5(), self = isSelf(), n = ms.length, grp = isGroup(), of = grp ? 'everyone' : esc(firstOf(view.cur.other));
    var mine = ms.every(function (m) { return m.mine && !m.deleted; });
    if (!five && !mine) return;
    var both = mine && !self && !onlyMe, they = n > 1 ? 'They disappear' : 'It disappears';
    var body = self ? '<p class="sub">' + (n > 1 ? 'They' : 'It') + ' can’t be brought back.</p>'
      : both ? (five ? '<label class="dm-check"><input type="checkbox" checked> Also delete for ' + of + '</label>' : '<p class="sub">' + they + ' for both of you.</p>')
      : '<p class="sub">' + they + ' for you only. ' + (grp ? 'Others still ' + (n > 1 ? 'have them' : 'have it') : of + ' still ' + (n > 1 ? 'has them' : 'has it')) + '.</p>';
    ask(n > 1 ? 'Delete ' + n + ' messages?' : 'Delete this message?', body, 'Delete', true).then(function (r) {
      if (!r) return;
      if (done) done();
      var c = view.cur, every = self ? mine : both && (!five || r.check !== false), ids = ms.map(function (m) { return +m.id; });
      if (five) {
        if (c.messages) c.messages = c.messages.filter(function (m) { return ids.indexOf(+m.id) === -1; });
        if (c.pinned && ids.indexOf(+c.pinned.id) !== -1) c.pinned = null;
      } else ms.forEach(function (m) { m.deleted = true; m.body = ''; });
      paintMsgs(); paintPin(); putChat(c);
      var steps = every ? ms.reduce(function (pr, m) {
        return pr.then(function () { return rpc('dm_unsend', { p_msg: +m.id }).then(function (path) { if (path) client().then(function (sb) { sb.storage.from('dm').remove([path]); }).catch(function () { }); }); });
      }, Promise.resolve()) : Promise.resolve();
      steps.then(function () { return five ? rpc('dm_hide', { p_ids: ids }) : null; }).then(function () { openChat(view.key, true); if ($('#dmInbox')) loadInbox(); }, function (e) { toast(errText(e)); openChat(view.key, true); });
    });
  }
  // ---- select several messages: copy, forward or delete them together
  function selList() { var ids = view.sel ? view.sel.ids : {}; return allMsgs().filter(function (m) { return ids[m.id]; }).sort(function (a, b) { return a.id - b.id; }); }
  function selHTML() {
    var all = selList(), n = all.length;
    return '<button class="icon-btn" data-selx aria-label="Stop selecting">✕</button><b class="dm-seln">' + (n === 1 ? '1 message' : n + ' messages') + '</b>' +
      '<button class="mini" data-sel="copy"' + (all.some(function (m) { return m.body && !m.deleted; }) ? '' : ' disabled') + '>Copy</button>' +
      '<button class="mini" data-sel="fwd"' + (all.some(function (m) { return !m.deleted; }) ? '' : ' disabled') + '>Forward</button>' +
      '<button class="mini danger" data-sel="del"' + (v5() || all.every(function (m) { return m.mine && !m.deleted; }) ? '' : ' disabled') + '>Delete</button>';
  }
  function paintSel() {
    var box = $('#dmMsgs'); if (!box) return;
    box.classList.toggle('selecting', !!view.sel);
    Array.prototype.forEach.call(box.querySelectorAll('.dm-msg[data-id]'), function (r) { r.classList.toggle('picked', !!(view.sel && view.sel.ids[r.getAttribute('data-id')])); });
  }
  function startSel(m) { view.cs = null; view.sel = { ids: {} }; view.sel.ids[m.id] = 1; buzz(); paintHead(); paintSel(); }
  function toggleSel(id) {
    var m = findMsg(id); if (!m || m.pending || m.failed || !view.sel) return;
    if (view.sel.ids[id]) delete view.sel.ids[id]; else view.sel.ids[id] = 1;
    if (!Object.keys(view.sel.ids).length) { endSel(); return; }
    paintHead(); paintSel();
  }
  function endSel() { view.sel = null; paintHead(); paintSel(); }
  function selAct(what) {
    var ms = selList(); if (!ms.length) return;
    if (what === 'copy') {
      var txt = ms.filter(function (m) { return m.body && !m.deleted; }).map(function (m) { return m.body; }).join('\n\n');
      try { navigator.clipboard.writeText(txt).then(function () { toast(ms.length > 1 ? 'Copied.' : 'Copied.'); }); } catch (e) { }
      endSel(); return;
    }
    if (what === 'fwd') { endSel(); fwdDialog(ms.filter(function (m) { return !m.deleted; })); return; }
    if (what === 'del') delDialog(ms, !ms.every(function (m) { return m.mine && !m.deleted; }), endSel);
  }
  // ---- search inside a chat (the whole chat on the server; what's loaded if the server is older)
  function csHTML() {
    return '<button class="icon-btn" data-csx aria-label="Close search">✕</button><label class="sr" for="dmCs">Search this chat</label>' +
      '<input id="dmCs" class="dm-find dm-csin" type="search" autocomplete="off" enterkeyhint="search" placeholder="Search this chat" value="' + esc(view.cs.q) + '">' +
      '<span class="dm-csn" id="dmCsN" aria-live="polite"></span><button class="icon-btn" data-csn="1" aria-label="Older result">' + IC.up + '</button><button class="icon-btn" data-csn="-1" aria-label="Newer result">' + IC.down + '</button>';
  }
  function openSearch() {
    if (!view.cur) return; view.sel = null; paintSel();
    view.cs = { q: '', hits: [], at: -1, seq: 0 };
    var h = $('#dmHead'); if (h) { h.className = 'dm-chead csbar'; h.innerHTML = csHTML(); }
    csPaint(); var i = $('#dmCs'); if (i) i.focus();
  }
  function closeSearch() { view.cs = null; paintHead(); }
  var csT = 0;
  function csRun(q) {
    var s = view.cs, c = view.cur; if (!s || !c) return;
    s.q = q; clearTimeout(csT);
    if (q.trim().length < 2) { s.hits = []; s.at = -1; s.busy = false; csPaint(); return; }
    s.busy = true; csPaint();
    csT = setTimeout(function () {
      var my = ++s.seq, ql = q.trim().toLowerCase();
      var local = function () { return allMsgs().filter(function (m) { return !m.deleted && !m.pending && (String(m.body || '').toLowerCase().indexOf(ql) !== -1 || fileName(m.file).toLowerCase().indexOf(ql) !== -1); }).map(function (m) { return m.id; }).reverse(); };
      var done = function (ids) { if (view.cs !== s || my !== s.seq) return; s.busy = false; s.hits = ids; s.at = ids.length ? 0 : -1; csPaint(); if (ids.length) jumpTo(ids[0], 0); };
      if (v5() && c.thread) rpc('dm_search', { p_thread: c.thread.id, p_q: q.trim() }).then(function (list) { done((list || []).map(function (m) { return m.id; })); }, function () { done(local()); });
      else done(local());
    }, 300);
  }
  function csPaint() {
    var s = view.cs, n = $('#dmCsN'); if (!s || !n) return;
    n.textContent = s.q.trim().length < 2 ? '' : s.busy ? 'Searching…' : s.hits.length ? (s.at + 1) + ' of ' + s.hits.length : 'No results';
    var up = $('[data-csn="1"]'), dn = $('[data-csn="-1"]');
    if (up) up.disabled = !(s.at < s.hits.length - 1); if (dn) dn.disabled = !(s.at > 0);
  }
  function csStep(d) { var s = view.cs; if (!s || !s.hits.length) return; var k = s.at + d; if (k < 0 || k >= s.hits.length) return; s.at = k; csPaint(); jumpTo(s.hits[k], 0); }
  // ---- where you were in each chat (going back to a chat puts you there again)
  var scrollMem = {}, memT = 0;
  function saveScroll() {
    var box = $('#dmMsgs'); if (!box || !box._ck) return;
    if (box.scrollHeight - box.scrollTop - box.clientHeight < 80) { delete scrollMem[box._ck]; return; }
    var top = box.getBoundingClientRect().top, rows = box.querySelectorAll('.dm-msg[data-id]');
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i].getBoundingClientRect();
      if (r.bottom > top + 4) { var id = rows[i].getAttribute('data-id'); if (/^\d+$/.test(id)) scrollMem[box._ck] = { id: id, off: r.top - top }; return; }
    }
  }
  // ---- link previews (supabase/functions/links; nothing shows if it isn't deployed)
  var LP = {}, lpOff = false, lpBusy = {}, lpFails = 0;
  function firstUrl(x) { var m = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/.exec(String(x || '')); return m ? m[1] : null; }
  function lpHTML(m) {
    if (m.deleted || m.pending || !m.body || m.image || m.card || m.file || m.local !== undefined) return '';
    var u = firstUrl(m.body); if (!u) return '';
    var d = LP[u]; if (!d) { lpFetch(u); return ''; }
    if (!d.title && !d.desc) return '';
    return '<a class="dm-lp" href="' + esc(u) + '" target="_blank" rel="noopener nofollow ugc">' + (d.site ? '<small>' + esc(plain(d.site, 60)) + '</small>' : '') + (d.title ? '<b>' + esc(plain(d.title, 120)) + '</b>' : '') +
      (d.desc ? '<span>' + esc(plain(d.desc, 220)) + '</span>' : '') + (d.img && /^data:image\/(png|jpeg|webp|gif);base64,/.test(d.img) ? '<img alt="" src="' + esc(d.img) + '">' : '') + '</a>';
  }
  function lpFetch(u) {
    if (lpOff || lpBusy[u]) return; lpBusy[u] = 1;
    session().then(function (s) {
      if (!s || !CFG.supabaseUrl) { lpOff = true; return; }
      return fetch(CFG.supabaseUrl + '/functions/v1/links', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseKey, Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify({ url: u }) }).then(function (r) {
        if (r.status === 404) { lpOff = true; return; }
        lpFails = 0;
        if (!r.ok) { LP[u] = {}; return; }
        return r.json().then(function (d) { LP[u] = d && typeof d === 'object' ? d : {}; if (LP[u].title || LP[u].desc) paintMsgs(); });
      });
    }).catch(function () { LP[u] = {}; if (++lpFails >= 3) lpOff = true; });
  }

  /* ------------------------------------------------------------------ v6: group chats (supabase/messages_v6.sql) */
  var NAMES = {};                // people seen in any group: id -> card (for "Alice: …" in the chat list)
  function isGroup(c) { c = c || view.cur; return !!(c && (c.group || (c.thread && c.thread.group))); }
  function v6() { return !!view.v6; }
  function members() { return (view.cur && view.cur.members) || []; }
  function person(id) {
    var c = view.cur, l = ((c && c.members) || []).concat((c && c.people) || []);
    for (var i = 0; i < l.length; i++) if (l[i] && +l[i].id === +id) return l[i];
    return NAMES[id] || null;
  }
  function whoFirst(id) { return +id === myId() ? 'You' : firstOf(person(id)); }
  function chatIds(c) { return !c ? [] : isGroup(c) ? (c.members || []).map(function (p) { return p.id; }).filter(function (x) { return +x !== myId(); }) : [c.other && c.other.id]; }
  function grAv(t) { return '<span class="pp-av grp' + avc(t.id) + '" aria-hidden="true">' + initial(t.title || 'Group') + '</span>'; }
  function onlineN() { return members().filter(function (p) { return +p.id !== myId() && isOnline(p.id); }).length; }
  function nPeople(n) { return n + (n === 1 ? ' member' : ' members'); }
  function sysText(m) {
    var s = m.sys || {}, you = myId(), by = m.mine ? 'You' : s.by_name || whoFirst(m.sender);
    if (s.k === 'create') return by + ' created the group “' + (s.title || '') + '”';
    if (s.k === 'add') {
      var ns = (s.names || []).map(function (n, i) { return +(s.ids || [])[i] === you ? 'you' : n; });
      return by + ' added ' + (ns.length > 1 ? ns.slice(0, -1).join(', ') + ' and ' + ns[ns.length - 1] : ns[0] || 'someone');
    }
    if (s.k === 'remove') return by + ' removed ' + (+s.id === you ? 'you' : s.name || 'someone');
    if (s.k === 'leave') return by + ' left the group' + (s.owner ? '. ' + (+s.owner === you ? 'You are' : (s.owner_name || 'Someone') + ' is') + ' the group’s owner now' : '');
    if (s.k === 'title') return by + ' renamed the group to “' + (s.title || '') + '”';
    if (s.k === 'gc_end') return (+s.winner === you ? 'You' : s.name || 'Someone') + ' won the challenge 🏆' + (s.of ? ' · ' + s.ok + '/' + s.of : '');
    return by + ' changed the group';
  }
  // your own group events read "You …" in the chat list
  function youFirst(p) { var f = String(me().first_name || '').trim().split(' ')[0]; return f && String(p || '').indexOf(f + ' ') === 0 ? 'You ' + p.slice(f.length + 1) : p; }
  function seenBy(m) { var at = Date.parse(m.at); return members().filter(function (p) { return +p.id !== myId() && p.read && Date.parse(p.read) >= at; }); }
  function dlgEl(cls, label, html) {
    var d = document.createElement('div'); d.className = 'cm-dlg ' + cls; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', label);
    d.innerHTML = html; document.body.appendChild(d);
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); d.remove(); } });
    return d;
  }
  // tick people you chat with: a new group, or more people for this one
  function pickPeople(o) {
    var ex = o.exclude || {}, max = o.max || 49;
    var list = view.inbox.filter(function (t) { return !t.group && !t.self && t.status === 'active' && !t.blocked_by_me && t.other && !ex[t.other.id]; });
    if (!list.length) { toast(o.none || 'Start a chat with someone first. You can add people you already chat with.'); return; }
    var picked = {};
    var d = dlgEl('dm-grp', o.title, '<div class="cm-dlg-card"><h2>' + esc(o.title) + '</h2>' +
      (o.name ? '<label class="sr" for="dmGName">Group name</label><input id="dmGName" class="dm-find dm-gname" maxlength="64" autocomplete="off" placeholder="Group name">' : '') +
      '<label class="sr" for="dmGQ">Search people</label><input id="dmGQ" class="dm-find" type="search" autocomplete="off" placeholder="Search people you chat with">' +
      '<p class="dm-hint" id="dmGN">Pick people you chat with</p><div class="dm-fwdl dm-gl">' + list.map(function (t) {
        var p = t.other;
        return '<button class="dm-row" type="button" data-gp="' + p.id + '" aria-pressed="false" data-name="' + esc((nameOf(p) + ' ' + (p.username || '')).toLowerCase()) + '">' +
          '<span class="pp-av' + (isOnline(p.id) ? ' on' : '') + avc(p.id) + '" aria-hidden="true">' + initial(nameOf(p)) + '</span><span class="dm-mid"><b>' + esc(nameOf(p)) + '</b><small>' + (p.username ? '@' + esc(p.username) : '') + '</small></span>' +
          '<i class="dm-gck" aria-hidden="true">' + IC.check + '</i></button>';
      }).join('') + '</div><div class="cm-dlg-row"><button class="btn" data-gok disabled>' + esc(o.ok) + '</button><button class="mini" data-no>Cancel</button></div></div>');
    var nameEl = d.querySelector('#dmGName'), ok = d.querySelector('[data-gok]');
    var state = function () {
      var n = Object.keys(picked).length;
      d.querySelector('#dmGN').textContent = n ? n + ' picked' + (n >= max ? ' (that’s the most you can add)' : '') : 'Pick people you chat with';
      ok.disabled = !n || (nameEl && !nameEl.value.trim());
    };
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-no]')) { d.remove(); return; }
      var r = e.target.closest('[data-gp]');
      if (r) {
        var id = +r.getAttribute('data-gp');
        if (picked[id]) delete picked[id]; else if (Object.keys(picked).length < max) picked[id] = 1; else { toast(ERR.too_many); return; }
        r.setAttribute('aria-pressed', !!picked[id]); state(); return;
      }
      if (e.target.closest('[data-gok]') && !ok.disabled) {
        ok.disabled = true; ok.textContent = '…';
        o.done(nameEl ? nameEl.value.trim() : '', Object.keys(picked).map(Number)).then(function () { d.remove(); }, function (er) { toast(errText(er)); ok.textContent = o.ok; state(); });
      }
    });
    d.addEventListener('input', function (e) {
      if (e.target.id === 'dmGQ') { var q = String(e.target.value || '').trim().toLowerCase(); Array.prototype.forEach.call(d.querySelectorAll('[data-gp]'), function (b) { b.hidden = !!q && b.getAttribute('data-name').indexOf(q) === -1; }); }
      state();
    });
    (nameEl || d.querySelector('#dmGQ')).focus();
  }
  function newGroup() {
    pickPeople({ title: 'New group', name: true, ok: 'Create', done: function (name, ids) {
      return rpc('gr_create', { p_title: name, p_members: ids }).then(function (id) { view.search = null; loadInbox(); go({ t: +id }); toast('Group created.'); });
    } });
  }
  function addMembers() {
    var c = view.cur; if (!isGroup(c)) return;
    var ex = {}; members().forEach(function (p) { ex[p.id] = 1; });
    pickPeople({ title: 'Add members', ok: 'Add', exclude: ex, max: Math.max(0, 50 - members().length), none: 'Everyone you chat with is already here. Start a chat with someone to add them.', done: function (n, ids) {
      return rpc('gr_add', { p_thread: c.thread.id, p_members: ids }).then(function () { toast(ids.length > 1 ? 'Added ' + ids.length + ' people.' : 'Added.'); openChat(view.key, true); loadInbox(); });
    } });
  }
  function leaveGroup(t) {
    var n = +t.n || members().length, owner = t.role === 'owner';
    ask('Leave “' + (t.title || 'this group') + '”?', '<p class="sub">You stop getting its messages and it leaves your chat list. ' + (n <= 1 ? 'You’re the last one in it, so the group is deleted.' : (owner ? 'Someone else becomes the owner. ' : '') + 'Anyone in it can add you back.') + '</p>', 'Leave group', true).then(function (r) {
      if (!r) return;
      rpc('gr_leave', { p_thread: t.id }).then(function () {
        view.inbox = view.inbox.filter(function (x) { return x.id !== t.id; }); paintRows();
        if (view.cur && view.cur.thread && view.cur.thread.id === t.id) go(null, true);
        toast('You left the group.'); loadInbox(); if (window.IsatNav && IsatNav.refreshBadge) IsatNav.refreshBadge();
      }, function (e) { toast(errText(e)); });
    });
  }
  function groupInfo() {
    var c = view.cur; if (!isGroup(c)) return;
    var t = c.thread, mine = t.role === 'owner', ms = members(), on = onlineN();
    var d = dlgEl('dm-ginfo', 'Group info', '<div class="cm-dlg-card"><div class="dm-gtop">' + grAv(t) + '<span><h2>' + esc(t.title) + '</h2><small>' + nPeople(ms.length) + (on ? ', ' + on + ' online' : '') + '</small></span>' +
        (mine ? '<button class="mini" data-grename>Rename</button>' : '') + '</div>' +
      (ms.length < 50 ? '<button class="dm-row dm-gaddr" type="button" data-gadd><span class="pp-av grp c4" aria-hidden="true">' + IC.group + '</span><span class="dm-mid"><b>Add members</b><small>People you already chat with</small></span></button>' : '') +
      '<div class="dm-fwdl dm-gml">' + ms.map(function (p) {
        var me0 = +p.id === myId();
        return '<div class="dm-row"><a class="pp-av' + (isOnline(p.id) && !me0 ? ' on' : '') + avc(p.id) + '" href="' + profileUrl(p) + '" aria-hidden="true" tabindex="-1">' + initial(nameOf(p)) + '</a>' +
          '<a class="dm-mid" href="' + profileUrl(p) + '"><b>' + esc(nameOf(p)) + (me0 ? ' <em>(you)</em>' : '') + '</b><small>' + (p.role === 'owner' ? '<span class="dm-own">owner</span> · ' : '') +
          (me0 ? 'online' : isOnline(p.id) ? '<span class="dm-online">online</span>' : esc(seenLabel(p.id) || (p.username ? '@' + p.username : ''))) + '</small></a>' +
          (mine && !me0 ? '<button class="cm-link danger" type="button" data-grm="' + p.id + '">Remove</button>' : '') + '</div>';
      }).join('') + '</div>' +
      (v6() ? '<div class="dm-gwk"><h3>🏆 This week’s challenges</h3><div id="dmGWeek"><p class="dm-gweek-empty">Loading…</p></div></div>' : '') +
      '<div class="cm-dlg-row"><button class="mini danger" data-gleave>Leave group</button><button class="mini" data-no>Close</button></div></div>');
    loadSeen(chatIds(c));
    if (v6()) rpc('gc_week', { p_thread: t.id }).then(function (w) { var box = d.querySelector('#dmGWeek'); if (box) box.innerHTML = gcWeekHTML(w); }, function () { var box = d.querySelector('#dmGWeek'); if (box) box.parentNode.remove(); });
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-no]')) { d.remove(); return; }
      if (e.target.closest('[data-gadd]')) { d.remove(); addMembers(); return; }
      if (e.target.closest('[data-gleave]')) { d.remove(); leaveGroup(t); return; }
      if (e.target.closest('[data-grename]')) {
        d.remove();
        ask('Rename the group', '<label class="sr" for="dmGRn">Group name</label><textarea id="dmGRn" class="dm-gname" rows="1" maxlength="64">' + esc(t.title) + '</textarea>', 'Save').then(function (r) {
          var v = r && r.text.replace(/\s+/g, ' ').trim(); if (!v || v === t.title) return;
          rpc('gr_rename', { p_thread: t.id, p_title: v }).then(function () { t.title = v; paintHead(); setTitle(); openChat(view.key, true); loadInbox(); }, function (er) { toast(errText(er)); });
        });
        return;
      }
      var rm = e.target.closest('[data-grm]');
      if (rm) {
        var p = person(+rm.getAttribute('data-grm')); d.remove();
        ask('Remove ' + nameOf(p) + '?', '<p class="sub">They stop getting this group’s messages. You can add them back later.</p>', 'Remove', true).then(function (r) {
          if (r) rpc('gr_remove', { p_thread: t.id, p_who: +p.id }).then(function () { toast('Removed.'); openChat(view.key, true); loadInbox(); }, function (er) { toast(errText(er)); });
        });
      }
    });
    var f = d.querySelector('[data-no]'); if (f && !narrow()) f.focus();
  }

  function newChallenge() {
    var c = view.cur; if (!isGroup(c) || !c.thread) return;
    var pick = { fmt: 'mixed', n: 10 };
    var opt = function (attr, v, label, sub, on) { return '<button type="button" class="gc-opt' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" ' + attr + '="' + v + '"><b>' + label + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</button>'; };
    var d = dlgEl('dm-gcnew', 'Challenge the group', '<div class="cm-dlg-card"><h2>Challenge the group</h2><p class="sub">Everyone gets the same questions and 24 hours to play. Fewer mistakes wins; time breaks a tie.</p>' +
      '<p class="gc-lbl">Subject</p><div class="gc-opts" role="radiogroup" aria-label="Subject">' + opt('data-gcf', 'mixed', 'Mixed', 'half and half', true) + opt('data-gcf', 'rw', 'Reading and Writing', '', false) + opt('data-gcf', 'math', 'Math', '', false) + '</div>' +
      '<p class="gc-lbl">Questions</p><div class="gc-opts two" role="radiogroup" aria-label="Questions">' + opt('data-gcn', '5', '5 questions', 'about 5 minutes', false) + opt('data-gcn', '10', '10 questions', 'about 10 minutes', true) + '</div>' +
      '<div class="cm-dlg-row"><button class="btn" type="button" data-gcgo>Send challenge</button><button class="mini" type="button" data-no>Cancel</button></div></div>');
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-no]')) { d.remove(); return; }
      var o = e.target.closest('[data-gcf],[data-gcn]');
      if (o) {
        var attr = o.hasAttribute('data-gcf') ? 'data-gcf' : 'data-gcn';
        if (attr === 'data-gcf') pick.fmt = o.getAttribute(attr); else pick.n = +o.getAttribute(attr);
        Array.prototype.forEach.call(d.querySelectorAll('[' + attr + ']'), function (x) { x.classList.toggle('on', x === o); x.setAttribute('aria-checked', x === o); });
        return;
      }
      var go = e.target.closest('[data-gcgo]');
      if (go && !go.disabled) {
        go.disabled = true; go.textContent = 'Sending…';
        rpc('gc_create', { p_thread: c.thread.id, p_fmt: pick.fmt, p_n: pick.n }).then(function () {
          d.remove(); if (view.cur === c) openChat(view.key, true); loadInbox();
        }, function (er) { go.disabled = false; go.textContent = 'Send challenge'; toast(errText(er)); });
      }
    });
    var f = d.querySelector('[data-gcgo]'); if (f && !narrow()) f.focus();
  }
  function gcWeekHTML(w) {
    if (!w || !(w.top || []).length) return '<p class="dm-gweek-empty">No challenges finished this week yet. Start one from the 📎 menu: same questions for everyone, 24 hours to play.</p>';
    return '<ol class="dm-gweek">' + w.top.slice(0, 10).map(function (r, i) {
      return '<li' + (r.me ? ' class="you"' : '') + '><b>' + (i === 0 && r.wins ? '🏆' : i + 1) + '</b><span>' + esc(r.me ? 'You' : r.name || 'Member') + '</span><em>' + (r.wins ? r.wins + (r.wins === 1 ? ' win' : ' wins') + ' · ' : '') + r.played + ' played · ' + r.pts + ' pts</em></li>';
    }).join('') + '</ol>';
  }
  // ---- friend streaks (supabase/phase2.sql fs_*): a flame next to the name in the list and the chat header
  view.fs = {}; var fsAt = 0, fsBusy = false;
  function fsOf(id) { return id ? view.fs[+id] || null : null; }
  function loadFs(force) {
    if (fsBusy || (!force && Date.now() - fsAt < 60000)) return;
    fsBusy = true;
    rpc('fs_list').then(function (l) {
      fsBusy = false; fsAt = Date.now(); var m = {};
      (l || []).forEach(function (x) { if (x && x.with) m[+x.with] = x; });
      var was = JSON.stringify(view.fs); view.fs = m;
      if (JSON.stringify(m) !== was) { if (view.search == null) paintRows(); if (view.cur) { paintHead(); paintMsgs(); } }
    }, function () { fsBusy = false; fsAt = Date.now(); });
  }
  function flame(id) {
    var f = fsOf(id); if (!f || f.status !== 'on' || !f.streak) return '';
    return '<i class="dm-flame' + (f.risk ? ' risk' : '') + '" title="Friend streak: ' + f.streak + (f.streak === 1 ? ' day' : ' days') + (f.risk ? '. Play today to keep it.' : '') + '">🔥' + f.streak + '</i>';
  }
  function fsAsk() {
    var c = view.cur, o = (c && c.other) || {}; if (!o.id || isGroup(c) || isSelf(c)) return;
    rpc('fs_ask', { p_with: +o.id }).then(function (st) {
      if (st) view.fs[+o.id] = st;
      if (st && st.status === 'on') toast('Friend streak on with ' + firstOf(o) + '! 🔥');
      else { toast('Invite sent. The streak starts when ' + firstOf(o) + ' accepts.'); if (c.thread) notify(c.thread.id); }
      paintHead(); paintRows(); openChat(view.key, true);
    }, function (e) { toast(errText(e)); });
  }
  function fsAnswer(yes, btn) {
    var c = view.cur, o = (c && c.other) || {}; if (!o.id) return;
    if (btn) btn.disabled = true;
    rpc('fs_reply', { p_with: +o.id, p_yes: !!yes }).then(function (st) {
      if (st) view.fs[+o.id] = st; if (!yes) delete view.fs[+o.id];
      toast(yes ? 'Friend streak on with ' + firstOf(o) + '! Play on the same day to grow it. 🔥' : 'Okay. You can start one later from the chat menu.');
      paintHead(); paintRows(); openChat(view.key, true);
    }, function (e) { if (btn) btn.disabled = false; toast(errText(e)); });
  }
  function fsStop() {
    var c = view.cur, o = (c && c.other) || {}, f = fsOf(o.id); if (!f) return;
    ask('Stop your friend streak with ' + firstOf(o) + '?', '<p class="sub">' + (f.streak ? 'Your ' + f.streak + '-day streak ends and can’t be brought back.' : 'You can start a new one later.') + '</p>', 'Stop streak', true).then(function (r) {
      if (!r) return;
      rpc('fs_stop', { p_with: +o.id }).then(function () { delete view.fs[+o.id]; toast('Friend streak stopped.'); paintHead(); paintRows(); paintMsgs(); }, function (e) { toast(errText(e)); });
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
    if (q) list = list.filter(function (t) { var o = t.other || {}; return (rowName(t) + ' ' + (t.self || t.group ? '' : o.username || '') + ' ' + (t.preview || '')).toLowerCase().indexOf(q) !== -1; });
    var curId = view.cur && view.cur.thread && view.cur.thread.id, typing = view.typingIn || {};
    var rows = list.map(function (t) {
      var o = t.other || {}, n = +t.unread_n || 0, g = !!t.group;
      var dr = getDraft(dk('t' + t.id));
      var tick = t.last_mine && !t.self && !t.last_sys && t.status === 'active' && t.last_at ? (t.their_read && Date.parse(t.their_read) >= Date.parse(t.last_at) ? '<i class="dm-tick seen" title="Seen">' + TK.two + '</i>' : '<i class="dm-tick" title="Sent">' + TK.one + '</i>') : '';
      var badge = n ? '<i class="dm-badge' + (t.muted ? ' mute' : '') + '" aria-label="' + n + ' unread">' + (n > 999 ? '999+' : n) + '</i>' : t.unread ? '<i class="dm-badge dot' + (t.muted ? ' mute' : '') + '" aria-label="unread"></i>' : '';
      return '<a class="dm-row' + (t.unread ? ' unread' : '') + (t.muted ? ' muted' : '') + (t.id === curId ? ' on' : '') + '" href="messages.html?t=' + t.id + '" data-open="' + t.id + '" data-other="' + (t.self || g ? '' : o.id || '') + '">' +
        (t.self ? savedAv() : g ? grAv(t) : '<span class="pp-av' + (isOnline(o.id) ? ' on' : '') + avc(o.id) + '" aria-hidden="true">' + initial(nameOf(o)) + '</span>') + '<span class="dm-mid"><b>' + (g ? '<i class="dm-gi" aria-hidden="true">' + IC.group + '</i>' : '') + esc(rowName(t)) + (g || t.self ? '' : flame(o.id)) +
          (t.pinned ? '<i class="dm-ic" title="Pinned">' + IC.pin + '</i>' : '') + (t.muted ? '<i class="dm-ic" title="Muted">' + IC.mute + '</i>' : '') + '</b>' +
        '<small>' + ((typing[t.id] || 0) > Date.now() ? '<span class="dm-typing">typing' + DOTS + '</span>' : dr && t.id !== curId ? '<em class="dm-draft">Draft:</em> ' + esc(plain(dr, 60)) : (t.outgoing ? 'Request sent · ' : t.status === 'declined' ? 'Not accepted · ' : '') + (t.last_mine && !t.self && !t.last_sys ? 'You: ' : g && t.last_name && !t.last_sys ? esc(t.last_name) + ': ' : '') + esc(bare(g && t.last_sys && t.last_mine ? youFirst(t.preview) : t.preview || ''))) + '</small></span>' +
        '<span class="dm-when"><span class="dm-wt">' + tick + (t.last_at ? short(t.last_at) : '') + '</span>' + badge + '</span></a>';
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
      (t.unread ? '<button data-rowcm="read" data-t="' + id + '">Mark as read</button>' : v5() ? '<button data-rowcm="unread" data-t="' + id + '">Mark as unread</button>' : '') +
      (t.group ? '<button data-rowcm="leave" data-t="' + id + '" class="danger">Leave group</button>' : '<button data-rowcm="hide" data-t="' + id + '" class="danger">Delete chat</button>'), 'row');
  }
  function sortInbox() { view.inbox.sort(function (a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || Date.parse(b.last_at || 0) - Date.parse(a.last_at || 0); }); }
  function rowAct(what, id) {
    var t = view.inbox.filter(function (x) { return x.id === id; })[0]; if (!t) return;
    if (what === 'leave') { leaveGroup(t); return; }
    if (what === 'hide') {
      ask('Delete this chat?', '<p class="sub">It disappears from your list, with its messages. ' + esc(firstOf(t.other)) + ' still has their copy. If they write again, the chat comes back.</p>', 'Delete chat', true).then(function (r) {
        if (!r) return;
        view.inbox = view.inbox.filter(function (x) { return x !== t; }); paintRows();
        if (view.cur && view.cur.thread && view.cur.thread.id === id) go(null, true);
        rpc('dm_pref', { p_thread: id, p_pin: null, p_mute: null, p_hide: true }).then(null, function (e) { toast(errText(e)); loadInbox(); });
      });
      return;
    }
    if (what === 'unread') {
      t.unread = true; t.marked = true; paintRows();
      if (view.cur && view.cur.thread && view.cur.thread.id === id) go(null, true);
      rpc('dm_mark_unread', { p_thread: id }).then(function () { if (window.IsatNav && IsatNav.refreshBadge) IsatNav.refreshBadge(); }, function (e) { toast(errText(e)); loadInbox(); });
      return;
    }
    if (what === 'read') {
      t.unread = false; t.unread_n = 0; t.marked = false; paintRows();
      rpc('dm_chat', { p_thread: id, p_with: null, p_from: null }).then(function (c) { putChat(c); if (window.IsatNav && IsatNav.refreshBadge) IsatNav.refreshBadge(); }, function (e) { toast(errText(e)); loadInbox(); });
      return;
    }
    var pin = what === 'pin', on = pin ? !t.pinned : !t.muted;
    if (pin) t.pinned = on; else t.muted = on;
    sortInbox(); paintRows(); if (view.cur && view.cur.thread && view.cur.thread.id === id) { view.cur.thread.pinned = t.pinned; view.cur.thread.muted = t.muted; paintHead(); }
    rpc(t.group ? 'gr_pref' : 'dm_pref', t.group ? { p_thread: id, p_pin: pin ? on : null, p_mute: pin ? null : on, p_clear: null } : { p_thread: id, p_pin: pin ? on : null, p_mute: pin ? null : on, p_hide: null }).then(function () {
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
      var ql = q.trim().toLowerCase(), sv = v5() && (!ql || 'saved messages'.indexOf(ql) === 0) ? '<a class="dm-row" href="messages.html?to=' + mine + '" data-to="' + mine + '">' + savedAv() + '<span class="dm-mid"><b>Saved Messages</b><small>Notes and things you keep</small></span></a>' : '';
      var ng = v6() && !ql ? '<button class="dm-row" type="button" data-newgroup><span class="pp-av grp c4" aria-hidden="true">' + IC.group + '</span><span class="dm-mid"><b>New group</b><small>Chat with several people at once</small></span></button>' : '';
      box.innerHTML = ng + sv + (list.length ? '<p class="dm-hint">' + (q ? 'Members' : 'Recently active') + '</p>' + list.map(function (p) {
        return '<a class="dm-row" href="messages.html?to=' + p.id + '" data-to="' + p.id + '"><span class="pp-av' + avc(p.id) + '" aria-hidden="true">' + initial(nameOf(p)) + '</span>' +
          '<span class="dm-mid"><b>' + esc(nameOf(p)) + '</b><small>' + (p.username ? '@' + esc(p.username) : '') + '</small></span></a>';
      }).join('') : sv ? '' : '<p class="empty">No member found.</p>');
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
          alertNew(t.group ? t.title : nameOf(t.other), (t.group && t.last_name && !t.last_sys ? t.last_name + ': ' : '') + (t.preview || 'New message'), 'messages.html?t=' + t.id);
      });
      view.inbox = list || [];
      if (view.inbox.length && 'unread_n' in view.inbox[0]) view.v5 = true;
      cache().inbox = view.inbox; saveCache();
      setTimeout(function () { prefetch(view.inbox); }, 600);
      if (v6() && view.inbox.some(function (t) { return !t.group && !t.self; })) loadFs();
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
    var paths = els.map(function (i) { return i.getAttribute('data-path'); }).concat(Array.prototype.map.call((root || document).querySelectorAll('.dm-voice[data-voice]'), function (v) { return v.getAttribute('data-voice'); }));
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
    var c = view.cur, tg = me().tg_id;
    if (!c || !tg) return Promise.resolve();
    return ensureThread().then(function (t) {
      if (!t) return;
      var ta = $('#dmText'), caption = ta ? ta.value.trim() : '';
      var p = addPending({ body: caption, local: null, up: true });
      if (ta) { clearTimeout(draftT); ta.value = ''; grow(ta); setDraft(draftKey(), ''); micState(); }
      return shrink(file).then(function (blob) {
        if (p.cancelled) throw new Error('cancelled');
        p.local = URL.createObjectURL(blob); paintMsgs(true);
        var path = t.id + '/' + tg + '/' + rid() + (blob.type === 'image/webp' ? '.webp' : '.jpg'); p.ipath = p.uppath = path;
        return upload(path, blob, p).then(function () {
          if (p.cancelled) throw new Error('cancelled');
          p.up = false; urls[path] = { u: p.local, exp: Date.now() + 864e5 };
          return post(p, { p_image: path });
        });
      }).catch(function (e) {
        var m = String((e && (e.message || e.error)) || '');
        mediaFail(p, e, /not_an_image/.test(m) ? 'That file isn’t an image the browser can open.' : /too_big/.test(m) ? 'That image is too large. Try a screenshot.' : errText(e));
      });
    });
  }

  /* ------------------------------------------------------------------ one chat */
  function bannerHTML(c) {
    var t = c.thread, o = nameOf(c.other), w = c.why_not, first = esc(firstOf(c.other));
    if (isSelf(c)) return '';
    if (isGroup(c)) return w === 'banned' ? '<div class="dm-banner">A moderator paused your account, so you can’t send messages.</div>' : '';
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
    var txt = snippet(r, 90);
    return '<button class="dm-quote" type="button" data-jump="' + r.id + '"><b>' + esc(who) + '</b><span>' + esc(txt) + '</span></button>';
  }
  // ---- group challenges (supabase/phase2.sql gc_*): the card is stored on the message and updated as people finish
  var FMT = { rw: 'Reading and Writing', math: 'Math', mixed: 'Mixed' };
  function gcLeft(iso) { var ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return 'Ending'; var m = Math.max(1, Math.round(ms / 60000)), h = Math.floor(m / 60); return (h ? h + 'h ' + (m % 60) + 'm' : m + 'm') + ' left'; }
  function gcCardHTML(k) {
    var res = k.res || [], you = myId(), closed = !!k.closed || Date.parse(k.ends) <= Date.now(), played = +k.played || 0;
    var mine = res.filter(function (r) { return +r.id === you; })[0], top = res.slice(0, 5);
    if (mine && top.indexOf(mine) === -1) top.push(mine);
    var rows = top.map(function (r) {
      var i = res.indexOf(r);
      return '<li' + (+r.id === you ? ' class="you"' : '') + '><b>' + (closed && i === 0 ? '🏆' : i + 1) + '</b><span>' + esc(+r.id === you ? 'You' : r.name || 'Member') + '</span><em>' + r.ok + '/' + k.n + (r.ms != null ? ' · ' + dur(r.ms / 1000) : '') + '</em></li>';
    }).join('');
    if (!mine && !closed && played && res.length >= played) rows += '<li class="you none"><b>·</b><span>You</span><em>not played</em></li>';
    return '<a class="dm-card dm-gc' + (closed ? ' over' : '') + '" href="today.html?c=' + (+k.id) + '">' +
      '<small>🏆 Challenge · ' + (FMT[k.fmt] || '') + ' · ' + k.n + ' questions</small>' +
      '<span class="gc-st">' + (closed ? (played ? 'Finished' : 'Ended. Nobody played') : gcLeft(k.ends)) + (played ? ' · ' + played + ' played' : '') + '</span>' +
      (rows ? '<ol class="gc-res">' + rows + '</ol>' : '') + (played > top.length ? '<span class="gc-more">and ' + (played - top.length) + ' more</span>' : '') +
      (!played && !closed ? '<span>Same ' + k.n + ' questions for everyone. 24 hours to play.</span>' : '') +
      '<b>' + (closed ? 'See results' : mine ? 'See the board' : 'Play') + ' →</b></a>';
  }
  // ---- friend streaks: the invite card in a 1:1 chat
  function fsCardHTML(k, m) {
    var mine = +k.by === myId(), o = (view.cur && view.cur.other) || {}, fs = fsOf(o.id), them = esc(firstOf(o));
    var head = '<small>🔥 Friend streak</small>', body, foot = '';
    if (k.status === 'asked') {
      body = mine ? 'You invited ' + them + ' to a friend streak. It starts when they accept.' : them + ' wants to start a friend streak with you. Play on the same day and it grows.';
      if (!mine) foot = '<span class="fs-acts"><button class="btn" type="button" data-fs="yes">Accept</button><button class="mini" type="button" data-fs="no">Not now</button></span>';
    } else if (k.status === 'on') {
      body = fs && fs.status === 'on' && fs.streak ? '<b class="fs-n">' + fs.streak + '</b> day' + (fs.streak === 1 ? '' : 's') + ' together' + (fs.done ? ' · both played today' : fs.risk ? ' · play today to keep it' : '') : 'Streak on! It grows on days you both play: Today’s 10, a battle, 10 Practice questions or a mock.';
    } else if (k.status === 'ended') body = 'This friend streak ended' + (+k.days ? ' after ' + (+k.days) + (+k.days === 1 ? ' day.' : ' days.') : '.') + ' Start a new one from the chat menu.';
    else body = mine ? them + ' didn’t start the streak.' : 'Not started.';
    return '<div class="dm-card dm-fsc' + (k.status === 'on' ? ' on' : k.status === 'off' || k.status === 'ended' ? ' off' : '') + '">' + head + '<span>' + body + '</span>' + foot + '</div>';
  }
  function cardHTML(k, m) {
    if (!k) return '';
    if (k.kind === 'gc') return gcCardHTML(k);
    if (k.kind === 'fs') return fsCardHTML(k, m);
    var D = { E: 'Easy', M: 'Medium', H: 'Hard' };
    return '<a class="dm-card" href="practice.html?sec=' + encodeURIComponent(k.sec) + '&q=' + encodeURIComponent(k.id) + '">' +
      '<small>Practice · ' + (k.sec === 'rw' ? 'Reading & Writing' : 'Math') + (k.d ? ' · ' + D[k.d] : '') + (k.n ? ' · #' + k.n : '') + '</small>' +
      (k.sk ? '<em>' + esc(k.sk) + '</em>' : '') + '<span>' + esc(k.text || '') + '</span><b>Open question →</b></a>';
  }
  function joined(a, b) { return !!(a && b && !a.sys && !b.sys && a.mine === b.mine && (a.mine || a.sender == null || b.sender == null || +a.sender === +b.sender) && dayKey(a.at) === dayKey(b.at) && Math.abs(Date.parse(b.at) - Date.parse(a.at)) < 5 * 60000); }
  function tickHTML(m, seenAt) {
    if (!m.mine) return '';
    if (m.failed) return ' · <b class="dm-fail">Not sent</b>';
    if (m.pending) return '<i class="dm-tick" title="Sending">' + TK.clock + '</i>';
    if (isSelf()) return '';
    if (m.read_at || (seenAt ? Date.parse(seenAt) : 0) >= Date.parse(m.at)) return '<i class="dm-tick seen" title="' + esc(m.read_at ? 'Seen ' + seenWhen(m.read_at) : 'Seen') + '">' + TK.two + '</i>';
    return '<i class="dm-tick" title="Sent">' + TK.one + '</i>';
  }
  function fwdHTML(m) {
    var f = m.fwd || {}, n = esc(f.name || 'Member');
    return '<div class="dm-fwdh">Forwarded from ' + (+f.id ? '<a href="user.html?id=' + (+f.id) + '">' + n + '</a>' : '<b>' + n + '</b>') + '</div>';
  }
  function msgHTML(m, prev, next, seenAt, otherFirst) {
    var cont = joined(prev, m), tail = !joined(m, next), grp = isGroup() && !m.mine, who = grp ? person(m.sender) : null;
    var meta = '<span class="dm-meta" title="' + esc(fullDate(m.at)) + '">' + (m.edited ? 'edited · ' : '') + hm(new Date(m.at)) + tickHTML(m, seenAt) + '</span>';
    var quote = quoteHTML(m.reply, m.reply ? (m.reply.mine ? 'You' : isGroup() ? whoFirst(m.reply.sender) : otherFirst) : ''), fw = m.fwd && !m.deleted ? fwdHTML(m) : '';
    var inner, kind = '';
    if (m.deleted) inner = '<span class="dm-del">Message deleted</span>' + meta;
    else if (m.sticker) {
      kind = ' stk';
      inner = fw + quote + '<img class="dm-stk" alt="Sticker: ' + esc(stkName(m.sticker)) + '" src="img/stickers/' + esc(m.sticker) + '.svg" draggable="false">' + meta;
    } else {
      var photo = !!m.image || m.local !== undefined;
      var img = m.image ? '<img class="dm-img" alt="Photo" data-path="' + esc(m.image) + '"' + (urls[m.image] ? ' src="' + esc(urls[m.image].u) + '"' : '') + '>'
        : m.local !== undefined ? (m.local ? '<img class="dm-img" alt="Photo" src="' + esc(m.local) + '">' : '<span class="dm-img loading">Getting the photo ready…</span>') : '';
      if (photo && m.up) img = '<span class="dm-upw">' + img + upHTML(m) + '</span>';
      var media = m.voice || m.voiceLocal ? voiceHTML(m) : m.file ? fileHTML(m) : '';
      inner = fw + quote + img + media + cardHTML(m.card, m) + (m.body ? '<div class="dm-text">' + rich(m.body) + '</div>' + lpHTML(m) : '') + meta;
      if (photo && !m.body && !m.reply && !fw) kind = ' photo';
      else if (media) kind = m.file ? ' fbub' : ' vbub';
      else if (!photo && !m.card && !m.reply && !fw && bigEmoji(m.body)) kind = ' big';
    }
    if (grp && !cont && kind !== ' stk' && kind !== ' big') { inner = '<b class="dm-from' + avc(m.sender) + '">' + esc(nameOf(who)) + '</b>' + inner; if (kind === ' photo') kind = ''; }
    var gav = grp && tail ? '<a class="dm-gav pp-av' + avc(m.sender) + '" href="' + (who ? profileUrl(who) : 'user.html?id=' + (+m.sender)) + '" aria-label="' + esc(nameOf(who)) + '">' + initial(nameOf(who)) + '</a>' : '';
    var rx = (m.reacts || []).length ? '<div class="dm-rxs">' + m.reacts.map(function (r) {
      return '<button class="dm-rx' + (r.mine ? ' mine' : '') + '" data-rx="' + esc(r.e) + '" data-id="' + m.id + '" aria-label="' + esc(r.e) + ' ' + r.n + (r.mine ? ', yours' : '') + '">' + r.e + (r.n > 1 ? ' ' + r.n : '') + '</button>';
    }).join('') + '</div>' : '';
    return '<div class="dm-msg' + (m.mine ? ' mine' : '') + (cont ? ' cont' : '') + (tail ? ' tail' : '') + (m.pending ? ' pending' : '') + (m.failed ? ' failed' : '') + (m.deleted ? ' deleted' : '') + '" id="m' + m.id + '" data-id="' + m.id + '"><i class="dm-swipe" aria-hidden="true">' + IC.reply + '</i><i class="dm-pick" aria-hidden="true">' + IC.check + '</i>' +
      gav + '<div class="dm-bub' + kind + '" tabindex="0">' + inner + '</div>' + rx +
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
      if (m.sys) { out.push({ k: 'm' + m.id, h: '<div class="dm-sys" id="m' + m.id + '">' + (m.sys.k === 'gc_end' && +m.sys.id ? '<a href="today.html?c=' + (+m.sys.id) + '">' + esc(sysText(m)) + '</a>' : '<span>' + esc(sysText(m)) + '</span>') + '</div>', m: m }); return; }
      out.push({ k: 'm' + (alias[m.id] || m.id), h: msgHTML(m, prev, list[i + 1], c.their_read, of), m: m });
    });
    return out;
  }
  function paintMsgs(toBottom) {
    var box = $('#dmMsgs'), c = view.cur; if (!box || !c) return;
    var atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80, oldH = box.scrollHeight, oldTop = box.scrollTop;
    var ck = chatKey(), fresh = box._ck !== ck;
    if (fresh) { box.innerHTML = ''; box._ck = ck; view.below = 0; }
    var anc = null;          // the message at the top of the view stays put when older ones are added above it
    if (!fresh && !atBottom) {
      var bt = box.getBoundingClientRect().top, rs = box.querySelectorAll('.dm-msg[data-id]');
      for (var ri = 0; ri < rs.length; ri++) { var rr = rs[ri].getBoundingClientRect(); if (rr.bottom > bt + 4) { anc = { id: rs[ri].id, off: rr.top - bt }; break; } }
    }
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
    var mem = fresh && !un && scrollMem[ck], memEl = mem && document.getElementById('m' + mem.id);
    if (un) box.scrollTop += un.getBoundingClientRect().top - box.getBoundingClientRect().top - 10;
    else if (memEl) box.scrollTop += memEl.getBoundingClientRect().top - box.getBoundingClientRect().top - mem.off;
    else if (toBottom === 'keep') box.scrollTop = oldTop + (box.scrollHeight - oldH);
    else if (toBottom || atBottom || fresh) box.scrollTop = box.scrollHeight;
    else {
      box.scrollTop = oldTop; view.below += incoming;
      var ae = anc && document.getElementById(anc.id); if (ae) box.scrollTop += ae.getBoundingClientRect().top - box.getBoundingClientRect().top - anc.off;
    }
    paintDown();
    view.pending.forEach(function (p) { if (p.up) paintProg(p); });
    if (vKey) { var vb = voiceBox(vKey); if (vb) voiceProg(vb, AU ? AU.currentTime : 0, vDur(vb)); }
    paintSel();
  }
  // ↓ button: shows when you've scrolled up, with the number of new messages below
  function paintDown() {
    var box = $('#dmMsgs'), b = $('#dmDown'); if (!box || !b) return;
    var far = box.scrollHeight - box.scrollTop - box.clientHeight > 240;
    if (!far) { view.below = 0; markSeen(); }
    b.hidden = !far; b.querySelector('b').textContent = view.below ? (view.below > 99 ? '99+' : view.below) : '';
  }
  function headHTML() {
    var c = view.cur, o = c.other || {}, t = c.thread, typing = view.typingTill > Date.now(), self = isSelf(c);
    if (isGroup(c)) {
      var tw = typing && view.typingWho ? whoFirst(view.typingWho) : '', n = members().length, on = onlineN();
      return (narrow() ? '<a class="dm-back" href="messages.html" data-back aria-label="Back to messages"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></a>' : '') +
        grAv(t) + '<button class="dm-who" type="button" data-ginfo aria-label="Group info: ' + esc(t.title) + '"><b>' + esc(t.title) + '</b><small>' +
          (netText() ? '<span class="dm-conn">' + esc(netText()) + '</span>' : tw ? '<span class="dm-typing">' + esc(tw) + ' is typing' + DOTS + '</span>' : nPeople(n) + (on ? ', <span class="dm-online">' + on + ' online</span>' : '')) + '</small></button>' +
        (t.pinned ? '<i class="dm-ic" title="Pinned">' + IC.pin + '</i>' : '') + (t.muted ? '<i class="dm-ic" title="Muted">' + IC.mute + '</i>' : '') +
        ((c.messages || []).length ? '<button class="icon-btn dm-hbtn" data-csearch aria-label="Search this chat">' + IC.search + '</button>' : '') +
        '<button class="icon-btn dm-more" data-chatmenu aria-label="Group options" aria-haspopup="menu">' + IC.more + '</button>';
    }
    return (narrow() ? '<a class="dm-back" href="messages.html" data-back aria-label="Back to messages"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></a>' : '') +
      (self ? savedAv() + '<span class="dm-who"><b>Saved Messages</b><small>' + (netText() ? '<span class="dm-conn">' + esc(netText()) + '</span>' : 'Only you can see this') + '</small></span>'
        : '<span class="pp-av' + (isOnline(o.id) ? ' on' : '') + avc(o.id) + '" aria-hidden="true">' + initial(nameOf(o)) + '</span><a class="dm-who" href="' + profileUrl(o) + '"><b>' + esc(nameOf(o)) + flame(o.id) + '</b>' +
          '<small>' + (netText() ? '<span class="dm-conn">' + esc(netText()) + '</span>' : typing ? '<span class="dm-typing">typing' + DOTS + '</span>' : isOnline(o.id) ? '<span class="dm-online">online</span>' : seenLabel(o.id) ? esc(seenLabel(o.id)) : o.username ? '@' + esc(o.username) : '') + '</small></a>') +
      (t && t.pinned ? '<i class="dm-ic" title="Pinned">' + IC.pin + '</i>' : '') + (t && t.muted ? '<i class="dm-ic" title="Muted">' + IC.mute + '</i>' : '') +
      ((c.messages || []).length ? '<button class="icon-btn dm-hbtn" data-csearch aria-label="Search this chat">' + IC.search + '</button>' : '') +
      (t ? '<button class="icon-btn dm-more" data-chatmenu aria-label="Chat options" aria-haspopup="menu">' + IC.more + '</button>' : '');
  }
  function headNow() { return view.sel ? selHTML() : view.cs ? csHTML() : headHTML(); }
  function headCls() { return 'dm-chead' + (view.sel ? ' selbar' : view.cs ? ' csbar' : ''); }
  function paintHead() { var h = $('#dmHead'); if (!h || !view.cur || (view.cs && h.querySelector('#dmCs'))) return; h.className = headCls(); h.innerHTML = headNow(); }
  function composeBar() {
    if (view.edit) return '<div class="dm-bar"><span><b>Editing</b> ' + esc(plain(view.edit.body, 80)) + '</span><button class="icon-btn" data-bar-close aria-label="Cancel editing">✕</button></div>';
    if (view.reply) return '<div class="dm-bar"><span><b>Replying to ' + esc(view.reply.mine ? 'yourself' : isGroup() ? whoFirst(view.reply.sender) : firstOf(view.cur.other)) + '</b> ' +
      esc(snippet(view.reply, 80)) + '</span><button class="icon-btn" data-bar-close aria-label="Cancel reply">✕</button></div>';
    return '';
  }
  function composeHTML() {
    var t = view.cur.thread, media = !!t || (isSelf() && v5());
    return '<div id="dmBar">' + composeBar() + '</div><form class="dm-send" id="dmSend">' +
      '<button class="icon-btn dm-attach" type="button" data-attach aria-label="' + (v5() ? 'Attach a photo or file' : 'Send a photo') + '"' + (media ? '' : ' disabled title="Photos and files work once the chat has started"') + '>' + IC.clip + '</button>' +
      '<input type="file" id="dmFile" accept="image/*" multiple hidden><input type="file" id="dmDoc" multiple hidden>' +
      '<div class="dm-recbar" id="dmRec" hidden><i class="dm-recdot" aria-hidden="true"></i><b id="dmRecT">0:00</b><span>Recording…</span><button type="button" class="cm-link" data-reccancel>Cancel</button></div>' +
      '<label class="sr" for="dmText">Message</label><textarea id="dmText" rows="1" maxlength="20000" enterkeyhint="' + (look().enter ? 'send' : 'enter') + '" placeholder="' + (t && t.incoming ? 'Reply to accept…' : 'Message… (math: $x^2$)') + '"></textarea>' +
      '<button class="icon-btn dm-emoji" type="button" data-emopanel aria-label="Emoji and stickers" aria-haspopup="true">' + IC.smile + '</button>' +
      '<button class="btn dm-go" type="submit" aria-label="Send">' + IC.send + '</button>' + (canVoice() ? micBtn() : '') + '</form>';
  }
  function paintBar() { var b = $('#dmBar'); if (b) b.innerHTML = composeBar(); }
  function paintChat() {   // full chat (first open of a chat)
    var pane = $('#dmPane'); if (!pane || !view.cur) return;
    pane.innerHTML = '<div class="dm-chat' + lookCls() + (isGroup() ? ' grp' : '') + '"><div class="' + headCls() + '" id="dmHead">' + headNow() + '</div><div id="dmPin"></div>' +
      '<div class="dm-mwrap"><div class="dm-msgs" id="dmMsgs" aria-live="polite"></div>' +
        '<button class="dm-down" id="dmDown" type="button" hidden aria-label="Jump to the newest message">' + IC.down + '<b></b></button></div>' +
      '<div id="dmBanner">' + bannerHTML(view.cur) + '</div>' +
      '<div id="dmCompose">' + (canSend() ? composeHTML() : '') + '</div></div>';
    paintMsgs(true); setTitle();
    var ta = $('#dmText');
    if (ta) { var d = getDraft(draftKey()); if (d) { ta.value = d; grow(ta); } if (!narrow()) ta.focus(); }
    paintPin(); micState();
  }
  function paintParts() {   // refresh without touching what the student is typing
    paintHead(); paintMsgs();
    var b = $('#dmBanner'); if (b) b.innerHTML = bannerHTML(view.cur);
    var comp = $('#dmCompose'), has = !!$('#dmSend');
    if (comp && has !== canSend()) comp.innerHTML = canSend() ? composeHTML() : '';
    var ta = $('#dmText'), t = view.cur.thread, at = $('[data-attach]');
    if (ta) ta.placeholder = t && t.incoming ? 'Reply to accept…' : 'Message… (math: $x^2$)';
    if (at && t) { at.disabled = false; at.removeAttribute('title'); }
    var sf = $('#dmSend'); if (sf && !$('[data-mic]') && canVoice()) { sf.insertAdjacentHTML('beforeend', micBtn()); micState(); }
    paintPin();
  }
  function grow(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; }
  // quiet: refresh in place (keeps loaded history, drafts, reply/edit). keep: same chat even if it only just got its id.
  function openChat(key, quiet, keep) {
    var same = !!(view.cur && (keep || (key.t && view.cur.thread && key.t === view.cur.thread.id) || (key.to && view.cur.other && key.to === view.cur.other.id)));
    saveScroll();
    if (!quiet || !same) {
      if (!same) { view.sel = null; view.cs = null; stopRec(false); view.from = null; view.more = false; view.reply = null; view.edit = null; keepWaiting(); view.pending = []; view.typingTill = 0; view.unreadFrom = undefined; view.jumpUnread = false; }
    }
    view.key = key;
    var pane = $('#dmPane'), my = ++seq, hit = !quiet && getChat(key), shown = false;
    if (hit && pane) {
      view.cur = JSON.parse(JSON.stringify(hit.c)); view.more = !!view.cur.more;
      var hm0 = view.cur.messages || []; view.from = hm0.length ? hm0[0].id : null;
      view.unreadFrom = unreadStart(view.cur);
      paintChat(); joinThread(view.cur.thread && view.cur.thread.id); loadSeen(chatIds(view.cur)); shown = true;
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
      if (c && c.v >= 5) view.v5 = true;
      var irow = c.thread && view.inbox.filter(function (x) { return x.id === c.thread.id; })[0];
      if (irow && (irow.unread || irow.unread_n || irow.marked)) { irow.unread = false; irow.unread_n = 0; irow.marked = false; if (view.search == null) paintRows(); }
      if (oldDraftKey && oldDraftKey !== draftKey() && same) { setDraft(draftKey(), getDraft(oldDraftKey)); setDraft(oldDraftKey, ''); }
      var msgs = c.messages || [];
      // a new message from them in the open chat: soft sound (or a notification if the page is in the background)
      if (quiet && same && prevLast) {
        var fresh = msgs.filter(function (m) { return !m.mine && !m.deleted && m.id > prevLast; });
        if (fresh.length && !(c.thread && c.thread.muted)) { var lm = fresh[fresh.length - 1]; alertNew(chatName(c), (isGroup(c) && !lm.sys ? whoFirst(lm.sender) + ': ' : '') + (snippet(lm, 100) || 'New message'), 'messages.html?t=' + c.thread.id, !document.hidden); }
      }
      if (msgs.length) view.from = msgs[0].id;
      view.more = !!c.more;
      if (c.thread) { view.key = { t: c.thread.id }; if (!/[?&]t=\d/.test(location.search)) try { history.replaceState(null, '', 'messages.html?t=' + c.thread.id); } catch (e) { } }
      setTitle();
      if (first) paintChat(); else paintParts();
      putChat(c);
      joinThread(c.thread && c.thread.id);
      if (!quiet || !same || Date.now() - seenC > 45000) { seenC = Date.now(); loadSeen(chatIds(c)); }
      if (c.thread && c.thread.unread) ping('read');
      if (window.IsatNav && IsatNav.refreshBadge && (!quiet || (c.thread && c.thread.unread))) IsatNav.refreshBadge();
    }, function (e) {
      if (quiet && same && isGroup() && /not_found/.test(String(e && e.message))) { toast('You’re no longer in this group.'); go(null, true); loadInbox(); return; }
      if (pane && !quiet && !shown) pane.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>';
    });
  }
  // while a chat that isn't saved yet loads: its header (name from the chat list) and grey bubbles, never a bare "Loading…"
  function skeletonHTML(key) {
    var t = key.t ? view.inbox.filter(function (x) { return x.id === key.t; })[0] : null, o = (t && t.other) || {}, self = (t && t.self) || (key.to && +key.to === myId());
    return '<div class="dm-chat' + lookCls() + '"><div class="dm-chead">' + (narrow() ? '<a class="dm-back" href="messages.html" data-back aria-label="Back to messages"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></a>' : '') +
      (self ? savedAv() + '<span class="dm-who"><b>Saved Messages</b><small>&nbsp;</small></span></div>' : t && t.group ? grAv(t) + '<span class="dm-who"><b>' + esc(t.title) + '</b><small>' + nPeople(+t.n || 0) + '</small></span></div>' : '<span class="pp-av' + avc(o.id) + '" aria-hidden="true">' + initial(nameOf(o)) + '</span><span class="dm-who"><b>' + (o.name || o.username ? esc(nameOf(o)) : '&nbsp;') + '</b><small>&nbsp;</small></span></div>') +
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
      gthread: isGroup() ? view.cur.thread.id : null,
      reply: view.reply ? { id: view.reply.id, mine: view.reply.mine, sender: view.reply.sender, body: view.reply.body, image: !!view.reply.image, card: !!view.reply.card, voice: !!(view.reply.voice || view.reply.voiceLocal), sticker: !!view.reply.sticker, file: view.reply.file ? fileName(view.reply.file) : null } : null,
      replyId: view.reply ? view.reply.id : null };
    if ('local' in o) p.local = o.local;
    ['file', 'voiceLocal', 'voice_dur', 'vpath', 'sticker', 'up'].forEach(function (k) { if (k in o) p[k] = o[k]; });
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
    list.reduce(function (pr, p) { return pr.then(function () { p.wait = false; return post(p, p.args || {}); }); }, Promise.resolve());
  }
  function post(p, extra) {
    var c = view.cur, five = v5(), grp = p.gthread || (isGroup(c) && c.thread.id) || null;
    var args = grp ? { p_thread: grp } : { p_to: p.to || c.other.id };
    args.p_body = p.body; args.p_reply = p.replyId && /^\d+$/.test(String(p.replyId)) ? +p.replyId : null; args.p_image = null; args.p_card = null;
    if (five || grp) { args.p_voice = null; args.p_voice_dur = null; args.p_file = null; args.p_sticker = null; args.p_fwd = null; }
    for (var k in extra) args[k] = extra[k];
    if (!five && !grp) ['p_voice', 'p_voice_dur', 'p_file', 'p_sticker', 'p_fwd'].forEach(function (x) { delete args[x]; });
    p.args = args;
    if (navigator.onLine === false) { waitPending(p); return Promise.resolve(); }
    return rpc(grp ? 'gr_send' : five ? 'dm_send5' : 'dm_post', args).then(function (r) {
      if (!grp) notify(r.thread);
      p.sentId = r.id; alias[r.id] = p.id; outbox = outbox.filter(function (x) { return x !== p; });
      var cur = view.cur;
      if (cur && cur.thread && +cur.thread.id === +r.thread) {
        // the tick shows at once: the bubble becomes a sent message without waiting for the chat to reload
        var list = cur.messages || (cur.messages = []);
        if (!list.some(function (m) { return +m.id === +r.id; })) list.push({ id: r.id, mine: true, sender: myId(), at: p.at, body: p.body, deleted: false, edited: false, image: args.p_image || null, card: args.p_card || null, voice: args.p_voice || null, voice_dur: args.p_voice_dur || null, file: args.p_file || null, sticker: args.p_sticker || null, reply: p.reply, reacts: [] });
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
      var old = m.body; m.body = txt; m.edited = true; ta.value = ''; grow(ta); paintMsgs(); micState();
      rpc('dm_edit', { p_msg: m.id, p_body: txt }).then(function () { openChat(view.key, true); loadInbox(); }, function (e) { m.body = old; paintMsgs(); toast(errText(e)); });
      return;
    }
    clearTimeout(draftT); ta.value = ''; grow(ta); lastTyping = 0; ping('stop'); setDraft(draftKey(), ''); micState();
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
    var tg = String(me().tg_id), del = !!r.deleted, rx = {}, reacts = r.reacts || {}, card = r.card || null, file = r.file || null, fwd = r.fwd || null, sys = r.sys || null;
    if (typeof sys === 'string') try { sys = JSON.parse(sys); } catch (e) { sys = null; }
    if (typeof reacts === 'string') try { reacts = JSON.parse(reacts); } catch (e) { reacts = {}; }
    if (typeof card === 'string') try { card = JSON.parse(card); } catch (e) { card = null; }
    if (typeof file === 'string') try { file = JSON.parse(file); } catch (e) { file = null; }
    if (typeof fwd === 'string') try { fwd = JSON.parse(fwd); } catch (e) { fwd = null; }
    Object.keys(reacts).forEach(function (k) { var e = reacts[k]; if (!rx[e]) rx[e] = { e: e, n: 0, mine: false }; rx[e].n++; if (String(k) === tg) rx[e].mine = true; });
    var q = r.reply_to ? findMsg(r.reply_to) : null;
    return { id: +r.id, mine: String(r.sender) === tg, sender: +r.sender, sys: sys, at: iso(r.created_at), body: del ? '' : r.body || '', deleted: del, edited: !!r.edited_at && !del,
      image: del ? null : r.image || null, card: del ? null : card, voice: del ? null : r.voice || null, voice_dur: r.voice_dur || null, file: del ? null : file, sticker: del ? null : r.sticker || null, fwd: del ? null : fwd,
      read_at: String(r.sender) === tg && r.read_at ? iso(r.read_at) : null,
      reply: r.reply_to ? (q ? { id: q.id, mine: q.mine, sender: q.sender, deleted: !!q.deleted, body: q.deleted ? '' : String(q.body || '').slice(0, 140), image: !!q.image && !q.deleted, card: !!q.card && !q.deleted, voice: !!q.voice && !q.deleted, sticker: !!q.sticker && !q.deleted, file: q.file && !q.deleted ? fileName(q.file) : null } : { id: +r.reply_to, mine: false, body: '…' }) : null,
      reacts: Object.keys(rx).map(function (e) { return rx[e]; }).sort(function (a, b) { return b.n - a.n; }) };
  }
  function applyRow(ev) {
    var r = ev && ev.new, kind = ev && ev.eventType; if (!r || !r.id || !r.thread || (kind !== 'INSERT' && kind !== 'UPDATE')) return false;
    var c = view.cur, open = !!(c && c.thread && +c.thread.id === +r.thread), mine = String(r.sender) === String(me().tg_id);
    var t = view.inbox.filter(function (x) { return +x.id === +r.thread; })[0];
    if (kind === 'INSERT' && t) {
      t.last_at = iso(r.created_at); t.last_mine = mine;
      var rm0 = rowMsg(r), pp0 = person(r.sender); t.preview = snippet(rm0, 120);
      if (t.group) { t.last_sys = !!rm0.sys; t.last_name = mine || rm0.sys || !pp0 ? null : firstOf(pp0); }
      if (!mine && !(open && !document.hidden)) { t.unread = true; t.unread_n = (+t.unread_n || 0) + 1; }
      if (view.typingIn) view.typingIn[t.id] = 0;
      sortInbox(); if (view.search == null) paintRows();
    }
    if (kind === 'UPDATE' && mine && r.read_at && t) {      // they opened the chat: the ticks in the list turn to "seen"
      var ra = iso(r.read_at); if (!t.their_read || Date.parse(ra) > Date.parse(t.their_read)) { t.their_read = ra; if (view.search == null) paintRows(); }
    }
    if (!open) return !!t;
    var list = c.messages || (c.messages = []), have = null, nm = rowMsg(r);
    list.forEach(function (m) { if (+m.id === +r.id) have = m; });
    if (nm.card && nm.card.kind === 'fs') loadFs(true);
    if (have) { if (kind === 'UPDATE') ['body', 'deleted', 'edited', 'image', 'card', 'reacts', 'voice', 'voice_dur', 'file', 'sticker', 'fwd', 'read_at'].forEach(function (k) { have[k] = nm[k]; }); }
    else if (kind === 'INSERT') {
      if (mine && !alias[nm.id]) {
        var p = view.pending.filter(function (x) { return !x.sentId && x.body === nm.body && (x.sticker || null) === nm.sticker && (x.vpath || null) === nm.voice && (x.ipath || null) === nm.image && ((x.file && x.file.path) || null) === ((nm.file && nm.file.path) || null); })[0];
        if (p) { p.sentId = nm.id; alias[nm.id] = p.id; }
      }
      list.push(nm); list.sort(function (a, b) { return a.id - b.id; });
      if (!mine) {
        if (!isGroup(c) || +view.typingWho === +nm.sender) { view.typingTill = 0; paintHead(); }
        if (!(c.thread && c.thread.muted) && !nm.sys) alertNew(chatName(c), (isGroup(c) ? whoFirst(nm.sender) + ': ' : '') + (snippet(nm, 100) || 'New message'), 'messages.html?t=' + c.thread.id, !document.hidden);
      }
    } else return true;
    paintMsgs(); putChat(c);
    // a reply can accept a request: reload the chat's state right away, not after the usual pause
    return !(kind === 'INSERT' && (nm.sys || (!mine && (c.why_not || (c.thread && (c.thread.outgoing || c.thread.incoming))))));
  }
  function joinThread(id) {
    id = id || null;
    if (id === roomId) return;
    roomId = id;
    client().then(function (sb) {
      if (room) { try { sb.removeChannel(room); } catch (e) { } room = null; }
      if (!id || id !== roomId) return;
      var ch = room = sb.channel('dmt-' + id, { config: { broadcast: { self: false }, presence: { key: String(me().tg_id) } } }).on('broadcast', { event: 'ping' }, function (ev) {
        var p = ev && ev.payload || {}; if (p.from === me().tg_id) return;
        if (p.kind === 'pin') openChat(view.key, true);
        if (p.kind === 'typing') { view.typingTill = Date.now() + 4500; view.typingWho = p.from; paintHead(); setTimeout(paintHead, 4700); }
        if (p.kind === 'stop') { view.typingTill = 0; paintHead(); }
        if (p.kind === 'read' && view.cur) {
          var gm = members().filter(function (x) { return +x.id === +p.from; })[0]; if (gm) gm.read = new Date().toISOString();
          var lm = allMsgs().filter(function (m) { return m.mine && !m.pending; }).pop();
          view.cur.their_read = new Date(Math.max(Date.now(), lm ? Date.parse(lm.at) + 1 : 0)).toISOString(); paintMsgs();
        }
      }).on('presence', { event: 'sync' }, function () { presenceSync(ch); }).subscribe(function (status) {
        if (status !== 'SUBSCRIBED' || room !== ch) return;
        if (SET.online === true && ch.track) try { ch.track({ at: Date.now() }); } catch (e) { }       // instant "online" for the other person
        if (queued) { ping(queued); queued = null; }
      });
    }, function () { });
  }
  var presT = 0;
  function presenceSync(ch) {      // they have this chat open right now: "online" at once, without waiting for the heartbeat
    var st = ch && ch === room && ch.presenceState ? ch.presenceState() : null, o = view.cur && view.cur.other && view.cur.other.id;
    if (st && isGroup()) {
      var now = new Date().toISOString(), any = false;
      Object.keys(st).forEach(function (k) { if (+k !== myId()) { view.seen[k] = now; any = true; } });
      if (any) { paintHead(); clearTimeout(presT); presT = setTimeout(function () { presenceSync(ch); }, 60000); }
      return;
    }
    if (!st || !o || isSelf()) return;
    if (st[String(o)]) { view.seen[o] = new Date().toISOString(); paintHead(); clearTimeout(presT); presT = setTimeout(function () { presenceSync(ch); }, 60000); }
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
    if (isSelf()) return;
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
    if (!m || m.pending || m.failed || view.sel) return;
    var five = v5();
    if (m.deleted) { if (five) openMenu(bub, '<button data-act="del" data-id="' + m.id + '" class="danger">Delete for me</button>', 'msg'); return; }
    var can = canSend(), mine = m.mine, editable = mine && m.body && !m.fwd && Date.now() - Date.parse(m.at) < 48 * 3600000;
    var pinned = view.cur && view.cur.pinned && +view.cur.pinned.id === +m.id;
    openMenu(bub, (can ? '<div class="dm-emo">' + EMOJI.map(function (e) { return '<button data-react="' + e + '" data-id="' + m.id + '" aria-label="React ' + e + '">' + e + '</button>'; }).join('') + '</div>' : '') +
      (isGroup() ? (mine ? seenByHTML(m) : '') : m.read_at && !isSelf() ? '<p class="dm-seenat"><i class="dm-tick seen">' + TK.two + '</i> Seen ' + esc(seenWhen(m.read_at)) + '</p>' : '') +
      (can ? '<button data-act="reply" data-id="' + m.id + '">Reply</button>' : '') +
      (m.body ? '<button data-act="copy" data-id="' + m.id + '">Copy text</button>' : '') +
      (five && can && view.cur.thread ? '<button data-act="pin" data-id="' + m.id + '">' + (pinned ? 'Unpin' : 'Pin') + '</button>' : '') +
      (noFwd(m) ? '' : '<button data-act="fwd" data-id="' + m.id + '">Forward</button>') +
      (m.file && m.file.path ? '<button data-act="dl" data-id="' + m.id + '">Save file</button>' : '') +
      (editable && can ? '<button data-act="edit" data-id="' + m.id + '">Edit</button>' : '') +
      '<button data-act="select" data-id="' + m.id + '">Select</button>' +
      (five || mine ? '<button data-act="del" data-id="' + m.id + '" class="danger">Delete</button>' : ''), 'msg');
  }
  function seenByHTML(m) {
    var sb = seenBy(m); if (!sb.length) return '';
    return '<p class="dm-seenat"><i class="dm-tick seen">' + TK.two + '</i> Seen by ' + esc(sb.slice(0, 3).map(firstOf).join(', ') + (sb.length > 3 ? ' and ' + (sb.length - 3) + ' more' : '')) + '</p>';
  }
  function chatMenu(btn) {
    var t = view.cur && view.cur.thread; if (!t) return;
    if (isGroup()) {
      openMenu(btn, '<button data-ginfo>Group info</button><button data-cm="pin">' + (t.pinned ? 'Unpin chat' : 'Pin chat') + '</button>' +
        '<button data-cm="mute">' + (t.muted ? 'Unmute' : 'Mute') + '</button><button data-cm="clear">Clear history</button>' +
        '<button data-report class="danger">Report group</button><button data-gleave2 class="danger">Leave group</button><button data-settings>Chat settings</button>', 'chat');
      return;
    }
    var o = view.cur.other || {}, f = fsOf(o.id), fsb = '';
    if (v6() && !isSelf() && t.status === 'active' && !t.blocked_by_me) fsb = !f ? '<button data-fsask>🔥 Start a friend streak</button>' : f.status === 'on' ? '<button data-fsstop>Stop friend streak</button>' : !f.mine ? '<button data-fsyes>🔥 Accept friend streak</button>' : '';
    openMenu(btn, fsb + '<button data-cm="pin">' + (t.pinned ? 'Unpin chat' : 'Pin chat') + '</button>' +
      '<button data-cm="mute">' + (t.muted ? 'Unmute alerts' : 'Mute alerts') + '</button>' +
      '<button data-cm="hide">Delete chat</button>' +
      (isSelf() ? '' : (t.blocked_by_me ? '<button data-unblock>Unblock</button>' : '<button data-block class="danger">Block</button>') + '<button data-report class="danger">Report</button>') +
      '<button data-settings>Chat settings</button>', 'chat');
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
    var stk = v5() && view.emoTab === 'stk';
    openMenu(btn, (v5() ? '<div class="dm-etabs" role="group" aria-label="Show"><button type="button" data-etab="emoji" aria-pressed="' + !stk + '">Emoji</button><button type="button" data-etab="stk" aria-pressed="' + stk + '">Stickers</button></div>' : '') +
      (stk ? '<div class="dm-stkgrid">' + STK.map(function (k) { return '<button type="button" data-stk="' + k[0] + '" aria-label="Send sticker: ' + esc(k[1]) + '"><img alt="" src="img/stickers/' + k[0] + '.svg" draggable="false"></button>'; }).join('') + '</div>'
        : '<div class="dm-emogrid">' + EMOJIS.map(function (e) { return '<button type="button" data-ins="' + e + '" aria-label="' + e + '">' + e + '</button>'; }).join('') + '</div>'), 'emo');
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
      '<div class="dm-set-sec"><div class="dm-set-row"><span><b>Send with Enter</b><small>Shift + Enter makes a new line. Off: Enter makes a new line and the arrow sends.</small></span>' + sw(l.enter, 'data-enter', 'Send with Enter') + '</div></div>' +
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
    if (t.closest('[data-enter]')) { l.enter = !l.enter; saveLook(l); paintSettings(); var tx = $('#dmText'); if (tx) tx.setAttribute('enterkeyhint', l.enter ? 'send' : 'enter'); return; }
    if (t.closest('[data-snd]')) { var on = !(IsatNav.soundOn && IsatNav.soundOn()); IsatNav.setSound(on); if (on) IsatNav.chime(true); paintSettings(); return; }
    if (t.closest('[data-online]')) {
      var want = !SET.online; SET.online = want; paintSettings();
      rpc('dm_set_online', { p_show: want }).then(function () {
        toast(want ? 'Others can see when you’re online.' : 'Your online status is hidden.');
        try { if (room && want && room.track) room.track({ at: Date.now() }); if (room && !want && room.untrack) room.untrack(); } catch (e) { }
      }, function (e) { SET.online = !want; paintSettings(); toast(errText(e)); });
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
  function noFwd(m) { return !!(m && m.card && (m.card.kind === 'gc' || m.card.kind === 'fs')); }
  function fwdDialog(ms) {
    var all = [].concat(ms);
    ms = all.filter(function (m) { return m && !m.deleted && !m.pending && !m.failed && !noFwd(m); });
    if (!ms.length) { if (all.some(noFwd)) toast('Challenges and streak invites stay in their chat.'); return; }
    var five = v5(), list = view.inbox.filter(function (t) { return t.status === 'active' && !t.blocked_by_me && !t.self; });
    var saved = five ? view.inbox.filter(function (t) { return t.self; })[0] || { id: null, self: true, other: { id: myId() } } : null;
    if (!list.length && !saved) { toast('Start a chat first. Then you can forward messages to it.'); return; }
    if (saved) list.unshift(saved);
    var d = document.createElement('div'); d.className = 'cm-dlg dm-fwd'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Forward to');
    d.innerHTML = '<div class="cm-dlg-card"><h2>' + (ms.length > 1 ? 'Forward ' + ms.length + ' messages to…' : 'Forward to…') + '</h2><label class="sr" for="dmFwdQ">Search chats</label><input id="dmFwdQ" class="dm-find" type="search" autocomplete="off" placeholder="Search chats">' +
      '<div class="dm-fwdl">' + list.map(function (t, i) {
        var o = t.other || {};
        return '<button class="dm-row" type="button" data-fwdt="' + i + '" data-name="' + esc((t.self ? 'saved messages' : t.group ? t.title || '' : nameOf(o) + ' ' + (o.username || '')).toLowerCase()) + '">' + (t.self ? savedAv() : t.group ? grAv(t) : '<span class="pp-av' + avc(o.id) + '" aria-hidden="true">' + initial(nameOf(o)) + '</span>') +
          '<span class="dm-mid"><b>' + esc(rowName(t)) + '</b><small>' + (t.self ? 'Keep it for yourself' : t.group ? nPeople(+t.n || 0) : o.username ? '@' + esc(o.username) : '') + '</small></span></button>';
      }).join('') + '</div><div class="cm-dlg-row"><button class="mini" data-no>Cancel</button></div></div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-no]')) { d.remove(); return; }
      var x = e.target.closest('[data-fwdt]'); if (!x) return;
      d.remove(); forwardTo(ms, list[+x.getAttribute('data-fwdt')]);
    });
    d.addEventListener('input', function (e) {
      var q = String(e.target.value || '').trim().toLowerCase();
      Array.prototype.forEach.call(d.querySelectorAll('[data-fwdt]'), function (b) { b.hidden = !!q && b.getAttribute('data-name').indexOf(q) === -1; });
    });
    if (!narrow()) d.querySelector('input').focus();
  }
  function copyMedia(path, tid) {      // a photo, voice message or file is copied into the other chat's folder
    return photoUrls([path]).then(function () {
      var u = urls[path]; if (!u) throw new Error('bad_image');
      return fetch(u.u).then(function (r) { if (!r.ok) throw new Error('bad_image'); return r.blob(); });
    }).then(function (blob) {
      var np = tid + '/' + me().tg_id + '/' + rid() + '.' + extOf(path);
      return upload(np, blob, null).then(function () { urls[np] = { u: URL.createObjectURL(blob), exp: Date.now() + 864e5 }; return np; });
    });
  }
  function fwdOne(m, to, tid, five, grp) {
    var args = grp ? { p_thread: tid } : { p_to: to };
    args.p_body = m.body || ''; args.p_reply = null; args.p_image = null; args.p_card = m.card || null;
    if (five || grp) { args.p_voice = null; args.p_voice_dur = null; args.p_file = null; args.p_sticker = m.sticker || null; args.p_fwd = /^\d+$/.test(String(m.id)) ? +m.id : null; }
    if ((m.image || m.voice || m.file) && !tid) { var er = new Error('Send a text message to that chat first. Then you can forward photos, files and voice messages to it.'); er.user = true; return Promise.reject(er); }
    var jobs = [];
    if (m.image) jobs.push(copyMedia(m.image, tid).then(function (np) { args.p_image = np; }));
    if ((five || grp) && m.voice) jobs.push(copyMedia(m.voice, tid).then(function (np) { args.p_voice = np; args.p_voice_dur = m.voice_dur || 1; }));
    if ((five || grp) && m.file && m.file.path) jobs.push(copyMedia(m.file.path, tid).then(function (np) { args.p_file = { path: np, name: m.file.name, size: m.file.size, type: m.file.type }; }));
    return Promise.all(jobs).then(function () { return rpc(grp ? 'gr_send' : five ? 'dm_send5' : 'dm_post', args); }).then(function (r) { if (!grp && +to !== myId()) notify(r.thread); return r; });
  }
  function forwardTo(ms, t) {
    ms = [].concat(ms).filter(Boolean); if (!ms.length || !t) return;
    var o = t.other || {}, five = v5(), to = t.self ? myId() : o.id, who = t.self ? 'Saved Messages' : t.group ? t.title : firstOf(o);
    var needs = ms.some(function (m) { return m.image || m.voice || m.file; });
    var thread = t.id ? Promise.resolve(t.id) : t.self && five && needs ? rpc('dm_saved') : Promise.resolve(null);
    toast('Forwarding to ' + who + '…');
    thread.then(function (tid) {
      return ms.reduce(function (pr, m) { return pr.then(function () { return fwdOne(m, to, tid, five, !!t.group); }); }, Promise.resolve());
    }).then(function (r) {
      toast(ms.length > 1 ? 'Forwarded ' + ms.length + ' messages to ' + who + '.' : 'Forwarded to ' + who + '.');
      if ($('#dmInbox')) loadInbox();
      if (r && view.cur && view.cur.thread && +view.cur.thread.id === +r.thread) openChat(view.key, true);
    }, function (e) { toast(errText(e)); });
  }

  document.addEventListener('click', function (ev) {
    var tgt = ev.target;
    if (!tgt.closest) return;
    var pop = tgt.closest('.dm-pop');
    if (!pop && $('.dm-pop') && !tgt.closest('[data-chatmenu]') && !tgt.closest('[data-emopanel]') && !tgt.closest('[data-attach]')) closeMenu();
    var sp = tgt.closest('.dm-sp'); if (sp && !sp.classList.contains('on')) { sp.classList.add('on'); return; }
    var ins = tgt.closest('[data-ins]'); if (ins) { insertText(ins.getAttribute('data-ins')); return; }
    var ep = tgt.closest('[data-emopanel]'); if (ep) { if ($('.dm-pop.emo')) closeMenu(); else emojiPanel(ep); return; }
    var rc = tgt.closest('[data-rowcm]'); if (rc) { closeMenu(); rowAct(rc.getAttribute('data-rowcm'), +rc.getAttribute('data-t')); return; }
    if (view.sel && tgt.closest('#dmMsgs')) { var sr = tgt.closest('.dm-msg[data-id]'); ev.preventDefault(); if (sr) toggleSel(sr.getAttribute('data-id')); return; }
    var vp = tgt.closest('[data-vplay]'); if (vp) { playVoice(vp.closest('.dm-voice')); return; }
    if (tgt.closest('[data-vspeed]')) { cycleSpeed(); return; }
    var cu = tgt.closest('[data-cancel]'); if (cu) { cancelUp(cu.getAttribute('data-cancel')); return; }
    var fl = tgt.closest('[data-file]'); if (fl) { dlFile({ path: fl.getAttribute('data-file'), name: fl.getAttribute('data-name') }); return; }
    var et = tgt.closest('[data-etab]'); if (et) { view.emoTab = et.getAttribute('data-etab'); var eb = $('[data-emopanel]'); if (eb) emojiPanel(eb); return; }
    var sk = tgt.closest('[data-stk]'); if (sk) { closeMenu(); sendSticker(sk.getAttribute('data-stk')); return; }
    if (tgt.closest('[data-mic]')) { if (rec && !rec.wait) stopRec(true); else startRec(); return; }
    if (tgt.closest('[data-reccancel]')) { stopRec(false); return; }
    if (tgt.closest('[data-unpin]')) { pinMsg(null); return; }
    if (tgt.closest('[data-csearch]')) { openSearch(); return; }
    if (tgt.closest('[data-newgroup]')) { closeMenu(); newGroup(); return; }
    if (tgt.closest('[data-ginfo]')) { closeMenu(); groupInfo(); return; }
    if (tgt.closest('[data-gleave2]')) { closeMenu(); if (isGroup()) leaveGroup(view.cur.thread); return; }
    if (tgt.closest('[data-csx]')) { closeSearch(); return; }
    var csn = tgt.closest('[data-csn]'); if (csn) { csStep(+csn.getAttribute('data-csn')); return; }
    if (tgt.closest('[data-selx]')) { endSel(); return; }
    var sa = tgt.closest('[data-sel]'); if (sa) { selAct(sa.getAttribute('data-sel')); return; }
    var am = tgt.closest('[data-attm]'); if (am && am.getAttribute('data-attm') === 'gc') { closeMenu(); newChallenge(); return; }
    var fsb = tgt.closest('[data-fs]'); if (fsb) { fsAnswer(fsb.getAttribute('data-fs') === 'yes', fsb); return; }
    if (tgt.closest('[data-fsask]')) { closeMenu(); fsAsk(); return; }
    if (tgt.closest('[data-fsstop]')) { closeMenu(); fsStop(); return; }
    if (tgt.closest('[data-fsyes]')) { closeMenu(); fsAnswer(true); return; }
    if (am) { closeMenu(); var inp = $(am.getAttribute('data-attm') === 'file' ? '#dmDoc' : '#dmFile'); if (inp) inp.click(); return; }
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
    if (b.hasAttribute('data-attach')) {
      if (!v5()) { var f = $('#dmFile'); if (f) f.click(); return; }
      if ($('.dm-pop.att')) closeMenu(); else openMenu(b, '<button data-attm="photo">' + IC.photo + ' Photo</button><button data-attm="file">' + IC.file + ' File <small>up to 10 MB</small></button>' +
        (isGroup() && v6() ? '<button data-attm="gc"><i class="dm-emi" aria-hidden="true">🏆</i> Challenge <small>same questions for everyone</small></button>' : ''), 'att');
      return;
    }
    if (b.hasAttribute('data-bar-close')) { if (view.edit) { var ta0 = $('#dmText'); if (ta0) { ta0.value = ''; grow(ta0); } } view.edit = null; view.reply = null; paintBar(); return; }
    if (b.hasAttribute('data-retry')) {
      var p = findMsg(b.getAttribute('data-retry')); if (!p) return;
      if ((p.local !== undefined || p.file || p.voiceLocal) && !p.args) { view.pending = view.pending.filter(function (x) { return x !== p; }); paintMsgs(); toast(p.voiceLocal ? 'Record it again to resend it.' : 'Pick it again to resend it.'); return; }
      p.failed = false; p.pending = true; paintMsgs();
      post(p, p.args || {});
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
      if (act === 'fwd') fwdDialog([m]);
      if (act === 'pin') pinMsg(view.cur && view.cur.pinned && +view.cur.pinned.id === +m.id ? null : m);
      if (act === 'select') startSel(m);
      if (act === 'dl') dlFile(m.file);
      if (act === 'del') delDialog([m], !m.mine || m.deleted);
      if (act === 'edit' && ta) { view.reply = null; view.edit = m; paintBar(); ta.value = m.body; grow(ta); ta.focus(); }
      return;
    }
    if (b.hasAttribute('data-cm')) {
      closeMenu();
      var what = b.getAttribute('data-cm'), t = c.thread;
      if (isGroup(c)) {
        if (what === 'clear') {
          ask('Clear history?', '<p class="sub">The messages disappear for you only. Everyone else keeps them.</p>', 'Clear history', true).then(function (r) {
            if (r) rpc('gr_pref', { p_thread: t.id, p_pin: null, p_mute: null, p_clear: true }).then(function () { c.messages = []; c.pinned = null; paintMsgs(); paintPin(); putChat(c); openChat(view.key, true); loadInbox(); }, function (e) { toast(errText(e)); });
          });
          return;
        }
        rpc('gr_pref', { p_thread: t.id, p_pin: what === 'pin' ? !t.pinned : null, p_mute: what === 'mute' ? !t.muted : null, p_clear: null }).then(function () {
          toast(what === 'pin' ? (t.pinned ? 'Unpinned.' : 'Pinned to the top.') : (t.muted ? 'Unmuted.' : 'Muted.'));
          openChat(view.key, true); loadInbox(); if (window.IsatNav && IsatNav.refreshBadge) IsatNav.refreshBadge();
        }, function (e) { toast(errText(e)); });
        return;
      }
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
      ask(isGroup() ? 'Report this group' : 'Report this chat', '<p class="sub">An admin will read this ' + (isGroup() ? 'group' : 'conversation') + ' to check it. What happened?</p><label class="sr" for="rp">Reason</label><textarea id="rp" rows="3" maxlength="300" placeholder="e.g. spam, rude, scam, selling answers…"></textarea>', 'Report').then(function (r) {
        if (r) rpc('dm_report', { p_thread: c.thread.id, p_reason: r.text }).then(function () { toast(isGroup() ? 'Thanks. An admin will check it. You can also leave the group.' : 'Thanks. An admin will check it. You can also block ' + firstOf(other) + '.'); }, function (e) { toast(errText(e)); });
      });
    }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if ($('.dm-lb')) { $('.dm-lb').remove(); return; }
      if ($('.dm-pop')) { closeMenu(); return; }
      if ($('.cm-dlg')) return;
      if (rec) { stopRec(false); return; }
      if (view.sel) { endSel(); return; }
      if (view.cs) { closeSearch(); return; }
      if (view.reply || view.edit) { if (view.edit && $('#dmText')) $('#dmText').value = ''; view.reply = view.edit = null; paintBar(); return; }
    }
    if (ev.target.id === 'dmCs' && ev.key === 'Enter') { ev.preventDefault(); csStep(ev.shiftKey ? -1 : 1); return; }
    if (ev.target.hasAttribute && ev.target.hasAttribute('data-file') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); dlFile({ path: ev.target.getAttribute('data-file'), name: ev.target.getAttribute('data-name') }); return; }
    if (ev.target.classList && ev.target.classList.contains('dm-bub') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); if (view.sel) toggleSel(ev.target.closest('.dm-msg').getAttribute('data-id')); else msgMenu(ev.target); return; }
    if (ev.target.id === 'dmText' && ev.key === 'Enter') {   // Enter sends (phone, dock and computer); Shift + Enter makes a new line
      nlOk = ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey ? Date.now() : 0;
      if (!nlOk && look().enter && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); submit(); return; }
    }
    if (ev.key === 'Escape' && $('.dm-set')) { $('.dm-set').remove(); return; }
    if (ev.key === 'Escape' && $('.dm-fwd')) { $('.dm-fwd').remove(); return; }
    if ($('.dm-lb') && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) { $('.dm-lb').step(ev.key === 'ArrowLeft' ? -1 : 1); return; }
    if (ev.key === 'Escape' && view.key && !narrow() && !DOCK && !$('.cm-dlg') && !(ev.target.id === 'dmText' && ev.target.value)) { go(null, true); return; }
    if (ev.target.id === 'dmText' && ev.key === 'ArrowUp' && !ev.target.value && view.cur) {   // ↑ in an empty box edits your last message
      var mine = (view.cur.messages || []).filter(function (m) { return m.mine && !m.deleted && m.body && Date.now() - Date.parse(m.at) < 48 * 3600000; }).pop();
      if (mine) { ev.preventDefault(); view.reply = null; view.edit = mine; paintBar(); ev.target.value = mine.body; grow(ev.target); }
    }
  });
  var draftT = 0, chipT = 0, nlOk = 0;
  function enterSends(ev) { return ev.target.id === 'dmText' && look().enter && (ev.inputType === 'insertLineBreak' || ev.inputType === 'insertParagraph') && Date.now() - nlOk > 800; }
  document.addEventListener('beforeinput', function (ev) { if (enterSends(ev) && ev.cancelable) { ev.preventDefault(); submit(); } });
  function dayChips(box) {
    box.classList.add('scrolling'); clearTimeout(chipT);
    chipT = setTimeout(function () {
      box.classList.remove('scrolling');
      var top = box.getBoundingClientRect().top;
      Array.prototype.forEach.call(box.querySelectorAll('.dm-day'), function (d) { d.classList.toggle('float', box.scrollTop > 0 && d.getBoundingClientRect().top - top < 26); });
    }, 1100);
  }
  document.addEventListener('input', function (ev) {
    if (enterSends(ev)) {   // the keyboard put the line break in anyway: take it out and send
      var ta = ev.target, at = ta.selectionStart;
      if (at > 0 && ta.value.charAt(at - 1) === '\n') { ta.value = ta.value.slice(0, at - 1) + ta.value.slice(at); ta.selectionStart = ta.selectionEnd = at - 1; }
      submit(); grow(ta); micState(); return;
    }
    if (ev.target.id === 'dmText') {
      grow(ev.target);
      if (!view.edit) { clearTimeout(draftT); var k = draftKey(), v = ev.target.value; draftT = setTimeout(function () { setDraft(k, v); }, 300); }
      if (Date.now() - lastTyping > 2500 && ev.target.value) { lastTyping = Date.now(); ping('typing'); }
      micState();
    }
    if (ev.target.id === 'dmCs') csRun(ev.target.value);
    if (ev.target.id === 'dmFind') { view.search = ev.target.value; clearTimeout(findT); findT = setTimeout(runFind, 250); }
    if (ev.target.id === 'dmFilter') { view.filter = ev.target.value; var r = $('#dmRows'); if (r) r.innerHTML = rowsHTML(); }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'dmFile' && ev.target.files && ev.target.files[0]) { var fs = Array.prototype.slice.call(ev.target.files); ev.target.value = ''; sendPhotos(fs); }
    if (ev.target.id === 'dmDoc' && ev.target.files && ev.target.files[0]) { var ds = Array.prototype.slice.call(ev.target.files); ev.target.value = ''; ds.reduce(function (pr, f) { return pr.then(function () { return sendFile(f); }); }, Promise.resolve()); }
  });
  document.addEventListener('dragover', function (ev) {
    var pane = ev.target.closest && ev.target.closest('#dmPane'); if (!pane || !$('#dmSend') || !(view.cur && (view.cur.thread || isSelf()))) return;
    if (Array.prototype.some.call(ev.dataTransfer && ev.dataTransfer.types || [], function (t) { return t === 'Files'; })) { ev.preventDefault(); pane.classList.add('drop'); }
  });
  document.addEventListener('dragleave', function (ev) { var pane = $('#dmPane'); if (pane && (!ev.relatedTarget || !pane.contains(ev.relatedTarget))) pane.classList.remove('drop'); });
  document.addEventListener('drop', function (ev) {
    var pane = ev.target.closest && ev.target.closest('#dmPane'); if (!pane) return;
    pane.classList.remove('drop'); if (!$('#dmSend') || !(view.cur && (view.cur.thread || isSelf()))) return;
    ev.preventDefault(); if (v5()) sendFiles(ev.dataTransfer && ev.dataTransfer.files); else sendPhotos(ev.dataTransfer && ev.dataTransfer.files);
  });
  document.addEventListener('paste', function (ev) {
    if (ev.target.id !== 'dmText' || !ev.clipboardData) return;
    var other = v5() && Array.prototype.filter.call(ev.clipboardData.items || [], function (i) { return i.kind === 'file' && !/^image\//.test(i.type); }).map(function (i) { return i.getAsFile(); }).filter(Boolean);
    if (other && other.length) { ev.preventDefault(); other.reduce(function (pr, x) { return pr.then(function () { return sendFile(x); }); }, Promise.resolve()); return; }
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
    if (ev.target && ev.target.id === 'dmMsgs') { paintDown(); dayChips(ev.target); clearTimeout(memT); memT = setTimeout(saveScroll, 200); }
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
    if (!bub || e.touches.length !== 1 || e.target.closest('a,button,img,[data-file]') || view.sel) { tch = null; return; }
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
    if (!bub || e.target.closest('a,img') || 'ontouchstart' in window || view.sel) return;
    e.preventDefault(); msgMenu(bub);
  });

  /* ------------------------------------------------------------------ boot */
  if (!window.IsatAccount || !IsatAccount.on()) { $app.innerHTML = '<div class="wrap">' + header() + '<p class="empty">Messages need the Telegram login, which is switched off.</p></div>'; return; }
  IsatGate(function () {
    screen(); live();
    rpc('dm_online_setting').then(function (v) { if (SET.online == null) SET.online = v !== false; }, function () { });
    rpc('gr_ready').then(function (v) { view.v6 = v === true; if (view.v6 && view.search != null) runFind(); if (view.v6) loadFs(true); }, function () { });
    if (window.__qaWho) window.__dmTest = { sendVoice: sendVoice, view: view, lp: function (u, d) { LP[u] = d; paintMsgs(); } };   // the local test page only
    setInterval(function () { refresh(false); }, 15000);
    setInterval(function () { if (!document.hidden) { var ids = view.inbox.map(function (t) { return t.other && t.other.id; }).concat(chatIds(view.cur)); loadSeen(ids); } }, 60000);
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
