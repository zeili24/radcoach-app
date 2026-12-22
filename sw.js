// Offline & schneller Start: Die App-Dateien kommen sofort aus dem Zwischenspeicher; im Hintergrund wird geprüft,
// ob es eine neue Version gibt. Wenn ja, werden ALLE Dateien gemeinsam ersetzt und die App bekommt Bescheid.
// Die Trainingsdaten (data.enc) und die GitHub-API laufen nie über diesen Speicher.
const CACHE = 'radcoach-v2';
const SHELL = ['./', 'app.css', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];

self.addEventListener('install', e => { self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'}))))) });
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

const same = (a, b) => { if (a.byteLength !== b.byteLength) return false; const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true };
let lastCheck = 0, checking = null;
function check(wait) {
  if (checking || Date.now() - lastCheck < 60000) return checking || Promise.resolve();
  lastCheck = Date.now();
  checking = (async () => {
    if (wait) await new Promise(r => setTimeout(r, wait));  // erst die laufende Seite fertig laden lassen
    const c = await caches.open(CACHE), fresh = []; let changed = false;
    for (const u of SHELL) { const r = await fetch(new Request(u, {cache: 'no-cache'})); if (!r.ok) return;
      const body = await r.clone().arrayBuffer(), old = await c.match(u);
      if (!old || !same(body, await old.arrayBuffer())) changed = true;
      fresh.push([u, r]) }
    if (!changed) return;
    await Promise.all(fresh.map(([u, r]) => c.put(u, r)));
    for (const cl of await self.clients.matchAll({type: 'window'})) cl.postMessage({type: 'updated'})
  })().catch(() => {}).finally(() => { checking = null });
  return checking }

self.addEventListener('message', e => { if (e.data === 'check') { lastCheck = 0; e.waitUntil(check(0)) } });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;       // GitHub-API: nie anfassen
  if (u.pathname.endsWith('/data.enc') || u.pathname.includes('/_')) return;    // Daten immer frisch aus dem Netz
  const nav = e.request.mode === 'navigate';
  if (nav) e.waitUntil(check(3000));
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(nav ? './' : e.request, {ignoreSearch: true});
    if (hit) return hit;
    try { const r = await fetch(e.request); if (r.ok && !nav) c.put(e.request, r.clone()); return r }
    catch { return (await c.match('./')) || Response.error() } })()) });
