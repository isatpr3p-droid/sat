/* isatprep · the tab bar on every page, plus the "active today" day log used for streaks.
   On Home, Mocks and Me the bar is always there. On the mock, Practice and Battle pages it shows only on their
   start/results screens (the ones with the brand header), never during a test, a practice set or a battle. */
(function () {
  'use strict';
  // The sections. Phones: the bottom bar (Home, Practice, AI in the middle, Mocks, Play); Community is a round icon in the
  // header there (wide: true). Wide screens (900px+): all six as links in the page header instead, on every page.
  // Ranks, Messages, Music and you are round icons at the right of the header at every width.
  var AI_ICON = '<path d="M12 3.5l1.8 4.9 4.9 1.8-4.9 1.8L12 16.9l-1.8-4.9-4.9-1.8 4.9-1.8z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>';
  var CM_ICON = '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.5 3.5 5.2"/>';
  var TABS = [
    { id: 'home', href: 'home.html', label: 'Home', icon: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>' },
    { id: 'practice', href: 'practice.html', label: 'Practice', icon: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>' },
    // isatprep AI: the green button in the middle of the bottom bar, one tap from every page
    { id: 'ai', href: 'ai.html', label: 'AI', mid: true, icon: AI_ICON },
    { id: 'mocks', href: 'mocks.html', label: 'Mocks', icon: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>' },
    // Play: Battle and the word games (vocab.html is the Play page)
    { id: 'play', href: 'vocab.html', label: 'Play', icon: '<rect x="2" y="6" width="20" height="12" rx="6"/><path d="M6.5 12h4M8.5 10v4"/><path d="M15.5 11.5h.01M18 13.5h.01" stroke-width="2.6"/>' },
    { id: 'community', href: 'community.html', label: 'Community', wide: true, icon: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.5 3.5 5.2"/>' }
  ];
  var RANKS_ICON = '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>';
  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  var ACTIVE = { 'ai.html': 'ai', 'home.html': 'home', 'today.html': 'home', 'mocks.html': 'mocks', 'index.html': 'mocks', '': 'mocks', 'practice.html': 'practice', 'lessons.html': 'practice', 'lesson.html': 'practice', 'vocab.html': 'play', 'battle.html': 'play', 'sunday.html': 'play',
    'word-run.html': 'play', 'word-match.html': 'play', 'community.html': 'community', 'user.html': 'community' }[page] || '';
  var isHub = document.body && document.body.classList.contains('hub');
  var isAI = page === 'ai.html' || !!(document.body && document.body.getAttribute('data-page') === 'ai');   // ai.html: <body data-page="ai">
  if (isAI) ACTIVE = 'ai';
  // This page is the chat dock's frame (messages.html?dock=1 inside another page): no tabs, no icons, no dock of its own.
  var IN_DOCK = window.parent !== window && /[?&]dock=1(?:&|$)/.test(location.search);
  if (IN_DOCK) document.documentElement.classList.add('in-dock');

  function el() {
    var n = document.createElement('nav');
    n.className = 'isat-tabbar'; n.setAttribute('aria-label', 'Main');
    n.innerHTML = TABS.filter(function (t) { return !t.wide; }).map(function (t) {
      var cls = (t.mid ? 'mid' : '') + (t.id === ACTIVE ? (t.mid ? ' ' : '') + 'on' : '');
      return '<a href="' + t.href + '"' + (cls ? ' class="' + cls + '"' : '') + (t.id === ACTIVE ? ' aria-current="page"' : '') + '>' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + t.icon + '</svg>' + t.label + '</a>';
    }).join('');
    return n;
  }
  var bar = el();
  // A tapped section lights up at once, before the next page has loaded (it can take a moment on a slow phone).
  function lightUp(e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]'); if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var row = a.parentNode; if (!row || a.classList.contains('on')) return;
    Array.prototype.forEach.call(row.querySelectorAll('a.on'), function (x) { x.classList.remove('on'); x.removeAttribute('aria-current'); });
    a.classList.add('on');
    paintHl(true);
  }
  // The section highlight: one shape per nav (the grey pill in the header links, the line on the bottom tabs) that sits
  // under the current section and slides to the tapped one (css/nav.css .isat-hl). The next page draws it in the same
  // place, and the page switch (view transition "isat-hl") carries on any slide that hadn't finished.
  function paintHl(slide) {
    if (IN_DOCK) return;
    Array.prototype.forEach.call(document.querySelectorAll('.isat-tabbar, .dnav'), function (nav) {
      var hl = nav.querySelector(':scope > .isat-hl');
      if (!hl) { hl = document.createElement('i'); hl.className = 'isat-hl'; hl.setAttribute('aria-hidden', 'true'); nav.insertBefore(hl, nav.firstChild); }
      var a = nav.querySelector(':scope > a.on');
      if (!a || !a.offsetWidth) {   // no section of these is open here (or this nav is hidden at this width)
        if (hl.hlKey !== 'off') { hl.hlKey = 'off'; hl.style.opacity = '0'; hl.style.viewTransitionName = 'none'; }
        return;
      }
      var tab = nav.classList.contains('isat-tabbar'), key = [a.offsetLeft, a.offsetWidth, a.offsetTop, a.offsetHeight].join();
      if (hl.hlKey === key) return;   // already there, or on its way there: leave a slide running
      var go = slide && hl.hlKey && hl.hlKey !== 'off';
      hl.hlKey = key;
      hl.style.transition = go ? '' : 'none';
      hl.style.width = a.offsetWidth + 'px';
      if (!tab) { hl.style.height = a.offsetHeight + 'px'; hl.style.top = a.offsetTop + 'px'; }
      hl.style.transform = 'translateX(' + a.offsetLeft + 'px)';
      hl.style.opacity = ''; hl.style.viewTransitionName = '';
      if (!go) void hl.offsetWidth;   // placed without a slide; the next move slides
    });
  }
  var hlT = 0;
  function repaintHl() { cancelAnimationFrame(hlT); hlT = requestAnimationFrame(function () { paintHl(false); }); }
  addEventListener('resize', repaintHl);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(repaintHl);
  bar.addEventListener('click', lightUp);
  document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('.dnav')) lightUp(e); });
  // back to this page from the browser's memory (Back button): the tabs show this page again
  addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    var cur = TABS.filter(function (t) { return t.id === ACTIVE; })[0], href = cur ? cur.href : '';
    Array.prototype.forEach.call(document.querySelectorAll('.isat-tabbar a, .dnav a'), function (x) {
      var on = x.getAttribute('href') === href; x.classList.toggle('on', on); if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
    });
    paintHl(false);
  });

  function show(on) {
    var has = !!bar.parentNode;
    if (on && !has) document.body.appendChild(bar);
    if (!on && has) bar.parentNode.removeChild(bar);
    document.body.classList.toggle('has-tabbar', !!on);
    if (on && !has) paintHl(false);
  }

  if (IN_DOCK) { /* the page around the dock has the tabs */ }
  // isatprep AI is a tab of its own: its chat keeps the bottom tabs on phones (css/ai.css hides them while you type)
  else if (isAI) show(true);
  // The lesson player (lesson.html, body.notabs) keeps the phone screen for the video and its question: no bottom tabs.
  else if (isHub) show(!document.body.classList.contains('notabs'));
  else {
    // Show only while the page's own brand header is on screen (start / results / hub screens).
    var app = document.getElementById('app');
    // The mock's break and between-module screens also have the header, but they are mid-test: no tabs there.
    var sync = function () { show(!!(app && app.querySelector('.brandbar') && !app.classList.contains('break-page'))); };
    if (app && window.MutationObserver) new MutationObserver(sync).observe(app, { childList: true, attributes: true, attributeFilter: ['class'] });
    sync();
  }

  // Font for the bar (and the hub pages). Harmless if it fails: system fonts are the fallback.
  if (!document.querySelector('link[data-isat-font]')) {
    var f = document.createElement('link');
    f.rel = 'stylesheet'; f.setAttribute('data-isat-font', '1');
    f.href = 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap';
    document.head.appendChild(f);
  }
  // Keep the site's versioned css/js on the device so page switches don't wait on the network (sw.js at the site root).
  if ('serviceWorker' in navigator && window.isSecureContext && !/^_qa_/.test(location.pathname.split('/').pop())) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { }); });
  }

  // Messages: the chat dock (below) with the unread count. Only with accounts on (js/account.js); the count comes from
  // dm_unread() in supabase/messages.sql.
  var unread = 0;
  var DM_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/></svg>';
  function accountsOn() { return !!(window.IsatAccount && IsatAccount.on() && IsatAccount.me()); }
  // The header that gets the Messages and Ranks icons: .top on Home/Mocks/Me/Community, or the brand bar of the mock,
  // Practice and Battle screens that show the bottom tab bar (that bar has no Messages or Ranks tab).
  function headerEl() { return document.querySelector('#app .top') || document.querySelector('#app.stk .brandbar'); }
  // The header icons always come in this order, whatever order the scripts add them in: Ranks, Messages, Music (js/xmas.js),
  // then you. On the mock, Practice and Battle brand bars they go before the page's own buttons (.rb-actions).
  var ORDER = ['isat-fire', 'isat-rk', 'isat-cm', 'isat-dm', 'isat-mu', 'isat-me', 'me'];
  function rankOf(n) { for (var i = 0; i < ORDER.length; i++) if (n.classList && n.classList.contains(ORDER[i])) return i; return -1; }
  function placeIcon(host, el) {
    var r = rankOf(el), before = null, kids = host.children;
    for (var i = 0; i < kids.length; i++) if (rankOf(kids[i]) > r) { before = kids[i]; break; }
    if (!before && host.classList.contains('brandbar')) before = host.querySelector(':scope > .rb-actions') || host.querySelector(':scope > .theme-pill:not(.snd-pill)');
    host.insertBefore(el, before);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---- the chat dock: your chats on every page, like a messenger docked to the corner of the window.
     Wide screens: a "Messages" pill at the bottom right (your last chats' initials and the unread count) that opens a
     panel with the chats. Phones: a round chat button above the tabs that opens them as a sheet. The chats themselves are
     the Messages page in a frame (messages.html?dock=1), loaded the first time it opens. Shown wherever the tabs are
     (not during a test, a practice set or a battle), never on the Messages page itself. On wide screens a dock left open
     stays open, on the same chat, when you go to another page (sessionStorage). Styles: css/nav.css. */
  var DOCK_KEY = 'isatprep:dock', dock = null, dockFrame = null, dockAsked = false;
  var EXPAND = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>';
  var CLOSE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function wide() { return !!(window.matchMedia && matchMedia('(min-width: 900px)').matches); }
  function dmCacheKey() { var m = window.IsatAccount && IsatAccount.me(); return 'isatprep:dm-cache:' + ((m && m.tg_id) || 'x'); }
  function dmInbox() { try { var c = JSON.parse(localStorage.getItem(dmCacheKey()) || 'null'); return c && c.v === 1 && c.inbox; } catch (e) { return null; } }
  function paintDm() {
    if (!dock) return;
    var pill = dock.querySelector('.isat-dock-pill'), list = dmInbox() || [];
    pill.setAttribute('aria-label', unread ? 'Messages, ' + unread + ' unread' : 'Messages');
    dock.querySelector('.isat-dock-avs').innerHTML = list.slice(0, 3).map(function (t) {
      var o = t.other || {}, n = String((t.group ? t.title : o.name || o.username) || '?').trim();
      return '<i' + (t.unread && !t.last_mine ? ' class="u"' : '') + '>' + esc((n.charAt(0) || '?').toUpperCase()) + '</i>';
    }).join('');
    var b = dock.querySelector('.isat-dock-pill .isat-badge');
    b.hidden = !unread; b.textContent = unread > 9 ? '9+' : String(unread);
    // first visit, Messages never opened on this device: fetch the chat list once for the initials
    if (!list.length && !dmInbox() && !dockAsked && wide()) {
      dockAsked = true;
      IsatAccount.rpc('dm_inbox').then(function (l) {
        if (!dmInbox()) { try { localStorage.setItem(dmCacheKey(), JSON.stringify({ v: 1, inbox: l || [], chats: {} })); } catch (e) { } }
        paintDm();
      }, function () { });
    }
  }
  function dockSaved() { try { return sessionStorage.getItem(DOCK_KEY) || ''; } catch (e) { return ''; } }
  function dockSave(v) { try { if (v) sessionStorage.setItem(DOCK_KEY, v); else sessionStorage.removeItem(DOCK_KEY); } catch (e) { } }
  function frameUrl() {
    try { var h = dockFrame.contentWindow.location.href; if (/\/messages\.html\?(?:.*&)?dock=1(?:&|$)/.test(h)) return h.slice(h.lastIndexOf('/') + 1); } catch (e) { }
    return 'messages.html?dock=1';
  }
  // phones: the sheet sits in what's visible above the keyboard
  function fitSheet() {
    if (!dock) return;
    var pn = dock.querySelector('.isat-dock-panel'), v = window.visualViewport;
    if (!v || wide() || pn.hidden) { pn.style.removeProperty('--dk-t'); pn.style.removeProperty('--dk-h'); return; }
    pn.style.setProperty('--dk-t', v.offsetTop + 'px'); pn.style.setProperty('--dk-h', v.height + 'px');
  }
  function openDock(on, src) {
    if (!dock) return;
    var pn = dock.querySelector('.isat-dock-panel'), pill = dock.querySelector('.isat-dock-pill');
    if (on && !dockFrame) {
      dockFrame = document.createElement('iframe'); dockFrame.title = 'Messages';
      dockFrame.src = src && /^messages\.html\?(?:.*&)?dock=1(?:&|$)/.test(src) ? src : 'messages.html?dock=1';
      dock.querySelector('.isat-dock-body').appendChild(dockFrame);
    }
    pn.hidden = !on; dock.classList.toggle('open', on); pill.setAttribute('aria-expanded', on ? 'true' : 'false');
    dock.querySelector('.isat-dock-scrim').hidden = !on;
    document.documentElement.classList.toggle('isat-dock-lock', on && !wide());
    dockSave(on && wide() ? '1' : '');
    fitSheet();
    if (on) { var x = pn.querySelector('[data-close]'); if (x) x.focus({ preventScroll: true }); }
    else { refreshBadge(); if (document.activeElement && dock.contains(document.activeElement) || document.activeElement === dockFrame) pill.focus({ preventScroll: true }); }
  }
  function buildDock() {
    if (dock || IN_DOCK || page === 'messages.html' || isAI || !accountsOn() || quietHost() || !document.body) return;
    dock = document.createElement('div'); dock.className = 'isat-dock';
    dock.innerHTML = '<button type="button" class="isat-dock-pill" aria-expanded="false" aria-controls="isatDockPanel">' + DM_ICON +
        '<span class="isat-dock-t">Messages</span><span class="isat-dock-avs" aria-hidden="true"></span><span class="isat-badge" hidden></span></button>' +
      '<div class="isat-dock-scrim" hidden></div>' +
      '<section class="isat-dock-panel" id="isatDockPanel" role="dialog" aria-label="Messages" hidden>' +
        '<header class="isat-dock-head"><b>Messages</b><a class="isat-dock-x" href="messages.html" aria-label="Open Messages full page">' + EXPAND + '</a>' +
        '<button type="button" class="isat-dock-x" data-close aria-label="Close">' + CLOSE + '</button></header>' +
        '<div class="isat-dock-body"></div></section>';
    document.body.appendChild(dock);
    document.body.classList.add('has-dock');
    dock.querySelector('.isat-dock-pill').addEventListener('click', function () { openDock(true); });
    dock.querySelector('[data-close]').addEventListener('click', function () { openDock(false); });
    dock.querySelector('.isat-dock-scrim').addEventListener('click', function () { openDock(false); });
    // "Open full page" goes to the chat you're in
    dock.querySelector('a.isat-dock-x').addEventListener('click', function () { if (dockFrame) this.href = frameUrl().replace(/[?&]dock=1/, '').replace('messages.html&', 'messages.html?'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dock.classList.contains('open')) openDock(false); });
    addEventListener('resize', function () { if (dock.classList.contains('open')) { document.documentElement.classList.toggle('isat-dock-lock', !wide()); fitSheet(); } });
    if (window.visualViewport) { visualViewport.addEventListener('resize', fitSheet); visualViewport.addEventListener('scroll', fitSheet); }
    // keep it open on the next page (wide screens), on the same chat
    addEventListener('pagehide', function () { if (dock.classList.contains('open') && wide()) dockSave(frameUrl()); });
    paintDm();
    var saved = dockSaved();
    if (saved && wide()) openDock(true, saved);
  }
  // New-message alerts: a soft two-note chime (Web Audio, no file) and, when the tab is in the background and the student
  // allowed it, a browser notification. Used by js/messages.js too. The page that only hosts the music frame stays quiet.
  var SOUND = 'isatprep:dm-sound', actx = null;
  function soundOn() { try { return localStorage.getItem(SOUND) !== 'off'; } catch (e) { return true; } }
  function setSound(on) { try { if (on) localStorage.removeItem(SOUND); else localStorage.setItem(SOUND, 'off'); } catch (e) { } }
  function quietHost() { return !!(window.IsatXmas && IsatXmas.shell); }
  function chime(soft) {
    if (!soundOn() || quietHost()) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      var t = actx.currentTime;
      [[784, 0], [1175, 0.1]].slice(0, soft ? 1 : 2).forEach(function (n) {
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t + n[1]); g.gain.exponentialRampToValueAtTime(soft ? 0.05 : 0.09, t + n[1] + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 0.24);
        o.connect(g); g.connect(actx.destination); o.start(t + n[1]); o.stop(t + n[1] + 0.26);
      });
    } catch (e) { }
  }
  function alertMsg(title, body, url, soft) {
    if (quietHost() || IN_DOCK) return;      // in the dock, the page around it does the alerting
    chime(soft);
    if (!document.hidden || !window.Notification || Notification.permission !== 'granted') return;
    try {
      var n = new Notification(title, { body: String(body || '').slice(0, 140), tag: 'isatprep-dm', icon: 'img/apple-touch-icon.png' });
      n.onclick = function () { try { window.focus(); } catch (e) { } if (url) location.href = url; n.close(); };
    } catch (e) { }
  }
  function paintTitle() {
    var t = document.title.replace(/^\(\d+\+?\) /, '');
    document.title = unread ? '(' + (unread > 99 ? '99+' : unread) + ') ' + t : t;
  }
  function refreshBadge() {
    if (IN_DOCK) { try { if (parent.IsatNav && parent.IsatNav.refreshBadge) parent.IsatNav.refreshBadge(); } catch (e) { } return; }
    if (!accountsOn()) return;
    IsatAccount.rpc('dm_unread').then(function (n) {
      var before = unread; unread = +n || 0; paintDm(); paintTitle();
      // on other pages, a new message gets the chime/notification here (the Messages page does its own, per chat)
      if (started && unread > before && page !== 'messages.html') alertMsg('New message on isatprep', unread === 1 ? 'You have a new message.' : 'You have ' + unread + ' unread messages.', 'messages.html');
      started = true;
    }, function () { });
  }
  var started = false;
  // "online" for the people you chat with: a small ping every 90 s while a page is open (dm_heartbeat, supabase/messages_v3.sql)
  function beat() { if (accountsOn() && !document.hidden) IsatAccount.rpc('dm_heartbeat').then(null, function () { }); }
  if (!IN_DOCK && window.IsatGate && window.IsatAccount && IsatAccount.on()) {
    IsatGate(function () {
      buildDock(); refreshBadge(); beat();
      setInterval(function () { if (!document.hidden || (window.Notification && Notification.permission === 'granted')) refreshBadge(); }, 30000);
      setInterval(beat, 90000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) { refreshBadge(); beat(); } });
    });
  }

  // Ranks: the gold trophy in every header. Once you have a place on a board it becomes a pill with your best place
  // ("#12"): the latest mock, the marathon or this week's Battle league, as js/ranks.js last saw them on Home or Ranks.
  var TROPHY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + RANKS_ICON + '</svg>';
  function places() {
    var m = window.IsatAccount && IsatAccount.on() && IsatAccount.me(), p = null;
    if (!m) return {};
    try { p = JSON.parse(localStorage.getItem('isatprep:rk:places:' + (m.tg_id || m.id || 'x')) || 'null'); } catch (e) { }
    p = p || {};
    if (p.week && !(p.week.until > Date.now())) delete p.week;      // last week's league is over
    return p;
  }
  function bestPlace() {
    var p = places(), best = null;
    [['mock', 'on the latest mock'], ['overall', 'in the marathon'], ['week', 'in this week’s Battle league']].forEach(function (k) {
      var v = p[k[0]]; if (v && v.pos > 0 && (!best || v.pos < best.pos)) best = { pos: v.pos, where: k[1] };
    });
    return best;
  }
  function paintRk(force) {
    var top = headerEl();
    if (!top) return;
    var a = top.querySelector('.isat-rk');
    if (a && !force) return;
    if (!a) { a = document.createElement('a'); a.className = 'isat-rk' + (page === 'ranks.html' ? ' on' : ''); a.href = 'ranks.html'; placeIcon(top, a); }
    var b = bestPlace(), label = b ? 'Ranks: you’re #' + b.pos + ' ' + b.where : 'Ranks', html = TROPHY + (b ? '<span>#' + b.pos + '</span>' : '');
    if (a.getAttribute('aria-label') !== label) a.setAttribute('aria-label', label);
    if (a.innerHTML !== html) { a.innerHTML = html; a.classList.toggle('has-pos', !!b); }
  }
  /* ---- the streak flame (supabase/daily.sql: act_me, act_log, st_remind). A day counts when you finish Today's 10, answer
     10 Practice questions, play a battle or finish a mock. The count comes from the server and is kept on the device per
     account (isatprep:streak:<id>); pages report what was done through IsatNav.act(). Tapping the flame opens a small card. */
  var FLAME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>';
  var tzFmt; try { tzFmt = new Intl.DateTimeFormat('en-CA', { timeZone: (window.SAT_CONFIG || {}).timeZone || 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { tzFmt = null; }
  function tzDay() { return tzFmt ? tzFmt.format(new Date()) : new Date().toISOString().slice(0, 10); }
  function stKey() { var m = accountsOn() && IsatAccount.me(); return m ? 'isatprep:streak:' + (m.tg_id || m.id || 'x') : null; }
  function stGet() { var k = stKey(); if (!k) return null; try { var c = JSON.parse(localStorage.getItem(k) || 'null'); return c && c.s ? c : null; } catch (e) { return null; } }
  function stSet(s) {
    var k = stKey(); if (!k || !s || typeof s !== 'object' || s.streak == null) return;
    try { localStorage.setItem(k, JSON.stringify({ at: Date.now(), day: tzDay(), s: s })); } catch (e) { }
    paintFire(true); if (fpop) fillPop();
    try { window.dispatchEvent(new CustomEvent('isatprep:streak', { detail: s })); } catch (e) { }
  }
  // what the cache says today: yesterday's "done" means "keep it going" today
  function stNow() {
    var c = stGet(); if (!c) return null;
    var s = c.s, same = c.day === tzDay();
    return { streak: same || s.done || s.risk ? s.streak : 0, best: s.best || 0, freezes: s.freezes || 0, done: same && !!s.done,
      uses_freeze: same ? !!s.uses_freeze : !s.done, remind: s.remind !== false, telegram: !!s.telegram, carried: !!s.carried,
      t10: same && !!(s.today && s.today.t10 != null) };
  }
  var stAsk = 0;
  function stFresh() {
    if (!accountsOn() || !IsatAccount.rpc || IN_DOCK) return;
    var c = stGet(); if (c && c.day === tzDay() && Date.now() - c.at < 10 * 60000) return;
    if (Date.now() - stAsk < 60000) return; stAsk = Date.now();
    IsatAccount.rpc('act_me', {}).then(stSet, function () { });
  }
  var actQ = { n: 0, ok: 0, ms: 0 }, actT = 0;
  // The week's skills for the Monday recap (js/recap.js): first-try right / answered, per skill, per Tashkent week (its Monday).
  var WK = 'isatprep:practice:wk';
  function wkMonday(day) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
  function tally(sk, ok) {
    try {
      var T = JSON.parse(localStorage.getItem(WK) || '{}') || {}, w = wkMonday(tzDay()), W = T[w] = T[w] || {}, x = W[sk] = W[sk] || [0, 0];
      x[0] += ok ? 1 : 0; x[1]++;
      Object.keys(T).sort().slice(0, -12).forEach(function (k) { delete T[k]; });
      localStorage.setItem(WK, JSON.stringify(T));
    } catch (e) { }
  }
  function act(kind, n, ok, ms, sk) {
    if (kind === 'q' && sk) tally(String(sk).slice(0, 90), ok);
    if (!accountsOn() || !IsatAccount.rpc) return;
    if (kind === 'q') {
      actQ.n += n || 1; actQ.ok += ok || 0; actQ.ms += ms || 0; clearTimeout(actT);
      if (actQ.n >= 10) actFlush(); else actT = setTimeout(actFlush, 15000);
      return;
    }
    IsatAccount.rpc('act_log', { p_kind: kind, p_n: 1, p_ok: 0, p_ms: Math.round(ms || 0) }).then(stSet, function () { });
  }
  function actFlush() {
    clearTimeout(actT); if (!actQ.n || !accountsOn()) return;
    var q = actQ; actQ = { n: 0, ok: 0, ms: 0 };
    IsatAccount.rpc('act_log', { p_kind: 'q', p_n: q.n, p_ok: q.ok, p_ms: Math.round(q.ms) }).then(stSet, function () { actQ.n += q.n; actQ.ok += q.ok; });
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') actFlush(); });
  addEventListener('pagehide', actFlush);
  addEventListener('storage', function (e) { if (e.key && e.key === stKey()) { paintFire(true); if (fpop) fillPop(); } });
  function paintFire(force) {
    var top = headerEl();
    if (!top || IN_DOCK || !accountsOn()) return;
    var a = top.querySelector('.isat-fire');
    if (a && !force) return;
    if (!a) {
      a = document.createElement('button'); a.type = 'button'; a.className = 'isat-fire'; a.setAttribute('aria-haspopup', 'dialog'); a.setAttribute('aria-expanded', 'false');
      a.addEventListener('click', function (e) { e.stopPropagation(); if (fpop) closePop(); else openPop(a); });
      if (fpop) closePop();
      placeIcon(top, a); stFresh();
    }
    var s = stNow(), n = s ? s.streak : 0, done = s && s.done;
    var cls = 'isat-fire' + (n ? ' has-n' : '') + (done ? ' done' : n ? ' risk' : '') + (fpop ? ' open' : '');
    var label = n ? n + '-day streak' + (done ? '. Today counts.' : '. Keep it going today.') : 'Streak: start one today';
    var html = FLAME + (n ? '<span>' + n + '</span>' : '');
    if (a.className !== cls) a.className = cls;
    if (a.getAttribute('aria-label') !== label) a.setAttribute('aria-label', label);
    if (a.innerHTML !== html) a.innerHTML = html;
  }
  var fpop = null, fbtn = null;
  function fillPop() {
    var s = stNow() || { streak: 0, best: 0, freezes: 0, done: false, remind: true, telegram: false }, n = s.streak;
    var line = s.done ? 'Today counts. See you tomorrow.' : n ? (s.uses_freeze ? 'You missed a day. A freeze covers it once today counts.' : 'Keep it going today.') : 'Do one thing today to start one.';
    fpop.innerHTML = '<div class="fp-h">' + FLAME + '<b>' + n + '</b><span>' + (n === 1 ? 'day' : 'days') + '</span></div><p class="fp-l">' + line + '</p>' +
      '<div class="fp-rows"><div><span>Best</span><b>' + s.best + (s.best === 1 ? ' day' : ' days') + '</b></div><div><span>Freezes</span><b>' + s.freezes + ' of 2</b></div></div>' +
      '<p class="fp-s">A day counts when you finish Today’s 10, answer 10 Practice questions, play a battle, finish a mock or get 10 words right in one Word Run. Every 7th day earns a freeze, which covers a day you miss.</p>' +
      (s.telegram ? '<label class="fp-t"><input type="checkbox"' + (s.remind ? ' checked' : '') + '><span>Telegram reminder at 20:00 if today hasn’t counted yet</span></label>' : '') +
      (s.done ? '' : '<a class="fp-go" href="today.html">Play Today’s 10 <span aria-hidden="true">→</span></a>');
    var cb = fpop.querySelector('.fp-t input');
    if (cb) cb.addEventListener('change', function () {
      cb.disabled = true;
      IsatAccount.rpc('st_remind', { p_on: cb.checked }).then(function (v) { stSet(v); }, function () { cb.checked = !cb.checked; cb.disabled = false; });
    });
    placePop();
  }
  function placePop() {
    if (!fpop || !fbtn) return;
    var r = fbtn.getBoundingClientRect(), w = Math.min(320, innerWidth - 24);
    fpop.style.width = w + 'px';
    fpop.style.top = Math.round(r.bottom + 10) + 'px';
    fpop.style.left = Math.round(Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2))) + 'px';
  }
  function openPop(btn) {
    fbtn = btn; fpop = document.createElement('div'); fpop.className = 'isat-fpop'; fpop.setAttribute('role', 'dialog'); fpop.setAttribute('aria-label', 'Your streak');
    document.body.appendChild(fpop); fillPop(); btn.setAttribute('aria-expanded', 'true'); btn.classList.add('open');
    var c = stGet(); if (!c || Date.now() - c.at > 60000) IsatAccount.rpc('act_me', {}).then(stSet, function () { });
    setTimeout(function () { document.addEventListener('click', outPop, true); document.addEventListener('keydown', escPop); addEventListener('resize', placePop); addEventListener('scroll', placePop, true); }, 0);
  }
  function closePop() {
    if (!fpop) return;
    fpop.remove(); fpop = null;
    document.removeEventListener('click', outPop, true); document.removeEventListener('keydown', escPop); removeEventListener('resize', placePop); removeEventListener('scroll', placePop, true);
    if (fbtn) { fbtn.setAttribute('aria-expanded', 'false'); fbtn.classList.remove('open'); }
  }
  function outPop(e) { if (fpop && !fpop.contains(e.target) && !(fbtn && fbtn.contains(e.target))) closePop(); }
  function escPop(e) { if (e.key === 'Escape') { closePop(); if (fbtn) fbtn.focus(); } }

  // You: the round initial that opens Me. Home, Mocks, Me and the other hub pages draw it themselves (.me); the Practice
  // and Battle brand bars get it here, so every header ends the same way. The mock's own screens keep their Night button.
  function initial() {
    var n = ''; try { n = localStorage.getItem('isatprep:name') || ''; } catch (e) { }
    if (!n.trim() && window.IsatAccount && IsatAccount.me()) n = IsatAccount.displayName();
    return (n.trim().charAt(0) || '?').toUpperCase();
  }
  function paintMe() {
    if (page !== 'practice.html' && page !== 'battle.html') return;
    var top = document.querySelector('#app.stk .brandbar');
    if (!top || top.querySelector('.isat-me')) return;
    var a = document.createElement('a'); a.className = 'isat-me'; a.href = 'profile.html'; a.setAttribute('aria-label', 'Your profile'); a.textContent = initial();
    placeIcon(top, a);
  }
  // Community on phones: a round people icon in the header, after Ranks (wide screens have it in the header links)
  function paintCm() {
    var top = headerEl();
    if (!top || top.querySelector('.isat-cm')) return;
    var a = document.createElement('a'); a.className = 'isat-cm' + (ACTIVE === 'community' ? ' on' : ''); a.href = 'community.html';
    a.setAttribute('aria-label', 'Community'); if (ACTIVE === 'community') a.setAttribute('aria-current', 'page');
    a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + CM_ICON + '</svg>';
    placeIcon(top, a);
  }
  // The section links in the brand bar of the mock, Practice and Battle screens (shown from 900px, like the hub pages' .dnav)
  function dnavHtml() {
    return TABS.map(function (t) { return '<a href="' + t.href + '"' + (t.id === ACTIVE ? ' class="on" aria-current="page"' : '') + '>' + t.label + '</a>'; }).join('');
  }
  function paintNav() {
    var top = document.querySelector('#app.stk .brandbar');
    if (!top || top.querySelector('.dnav')) return;
    var n = document.createElement('nav'); n.className = 'dnav'; n.setAttribute('aria-label', 'Main'); n.innerHTML = dnavHtml();
    var wm = top.querySelector(':scope > .wordmark');
    top.insertBefore(n, wm ? wm.nextSibling : top.firstChild);
  }
  if (IN_DOCK) addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest && e.target.closest('a[href]'); if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    var u; try { u = new URL(a.getAttribute('href'), location.href); } catch (er) { return; }
    if (u.origin !== location.origin) return;
    e.preventDefault();
    if (/\/messages\.html$/i.test(u.pathname)) { u.searchParams.set('dock', '1'); location.href = u.href; return; }    // stays in the dock
    try { var d = parent.document, x = d.createElement('a'); x.href = u.href; x.style.display = 'none'; d.body.appendChild(x); x.click(); x.remove(); }
    catch (er) { window.open(u.href, '_parent'); }
  });
  var appR = document.getElementById('app');
  if (appR && window.MutationObserver) new MutationObserver(function () { if (!IN_DOCK) { paintNav(); paintFire(); paintRk(); paintCm(); paintMe(); paintHl(false); } }).observe(appR, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  if (!IN_DOCK) { paintNav(); paintFire(); paintRk(); paintCm(); paintMe(); paintHl(false); }

  // Sunday tournament badges and the week's gold / silver / bronze frame on a profile (supabase/phase4.sql → tn_awards_of).
  // box: the profile's .idrow (avatar + name); tg: their Telegram id, or null for your own.
  function awards(box, tg) {
    if (!box || !accountsOn() || !IsatAccount.rpc) return;
    IsatAccount.rpc('tn_awards_of', { p_id: tg == null ? null : tg }).then(function (a) {
      if (!a || !box.isConnected) return;
      var av = box.querySelector('.me.big'), chips = [];
      if (av && a.frame) { av.classList.add('fr-' + a.frame); av.setAttribute('title', { gold: 'Sunday champion this week', silver: '2nd in this week’s Sunday tournament', bronze: '3rd in this week’s Sunday tournament' }[a.frame]); }
      if (a.champ) chips.push('<span class="aw aw-champ">🏆 Sunday champion' + (a.champ > 1 ? ' ×' + a.champ : '') + '</span>');
      if (a.top3) chips.push('<span class="aw aw-top3">🏅 Sunday top 3' + (a.top3 > 1 ? ' ×' + a.top3 : '') + '</span>');
      if (a.sprint) chips.push('<span class="aw aw-sprint">⚡ Sprint winner' + (a.sprint > 1 ? ' ×' + a.sprint : '') + '</span>');
      if (!chips.length || box.querySelector('.aw-row')) return;
      var row = document.createElement('div'); row.className = 'aw-row'; row.innerHTML = chips.join('');
      var h = box.querySelector('h1'); if (h) h.insertAdjacentElement('afterend', row); else box.appendChild(row);
    }, function () { });
  }
  window.IsatNav = { show: show, tabs: TABS, refreshBadge: refreshBadge, alert: alertMsg, chime: chime, soundOn: soundOn, setSound: setSound, place: placeIcon,
    places: places, paintRank: function () { if (!IN_DOCK) paintRk(true); },
    act: act, streak: stNow, setStreak: stSet, awards: awards, wkMonday: wkMonday, tzDay: tzDay };
})();
