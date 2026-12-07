/* isatprep · the tab bar on every page, plus the "active today" day log used for streaks.
   On Home, Mocks and Me the bar is always there. On the mock, Practice and Battle pages it shows only on their
   start/results screens (the ones with the brand header), never during a test, a practice set or a battle. */
(function () {
  'use strict';
  var TABS = [
    { id: 'home', href: 'home.html', label: 'Home', icon: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>' },
    { id: 'mocks', href: 'mocks.html', label: 'Mocks', icon: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>' },
    { id: 'practice', href: 'practice.html', label: 'Practice', icon: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>' },
    { id: 'vocab', href: 'vocab.html', label: 'Vocab', icon: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/><path d="M6.5 8h2M15.5 8h2M6.5 11h2M15.5 11h2"/>' },
    { id: 'battle', href: 'battle.html', label: 'Battle', icon: '<path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>' },
    // top: Ranks sits in the header tab row on wide screens; on phones it's the trophy button in the header (paintRk below)
    { id: 'ranks', href: 'ranks.html', label: 'Ranks', top: true, icon: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>' },
    { id: 'community', href: 'community.html', label: 'Community', icon: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/><path d="M8.5 10.5h7M8.5 14h4.5"/>' },
    // top: only in the page header's tab row (wide screens); phones reach Messages from the chat icon in the header
    { id: 'messages', href: 'messages.html', label: 'Messages', top: true, icon: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/>' },
    { id: 'me', href: 'profile.html', label: 'Me', icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>' }
  ];
  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  var ACTIVE = { 'home.html': 'home', 'mocks.html': 'mocks', 'index.html': 'mocks', '': 'mocks', 'practice.html': 'practice', 'vocab.html': 'vocab', 'battle.html': 'battle', 'ranks.html': 'ranks', 'community.html': 'community', 'user.html': 'community', 'messages.html': 'me', 'profile.html': 'me', 'admin.html': 'me' }[page] || '';
  var isHub = document.body && document.body.classList.contains('hub');

  function el() {
    var n = document.createElement('nav');
    n.className = 'isat-tabbar'; n.setAttribute('aria-label', 'Main');
    n.innerHTML = TABS.filter(function (t) { return !t.top; }).map(function (t) {
      return '<a href="' + t.href + '"' + (t.id === ACTIVE ? ' class="on" aria-current="page"' : '') + '>' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + t.icon + '</svg>' + t.label + '</a>';
    }).join('');
    return n;
  }
  var bar = el();

  function show(on) {
    var has = !!bar.parentNode;
    if (on && !has) document.body.appendChild(bar);
    if (!on && has) bar.parentNode.removeChild(bar);
    document.body.classList.toggle('has-tabbar', !!on);
  }

  if (isHub) show(true);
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
    f.href = 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap';
    document.head.appendChild(f);
  }

  // Messages: a chat icon with the unread count in the page header (.top), and a dot on the Me tab.
  // Only with Telegram accounts on (js/account.js); the count comes from dm_unread() in supabase/messages.sql.
  var unread = 0;
  var DM_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/></svg>';
  function accountsOn() { return !!(window.IsatAccount && IsatAccount.on() && IsatAccount.me()); }
  // The header that gets the Messages and Ranks icons: .top on Home/Mocks/Me/Community, or the brand bar of the mock,
  // Practice and Battle screens that show the bottom tab bar (that bar has no Messages or Ranks tab).
  function headerEl() { return document.querySelector('#app .top') || document.querySelector('#app.stk .brandbar'); }
  // The header icons always come in this order, whatever order the scripts add them in: Ranks, Messages, Music (js/xmas.js),
  // then you. On the mock, Practice and Battle brand bars they go before the page's own buttons (.rb-actions).
  var ORDER = ['isat-rk', 'isat-dm', 'isat-mu', 'isat-me', 'me'];
  function rankOf(n) { for (var i = 0; i < ORDER.length; i++) if (n.classList && n.classList.contains(ORDER[i])) return i; return -1; }
  function placeIcon(host, el) {
    var r = rankOf(el), before = null, kids = host.children;
    for (var i = 0; i < kids.length; i++) if (rankOf(kids[i]) > r) { before = kids[i]; break; }
    if (!before && host.classList.contains('brandbar')) before = host.querySelector(':scope > .rb-actions') || host.querySelector(':scope > .theme-pill:not(.snd-pill)');
    host.insertBefore(el, before);
  }
  function paintDm() {
    if (!accountsOn()) return;
    var top = headerEl();
    if (top && !top.querySelector('.isat-dm')) {
      var a = document.createElement('a'); a.className = 'isat-dm'; a.href = 'messages.html';
      placeIcon(top, a);
    }
    var link = top && top.querySelector('.isat-dm');
    if (link) {
      link.setAttribute('aria-label', unread ? 'Messages, ' + unread + ' unread' : 'Messages');
      link.innerHTML = DM_ICON + (unread ? '<span class="isat-badge">' + (unread > 9 ? '9+' : unread) + '</span>' : '');
    }
    var tabLink = document.querySelector('#app .dnav a[href="messages.html"]');   // header tab row: count next to "Messages"
    if (tabLink) tabLink.innerHTML = 'Messages' + (unread ? '<span class="isat-count">' + (unread > 9 ? '9+' : unread) + '</span>' : '');
    var meTab = bar.querySelector('a[href="profile.html"]');
    if (meTab) {
      var dot = meTab.querySelector('.isat-dot');
      if (unread && !dot) { dot = document.createElement('i'); dot.className = 'isat-dot'; dot.setAttribute('aria-hidden', 'true'); meTab.appendChild(dot); }
      if (!unread && dot) dot.remove();
    }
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
    if (quietHost()) return;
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
  if (window.IsatGate && window.IsatAccount && IsatAccount.on()) {
    IsatGate(function () {
      refreshBadge(); beat();
      setInterval(function () { if (!document.hidden || (window.Notification && Notification.permission === 'granted')) refreshBadge(); }, 30000);
      setInterval(beat, 90000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) { refreshBadge(); beat(); } });
      var appEl = document.getElementById('app');
      if (appEl && window.MutationObserver) new MutationObserver(function () { var h = headerEl(); if ((h && !h.querySelector('.isat-dm')) || (unread && appEl.querySelector('.dnav') && !appEl.querySelector('.dnav .isat-count'))) paintDm(); }).observe(appEl, { childList: true, subtree: true });
    });
  }

  // Ranks: a trophy button in the page header on phones (the header tab row shows "Ranks" on wide screens)
  var TROPHY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + TABS.filter(function (t) { return t.id === 'ranks'; })[0].icon + '</svg>';
  function paintRk() {
    var top = headerEl();
    if (!top || top.querySelector('.isat-rk')) return;
    var a = document.createElement('a'); a.className = 'isat-rk' + (ACTIVE === 'ranks' ? ' on' : ''); a.href = 'ranks.html'; a.setAttribute('aria-label', 'Ranks'); a.innerHTML = TROPHY;
    placeIcon(top, a);
  }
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
  var appR = document.getElementById('app');
  if (appR && window.MutationObserver) new MutationObserver(function () { paintRk(); paintMe(); }).observe(appR, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  paintRk(); paintMe();

  window.IsatNav = { show: show, tabs: TABS, refreshBadge: refreshBadge, alert: alertMsg, chime: chime, soundOn: soundOn, setSound: setSound, place: placeIcon };
})();
