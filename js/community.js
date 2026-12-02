/* isatprep · Community board (community.html).
   Members of the marathon group post questions, scores, tips and off-topic chat; others comment and upvote.
   Everything goes through the cm_* database functions in supabase/community.sql (members only, checked there).
   Images are shrunk in the browser and uploaded to the Storage bucket "community", into the member's own folder.
   Views (in the address hash):  #  feed   ·   #p=<id>  one post   ·   #new  write a post   ·   #edit=<id>  edit yours */
(function () {
  'use strict';
  var CFG = window.SAT_CONFIG || {};
  var $app = document.getElementById('app');
  var FLAIRS = [['help', 'SAT help'], ['scores', 'Scores & wins'], ['tips', 'Study tips'], ['offtopic', 'Off-topic']];
  var FLAIR = {}; FLAIRS.forEach(function (f) { FLAIR[f[0]] = f[1]; });
  var MAX_IMAGES = 4, IMG_SIDE = 1600;
  var state = { sort: 'hot', flair: null, page: 0, posts: [], more: false };
  var ERR = {
    slow_down: 'You’re posting very fast. Wait a little and try again.', banned: 'You can’t post right now: a moderator paused your account.',
    not_member: 'Only members of the marathon group can post.', not_signed_in: 'Please log in again.', not_found: 'That post was removed.',
    too_many_images: 'Up to 4 images per post.', bad_image: 'One of the images didn’t upload. Remove it and try again.'
  };

  /* ------------------------------------------------------------------ helpers */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function rpc(fn, args) { return IsatAccount.rpc(fn, args); }
  function errText(e) { var m = String((e && e.message) || ''); for (var k in ERR) if (m.indexOf(k) !== -1) return ERR[k]; return 'Something went wrong. Check your connection and try again.'; }
  function me() { return (window.IsatAccount && IsatAccount.me()) || {}; }
  function ago(iso) {
    var t = Date.parse(iso), s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (s < 86400) return Math.floor(s / 3600) + 'h'; if (s < 7 * 86400) return Math.floor(s / 86400) + 'd';
    return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }
  function imgUrl(path) { return CFG.supabaseUrl + '/storage/v1/object/public/community/' + path.split('/').map(encodeURIComponent).join('/'); }
  // Author name, linking to their profile (user.html).
  function who(a) {
    if (!a) return '<span class="cm-who">[deleted]</span>';
    var href = 'user.html?' + (a.username ? 'u=' + encodeURIComponent(a.username) : 'id=' + a.id);
    return '<a class="cm-who" href="' + href + '">' + esc(a.name || ('@' + a.username) || 'Member') + (a.username && a.name ? ' <small>@' + esc(a.username) + '</small>' : '') + '</a>' + (a.admin ? ' <span class="pill o">admin</span>' : '');
  }
  // Text → safe HTML: escaped, links clickable, line breaks kept. Math ($…$) is drawn afterwards by KaTeX.
  function rich(s) {
    return esc(s).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener nofollow ugc">$1</a>').replace(/\n/g, '<br>');
  }
  function math(el) {
    if (!el || !window.renderMathInElement) return;
    try { renderMathInElement(el, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }], throwOnError: false, ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'] }); } catch (e) { }
  }
  function header() {
    var tabs = (window.IsatNav && IsatNav.tabs) || [], nm = (me().first_name || '?');
    return '<header class="top"><a class="logo" href="home.html"><i aria-hidden="true"></i>' + esc(CFG.brand || 'isatprep') + '</a>' +
      '<nav class="dnav" aria-label="Main">' + tabs.map(function (t) { return '<a href="' + t.href + '"' + (t.id === 'community' ? ' class="on" aria-current="page"' : '') + '>' + t.label + '</a>'; }).join('') + '</nav>' +
      '<a class="me" href="profile.html" aria-label="Your profile">' + esc(nm.charAt(0).toUpperCase()) + '</a></header>';
  }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'cm-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.classList.add('show'); }, 10);
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 3200);
  }
  // Small dialog: { title, body (HTML), actions: [{label, value, primary, danger}] } → Promise of the clicked value (null = cancel).
  function dialog(o) {
    return new Promise(function (res) {
      var d = document.createElement('div'); d.className = 'cm-dlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
      d.innerHTML = '<div class="cm-dlg-card"><h2>' + esc(o.title) + '</h2>' + (o.body || '') + '<div class="cm-dlg-row">' +
        (o.actions || []).map(function (a, i) { return '<button class="' + (a.primary ? 'btn' : 'mini') + (a.danger ? ' danger' : '') + '" data-i="' + i + '">' + esc(a.label) + '</button>'; }).join('') +
        '<button class="mini" data-i="-1">Cancel</button></div></div>';
      document.body.appendChild(d);
      var done = function (v) { d.remove(); document.removeEventListener('keydown', key); res(v); };
      var key = function (e) { if (e.key === 'Escape') done(null); };
      document.addEventListener('keydown', key);
      d.addEventListener('click', function (e) {
        if (e.target === d) return done(null);
        var b = e.target.closest('[data-i]'); if (!b) return;
        var i = +b.getAttribute('data-i'); if (i < 0) return done(null);
        var a = o.actions[i], inp = $('textarea, input', d);
        done({ value: a.value, text: inp ? inp.value : '' });
      });
      var f = $('textarea, input, .btn', d); if (f) f.focus();
    });
  }

  /* ------------------------------------------------------------------ feed */
  function feedHTML() {
    var tab = function (id, label) { return '<button data-sort="' + id + '" aria-pressed="' + (state.sort === id) + '">' + label + '</button>'; };
    var chip = function (id, label) { return '<button class="cm-chip' + (state.flair === id ? ' on' : '') + '" data-flair="' + (id || '') + '" aria-pressed="' + (state.flair === id) + '">' + label + '</button>'; };
    return '<div class="wrap">' + header() +
      '<div class="cm-head"><div><div class="cap">Members only</div><h1 class="hello">Community</h1><p class="sub">Ask about a question, share a score, swap study tips.</p></div>' +
      '<div class="cm-head-acts"><a class="mini" href="user.html">Find people</a><a class="btn" href="#new">New post</a></div></div>' +
      '<div class="filters" role="group" aria-label="Sort">' + tab('hot', 'Hot') + tab('new', 'New') + tab('top', 'Top') + '</div>' +
      '<div class="cm-chips" role="group" aria-label="Topic">' + chip(null, 'All') + FLAIRS.map(function (f) { return chip(f[0], f[1]); }).join('') + '</div>' +
      '<div id="cmList" class="cm-list" aria-live="polite"><p class="empty">Loading posts…</p></div>' +
      '<p class="foot">Be kind. Posts that break the group rules are removed.</p></div>';
  }
  function cardHTML(p) {
    var img = p.images && p.images[0] ? '<img class="cm-thumb" src="' + esc(imgUrl(p.images[0])) + '" alt="" loading="lazy">' : '';
    var text = (p.body || '').replace(/\s+/g, ' ').slice(0, 220);
    return '<article class="cm-card' + (p.pinned ? ' pinned' : '') + '">' + voteHTML('post', p) +
      '<div class="cm-main">' +
        '<div class="cm-meta"><span class="pill' + (p.flair === 'help' ? ' o' : '') + '">' + esc(FLAIR[p.flair] || p.flair) + '</span>' + (p.pinned ? '<span class="pill w">Pinned</span>' : '') + who(p.author) + '<span class="cm-ago">' + ago(p.at) + '</span></div>' +
        '<a class="cm-open" href="#p=' + p.id + '"><h2 class="cm-title">' + esc(p.title) + '</h2>' + (text ? '<p class="cm-snip">' + esc(text) + (p.body.length > 220 ? '…' : '') + '</p>' : '') +
        '<div class="cm-foot"><span>' + p.comments + (p.comments === 1 ? ' comment' : ' comments') + '</span>' + (p.images && p.images.length > 1 ? '<span>' + p.images.length + ' images</span>' : '') + '</div></a>' +
      '</div>' + (img ? '<a class="cm-open" href="#p=' + p.id + '" tabindex="-1" aria-hidden="true">' + img + '</a>' : '') + '</article>';
  }
  function voteHTML(kind, x) {
    return '<button class="cm-vote' + (x.voted ? ' on' : '') + '" data-vote="' + kind + ':' + x.id + '" aria-pressed="' + !!x.voted + '" aria-label="Upvote, ' + x.score + ' so far">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l7 8h-4.5v6h-5v-6H5z"/></svg><b>' + x.score + '</b></button>';
  }
  function loadFeed(append) {
    var list = $('#cmList');
    rpc('cm_feed', { p_sort: state.sort, p_flair: state.flair, p_page: state.page }).then(function (rows) {
      rows = rows || [];
      state.posts = append ? state.posts.concat(rows) : rows;
      state.more = rows.length === 20;
      if (!$('#cmList')) return;
      list.innerHTML = state.posts.length ? state.posts.map(cardHTML).join('') + (state.more ? '<button class="mini cm-more" data-more>Load more</button>' : '')
        : '<p class="empty">No posts here yet. Be the first: <a class="tl" href="#new">write a post</a>.</p>';
      math(list);
    }, function (e) { if (list) list.innerHTML = '<p class="empty">' + esc(errText(e)) + '</p>'; });
  }
  function screenFeed() {
    $app.innerHTML = feedHTML();
    state.page = 0; loadFeed(false);
  }

  /* ------------------------------------------------------------------ one post */
  var cur = null;    // { post, comments, admin }
  function commentHTML(c, replies) {
    var body = c.status === 'deleted' ? '<p class="cm-gone">[deleted]</p>' : c.status === 'hidden' && c.body == null ? '<p class="cm-gone">[removed by a moderator]</p>'
      : '<div class="cm-body">' + (c.status === 'hidden' ? '<span class="pill w">Hidden</span> ' : '') + rich(c.body) + '</div>';
    var acts = c.status === 'deleted' ? '' : '<div class="cm-acts">' + voteHTML('comment', c) +
      (c.parent ? '' : '<button class="cm-link" data-reply="' + c.id + '">Reply</button>') +
      (c.mine ? '<button class="cm-link" data-cedit="' + c.id + '">Edit</button><button class="cm-link" data-cdel="' + c.id + '">Delete</button>' : '<button class="cm-link" data-report="comment:' + c.id + '">Report</button>') +
      (cur.admin && !c.mine ? '<button class="cm-link" data-mod="comment:' + c.id + '">Moderate</button>' : '') + '</div>';
    return '<div class="cm-c" id="c' + c.id + '"><div class="cm-meta">' + who(c.author) + '<span class="cm-ago">' + ago(c.at) + (c.edited ? ' · edited' : '') + '</span></div>' + body + acts +
      '<div class="cm-replyslot" data-slot="' + c.id + '"></div>' +
      (replies && replies.length ? '<div class="cm-replies">' + replies.map(function (r) { return commentHTML(r, null); }).join('') + '</div>' : '') + '</div>';
  }
  function postHTML() {
    var p = cur.post, tops = cur.comments.filter(function (c) { return !c.parent; });
    var kids = {}; cur.comments.forEach(function (c) { if (c.parent) (kids[c.parent] = kids[c.parent] || []).push(c); });
    var imgs = (p.images || []).map(function (x) { return '<a href="' + esc(imgUrl(x)) + '" target="_blank" rel="noopener"><img src="' + esc(imgUrl(x)) + '" alt="Image in the post" loading="lazy"></a>'; }).join('');
    var acts = (p.mine ? '<a class="cm-link" href="#edit=' + p.id + '">Edit</a><button class="cm-link" data-pdel="' + p.id + '">Delete</button>' : '<button class="cm-link" data-report="post:' + p.id + '">Report</button>') +
      (cur.admin ? '<button class="cm-link" data-mod="post:' + p.id + '">Moderate</button>' : '');
    return '<div class="wrap">' + header() + '<a class="cm-back" href="#">← Community</a>' +
      '<article class="cm-post">' +
        '<div class="cm-meta"><span class="pill' + (p.flair === 'help' ? ' o' : '') + '">' + esc(FLAIR[p.flair] || p.flair) + '</span>' + (p.pinned ? '<span class="pill w">Pinned</span>' : '') + (p.status === 'hidden' ? '<span class="pill w">Hidden</span>' : '') +
          who(p.author) + '<span class="cm-ago">' + ago(p.at) + (p.edited ? ' · edited' : '') + '</span></div>' +
        '<h1 class="cm-ptitle">' + esc(p.title) + '</h1>' +
        (p.body ? '<div class="cm-body cm-pbody">' + rich(p.body) + '</div>' : '') +
        (imgs ? '<div class="cm-imgs n' + p.images.length + '">' + imgs + '</div>' : '') +
        '<div class="cm-acts">' + voteHTML('post', p) + '<span class="cm-count">' + p.comments + (p.comments === 1 ? ' comment' : ' comments') + '</span>' + acts + '</div>' +
      '</article>' +
      '<section class="cm-comments"><h3>Comments</h3>' +
        '<form class="cm-reply" data-form="top"><label class="sr" for="cTop">Write a comment</label><textarea id="cTop" maxlength="4000" rows="3" placeholder="Write a comment… (math: $x^2$)"></textarea><div class="cm-row"><button class="btn" type="submit">Comment</button><small class="cm-err" aria-live="polite"></small></div></form>' +
        (tops.length ? tops.map(function (c) { return commentHTML(c, kids[c.id]); }).join('') : '<p class="empty">No comments yet.</p>') +
      '</section></div>';
  }
  function screenPost(id, focus) {
    $app.innerHTML = '<div class="wrap">' + header() + '<a class="cm-back" href="#">← Community</a><p class="empty">Loading…</p></div>';
    rpc('cm_get', { p_id: id }).then(function (d) {
      cur = d;
      $app.innerHTML = postHTML(); math($app);
      if (focus) { var el = document.getElementById('c' + focus); if (el) el.scrollIntoView({ block: 'center' }); }
    }, function (e) { $app.innerHTML = '<div class="wrap">' + header() + '<a class="cm-back" href="#">← Community</a><p class="empty">' + esc(errText(e)) + '</p></div>'; });
  }

  /* ------------------------------------------------------------------ write / edit a post */
  var draft = null;   // { id?, flair, title, body, images: [{path, url, blob?}] , busy }
  function composeHTML() {
    var d = draft;
    return '<div class="wrap">' + header() + '<a class="cm-back" href="' + (d.id ? '#p=' + d.id : '#') + '">← ' + (d.id ? 'Back to the post' : 'Community') + '</a>' +
      '<form class="cm-compose" id="cmForm" novalidate><h1 class="hello">' + (d.id ? 'Edit post' : 'New post') + '</h1>' +
        '<fieldset class="cm-flairs"><legend class="cap">Topic</legend>' + FLAIRS.map(function (f) {
          return '<label class="cm-chip' + (d.flair === f[0] ? ' on' : '') + '"><input type="radio" name="flair" value="' + f[0] + '"' + (d.flair === f[0] ? ' checked' : '') + '>' + f[1] + '</label>';
        }).join('') + '</fieldset>' +
        '<label class="cm-field"><span class="cap">Title</span><input id="cmTitle" maxlength="160" required placeholder="e.g. How do I solve this circle question?" value="' + esc(d.title) + '"></label>' +
        '<label class="cm-field"><span class="cap">Text <small>(optional · math like $x^2+3x$ works)</small></span><textarea id="cmBody" rows="8" maxlength="8000" placeholder="Add details, your work, or what you’re stuck on.">' + esc(d.body) + '</textarea></label>' +
        '<div class="cm-field"><span class="cap">Images <small>(up to 4)</small></span><div class="cm-pick">' +
          d.images.map(function (im, i) { return '<div class="cm-pimg"><img src="' + esc(im.url) + '" alt="Image ' + (i + 1) + '"><button type="button" class="cm-x" data-rmimg="' + i + '" aria-label="Remove image ' + (i + 1) + '">×</button></div>'; }).join('') +
          (d.images.length < MAX_IMAGES ? '<label class="cm-add"><input type="file" id="cmFile" accept="image/*" multiple hidden><span>+ Add image</span></label>' : '') +
        '</div></div>' +
        '<div class="cm-row"><button class="btn" type="submit" id="cmSend"' + (d.busy ? ' disabled' : '') + '>' + (d.busy ? esc(d.busy) : d.id ? 'Save' : 'Post') + '</button><small class="cm-err" id="cmErr" aria-live="polite"></small></div>' +
      '</form></div>';
  }
  function keepDraft() { if (!draft || !$('#cmForm')) return; draft.title = $('#cmTitle').value; draft.body = $('#cmBody').value; var f = $('input[name=flair]:checked'); if (f) draft.flair = f.value; }
  function paintCompose() { $app.innerHTML = composeHTML(); }
  function screenCompose(editId) {
    if (!editId) {
      if (!draft || draft.id) draft = { flair: state.flair || 'help', title: '', body: '', images: [] };
      // "Share in Community" from a mock or Practice result: start the post with the score
      var sh = null; try { sh = JSON.parse(sessionStorage.getItem('isatprep:share') || 'null'); sessionStorage.removeItem('isatprep:share'); } catch (e) { }
      if (sh && sh.title) draft = { flair: FLAIR[sh.flair] ? sh.flair : 'scores', title: String(sh.title).slice(0, 160), body: String(sh.body || '').slice(0, 8000), images: [] };
      paintCompose(); return;
    }
    $app.innerHTML = '<div class="wrap">' + header() + '<p class="empty">Loading…</p></div>';
    rpc('cm_get', { p_id: editId }).then(function (d) {
      var p = d.post; if (!p.mine) { location.hash = '#p=' + editId; return; }
      draft = { id: p.id, flair: p.flair, title: p.title, body: p.body, images: (p.images || []).map(function (x) { return { path: x, url: imgUrl(x) }; }) };
      paintCompose();
    }, function (e) { $app.innerHTML = '<div class="wrap">' + header() + '<p class="empty">' + esc(errText(e)) + '</p></div>'; });
  }
  // Shrink a photo to at most 1600 px on the long side, as WebP (JPEG where WebP can't be made), and keep it under
  // ~950 KB (the storage limit is 1 MB) by lowering the quality, then the size, if needed.
  function encode(c, type, q) { return new Promise(function (res) { c.toBlob(function (b) { res(b); }, type, q); }); }
  function shrink(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); res(img); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('not_an_image')); };
      img.src = url;
    }).then(function (img) {
      var side = IMG_SIDE, tries = [0.82, 0.7, 0.58];
      var attempt = function () {
        var s = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        return encode(c, 'image/webp', 0.82).then(function (w) {
          var type = w && w.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
          return tries.reduce(function (p, q) {
            return p.then(function (best) { return best && best.size <= 950000 ? best : encode(c, type, q); });
          }, Promise.resolve(type === 'image/webp' ? w : null));
        }).then(function (blob) {
          if (blob && blob.size <= 950000) return blob;
          if (side <= 700) throw new Error('too_big');
          side = Math.round(side * 0.75); return attempt();
        });
      };
      return attempt();
    });
  }
  function rid() { var a = new Uint8Array(12); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function addFiles(files) {
    keepDraft();
    var room = MAX_IMAGES - draft.images.length, list = Array.prototype.slice.call(files || [], 0, room);
    if (!list.length) return;
    var tg = me().tg_id; if (!tg) { toast('Please log in again.'); return; }
    draft.busy = 'Uploading…'; paintCompose();
    IsatAccount.client().then(function (sb) {
      return list.reduce(function (p, file) {
        return p.then(function () {
          return shrink(file).then(function (blob) {
            var path = tg + '/' + rid() + (blob.type === 'image/webp' ? '.webp' : '.jpg');
            return sb.storage.from('community').upload(path, blob, { contentType: blob.type, upsert: false }).then(function (r) {
              if (r.error) throw r.error;
              draft.images.push({ path: path, url: URL.createObjectURL(blob) });
            });
          });
        });
      }, Promise.resolve());
    }).then(function () { draft.busy = null; paintCompose(); }, function (err) {
      console.warn('isatprep: image upload failed', err);
      var m = String((err && (err.message || err.error)) || ''), txt = /not_an_image/.test(m) ? 'That file isn’t an image the browser can open. Try a JPG or PNG.'
        : /too_big/.test(m) ? 'That image is too large even after shrinking. Try a screenshot or a smaller photo.'
        : /row-level|security|policy|unauthor|403/i.test(m) ? 'Uploads aren’t allowed for your account right now. Log out and in again, or tell a moderator.'
        : 'An image didn’t upload (' + (m || 'network error').slice(0, 80) + '). Check your connection and try again.';
      draft.busy = null; paintCompose(); var e = $('#cmErr'); if (e) e.textContent = txt;
    });
  }
  function submitPost() {
    keepDraft();
    var err = $('#cmErr'), t = draft.title.trim();
    if (t.length < 3) { err.textContent = 'Give your post a title (at least 3 characters).'; $('#cmTitle').focus(); return; }
    if (!FLAIR[draft.flair]) { err.textContent = 'Pick a topic.'; return; }
    draft.busy = draft.id ? 'Saving…' : 'Posting…'; paintCompose();
    var imgs = draft.images.map(function (i) { return i.path; });
    var call = draft.id ? rpc('cm_edit_post', { p_id: draft.id, p_flair: draft.flair, p_title: t, p_body: draft.body, p_images: imgs }).then(function () { return draft.id; })
      : rpc('cm_create_post', { p_flair: draft.flair, p_title: t, p_body: draft.body, p_images: imgs });
    call.then(function (id) { draft = null; location.hash = '#p=' + id; }, function (e) { draft.busy = null; paintCompose(); $('#cmErr').textContent = errText(e); });
  }

  /* ------------------------------------------------------------------ clicks */
  function vote(btn) {
    var p = btn.getAttribute('data-vote').split(':'), on = !btn.classList.contains('on'), b = $('b', btn), n = +b.textContent;
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); b.textContent = n + (on ? 1 : -1);
    rpc('cm_vote', { p_kind: p[0], p_id: +p[1], p_on: on }).then(function (s) { b.textContent = s; }, function (e) {
      btn.classList.toggle('on', !on); btn.setAttribute('aria-pressed', !on); b.textContent = n; toast(errText(e));
    });
  }
  function report(kind, id) {
    dialog({ title: 'Report this ' + kind, body: '<p class="sub">A moderator will look at it. What’s wrong?</p><label class="sr" for="rp">Reason</label><textarea id="rp" rows="3" maxlength="300" placeholder="e.g. spam, rude, shares answers…"></textarea>', actions: [{ label: 'Report', value: 'go', primary: true }] })
      .then(function (r) { if (!r) return; rpc('cm_report', { p_kind: kind, p_id: id, p_reason: r.text || '' }).then(function () { toast('Thanks, a moderator will check it.'); }, function (e) { toast(errText(e)); }); });
  }
  function moderate(kind, id) {
    var item = kind === 'post' ? cur.post : cur.comments.filter(function (c) { return c.id === id; })[0] || {};
    var acts = [];
    if (kind === 'post') acts.push({ label: item.pinned ? 'Unpin' : 'Pin to top', value: item.pinned ? 'unpin' : 'pin' });
    acts.push({ label: item.status === 'hidden' ? 'Unhide' : 'Hide', value: item.status === 'hidden' ? 'unhide' : 'hide' });
    acts.push({ label: 'Delete', value: 'delete', danger: true });
    acts.push({ label: 'Ban author 7 days', value: 'ban7', danger: true }, { label: 'Ban author', value: 'ban', danger: true });
    dialog({ title: 'Moderate this ' + kind, body: '<p class="sub">Hidden items are only visible to you and the author. Banned members can still read, but can’t post, comment or vote.</p>', actions: acts }).then(function (r) {
      if (!r) return;
      var call = r.value === 'ban7' || r.value === 'ban' ? rpc('cm_admin_ban', { p_kind: kind, p_id: id, p_days: r.value === 'ban7' ? 7 : null, p_reason: '' })
        : rpc('cm_admin_act', { p_kind: kind, p_id: id, p_action: r.value });
      call.then(function () { toast('Done.'); if (kind === 'post' && r.value === 'delete') location.hash = '#'; else screenPost(cur.post.id); }, function (e) { toast(errText(e)); });
    });
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target, b;
    if ((b = t.closest('[data-vote]'))) { ev.preventDefault(); return vote(b); }
    if ((b = t.closest('[data-sort]'))) { state.sort = b.getAttribute('data-sort'); return screenFeed(); }
    if ((b = t.closest('[data-flair]')) && !$('#cmForm')) { state.flair = b.getAttribute('data-flair') || null; return screenFeed(); }
    if (t.closest('[data-more]')) { state.page++; return loadFeed(true); }
    if ((b = t.closest('[data-rmimg]'))) { keepDraft(); draft.images.splice(+b.getAttribute('data-rmimg'), 1); return paintCompose(); }
    if ((b = t.closest('[data-report]'))) { var r = b.getAttribute('data-report').split(':'); return report(r[0], +r[1]); }
    if ((b = t.closest('[data-mod]'))) { var m = b.getAttribute('data-mod').split(':'); return moderate(m[0], +m[1]); }
    if ((b = t.closest('[data-pdel]'))) {
      return dialog({ title: 'Delete your post?', body: '<p class="sub">It disappears for everyone, with its comments.</p>', actions: [{ label: 'Delete', value: 'go', primary: true, danger: true }] })
        .then(function (r) { if (r) rpc('cm_delete_post', { p_id: +b.getAttribute('data-pdel') }).then(function () { location.hash = '#'; }, function (e) { toast(errText(e)); }); });
    }
    if ((b = t.closest('[data-cdel]'))) {
      return dialog({ title: 'Delete your comment?', actions: [{ label: 'Delete', value: 'go', primary: true, danger: true }] })
        .then(function (r) { if (r) rpc('cm_delete_comment', { p_id: +b.getAttribute('data-cdel') }).then(function () { screenPost(cur.post.id); }, function (e) { toast(errText(e)); }); });
    }
    if ((b = t.closest('[data-cedit]'))) {
      var id = +b.getAttribute('data-cedit'), c = cur.comments.filter(function (x) { return x.id === id; })[0];
      return dialog({ title: 'Edit comment', body: '<label class="sr" for="ce">Comment</label><textarea id="ce" rows="5" maxlength="4000">' + esc(c.body) + '</textarea>', actions: [{ label: 'Save', value: 'go', primary: true }] })
        .then(function (r) { if (r && r.text.trim()) rpc('cm_edit_comment', { p_id: id, p_body: r.text }).then(function () { screenPost(cur.post.id, id); }, function (e) { toast(errText(e)); }); });
    }
    if ((b = t.closest('[data-reply]'))) {
      var pid = b.getAttribute('data-reply'), slot = $('[data-slot="' + pid + '"]');
      if (slot.innerHTML) { slot.innerHTML = ''; return; }
      slot.innerHTML = '<form class="cm-reply" data-form="' + pid + '"><label class="sr" for="r' + pid + '">Reply</label><textarea id="r' + pid + '" maxlength="4000" rows="2" placeholder="Write a reply…"></textarea><div class="cm-row"><button class="btn" type="submit">Reply</button><small class="cm-err" aria-live="polite"></small></div></form>';
      $('textarea', slot).focus();
    }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'cmFile') addFiles(ev.target.files);
    if (ev.target.name === 'flair') { keepDraft(); document.querySelectorAll('.cm-flairs .cm-chip').forEach(function (l) { l.classList.toggle('on', $('input', l).checked); }); }
  });
  document.addEventListener('submit', function (ev) {
    var f = ev.target;
    if (f.id === 'cmForm') { ev.preventDefault(); if (!draft.busy) submitPost(); return; }
    if (f.classList.contains('cm-reply')) {
      ev.preventDefault();
      var ta = $('textarea', f), btn = $('button', f), err = $('.cm-err', f), txt = ta.value.trim(), parent = f.getAttribute('data-form');
      if (!txt) { ta.focus(); return; }
      btn.disabled = true;
      rpc('cm_comment', { p_post: cur.post.id, p_parent: parent === 'top' ? null : +parent, p_body: txt }).then(function (id) { screenPost(cur.post.id, id); }, function (e) { btn.disabled = false; err.textContent = errText(e); });
    }
  });

  /* ------------------------------------------------------------------ boot */
  function route() {
    window.scrollTo(0, 0);
    var h = location.hash, m;
    if ((m = h.match(/^#p=(\d+)/))) return screenPost(+m[1]);
    if (h === '#new') return screenCompose(null);
    if ((m = h.match(/^#edit=(\d+)/))) return screenCompose(+m[1]);
    screenFeed();
  }
  if (!window.IsatAccount || !IsatAccount.on()) {
    $app.innerHTML = '<div class="wrap">' + header() + '<p class="empty">The Community board needs the Telegram login, which is switched off.</p></div>';
    return;
  }
  IsatGate(function () {
    window.addEventListener('hashchange', function () { if ($('#cmForm')) keepDraft(); route(); });
    route();
  });
})();
