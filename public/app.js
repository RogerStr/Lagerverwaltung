/* ============================================================
   Gemeinsame Helfer für alle Seiten der Lagerverwaltung.
   Kommuniziert per REST-API mit dem Server (Go-Version, ohne Node.js).
   ============================================================ */

// ---------- API-Helfer ----------
async function api(path, opts) {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(data?.error || ('Fehler ' + res.status));
  return data;
}

// ---------- Android-App ----------
// In der App läuft dieselbe Oberfläche gegen einen Server auf dem Handy.
// window.LagerApp stellt dort Funktionen von Android bereit.
const istApp = !!window.LagerApp;
if (istApp) document.body.classList.add('app');

// PDF o. ä. öffnen bzw. herunterladen
function oeffneDatei(pfad, speichern) {
  if (istApp) LagerApp.datei(pfad, !!speichern);
  else window.open(pfad, '_blank');
}
// Zurück-Taste: zuerst offene Dialoge schliessen
function lagerZurueck() {
  const offen = document.querySelectorAll('.modal-backdrop.open');
  offen.forEach(m => m.classList.remove('open'));
  return offen.length > 0;
}
function lagerFortgesetzt() { autoSync(); }

// Android löst den Rechnernamen auf (Antwort kommt über lagerAufgeloest)
const aufloesungen = {};
let aufloesungNr = 0;
function lagerAufgeloest(nr, ip) { aufloesungen[nr]?.(ip); delete aufloesungen[nr]; }
function loeseAuf(server) {
  if (!istApp) return Promise.resolve('');
  const host = new URL(server).hostname.replace(/^\[|\]$/g, '');
  return new Promise(fertig => {
    const nr = ++aufloesungNr;
    aufloesungen[nr] = fertig;
    setTimeout(() => lagerAufgeloest(nr, ''), 8000);
    LagerApp.aufloesen(nr, host);
  });
}

let syncLaeuft = false;
async function zeigeSyncStatus() {
  const s = await api('/sync/status');
  const txt = document.getElementById('statusText'), dot = document.getElementById('statusDot');
  if (txt) txt.textContent = syncLaeuft ? 'gleicht ab…' : !s.server ? 'nicht verbunden' : s.offen ? s.offen + ' offen' : 'abgeglichen';
  if (dot) dot.className = 'dot' + (s.server && !s.offen && !s.fehler ? ' on' : '');
  return s;
}

// Mit dem Raspberry abgleichen. Wirft einen Fehler, wenn er nicht erreichbar ist.
async function syncStart() {
  if (syncLaeuft) throw new Error('Es läuft bereits ein Abgleich');
  syncLaeuft = true;
  try {
    const s = await zeigeSyncStatus();
    const ip = s.server ? await loeseAuf(s.server) : '';
    const r = await api('/sync/start', { method: 'POST', body: JSON.stringify({ ip }) });
    // Anzeige auffrischen, aber nie ein offenes Formular stören
    if (r.empfangen && window.seiteNeuLaden && !document.querySelector('.modal-backdrop.open')) await seiteNeuLaden();
    return r;
  } finally {
    syncLaeuft = false;
    zeigeSyncStatus().catch(() => {});
  }
}

// Still im Hintergrund: höchstens einmal pro Minute, ohne Netz einfach nichts tun
async function autoSync() {
  if (!istApp || syncLaeuft) return;
  const s = await zeigeSyncStatus().catch(() => null);
  if (!s || !s.server || Date.now() - Number(localStorage.getItem('syncVersuch') || 0) < 60000) return;
  localStorage.setItem('syncVersuch', Date.now());
  try {
    const r = await syncStart();
    if (r.meldungen.length) toast('⚠ ' + r.meldungen.length + ' Hinweis(e) beim Abgleich – siehe „Abgleich“', true);
  } catch {}
}
if (istApp) {
  window.addEventListener('load', autoSync);
  setInterval(() => { if (!document.hidden) autoSync(); }, 30000);
}

// ---------- Formatierung / Escaping ----------
function esc(s) { return (s ?? '').toString().replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function fmtPreis(p) { return (p == null || p === '') ? '–' : Number(p).toFixed(2); }
function fmtCHF(p) { return Number(p || 0).toFixed(2) + ' CHF'; }
function fmtDatum(s) { return s ? new Date(s).toLocaleDateString('de-CH') : '–'; }
function fmtDatumZeit(s) { return s ? new Date(s).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' }) : '–'; }

// ---------- Toast ----------
function toast(msg, isErr) {
  const t = document.getElementById('toast');
  if (!t) { if (isErr) alert(msg); return; }
  t.textContent = msg; t.className = 'show' + (isErr ? ' err' : '');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.className = '', isErr ? 4000 : 2400);
}

// ---------- Modal-Helfer ----------
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
document.addEventListener('click', e => {
  if (e.target.classList && e.target.classList.contains('modal-backdrop')) e.target.classList.remove('open');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
});

// ---------- Navigation ----------
function renderNav(active) {
  const seiten = [
    { key: 'lager',     href: 'index.html',     label: '📦 Lager' },
    { key: 'verkauf',   href: 'verkauf.html',   label: '🧾 Neuer Verkauf' },
    { key: 'verkaeufe', href: 'verkaeufe.html', label: '📋 Verkäufe' },
    { key: 'adressen',  href: 'adressen.html',  label: '👤 Adressen' },
  ];
  if (istApp) seiten.push({ key: 'sync', href: 'sync.html', label: '🔄 Abgleich' });
  const links = seiten.map(s => `<a href="${s.href}" class="${s.key === active ? 'active' : ''}"><span class="nav-icon">${s.label.split(' ')[0]}</span> ${s.label.split(' ').slice(1).join(' ')}</a>`).join('');
  document.getElementById('nav').innerHTML = `
    <span class="brand">Lagerverwaltung</span>
    ${links}
    <span class="spacer"></span>
    <span class="navinfo"><span class="dot" id="statusDot"></span><span id="statusText">verbinde…</span></span>`;
}
function setStatus(ok) {
  if (istApp && ok) { zeigeSyncStatus().catch(() => {}); return; }
  const dot = document.getElementById('statusDot'); const txt = document.getElementById('statusText');
  if (dot) dot.className = 'dot' + (ok ? ' on' : '');
  if (txt) txt.textContent = ok ? 'lager.sqlite' : 'getrennt';
}
