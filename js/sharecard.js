/* isatprep · share cards. A result as a 1080×1920 picture (the size of a Telegram story), drawn on a canvas in the
   site's deep green with the Geist font, then a sheet to share it, save it or copy the old text version.
   IsatShareCard.open(d, text): d.kind 't10' (Today's 10, js/today.js), 'sunday' (the tournament, js/sunday.js) or 'run'
   (Word Run, js/word-run.js: a picture of the game behind a white score card).
   Phones get the system share sheet with the picture; elsewhere "Save image", or press and hold the picture. */
(function () {
  'use strict';
  var W = 1080, H = 1920, GREEN = '#0f5c3e', PAPER = '#fbfbfa';
  var MARK = { g: '#7fd3a4', y: '#f1c75b', r: '#f08a6c' };
  var MEDAL = { 1: ['#f2c94c', '#d6a823', '#8a6400'], 2: ['#e3e6ea', '#b8bec6', '#5d646d'], 3: ['#e7b07c', '#c98a55', '#6e4320'] };
  var FONT = 'Geist, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  function font(w, px) { return w + ' ' + px + 'px ' + FONT; }
  function white(a) { return 'rgba(251, 251, 250, ' + a + ')'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clock(ms) { var s = Math.max(0, Math.round((ms || 0) / 1000)), m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }
  function ord(n) { var s = ['th', 'st', 'nd', 'rd'], x = n % 100; return n + (s[(x - 20) % 10] || s[x] || s[0]); }
  function dayLong(d) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(d + 'T12:00:00Z')); } catch (e) { return d || ''; } }
  function site() { return (location.host + location.pathname.replace(/[^/]*$/, '')).replace(/\/$/, ''); }
  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var go = Promise.all([font(700, 100), font(600, 40), font(500, 40)].map(function (f) { return document.fonts.load(f); }));
    return Promise.race([go, new Promise(function (r) { setTimeout(r, 2500); })]).catch(function () { });
  }

  /* ---------------------------------------------------------------- drawing helpers */
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function text(c, s, x, y, f, col, align) { c.font = f; c.fillStyle = col; c.textAlign = align || 'left'; c.textBaseline = 'alphabetic'; c.fillText(s, x, y); return c.measureText(s).width; }
  function back(c) {
    c.fillStyle = GREEN; c.fillRect(0, 0, W, H);
    c.fillStyle = white(0.045); c.beginPath(); c.arc(W - 40, 330, 430, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(-120, H - 420, 360, 0, Math.PI * 2); c.fill();
  }
  function head(c, right) {
    rr(c, 90, 132, 66, 66, 18); c.fillStyle = PAPER; c.fill();
    rr(c, 108, 150, 30, 30, 8); c.fillStyle = GREEN; c.fill();
    text(c, 'isatprep', 178, 184, font(700, 54), PAPER);
    text(c, right, W - 90, 182, font(500, 40), white(0.78), 'right');
  }
  function pill(c, s, y) {
    c.font = font(600, 40); var w = c.measureText(s).width + 64;
    rr(c, (W - w) / 2, y, w, 74, 37); c.fillStyle = white(0.13); c.fill();
    text(c, s, W / 2, y + 51, font(600, 40), PAPER, 'center');
  }
  // a big number with a smaller tail on the same baseline, centred: "8" + "/10", "1" + "st"
  function bigNum(c, a, b, y, pa, pb) {
    c.font = font(700, pa); var wa = c.measureText(a).width; c.font = font(600, pb); var wb = c.measureText(b).width;
    var x = (W - wa - wb - 8) / 2;
    text(c, a, x, y, font(700, pa), PAPER); text(c, b, x + wa + 8, y, font(600, pb), white(0.55));
  }
  function check(c, x, y, s) {
    c.strokeStyle = GREEN; c.lineWidth = s * 0.1; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x + s * 0.28, y + s * 0.53); c.lineTo(x + s * 0.44, y + s * 0.69); c.lineTo(x + s * 0.74, y + s * 0.35); c.stroke();
  }
  function cross(c, x, y, s) {
    c.strokeStyle = '#6b2414'; c.lineWidth = s * 0.1; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x + s * 0.33, y + s * 0.33); c.lineTo(x + s * 0.67, y + s * 0.67); c.moveTo(x + s * 0.67, y + s * 0.33); c.lineTo(x + s * 0.33, y + s * 0.67); c.stroke();
  }
  function square(c, m, x, y, s) {
    rr(c, x, y, s, s, s * 0.2); c.fillStyle = MARK[m] || white(0.14); c.fill();
    if (m === 'g' || m === 'y') check(c, x, y, s); else if (m === 'r') cross(c, x, y, s);
    if (m === 'y') text(c, '2', x + s * 0.8, y + s * 0.3, font(700, Math.round(s * 0.2)), GREEN, 'center');
  }
  function legend(c, y) {   // y: the text's baseline
    var it = [['g', 'First try'], ['y', 'Second try'], ['r', 'Missed']], parts = [], tot = 0;
    c.font = font(500, 32);
    it.forEach(function (x) { var w = 40 + 14 + c.measureText(x[1]).width; parts.push(w); tot += w; });
    var x = (W - tot - 2 * 44) / 2;
    it.forEach(function (t, i) {
      rr(c, x, y - 32, 40, 40, 10); c.fillStyle = MARK[t[0]]; c.fill();
      text(c, t[1], x + 54, y, font(500, 32), white(0.78)); x += parts[i] + 44;
    });
  }
  function chips(c, list, y) {
    c.font = font(600, 38); var ws = list.map(function (s) { return c.measureText(s).width + 64; }), tot = ws.reduce(function (a, b) { return a + b; }, 0) + (list.length - 1) * 18;
    var x = (W - tot) / 2;
    list.forEach(function (s, i) { rr(c, x, y, ws[i], 82, 41); c.fillStyle = white(0.13); c.fill(); text(c, s, x + ws[i] / 2, y + 55, font(600, 38), PAPER, 'center'); x += ws[i] + 18; });
  }
  // the lower half of a card: the squares in a soft panel (sized to fit what's left above the box at the bottom),
  // the colour key, and a row of chips, centred between `top` and the box
  var FOOT = 1606 - 48;
  function block(c, rows, top, sMax, gap, chipList) {
    var pad = 44, labH = 62, rowGap = 28, keyH = 40, chipH = 82, sp = 40;
    var fixed = pad * 2 + rows.reduce(function (a, r) { return a + (r.label ? labH : 0); }, 0) + (rows.length - 1) * rowGap;
    var extra = sp + keyH + sp + chipH;
    var s = Math.min(sMax, Math.floor((FOOT - top - extra - fixed) / rows.length));
    var h = fixed + rows.length * s, y = top + Math.max(0, Math.round((FOOT - top - extra - h) / 2));
    rr(c, 90, y, W - 180, h, 44); c.fillStyle = white(0.07); c.fill();
    var ry = y + pad;
    rows.forEach(function (r) {
      var n = r.marks.length, w = n * s + (n - 1) * gap, x0 = (W - w) / 2;
      if (r.label) { text(c, r.label, x0, ry + 36, font(500, 34), white(0.72)); ry += labH; }
      for (var i = 0; i < n; i++) square(c, r.marks.charAt(i), x0 + i * (s + gap), ry, s);
      ry += s + rowGap;
    });
    legend(c, y + h + sp + 32);
    chips(c, chipList, y + h + sp + keyH + sp);
  }
  function cta(c, big, small) {
    rr(c, 90, 1606, W - 180, 196, 44); c.fillStyle = PAPER; c.fill();
    text(c, big, W / 2, 1690, font(700, 56), GREEN, 'center');
    text(c, small, W / 2, 1752, font(500, 34), '#3d6b57', 'center');
    text(c, site(), W / 2, 1866, font(500, 32), white(0.6), 'center');
  }
  function medal(c, place, cx, cy, r) {
    var m = MEDAL[place];
    c.fillStyle = '#c0563a'; c.beginPath(); c.moveTo(cx - r * 0.62, cy - r * 1.75); c.lineTo(cx - r * 0.2, cy - r * 1.75); c.lineTo(cx + r * 0.05, cy - r * 0.7); c.lineTo(cx - r * 0.38, cy - r * 0.7); c.fill();
    c.fillStyle = '#2f6fb0'; c.beginPath(); c.moveTo(cx + r * 0.62, cy - r * 1.75); c.lineTo(cx + r * 0.2, cy - r * 1.75); c.lineTo(cx - r * 0.05, cy - r * 0.7); c.lineTo(cx + r * 0.38, cy - r * 0.7); c.fill();
    c.fillStyle = m[1]; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = m[0]; c.beginPath(); c.arc(cx, cy, r * 0.8, 0, Math.PI * 2); c.fill();
    text(c, String(place), cx, cy + r * 0.36, font(700, Math.round(r * 1.05)), m[2], 'center');
  }

  /* ---------------------------------------------------------------- the two cards */
  function drawT10(c, d) {
    var m = d.marks || '', got = (m.match(/[gy]/g) || []).length, first = (m.match(/g/g) || []).length;
    back(c); head(c, dayLong(d.day)); pill(c, 'Today’s 10', 280);
    bigNum(c, String(got), '/10', 690, 360, 140);
    text(c, 'in ' + clock(d.ms) + (d.rank && d.n ? ' · #' + d.rank + ' of ' + d.n + ' today' : ''), W / 2, 780, font(500, 46), white(0.82), 'center');
    var secs = d.secs || [], split = secs.length === 10 && secs.slice(0, 5).every(function (s) { return s === 'rw'; }) && secs.slice(5).every(function (s) { return s === 'math'; });
    var ch = [first + ' on the first try'];
    if (d.streak > 1) ch.push(d.streak + '-day streak');
    block(c, [{ label: split ? 'Reading and Writing' : '', marks: m.slice(0, 5) }, { label: split ? 'Math' : '', marks: m.slice(5, 10) }], 830, 140, 24, ch);
    cta(c, got === 10 ? 'Can you get 10 too?' : 'Can you beat ' + got + '/10?', 'The same 10 SAT questions for everyone, every day');
  }
  function drawSunday(c, d) {
    var sprint = !!d.sprint, place = d.place, n = d.n || place, pct = Math.max(1, Math.ceil(place / n * 100)), y;
    back(c); head(c, dayLong(d.day)); pill(c, sprint ? 'Sunday sprint' : 'Sunday tournament', 280);
    var how = sprint ? '15-question sprint' : d.reached >= 3 ? 'reached the final' : 'out in round ' + d.reached;
    var title, sub;
    if (place >= 1 && place <= 3) {
      var r = sprint ? 118 : 150; medal(c, place, W / 2, 380 + r * 1.75, r); y = 380 + r * 2.75 + 95;
      title = sprint ? (place === 1 ? 'Sprint winner' : ord(place) + ' in the sprint') : place === 1 ? 'Sunday champion' : ord(place) + ' place';
      sub = n + (n === 1 ? ' player' : ' players') + ' · ' + how;
    } else {
      bigNum(c, String(place), ord(place).slice(String(place).length), 680, 330, 120); y = 790;
      title = 'of ' + n + ' players';
      sub = (pct <= 50 ? 'Top ' + pct + '% · ' : '') + how;
    }
    text(c, title, W / 2, y, font(700, 76), PAPER, 'center');
    text(c, sub, W / 2, y + 66, font(500, 44), white(0.8), 'center');
    var m = d.marks || '', rows = [];
    if (sprint) for (var i = 0; i < 15; i += 5) rows.push({ label: '', marks: m.slice(i, i + 5) });
    else rows.push({ label: d.reached >= 3 ? 'Your final' : 'Your round ' + d.reached, marks: m.slice(0, 5) });
    rows.forEach(function (r) { while (r.marks.length < 5) r.marks += '-'; });     // a run that stopped early: empty squares
    var ch = [d.pts + (d.pts === 1 ? ' point' : ' points')];
    if (d.ms) ch.push(clock(d.ms));
    block(c, rows, y + 110, sprint ? 112 : 140, sprint ? 20 : 24, ch);
    cta(c, sprint ? 'Race me next Sunday' : 'Beat me next Sunday', 'Every Sunday at 20:00 Tashkent · free to enter');
  }
  // Word Run: the start of the run (d.shot, an <img> of the game) above a white card with the score and this week's place.
  function drawRun(c, d) {
    var INK = '#0d0d0c', SOFT = '#6b665c', TOP = 1120, CH = 680, img = d.shot, FLOOR = '#efe9dd';
    c.fillStyle = FLOOR; c.fillRect(0, 0, W, H);
    if (img && img.naturalWidth) {
      // the runner (d.box: feet and head as parts of the picture) stands tall in the middle of the space above the card
      var iw = img.naturalWidth, ih = img.naturalHeight, area = TOP + 200, b = d.box || { x: 0.5, top: 0.15, bottom: 0.55 };
      var least = Math.max(W / iw, area / ih), s = Math.min(least * 2.4, Math.max(least, 780 / (Math.max(0.05, b.bottom - b.top) * ih)));
      var dw = iw * s, dh = ih * s, x = Math.min(0, Math.max(W - dw, W / 2 - b.x * dw)), y = Math.min(0, Math.max(area - dh, 565 - (b.top + b.bottom) / 2 * dh));
      c.drawImage(img, x, y, dw, dh);
      var g = c.createLinearGradient(0, area - 240, 0, area); g.addColorStop(0, 'rgba(239, 233, 221, 0)'); g.addColorStop(1, FLOOR);
      c.fillStyle = g; c.fillRect(0, area - 240, W, 240); c.fillStyle = FLOOR; c.fillRect(0, area, W, H - area);
    } else back(c);
    rr(c, 60, 70, 300, 96, 48); c.fillStyle = 'rgba(255, 253, 248, 0.94)'; c.fill();
    rr(c, 86, 98, 40, 40, 11); c.fillStyle = GREEN; c.fill();
    text(c, 'isatprep', 144, 135, font(700, 44), INK);
    c.save(); c.shadowColor = 'rgba(60, 40, 10, 0.32)'; c.shadowBlur = 70; c.shadowOffsetY = 24;
    rr(c, 60, TOP, W - 120, CH, 56); c.fillStyle = '#fffdf8'; c.fill(); c.restore();
    text(c, d.daily ? 'Word Run · Today’s Run' : d.pos ? 'Word Run · this week' : 'Word Run', 120, TOP + 96, font(500, 40), SOFT);
    var num = String(d.score).replace(/\B(?=(\d{3})+(?!\d))/g, ','), px = 230;
    c.font = font(700, px); while (c.measureText(num).width > W - 240 && px > 120) { px -= 10; c.font = font(700, px); }
    text(c, num, 112, TOP + 300, font(700, px), INK);
    var pills = [];
    if (d.pos) pills.push([('#' + d.pos + ' of ' + d.n + (d.daily ? ' today' : '')), '#f6e3a1', '#6a4b00']);
    pills.push([d.right + (d.right === 1 ? ' word right' : ' words right'), '#e3efe7', GREEN]);
    if (d.streak >= 2) pills.push([d.streak + ' in a row', '#e3efe7', GREEN]);
    c.font = font(600, 34);
    var x0 = 120, used = 0, ws = pills.map(function (p) { return c.measureText(p[0]).width + 56; });
    pills.forEach(function (p, i) {
      if (used + ws[i] > W - 240) return;
      rr(c, x0 + used, TOP + 360, ws[i], 72, 36); c.fillStyle = p[1]; c.fill();
      text(c, p[0], x0 + used + ws[i] / 2, TOP + 408, font(600, 34), p[2], 'center'); used += ws[i] + 16;
    });
    c.fillStyle = '#ebe4d4'; c.fillRect(120, TOP + 480, W - 240, 3);
    text(c, d.daily ? 'Same road for you' : 'Can you beat it?', 120, TOP + 572, font(700, 50), INK);
    text(c, 'Free SAT vocab game', W - 120, TOP + 572, font(500, 36), SOFT, 'right');
    text(c, site(), W / 2, TOP + CH + 76, font(500, 32), SOFT, 'center');
  }
  function draw(d) {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var c = cv.getContext('2d');
    if (d.kind === 'sunday') drawSunday(c, d); else if (d.kind === 'run') drawRun(c, d); else drawT10(c, d);
    return cv;
  }

  /* ---------------------------------------------------------------- the sheet */
  var CSS = '.sc-wrap{position:fixed;inset:0;z-index:9000;background:rgba(10,10,9,.62);display:flex;align-items:flex-end;justify-content:center;padding:12px}' +
    '@media(min-width:640px){.sc-wrap{align-items:center}}' +
    '.sc-sheet{background:var(--paper,#fff);color:var(--ink,#0d0d0c);border-radius:28px;padding:18px;width:min(420px,100%);max-height:calc(100vh - 24px);overflow:auto;font-family:' + FONT.replace(/"/g, "'") + ';box-shadow:0 20px 60px rgba(0,0,0,.3)}' +
    '.sc-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.sc-top b{font-size:18px;letter-spacing:-.01em}' +
    '.sc-x{border:0;background:var(--tile,#f2f2ef);color:inherit;width:38px;height:38px;border-radius:50%;font-size:20px;line-height:1;cursor:pointer}' +
    '.sc-img{display:block;width:100%;max-height:56vh;object-fit:contain;border-radius:18px;background:' + GREEN + ';-webkit-touch-callout:default}' +
    '.sc-hint{font-size:13px;color:var(--soft,#6b6b66);text-align:center;margin:10px 0 12px}' +
    '.sc-btns{display:grid;gap:8px}.sc-btns .bn-btn{width:100%}.sc-busy{padding:60px 0;text-align:center;color:var(--soft,#6b6b66)}';
  var el = null, url = null;
  function close() {
    if (el && el.parentNode) el.parentNode.removeChild(el); el = null;
    if (url) { URL.revokeObjectURL(url); url = null; }
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) { if (e.key === 'Escape') close(); }
  function toast(s) { var b = el && el.querySelector('.sc-hint'); if (b) b.textContent = s; }
  function open(d, txt) {
    close();
    if (!document.getElementById('scCss')) { var st = document.createElement('style'); st.id = 'scCss'; st.textContent = CSS; document.head.appendChild(st); }
    el = document.createElement('div'); el.className = 'sc-wrap'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Share your result');
    el.innerHTML = '<div class="sc-sheet"><div class="sc-top"><b>Share your result</b><button class="sc-x" type="button" data-sc="close" aria-label="Close">×</button></div><div class="sc-busy">Making your picture…</div></div>';
    document.body.appendChild(el); document.addEventListener('keydown', onKey);
    el.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-sc]') : null;
      if (e.target === el) return close();
      if (!b) return;
      var a = b.getAttribute('data-sc');
      if (a === 'close') close();
      else if (a === 'share') shareFile();
      else if (a === 'copy') (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast('Copied. Paste it anywhere.'); }, function () { toast('Couldn’t copy here.'); });
    });
    var file = null, name = d.kind === 'run' ? 'isatprep-word-run.png' : d.kind === 'sunday' ? 'isatprep-sunday-' + d.day + '.png' : 'isatprep-todays-10-' + d.day + '.png';
    function shareFile() {
      if (!file) return;
      navigator.share({ files: [file], text: txt }).catch(function (e) { if (!e || e.name !== 'AbortError') toast('Couldn’t open sharing here. Save the image instead.'); });
    }
    fontsReady().then(function () {
      var cv = draw(d);
      cv.toBlob(function (blob) {
        if (!el || !blob) return;
        url = URL.createObjectURL(blob);
        try { file = new File([blob], name, { type: 'image/png' }); } catch (e) { file = null; }
        var canFile = !!(file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
        el.querySelector('.sc-busy').outerHTML = '<img class="sc-img" src="' + url + '" alt="Your result card">' +
          '<p class="sc-hint">' + (canFile ? 'Post it to your Telegram story, or send it to a friend.' : 'Press and hold the picture to save it, or use the button.') + '</p>' +
          '<div class="sc-btns">' + (canFile ? '<button class="bn-btn" type="button" data-sc="share">Share the picture</button>' : '') +
          '<a class="bn-btn' + (canFile ? ' light' : '') + '" href="' + url + '" download="' + esc(name) + '">Save image</a>' +
          '<button class="bn-btn light" type="button" data-sc="copy">Copy as text</button></div>';
      }, 'image/png');
    });
  }
  window.IsatShareCard = { open: open, draw: draw };
})();
