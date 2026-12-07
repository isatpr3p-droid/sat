/* isatprep · service worker (registered by js/nav.js)
   Keeps the site's versioned files (css/, js/, vendor/, the locked question banks: anything requested with ?v=<hash>)
   on the device, so switching pages doesn't wait for the phone to re-check each file with the server. The build
   (build/catalog.py fingerprint_pages) changes a file's ?v= whenever the file changes, so an updated file is always
   fetched fresh, and the older copy of it is dropped.
   Everything else goes to the network exactly as before: the pages themselves (HTML), the mock tests (tests/), the
   server (Supabase), music, pictures and other sites.
   To switch it off for everyone: replace this file's code with
     self.addEventListener('install', function () { self.skipWaiting(); });
     self.addEventListener('activate', function () { self.registration.unregister(); caches.delete('isat-files-1'); });
*/
var CACHE = 'isat-files-1';
var BASE = new URL('./', self.location.href).pathname;

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('isat-files-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function keep(req) {
  if (req.method !== 'GET' || req.headers.has('range')) return false;
  var u = new URL(req.url);
  if (u.origin !== self.location.origin || u.pathname.indexOf(BASE) !== 0) return false;
  var rest = u.pathname.slice(BASE.length);
  if (!/^(css|js|vendor|practice)\//.test(rest)) return false;
  return /^\?v=[\w.-]+$/.test(u.search);
}
// After saving a new version of a file, drop the copies of its older versions.
function prune(c, url) {
  var path = new URL(url).pathname;
  return c.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.url !== url && new URL(k.url).pathname === path; }).map(function (k) { return c.delete(k); }));
  });
}
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (!keep(req)) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(req, { ignoreVary: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          e.waitUntil(c.put(req, copy).then(function () { return prune(c, req.url); }).catch(function () { }));
        }
        return res;
      });
    });
  }).catch(function () { return fetch(req); }));
});
