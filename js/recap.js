/* isatprep · "Your week" (Home on Mondays, or home.html?week=1). Up to five story cards about last week (Monday to Sunday,
   Tashkent): questions, best and most improved skill, streak, Battle league and ghosts, then a summary. The numbers come
   from the server (supabase/phase4.sql → wk_recap); the skills from this device's weekly tally (js/nav.js → act, key
   isatprep:practice:wk). Each card can be saved or shared as a picture drawn here in the browser.
   Privacy: first name only; no league place when the student hides from leaderboards; never mock scores. */
(function () {
  'use strict';
  var WK = 'isatprep:practice:wk', SEEN = 'isatprep:recap:seen', DUR = 6500;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var TH = {
    green: { bg: '#0f5c3e', fg: '#ffffff', soft: 'rgba(255,255,255,.72)', acc: '#b9efcf', tile: 'rgba(255,255,255,.1)' },
    paper: { bg: '#fbfbfa', fg: '#0d0d0c', soft: '#6b6b66', acc: '#0f5c3e', tile: '#f0f0ec' },
    warm: { bg: '#fff3e6', fg: '#2a1606', soft: '#8a5a33', acc: '#e8650f', tile: 'rgba(232,101,15,.1)' },
    ink: { bg: '#0d0d0c', fg: '#f2f2ef', soft: '#9d9d96', acc: '#6cc79a', tile: 'rgba(255,255,255,.07)' }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function ord(n) { var s = ['th', 'st', 'nd', 'rd'], x = n % 100; return n + (s[(x - 20) % 10] || s[x] || s[0]); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function range(a, b) {
    var x = a.split('-'), y = b.split('-');
    return x[1] === y[1] ? (+x[2]) + '–' + (+y[2]) + ' ' + MON[+y[1] - 1] : (+x[2]) + ' ' + MON[+x[1] - 1] + ' – ' + (+y[2]) + ' ' + MON[+y[1] - 1];
  }
  function hm(min) { var h = Math.floor(min / 60), m = min % 60; return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min'; }

  // ---- last week's skills from this device's tally
  function skills(from) {
    var T; try { T = JSON.parse(get(WK) || '{}') || {}; } catch (e) { T = {}; }
    var L = T[from] || {}, before = {};
    Object.keys(T).forEach(function (w) {
      if (w >= from) return;
      Object.keys(T[w]).forEach(function (k) { var b = before[k] = before[k] || [0, 0]; b[0] += T[w][k][0]; b[1] += T[w][k][1]; });
    });
    var list = Object.keys(L).map(function (k) { return { sk: k, ok: L[k][0], n: L[k][1], p: L[k][1] ? L[k][0] / L[k][1] : 0 }; });
    var pool = list.filter(function (x) { return x.n >= 5; }); if (!pool.length) pool = list.filter(function (x) { return x.n >= 3; });
    pool.sort(function (a, b) { return b.p - a.p || b.n - a.n; });
    var best = pool[0] && pool[0].p >= 0.5 ? pool[0] : null;
    var up = list.filter(function (x) { var b = before[x.sk]; return x.n >= 4 && b && b[1] >= 4; })
      .map(function (x) { var b = before[x.sk]; return { sk: x.sk, n: x.n, p: x.p, was: b[0] / b[1], gain: x.p - b[0] / b[1] }; })
      .filter(function (x) { return x.gain >= 0.1; }).sort(function (a, b) { return b.gain - a.gain; });
    var imp = up.filter(function (x) { return !best || x.sk !== best.sk; })[0] || null;
    return { best: best, improved: imp };
  }

  // ---- the cards (one model for the page and for the picture)
  function cards(d) {
    var out = [], wk = range(d.from, d.to), acc = d.q ? Math.round(d.ok / d.q * 100) : 0, mins = Math.round((d.ms || 0) / 60000), st = d.streak || {};
    if (d.q) {
      var lines = ['On ' + d.days + ' of 7 days', acc + '% right'];
      if (mins >= 5) lines.push(hm(mins) + ' of practice');
      if (d.q_before) { var ch = Math.round((d.q - d.q_before) / d.q_before * 100); if (ch) lines.push(ch > 0 ? ch + '% more than the week before' : -ch + '% fewer than the week before'); }
      out.push({ id: 'q', th: 'green', kick: 'Your week · ' + wk, big: String(d.q), unit: d.q === 1 ? 'question answered' : 'questions answered', lines: lines });
    }
    if (d.best) {
      var blocks = [{ label: 'Your best skill', title: d.best.sk, note: Math.round(d.best.p * 100) + '% right on the first try · ' + plural(d.best.n, 'question', 'questions') }];
      if (d.improved) blocks.push({ label: 'Most improved', title: d.improved.sk, note: 'Up ' + Math.round(d.improved.gain * 100) + ' points: ' + Math.round(d.improved.was * 100) + '% → ' + Math.round(d.improved.p * 100) + '%' });
      out.push({ id: 'skills', th: 'paper', kick: 'Skills · ' + wk, blocks: blocks });
    }
    if (st.streak || d.days) {
      out.push({ id: 'streak', th: 'warm', kick: 'Streak', icon: '🔥', big: String(st.streak || 0), unit: (st.streak === 1 ? 'day' : 'days') + ' in a row',
        lines: [(st.best ? 'Your best: ' + plural(st.best, 'day', 'days') : 'Start one today'), 'Active on ' + d.days + ' of 7 days last week'] });
    }
    if (d.league || d.ghosts || d.battles || d.sunday) {
      var al = [], big, unit;
      if (d.league) { big = '#' + d.league.place; unit = 'in the weekly Battle league'; al.push(plural(d.league.pts, 'league point', 'league points') + ' · ' + plural(d.league.of, 'player', 'players')); }
      else if (d.ghosts) { big = String(d.ghosts); unit = d.ghosts === 1 ? 'ghost beaten' : 'ghosts beaten'; }
      else if (d.battles) { big = String(d.battles); unit = d.battles === 1 ? 'battle played' : 'battles played'; }
      else { big = ord(d.sunday.place); unit = 'in the Sunday ' + (d.sunday.kind === 'sprint' ? 'sprint' : 'tournament'); }
      if (d.ghosts && d.league) al.push('You beat ' + plural(d.ghosts, 'ghost', 'ghosts'));
      if (d.battles && (d.league || d.ghosts)) al.push(plural(d.battles, 'battle', 'battles'));
      if (d.sunday && big !== ord(d.sunday.place)) al.push(d.sunday.place === 1 && d.sunday.n > 1 ? 'Won the Sunday ' + (d.sunday.kind === 'sprint' ? 'sprint' : 'tournament') + ' 🏆'
        : 'Sunday ' + (d.sunday.kind === 'sprint' ? 'sprint' : 'tournament') + ': ' + ord(d.sunday.place) + ' of ' + d.sunday.n);
      out.push({ id: 'arena', th: 'ink', kick: 'Battle · ' + wk, big: big, unit: unit, lines: al });
    }
    var rows = [['Questions', String(d.q || 0)], ['Right', d.q ? acc + '%' : '—'], ['Days', d.days + ' of 7'], ['Streak', plural(st.streak || 0, 'day', 'days')]];
    if (d.best) rows.push(['Best skill', d.best.sk]);
    if (d.league) rows.push(['League', '#' + d.league.place]); else if (d.ghosts) rows.push(['Ghosts beaten', String(d.ghosts)]); else if (d.sunday) rows.push(['Sunday', ord(d.sunday.place)]);
    out.push({ id: 'sum', th: 'paper', kick: 'Your week · ' + wk, head: d.name + '’s week', rows: rows });
    return out;
  }
  function cardHTML(c, d) {
    var t = TH[c.th], body = '';
    if (c.big != null) body += (c.icon ? '<div class="rc-icon" aria-hidden="true">' + c.icon + '</div>' : '') + '<div class="rc-big">' + esc(c.big) + '</div><div class="rc-unit">' + esc(c.unit) + '</div>';
    if (c.head) body += '<div class="rc-head">' + esc(c.head) + '</div>';
    if (c.lines && c.lines.length) body += '<ul class="rc-lines">' + c.lines.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    if (c.blocks) body += c.blocks.map(function (b) { return '<div class="rc-block"><small>' + esc(b.label) + '</small><b>' + esc(b.title) + '</b><span>' + esc(b.note) + '</span></div>'; }).join('');
    if (c.rows) body += '<dl class="rc-rows">' + c.rows.map(function (r) { return '<div' + (r[1].length > 12 ? ' class="wide"' : '') + '><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>';
    return '<div class="rc-card rc-' + c.id + '" style="--rc-bg:' + t.bg + ';--rc-fg:' + t.fg + ';--rc-soft:' + t.soft + ';--rc-acc:' + t.acc + ';--rc-tile:' + t.tile + '">' +
      '<div class="rc-kick">' + esc(c.kick) + '</div><div class="rc-main">' + body + '</div>' +
      '<div class="rc-foot"><span class="rc-logo"><i aria-hidden="true"></i>isatprep</span><span>' + esc(d.name) + '</span></div></div>';
  }

  // ---- the picture (1080 × 1920)
  function wrap(ctx, text, max) {
    var words = String(text).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function draw(c, d) {
    var W = 1080, H = 1920, P = 96, t = TH[c.th], F = '"Geist", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var x = cv.getContext('2d'), y;
    x.fillStyle = t.bg; x.fillRect(0, 0, W, H);
    x.textBaseline = 'alphabetic';
    x.fillStyle = t.soft; x.font = '600 44px ' + F; x.fillText(c.kick, P, 200);
    // measure the main block, then sit it a little below the middle
    var parts = [];
    if (c.big != null) {
      if (c.icon) parts.push({ h: 150, f: function (yy) { x.font = '120px ' + F; x.fillText(c.icon, P - 6, yy + 120); } });
      var bigSize = c.big.length > 4 ? 220 : 300;
      parts.push({ h: bigSize * 0.92, f: function (yy) { x.fillStyle = t.fg; x.font = '700 ' + bigSize + 'px ' + F; x.fillText(c.big, P - 12, yy + bigSize * 0.78); } });
      x.font = '600 72px ' + F; var ul = wrap(x, c.unit, W - 2 * P);
      parts.push({ h: ul.length * 86 + 30, f: function (yy) { x.fillStyle = t.fg; x.font = '600 72px ' + F; ul.forEach(function (l, i) { x.fillText(l, P, yy + 70 + i * 86); }); } });
    }
    if (c.head) { x.font = '700 104px ' + F; var hl = wrap(x, c.head, W - 2 * P); parts.push({ h: hl.length * 116 + 40, f: function (yy) { x.fillStyle = t.fg; x.font = '700 104px ' + F; hl.forEach(function (l, i) { x.fillText(l, P, yy + 96 + i * 116); }); } }); }
    if (c.lines && c.lines.length) {
      x.font = '500 50px ' + F;
      var ls = []; c.lines.forEach(function (l) { ls = ls.concat(wrap(x, l, W - 2 * P - 40)); });
      parts.push({ h: 30 + ls.length * 76, f: function (yy) {
        x.font = '500 50px ' + F; var k = 0;
        c.lines.forEach(function (l) { var w = wrap(x, l, W - 2 * P - 40); x.fillStyle = t.acc; x.beginPath(); x.arc(P + 10, yy + 30 + k * 76 + 34, 9, 0, 7); x.fill(); x.fillStyle = t.soft; w.forEach(function (s) { x.fillText(s, P + 40, yy + 30 + k * 76 + 52); k++; }); });
      } });
    }
    (c.blocks || []).forEach(function (b, bi) {
      x.font = '700 88px ' + F; var tl = wrap(x, b.title, W - 2 * P); x.font = '500 46px ' + F; var nl = wrap(x, b.note, W - 2 * P);
      parts.push({ h: (bi ? 90 : 0) + 64 + tl.length * 100 + nl.length * 62 + 20, f: function (yy) {
        yy += bi ? 90 : 0;
        x.fillStyle = t.soft; x.font = '600 44px ' + F; x.fillText(b.label, P, yy + 44);
        x.fillStyle = t.fg; x.font = '700 88px ' + F; tl.forEach(function (l, i) { x.fillText(l, P, yy + 64 + 84 + i * 100); });
        x.fillStyle = t.acc; x.font = '500 46px ' + F; nl.forEach(function (l, i) { x.fillText(l, P, yy + 64 + tl.length * 100 + 46 + i * 62); });
      } });
    });
    if (c.rows) {
      var cols = 2, gw = (W - 2 * P - 28) / cols, rowsLaid = [], col = 0, rh = 200;
      c.rows.forEach(function (r) { var wide = r[1].length > 12; if (wide && col) col = 0; rowsLaid.push({ r: r, wide: wide, col: col }); col = wide ? 0 : (col + 1) % cols; });
      var nRows = 0, cc = 0; rowsLaid.forEach(function (o) { if (o.wide || o.col === 0) nRows++; cc++; });
      parts.push({ h: 40 + nRows * (rh + 24), f: function (yy) {
        var row = -1;
        rowsLaid.forEach(function (o) {
          if (o.wide || o.col === 0) row++;
          var bx = P + (o.wide ? 0 : o.col * (gw + 28)), bw = o.wide ? W - 2 * P : gw, by = yy + 40 + row * (rh + 24);
          x.fillStyle = t.tile; rrect(x, bx, by, bw, rh, 36); x.fill();
          x.fillStyle = t.soft; x.font = '600 40px ' + F; x.fillText(o.r[0], bx + 36, by + 70);
          x.fillStyle = t.fg; var fs = 72; x.font = '700 ' + fs + 'px ' + F;
          while (x.measureText(o.r[1]).width > bw - 72 && fs > 40) { fs -= 4; x.font = '700 ' + fs + 'px ' + F; }
          x.fillText(o.r[1], bx + 36, by + 158);
        });
      } });
    }
    var total = 0; parts.forEach(function (p) { total += p.h; });
    y = Math.max(300, Math.min(H - 300 - total, (H - total) / 2 + 60));
    parts.forEach(function (p) { p.f(y); y += p.h; });
    // footer
    x.fillStyle = t.acc; rrect(x, P, H - 176, 56, 56, 16); x.fill();
    x.fillStyle = t.fg; x.font = '700 52px ' + F; x.fillText('isatprep', P + 80, H - 130);
    x.fillStyle = t.soft; x.font = '600 44px ' + F; x.textAlign = 'right'; x.fillText(d.name, W - P, H - 132); x.textAlign = 'left';
    return cv;
  }
  function picture(c, d) {
    var fonts = document.fonts && document.fonts.load ? Promise.all(['500 50px Geist', '600 50px Geist', '700 100px Geist'].map(function (f) { return document.fonts.load(f); })).catch(function () { }) : Promise.resolve();
    return fonts.then(function () {
      var cv = draw(c, d);
      return new Promise(function (res, rej) { cv.toBlob(function (b) { if (b) res(b); else rej(new Error('blob')); }, 'image/png'); });
    });
  }

  // ---- the viewer
  var ov = null, S = null;
  function open(d, at) {
    if (ov) close();
    var list = cards(d);
    S = { d: d, list: list, i: Math.max(0, Math.min(at || 0, list.length - 1)), hold: false, busy: false, prevFocus: document.activeElement };
    set(SEEN, d.from);
    ov = document.createElement('div'); ov.className = 'rc-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Your week');
    ov.innerHTML = '<div class="rc-stage"><div class="rc-bars">' + list.map(function () { return '<i><b></b></i>'; }).join('') + '</div>' +
      '<button class="rc-x" type="button" aria-label="Close"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>' +
      '<div class="rc-slot" aria-live="polite"></div>' +
      '<button class="rc-tap rc-prev" type="button" aria-label="Previous card"></button><button class="rc-tap rc-next" type="button" aria-label="Next card"></button>' +
      '<div class="rc-acts"><button type="button" data-rc="save"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Save</button>' +
      '<button type="button" data-rc="share"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M6 12v6.5A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5V12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Share</button></div></div>';
    document.body.appendChild(ov);
    document.documentElement.classList.add('rc-lock');
    ov.addEventListener('click', onClick);
    ov.addEventListener('pointerdown', onDown); ov.addEventListener('pointerup', onUp); ov.addEventListener('pointercancel', onUp);
    ov.querySelector('.rc-bars').addEventListener('animationend', function () { if (S && S.i < S.list.length - 1) go(S.i + 1); });
    document.addEventListener('keydown', onKey);
    show();
    requestAnimationFrame(function () { if (ov) { ov.classList.add('in'); ov.querySelector('.rc-x').focus(); } });
  }
  function show() {
    var bars = ov.querySelectorAll('.rc-bars i');
    for (var k = 0; k < bars.length; k++) {
      bars[k].className = k < S.i ? 'done' : k === S.i ? (S.i === S.list.length - 1 ? 'done' : 'now') : '';
      var b = bars[k].firstChild; if (k === S.i) { b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; b.style.animationDuration = DUR + 'ms'; }
    }
    var t = TH[S.list[S.i].th], st = ov.querySelector('.rc-stage');
    st.style.setProperty('--bar', t.fg); st.style.setProperty('--rc-note', t.bg); st.style.background = t.bg;
    ov.querySelector('.rc-slot').innerHTML = cardHTML(S.list[S.i], S.d);
    ov.querySelector('.rc-prev').disabled = S.i === 0;
  }
  function go(i) { if (!S || i < 0 || i >= S.list.length) return; S.i = i; show(); }
  function close() {
    if (!ov) return;
    document.removeEventListener('keydown', onKey);
    document.documentElement.classList.remove('rc-lock');
    var o = ov, f = S && S.prevFocus; ov = null; S = null;
    o.classList.remove('in'); setTimeout(function () { o.remove(); }, 220);
    if (f && f.focus) try { f.focus(); } catch (e) { }
  }
  var downAt = 0, downY = 0;
  function onDown(e) { if (e.target.closest('button:not(.rc-tap)')) return; downAt = Date.now(); downY = e.clientY; setTimeout(function () { if (downAt && Date.now() - downAt >= 240 && ov) ov.classList.add('hold'); }, 260); }
  function onUp(e) {
    var long = downAt && Date.now() - downAt >= 240, dy = e.clientY - downY; downAt = 0;
    if (ov) ov.classList.remove('hold');
    if (dy > 90) { close(); return; }
    if (long && e.target.closest('.rc-tap')) e.target.closest('.rc-tap').setAttribute('data-skip', '1');
  }
  function onClick(e) {
    var b = e.target.closest('button'); if (!b) { if (e.target === ov) close(); return; }
    if (b.hasAttribute('data-skip')) { b.removeAttribute('data-skip'); return; }   // a press-and-hold only paused
    if (b.classList.contains('rc-x')) close();
    else if (b.classList.contains('rc-prev')) go(S.i - 1);
    else if (b.classList.contains('rc-next')) { if (S.i < S.list.length - 1) go(S.i + 1); else close(); }
    else if (b.getAttribute('data-rc')) out(b, b.getAttribute('data-rc'));
  }
  function onKey(e) {
    if (!S) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') go(S.i + 1);
    else if (e.key === 'ArrowLeft') go(S.i - 1);
  }
  function note(msg) {
    if (!ov) return;
    var n = document.createElement('div'); n.className = 'rc-note'; n.setAttribute('role', 'status'); n.textContent = msg;
    ov.querySelector('.rc-stage').appendChild(n); setTimeout(function () { n.classList.add('out'); }, 2200); setTimeout(function () { n.remove(); }, 2600);
  }
  function out(btn, how) {
    if (!S || S.busy) return;
    var c = S.list[S.i], d = S.d, name = 'isatprep-week-' + d.from + '-' + (S.i + 1) + '.png';
    S.busy = true; ov.classList.add('hold'); btn.disabled = true;
    picture(c, d).then(function (blob) {
      var file = null; try { file = new File([blob], name, { type: 'image/png' }); } catch (e) { }
      if (how === 'share' && file && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: 'My week on isatprep' }).catch(function () { });
      }
      var url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      note(how === 'share' ? 'Saved the picture. Share it from your photos or downloads.' : 'Saved.');
    }).catch(function () { note('Couldn’t make the picture.'); }).then(function () {
      if (S) S.busy = false; if (ov) ov.classList.remove('hold'); btn.disabled = false;
    });
  }

  // ---- for Home (js/hub.js)
  function getData() {
    return IsatAccount.rpc('wk_recap', {}).then(function (d) {
      var s = skills(d.from); d.best = s.best; d.improved = s.improved; return d;
    });
  }
  function worth(d) { return !!d && (d.q > 0 || d.battles > 0 || d.days > 0); }
  function homeCard(d) {
    var st = d.streak || {}, bits = [];
    if (d.q) bits.push(plural(d.q, 'question', 'questions'));
    if (d.days) bits.push(plural(d.days, 'day', 'days'));
    if (st.streak > 1) bits.push('a ' + st.streak + '-day streak');
    var n = cards(d).length, seen = get(SEEN) === d.from;
    return '<button class="bn-card bn-wk full" id="wkHome" type="button"><span class="bn-wk-pile" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span class="bn-wk-l"><span class="bn-kick">Your week · ' + esc(range(d.from, d.to)) + '</span><span class="bn-wk-h">' + esc(bits.length ? bits.join(', ') + '.' : 'Your week in cards.') + '</span>' +
      '<span class="bn-wk-p">' + n + ' cards about your week. Save or share any of them.</span></span>' +
      '<span class="bn-btn sm' + (seen ? ' light' : '') + '">' + (seen ? 'Watch again' : 'Watch') + ' <span aria-hidden="true">→</span></span></button>';
  }
  window.IsatRecap = { get: getData, worth: worth, cardHTML: homeCard, open: open, cards: cards, picture: picture };
})();
