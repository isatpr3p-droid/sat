/* isatprep · Telegram accounts.
   Every page waits for IsatGate(fn) before drawing itself. With  accounts: false  in config.js, fn runs at once
   (the site works as before, progress stays on the device). With  accounts: true :
     • a visitor without a session is sent to the landing page at the site's root (./?next=<page>), which logs them in with
       Google (anyone; supabase/google.sql) or Telegram (the isatprep bot checks that they are in the marathon group and
       confirms the login; Edge Function "isatprep", see supabase/functions/isatprep). Everyone signed in gets every page
       except the daily mock and check.html, which need a marathon member (they show the 'mocks' screen otherwise);
     • mock results, Practice progress, active days and the name are copied between this device and the account
       (acct_* functions in supabase/accounts.sql), and old results from the results sheet come in on the first login;
     • the question files are locked (.enc); IsatAccount.loadContent() asks the server for this member's key and
       unlocks them in the browser. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  // Try accounts in one browser before switching them on for everyone: open any page with ?accounts=test
  // (and ?accounts=off to stop). Only this browser is affected; the locked .enc files are on the site either way.
  var TEST = (function () {
    try {
      var m = location.search.match(/[?&]accounts=(test|off)\b/);
      if (m) { if (m[1] === 'test') localStorage.setItem('isatprep:accounts-test', '1'); else localStorage.removeItem('isatprep:accounts-test'); }
      return localStorage.getItem('isatprep:accounts-test') === '1';
    } catch (e) { return false; }
  })();
  var ON = (!!CFG.accounts || TEST) && !!CFG.supabaseUrl && !!CFG.supabaseKey;
  var FN = (CFG.supabaseUrl || '') + '/functions/v1/isatprep';
  var SB_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.js';
  var CACHE = 'isatprep:acct', OWNER = 'isatprep:owner';
  var OFFLINE_DAYS = 7;          // a member can keep using the site offline this long after the last check

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function del(k) { try { localStorage.removeItem(k); } catch (e) { } }
  function json(k) { try { var r = get(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function timeout(p, ms) { return Promise.race([p, wait(ms).then(function () { throw new Error('timeout'); })]); }

  /* ------------------------------------------------------------------ Supabase client (shared with Battle) */
  var sbP = null;
  function client() {
    if (sbP) return sbP;
    sbP = new Promise(function (res, rej) {
      var go = function () {
        try {
          res(window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { storageKey: 'isatprep-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' } }));
        } catch (e) { sbP = null; rej(e); }
      };
      if (window.supabase && window.supabase.createClient) return go();
      var s = document.createElement('script'); s.src = SB_LIB; s.async = true;
      s.onload = go; s.onerror = function () { sbP = null; if (s.parentNode) s.parentNode.removeChild(s); rej(new Error('offline')); };
      document.head.appendChild(s);
    });
    return sbP;
  }
  function session() { return client().then(function (sb) { return sb.auth.getSession(); }).then(function (r) { return (r.data && r.data.session) || null; }); }
  function rpc(fn, args) {
    return client().then(function (sb) { return sb.rpc(fn, args || {}); }).then(function (r) {
      if (r.error) { var e = new Error(String(r.error.message || 'error')); e.raw = r.error; throw e; }
      return r.data;
    });
  }
  function callFn(body, token) {
    return fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseKey, Authorization: 'Bearer ' + (token || CFG.supabaseKey) }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { d._status = r.status; return d; }); });
  }

  /* ------------------------------------------------------------------ who is logged in */
  // { tg_id, username, first_name, last_name, member, checked_at, is_admin, kind }
  // kind 'google': signed in with Google (tg_id < 0, no Telegram). member = in the marathon group and channel, which
  // only daily mocks need; every signed-in account gets Practice, Vocabulary, Battle, Community and Messages.
  var ME = json(CACHE);
  function remember(me) { ME = me || null; if (me) set(CACHE, JSON.stringify(me)); else del(CACHE); }
  function isGoogle(me) { return !!(me && (me.kind === 'google' || +me.tg_id < 0)); }
  function freshEnough(me) { return !!me && (isGoogle(me) || (me.checked_at && Date.now() - Date.parse(me.checked_at) < OFFLINE_DAYS * 864e5)); }
  // Pages that need a marathon member: the daily mock and its result check.
  function pageName() { return (location.pathname.split('/').pop() || 'index.html').toLowerCase(); }
  function needsMember() { return /^(mock|check)\.html$/.test(pageName()); }
  function onWelcome() { return /^(index|login)\.html$/.test(pageName()); }   // the landing page (the site's root) and the Log in page
  // Logged out: the landing page, which brings the visitor back here after logging in.
  function toWelcome() {
    var here = pageName() + location.search + location.hash;
    var next = /^(mock\.html|home\.html)$/.test(here) ? '' : '?next=' + encodeURIComponent(here);
    location.replace('./' + next);
  }
  function nextPage() {
    var n = ''; try { n = new URLSearchParams(location.search).get('next') || ''; } catch (e) { }
    return /^[a-z0-9-]+\.html([?#][^\s]*)?$/i.test(n) && !/^(welcome|index|login)\.html/i.test(n) ? n : 'home.html';   // never back to the landing or Log in page
  }
  function displayName(me) { me = me || ME; return me ? ((me.first_name || '') + (me.last_name ? ' ' + me.last_name : '')).trim() : ''; }

  // A device used by someone else before: clear their progress before this person's comes in.
  var PERSONAL = /^isatprep:(attempt:|practice:|days$|name$|tg$|battle:|import|ck:|unlock:|lessons$)/;
  function clearPersonal() {
    var ks = []; try { for (var i = 0; i < localStorage.length; i++) ks.push(localStorage.key(i)); } catch (e) { }
    ks.forEach(function (k) { if (k && PERSONAL.test(k)) del(k); });
  }
  function claimDevice(me) {
    var o = get(OWNER);
    if (o && o !== String(me.tg_id)) { clearPersonal(); set(OWNER, String(me.tg_id)); return true; }
    if (!o) set(OWNER, String(me.tg_id));
    return false;
  }

  /* ------------------------------------------------------------------ sync between this device and the account */
  var LAST = null;     // last acct_pull() result (Me page shows claims from it)
  function attemptKeys() {
    var out = []; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf('isatprep:attempt:') === 0) out.push(k); } } catch (e) { }
    return out;
  }
  function fromSheet(row) {
    var d = row.data || {}, fin = Date.parse(row.finished_at || d.finishedAt || '') || null;
    return { v: 1, testId: row.test_id, deviceId: get('isatprep:device') || 'account', student: { name: d.name || displayName(), telegram: (ME && ME.username) || '' },
      status: 'done', stage: null, mods: {}, routes: {}, breakEndsAt: null, startedAt: Date.parse(d.startedAt || '') || null, finishedAt: fin,
      result: { total: row.total, rw: row.rw, math: row.math }, submission: null, ui: { timerHidden: false }, gate: null,
      integrity: { fsExits: 0, saveExits: 0 }, imported: { source: 'sheet', routes: d.routes || {}, answers: d.answers || '' } };
  }
  function mergePractice(local, remote) {
    if (!remote || !remote.at) return local;
    if (!local || !local.at) return remote;
    var at = {}, ks = {};
    Object.keys(local.at).concat(Object.keys(remote.at)).forEach(function (k) { ks[k] = 1; });
    Object.keys(ks).forEach(function (k) {
      var a = local.at[k], b = remote.at[k];
      if (!a || !b) { at[k] = a || b; return; }
      if ((a.when || 0) !== (b.when || 0)) at[k] = (a.when || 0) > (b.when || 0) ? a : b;
      else at[k] = a.s ? a : b;
    });
    var out = JSON.parse(JSON.stringify(local)); out.at = at;
    if (!out.user && remote.user) out.user = remote.user;
    // the per-skill summary Practice keeps for the Me page (P.sum in js/practice.js): the newer one of each section
    var rs = remote.sum || {}, os = out.sum || {};
    ['rw', 'math'].forEach(function (s) { if (rs[s] && rs[s].r && (!os[s] || (rs[s].at || 0) > (os[s].at || 0))) os[s] = rs[s]; });
    if (os.rw || os.math) out.sum = os;
    return out;
  }
  var syncing = null;
  function sync(opts) {
    if (!ON || !ME) return Promise.resolve(null);
    if (syncing) return syncing;
    syncing = timeout(rpc('acct_pull'), 12000).then(function (pull) {
      LAST = pull || {};
      var server = {};
      (LAST.attempts || []).forEach(function (a) { server[a.test_id] = a; });
      // an admin allowed a retake (supabase/retake.sql): forget this device's copy of the old attempt
      (LAST.resets || []).forEach(function (r) {
        var k = 'isatprep:attempt:' + r.test_id, local = json(k);
        if (local && !server[r.test_id] && (local.startedAt || 0) < Date.parse(r.at)) del(k);
      });
      // server → device
      Object.keys(server).forEach(function (id) {
        var row = server[id], k = 'isatprep:attempt:' + id, local = json(k);
        if (local && (local.status === 'testing' || local.status === 'done')) return;      // never replace what this device has
        if (row.source === 'site' && row.data && row.data.v === 1 && row.data.testId === id) set(k, JSON.stringify(row.data));
        else if (row.source === 'sheet') set(k, JSON.stringify(fromSheet(row)));
      });
      // device → server: finished mocks the account doesn't have yet
      var pushes = [];
      attemptKeys().forEach(function (k) {
        var a = json(k); if (!a || a.v !== 1 || a.status !== 'done' || !a.result || a.imported) return;
        var row = server[a.testId];
        if (row && row.source === 'site' && Date.parse(row.finished_at || '') === a.finishedAt) return;
        pushes.push(rpc('acct_save_attempt', { p_test: a.testId, p_data: a, p_total: a.result.total | 0, p_rw: a.result.rw | 0, p_math: a.result.math | 0,
          p_finished: a.finishedAt ? new Date(a.finishedAt).toISOString() : null }).catch(function () { }));
      });
      // Practice, active days, name
      var pr = LAST.progress || {}, P = json('isatprep:practice:v1'), merged = mergePractice(P, pr.practice);
      if (merged && merged !== P) set('isatprep:practice:v1', JSON.stringify(merged));
      var days = {}; (json('isatprep:days') || []).concat(pr.days || []).forEach(function (d) { if (/^\d{4}-\d\d-\d\d$/.test(d)) days[d] = 1; });
      var dl = Object.keys(days).sort().slice(-400); if (dl.length) set('isatprep:days', JSON.stringify(dl));
      var nm = get('isatprep:name') || pr.name || displayName(); if (nm && !get('isatprep:name')) set('isatprep:name', nm);
      if (ME.username) set('isatprep:tg', ME.username);
      pushes.push(rpc('acct_save_progress', { p_practice: merged || null, p_days: dl.length ? dl : null, p_name: nm || null }).catch(function () { }));
      return Promise.all(pushes).then(function () { set('isatprep:acct:synced', String(Date.now())); return LAST; });
    }).then(function (r) { syncing = null; return r; }, function (e) { syncing = null; if (!(opts && opts.quiet)) console.warn('isatprep: sync failed', e); return null; });
    return syncing;
  }

  /* ------------------------------------------------------------------ locked question files */
  function b64bytes(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function keyFor(file, force) {
    var ck = 'isatprep:ck:' + file, cached = !force && get(ck);
    if (cached) return Promise.resolve(cached);
    return session().then(function (s) {
      if (!s) throw codeErr('not_signed_in');
      return callFn({ action: 'keys', files: [file] }, s.access_token);
    }).then(function (d) {
      if (d.me) remember(d.me);
      if (d.error) throw codeErr(d.error);
      var k = d.keys && d.keys[file]; if (!k) throw codeErr('no_key');
      set(ck, k); return k;
    });
  }
  function codeErr(c) { var e = new Error(c); e.code = c; return e; }
  function gunzip(bytes) {
    if (!window.DecompressionStream) return Promise.reject(codeErr('old_browser'));
    var ds = new DecompressionStream('gzip');
    var out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
    return out.text();
  }
  function unlock(buf, keyB64) {
    var b = new Uint8Array(buf);
    if (b[0] !== 1 || b.length < 30) return Promise.reject(codeErr('bad_file'));
    return crypto.subtle.importKey('raw', b64bytes(keyB64), { name: 'AES-GCM' }, false, ['decrypt'])
      .then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(1, 13) }, k, b.subarray(13)); })
      .then(function (plain) { return gunzip(new Uint8Array(plain)); })
      .then(function (txt) { return JSON.parse(txt); });
  }
  // file: 'tests/<id>' or 'practice/bank-rw'.  ver: cache-busting value.
  function loadContent(file, ver) {
    var data = fetch(file + '.enc?v=' + encodeURIComponent(ver || ''), { cache: 'default' }).then(function (r) { if (!r.ok) throw codeErr('not_found'); return r.arrayBuffer(); });
    return Promise.all([data, keyFor(file)]).then(function (x) {
      return unlock(x[0], x[1]).catch(function () { return keyFor(file, true).then(function (k) { return unlock(x[0], k); }); });
    }).catch(function (e) {
      if (e && e.code === 'not_member' && needsMember()) showGate('mocks');
      if (e && e.code === 'not_signed_in') toWelcome();
      throw e;
    });
  }

  /* ------------------------------------------------------------------ the login screen */
  var gateEl = null, gateCb = null, poll = null;
  var ICON_TG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.9 4.3l-3.2 15.1c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.4-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.3 13 1.5 11.5c-1-.3-1-1 .2-1.5l18.9-7.3c.9-.3 1.6.2 1.3 1.6z"/></svg>';
  function gateHTML(state, info) {
    var group = CFG.telegramGroup ? '<a class="acct-btn ghost" href="' + esc(CFG.telegramGroup) + '" target="_blank" rel="noopener">Join the group</a>' : '';
    var channel = CFG.telegram ? '<a class="acct-btn ghost" href="' + esc(CFG.telegram) + '" target="_blank" rel="noopener">Subscribe to the channel</a>' : '';
    var head = '<header class="acct-top"><a class="acct-logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<a class="acct-x" href="home.html" aria-label="Back to Home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></a></header>';
    var body;
    if (state === 'waiting') {
      body = '<div class="cap acct-kick">Step 2 of 2</div><h1>Finish in Telegram</h1>' +
        '<p>Telegram opened the <b>@' + esc(info.bot || 'isatprep') + '</b> bot. Tap <b>Start</b>, then <b>Yes, log me in</b>.</p>' +
        '<div class="acct-pin"><span class="cap">The bot will show this code</span><b>' + esc(info.pin) + '</b></div>' +
        '<p class="acct-wait"><span class="acct-dot"></span>Waiting for Telegram…</p>' +
        '<div class="acct-row"><a class="acct-btn" href="' + esc(info.link) + '" target="_blank" rel="noopener">' + ICON_TG + 'Open Telegram again</a><button class="acct-btn ghost" data-acct="cancel">Start over</button></div>' +
        '<p class="acct-fine">Not in the group or the channel yet? The bot tells you which one and sends the link. Join, then tap <b>try again</b> in the bot.</p>';
    } else if (state === 'mocks' && isGoogle(ME)) {
      body = '<div class="cap acct-kick">Marathon members only</div><h1>Daily mocks are for the marathon</h1>' +
        '<p>Practice, Vocabulary, Battle and Community are yours with Google. The daily full SAT mocks, their scores and leaderboards are for members of our free Telegram marathon.</p>' +
        '<ol class="acct-steps"><li><b>Join the marathon group and our channel</b><span>Both are free. If you’re already in them, skip this.</span>' + (group || channel ? '<div class="acct-row">' + group + channel + '</div>' : '') + '</li>' +
        '<li><b>Log in with Telegram once</b><span>Your Google account gets linked to it, so your practice comes with you. After that, either button logs you in.</span><div><button class="acct-btn" data-acct="login">' + ICON_TG + 'Log in with Telegram</button></div></li></ol>' +
        '<p class="acct-fine"><a href="home.html">Back to Home</a></p>';
    } else if (state === 'left' || state === 'mocks') {
      body = '<div class="cap acct-kick">Members only</div><h1>Join the group and the channel</h1>' +
        '<p>Daily mocks are free for members of our SAT mock marathon' + (ME && ME.username ? ' (you’re logged in as <b>@' + esc(ME.username) + '</b>)' : '') + '. You need to be in <b>both</b> the marathon group and our Telegram channel. Join the one you’re missing, then check again.</p>' +
        '<div class="acct-row">' + group.replace('acct-btn ghost', 'acct-btn') + channel.replace('acct-btn ghost', 'acct-btn') + '<button class="acct-btn ghost" data-acct="recheck">I’ve joined, check again</button></div>' +
        '<p class="acct-fine"><a href="home.html">Back to Home</a> · <a href="#" data-acct="logout">Log out</a></p>';
    } else if (state === 'error') {
      body = '<div class="cap acct-kick">Something went wrong</div><h1>Couldn’t log you in</h1><p>' + esc(info && info.msg || 'Please check your connection and try again.') + '</p>' +
        '<div class="acct-row"><button class="acct-btn" data-acct="' + (info && info.retry || 'login') + '">Try again</button><button class="acct-btn ghost" data-acct="cancel">Back</button></div>';
    } else {
      body = '<div class="cap acct-kick">Daily SAT mock marathon</div><h1>Log in with Telegram</h1>' +
        '<p>isatprep is free for members of our Telegram group and channel. Every day there’s a full adaptive SAT mock, plus a question bank, an AI tutor and 1v1 battles.</p>' +
        '<ol class="acct-steps"><li><b>Join the marathon group and our channel</b><span>You need both. If you’re already in them, skip this.</span>' + (group || channel ? '<div class="acct-row">' + group + channel + '</div>' : '') + '</li>' +
        '<li><b>Log in with Telegram</b><span>Your scores, reviews and practice from before come back automatically.</span><div><button class="acct-btn" data-acct="login">' + ICON_TG + 'Log in with Telegram</button></div></li></ol>' +
        '<p class="acct-fine">We only see your Telegram name and username. Nothing is posted for you.</p>';
      body += '</main><section class="acct-live" id="acctLive" aria-label="Live from the marathon"></section><main hidden>';   // filled by liveTeaser()
    }
    return '<div class="acct-wrap">' + head + '<main class="acct-card" aria-live="polite">' + body + '</main><p class="acct-foot">Unofficial practice. SAT® is a trademark of College Board, which is not affiliated with this site.</p></div>';
  }
  function showGate(state, info) {
    if (state === 'login') { if (onWelcome() || guestOn) { hideGate(); return; } return toWelcome(); }   // logging in starts on the landing page (or stays on a guest page)
    if (!gateEl) {
      gateEl = document.createElement('div'); gateEl.className = 'acct-screen'; gateEl.setAttribute('role', 'dialog'); gateEl.setAttribute('aria-modal', 'true');
      document.body.appendChild(gateEl);
      document.body.classList.add('acct-locked');
    }
    gateEl.innerHTML = gateHTML(state, info);
    if (document.getElementById('acctLive')) liveTeaser();
  }
  // What members get, live (rk_teaser in supabase/ranks.sql): leaderboards, activity, chat. First names + initial only.
  var teaser = null;
  function liveTeaser() {
    var paint = function (t) {
      var el = document.getElementById('acctLive'); if (!el || !t) return;
      var c = t.counts || {}, mk = (t.mock || []), bt = (t.battle || []);
      var num = function (n, label) { return '<div class="al-n"><b>' + (+n || 0).toLocaleString('en-US') + '</b><span>' + label + '</span></div>'; };
      var rows = function (list, val) { return '<ol class="al-top">' + list.map(function (x) { return '<li><span class="al-p p' + x.pos + '">' + x.pos + '</span><span class="al-nm">' + esc(x.name) + '</span><b>' + val(x) + '</b></li>'; }).join('') + '</ol>'; };
      var cat = (window.SAT_CATALOG || []).filter(function (m) { return m.id === t.test; })[0];
      el.innerHTML = '<div class="cap acct-kick"><span class="al-dot"></span>Live from the marathon</div>' +
        '<div class="al-nums">' + num(c.active, 'active today') + num(c.mocks, 'mocks finished') + num(c.members, 'members') + '</div>' +
        '<div class="al-boards">' +
          (mk.length ? '<div><div class="cap">' + (cat ? 'Mock #' + cat.n : 'Latest mock') + ' · top 3</div>' + rows(mk, function (x) { return x.total; }) + '</div>' : '') +
          (bt.length ? '<div><div class="cap">Battle league · this week</div>' + rows(bt, function (x) { return x.pts + ' pts'; }) + '</div>' : '') +
        '</div>' +
        '<p class="al-chat"><b>' + (+c.messages || 0) + '</b> messages sent today · <b>' + (+c.posts || 0) + '</b> Community posts this week. Log in to see where you’d rank and to join the chat.</p>';
    };
    if (teaser) return paint(teaser);
    rpc('rk_teaser', {}).then(function (t) { teaser = t; paint(t); }, function () { var el = document.getElementById('acctLive'); if (el) el.remove(); });
  }
  function hideGate() { if (gateEl && gateEl.parentNode) gateEl.parentNode.removeChild(gateEl); gateEl = null; document.body.classList.remove('acct-locked'); }

  var PENDING = 'isatprep:login';
  function pending(v) { try { if (v === undefined) { var x = JSON.parse(sessionStorage.getItem(PENDING) || 'null'); return x && x.until > Date.now() ? x : null; } if (v) sessionStorage.setItem(PENDING, JSON.stringify(v)); else sessionStorage.removeItem(PENDING); } catch (e) { return null; } }
  function stopPoll() { if (poll) { clearTimeout(poll.t); poll.stop = true; poll = null; } }
  function startLogin() {
    stopPoll(); pending(null);
    // Open the Telegram tab right away (in the click), then point it at the bot once we have a code.
    var win = null; try { win = window.open('', '_blank'); } catch (e) { win = null; }
    // With a session (an anonymous Battle card, or a Google account to link), the server keeps it for this login.
    session().catch(function () { return null; }).then(function (s) {
      return callFn({ action: 'start' }, s ? s.access_token : null);
    }).then(function (d) {
      if (!d || !d.code || !d.bot) throw new Error(d && d.error || 'start');
      var info = { code: d.code, pin: d.pin, bot: d.bot, link: 'https://t.me/' + d.bot + '?start=' + d.code, until: Date.now() + 15 * 60000 };
      pending(info);                         // survives the page being left for Telegram (phones)
      waitFor(info);
      if (win && !win.closed) { try { win.location.href = info.link; } catch (e) { } } else { try { (window.top || window).location.assign(info.link); } catch (e) { try { location.assign(info.link); } catch (e2) { } } }   // top: Telegram can't open inside the music frame
    }).catch(function () {
      if (win && !win.closed) try { win.close(); } catch (e) { }
      showGate('error', { msg: 'Couldn’t reach the login server. Check your connection and try again.' });
    });
  }
  function waitFor(info) {
    stopPoll();
    showGate('waiting', info);
    var p = poll = { stop: false, code: info.code, until: info.until };
    var step = function () {
      if (p.stop) return;
      if (Date.now() > p.until) { stopPoll(); pending(null); return showGate('error', { msg: 'The login timed out. Tap Try again.' }); }
      rpc('acct_login_status', { p_code: p.code }).then(function (st) {
        if (p.stop) return;
        if (st === 'approved') { stopPoll(); pending(null); return finishLogin(p.code); }
        if (st === 'denied') { stopPoll(); pending(null); return showGate('login'); }
        if (st === 'expired' || st === 'used' || st == null) { stopPoll(); pending(null); return showGate('error', { msg: 'That login link expired. Tap Try again.' }); }
        p.t = setTimeout(step, document.hidden ? 4000 : 2000);
      }, function () { p.t = setTimeout(step, 4000); });
    };
    p.t = setTimeout(step, 1500);
  }
  function finishLogin(code) {
    callFn({ action: 'finish', code: code }).then(function (d) {
      if (d.error === 'not_member') return showGate('left');
      if (!d.token_hash) throw new Error(d.error || 'finish');
      return client().then(function (sb) {
        return sb.auth.verifyOtp({ token_hash: d.token_hash, type: 'magiclink' }).then(function (r) {
          if (r.error) return sb.auth.verifyOtp({ token_hash: d.token_hash, type: 'email' });
          return r;
        });
      }).then(function (r) {
        if (r.error || !r.data || !r.data.session) throw new Error('verify');
        // A Google account was linked to this Telegram account: same person, keep this device's progress.
        if (d.linked_from != null && get(OWNER) === String(d.linked_from)) set(OWNER, String(d.me.tg_id));
        return loggedIn(d.me);
      });
    }).catch(function () { showGate('error', { msg: 'The login didn’t finish. Tap Try again.' }); });
  }
  // After any login: claim the device, sync, then carry on (the landing page goes to the page the visitor came from).
  function loggedIn(me) {
    remember(me);
    if (onWelcome()) { claimDevice(me); return sync().then(function () { location.replace(nextPage()); }); }
    if (claimDevice(me)) { location.reload(); return; }
    return sync().then(function () { admit(me); });
  }
  function admit(me) {
    if (needsMember() && !(me && me.member)) return showGate('mocks');
    passGate();
  }

  /* Google (Supabase Auth, provider "google"; see GOOGLE_SETUP.md). Leaves for Google, comes back to
     the landing page (./?code=…), where finishGoogle() turns the code into a session and makes or finds the account. */
  function startGoogle(next) {
    var base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
    var back = base + (next && next !== 'home.html' ? '?next=' + encodeURIComponent(next) : '');
    return client().then(function (sb) {
      return sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back, queryParams: { prompt: 'select_account' } } });
    }).then(function (r) { if (r && r.error) throw r.error; });
  }
  function finishGoogle(code) {
    return client().then(function (sb) { return sb.auth.exchangeCodeForSession(code); }).then(function (r) {
      if (r.error || !r.data || !r.data.session) throw new Error('exchange');
      return rpc('acct_google_join');
    }).then(function (me) {
      if (!me) throw new Error('join');
      return loggedIn(me);
    });
  }
  // Landing page: a Telegram login in progress (phones leave for Telegram) → keep waiting ('waiting'). Logged in → stay
  // and show the page signed in ('in'), unless another page sent the visitor here (?next=…): then go on ('away').
  // No session → 'out'. A network error keeps the account this device already knows.
  function resume() {
    var pd = pending(); if (pd) { waitFor(pd); return Promise.resolve('waiting'); }
    return session().then(function (s) {
      if (!s || (s.user && s.user.is_anonymous)) return 'out';
      return timeout(rpc('acct_me'), 8000).then(function (me) {
        if (!me) return 'out';
        remember(me);
        if (nextPage() !== 'home.html') { location.replace(nextPage()); return 'away'; }
        return 'in';
      });
    }).catch(function () { return ME ? 'in' : 'out'; });
  }
  function recheck() {
    session().then(function (s) {
      if (!s) return toWelcome();
      return callFn({ action: 'me' }, s.access_token).then(function (d) {
        if (!d.me) return toWelcome();
        remember(d.me);
        return sync().then(function () { admit(d.me); });
      });
    }).catch(function () { showGate('error'); });
  }
  function logout() {
    stopPoll(); pending(null);
    client().then(function (sb) { return sb.auth.signOut(); }).catch(function () { }).then(function () {
      clearPersonal(); del(CACHE); del(OWNER); del('isatprep:acct:synced'); ME = null;
      location.href = './';
    });
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-acct]'); if (!b) return;
    ev.preventDefault();
    var a = b.getAttribute('data-acct');
    if (a === 'login') startLogin();
    else if (a === 'google') startGoogle(onWelcome() ? nextPage() : pageName() + location.search).catch(function () { showGate('error', { msg: 'Couldn’t open Google sign-in. Check your connection and try again.', retry: 'google' }); });
    else if (a === 'cancel') { stopPoll(); pending(null); showGate('login'); }
    else if (a === 'recheck') recheck();
    else if (a === 'logout') logout();
  });

  /* ------------------------------------------------------------------ the gate */
  var passed = false, waiting = [];
  function passGate() {
    hideGate();
    if (passed) return;
    passed = true;
    var w = waiting; waiting = [];
    w.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
  }
  // Fast path: a member already seen on this device in the last 12 hours gets the page at once; the login check and the
  // sync then run behind it (and the login screen covers the page if the check fails). Not on the mock page or the result
  // check, which need the server's copy of an attempt before drawing.
  function hasToken() { try { return !!localStorage.getItem('isatprep-auth'); } catch (e) { return false; } }
  function canFast() {
    if (needsMember() || !ME || !hasToken()) return false;
    return isGoogle(ME) || !!(ME.checked_at && Date.now() - Date.parse(ME.checked_at) < 12 * 3600e3);
  }
  function runGate() {
    var fast = canFast();
    if (fast) passGate();
    session().then(function (s) {
      if (!s || (s.user && s.user.is_anonymous)) { remember(null); var pd = pending(); return pd ? waitFor(pd) : asGuest(); }
      return timeout(rpc('acct_me'), 8000).then(function (me) {
        if (!me) { remember(null); return asGuest(); }
        remember(me);
        if (claimDevice(me)) { location.reload(); return; }
        if (!me.member && !isGoogle(me) && needsMember()) return recheck();     // maybe joined since the last check
        var stale = !isGoogle(me) && (!me.checked_at || Date.now() - Date.parse(me.checked_at) > 12 * 3600e3);
        if (stale) callFn({ action: 'me' }, s.access_token).then(function (d) { if (d.me) { remember(d.me); if (!d.me.member && needsMember()) showGate('mocks'); } }, function () { });
        var last = +get('isatprep:acct:synced') || 0;
        var s2 = Date.now() - last > 30000 ? timeout(sync({ quiet: true }), 8000).catch(function () { }) : Promise.resolve();
        return s2.then(function () { admit(me); if (fast) { try { window.dispatchEvent(new Event('isatprep:synced')); } catch (e) { } } });
      }, function () {
        // Offline or the server is slow: a member checked recently may carry on (e.g. reloading mid-test).
        if (freshEnough(ME)) return admit(ME);
        showGate('error', { msg: 'Couldn’t reach the server. Check your connection and reload.' });
      });
    }, function () {
      if (freshEnough(ME)) return admit(ME);
      showGate('error', { msg: 'Couldn’t load the login. Check your connection and reload.' });
    });
  }

  // A page that lets signed-out visitors in (Today's 10: the first 3 questions) passes guestFn; it runs instead of the
  // trip to the landing page. Signing in on that page later runs fn as usual.
  var guestFn = null, guestOn = false;
  function asGuest() {
    // nav.js asks first, so the check can finish before the page's own script (today.js, lessons.js…) has offered
    // its guest mode, e.g. when the login library is cached and the page script is still downloading: wait for all of them.
    if (!guestFn && document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', asGuest, { once: true }); return; }
    if (!guestFn) return toWelcome();
    var g = guestFn; guestFn = null; guestOn = true; g();
  }
  window.IsatGate = function (fn, guest) {
    if (!ON) { fn(); return; }
    if (passed) { fn(); return; }
    if (typeof guest === 'function') guestFn = guest;
    waiting.push(fn);
    if (waiting.length === 1) runGate();
  };
  window.IsatAccount = {
    on: function () { return ON; },
    protected: function () { return ON; },
    me: function () { return ME; },
    isMember: function () { return !ON || !!(ME && ME.member); },     // daily mocks need this
    isGoogle: function () { return isGoogle(ME); },
    google: !!CFG.googleLogin,
    // landing page (index.html) and the Log in page (login.html)
    resume: resume,
    loginTelegram: startLogin,
    loginGoogle: function () { return startGoogle(nextPage()); },
    finishGoogle: finishGoogle,
    showError: function (msg, retry) { showGate('error', { msg: msg, retry: retry }); },
    nextPage: nextPage,
    teaser: function () { return rpc('rk_teaser', {}); },
    username: function () { return ON && ME ? ME.username || '' : ''; },
    displayName: function () { return displayName(); },
    lastPull: function () { return LAST; },
    client: client,
    rpc: rpc,
    sync: function () { return sync({ quiet: true }); },
    loadContent: loadContent,
    logout: logout,
    claim: function (old, note) { return rpc('acct_claim', { p_old: old, p_note: note || '' }).then(function () { return sync({ quiet: true }); }); }
  };
  if (ON) {
    // Push new progress when the student leaves a page (Practice answers, a finished mock).
    document.addEventListener('visibilitychange', function () { if (document.hidden && passed && ME) sync({ quiet: true }); });
  }
})();
