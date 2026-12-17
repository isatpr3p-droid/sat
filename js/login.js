/* isatprep · Log in page (login.html): the landing page's two ways in, on a page of their own, so search results and
   links can point straight at logging in. The buttons use account.js ([data-acct="google"] / [data-acct="login"] /
   [data-acct="logout"]). account.js treats this page like the landing page (onWelcome): a finished Telegram login goes
   on to ?next=… or Home, and a Google sign-in comes back to the landing page, which finishes it. Signed-in visitors
   see "Open isatprep" in place of the buttons ([data-in] / [data-out], css/welcome.css). */
(function () {
  'use strict';
  var A = window.IsatAccount, CFG = window.SAT_CONFIG || {};
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  if (!(A && A.google)) $$('[data-google]').forEach(function (el) { el.hidden = true; });
  var grp = document.getElementById('grpLink'); if (grp) { if (CFG.telegramGroup) grp.href = CFG.telegramGroup; else grp.removeAttribute('href'); }
  var ch = document.getElementById('chLink'); if (ch && CFG.telegram) ch.href = CFG.telegram;

  function signedIn(me) {
    if (!me) return;
    document.body.classList.add('wl-in');
    var name = (A.displayName() || (me.username ? '@' + me.username : '')).trim();
    $$('[data-me-name]').forEach(function (el) { el.textContent = name || 'you'; });
    $$('[data-me-i]').forEach(function (el) { el.textContent = (name.replace('@', '').charAt(0) || '·').toUpperCase(); });
  }
  if (A && A.on()) {
    if (A.me()) signedIn(A.me());   // this device knows the account: show it signed in straight away, then check
    A.resume().then(function (st) {
      if (st === 'in') signedIn(A.me());
      else if (st === 'out') document.body.classList.remove('wl-in');
    });
  }
})();
