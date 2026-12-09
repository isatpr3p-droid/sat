/* isatprep · Vocabulary page: choose a level, then play. Also the word list and saved words (#list, #saved).
   Words come from js/vocab-data.js (window.VOCAB). Progress stays on this device in isatprep:vocab:v1;
   the games (Word Match, Word Run) read and write it through window.IsatVocab. */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  var W = window.VOCAB || [];
  var TZ = CFG.timeZone || 'Asia/Tashkent';
  var KEY = 'isatprep:vocab:v1';
  var LEARN_DAYS = 3;                         // right on 3 different days = learned
  var LEVELS = [
    { n: 1, name: 'Easy', tag: 'Start here' },
    { n: 2, name: 'Medium', tag: 'A step up' },
    { n: 3, name: 'Hard', tag: 'The toughest SAT words' }
  ];

  /* ------------------------------------------------------------ helpers */
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function json(k) { try { var r = get(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var dayFmt; try { dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { dayFmt = null; }
  function dayKey(t) { var d = new Date(t || Date.now()); return dayFmt ? dayFmt.format(d) : d.toISOString().slice(0, 10); }
  function shiftDay(key, n) { var d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  /* ------------------------------------------------------------ progress store (shared with the games) */
  // P.w[i] = [right answers, last day right, different days right, wrong answers]
  function load() {
    var p = json(KEY);
    if (!p || p.v !== 1) p = { v: 1, lvl: 1, w: {}, saved: {}, best: {}, played: 0 };
    p.w = p.w || {}; p.saved = p.saved || {}; p.best = p.best || {};
    return p;
  }
  var P = load();
  function save() { set(KEY, JSON.stringify(P)); }
  function st(i) { return P.w[i] || [0, '', 0, 0]; }
  function learned(i) { return st(i)[2] >= LEARN_DAYS; }
  function shaky(i) { var s = st(i); return s[3] > 0 && s[2] < LEARN_DAYS; }
  function markActive() {                     // counts toward the site-wide streak (isatprep:days, also used by Home and Me)
    var d = dayKey(), days = json('isatprep:days') || [];
    if (days.indexOf(d) < 0) { days.push(d); days.sort(); set('isatprep:days', JSON.stringify(days.slice(-400))); }
  }
  function record(i, right) {
    var s = st(i).slice(), d = dayKey();
    if (right) { s[0]++; if (s[1] !== d) { s[1] = d; s[2]++; } } else s[3]++;
    P.w[i] = s; markActive();
  }
  function streak() {
    var seen = {}; (json('isatprep:days') || []).forEach(function (d) { seen[d] = 1; });
    var d = dayKey(), n = 0;
    if (!seen[d]) d = shiftDay(d, -1);       // today not played yet: the streak is still alive from yesterday
    while (seen[d]) { n++; d = shiftDay(d, -1); }
    return n;
  }
  function byLevel(l) { return W.filter(function (w) { return w.l === l; }); }
  function countLearned(list) { var n = 0; for (var i = 0; i < list.length; i++) if (learned(list[i].i)) n++; return n; }
  window.IsatVocab = {
    words: W, levels: LEVELS, load: function () { P = load(); return P; }, save: save, record: record, learned: learned,
    stat: st, level: function () { return P.lvl || 1; }, byLevel: byLevel, dayKey: dayKey,
    best: function (g) { return P.best[g] || 0; },
    setLevel: function (l) { P.lvl = l; save(); },
    shaky: shaky,
    setBest: function (g, v) { if (v > (P.best[g] || 0)) { P.best[g] = v; save(); return true; } return false; },
    toggleSave: function (i) { if (P.saved[i]) delete P.saved[i]; else P.saved[i] = 1; save(); return !!P.saved[i]; },
    isSaved: function (i) { return !!P.saved[i]; }
  };
  // Game pages (word-match.html, word-run.html) load this file only for the store above.
  if (document.body.getAttribute('data-page') !== 'vocab') return;

  /* ------------------------------------------------------------ shared bits */
  function name() {
    var n = (get('isatprep:name') || '').trim();
    if (!n) { var b = json('isatprep:battle:profile'); n = b && b.nick ? b.nick : ''; }
    return n.split(/\s+/)[0].slice(0, 24);
  }
  function header() {
    var nm = name(), tabs = (window.IsatNav && IsatNav.tabs) || [];
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '"' + (t.id === 'play' ? ' class="on" aria-current="page"' : '') + '>' + t.label + '</a>'; }).join('') + '</nav>' +
      '<a class="me" href="profile.html" aria-label="Your profile">' + esc((nm || '?').charAt(0).toUpperCase()) + '</a></header>';
  }
  function dots(l) { return '<span class="vl-dots l' + l + '" aria-hidden="true"><i></i><i></i><i></i></span>'; }
  var STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>';
  var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

  /* ------------------------------------------------------------ art for the game cards (drawn here, no image files) */
  function artRun() {
    return '<svg class="vg-art" viewBox="0 0 600 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<defs><linearGradient id="vrSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e2a20"/><stop offset=".62" stop-color="#1d5a40"/><stop offset="1" stop-color="#e9c46a"/></linearGradient>' +
      '<linearGradient id="vrRoad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3f3b"/><stop offset="1" stop-color="#1c1e1c"/></linearGradient>' +
      '<radialGradient id="vrSun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient></defs>' +
      '<rect width="600" height="260" fill="url(#vrSky)"/>' +
      '<circle cx="300" cy="120" r="90" fill="url(#vrSun)" opacity=".55"/><circle cx="300" cy="122" r="26" fill="#ffe3a0"/>' +
      // skyline
      '<g fill="#0b2219" opacity=".9"><rect x="0" y="92" width="44" height="60"/><rect x="48" y="70" width="30" height="82"/><rect x="82" y="102" width="40" height="50"/><rect x="128" y="80" width="26" height="72"/><rect x="158" y="108" width="54" height="44"/>' +
      '<rect x="392" y="96" width="46" height="56"/><rect x="442" y="66" width="28" height="86"/><rect x="474" y="100" width="42" height="52"/><rect x="520" y="78" width="34" height="74"/><rect x="558" y="104" width="42" height="48"/></g>' +
      '<g fill="#f6d77d" opacity=".75"><rect x="56" y="80" width="4" height="5"/><rect x="66" y="96" width="4" height="5"/><rect x="452" y="78" width="4" height="5"/><rect x="458" y="100" width="4" height="5"/><rect x="530" y="90" width="4" height="5"/><rect x="136" y="92" width="4" height="5"/></g>' +
      // ground + road in perspective
      '<polygon points="0,152 600,152 600,260 0,260" fill="#123b2a"/>' +
      '<polygon points="262,152 338,152 560,260 40,260" fill="url(#vrRoad)"/>' +
      '<g stroke="#f4f1e6" stroke-width="3" stroke-dasharray="14 12" opacity=".7"><line x1="287" y1="152" x2="190" y2="260"/><line x1="313" y1="152" x2="410" y2="260"/></g>' +
      '<g stroke="#e9c46a" stroke-width="3"><line x1="262" y1="152" x2="40" y2="260"/><line x1="338" y1="152" x2="560" y2="260"/></g>' +
      // three gates with word plates
      '<g class="vg-gates"><g transform="translate(300 160)">' +
        '<rect x="-74" y="-30" width="44" height="16" rx="3" fill="#fff"/><rect x="-24" y="-30" width="48" height="16" rx="3" fill="#2fb37a"/><rect x="30" y="-30" width="44" height="16" rx="3" fill="#fff"/>' +
        '<g stroke="#f4f1e6" stroke-width="2"><line x1="-72" y1="-14" x2="-72" y2="2"/><line x1="-32" y1="-14" x2="-32" y2="2"/><line x1="-22" y1="-14" x2="-22" y2="2"/><line x1="22" y1="-14" x2="22" y2="2"/><line x1="32" y1="-14" x2="32" y2="2"/><line x1="72" y1="-14" x2="72" y2="2"/></g>' +
        '<g fill="#1c1e1c" opacity=".55"><rect x="-66" y="-24" width="28" height="3" rx="1.5"/><rect x="38" y="-24" width="28" height="3" rx="1.5"/></g><rect x="-14" y="-24" width="28" height="3" rx="1.5" fill="#fff"/></g></g>' +
      // coins
      '<g fill="#f2c230" stroke="#b8860b" stroke-width="1.5"><circle cx="300" cy="196" r="5"/><circle cx="300" cy="214" r="6"/><circle cx="300" cy="236" r="7.5"/></g>' +
      // runner (from behind)
      '<g class="vg-runner" transform="translate(234 178)"><ellipse cx="0" cy="78" rx="22" ry="5" fill="#000" opacity=".3"/>' +
        '<path d="M-7 44 L-12 74" stroke="#1b2a4a" stroke-width="9" stroke-linecap="round"/><path d="M7 44 L14 70" stroke="#1b2a4a" stroke-width="9" stroke-linecap="round"/>' +
        '<rect x="-15" y="8" width="30" height="40" rx="10" fill="#e76f51"/><rect x="-11" y="12" width="22" height="26" rx="6" fill="#f4a261"/>' +
        '<path d="M-15 16 L-25 36" stroke="#e76f51" stroke-width="8" stroke-linecap="round"/><path d="M15 16 L24 32" stroke="#e76f51" stroke-width="8" stroke-linecap="round"/>' +
        '<circle cx="0" cy="-2" r="12" fill="#3d2b1f"/><path d="M-12 -4 a12 12 0 0 1 24 0 z" fill="#2fb37a"/></g>' +
      '</svg>';
  }
  function artMatch() {
    var L = [['mitigate', 1], ['candid', 0], ['futile', 0], ['ephemeral', 2]], R = [[0, 'honest'], [1, 'to ease'], [2, 'short-lived'], [0, 'hopeless']];
    var s = '<svg class="vg-art" viewBox="0 0 600 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<defs><linearGradient id="vmBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3efe3"/><stop offset="1" stop-color="#e2ecdf"/></linearGradient></defs>' +
      '<rect width="600" height="260" fill="url(#vmBg)"/>' +
      '<g opacity=".5" stroke="#d6d2c4"><path d="M0 52h600M0 104h600M0 156h600M0 208h600" /></g>';
    L.forEach(function (c, k) {
      var y = 34 + k * 52, cls = c[1] === 1 ? 'pick' : c[1] === 2 ? 'ok' : '';
      s += '<g transform="translate(120 ' + y + ')"><rect width="150" height="38" rx="8" fill="' + (cls === 'pick' ? '#141414' : cls === 'ok' ? '#2fb37a' : '#fff') + '" stroke="' + (cls ? 'none' : '#d6d2c4') + '"/>' +
        '<text x="75" y="24" text-anchor="middle" font-family="Geist, system-ui, sans-serif" font-weight="600" font-size="15" fill="' + (cls ? '#fff' : '#141414') + '">' + c[0] + '</text></g>';
    });
    R.forEach(function (c, k) {
      var y = 34 + k * 52, cls = c[0] === 1 ? 'tgt' : c[0] === 2 ? 'ok' : '';
      s += '<g transform="translate(330 ' + y + ')"><rect width="150" height="38" rx="8" fill="' + (cls === 'ok' ? '#2fb37a' : '#fff') + '" stroke="' + (cls === 'tgt' ? '#141414' : cls ? 'none' : '#d6d2c4') + '" stroke-width="' + (cls === 'tgt' ? 2 : 1) + '"/>' +
        '<text x="75" y="24" text-anchor="middle" font-family="Geist, system-ui, sans-serif" font-size="14" fill="' + (cls === 'ok' ? '#fff' : '#3d3d38') + '">' + c[1] + '</text></g>';
    });
    s += '<path d="M270 53 C 300 53, 300 105, 330 105" fill="none" stroke="#141414" stroke-width="2.5" stroke-dasharray="5 5"/><circle cx="270" cy="53" r="4.5" fill="#141414"/>' +
      '<g transform="translate(500 12)"><rect width="78" height="30" rx="15" fill="#141414"/><text x="39" y="20" text-anchor="middle" font-family="Geist, system-ui, sans-serif" font-weight="500" font-size="14" fill="#fff">0:42</text></g>' +
      '<g transform="translate(504 214)"><rect width="74" height="30" rx="15" fill="#fff" stroke="#d6d2c4"/><text x="37" y="20" text-anchor="middle" font-family="Geist, system-ui, sans-serif" font-weight="600" font-size="13" fill="#0f5c3e">×3 combo</text></g>' +
      '</svg>';
    return s;
  }

  /* ------------------------------------------------------------ the main page */
  function sample(list) {
    var picks = list.filter(function (w) { return w.w.length <= 11 && w.w.indexOf(' ') < 0; });
    var seed = 0; for (var i = 0; i < dayKey().length; i++) seed = (seed * 31 + dayKey().charCodeAt(i)) % 9973;
    var out = []; for (var k = 0; k < 3 && picks.length; k++) out.push(picks[(seed * (k + 7) * 131) % picks.length].w);
    return out.join(', ');
  }
  function levelCard(L) {
    var list = byLevel(L.n), n = countLearned(list), on = (P.lvl || 1) === L.n, pct = list.length ? n / list.length * 100 : 0;
    var rev = list.filter(function (w) { return shaky(w.i); }).length;
    return '<button class="vl' + (on ? ' on' : '') + '" data-lvl="' + L.n + '" role="radio" aria-checked="' + on + '">' +
      '<span class="vl-h"><b>' + L.name + '</b>' + dots(L.n) + '<span class="vl-ck">' + CHECK + '</span></span>' +
      '<span class="vl-m">' + fmt(list.length) + ' words · ' + L.tag + '</span>' +
      '<span class="vl-s">' + esc(sample(list)) + '…</span>' +
      '<span class="vl-bar"><i style="width:' + Math.max(pct, n ? 1.5 : 0).toFixed(1) + '%"></i></span>' +
      '<span class="vl-f"><span><b class="mono">' + fmt(n) + '</b> learned</span>' + (rev ? '<span class="vl-rev">' + rev + ' to review</span>' : '') + '</span></button>';
  }
  function gameCard(g) {
    var best = P.best[g.id] || 0;
    return '<article class="vg vg-' + g.id + '">' +
      '<div class="vg-pic">' + g.art + '</div>' +
      '<div class="vg-b"><div class="vg-h"><h3>' + g.name + '</h3>' + (g.soon ? '<span class="vg-best vg-soon">In the works</span>' : best ? '<span class="vg-best">Best <b class="mono">' + fmt(best) + '</b></span>' : '') + '</div>' +
      '<p>' + g.text + '</p><div class="vg-rules">' + g.rules.map(function (r) { return '<span>' + r + '</span>'; }).join('') + '</div>' +
      (g.soon ? '<span class="btn vg-play off" aria-disabled="true">Coming soon</span>'
        : '<a class="btn vg-play" href="' + g.href + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>Play</a>') +
      '</div></article>';
  }
  function renderMain() {
    var total = W.length, lrn = countLearned(W), sk = streak(), saved = Object.keys(P.saved).length;
    var L = LEVELS[(P.lvl || 1) - 1];
    var stat = function (lab, val, extra) { return '<div class="ms"><div class="cap">' + lab + '</div><div class="ms-v mono">' + val + '</div>' + extra + '</div>'; };
    var games = [
      { id: 'run', name: 'Word Run', href: 'word-run.html', art: artRun(),
        text: 'Read the meaning, then run through the gate with the right word. Dodge barriers, slide under bars, grab coins.',
        rules: ['← → or swipe to switch lanes', '↑ jump · ↓ slide', '3 lives'] },
      { id: 'match', name: 'Word Match', href: 'word-match.html', art: artMatch(),
        text: 'Boards of 6 words and 6 meanings. Match every pair to clear the board and buy more time on the 60-second clock.',
        rules: ['6 pairs a board', 'Board cleared +4 s', 'Mistake −3 s'] }
    ];
    document.getElementById('app').innerHTML = '<div class="wrap">' + header() +
      '<h1 class="hello">Play.<span>Battles and word games.</span></h1>' + battleCard() +
      '<h2 class="pl-h">Vocabulary<small>' + fmt(total) + ' SAT words. One counts as learned once you get it right on ' + LEARN_DAYS + ' different days.</small></h2>' +
      '<section class="mstats">' +
        stat('Learned', fmt(lrn) + '<small>/' + fmt(total) + '</small>', '<div class="mc-bar one"><i class="rw" style="width:' + (lrn / total * 100).toFixed(1) + '%"></i></div>') +
        stat('Streak', sk + '<small> day' + (sk === 1 ? '' : 's') + '</small>', '<small>' + (sk ? 'Play today to keep it' : 'Play a game to start one') + '</small>') +
        stat('Word Run', P.best.run ? fmt(P.best.run) : '—', '<small>Your best score</small>') +
        stat('Word Match', P.best.match ? fmt(P.best.match) : '—', '<small>Your best score</small>') +
      '</section>' +
      '<h2 class="vh"><span class="mono">1</span>Choose a level</h2>' +
      '<div class="vlv" role="radiogroup" aria-label="Level">' + LEVELS.map(levelCard).join('') + '</div>' +
      '<h2 class="vh"><span class="mono">2</span>Pick a game <small>' + L.name + ' words</small></h2>' +
      '<div class="vgames">' + games.map(gameCard).join('') + '</div>' +
      '<div class="vlinks">' +
        '<a class="vlink" href="#list"><span class="vlink-i">' + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l.9.9L6.5 5.3M4 12l.9.9 1.6-1.6M4 18l.9.9 1.6-1.6"/></svg>' +
          '</span><span><b>Word list</b><small>All ' + fmt(total) + ' words with meanings and examples</small></span>' + ARROW + '</a>' +
        '<a class="vlink" href="#saved"><span class="vlink-i">' + STAR + '</span><span><b>Saved words</b><small>' + (saved ? saved + ' saved' : 'Tap ☆ on any word to save it here') + '</small></span>' + ARROW + '</a>' +
      '</div>' +
      '<p class="foot">Your progress is saved on this device.</p></div>';
  }

  // The Play page's Battle card: your level and wins from this device's Battle profile, and the way in.
  function battleCard() {
    var B = json('isatprep:battle:profile'), n = B && B.battles || 0, chips = '';
    if (n) {
      var xp = B.xp || 0, lv = 1, need = 100; while (xp >= need) { xp -= need; lv++; need = 100 + 50 * (lv - 1); }
      var wk = window.IsatNav && IsatNav.places && IsatNav.places().week;      // your place in this week's league (js/ranks.js saves it)
      chips = '<div class="bn-chips">' + (wk && wk.pos ? '<span><a href="ranks.html#week">#' + wk.pos + ' this week</a></span>' : '') + '<span>Level ' + lv + '</span><span>' + (B.w || 0) + ((B.w || 0) === 1 ? ' win' : ' wins') + '</span><span>' + n + (n === 1 ? ' battle' : ' battles') + '</span></div>';
    }
    return '<section class="bn-card pl-battle"><div class="bn-kick"><span class="bn-live"></span>Battle</div>' +
      '<h2>' + (n ? 'Ready for another round?' : 'Beat a student at SAT questions.') + '</h2>' +
      '<p>Quick Match pairs you with someone at your level, and wins push your rank up. Or send a friend a link.</p>' + chips +
      '<a class="bn-btn" href="battle.html">' + (n ? 'Play a battle' : 'Start a battle') + ' <span aria-hidden="true">→</span></a>' +
      '<a class="pl-sun" href="sunday.html"><span class="pl-sun-i" aria-hidden="true">🏆</span><span class="pl-sun-t"><b>Sunday tournament</b><small>Every Sunday at 20:00 Tashkent. Sign up from Friday.</small></span><span aria-hidden="true">→</span></a></section>';
  }

  /* ------------------------------------------------------------ word list + saved words */
  var LIST = { q: '', lvl: 0, shown: 0, rows: [], open: -1 };
  var PAGE_SIZE = 60;
  function hl(text, word) {       // the word (and its forms) in bold inside an example
    var stem = word.length > 5 ? word.slice(0, word.length - (/e$/.test(word) ? 1 : 2)) : word;
    var re = new RegExp('\\b(' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[a-z]*)', 'i');
    return esc(text).replace(re, '<b>$1</b>');
  }
  function rowHtml(w) {
    var s = st(w.i), isOpen = LIST.open === w.i, sv = !!P.saved[w.i];
    var badge = learned(w.i) ? '<span class="vw-tag ok">Learned</span>' : s[2] ? '<span class="vw-tag">' + s[2] + '/' + LEARN_DAYS + '</span>' : '';
    var h = '<li class="vw' + (isOpen ? ' open' : '') + '" data-i="' + w.i + '">' +
      '<button class="vw-row" data-open="' + w.i + '" aria-expanded="' + isOpen + '"><span class="vw-w"><b>' + esc(w.w) + '</b><i>' + esc(w.p) + '</i></span>' +
      '<span class="vw-m">' + esc(w.m) + '</span>' + badge + dots(w.l) + '</button>' +
      '<button class="vw-star' + (sv ? ' on' : '') + '" data-star="' + w.i + '" aria-pressed="' + sv + '" aria-label="' + (sv ? 'Remove from saved' : 'Save word') + '">' + STAR + '</button>';
    if (isOpen) {
      h += '<div class="vw-d"><p class="vw-def">' + esc(w.m) + (w.n ? ' <span class="vw-n">Used with: <b>' + esc(w.n) + '</b></span>' : '') + '</p>' +
        (w.x.length ? '<ul class="vw-x">' + w.x.map(function (x) { return '<li>' + hl(x, w.w) + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="vw-meta">' + (w.a.length ? '<span><em>Opposite</em> ' + esc(w.a.join(', ')) + '</span>' : '') +
        (w.u ? '<span><em>O‘zbekcha</em> ' + esc(w.u) + '</span>' : '') +
        '<span><em>Level</em> ' + LEVELS[w.l - 1].name + '</span></div></div>';
    }
    return h + '</li>';
  }
  function filterRows(saved) {
    var q = LIST.q.trim().toLowerCase();
    return W.filter(function (w) {
      if (saved && !P.saved[w.i]) return false;
      if (LIST.lvl && w.l !== LIST.lvl) return false;
      if (!q) return true;
      return w.w.indexOf(q) === 0 || (q.length > 2 && (w.w.indexOf(q) >= 0 || w.m.toLowerCase().indexOf(q) >= 0));
    }).sort(function (a, b) {               // words that start with the search come first
      if (q) { var sa = a.w.indexOf(q) === 0 ? 0 : 1, sb = b.w.indexOf(q) === 0 ? 0 : 1; if (sa !== sb) return sa - sb; }
      return a.w < b.w ? -1 : a.w > b.w ? 1 : 0;
    });
  }
  function renderList(saved) {
    var app = document.getElementById('app');
    var chip = function (l, label, n) { return '<button class="chip" data-flvl="' + l + '" aria-pressed="' + (LIST.lvl === l) + '">' + label + ' <i>' + fmt(n) + '</i></button>'; };
    var base = saved ? W.filter(function (w) { return P.saved[w.i]; }) : W;
    app.innerHTML = '<div class="wrap">' + header() +
      '<a class="vback" href="#">' + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Play</a>' +
      '<h1 class="hello">' + (saved ? 'Saved words' : 'Word list') + '</h1>' +
      '<p class="sub">' + (saved ? 'Words you starred. Tap a word to see its meaning and examples.' : 'All ' + fmt(W.length) + ' words. Tap a word to see its meaning, examples and opposite.') + '</p>' +
      '<div class="vsearch"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>' +
        '<input id="vq" type="search" placeholder="Search a word or meaning" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(LIST.q) + '" aria-label="Search words"></div>' +
      '<div class="mfilt"><div class="chips" role="group" aria-label="Level">' + chip(0, 'All', base.length) +
        LEVELS.map(function (L) { return chip(L.n, L.name, base.filter(function (w) { return w.l === L.n; }).length); }).join('') + '</div></div>' +
      '<p class="vcount" id="vcount"></p><ul class="vwl" id="vwl"></ul><div id="vmore" class="vmore"></div>' +
      '</div>';
    LIST.rows = filterRows(saved); LIST.shown = 0; paintRows(true);
  }
  function paintRows(reset) {
    var ul = document.getElementById('vwl'); if (!ul) return;
    var from = reset ? 0 : LIST.shown, to = Math.min(LIST.rows.length, Math.max(LIST.shown + PAGE_SIZE, PAGE_SIZE));
    var html = ''; for (var k = from; k < to; k++) html += rowHtml(LIST.rows[k]);
    if (reset) ul.innerHTML = html; else ul.insertAdjacentHTML('beforeend', html);
    LIST.shown = to;
    var c = document.getElementById('vcount');
    if (c) c.textContent = LIST.rows.length ? fmt(LIST.rows.length) + ' word' + (LIST.rows.length === 1 ? '' : 's') : '';
    var more = document.getElementById('vmore');
    if (more) more.innerHTML = !LIST.rows.length ? '<div class="empty">' + (VIEW === 'saved' && !LIST.q ? 'No saved words yet. Tap ☆ next to a word to keep it here.' : 'No words match “' + esc(LIST.q) + '”.') + '</div>'
      : LIST.shown < LIST.rows.length ? '<button class="mini" data-more>Show more</button>' : '';
  }
  function repaintRow(i) {
    var li = document.querySelector('.vw[data-i="' + i + '"]'); if (!li) return;
    var w = W[i]; if (!w || w.i !== i) w = W.filter(function (x) { return x.i === i; })[0];
    li.outerHTML = rowHtml(w);
  }

  /* ------------------------------------------------------------ routing + events */
  var VIEW = 'main';
  function route() {
    var h = (location.hash || '').replace('#', '');
    var v = h === 'list' ? 'list' : h === 'saved' ? 'saved' : 'main';
    if (v !== VIEW) { LIST.q = ''; LIST.lvl = 0; LIST.open = -1; }
    VIEW = v; P = load();
    document.title = 'isatprep · ' + (v === 'list' ? 'Word list' : v === 'saved' ? 'Saved words' : 'Play');
    if (v === 'main') renderMain(); else renderList(v === 'saved');
    window.scrollTo(0, 0);
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target : null; if (!t) return;
    var b;
    if ((b = t.closest('[data-lvl]'))) { P.lvl = +b.getAttribute('data-lvl'); save(); renderMain(); var f = document.querySelector('.vl.on'); if (f) f.focus(); return; }
    if ((b = t.closest('[data-flvl]'))) { LIST.lvl = +b.getAttribute('data-flvl'); renderList(VIEW === 'saved'); return; }
    if ((b = t.closest('[data-star]'))) { var i = +b.getAttribute('data-star'); IsatVocab.toggleSave(i); repaintRow(i); return; }
    if ((b = t.closest('[data-open]'))) {
      var j = +b.getAttribute('data-open'), was = LIST.open; LIST.open = was === j ? -1 : j;
      if (was >= 0) repaintRow(was); if (LIST.open >= 0) repaintRow(j);
      var r = document.querySelector('.vw[data-i="' + j + '"] .vw-row'); if (r) r.focus({ preventScroll: true });
      return;
    }
    if (t.closest('[data-more]')) { paintRows(false); return; }
  });
  var qTimer = 0;
  document.addEventListener('input', function (ev) {
    if (ev.target.id !== 'vq') return;
    LIST.q = ev.target.value; clearTimeout(qTimer);
    qTimer = setTimeout(function () { LIST.rows = filterRows(VIEW === 'saved'); LIST.open = -1; paintRows(true); }, 90);
  });
  // load more rows as the list scrolls near the end
  window.addEventListener('scroll', function () {
    if (VIEW === 'main' || LIST.shown >= LIST.rows.length) return;
    if (window.innerHeight + window.scrollY > document.body.scrollHeight - 900) paintRows(false);
  }, { passive: true });
  window.addEventListener('hashchange', route);
  window.addEventListener('storage', function (ev) { if (ev.key === KEY || ev.key === 'isatprep:theme') route(); });
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) route(); });

  function applyTheme() { document.documentElement.setAttribute('data-theme', get('isatprep:theme') === 'dark' ? 'dark' : 'light'); }
  if (!W.length) { document.getElementById('app').innerHTML = '<div class="wrap"><p class="empty" style="margin-top:40px">Couldn’t load the words. Check your connection and reload.</p></div>'; return; }
  (window.IsatGate || function (f) { f(); })(function () { applyTheme(); route(); });
})();
