/* isatprep · "Watch the solution": plays an explanation as steps on a board, one line at a time, the way a teacher
   writes it out. Key results (math) and quoted words (Reading & Writing) get a marker highlight. You can pause, step
   back and step forward. Steps are cut from the explanation HTML (sentences, equations, blocks); a question that
   carries its own steps (o.steps, from the question generator) plays those instead.
   Used by Practice, Shorts, Today's 10, Battle review and the mock review. Plain ES5, no dependencies besides KaTeX
   auto-render when the page has it.
   Pages add a button with IsatSolve.btn(x, o) and the click is handled here. Shorts mounts a small player inside a
   card with IsatSolve.mount(el, x, o). */
(function () {
  'use strict';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function plain(h) { return String(h || '').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/\\\(|\\\)|\\\[|\\\]/g, '').replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim(); }
  function reduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

  /* ------------------------------------------------------------------ cutting an explanation into steps */
  var TOK = /\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|<[^>]+>/g;
  function protect(h, re) {
    var store = [];
    var t = String(h).replace(re || TOK, function (m) { store.push(m); return '\u0001' + (store.length - 1) + '\u0002'; });
    return { t: t, back: function (s) { return s.replace(/\u0001(\d+)\u0002/g, function (_, n) { return store[+n]; }); }, store: store };
  }
  var ABBR = /(?:\b(?:e\.g|i\.e|vs|etc|Dr|Mr|Mrs|Ms|St|Mt|Jr|Sr|approx|ca|cf|U\.S|U\.K|a\.m|p\.m|No)|\b[A-Z]\.[A-Z])$/;
  // Sentences of one paragraph. Math, tags and decimals never split; a sentence ends at . ! or ? (plus closing quotes
  // or tags) followed by a space and a capital letter, a quote, a bracket or math.
  function sentences(h) {
    var p = protect(h), t = p.t, out = [], start = 0;
    for (var i = 0; i < t.length; i++) {
      var c = t.charAt(i);
      if (c !== '.' && c !== '!' && c !== '?') continue;
      var j = i + 1;
      for (;;) {
        if (/["”’')\]]/.test(t.charAt(j))) { j++; continue; }
        if (t.charAt(j) === '\u0001') { var e = t.indexOf('\u0002', j), tok = p.store[+t.slice(j + 1, e)]; if (/^<\//.test(tok)) { j = e + 1; continue; } }
        break;
      }
      if (j >= t.length) break;
      if (!/\s/.test(t.charAt(j))) continue;
      var k = j; while (k < t.length && /\s/.test(t.charAt(k))) k++;
      if (!/[A-Z"“‘'(\u0001]/.test(t.charAt(k))) continue;
      if (c === '.' && ABBR.test(t.slice(start, i))) continue;
      out.push(t.slice(start, j).trim()); start = k; i = k - 1;
    }
    if (start < t.length) out.push(t.slice(start).trim());
    return out.filter(function (s) { return plain(p.back(s)).length > 0; }).map(p.back);
  }
  // Highlight: in math the last formula of a step (usually the new result); in R&W every quoted phrase.
  function mark(h, sec) {
    if (sec === 'rw') {
      var p = protect(h, /<[^>]+>/g);
      var t = p.t.replace(/(“[^”\u0001]{1,140}”|"[^"\u0001]{1,140}")/g, '<mark class="sv-k">$1</mark>');
      return p.back(t);
    }
    var m = String(h).match(/\\\([\s\S]+?\\\)/g);
    if (!m) return h;
    var last = m[m.length - 1], at = h.lastIndexOf(last);
    return h.slice(0, at) + '<mark class="sv-k">' + last + '</mark>' + h.slice(at + last.length);
  }
  var RIGHT = /^\s*(?:<[^>]+>\s*)*Choice\s+([A-D])\s+is\s+(?:the\s+best\s+answer|correct|the\s+correct\s+answer)\b[\s,.:;]*(?:because|since|as)?\s*/i;
  var WRONG = /^\s*(?:<[^>]+>\s*)*Choice\s+([A-D])\s+is\s+(?:incorrect|not\s+the\s+best\s+answer|wrong)\b[\s,.:;]*(?:because|since|as)?\s*/i;
  var GENERIC = /(?:conceptual|calculation)\s+errors?|may result from|is the result of an error/i;
  function cap(s) {
    s = s.replace(/^it\s/, 'This choice ');
    return s.replace(/^((?:<[^>]+>|\s)*)([a-z])/, function (_, a, b) { return a + b.toUpperCase(); });
  }
  function blocks(x) {
    var out = [];
    if (!/<(?:p|div|table|ul|ol|figure|svg)\b/i.test(x)) return [{ p: x }];
    var tpl = document.createElement('template');
    tpl.innerHTML = x;
    Array.prototype.forEach.call(tpl.content.childNodes, function (n) {
      if (n.nodeType === 3) { if (n.nodeValue.trim()) out.push({ p: esc(n.nodeValue) }); return; }
      if (n.nodeType !== 1) return;
      if (n.tagName === 'P') out.push({ p: n.innerHTML });
      else out.push({ b: n.outerHTML });
    });
    return out;
  }
  function steps(x, o) {
    o = o || {};
    if (o.steps && o.steps.length) return { list: o.steps.map(function (s) { return { h: mark(s, o.sec) }; }), ans: null, why: [] };
    var list = [], ans = null, why = [], cur = null;
    blocks(String(x || '')).forEach(function (b) {
      if (b.b) { if (!cur || cur === 'right') list.push({ h: b.b, block: true }); return; }
      sentences(b.p).forEach(function (s) {
        var m = s.match(RIGHT), w = s.match(WRONG);
        if (m) { cur = 'right'; ans = ans || { L: m[1].toUpperCase() }; var rest = s.slice(m[0].length); if (plain(rest).length > 2) list.push({ h: cap(rest) }); return; }
        if (w) { cur = 'wrong'; var r = s.slice(w[0].length); why.push({ L: w[1].toUpperCase(), h: plain(r).length > 2 ? cap(r) : '' }); return; }
        if (/^\s*The\s+correct\s+answer\s+is\b/i.test(s) && !ans) { ans = { h: s }; cur = 'right'; return; }
        if (cur === 'wrong') { var lw = why[why.length - 1]; if (lw && !lw.h) lw.h = s; return; }
        list.push({ h: s });
      });
    });
    // join tiny steps to the next one, then keep at most 7
    var merged = [];
    list.forEach(function (s) {
      var prev = merged[merged.length - 1];
      if (prev && !prev.block && !s.block && plain(prev.h).length < 45) prev.h += ' ' + s.h; else merged.push({ h: s.h, block: s.block });
    });
    while (merged.length > 7) {
      var best = -1, bl = 1e9;
      for (var i = 0; i < merged.length - 1; i++) {
        if (merged[i].block || merged[i + 1].block) continue;
        var l = plain(merged[i].h).length + plain(merged[i + 1].h).length;
        if (l < bl) { bl = l; best = i; }
      }
      if (best < 0) break;
      merged[best].h += ' ' + merged[best + 1].h; merged.splice(best + 1, 1);
    }
    merged.forEach(function (s) { if (!s.block) s.h = mark(s.h, o.sec); });
    why = why.filter(function (w) { return w.h && !GENERIC.test(plain(w.h)); }).slice(0, 3);
    return { list: merged, ans: ans, why: why };
  }
  // Worth playing: at least three things to show (steps, the answer, why not the others), one of them a real step.
  function has(x, o) { var s = steps(x, o); return s.list.length >= 1 && s.list.length + (s.ans ? 1 : 0) + (s.why.length ? 1 : 0) >= 3; }

  /* ------------------------------------------------------------------ the board */
  function stepTime(h) { var n = plain(h).length; return Math.max(2400, Math.min(8500, 1500 + n * 46)); }
  function ansHTML(S, o) {
    if (!S.ans) return '';
    if (S.ans.h) return '<div class="sv-ans"><span>Answer</span><b>' + S.ans.h + '</b></div>';
    var c = o.choices && o.choices['ABCD'.indexOf(S.ans.L)];
    return '<div class="sv-ans"><span>Answer</span><b><i class="sv-L">' + S.ans.L + '</i>' + (c ? '<em>' + c + '</em>' : '') + '</b></div>';
  }
  function whyHTML(S) {
    if (!S.why.length) return '';
    return '<div class="sv-why"><span>Why not the others</span><ul>' + S.why.map(function (w) { return '<li><i class="sv-L">' + w.L + '</i><div>' + w.h + '</div></li>'; }).join('') + '</ul></div>';
  }
  function math(el) {
    if (typeof window.renderMathInElement !== 'function') return;
    try { window.renderMathInElement(el, { delimiters: [{ left: '\\(', right: '\\)', display: false }, { left: '\\[', right: '\\]', display: true }], throwOnError: false }); } catch (e) { }
  }

  // One player. root gets the board, the progress bar and the controls. o.inline: the small Shorts version.
  function Player(root, x, o) {
    var S = steps(x, o), self = this;
    var all = S.list.map(function (s) { return { h: s.h, block: s.block, t: s.block ? 3200 : stepTime(s.h) }; });
    if (S.ans) all.push({ h: ansHTML(S, o), raw: true, t: 2600, cls: 'ans' });
    if (S.why.length) all.push({ h: whyHTML(S), raw: true, t: 3000 + 1800 * S.why.length, cls: 'why' });
    this.all = all; this.o = o; this.i = -1; this.on = false; this.done = false;
    root.classList.add('sv-player'); if (o.inline) root.classList.add('sv-inline');
    root.innerHTML = '<div class="sv-bar" aria-hidden="true">' + all.map(function () { return '<i><b></b></i>'; }).join('') + '</div>' +
      '<div class="sv-board" tabindex="-1"><ol class="sv-steps"></ol></div>' +
      '<div class="sv-ctl">' +
        '<button type="button" class="sv-c sv-prev" aria-label="Previous step"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>' +
        '<button type="button" class="sv-c sv-pp" aria-label="Pause"><svg class="i-pause" viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg><svg class="i-play" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg><svg class="i-again" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"/></svg></button>' +
        '<button type="button" class="sv-c sv-next" aria-label="Next step"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>' +
        '<span class="sv-count" aria-live="polite"></span>' +
      '</div>';
    this.root = root; this.ol = root.querySelector('.sv-steps'); this.board = root.querySelector('.sv-board');
    this.segs = root.querySelectorAll('.sv-bar b');
    root.querySelector('.sv-prev').addEventListener('click', function () { self.go(self.i - 1, true); });
    root.querySelector('.sv-next').addEventListener('click', function () { self.next(true); });
    root.querySelector('.sv-pp').addEventListener('click', function () { if (self.done) self.restart(); else if (self.on) self.pause(); else self.play(); });
    this.board.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a,button')) return; self.next(true); });
    Array.prototype.forEach.call(this.segs, function (b, n) {
      b.addEventListener('animationend', function () { if (n === self.i && self.on) self.next(false); });
    });
  }
  Player.prototype.paint = function (anim) {
    var self = this, i = this.i;
    var html = this.all.slice(0, i + 1).map(function (s, n) {
      return '<li class="sv-st' + (s.cls ? ' sv-' + s.cls : '') + (s.block ? ' sv-blk' : '') + (n === i ? ' on' + (anim ? ' in' : '') : ' past') + '">' + (s.raw || s.block ? s.h : '<span class="sv-tx">' + s.h + '</span>') + '</li>';
    }).join('');
    this.ol.innerHTML = html;
    math(this.ol);
    var cur = this.ol.lastElementChild;
    if (cur) {
      var top = cur.offsetTop - 12, b = this.board;
      if (top + cur.offsetHeight > b.scrollTop + b.clientHeight || top < b.scrollTop) b.scrollTo ? b.scrollTo({ top: Math.max(0, top - (b.clientHeight - cur.offsetHeight) * 0.25), behavior: anim && !reduced() ? 'smooth' : 'auto' }) : (b.scrollTop = top);
    }
    Array.prototype.forEach.call(this.segs, function (seg, n) {
      seg.style.animation = 'none'; seg.className = n < i ? 'full' : '';
      if (n === i) { void seg.offsetWidth; seg.style.animation = 'sv-fill ' + self.all[n].t + 'ms linear forwards'; seg.style.animationPlayState = self.on ? 'running' : 'paused'; }
    });
    this.root.querySelector('.sv-count').textContent = Math.min(i + 1, this.all.length) + ' / ' + this.all.length;
    this.root.classList.toggle('is-on', this.on); this.root.classList.toggle('is-done', this.done);
    var pp = this.root.querySelector('.sv-pp'); pp.setAttribute('aria-label', this.done ? 'Play again' : this.on ? 'Pause' : 'Play');
    this.root.querySelector('.sv-prev').disabled = i <= 0;
  };
  Player.prototype.go = function (i, user) {
    if (i < 0) i = 0;
    if (i >= this.all.length) { this.end(); return; }
    var fwd = i === this.i + 1;
    this.i = i; this.done = false;
    this.paint(fwd);
  };
  Player.prototype.next = function () { if (this.i >= this.all.length - 1) { this.end(); return; } this.go(this.i + 1); };
  Player.prototype.end = function () {
    this.on = false; this.done = true; this.paint(false);
    Array.prototype.forEach.call(this.segs, function (seg) { seg.style.animation = 'none'; seg.className = 'full'; });
    if (this.o.onEnd) this.o.onEnd();
  };
  Player.prototype.play = function () {
    this.on = true; if (this.i < 0) { this.go(0); return; }
    var seg = this.segs[this.i]; if (seg) seg.style.animationPlayState = 'running';
    this.root.classList.add('is-on'); this.root.querySelector('.sv-pp').setAttribute('aria-label', 'Pause');
  };
  Player.prototype.pause = function () {
    this.on = false; var seg = this.segs[this.i]; if (seg) seg.style.animationPlayState = 'paused';
    this.root.classList.remove('is-on'); this.root.querySelector('.sv-pp').setAttribute('aria-label', 'Play');
  };
  Player.prototype.restart = function () { this.done = false; this.on = true; this.i = -1; this.go(0); };
  Player.prototype.destroy = function () { this.on = false; this.root.innerHTML = ''; this.root.classList.remove('sv-player', 'sv-inline', 'is-on', 'is-done'); };

  /* ------------------------------------------------------------------ full-screen sheet */
  var open = null;
  function show(x, o) {
    close();
    o = o || {};
    var back = document.activeElement;
    var wrap = document.createElement('div');
    wrap.className = 'sv-sheet-wrap';
    wrap.innerHTML = '<div class="sv-sheet" role="dialog" aria-modal="true" aria-label="Watch the solution">' +
      '<header class="sv-head"><div><b>Watch the solution</b>' + (o.title ? '<small>' + esc(o.title) + '</small>' : '') + '</div>' +
      '<button type="button" class="sv-close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>' +
      '<div class="sv-body"></div></div>';
    document.body.appendChild(wrap);
    var p = new Player(wrap.querySelector('.sv-body'), x, o);
    open = { wrap: wrap, p: p, back: back, key: function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); p.next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); p.go(p.i - 1); }
      else if (e.key === ' ' || e.key === 'k') { if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; e.preventDefault(); if (p.done) p.restart(); else if (p.on) p.pause(); else p.play(); }
      else if (e.key === 'Tab') {      // keep focus inside the sheet
        var f = wrap.querySelectorAll('button:not([disabled])'); if (!f.length) return;
        var a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    } };
    document.addEventListener('keydown', open.key);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    wrap.querySelector('.sv-close').addEventListener('click', close);
    document.documentElement.classList.add('sv-lock');
    requestAnimationFrame(function () { wrap.classList.add('in'); });
    wrap.querySelector('.sv-close').focus();
    p.play();
    return p;
  }
  function close() {
    if (!open) return;
    var o = open; open = null;
    document.removeEventListener('keydown', o.key);
    o.p.pause();
    document.documentElement.classList.remove('sv-lock');
    o.wrap.classList.remove('in');
    setTimeout(function () { if (o.wrap.parentNode) o.wrap.parentNode.removeChild(o.wrap); }, reduced() ? 0 : 220);
    if (o.back && o.back.focus) try { o.back.focus(); } catch (e) { }
  }

  /* ------------------------------------------------------------------ buttons on explanations */
  var REG = {}, nid = 0;
  function btn(x, o) {
    if (!x || !has(x, o)) return '';
    var id = 'sv' + (++nid); REG[id] = { x: x, o: o || {} };
    return '<button type="button" class="sv-btn" data-sv="' + id + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>Watch the solution</button>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-sv]');
    if (!b) return;
    var r = REG[b.getAttribute('data-sv')]; if (!r) return;
    e.preventDefault();
    show(r.x, r.o);
  });

  function mount(el, x, o) { return new Player(el, x, o || {}); }

  window.IsatSolve = { btn: btn, has: has, steps: steps, open: show, close: close, mount: mount, _sentences: sentences };
})();
