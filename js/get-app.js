/* isatprep · Get the app page (app.html). How to add isatprep to a home screen on iPhone, Android and computers
   (manifest.webmanifest and sw.js make the site installable; js/install.js asks inside the app at good moments).
   Here: the visitor's own device gets the dark card and a "Your device" tag, and where the browser offers an install
   box (Android, Chrome and Edge on computers: beforeinstallprompt) an "Install isatprep" button opens it. */
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var IPAD = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var IOS = IPAD || /iPhone|iPod/.test(ua);
  var ANDROID = /Android/.test(ua);
  function standalone() { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; } }

  var mine = document.getElementById(IOS ? 'pIos' : ANDROID ? 'pAndroid' : 'pDesk');
  if (mine) {
    mine.classList.add('main');
    var tag = mine.querySelector('.tag'); if (tag) tag.hidden = false;
    if (matchMedia('(max-width: 899px)').matches && mine.parentNode.firstElementChild !== mine) mine.parentNode.insertBefore(mine, mine.parentNode.firstElementChild);   // phones: your device first
  }
  if (standalone()) { document.getElementById('inApp').hidden = false; return; }

  var row = document.getElementById('installRow'), btn = document.getElementById('installBtn'), box = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); box = e; row.hidden = false; });
  window.addEventListener('appinstalled', function () { box = null; row.hidden = true; try { localStorage.setItem('isatprep:app:installed', String(Date.now())); } catch (e) { } });
  btn.addEventListener('click', function () {
    if (!box) return;
    var b = box; box = null;
    try { b.prompt(); } catch (e) { return; }
    b.userChoice.then(function () { row.hidden = true; }, function () { row.hidden = true; });   // a box opens once; Chrome offers it again later
  });
  if ('serviceWorker' in navigator && window.isSecureContext) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { }); });
})();
