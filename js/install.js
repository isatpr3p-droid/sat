/* isatprep · the phone app (loaded on Home, Today's 10 and Me; styles in css/install.css).
   1. "Add to home screen". manifest.webmanifest and sw.js make the site installable. Android and computers (Chrome, Edge)
      fire beforeinstallprompt: we keep it and ask at a good moment, right after Today's 10 with a streak of 2+ days
      (today.js calls IsatInstall.afterWin). iPhones have no install box, so there the button opens a short how-to.
      "Not now" waits 7 days. The Me page always has the row (hub.js: IsatInstall.rowsHTML() + IsatInstall.wire()).
   2. Streak reminders (web push). Only once SAT_CONFIG.pushKey is set (build/push/make-keys.mjs). A signed-in student turns
      them on (our own question first, then the browser's), the subscription is saved with push_save (supabase/push.sql), and
      the "push" edge function sends one at 20:00 on days the streak is about to end. On iPhone it works only inside the
      installed app; the iPhone how-to says so.
   Nothing here runs in the mock test page or the chat dock. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  var K = { later: 'isatprep:app:later', done: 'isatprep:app:installed', ask: 'isatprep:app:remind-later', saved: 'isatprep:app:push-saved' };
  var DAY = 864e5;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function waited(k, days) { return Date.now() - (+get(k) || 0) > days * DAY; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  var ua = navigator.userAgent || '';
  var IPAD = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var IOS = IPAD || /iPhone|iPod/.test(ua);
  // In-app browsers (Telegram, Instagram…) can't add to the home screen: the iPhone how-to starts with "Open in Safari".
  var INAPP = !!(window.TelegramWebviewProxy || window.TelegramWebview) || /Instagram|FBAN|FBAV|FB_IAB|Line\//.test(ua);
  var PHONE = IOS || /Android|Mobile/.test(ua);
  function standalone() { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; } }

  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; refreshRows(); });
  window.addEventListener('appinstalled', function () { set(K.done, String(Date.now())); deferred = null; refreshRows(); });
  function canInstall() { return !standalone() && (!!deferred || IOS); }

  /* ---------------------------------------------------------------- reminders (web push) */
  function me() { return window.IsatAccount && IsatAccount.on() && IsatAccount.me(); }
  function pushOk() {
    return !!(CFG.pushKey && me() && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
  }
  function bytes(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a;
  }
  // A subscription made with an older key would be refused by the push services: make a new one.
  function sameKey(sub) {
    try {
      var k = sub.options && sub.options.applicationServerKey; if (!k) return true;
      var a = new Uint8Array(k), b = bytes(CFG.pushKey); if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    } catch (e) { return true; }
  }
  function within(p, ms) { return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error('timeout')); }, ms); })]); }
  function reg() {
    return within(navigator.serviceWorker.getRegistration().then(function (r) { return r || navigator.serviceWorker.register('sw.js'); })
      .then(function () { return navigator.serviceWorker.ready; }), 8000);
  }
  function current() { return reg().then(function (r) { return r.pushManager.getSubscription(); }); }
  function device() { return (IOS ? (IPAD ? 'iPad' : 'iPhone') : /Android/.test(ua) ? 'Android' : 'Computer') + (standalone() ? ' app' : ''); }
  function save(sub) {
    var j = sub.toJSON(), k = j.keys || {}, m = me();
    return IsatAccount.rpc('push_save', { p_endpoint: j.endpoint, p_p256dh: k.p256dh, p_auth: k.auth, p_device: device() })
      .then(function () { if (m) set(K.saved, today() + ':' + m.tg_id); return sub; });
  }
  function fresh(r) { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(CFG.pushKey) }); }
  // Made with an older key: forget the old address on the server too, then make a new one.
  function renew(s, r) {
    return IsatAccount.rpc('push_drop', { p_endpoint: s.endpoint }).then(null, function () { })
      .then(function () { return s.unsubscribe(); }).then(function () { return r || reg(); }).then(fresh);
  }
  function subscribe() {
    // asked straight from the tap: iPhones only show the permission box for a tap
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error(p);
      return reg();
    }).then(function (r) {
      return r.pushManager.getSubscription().then(function (s) {
        if (s && !sameKey(s)) return renew(s, r);
        return s || fresh(r);
      });
    }).then(save);
  }
  function unsubscribe() {
    return current().then(function (s) {
      if (!s) return;
      return IsatAccount.rpc('push_drop', { p_endpoint: s.endpoint }).then(null, function () { }).then(function () { return s.unsubscribe(); });
    });
  }
  // Keep the server's copy right (push services renew addresses; another student may log in on this phone): once a day.
  function refresh() {
    if (!pushOk() || Notification.permission !== 'granted') return;
    var m = me(); if (get(K.saved) === today() + ':' + m.tg_id) return;
    current().then(function (s) {
      if (!s) return;
      if (!sameKey(s)) return renew(s).then(save);
      return save(s);
    }).then(null, function () { });
  }

  /* ---------------------------------------------------------------- the sheet */
  var SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="#0a7cff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/></svg>';
  var PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
  var COMPASS = '<svg viewBox="0 0 24 24" fill="none" stroke="#0a7cff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/></svg>';
  var BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
  var layer = null, mode = '', back = null;
  function open(m, html) {
    shut(true);
    mode = m; back = document.activeElement;
    layer = document.createElement('div');
    layer.className = 'ia-layer'; layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-labelledby', 'iaTitle');
    layer.innerHTML = '<div class="ia-dim" data-ia="later"></div><div class="ia-sheet"><i class="ia-grab" aria-hidden="true"></i>' + html + '</div>';
    document.body.appendChild(layer);
    layer.addEventListener('click', onSheet);
    document.addEventListener('keydown', onKey);
    var l = layer;
    requestAnimationFrame(function () { requestAnimationFrame(function () { l.classList.add('in'); }); });
    var b = layer.querySelector('.bn-btn'); if (b) setTimeout(function () { try { b.focus({ preventScroll: true }); } catch (e) { } }, 80);
  }
  function shut(now) {
    if (!layer) return;
    var l = layer; layer = null; mode = '';
    document.removeEventListener('keydown', onKey);
    l.classList.remove('in');
    if (now) l.remove(); else setTimeout(function () { l.remove(); }, 280);
    if (back && back.focus && document.contains(back)) try { back.focus({ preventScroll: true }); } catch (e) { }
  }
  function later() {
    if (mode === 'win' || mode === 'ios') set(K.later, String(Date.now()));
    if (mode === 'remind') set(K.ask, String(Date.now()));
    shut();
  }
  function onKey(e) { if (e.key === 'Escape') later(); }
  function onSheet(e) {
    var t = e.target.closest('[data-ia]'); if (!t) return;
    var a = t.getAttribute('data-ia');
    if (a === 'later') later();
    else if (a === 'ok') { set(K.later, String(Date.now())); shut(); }
    else if (a === 'add') install(t);
    else if (a === 'on') turnOn(t);
  }

  var tEl = null, tT = 0;
  function toast(msg) {
    if (!tEl) { tEl = document.createElement('div'); tEl.className = 'ia-toast'; tEl.setAttribute('role', 'status'); document.body.appendChild(tEl); }
    tEl.textContent = msg; tEl.classList.add('in');
    clearTimeout(tT); tT = setTimeout(function () { tEl.classList.remove('in'); }, 4000);
  }

  function winSheet(o) {
    var n = +o.streak || 0;
    var reminds = !!CFG.pushKey;
    open('win', '<div class="ia-badge"><span class="ia-flame" aria-label="' + n + '-day streak">🔥 ' + n + '</span><span class="ia-kick">Today’s 10 done' +
        (o.score != null ? ' · ' + o.score + ' of 10' : '') + '</span></div>' +
      '<h2 id="iaTitle">Keep your ' + n + '-day streak going.</h2>' +
      '<p>' + (PHONE ? 'Add isatprep to your home screen. It opens like an app' + (reminds ? ' and reminds you at 20:00 on days you haven’t played yet.' : ', one tap away.')
        : 'Install isatprep and it opens in its own window, one click from your dock or taskbar.') + '</p>' +
      '<button class="bn-btn" type="button" data-ia="add">' + (PHONE ? 'Add to home screen' : 'Install app') + '</button>' +
      '<button class="ia-later" type="button" data-ia="later">Not now</button>');
  }
  function iosSheet() {
    var steps = (INAPP ? '<li><span class="n">' + COMPASS + '</span><span>Open this page in Safari<small>Tap ⋯ or the compass icon, then Open in Safari</small></span></li>' : '') +
      '<li><span class="n">' + SHARE + '</span><span>Tap Share<small>On newer iPhones it’s inside the ⋯ menu</small></span></li>' +
      '<li><span class="n">' + PLUS + '</span><span>Choose Add to Home Screen<small>Scroll the list a little if you don’t see it</small></span></li>' +
      '<li><span class="n app"><img src="img/app-192.png" alt=""></span><span>Open isatprep from your home screen<small>' +
        (CFG.pushKey ? 'Log in once there, then you can turn on reminders' : 'Log in once there and you’re set') + '</small></span></li>';
    open('ios', '<h2 id="iaTitle">Add isatprep to your ' + (IPAD ? 'iPad' : 'iPhone') + '</h2><p>' + (INAPP ? 'A few taps, then it opens like an app.' : 'Two taps in Safari, then it opens like an app.') +
      '</p><ol class="ia-steps">' + steps + '</ol><button class="bn-btn" type="button" data-ia="ok">Got it</button>');
  }
  function remindSheet() {
    open('remind', '<div class="ia-bell">' + BELL + '</div><h2 id="iaTitle">Turn on streak reminders?</h2>' +
      '<p>One message at 20:00, only on days your streak is about to end. You can turn it off any time on the Me page.</p>' +
      '<button class="bn-btn" type="button" data-ia="on">Turn on</button><button class="ia-later" type="button" data-ia="later">Not now</button>');
  }
  function askReminders() { return pushOk() && Notification.permission === 'default' && waited(K.ask, 7) && !layer; }

  function install() {
    if (deferred) {
      var d = deferred; deferred = null;
      try { d.prompt(); } catch (e) { return shut(); }
      d.userChoice.then(function (c) {
        shut(true); refreshRows();
        if (c && c.outcome === 'accepted') {
          set(K.done, String(Date.now()));
          toast(PHONE ? 'Done. isatprep is on your home screen.' : 'Done. isatprep now opens in its own window.');
          if (askReminders()) setTimeout(remindSheet, 900);
        } else set(K.later, String(Date.now()));
      }, function () { shut(true); });
      return;
    }
    if (IOS) return iosSheet();
    shut(); refreshRows();
  }
  function turnOn(btn) {
    btn.disabled = true; btn.textContent = 'Turning on…';
    subscribe().then(function () {
      shut(); refreshRows();
      toast('Reminders are on. You’ll get one at 20:00 if today hasn’t counted yet.');
    }, function (e) {
      shut(); refreshRows();
      if (Notification.permission === 'denied') toast(IOS ? 'Notifications are off for isatprep. Turn them on in Settings → Notifications → isatprep.' : 'Notifications are blocked for isatprep. You can allow them in this browser’s site settings.');
      else if (/default/.test(String(e && e.message))) set(K.ask, String(Date.now()));
      else toast('Couldn’t turn reminders on. Try again from the Me page.');
    });
  }

  /* ---------------------------------------------------------------- when to ask */
  // Today's 10 just finished (today.js, only at the moment the last answer goes in; never when the page is opened again).
  function afterWin(o) {
    o = o || {};
    if (!me() || standalone() && !pushOk()) return;
    setTimeout(function () {
      if (layer) return;
      if (canInstall() && (+o.streak || 0) >= 2 && waited(K.later, 7)) return winSheet(o);
      // already the app (or this browser can't install): ask about reminders instead, where they work here
      if ((standalone() || !canInstall()) && askReminders()) remindSheet();
    }, 1500);
  }
  // Home, opened as the installed app: the first time, ask about reminders (on iPhone that's the only place they work).
  function onHome() {
    if (!standalone()) return;
    setTimeout(function () { if (askReminders()) remindSheet(); }, 1600);
  }

  /* ---------------------------------------------------------------- Me page rows */
  function rowsHTML() {
    return '<div class="setrow ia-row" data-ia-row="app"' + (canInstall() ? '' : ' hidden') + '><img class="ia-ico" src="img/app-192.png" alt="">' +
        '<span><b>isatprep app</b><small>' + (PHONE ? 'Open it from your home screen' + (CFG.pushKey ? ' and get a reminder at 20:00 before your streak ends.' : ', one tap away.')
          : 'Open it in its own window, one click from your dock or taskbar.') + '</small></span>' +
        '<button class="mini" type="button" data-ia="add">' + (PHONE ? 'Add' : 'Install') + '</button></div>' +
      '<div class="setrow ia-row" data-ia-row="push"' + (pushOk() ? '' : ' hidden') + '><span><b>Streak reminders</b><small data-ia-note>A notification on this ' +
        (PHONE ? 'phone' : 'computer') + ' at 20:00 on days your streak is about to end.</small></span>' +
        '<button class="switch" role="switch" data-ia="push" aria-checked="false" aria-label="Streak reminders" disabled></button></div>';
  }
  function refreshRows() {
    var app = document.querySelector('[data-ia-row="app"]'), push = document.querySelector('[data-ia-row="push"]');
    if (app) app.hidden = !canInstall();
    if (push) { push.hidden = !pushOk(); wire(); }
  }
  function wire() {
    var sw = document.querySelector('[data-ia="push"]'); if (!sw || !pushOk()) return;
    var note = document.querySelector('[data-ia-note]');
    if (Notification.permission === 'denied') {
      sw.setAttribute('aria-checked', 'false'); sw.disabled = true;
      if (note) note.textContent = IOS ? 'Notifications are off for isatprep in Settings → Notifications.' : 'Notifications are blocked for isatprep in this browser’s site settings.';
      return;
    }
    current().then(function (s) { sw.setAttribute('aria-checked', String(!!s && Notification.permission === 'granted')); sw.disabled = false; },
      function () { sw.disabled = false; });
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('.ia-row [data-ia]'); if (!t) return;
    var a = t.getAttribute('data-ia');
    if (a === 'add') install();
    if (a === 'push') {
      if (t.disabled) return;
      var on = t.getAttribute('aria-checked') === 'true';
      t.disabled = true;
      (on ? unsubscribe() : subscribe()).then(function () {
        t.setAttribute('aria-checked', String(!on)); t.disabled = false;
        toast(on ? 'Reminders are off on this device.' : 'Reminders are on. You’ll get one at 20:00 if today hasn’t counted yet.');
      }, function () { t.disabled = false; wire(); if (!on && Notification.permission !== 'denied') toast('Couldn’t turn reminders on. Try again.'); });
    }
  });

  var page = (location.pathname.split('/').pop() || '').toLowerCase();
  window.addEventListener('load', function () {
    setTimeout(refresh, 2500);
    if (page === 'home.html') onHome();
  });

  window.IsatInstall = { afterWin: afterWin, rowsHTML: rowsHTML, wire: wire, canInstall: canInstall, standalone: standalone,
    // for testing the sheets by hand from the console
    _win: winSheet, _ios: iosSheet, _remind: remindSheet };
})();
