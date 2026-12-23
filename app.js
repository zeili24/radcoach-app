/* radcoach – Handy-App.
   Lädt den verschlüsselten Schnappschuss (data.enc), entschlüsselt ihn lokal und schickt Änderungen
   (Gefühl, Verschieben, Nachholen, Auslassen) verschlüsselt in den Branch "inbox" des App-Repos.
   Startet sofort mit dem zuletzt gesehenen Stand und holt den neuen im Hintergrund. */
'use strict';
const VERSION = '2.0';
const LS = {get: k => { try { return JSON.parse(localStorage.getItem('rc_' + k)) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem('rc_' + k, JSON.stringify(v)) } catch {} }, del: k => localStorage.removeItem('rc_' + k)};
(() => { const t = LS.get('theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t })();

const $ = s => document.querySelector(s);
const DEV = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);   // lokale Testumgebung: tools/dev_mobile.py
const GH = DEV ? location.origin + '/_gh' : 'https://api.github.com';
const DN = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const DNL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MN = ['Jän', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MNL = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const STATUS = {strong: ['good', 'übertroffen', 'up'], done: ['good', 'geschafft', 'check'], partial: ['warn', 'teilweise', 'alert'],
  failed: ['crit', 'nicht geschafft', 'x'], missed: ['', 'ausgelassen', 'skip']};
const RPE = {1: 'sehr locker', 2: 'locker', 3: 'leicht', 4: 'angenehm', 5: 'mittel', 6: 'fordernd', 7: 'hart',
  8: 'sehr hart', 9: 'am Limit', 10: 'maximal'};
const PH = {base: 'Grundlage', build: 'Aufbau', peak: 'Spitze', taper: 'Tapering', recovery: 'Erholung'};
const PHC = {base: 'var(--blue)', build: 'var(--orange)', peak: 'var(--aqua)', taper: 'var(--yellow)', recovery: 'var(--ink3)'};
const LEVELS = {sweetspot: 'Sweet Spot', threshold: 'Schwelle', over_under: 'Over-Unders', vo2max: 'VO2max', pyramid: 'Pyramide',
  microbursts: 'Microbursts', anaerobic: 'Anaerob', tempo: 'Tempo', endurance_tempo: 'Grundlage+Tempo', durability: 'Lang+Finale',
  race_sim: 'Rennsimulation', climbing: 'Kraftausdauer'};
const LIMITER = {sprint: 'Sprint', anaerobic: 'Anaerobe Leistung (1 min)', vo2max: 'VO2max (5 min)', threshold: 'Schwelle'};
let S = null, KEYS = null, ENV = null, LOCKENV = null, tab = 'today', PMCR = LS.get('pmcr') || '3m';
const NET = {offline: false}, AUTH = {bad: false};

// ------------------------------------------------------------------ Symbole (eigene, als SVG)
const ICON = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  cal: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  bars: '<path d="M5 20v-7M12 20V4M19 20v-11"/>',
  pulse: '<path d="M2.5 12h4l2.5-7 4.5 14 2.5-7h5.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.2L3.5 9"/><path d="M3.5 4v5h5"/><path d="M4 13a8 8 0 0 0 14.5 4.2l2-2.2"/><path d="M20.5 20v-5h-5"/>',
  gear: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96 6 6 0 0 1 11.5 1.5A3.8 3.8 0 0 1 17.5 18.5z"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  redo: '<path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20.5 5v6h-6"/>',
  swap: '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  skip: '<path d="m5 5 9 7-9 7zM19 5v14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>',
  off: '<path d="M3 3l18 18"/><path d="M7 18.5a4.5 4.5 0 0 1-1.6-8.7M9.5 5.6a6 6 0 0 1 8.4 5.4 3.8 3.8 0 0 1 1.9 6.6"/>',
  alert: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>'};
const ic = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n] || ''}</svg>`;

// ------------------------------------------------------------------ Hilfen
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const D = s => new Date(s.slice(0, 10) + 'T12:00');
const TODAY = () => iso(new Date());
const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d) };
const monday = s => addDays(s, -((D(s).getDay() + 6) % 7));
const dlabel = s => { const d = D(s); return `${DN[d.getDay()]} ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.` };
const dshort = s => { const d = D(s); return `${d.getDate()}.${d.getMonth() + 1}.` };
const dnice = s => { const t = TODAY(); return s === t ? 'Heute' : s === addDays(t, 1) ? 'Morgen' : s === addDays(t, -1) ? 'Gestern' : dlabel(s) };
const mins = s => Math.round(s / 60);
const hours = s => de1(s / 3600);
const fmt = s => { const m = Math.floor(s / 60), r = Math.round(s % 60); return r ? `${m}:${pad(r)}` : `${m}′` };
const de1 = v => (Math.round(v * 10) / 10).toLocaleString('de-AT', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const sg = (v, f = Math.round) => (v > 0 ? '+' : v < 0 ? '−' : '±') + String(f(Math.abs(v)));
const sum = (a, f) => a.reduce((n, x) => n + (f(x) || 0), 0);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const zc = p => p < .56 ? 'var(--z1)' : p < .76 ? 'var(--z2)' : p < .88 ? 'var(--z3)' : p < 1 ? 'var(--z4)' : p < 1.2 ? 'var(--z5)' : p < 1.5 ? 'var(--z6)' : 'var(--z7)';
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function ago(ts) { const m = Math.round((Date.now() - new Date(ts)) / 60000);
  return m < 2 ? 'gerade eben' : m < 60 ? `vor ${m} min` : m < 1440 ? `vor ${Math.round(m / 60)} h` : `vor ${Math.round(m / 1440)} Tagen` }
function toast(msg, ms = 2800, act) { const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (act ? `<button data-a="${act.a}">${esc(act.label)}</button>` : '');
  t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms) }
function repo() {  // zeili24.github.io/radcoach-app/ -> zeili24/radcoach-app (sonst ?repo=a/b)
  const q = new URLSearchParams(location.search).get('repo'); if (q) LS.set('repo', q);
  if (LS.get('repo')) return LS.get('repo');
  const m = location.hostname.match(/^([^.]+)\.github\.io$/); const p = location.pathname.split('/').filter(Boolean)[0];
  return m && p ? `${m[1]}/${p}` : DEV ? 'dev/radcoach-app' : null }
function ticks(max, n = 4) {  // runde Achsenwerte
  max = Math.max(max, 1); const p = 10 ** Math.floor(Math.log10(max)), s = [.1, .2, .25, .5, 1, 2, 2.5, 5, 10].map(m => m * p).find(x => max / x <= n + .99);
  const list = []; for (let v = s; v <= max * .97; v += s) list.push(Math.round(v * 100) / 100);
  return {list, top: max} }

// ------------------------------------------------------------------ Krypto (passt zu radcoach/crypto.py)
async function deriveKeys(pw, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter}, base, 512)) }
async function keyObjs(raw) {
  return {enc: await crypto.subtle.importKey('raw', raw.slice(0, 32), 'AES-CTR', false, ['encrypt', 'decrypt']),
    mac: await crypto.subtle.importKey('raw', raw.slice(32), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify'])} }
async function unseal(env, k) {
  const iv = unb64(env.iv), ct = unb64(env.ct), both = new Uint8Array(iv.length + ct.length); both.set(iv); both.set(ct, iv.length);
  if (!await crypto.subtle.verify('HMAC', k.mac, unb64(env.mac), both)) throw new Error('key');
  const raw = await crypto.subtle.decrypt({name: 'AES-CTR', counter: iv, length: 64}, k.enc, ct);
  return JSON.parse(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).text()) }
async function seal(obj, k) {
  const iv = new Uint8Array(16); crypto.getRandomValues(iv.subarray(0, 8));
  const ct = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-CTR', counter: iv, length: 64}, k.enc, new TextEncoder().encode(JSON.stringify(obj))));
  const both = new Uint8Array(16 + ct.length); both.set(iv); both.set(ct, 16);
  return JSON.stringify({v: 1, iv: b64(iv), ct: b64(ct), mac: b64(await crypto.subtle.sign('HMAC', k.mac, both))}) }

// ------------------------------------------------------------------ Netz
class NetError extends Error { constructor() { super('Keine Verbindung'); this.net = true } }
function setOnline(ok) { if (NET.offline === !ok) return; NET.offline = !ok; if (S) render(true) }
async function request(url, opt = {}) {  // fetch mit Zeitlimit; Netzfehler -> NetError
  const ctl = new AbortController(), h = setTimeout(() => ctl.abort(), opt.timeout || 15000);
  const {soft, timeout, ...init} = opt;
  try { const r = await fetch(url, {cache: 'no-store', ...init, signal: ctl.signal}); setOnline(true); return r }
  catch { if (!soft) setOnline(false); throw new NetError() } finally { clearTimeout(h) } }
async function api(path, opt = {}) {
  const token = LS.get('token');
  const r = await request(GH + path, {...opt, headers: {Accept: 'application/vnd.github+json', ...(token ? {Authorization: 'Bearer ' + token} : {}),
    ...(opt.body ? {'Content-Type': 'application/json'} : {}), ...opt.headers}});
  if (r.status === 401) { if (!AUTH.bad) { AUTH.bad = true; if (S) render(true) } } else if (r.ok || r.status === 304) AUTH.bad = false;
  return r }
async function fetchEnv() {  // -> {env, etag} oder null, wenn sich seit dem letzten Abruf nichts geändert hat
  const token = LS.get('token'), rp = repo(), etag = ENV && LS.get('etag');
  if (token && rp) {  // direkt aus dem Repo – GitHub Pages braucht nach einem Lauf ~40 s, bis es die neue Datei ausliefert
    const get = tag => api(`/repos/${rp}/contents/data.enc?ref=main`, {soft: !!tag, headers: {Accept: 'application/vnd.github.raw', ...(tag ? {'If-None-Match': tag} : {})}});
    let r; try { r = await get(etag) } catch (e) { if (!etag) throw e; LS.del('etag'); r = await get(null) }  // Sicherheitsnetz: ohne „nur wenn geändert“ nochmal
    if (r.status === 304) return null;
    if (r.ok) return {env: await r.json(), etag: r.headers.get('ETag')} }
  const r = await request('data.enc?t=' + Date.now());
  if (!r.ok) throw new Error('Noch keine Daten – am PC einmal ein Update machen.');
  const env = await r.json();
  return ENV && env.ct === ENV.ct ? null : {env, etag: null} }

// ------------------------------------------------------------------ Laden & Entsperren
async function adopt({env, etag}) {  // neuen Stand übernehmen
  const raw = LS.get('keys');
  if (!raw || LS.get('salt') !== env.salt) { LOCKENV = env; return lockScreen(raw ? 'Das App-Passwort wurde geändert – bitte neu eingeben.' : null) }
  let s; try { KEYS = KEYS || await keyObjs(unb64(raw)); s = await unseal(env, KEYS) }
  catch (e) {
    if (e.message !== 'key') { if (S) toast('Neuer Stand konnte nicht gelesen werden – du siehst den letzten', 4000); else lockScreen('Die Daten konnten nicht gelesen werden – bitte später nochmal öffnen.'); return }
    LS.del('keys'); KEYS = null; LOCKENV = env; return lockScreen('Das App-Passwort wurde am PC geändert – bitte das neue eingeben.') }
  ENV = env; S = s; LS.set('cache', env); etag ? LS.set('etag', etag) : LS.del('etag');
  reconcile(); render(true) }
let SYNCING = null;
function sync(quiet) {  // neuesten Stand holen (-> true, wenn es einen neuen gab)
  if (SYNCING) return SYNCING;
  SYNCING = (async () => {
    paintStatus();
    try { const got = await fetchEnv();
      if (!got) { if (!quiet) toast('Alles aktuell – Stand ' + ago(S.generated)); return false }
      await adopt(got); if (!quiet && S) toast('Aktualisiert'); return true }
    catch (e) { if (!S) lockScreen(e.net ? 'Keine Verbindung – bitte später nochmal öffnen.' : e.message);
      else if (!quiet) toast(e.net ? 'Keine Verbindung – du siehst den letzten Stand' : e.message, 3500); return false } })();
  SYNCING.finally(() => { SYNCING = null; paintStatus() });
  return SYNCING }
async function unlock(pw) {
  const btn = $('#unlockbtn'); btn.disabled = true; btn.textContent = 'Entschlüssle …';
  try {
    const got = LOCKENV ? {env: LOCKENV, etag: null} : await fetchEnv();
    const env = got ? got.env : ENV, raw = await deriveKeys(pw, unb64(env.salt), env.iter);
    const k = await keyObjs(raw), s = await unseal(env, k);
    KEYS = k; S = s; ENV = env; LOCKENV = null; LS.set('keys', b64(raw)); LS.set('salt', env.salt); LS.set('cache', env); LS.del('etag');
    reconcile(); render(); toast('Willkommen!')
  } catch (e) { btn.disabled = false; btn.textContent = 'Entsperren'; toast(e.message === 'key' ? 'Falsches Passwort' : e.message, 3500) } }
function lockScreen(msg) {
  S = null; $('#tabs').classList.add('hidden'); closeSheet();
  $('#app').className = '';
  $('#app').innerHTML = `<div class="lock"><img class="logo" src="icon-180.png" alt="">
    <h1>radcoach</h1><div class="sub">${msg ? esc(msg) : 'Deine Trainingsdaten sind verschlüsselt.<br>Gib dein App-Passwort ein.'}</div>
    <form id="lockform"><input class="field" name="pw" type="password" autocomplete="current-password" placeholder="App-Passwort" aria-label="App-Passwort" required>
    <button class="big" id="unlockbtn">Entsperren</button></form>
    <div class="muted">Das Passwort hast du am PC bei „Handy-App einrichten“ festgelegt.<br>Vergessen? Am PC im radcoach-Menü
    „h – Handy-App einrichten“ wählen und ein neues festlegen.</div></div>` }

// ------------------------------------------------------------------ Änderungen: Warteliste -> Postfach im Repo
const pending = () => LS.get('pending') || [];
const queued = () => pending().filter(p => p.state === 'queued');
function reconcile() {  // erledigte Aufträge (von der Cloud zurückgemeldet) aus der Warteliste nehmen
  const done = Object.fromEntries((S.processed || []).map(p => [p.id, p])), left = [];
  for (const p of pending()) {
    if (done[p.id]) { if (!done[p.id].ok) toast('Nicht übernommen: ' + done[p.id].msg, 6000) }
    else if (Date.now() - p.at < 7 * 864e5) left.push(p) }
  LS.set('pending', left) }
async function send(act, label) {
  if (!LS.get('token') || !repo()) return openSettings('Für Änderungen vom Handy braucht die App einmalig einen GitHub-Token.');
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  LS.set('pending', [...pending(), {...act, id, label, at: Date.now(), state: 'queued'}]);
  closeSheet(); render(true);
  await flush(true) }
let FLUSHING = false;
async function flush(fresh) {  // alles Wartende senden; bei Netzproblemen bleibt es liegen und geht später raus
  if (FLUSHING || !KEYS || !queued().length) return; FLUSHING = true;
  let n = 0, plan = false, last = '';
  try { for (const p of queued()) {
    const {label, at, state, ...act} = p;
    const body = await seal({...act, created: new Date(at).toISOString()}, KEYS);
    let r; try { r = await api(`/repos/${repo()}/contents/inbox/${at}-${p.id}.json`, {method: 'PUT',
      body: JSON.stringify({message: label, branch: 'inbox', content: btoa(body)})}) }
    catch { if (fresh) toast(`Keine Verbindung – „${label}“ wird gesendet, sobald wieder Netz da ist`, 4500); break }
    if (!r.ok && r.status !== 422) {  // 422 = Datei gibt es schon (war beim ersten Versuch doch angekommen)
      const j = await r.json().catch(() => ({}));
      toast(r.status === 401 ? 'GitHub-Token ungültig oder abgelaufen – bitte in den Einstellungen erneuern' : 'GitHub: ' + (j.message || r.status), 6000); break }
    LS.set('pending', pending().map(x => x.id === p.id ? {...x, state: 'sent'} : x));
    n++; last = label; plan = plan || !['rpe', 'feedback'].includes(act.type) } }
  finally { FLUSHING = false }
  if (!S) return; render(true); if (!n) return;
  if (!S.cloud_repo) toast(`${last} – wird beim nächsten PC-Update übernommen`, 3500);
  else if (plan) soon();
  else toast(`${last} gespeichert – die Cloud übernimmt es beim nächsten Lauf`, 3500) }

// Plan-Änderungen sammeln: erst 10 s nach der letzten Änderung einen Cloud-Lauf starten (mehrere Änderungen = ein Lauf).
// Wird die App vorher geschlossen, startet der Lauf sofort.
let SOON = null;
function soon() { if (RUN) { RUN.again = true; return } clearTimeout(SOON && SOON.timer);
  SOON = {at: Date.now() + 10000, timer: setTimeout(flushSoon, 10000), tick: SOON ? SOON.tick : setInterval(paintRun, 1000)}; paintRun() }
function cancelSoon() { if (!SOON) return false; clearTimeout(SOON.timer); clearInterval(SOON.tick); SOON = null; return true }
function flushSoon(fast) { if (cancelSoon()) cloudRun(fast === true) }

// ------------------------------------------------------------------ Cloud-Lauf (GitHub Actions) anstoßen und verfolgen
let RUN = null;  // {started, since, phase, lastId, tick}
async function cloudRun(fast) {
  if (RUN || !S) return;
  if (!LS.get('token')) return openSettings('Zum Aktualisieren über die Cloud braucht die App einen GitHub-Token.');
  const base = `/repos/${S.cloud_repo}/actions`, run = RUN = {started: Date.now(), since: S.generated, phase: 'start', n: 0, lastId: 0};
  paintRun(); paintStatus();
  try {
    if (!fast) { const r0 = await api(base + '/runs?per_page=1');  // letzter Lauf davor – damit wir unseren sicher erkennen
      if (r0.ok) run.lastId = (((await r0.json()).workflow_runs || [])[0] || {}).id || 0; else run.noStatus = true }
    const start = keep => api(base + '/workflows/radcoach.yml/dispatches', {method: 'POST', body: JSON.stringify({ref: 'main'}), soft: keep, ...(keep ? {keepalive: true} : {})});
    let r; try { r = await start(!!fast) } catch (e) { if (!fast) throw e; r = await start(false) }  // keepalive: Anfrage überlebt das Schließen der App
    if (!r.ok) { const j = await r.json().catch(() => ({})); endRun();
      return toast(r.status === 401 ? 'GitHub-Token ungültig oder abgelaufen – bitte in den Einstellungen erneuern'
        : r.status === 403 || r.status === 404 ? 'Dem Handy-Token fehlt das Recht „Actions“ für ' + S.cloud_repo : 'GitHub: ' + (j.message || r.status), 6000) }
  } catch { endRun(); return toast('Keine Verbindung – bitte später nochmal versuchen', 4000) }
  run.phase = 'queued'; run.tick = setInterval(paintRun, 1000); pollRun(run) }
async function pollRun(run) {
  while (RUN === run) {
    await sleep(run.n++ < 3 ? 3000 : 4000); if (RUN !== run) return;
    try {
      const got = await fetchEnv();
      if (got) { await adopt(got); if (S && S.generated !== run.since) return endRun('ok') }
      if (!run.noStatus) {
        const r = await api(`/repos/${S.cloud_repo}/actions/runs?per_page=5`);
        if (!r.ok) run.noStatus = true;
        else { const w = ((await r.json()).workflow_runs || []).find(x => run.lastId ? x.id > run.lastId : new Date(x.created_at) >= run.started - 90000);
          if (w) { run.phase = w.status === 'in_progress' ? 'running' : w.status === 'completed' ? 'done' : 'queued';
            if (w.status === 'completed') {
              if (w.conclusion === 'success') { const g = await fetchEnv(); if (g) await adopt(g); return endRun(S && S.generated !== run.since ? 'ok' : 'same') }
              if (w.conclusion !== 'cancelled') return endRun('fail');
              run.noStatus = true } } } }  // abgebrochen = von einem neueren Lauf ersetzt -> nur noch auf neue Daten warten
    } catch {}
    if (Date.now() - run.started > 5 * 60e3) return endRun('slow') } }
function endRun(kind) {
  const again = RUN && RUN.again; clearInterval(RUN && RUN.tick); RUN = null; paintRun(); paintStatus();
  if (kind === 'ok') toast('Aktualisiert – neuer Stand von der Cloud');
  if (kind === 'same') toast('Alles aktuell – nichts Neues seit dem letzten Lauf', 3500);
  if (kind === 'fail') toast('Der Cloud-Lauf ist fehlgeschlagen. Später nochmal versuchen – bleibt es dabei, am PC nachsehen.', 7000);
  if (kind === 'slow') toast('Die Cloud braucht länger als üblich – später nochmal aktualisieren', 5000);
  if (again && kind) soon() }
function paintRun() {  // nur die Statuszeile neu zeichnen, nicht die ganze Seite
  const el = $('#runbar'); if (!el) return;
  if (RUN) { const s = Math.round((Date.now() - RUN.started) / 1000), pct = Math.min(94, 6 + s / 55 * 88);
    const txt = {start: 'Verbinde mit der Cloud …', queued: 'Cloud-Lauf startet …', running: 'Die Cloud holt neue Fahrten und rechnet …', done: 'Lade neuen Stand …'}[RUN.phase];
    el.innerHTML = `<div class="banner info run">${ic('cloud')}<div class="grow"><div>${txt}</div>
      <div class="meter"><i style="width:${pct.toFixed(0)}%"></i></div><div class="muted">${s} s · meist 30–60 s – du kannst normal weitermachen</div></div></div>` }
  else if (SOON) { const s = Math.max(0, Math.ceil((SOON.at - Date.now()) / 1000));
    el.innerHTML = `<div class="banner info run">${ic('clock')}<div class="grow">Änderung geht in ${s} s an die Cloud<div class="muted">Weitere Änderungen jetzt werden mitgenommen.</div></div>
      <button class="chip primary" data-a="sendnow">Jetzt</button></div>` }
  else el.innerHTML = '' }
function paintStatus() { const b = $('#refbtn'); if (!b) return;
  b.dataset.state = RUN || SYNCING ? 'sync' : NET.offline ? 'offline' : queued().length ? 'queued' : '' }

const pendingFor = d => pending().filter(p => (p.to || p.date || p.slot || p.from || '').slice(0, 10) === d || (p.from || p.slot || '').slice(0, 10) === d);
function countOn(d) {
  const day = S.days[d]; let n = day && day.items ? day.items.length : 0;
  for (const p of pending()) { if ((p.type === 'move' || p.type === 'catchup') && p.to === d) n++; if ((p.type === 'move' || p.type === 'skip') && (p.from || p.slot || '').slice(0, 10) === d) n-- }
  return n }

// ------------------------------------------------------------------ Bausteine
const watts = s => s.lo === s.hi ? `${Math.round(s.lo * S.ftp)} W` : `${Math.round(s.lo * S.ftp)}–${Math.round(s.hi * S.ftp)} W`;
function profile(w, H = 70, mode) {  // Leistungsprofil; mode 'hero' = weiß auf Farbe, 'tip' = mit Antippen
  const W = 360, T = w.duration_s || 1, top = 1.7; let x = 0, out = '';
  for (const s of w.steps || []) { const wd = s.s / T * W, lo = s.ramp ? s.lo : (s.lo + s.hi) / 2, hi = s.ramp ? s.hi : lo, gap = wd > 3 ? .8 : .15;
    const y1 = H - Math.min(top, lo) / top * H, y2 = H - Math.min(top, hi) / top * H;
    const fill = mode === 'hero' ? `rgba(255,255,255,${(.42 + Math.min(.58, lo * .42)).toFixed(2)})` : zc((lo + hi) / 2);
    out += `<path d="M${x.toFixed(1)},${H} L${x.toFixed(1)},${y1.toFixed(1)} L${(x + wd - gap).toFixed(1)},${y2.toFixed(1)} L${(x + wd - gap).toFixed(1)},${H} Z" fill="${fill}"${
      mode === 'tip' ? ` data-tip="${esc(`${fmt(s.s)} ${s.label || ''}\n${watts(s)}${s.rpm ? ' · ' + s.rpm + ' rpm' : ''}`)}"` : ''}/>`; x += wd }
  const fy = ((1 - 1 / top) * 100).toFixed(1);
  return `<div class="pf" style="height:${H}px"><svg class="${mode === 'tip' ? 'chart' : ''}" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" role="img" aria-label="Leistungsprofil ${esc(w.name)}">${out}</svg>${
    H > 30 ? `<i style="top:${fy}%"></i><span style="top:${fy}%">FTP ${S.ftp} W</span>` : ''}</div>` }
function timeAxis(T) { const m = T / 60, step = m <= 45 ? 10 : m <= 100 ? 15 : m <= 200 ? 30 : 60; let h = '';
  for (let v = 0; v <= m + .01; v += step) if (v === 0 || m - v > step * .7 || Math.abs(m - v) < .01) h += `<span style="left:${(v / m * 100).toFixed(1)}%">${v}′</span>`;
  return `<div class="axis">${h}</div>` }
function stepsTable(w) {  // gleiche Intervalle zusammenfassen: "3 × 8′ Sweet Spot / 4′ locker"
  const rows = [], st = w.steps || [];
  for (let i = 0; i < st.length;) {
    let n = 1; const a = st[i], b = st[i + 1];
    if (b && !a.ramp) { while (st[i + 2 * n] && st[i + 2 * n + 1] && st[i + 2 * n].s === a.s && st[i + 2 * n].lo === a.lo && st[i + 2 * n + 1].s === b.s && st[i + 2 * n + 1].lo === b.lo) n++ }
    if (n > 1) { rows.push([zc((a.lo + a.hi) / 2), `${n} × ${fmt(a.s)} ${esc(a.label)} / ${fmt(b.s)} locker`, `${watts(a)} / ${watts(b)}`]); i += 2 * n }
    else { rows.push([zc((a.lo + a.hi) / 2), `${fmt(a.s)} ${esc(a.label)}${a.rpm ? ` · ${a.rpm} rpm` : ''}`, watts(a)]); i++ } }
  return `<table class="steps">${rows.map(r => `<tr><td><span class="sw" style="background:${r[0]}"></span>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table>` }
const tags = w => w.catchup ? `<span class="tag blue">${ic('redo', 12)}nachgeholt vom ${dlabel(w.catchup)}</span>` : w.added ? `<span class="tag blue">${ic('plus', 12)}manuell</span>`
  : w.moved ? `<span class="tag blue">${ic('swap', 12)}verschoben</span>` : '';
const pendTag = d => { const l = pendingFor(d); return l.length ? `<span class="tag wait">${ic('clock', 12)}${l.map(p => esc(p.label) + (p.state === 'queued' ? ' (wartet auf Netz)' : '')).join(' · ')}</span>` : '' };
const pill = ev => { const s = ev && STATUS[ev.status]; if (!s) return '';
  const txt = !ev.text || ev.status === 'missed' ? s[1] : ev.status === 'done' ? esc(ev.text)
    : (ev.status === 'failed' ? 'nur ' : s[1] + ' · ') + esc(ev.text.replace(/ (geschafft|nicht geschafft)$/, ''));
  return `<span class="pill ${s[0]}">${ic(s[2], 12)}${txt}</span>` };
const banner = (icon, text, cls = '', a = '') => `<div class="banner ${cls}"${a ? ` data-a="${a}" role="button" tabindex="0"` : ''}>${ic(icon)}<div class="grow">${text}</div></div>`;
const badge = (d, today) => { const dd = D(d); return `<div class="dbadge${today ? ' today' : ''}"><b>${dd.getDate()}</b><span>${DN[dd.getDay()]}</span></div>` };
function bar(x, y, w, h, fill, flat) {  // Balken mit runder Kante am Daten-Ende
  if (h <= 0) return ''; const r = Math.min(4, h, w / 2);
  return `<path d="M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z" fill="${fill}"${flat || ''}/>` }
const tsbState = v => v > 5 ? ['blue', 'frisch'] : v >= -10 ? ['good', 'produktiv'] : v >= -30 ? ['warn', 'belastet'] : ['crit', 'überlastet'];

// ------------------------------------------------------------------ Seiten
const TABS = [['today', 'home', 'Heute'], ['plan', 'cal', 'Plan'], ['history', 'bars', 'Verlauf'], ['form', 'pulse', 'Form']];
function render(keep) {
  if (!S) return; hideTip();
  const y = window.scrollY, app = $('#app');
  $('#tabs').classList.remove('hidden');
  document.querySelectorAll('#tabs button').forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current') });
  app.className = keep ? '' : 'enter';
  app.innerHTML = ({today: pageToday, plan: pagePlan, history: pageHistory, form: pageForm})[tab]();
  window.scrollTo(0, keep ? y : 0); paintRun(); paintStatus() }

function header(over, title, extra = '') {
  return `<header class="top"><div><div class="over">${over}</div><h1>${title}</h1>${extra}</div>
  <div class="acts"><button class="iconbtn" id="refbtn" data-a="refresh" aria-label="Aktualisieren">${ic('refresh', 20)}</button>
  <button class="iconbtn" data-a="settings" aria-label="Einstellungen">${ic('gear', 20)}</button></div></header><div id="runbar" aria-live="polite"></div>` }
function notices() {
  let h = ''; const age = Date.now() - new Date(S.generated), errs = (S.cloud || {}).errors || [];
  if (NET.offline) h += banner('off', 'Offline – du siehst den letzten Stand. Änderungen gehen raus, sobald wieder Netz da ist.');
  if (AUTH.bad) h += banner('alert', '<b>Der GitHub-Token des Handys ist ungültig oder abgelaufen.</b> Tippe hier, um einen neuen einzutragen.', '', 'settings');
  if (errs.length) h += banner('alert', 'Beim letzten Cloud-Lauf: ' + esc(errs[0]));
  if (!RUN && age > 30 * 3600e3) h += banner('clock', S.cloud_repo ? `Stand: ${ago(S.generated)}. Tippe oben auf Aktualisieren – dann holt die Cloud neue Fahrten.`
    : `Stand vom PC: ${ago(S.generated)}. Neue Fahrten kommen erst, wenn am PC radcoach läuft.`, 'info');
  return h }

function weekStats(mon) {  // 7 Tage: gefahren / offen / war geplant
  const t = TODAY();
  const days = [...Array(7)].map((_, i) => { const d = addDays(mon, i), x = S.days[d] || {}, rides = x.rides || [];
    const done = sum(rides, r => r.tss), open = d >= t ? sum(x.items || [], w => w.tss) : 0;
    const was = d < t ? ((x.planned || {}).tss || 0) + ((x.planned2 || {}).tss || 0) : 0;
    return {d, done, open, was, n: rides.length, dur: sum(rides, r => r.dur), missed: d < t && !done && was > 0} });
  const wk = (S.weeks || []).find(w => w.start === mon) || {};
  const done = sum(days, x => x.done), open = sum(days, x => x.open);
  return {days, wk, done, open, target: Math.max(wk.planned_tss || 0, done + open) || wk.target_tss || 0, n: sum(days, x => x.n), dur: sum(days, x => x.dur)} }
function weekCard(mon) {
  const t = TODAY(), w = weekStats(mon), scale = Math.max(60, ...w.days.map(x => Math.max(x.done + x.open, x.was)));
  const pct = w.target ? Math.min(1, w.done / w.target) : 0, C = 2 * Math.PI * 32;
  const cols = w.days.map(x => { const light = x.missed ? x.was : x.done + x.open;
    return `<button class="wday${x.d === t ? ' today' : ''}${x.missed ? ' missed' : ''}" data-a="day" data-d="${x.d}" aria-label="${dlabel(x.d)}: ${Math.round(x.done)} TSS gefahren${x.open ? ', ' + Math.round(x.open) + ' offen' : ''}${x.missed ? ', ausgelassen' : ''}">
      <div class="col"><i style="height:${Math.min(100, light / scale * 100).toFixed(0)}%"></i><i class="done" style="height:${Math.min(100, x.done / scale * 100).toFixed(0)}%"></i></div><span>${DN[D(x.d).getDay()][0]}</span></button>` }).join('');
  return `<div class="card"><div class="hd"><b>Diese Woche</b>${w.wk.phase ? `<span class="phase ${w.wk.phase}">${esc(w.wk.phase_de || PH[w.wk.phase] || w.wk.phase)}</span>` : ''}</div>
    <div class="week"><div class="ring"><svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r="32" fill="none" stroke="var(--inset)" stroke-width="8"/>
      <circle cx="38" cy="38" r="32" fill="none" stroke="var(--blue)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(pct * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
      <div class="c"><b>${Math.round(w.done)}</b><span>von ${Math.round(w.target)} TSS</span></div></div><div class="wdays">${cols}</div></div>
    <div class="legend"><span><i style="background:var(--blue)"></i>gefahren</span><span><i style="background:color-mix(in srgb,var(--blue) 28%,var(--inset))"></i>geplant</span>
      <span style="margin-left:auto">${w.n} ${w.n === 1 ? 'Fahrt' : 'Fahrten'} · ${hours(w.dur)} h</span></div></div>` }

function pageToday() {
  const t = TODAY(), day = S.days[t] || {}, items = day.items || [], rides = day.rides || [], now = new Date(), h = now.getHours();
  const hi = h < 11 ? 'Guten Morgen' : h < 18 ? 'Servus' : 'Guten Abend';
  const left = Math.round((D(S.goal.date) - D(t)) / 864e5);
  let html = header(`${DNL[now.getDay()]}, ${now.getDate()}. ${MNL[now.getMonth()]}`, `${hi}${S.name ? ' ' + esc(S.name.split(' ')[0]) : ''}`,
    `<div class="count">${ic('flag', 14)}<span>${left > 0 ? `noch <b>${left} Tage</b> bis ` : left === 0 ? '<b>Heute:</b> ' : ''}${esc(S.goal.name)}</span></div>`) + notices();

  const pt = pendTag(t) ? `<div style="margin-top:8px">${pendTag(t)}</div>` : '';
  if (day.event) html += `<div class="hero race"><div class="k">${ic('flag', 14)}Heute · ${dlabel(t)}</div><div class="t">${esc(day.event)}</div><div class="meta">Viel Erfolg – genieß es!</div></div>`;
  else if (items.length) { const w = items[0];
    html += `<div class="hero"><div class="k">Heute · ${dlabel(t)}${rides.length ? ` · ${ic('check', 13)}${rides.length} Fahrt${rides.length > 1 ? 'en' : ''} gespeichert` : ''}</div><div class="t">${esc(w.name)}</div>${tags(w)}
      <div class="hstats"><div><b>${mins(w.duration_s)}</b><span>Minuten</span></div><div><b>${Math.round(w.tss)}</b><span>TSS</span></div><div><b>${Math.round(w.if * S.ftp)}</b><span>Ø Watt</span></div></div>
      <div class="prof" data-a="workout" data-slot="${w.slot}" role="button" tabindex="0" aria-label="Intervalle anzeigen">${profile(w, 70, 'hero')}</div>
      <div class="chips"><button class="chip solid" data-a="workout" data-slot="${w.slot}">Intervalle</button>
      ${rides.length ? '' : `<button class="chip" data-a="move" data-slot="${w.slot}" data-to="${addDays(t, 1)}">Auf morgen${ic('arrow', 15)}</button>`}</div>
      ${items[1] ? `<div class="second" data-a="workout" data-slot="${items[1].slot}" role="button" tabindex="0"><span>${ic('plus', 14)} 2. Einheit: <b>${esc(items[1].name)}</b> · ${mins(items[1].duration_s)} min</span>${ic('chev', 16)}</div>` : ''}${pt}</div>` }
  else if (rides.length) { const r = rides[0];
    html += `<div class="hero done"><div class="k">${ic('check', 14)}Heute · ${dlabel(t)} · erledigt</div><div class="t">${esc((day.planned || {}).name || 'Gut gemacht!')}</div>
      <div class="hstats"><div><b>${mins(sum(rides, x => x.dur))}</b><span>Minuten</span></div><div><b>${sum(rides, x => x.tss)}</b><span>TSS</span></div>${r.np ? `<div><b>${r.np}</b><span>NP Watt</span></div>` : ''}</div>
      ${day.eval ? `<div style="margin-top:8px">${pill(day.eval)}</div>` : ''}
      <div class="chips" style="margin-top:12px"><button class="chip solid" data-a="rpe" data-d="${t}">${day.rpe ? 'Gefühl ' + day.rpe + '/10' : 'Wie war’s?'}</button></div>${pt}</div>` }
  else html += `<div class="hero rest"><div class="k">Heute · ${dlabel(t)}</div><div class="t">Ruhetag</div><div class="meta">Erholung ist Training. Beine hoch.</div>${pt}</div>`;

  html += weekCard(monday(t));

  const c = S.current || {}, pm = S.pmc || [], old = pm.length > 7 ? pm[pm.length - 8] : null, st = tsbState(c.tsb);
  html += `<div class="tiles"><div class="tile"><div class="v">${S.ftp}</div><div class="l">FTP Watt</div><div class="d">${S.weight ? de1(S.ftp / S.weight) + ' W/kg' : '&nbsp;'}</div></div>
    <div class="tile"><div class="v">${Math.round(c.ctl)}</div><div class="l">Fitness</div><div class="d">${old ? sg(c.ctl - old.ctl, de1) + ' in 7 T.' : '&nbsp;'}</div></div>
    <div class="tile"><div class="v">${Math.round(c.atl)}</div><div class="l">Ermüdung</div><div class="d">${old ? sg(c.atl - old.atl, de1) + ' in 7 T.' : '&nbsp;'}</div></div>
    <div class="tile"><div class="v">${sg(Math.round(c.tsb))}</div><div class="l">Form</div><div class="d"><span class="dot ${st[0]}"></span>${st[1]}</div></div></div>`;

  const f = S.forecast;
  if (f) { const fs = {green: 'good', yellow: 'warn', red: 'crit'}[f.status] || '';
    html += `<div class="card fc" data-a="tab" data-tab="form" role="button" tabindex="0"><div class="grow"><div class="muted">Zielzeit-Prognose</div>
    <div style="font-size:21px;font-weight:720;letter-spacing:-.02em">${esc(f.pred_txt)} h <span class="pill ${fs}" style="vertical-align:.2em">${esc(f.label || '')}</span></div>
    <div class="muted">Ziel ${esc(f.target_txt)} h</div></div><div class="right">${ic('chev')}</div></div>` }

  const todo = [];  // Gefühl nachtragen / verpasste Einheiten nachholen
  for (let k = 3; k >= 0; k--) { const d = addDays(t, -k), x = S.days[d]; if (!x) continue;
    if ((x.rides || []).length && !x.rpe && !pending().some(p => p.type === 'rpe' && p.date === d) && !(d === t && !items.length)) todo.push(`<div class="row" data-a="rpe" data-d="${d}" role="button" tabindex="0">${badge(d)}
      <div class="grow"><div class="nm">Wie hat sich ${d === t ? 'die Fahrt heute' : esc(x.rides[0].name)} angefühlt?</div><div class="muted">Gefühl 1–10 eintragen – hilft beim Anpassen</div></div><div class="right">${ic('chev')}</div></div>`);
    if (x.catch === 'open' && x.planned && !pending().some(p => p.type === 'catchup' && p.from === d)) todo.push(`<div class="row" data-a="catch" data-d="${d}" role="button" tabindex="0">${badge(d)}
      <div class="grow"><div class="nm">${esc(x.planned.name)} verpasst</div><div class="muted">Nachholen? Kommt zum gewählten Tag dazu.</div></div><div class="right">${ic('redo')}</div></div>`) }
  if (todo.length) html += `<h2>Zu erledigen</h2><div class="card flat">${todo.join('')}</div>`;

  html += '<h2>Die nächsten Tage</h2><div class="card flat">';
  for (let k = 1; k <= 6; k++) html += dayRow(addDays(t, k));
  return html + `</div><div class="muted" style="text-align:center;margin-top:16px">Stand: ${ago(S.generated)}</div>` }

function dayRow(d) {  // geplanter Tag (heute/Zukunft)
  const x = S.days[d]; if (!x) return '';
  const items = x.items || [];
  const body = x.event ? `<div class="nm">${ic('flag', 15)} ${esc(x.event)}</div>` : items.length ? items.map(w => `<div class="nm">${esc(w.name)}</div>
      <div class="mini">${profile(w, 18)}</div>${tags(w)}`).join('') : '<div class="nm rest">Ruhetag</div>';
  return `<div class="row" data-a="day" data-d="${d}" role="button" tabindex="0">${badge(d, d === TODAY())}
    <div class="grow">${body}${pendTag(d)}</div><div class="right col2">${items.length ? `<span>${mins(sum(items, w => w.duration_s))}′</span><span>${Math.round(sum(items, w => w.tss))} TSS</span>` : ''}</div></div>` }

function histRow(d) {  // vergangener Tag: Fahrten, Plan, Bewertung
  const x = S.days[d]; if (!x) return ''; const rides = x.rides || [], pl = x.planned;
  const myRpe = (pending().find(p => p.type === 'rpe' && p.date === d) || {}).rpe, rpe = myRpe || x.rpe;
  let body = rides.map(r => `<div class="nm">${esc(r.name)}</div><div class="muted">${mins(r.dur)} min · ${r.tss} TSS${r.np ? ' · NP ' + r.np + ' W' : ''}${r.km ? ' · ' + de1(r.km) + ' km' : ''}${r.hm > 50 ? ' · ' + r.hm + ' hm' : ''}</div>`).join('');
  if (pl) body += `<div class="${rides.length ? 'muted' : 'nm'}">${rides.length ? 'Plan: ' : ''}${esc(pl.name)}</div><div>${pill(x.eval)}</div>${
    pl.catchup_of ? `<span class="tag blue">${ic('redo', 12)}nachgeholt vom ${dlabel(pl.catchup_of)}</span>` : pl.swapped_from ? `<span class="tag blue">${ic('swap', 12)}am BOLT gewählt statt ${esc(pl.swapped_from)}</span>` : ''}`;
  if (x.planned2) body += `<div class="muted">Plan: ${esc(x.planned2.name)}</div><div>${pill(x.eval2)}</div>`;
  if (!body) body = '<div class="nm rest">Ruhetag</div>';
  if (x.catch && x.catch !== 'open') body += `<span class="tag blue">${ic('redo', 12)}nachgeholt am ${dlabel(x.catch)}</span>`;
  const canCatch = x.catch === 'open' && pl && !pending().some(p => p.type === 'catchup' && p.from === d);
  const act = rides.length ? `<button class="chip ${rpe ? 'on' : 'ghost'}" data-a="rpe" data-d="${d}">${rpe ? (myRpe ? ic('clock', 13) : '') + rpe + '/10' : 'Gefühl?'}</button>`
    : canCatch ? `<button class="chip ghost" data-a="catch" data-d="${d}">${ic('redo', 14)}nachholen</button>` : '';
  const a = rides.length ? 'rpe' : pl ? 'past' : '';
  return `<div class="row"${a ? ` data-a="${a}" data-d="${d}" role="button" tabindex="0"` : ''}>${badge(d, d === TODAY())}<div class="grow">${body}${pendTag(d)}</div><div class="right">${act}</div></div>` }

function seasonChart() {  // alle Wochen bis zum Rennen: geplante Wochenlast, gefärbt nach Phase
  const ws = S.weeks || []; if (ws.length < 3) return '';
  const W = 360, H = 92, T = 6, B = 18, n = ws.length, slot = W / n, bw = Math.max(2, Math.min(12, slot - 2)), mon = monday(TODAY());
  const val = w => w.planned_tss || w.target_tss || 0, max = Math.max(1, ...ws.map(val)), cur = ws.findIndex(w => w.start === mon);
  let o = `<line class="ax" x1="0" x2="${W}" y1="${H - B}" y2="${H - B}"/>`;
  ws.forEach((w, i) => { const h = Math.max(3, val(w) / max * (H - T - B)), x = slot * i + (slot - bw) / 2;
    o += bar(+x.toFixed(1), +(H - B - h).toFixed(1), +bw.toFixed(1), +h.toFixed(1), PHC[w.phase] || 'var(--blue)', i < cur ? ' opacity=".4"' : '');
    o += `<rect class="hit" x="${(slot * i).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H - B}" data-tip="${esc(`Woche ab ${dshort(w.start)}\n${w.phase_de || PH[w.phase] || ''} · ${val(w)} TSS${w.ctl_end ? '\nFitness danach ≈ ' + Math.round(w.ctl_end) : ''}`)}"/>` });
  if (cur >= 0) { const cx = slot * (cur + .5); o += `<circle cx="${cx.toFixed(1)}" cy="${H - B + 6}" r="2.5" fill="var(--ink)"/><text x="${Math.min(W - 30, Math.max(2, cx + 6)).toFixed(1)}" y="${H - 4}">jetzt</text>` }
  if (cur < 0 || (n - cur) * slot > 110) o += `<text x="${W}" y="${H - 4}" text-anchor="end">Rennen ${dshort(S.goal.date)}</text>`;
  const seen = [...new Set(ws.map(w => w.phase))].filter(p => PHC[p]);
  const order = ['base', 'build', 'peak', 'taper', 'recovery'].filter(p => seen.includes(p));
  return `<div class="card"><div class="hd"><b>Saison</b><span class="muted">${cur >= 0 ? `Woche ${cur + 1} von ${n}` : `${n} Wochen`}</span></div>
    <svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Geplante Wochenlast bis zum Rennen">${o}</svg>
    <div class="legend">${order.map(p => `<span><i style="background:${PHC[p]}"></i>${PH[p]}</span>`).join('')}</div></div>` }

function pagePlan() {
  const t = TODAY(); let html = header(`FTP ${S.ftp} W`, 'Trainingsplan') + seasonChart();
  let d = monday(t);
  for (let wk = 0; wk < 4; wk++) {
    const w = (S.weeks || []).find(x => x.start === d) || {};
    const days = [...Array(7)].map((_, i) => addDays(d, i)).filter(x => S.days[x]);
    const fut = days.filter(x => x >= t), n = sum(fut, x => (S.days[x].items || []).length), dur = sum(fut, x => sum(S.days[x].items || [], i => i.duration_s));
    if (fut.length) {
      const ws = wk === 0 ? weekStats(d) : null;
      html += `<div class="wkhead"><b>${wk === 0 ? 'Diese Woche' : wk === 1 ? 'Nächste Woche' : 'ab ' + dlabel(d)}</b>
        <span>${w.phase ? `<span class="phase ${w.phase}">${esc(w.phase_de || PH[w.phase] || w.phase)}</span>` : ''}</span></div>
        <div class="wkmeter">${ws && ws.target ? `<div class="meter"><i style="width:${Math.min(100, ws.done / ws.target * 100).toFixed(0)}%"></i></div><span>${Math.round(ws.done)} von ${Math.round(ws.target)} TSS</span>`
          : `<span>${n} ${n === 1 ? 'Einheit' : 'Einheiten'} · ${hours(dur)} h${w.planned_tss != null ? ' · ' + w.planned_tss + ' TSS' : ''}</span>`}</div>
        <div class="card flat">${days.map(x => x < t || (x === t && !(S.days[x].items || []).length && (S.days[x].rides || []).length) ? histRow(x) : dayRow(x)).join('')}</div>` }
    d = addDays(d, 7) }
  return html + '<div class="muted" style="text-align:center;margin-top:12px">Tippe auf einen Tag zum Verschieben, Auslassen oder für die Intervalle.</div>' }

function weeklyChart() {  // 12 Wochen: gefahren (Balken) gegen geplant (Strich)
  const wk = S.weekly || []; if (!wk.length) return '';
  const W = 360, H = 178, L = 30, R = 4, T = 10, B = 20, n = wk.length, slot = (W - L - R) / n, bw = Math.min(20, slot - 7);
  const tk = ticks(Math.max(100, ...wk.map(w => Math.max(w.tss || 0, w.plan || 0))) * 1.06, 3), Y = v => +(T + (1 - v / tk.top) * (H - T - B)).toFixed(1), y0 = Y(0);
  let o = tk.list.map(v => `<line class="g" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 5}" y="${Y(v) + 3.5}" text-anchor="end">${v}</text>`).join('');
  wk.forEach((w, i) => { const cx = L + slot * (i + .5), x = +(cx - bw / 2).toFixed(1), last = i === n - 1, done = w.tss || 0, plan = w.plan || 0;
    if (last && plan > done) o += bar(x, Y(plan), bw, Y(done) - Y(plan) - (done ? 2 : 0), 'var(--blue)', ' opacity=".28"');
    if (done) o += bar(x, Y(done), bw, y0 - Y(done), 'var(--blue)');
    if (!last && plan) o += `<line x1="${x - 3}" x2="${x + bw + 3}" y1="${Y(plan)}" y2="${Y(plan)}" stroke="var(--ink)" stroke-width="2" stroke-linecap="round"/>`;
    if ((n - 1 - i) % 2 === 0) o += `<text x="${cx.toFixed(1)}" y="${H - 5}" text-anchor="middle">${dshort(w.w)}</text>`;
    o += `<rect class="hit" x="${(L + slot * i).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${H - T - B}" data-tip="${esc(`Woche ab ${dshort(w.w)}${last ? ' (läuft)' : ''}\n${Math.round(done)} TSS gefahren${plan ? ' · geplant ' + Math.round(plan) : ''}\n${w.n || 0} ${w.n === 1 ? 'Fahrt' : 'Fahrten'} · ${de1(w.h || 0)} h · ${Math.round(w.km || 0)} km`)}"/>` });
  o += `<line class="ax" x1="${L}" x2="${W - R}" y1="${y0}" y2="${y0}"/>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Wochenlast der letzten ${n} Wochen: gefahren und geplant">${o}</svg>
    <div class="legend"><span><i style="background:var(--blue)"></i>gefahren (TSS)</span><span><i class="ln" style="background:var(--ink)"></i>geplant</span>
    <span><i style="background:var(--blue);opacity:.28"></i>diese Woche noch offen</span></div>` }

function pageHistory() {
  const t = TODAY(), wk = S.weekly || []; let html = header('Rückblick', 'Verlauf');
  if (wk.length) {
    const a = wk.slice(-5, -1), b = wk.slice(-9, -5), avg = l => l.length ? sum(l, w => w.tss) / l.length : 0, comp = S.compliance ?? (S.forecast || {}).compliance;
    html += `<div class="card"><div class="hd"><b>Wochenlast</b><span class="muted">${wk.length} Wochen</span></div>${weeklyChart()}</div>
      <div class="tiles c3"><div class="tile"><div class="v">${Math.round(avg(a))}</div><div class="l">Ø TSS / Woche</div><div class="d">${b.length && avg(b) ? sg(avg(a) - avg(b)) + ' zu davor' : 'letzte 4 Wochen'}</div></div>
      <div class="tile"><div class="v">${de1(sum(a, w => w.h))}</div><div class="l">Stunden</div><div class="d">${Math.round(sum(a, w => w.km))} km · ${sum(a, w => w.n)} Fahrten</div></div>
      <div class="tile"><div class="v">${comp == null ? '–' : Math.round(comp * 100) + ' %'}</div><div class="l">Umsetzung</div><div class="d">gefahren / geplant</div></div></div>` }
  html += '<h2>Letzte 14 Tage</h2><div class="card flat">'; let rows = '';
  for (let k = 0; k <= 14; k++) { const d = addDays(t, -k), x = S.days[d]; if (!x || (d === t && !(x.rides || []).length)) continue; rows += histRow(d) }
  return html + (rows || '<div class="row"><div class="muted">Noch keine Fahrten.</div></div>') + '</div>' }

function pmcChart() {  // oben Fitness & Ermüdung, unten Form – gleiche Zeitachse, antippen zeigt die Werte des Tages
  const src = S.pmc || []; if (src.length < 2) return '<div class="muted">Noch zu wenig Daten für die Kurve.</div>';
  const t = TODAY(), pts = PMCR === '6w' ? src.slice(-42) : src, last = pts[pts.length - 1];
  const horizon = PMCR === 'all' ? '9999' : addDays(t, PMCR === '6w' ? 14 : 28);
  const proj = (S.projection || []).filter(p => p.d > last.d && p.d <= horizon), all = [...pts, ...proj.map(p => ({...p, plan: 1}))];
  const W = 360, L = 30, R = 8, T1 = 16, B1 = 150, T2 = 176, B2 = 252, H = 272;
  const t0 = D(all[0].d), span = Math.max(1, D(all[all.length - 1].d) - t0), X = d => +(L + (D(d) - t0) / span * (W - L - R)).toFixed(1);
  const target = (S.event || {}).target_ctl || 0;
  const tk = ticks(Math.max(target, ...all.map(p => Math.max(p.ctl, p.atl || 0))) * 1.1, 3), Y1 = v => +(B1 - v / tk.top * (B1 - T1)).toFixed(1);
  const lo = Math.min(-35, ...all.map(p => p.tsb - 3)), hi = Math.max(20, ...all.map(p => p.tsb + 3)), Y2 = v => +(T2 + (hi - v) / (hi - lo) * (B2 - T2)).toFixed(1);
  const path = (arr, k, Y) => arr.map((p, i) => `${i ? 'L' : 'M'}${X(p.d)},${Y(p[k])}`).join('');
  let o = `<text x="${L}" y="10">Fitness &amp; Ermüdung</text><text x="${L}" y="${T2 - 7}">Form</text>`;
  for (const v of tk.list) o += `<line class="g" x1="${L}" x2="${W - R}" y1="${Y1(v)}" y2="${Y1(v)}"/><text x="${L - 5}" y="${Y1(v) + 3.5}" text-anchor="end">${v}</text>`;
  o += `<line class="ax" x1="${L}" x2="${W - R}" y1="${B1}" y2="${B1}"/>`;
  // Form-Bereiche wie am PC
  for (const [a, b, fill, name] of [[hi, 5, 'var(--blue)', 'frisch'], [5, -10, '', 'produktiv'], [-10, -30, 'var(--warn)', 'hohe Belastung'], [-30, lo, 'var(--crit)', 'Überlastung']]) {
    if (fill) o += `<rect x="${L}" y="${Y2(a)}" width="${W - L - R}" height="${(Y2(b) - Y2(a)).toFixed(1)}" fill="${fill}" opacity=".13"><title>${name}</title></rect>` }
  for (const v of [0, -10, -30]) o +=`<text x="${L - 5}" y="${Y2(v) + 3.5}" text-anchor="end">${v > 0 ? '+' + v : v < 0 ? '−' + -v : 0}</text>`;
  o += `<line class="ax" x1="${L}" x2="${W - R}" y1="${Y2(0)}" y2="${Y2(0)}"/>`;
  // Monatsmarken
  for (let m = new Date(t0.getFullYear(), t0.getMonth() + 1, 1, 12), px = -99; m <= D(all[all.length - 1].d); m = new Date(m.getFullYear(), m.getMonth() + 1, 1, 12)) {
    const x = X(iso(m)); if (x - px < 30) continue; px = x;
    o += `<line class="g" x1="${x}" x2="${x}" y1="${T1}" y2="${B2}"/><text x="${x}" y="${H - 6}" text-anchor="middle">${MN[m.getMonth()]}</text>` }
  if (target) o += `<line class="ref" x1="${L}" x2="${W - R}" y1="${Y1(target)}" y2="${Y1(target)}"/><text x="${L + 4}" y="${Y1(target) - 5}">Ziel-Fitness ${target}</text>`;
  o += `<path d="${path(pts, 'ctl', Y1)} L${X(last.d)},${B1} L${X(pts[0].d)},${B1} Z" fill="var(--blue)" opacity=".1"/>`;
  o += `<path d="${path(pts, 'atl', Y1)}" fill="none" stroke="var(--orange)" stroke-width="2" stroke-linejoin="round"/>`;
  o += `<path d="${path(pts, 'ctl', Y1)}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linejoin="round"/>`;
  o += `<path d="${path(pts, 'tsb', Y2)}" fill="none" stroke="var(--aqua)" stroke-width="2" stroke-linejoin="round"/>`;
  if (proj.length) o += `<path d="${path([last, ...proj], 'ctl', Y1)}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round"/>
    <path d="${path([last, ...proj], 'tsb', Y2)}" fill="none" stroke="var(--aqua)" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round"/>`;
  const tx = X(last.d);
  o += `<line x1="${tx}" x2="${tx}" y1="${T1}" y2="${B2}" stroke="var(--ink2)" stroke-width="1" stroke-dasharray="2 3"/><text x="${tx > W - 45 ? tx - 4 : tx + 4}" y="${B1 + 13}" text-anchor="${tx > W - 45 ? 'end' : 'start'}">heute</text>
    <circle cx="${tx}" cy="${Y1(last.ctl)}" r="4" fill="var(--blue)" stroke="var(--surface)" stroke-width="2"/><circle cx="${tx}" cy="${Y2(last.tsb)}" r="4" fill="var(--aqua)" stroke="var(--surface)" stroke-width="2"/>
    <line class="cross" x1="0" x2="0" y1="${T1}" y2="${B2}"/>`;
  all.forEach((p, i) => { const x0 = i ? (X(all[i - 1].d) + X(p.d)) / 2 : L, x1 = i < all.length - 1 ? (X(p.d) + X(all[i + 1].d)) / 2 : W - R;
    const tip = p.plan ? `${dlabel(p.d)} · Prognose\nFitness ${de1(p.ctl)} · Form ${sg(p.tsb, de1)}`
      : `${dlabel(p.d)}${p.tss ? ' · ' + p.tss + ' TSS' : ''}\nFitness ${de1(p.ctl)} · Ermüdung ${de1(p.atl)}\nForm ${sg(p.tsb, de1)} (${tsbState(p.tsb)[1]})`;
    o += `<rect class="hit" x="${x0.toFixed(1)}" y="${T1}" width="${Math.max(.5, x1 - x0).toFixed(1)}" height="${B2 - T1}" data-cx="${X(p.d)}" data-tip="${esc(tip)}"/>` });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Verlauf von Fitness, Ermüdung und Form">${o}</svg>
    <div class="legend"><span><i class="ln" style="background:var(--blue)"></i>Fitness</span><span><i class="ln" style="background:var(--orange)"></i>Ermüdung</span>
    <span><i class="ln" style="background:var(--aqua)"></i>Form</span><span><i class="dash" style="border-color:var(--ink2)"></i>Prognose laut Plan</span></div>
    <div class="legend zones"><span>Form-Bereiche:</span><span><i style="background:var(--blue)"></i>frisch (über +5)</span><span><i style="background:var(--warn)"></i>hohe Belastung (unter −10)</span>
    <span><i style="background:var(--crit)"></i>Überlastung (unter −30)</span></div>` }

function pageForm() {
  const e = S.event || {}, g = S.goal, f = S.forecast;
  let html = header(`${dlabel(g.date)}${D(g.date).getFullYear()}`, 'Form &amp; Ziel');
  if (f) {
    const fs = {green: 'good', yellow: 'warn', red: 'crit'}[f.status] || '', vals = [f.fast, f.slow, f.target, f.full, f.pred].filter(v => v != null);
    const lo = Math.min(...vals) - .05, hi = Math.max(...vals) + .05, X = h => ((h - lo) / (hi - lo) * 100).toFixed(1);
    const comp = f.compliance ?? S.compliance, peak = f.ctl_peak_real ?? f.ctl_peak_plan;
    html += `<div class="card"><div class="muted">Zielzeit-Prognose</div>
      <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><span style="font-size:34px;font-weight:750;letter-spacing:-.03em">${esc(f.pred_txt)} h</span>
      <span class="pill ${fs}">${esc(f.label || '')}</span></div><div class="sub">Spanne ${esc(f.range_txt || '')} h · Ziel <b>${esc(f.target_txt)} h</b></div>
      <div class="fcbar"><i class="rng" style="left:${X(f.fast)}%;width:${(X(f.slow) - X(f.fast)).toFixed(1)}%"></i><i class="tgt" style="left:${X(f.target)}%"></i><i class="pt" style="left:${X(f.pred)}%"></i></div>
      <div class="legend" style="justify-content:space-between;margin-top:0"><span>← schneller</span><span><i style="width:2px;height:12px;border-radius:0;background:var(--ink2)"></i>Ziel
        <i style="border-radius:50%;background:var(--blue);margin-left:10px"></i>Prognose</span><span>langsamer →</span></div>
      <div class="tiles c3" style="margin:14px 0 2px"><div class="tile"><div class="v">${f.ftp_race ?? '–'}</div><div class="l">FTP am Renntag</div></div>
      <div class="tile"><div class="v">${peak == null ? '–' : Math.round(peak)}</div><div class="l">Fitness-Spitze</div></div>
      <div class="tile"><div class="v">${comp == null ? '–' : Math.round(comp * 100) + ' %'}</div><div class="l">Umsetzung</div></div></div>
      ${(f.advice || []).length ? `<ul class="tips">${f.advice.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}</div>` }
  html += `<div class="card"><div class="hd"><b>Formkurve</b><div class="seg" role="group" aria-label="Zeitraum">${[['6w', '6 Wo.'], ['3m', '3 Mon.'], ['all', 'bis Rennen']].map(([k, l]) =>
    `<button class="${PMCR === k ? 'on' : ''}" data-a="pmcr" data-v="${k}">${l}</button>`).join('')}</div></div>${pmcChart()}
    <div class="muted" style="margin-top:8px">Fitness = Belastung der letzten 6 Wochen · Ermüdung = letzte 7 Tage · Form = Fitness − Ermüdung</div></div>`;
  const gap = e.ftp_need ? e.ftp_need - S.ftp : null;
  html += `<div class="tiles c3"><div class="tile"><div class="v">${S.ftp}</div><div class="l">FTP jetzt</div><div class="d">${S.weight ? de1(S.ftp / S.weight) + ' W/kg' : '&nbsp;'}</div></div>
    <div class="tile"><div class="v">${e.ftp_need || '–'}</div><div class="l">FTP nötig</div><div class="d">${e.ftp_need && S.weight ? de1(e.ftp_need / S.weight) + ' W/kg' : '&nbsp;'}</div></div>
    <div class="tile"><div class="v">${gap == null ? '–' : gap > 0 ? '+' + gap : gap}</div><div class="l">Lücke Watt</div><div class="d">${gap == null ? '&nbsp;' : `<span class="dot ${gap > 0 ? 'warn' : 'good'}"></span>${gap > 0 ? 'noch offen' : 'erreicht'}`}</div></div></div>`;
  html += `<div class="card"><div class="hd"><b>${esc(g.name)}</b></div><div class="sub">${g.distance_km || '?'} km · ${g.elevation_m || '?'} hm · Ziel ${esc((g.target_time || '').slice(0, 5))} h${e.speed ? ' · Ø ' + de1(e.speed) + ' km/h' : ''}</div>
    ${(e.recommendations || []).length ? `<ul class="tips">${e.recommendations.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</div>`;
  const cv = S.curve || {}, rows = [['5', '5 s', 2.8], ['60', '1 min', 1.65], ['300', '5 min', 1.18], ['1200', '20 min', 1.05], ['3600', '60 min', .95]].filter(r => cv[r[0]]);
  if (rows.length) { const lim = (S.profile || {}).limiter;
    html += `<h2>Leistungsprofil</h2><div class="card">${rows.map(([k, l, typ]) => { const rel = cv[k] / S.ftp / typ;
      return `<div class="pw"><span>${l}</span><div class="meter tick" style="--tick:${(100 / 1.4).toFixed(1)}%" data-tip="${esc(`${l}: ${cv[k]} W = ${Math.round(cv[k] / S.ftp * 100)} % der FTP\ntypisch ≈ ${Math.round(typ * 100)} %`)}"><i style="width:${Math.min(100, rel / 1.4 * 100).toFixed(0)}%"></i></div>
        <span class="w">${cv[k]} W${S.weight ? ` <span>${de1(cv[k] / S.weight)} W/kg</span>` : ''}</span></div>` }).join('')}
      <div class="muted" style="margin-top:8px">Bestwerte der letzten Wochen. Strich = typisch im Verhältnis zu deiner FTP.${lim ? ` Größtes Potenzial: <b>${esc(LIMITER[lim] || lim)}</b>.` : ''}</div></div>` }
  const lv = Object.entries(S.levels || {}).filter(([k]) => LEVELS[k]).sort((a, b) => b[1] - a[1]);
  if (lv.length) html += `<h2>Trainingsstufen</h2><div class="card">${lv.map(([k, v]) => `<div class="lv"><span>${LEVELS[k]}</span><div class="meter"><i style="width:${v * 10}%"></i></div><b>${de1(v)}</b></div>`).join('')}
    <div class="muted" style="margin-top:6px">Stufe 1–10: steigt, wenn du die Intervalle schaffst, und bestimmt die nächste Einheit dieses Typs.</div></div>`;
  if ((S.notes || []).length) html += `<h2>Coach-Notizen</h2><div class="card"><ul class="tips">${S.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>`;
  return html + `<div class="muted" style="text-align:center;margin-top:14px">FTP-Quelle: ${esc(S.ftp_source || '–')}</div>` }

// ------------------------------------------------------------------ Blätter von unten & Aktionen
let LASTFOCUS = null;
function openSheet(html) { const sh = $('#sheet'); $('#sheetbody').innerHTML = html; if (!sh.classList.contains('open')) LASTFOCUS = document.activeElement;
  sh.classList.add('open'); $('#sheetbg').classList.add('open'); document.body.classList.add('noscroll'); sh.scrollTop = 0; sh.focus({preventScroll: true}) }
function closeSheet() { const sh = $('#sheet'); if (!sh.classList.contains('open')) return; hideTip();
  sh.classList.remove('open'); $('#sheetbg').classList.remove('open'); document.body.classList.remove('noscroll');
  if (LASTFOCUS && document.contains(LASTFOCUS)) LASTFOCUS.focus({preventScroll: true}); LASTFOCUS = null }
const findSlot = slot => ((S.days[slot.slice(0, 10)] || {}).items || []).find(w => w.slot === slot);
const sheetHead = (over, title) => `<div class="sub">${over}</div><h3>${title}</h3>`;
function sure(el, text) {  // zweimal tippen statt Rückfrage-Dialog
  if (el.dataset.sure) return true;
  el.dataset.sure = '1'; el.dataset.old = el.innerHTML; el.textContent = text; el.classList.add('on');
  setTimeout(() => { if (document.contains(el)) { delete el.dataset.sure; el.innerHTML = el.dataset.old; el.classList.remove('on') } }, 3500); return false }

function targets(attrs, from) {  // Tagesauswahl: heute + 6 Tage, volle Tage gesperrt
  const t = TODAY(); let h = '<div class="chips" style="margin-top:8px">';
  for (let k = 0; k < 7; k++) { const d = addDays(t, k); if (d === from || !S.days[d] || !S.days[d].avail) continue;
    const n = countOn(d); h += `<button class="chip ${n ? 'ghost' : ''}" ${n >= S.max_per_day ? 'disabled' : ''} ${attrs} data-to="${d}">${dnice(d)}${n ? ic('plus', 13) : ''}</button>` }
  return h + `</div><div class="muted" style="margin-top:8px">＋ = dort ist schon eine Einheit (max. ${S.max_per_day} pro Tag).</div>` }

function openDay(d) { const x = S.days[d] || {}, items = x.items || [];
  if (d < TODAY()) return (x.rides || []).length ? openRpe(d) : x.planned ? openPast(d) : null;
  if (items.length === 1) return openWorkout(items[0].slot);
  if (!items.length) return (x.rides || []).length ? openRpe(d) : openSheet(sheetHead(dnice(d), x.event ? esc(x.event) : 'Ruhetag') + `<div class="sub">${x.event ? 'Renntag.' : 'Flex-Workouts kannst du direkt am BOLT starten (Pläne → Flex …).'}</div>`);
  openSheet(sheetHead(dnice(d), '2 Einheiten') + items.map(w => `<div class="row" data-a="workout" data-slot="${w.slot}" role="button" tabindex="0"><div class="grow"><div class="nm">${esc(w.name)}</div><div class="mini">${profile(w, 18)}</div></div><div class="right">${ic('chev')}</div></div>`).join('')) }

function openWorkout(slot) {
  const w = findSlot(slot); if (!w) return; const d = slot.slice(0, 10), t = TODAY(), rode = ((S.days[d] || {}).rides || []).length;
  const waiting = pending().some(p => (p.from || p.slot) === slot), canEdit = d >= t && !(d === t && rode) && !waiting;
  openSheet(sheetHead(`${dnice(d)}${d === t ? ' · ' + dlabel(d) : ''}`, esc(w.name)) + tags(w) + `
    <div class="shstats"><span><b>${mins(w.duration_s)}</b> min</span><span><b>${Math.round(w.tss)}</b> TSS</span><span>IF <b>${w.if.toFixed(2).replace('.', ',')}</b></span><span>Ø ≈ <b>${Math.round(w.if * S.ftp)}</b> W</span></div>
    <div style="margin:14px 0 0">${profile(w, 96, 'tip')}</div>${timeAxis(w.duration_s)}${stepsTable(w)}
    ${canEdit ? `<h2>Verschieben auf</h2>${targets(`data-a="move" data-slot="${slot}"`, d)}
    <div class="chips" style="margin-top:16px"><button class="chip ghost" data-a="skip" data-slot="${slot}">${w.added ? ic('trash', 15) + 'Entfernen' : ic('skip', 15) + 'Auslassen'}</button></div>` :
    waiting ? banner('clock', 'Für diese Einheit wartet schon eine Änderung auf die Cloud.') : ''}`) }

function openCatch(d) { const x = S.days[d]; if (!x || !x.planned) return; const t = TODAY();
  openSheet(sheetHead(`verpasst am ${dlabel(d)}`, `${esc(x.planned.name)} nachholen`) + `
    <div class="sub">Die Einheit kommt am gewählten Tag dazu und wird an den BOLT gesendet.</div>
    <div style="margin:14px 0 4px">${profile(x.planned, 60)}</div>
    ${((S.days[t] || {}).rides || []).length ? `<div class="chips" style="margin-top:10px"><button class="chip" data-a="docatch" data-from="${d}" data-to="${t}" data-rode="1">${ic('check', 15)}heute schon gefahren</button></div>` : ''}
    <h2>Nachholen am</h2>${targets(`data-a="docatch" data-from="${d}"`, null)}`) }
function openPast(d) { const x = S.days[d]; if (!x || !x.planned) return; if (x.catch === 'open') return openCatch(d);
  openSheet(sheetHead(dlabel(d), esc(x.planned.name)) + `<div>${pill(x.eval)}</div><div style="margin-top:14px">${profile(x.planned, 70, 'tip')}</div>${timeAxis(x.planned.duration_s || 1)}${stepsTable(x.planned)}`) }

function openRpe(d) { const x = S.days[d]; if (!x) return; const cur = (pending().find(p => p.type === 'rpe' && p.date === d) || {}).rpe || x.rpe;
  const r = (x.rides || [])[0] || {};
  openSheet(sheetHead(dnice(d), 'Wie hat es sich angefühlt?') + `
    <div class="sub">${esc(r.name || '')}${r.dur ? ' · ' + mins(r.dur) + ' min · ' + r.tss + ' TSS' : ''}${r.np ? ' · NP ' + r.np + ' W' : ''}${r.hr ? ' · Ø ' + r.hr + ' bpm' : ''}</div>
    ${x.planned ? `<div style="margin-top:6px"><span class="muted">Plan: ${esc(x.planned.name)}</span> ${pill(x.eval)}</div>` : ''}
    <div class="rpe" role="group" aria-label="Gefühl 1 bis 10">${[...Array(10)].map((_, i) => `<button class="${cur === i + 1 ? 'on' : ''}" data-a="setrpe" data-d="${d}" data-v="${i + 1}" aria-label="${i + 1} – ${RPE[i + 1]}">${i + 1}</button>`).join('')}</div>
    <div class="muted" style="display:flex;justify-content:space-between;margin-top:6px"><span>1 sehr locker</span><span>5 mittel</span><span>10 maximal</span></div>
    ${cur ? `<div class="sub" style="margin-top:12px">Aktuell: <b>${cur}/10 – ${RPE[cur]}</b></div>` : ''}`) }

function openSettings(msg) {
  const rp = repo(), tok = LS.get('token'), th = LS.get('theme') || 'system', cl = S.cloud || {}, pend = pending();
  openSheet(`<h3 style="margin-top:4px">Einstellungen</h3>${msg ? banner('alert', esc(msg)) : ''}
    <h2>Darstellung</h2><div class="seg" role="group" aria-label="Darstellung">${[['system', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([k, l]) =>
      `<button class="${th === k ? 'on' : ''}" data-a="theme" data-v="${k}">${l}</button>`).join('')}</div>
    <h2>Verbindung</h2>
    ${tok ? banner('check', AUTH.bad ? '<b>Der gespeicherte Token wird von GitHub abgelehnt</b> (abgelaufen?). Bitte ersetzen.' : '<b>Token ist gespeichert</b> – Änderungen vom Handy sind aktiv.', AUTH.bad ? '' : 'ok') : ''}
    <div class="sub">Änderungen (Gefühl, Verschieben, Nachholen) landen verschlüsselt in <b>${esc(rp || '?')}</b>. Dafür braucht die App einen GitHub-Token
      (Fine-grained, „Contents: Read and write“)${S.cloud_repo ? `, zum Aktualisieren zusätzlich <b>${esc(S.cloud_repo)}</b> mit „Actions: Read and write“` : ''}.</div>
    ${tok ? `<div class="chips" style="margin-top:10px"><button class="chip ghost" data-a="toktoggle">Token ersetzen</button><button class="chip ghost" data-a="tokdel">Token entfernen</button></div>` : ''}
    <form id="tokform" class="${tok ? 'hidden' : ''}" style="margin-top:10px"><input class="field" id="tok" type="password" placeholder="github_pat_…" autocomplete="off" aria-label="GitHub-Token">
      <div class="chips" style="margin-top:10px"><button class="chip primary">Token speichern</button></div></form>
    ${pend.length ? `<h2>Unterwegs</h2><div class="card flat" style="box-shadow:none;background:var(--inset)">${pend.map(p => `<div class="row"><div class="grow"><div class="nm" style="white-space:normal">${esc(p.label)}</div>
      <div class="muted">${p.state === 'queued' ? 'noch nicht gesendet – wartet auf Netz' : 'gesendet – wird beim nächsten Cloud-Lauf übernommen'}</div></div></div>`).join('')}</div>` : ''}
    <h2>Stand</h2><div class="sub">Daten: ${ago(S.generated)}${cl.last_run ? ' · letzter Cloud-Lauf mit Änderungen: ' + ago(cl.last_run) : ''}<br>App-Version ${VERSION} · FTP ${S.ftp} W</div>
    ${(cl.errors || []).length ? banner('alert', cl.errors.map(esc).join('<br>')) : ''}
    <div class="chips" style="margin-top:12px"><button class="chip ghost" data-a="update">${ic('refresh', 15)}Nach App-Update suchen</button>
      <button class="chip ghost" data-a="logout">${ic('lock', 15)}Abmelden</button></div>`) }
function setTheme(v) { v === 'system' ? LS.del('theme') : LS.set('theme', v);
  v === 'system' ? delete document.documentElement.dataset.theme : document.documentElement.dataset.theme = v; themeColor() }
function themeColor() {  // Farbe der Statusleiste: fest bei gewählter Darstellung, sonst je nach System
  const fixed = document.documentElement.dataset.theme, c = getComputedStyle(document.documentElement).getPropertyValue('--page').trim();
  document.querySelectorAll('meta[name=theme-color]').forEach((m, i) => { m.content = fixed ? c : i ? '#0b0b0b' : '#f3f3f0';
    fixed ? m.removeAttribute('media') : m.setAttribute('media', `(prefers-color-scheme: ${i ? 'dark' : 'light'})`) }) }

const ACT = {
  tab: d => { tab = d.tab; render() },
  refresh: async () => { if (RUN) return toast('Die Cloud läuft gerade schon …');
    if (S.cloud_repo && LS.get('token')) { cancelSoon(); await flush(); return cloudRun() }
    await flush(); await sync(false) },
  settings: () => openSettings(),
  sendnow: () => flushSoon(),
  reload: () => location.reload(),
  day: d => openDay(d.d),
  workout: d => openWorkout(d.slot),
  past: d => openPast(d.d),
  rpe: d => openRpe(d.d),
  catch: d => openCatch(d.d),
  setrpe: d => send({type: 'rpe', date: d.d, rpe: +d.v}, `Gefühl ${d.v}/10 (${dlabel(d.d)})`),
  move: d => { const w = findSlot(d.slot); if (!w) return;
    if (countOn(d.to) >= S.max_per_day) return toast(`Am ${dlabel(d.to)} sind schon ${S.max_per_day} Einheiten.`);
    send({type: 'move', from: d.slot, to: d.to}, `${w.name} → ${dnice(d.to)}`) },
  skip: (d, el) => { const w = findSlot(d.slot); if (!w || !sure(el, 'Sicher? Nochmal tippen')) return;
    send({type: 'skip', slot: d.slot}, `${w.name} ${w.added ? 'entfernen' : 'auslassen'}`) },
  docatch: d => { const p = (S.days[d.from] || {}).planned; if (!p) return;
    send({type: 'catchup', from: d.from, to: d.to}, d.rode ? `heutige Fahrt = ${p.name} vom ${dlabel(d.from)}` : `${p.name} nachholen → ${dnice(d.to)}`) },
  pmcr: d => { PMCR = d.v; LS.set('pmcr', PMCR); render(true) },
  theme: d => { setTheme(d.v); openSettings() },
  toktoggle: () => { $('#tokform').classList.toggle('hidden'); $('#tok').focus() },
  tokdel: (d, el) => { if (!sure(el, 'Sicher? Nochmal tippen')) return; LS.del('token'); LS.del('etag'); AUTH.bad = false; closeSheet(); render(true); toast('Token entfernt') },
  logout: (d, el) => { if (!sure(el, 'Passwort & Token löschen? Nochmal tippen')) return;
    ['keys', 'salt', 'token', 'cache', 'etag', 'pending'].forEach(LS.del); location.reload() },
  update: async () => { closeSheet(); toast('Suche nach Updates …');
    try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) { await reg.update(); reg.active && reg.active.postMessage('check') } } catch {}
    await sync(true) }};
function saveToken() { const v = $('#tok').value.trim(); if (!v) return toast('Bitte Token einfügen');
  if (!/^(github_pat_|ghp_)/.test(v)) return toast('Das sieht nicht nach einem GitHub-Token aus');
  LS.set('token', v); LS.del('etag'); AUTH.bad = false; closeSheet(); render(true); toast('Token gespeichert'); flush(); sync(true) }

// ------------------------------------------------------------------ Antippen im Diagramm: Werte anzeigen
let tipEl = null, tipH = null;
function showTip(el) { if (el === tipEl) return; hideTip(); tipEl = el; el.classList.add('hot');
  const tip = $('#tip'); tip.textContent = el.dataset.tip; tip.classList.add('show');
  const r = el.getBoundingClientRect(), w = tip.offsetWidth;
  tip.style.left = Math.min(innerWidth - w / 2 - 8, Math.max(w / 2 + 8, r.left + r.width / 2)) + 'px';
  tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + 'px';
  const svg = el.closest('svg'), cx = el.dataset.cx;
  if (cx && svg) svg.querySelectorAll('.cross').forEach(c => { c.setAttribute('x1', cx); c.setAttribute('x2', cx); c.style.opacity = 1 }) }
function hideTip() { clearTimeout(tipH); if (!tipEl) return; tipEl.classList.remove('hot');
  const svg = tipEl.closest('svg'); if (svg) svg.querySelectorAll('.cross').forEach(c => c.style.opacity = 0);
  tipEl = null; $('#tip').classList.remove('show') }
function tipAt(e) { const hit = document.elementFromPoint(e.clientX, e.clientY), el = hit && hit.closest ? hit.closest('[data-tip]') : null;
  if (el) { showTip(el); clearTimeout(tipH); if (e.pointerType !== 'mouse') tipH = setTimeout(hideTip, 2800) }
  else if (e.pointerType === 'mouse' || e.type === 'pointerdown') hideTip() }

// ------------------------------------------------------------------ Start
function wire() {
  $('#tabs').innerHTML = TABS.map(([k, i, l]) => `<button data-a="tab" data-tab="${k}">${ic(i, 23)}${l}</button>`).join('');
  document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
    const f = ACT[el.dataset.a]; if (f && (S || el.dataset.a === 'reload')) { if (el.tagName === 'BUTTON' && el.form) e.preventDefault(); f(el.dataset, el) } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role=button][data-a]')) { e.preventDefault(); e.target.click() } });
  document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'lockform') unlock(e.target.pw.value); if (e.target.id === 'tokform') saveToken() });
  $('#sheetbg').addEventListener('click', closeSheet);
  const sh = $('#sheet'), grab = sh.querySelector('.grab'); let sy = null;  // Blatt nach unten wegziehen
  grab.addEventListener('pointerdown', e => { sy = e.clientY; sh.classList.add('drag'); try { grab.setPointerCapture(e.pointerId) } catch {} });
  grab.addEventListener('pointermove', e => { if (sy != null) sh.style.transform = `translateY(${Math.max(0, e.clientY - sy)}px)` });
  const end = e => { if (sy == null) return; const dy = e.clientY - sy; sy = null; sh.classList.remove('drag'); sh.style.transform = ''; if (dy > 70 || Math.abs(dy) < 4) closeSheet() };
  grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
  document.addEventListener('pointerdown', tipAt);
  document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) tipAt(e) });
  window.addEventListener('scroll', hideTip, {passive: true});
  sh.addEventListener('scroll', hideTip, {passive: true});
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushSoon(true); else if (KEYS && S) { flush(); if (!RUN) sync(true) } });
  window.addEventListener('online', () => { setOnline(true); if (S) { flush(); sync(true) } });
  window.addEventListener('offline', () => setOnline(false));
  if (LS.get('theme')) themeColor() }

const T0 = Date.now();
function swSetup() {
  if (!('serviceWorker' in navigator)) return;
  if (DEV && !new URLSearchParams(location.search).has('sw')) {  // beim Entwickeln stört der Zwischenspeicher
    navigator.serviceWorker.getRegistrations().then(l => l.forEach(r => r.unregister())).catch(() => {}); return }
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => { if (!e.data || e.data.type !== 'updated') return;
    // neue App-Version liegt bereit: direkt nach dem Start einfach neu laden, sonst nachfragen
    if (Date.now() - T0 < 5000 && !sessionStorage.getItem('rc_upd') && !$('#sheet').classList.contains('open')) { sessionStorage.setItem('rc_upd', '1'); location.reload() }
    else toast('Neue App-Version geladen', 10000, {a: 'reload', label: 'Neu starten'}) }) }

async function boot() {
  wire(); swSetup();
  const cache = LS.get('cache'), raw = LS.get('keys');
  if (cache && raw && LS.get('salt') === cache.salt) {  // sofort den zuletzt gesehenen Stand zeigen
    try { KEYS = await keyObjs(unb64(raw)); S = await unseal(cache, KEYS); ENV = cache; reconcile(); render() } catch { S = null; KEYS = null } }
  if (!S) $('#app').innerHTML = '<div class="lock"><img class="logo" src="icon-180.png" alt=""><div class="spinner" role="status" aria-label="Lädt"></div></div>';
  await sync(true);
  flush() }
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
