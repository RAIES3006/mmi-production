/* ============================================================================
   MMI Production — Frontend (HTML/CSS pur · JS vanilla · PWA · GitHub Pages)
   API : Google Apps Script (Web App). Tous les POST sont en text/plain (anti-CORS).
   Droits vérifiés côté serveur à chaque appel ; le visiteur ne reçoit jamais
   les noms d'ouvriers ni les remarques internes (nettoyés côté Apps Script).
   Sans API configurée (config.js vide) => MODE DÉMO local, clairement signalé.
   ============================================================================ */
'use strict';
const CFG = window.MMI_CONFIG || {};
const API_URL = (CFG.API_URL || '').trim();
const DEMO = !API_URL;
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PAGE = 25, PAGE_CARDS = 10;
/* ---- v7.3 : icônes SVG + nettoyage des valeurs corrompues ---- */
const ico = (name, cls) => '<svg class="ico' + (cls ? ' ' + cls : '') + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"/></svg>';
function cleanText(v){ return String(v == null ? '' : v).replace(/\s*\\n\s*/g,' ').replace(/\s+/g,' ').trim(); }
function sanitizeArticle(a){
  if(!a) return a;
  a.article = cleanText(a.article); a.bci = cleanText(a.bci);
  let coul = cleanText(a.couleur);
  if(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b.*\b(GMT|UTC)\b/i.test(coul) || /^\d{1,2}\/\d{1,2}\/(19|20)\d{2}$/.test(coul)){
    a.alertes = a.alertes || []; if(!a.alertes.includes('Couleur à vérifier')) a.alertes.push('Couleur à vérifier');
    coul = 'À vérifier';
  }
  a.couleur = coul;
  return a;
}

const DEFAULT_ATELIERS = ['Atelier A', 'Atelier B', 'Atelier C', 'Cintrage et soudure laser'];
const DEFAULT_WORKERS = {
  'Atelier A': ['Mahdi','Adem','Rayen','Khalil','Motez','Tarek','Hamza','Bechir','Med Ali','Yassine','Kamel','Mokhtar','Jalel','Amer','Gheriyani','Hadfi Med','Ali 3bich','M. Ben Romdhan','Safsafi','Mouhib','Saleh','H. Mahdhawi','Lotfi','Monir'],
  'Atelier B': ['Khaled','Sahbi','Chiha','Nwira','Abed Eslem','Taoufik','Wael','Khairi','Mounir','Iheb','Yousef','Walid','Loay','Yeser','Hassen','Fahmi','Med Klech','Ahmed','Med Ali','Saif','Mouayed','Maher','Rathwen','Ousama','Feteh','Afif'],
  'Atelier C': ['Zouhaier Banour','Houssem Neyli','Fateh Nahali','Maher Sayeh','Ahmed Slama','Hassan Hamraoui','Seif Ben Ali','Walid Sassi','Wassime Chouchen','Aziz Jawedi','Samir Hlel','Radhoune Frigui','Mootez Kacem','B. Mahjoub'],
  'Cintrage et soudure laser': []
};
const SOUDURE_LIST  = ['Pas commencé','En cours','En attente','Bloqué','Terminé','Sans soudure'];
const DRESSAGE_LIST = ['Pas commencé','En cours','Bloqué','Terminé','Sans dressage'];

const state = {
  profile: null, code: '', articles: [], ateliers: DEFAULT_ATELIERS.filter(a => a !== 'Cintrage et soudure laser'),
  workers: JSON.parse(JSON.stringify(DEFAULT_WORKERS)),
  view: 'dashboard', atelierTab: 'todo', atelierCourant: null,
  pages: { plan: 1, atelier: 1, search: 1, anom: 1 },
  planSelected: new Set(), planCell: null,
  photoCache: new Map(), photoInaccessible: new Set(),
  settings: null, loadedAt: null, workersDetail: null,
  atelierView: (() => { try { return localStorage.getItem('mmiAtelierView2') === 'grid' ? 'grid' : 'list'; } catch (e) { return 'list'; } })()
};

/* ---------------- Dates / semaines ---------------- */
function todayISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function parseISO(s) {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  const m = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  return null;
}
function fmtFR(iso) {
  const d = parseISO(iso); if (!d) return (!iso || String(iso).length > 12) ? '—' : esc(iso);
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}
function isoWeekKey(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const fday = (firstThu.getUTCDay() + 6) % 7;
  firstThu.setUTCDate(firstThu.getUTCDate() - fday + 3);
  const week = 1 + Math.round((t - firstThu) / (7 * 86400000));
  return t.getUTCFullYear() + '-S' + String(week).padStart(2, '0');
}
function weekInputToStored(v) { return v ? String(v).replace(/-W/, '-S') : ''; }
function storedWeekToInput(v) { return v ? String(v).replace(/-S/, '-W') : ''; }
function weekOfArticle(a) {
  const s = (a.semDebut || '').match(/(\d{4})-S(\d{1,2})/i);
  if (s) return s[1] + '-S' + s[2].padStart(2, '0');
  const d = parseISO(a.dateExigee);
  return d ? isoWeekKey(d) : '';
}
function daysBetween(a, b) { const x = parseISO(a), y = parseISO(b); return (x && y) ? Math.round((y - x) / 86400000) : null; }
function normText(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function splitNames(s) { return String(s || '').split(/[,;+]/).map(x => x.trim()).filter(Boolean); }
function isLate(a) { return !!(a.dateExigee && a.dateExigee < todayISO() && !a.dateExport); }
function computeStatut(a) {
  if (a.dateExport) return 'Exporté';
  if (a.dateSortie) return 'Sorti';
  const q = parseFloat(a.qte), qf = parseFloat(a.qteFabriquee);
  if (a.fabTerminee === 'Oui' || (a.dateFin && !isNaN(q) && !isNaN(qf) && q > 0 && qf >= q)) return 'Terminé';
  if (a.soudure === 'Bloqué' || a.dressage === 'Bloqué') return 'Bloqué';
  if (a.dateDebut || a.soudure === 'En cours' || a.dressage === 'En cours' || (!isNaN(qf) && qf > 0)) return 'En cours';
  if (a.atelier) return 'Planifié';
  return 'Non planifié';
}
const FIELD_CAMEL = {
  'Cintrage': 'cintrage', 'Semaine début cintrage': 'cintrageDebut', 'Semaine fin cintrage': 'cintrageFin', 'Statut cintrage': 'cintrageStatut',
  'Atelier': 'atelier', 'Priorité': 'priorite', 'Semaine début prévue': 'semDebut', 'Semaine fin prévue': 'semFin',
  'Soudure': 'soudure', 'Assembleurs': 'assembleurs', 'Soudeurs': 'soudeurs', 'Dressage': 'dressage',
  'Soudure laser': 'laser', 'Semaine début laser': 'laserDebut', 'Semaine fin laser': 'laserFin', 'Statut laser': 'laserStatut',
  'Date début réelle': 'dateDebut', 'Date fin réelle': 'dateFin', 'Date de sortie atelier': 'dateSortie',
  'Qté fabriquée': 'qteFabriquee', 'Fabrication terminée': 'fabTerminee', 'Remarques': 'remarques'
};
function applyFieldsLocal(a, fields) {
  Object.keys(fields || {}).forEach(k => { const c = FIELD_CAMEL[k]; if (c) a[c] = fields[k]; });
  a.statut = computeStatut(a); a.enRetard = isLate(a);
}
function statutBadge(a) {
  const st = a.statut || computeStatut(a);
  return '<span class="badge st-' + esc(st.replace(/\s+/g, '.')) + '">' + esc(st) + '</span>' +
    (isLate(a) ? ' <span class="badge late">En retard</span>' : '');
}
function alertChips(a) {
  return (a.alertes || []).map(x => '<span class="alertchip">' + esc(x) + '</span>').join(' ');
}
function toast(msg, type, ms) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (type ? ' ' + type : '');
  clearTimeout(t._to); t._to = setTimeout(() => t.classList.add('hidden'), ms || 3600);
}

/* ---------------- Photos (Drive, fichiers privés via Apps Script) ---------------- */
function extractFileId(s) {
  s = String(s || '');
  const m = s.match(/\/file\/d\/([-\w]{10,})/) || s.match(/drive\.google\.com\/thumbnail\?id=([-\w]{10,})/) ||
            s.match(/[?&]id=([-\w]{10,})/) || s.match(/\/d\/([-\w]{10,})/) || s.trim().match(/^([-\w]{25,})$/);
  return m ? m[1] : '';
}
function svgPlaceholder(label) {
  const txt = esc((label || 'MMI').slice(0, 28));
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="100%" height="100%" fill="#232830"/><rect x="0" y="300" width="100%" height="60" fill="#c8102e"/><text x="50%" y="46%" fill="#fff" font-family="Arial" font-size="72" font-weight="bold" text-anchor="middle">MMI</text><text x="50%" y="61%" fill="#fda4af" font-family="Arial" font-size="22" text-anchor="middle">' + txt + '</text></svg>';
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
let photoObserver = null;
function observePhotos(root) {
  const imgs = (root || document).querySelectorAll('img.js-photo:not([data-loaded])');
  if (!imgs.length) return;
  if (!photoObserver) {
    photoObserver = new IntersectionObserver(entries => {
      entries.forEach(en => { if (en.isIntersecting) { photoObserver.unobserve(en.target); loadPhoto(en.target); } });
    }, { rootMargin: '240px' });
  }
  imgs.forEach(im => photoObserver.observe(im));
}
const photoLimiter = { active: 0, waiting: [] };
function withPhotoSlot(fn) {
  return new Promise((resolve, reject) => {
    const run = () => {
      photoLimiter.active++;
      fn().then(resolve, reject).finally(() => {
        photoLimiter.active--;
        const nxt = photoLimiter.waiting.shift(); if (nxt) nxt();
      });
    };
    if (photoLimiter.active < 4) run(); else photoLimiter.waiting.push(run);
  });
}
async function fetchPhotoDataUri(fileId, size, articleId) {
  if (!fileId) throw new Error('Pas de photo');
  const key = fileId + '_' + size;
  if (state.photoCache.has(key)) return state.photoCache.get(key);
  let uri = null;
  if (DEMO) {
    const demoFail = (demoState.articles || []).find(a => a.id === articleId);
    if (demoFail && demoFail._demoPhotoFail) throw new Error('Photo inaccessible (démo)');
    uri = svgPlaceholder(demoFail ? demoFail.article : 'Photo MMI');
  } else {
    const res = await withPhotoSlot(() => apiCall('photo', { fileId: fileId, size: size }, 15000));
    if (!res.ok || !res.dataUri) throw new Error(res.error || 'Photo inaccessible');
    uri = res.dataUri;
  }
  if (uri.indexOf('data:') === 0 && uri.length < 400000) state.photoCache.set(key, uri);
  return uri;
}
async function loadPhoto(img) {
  img.dataset.loaded = '1';
  const fid = img.dataset.fid || extractFileId(img.dataset.url || '');
  const aid = img.dataset.aid || '';
  if (!fid) { img.src = svgPlaceholder(img.dataset.label || 'Sans photo'); return; }
  const size = parseInt(img.dataset.sz || '400', 10) || 400;
  // v3 — 1) Miniature Drive directe (CDN Google, rapide quand le fichier est accessible par lien)
  if (!DEMO) {
    const direct = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fid) + '&sz=w' + size;
    const okDirect = await new Promise(res => {
      const im = new Image(); let done = false;
      const fin = v => { if (!done) { done = true; res(v); } };
      im.onload = () => fin(true);
      im.onerror = () => fin(false);
      setTimeout(() => fin(false), 4000);
      im.src = direct;
    });
    if (okDirect) { img.src = direct; return; }
  }
  // v3 — 2) Repli API Apps Script (fichiers privés, via DriveApp + cache serveur)
  try { img.src = await fetchPhotoDataUri(fid, size, aid); }
  catch (e1) {
    img.src = svgPlaceholder(img.dataset.label || 'Photo inaccessible');
    if (aid) { state.photoInaccessible.add(aid); if (state.view === 'anomalies') renderAnomalies(); }
  }
}
function photoImgHTML(a, cls, sizeLabel) {
  const fid = a.photoFileId || extractFileId(a.photoUrl);
  if (!a.photoUrl && !fid) return '<div class="ph-fallback ' + (cls || '') + '"><br>Sans photo</div>';
  return '<img class="js-photo ' + (cls || '') + '" data-sz="300" data-fid="' + esc(fid) + '" data-url="' + esc(a.photoUrl || '') +
    '" data-aid="' + esc(a.id) + '" data-label="' + esc(a.article || a.bci || '') + '" alt="Photo ' + esc(a.article || '') + '" loading="lazy">';
}
function printPhotoHTML(a) {
  const fid = a.photoFileId || extractFileId(a.photoUrl);
  if (!fid && !a.photoUrl) return '—';
  const src = fid ? ('https://drive.google.com/thumbnail?id=' + encodeURIComponent(fid) + '&sz=w240') : a.photoUrl;
  return '<img class="print-photo" src="' + esc(src) + '" alt="" loading="eager">';
}
async function openLightbox(a) {
  const fid = a.photoFileId || extractFileId(a.photoUrl);
  const box = $('#lightbox'), img = $('#lightboxImg');
  box.classList.remove('hidden');
  img.src = svgPlaceholder(a.article || 'Chargement…');
  try { img.src = await fetchPhotoDataUri(fid, 1600, a.id); }
  catch (e) {
    img.onerror = function () { img.onerror = null; img.src = svgPlaceholder(a.article || 'Photo inaccessible'); if (a.id) state.photoInaccessible.add(a.id); };
    img.src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fid) + '&sz=w1600';
  }
}

/* ---------------- API (Apps Script POST text/plain) + file hors-ligne ---------------- */
async function apiCall(action, payload, timeoutMs) {
  payload = payload || {};
  if (DEMO) return demoDispatch(action, payload);
  const body = Object.assign({}, payload, { action: action, code: state.code });
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), timeoutMs || 75000);
  try {
    const res = await fetch(API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow'
    });
    clearTimeout(to);
    const txt = await res.text();
    let json;
    try { json = JSON.parse(txt); } catch (e) { throw new Error('Réponse serveur illisible. Vérifiez que le Web App est déployé (exécuter en tant que moi, accès : tout le monde).'); }
    return json;
  } catch (e) {
    clearTimeout(to);
    if (e.name === 'AbortError') throw new Error('Délai dépassé : le serveur Apps Script met trop longtemps. Réessayez.');
    throw e;
  }
}
function getQueue() { try { return JSON.parse(localStorage.getItem('mmi_queue') || '[]'); } catch (e) { return []; } }
function setQueue(q) { localStorage.setItem('mmi_queue', JSON.stringify(q)); renderQueueBanner(); }
function enqueue(action, payload, label) {
  const q = getQueue(); q.push({ action, payload, label: label || action, ts: Date.now() }); setQueue(q);
}
function renderQueueBanner() {
  const q = getQueue(), b = $('#queueBanner'); if (!b) return;
  if (!q.length) { b.classList.add('hidden'); b.innerHTML = ''; return; }
  b.classList.remove('hidden');
  b.innerHTML = '<b>' + q.length + ' saisie(s) en attente d\'envoi</b> (coupure réseau ?) — elles ne sont pas perdues. ' +
    '<button class="btn" id="queueRetryBtn" style="margin-left:8px">Réessayer l\'envoi</button> <button class="btn" id="queueClearBtn" style="margin-left:6px">Vider la file</button>';
  const btn = $('#queueRetryBtn'); if (btn) btn.onclick = processQueue;
  const clr = $('#queueClearBtn');
  if (clr) clr.onclick = () => {
    if (clr.dataset.arm) { setQueue([]); toast('File vidée. Recommencez l\'opération si nécessaire.', 'ok'); }
    else { clr.dataset.arm = '1'; clr.textContent = 'Confirmer la suppression ?'; setTimeout(() => { clr.dataset.arm = ''; clr.textContent = 'Vider la file'; }, 4000); }
  };
}
async function processQueue() {
  if (DEMO) { setQueue([]); return; }
  let q = getQueue().filter(item => !(item.action === 'bulkAssign' && !(item.payload.ids || []).filter(Boolean).length) && !(item.action === 'update' && !item.payload.id));
  setQueue(q);
  if (!q.length) { toast('Saisies invalides (sans ID) supprimées de la file ✓', 'ok'); return; }
  toast('Envoi des saisies en attente…');
  const rest = [];
  for (const item of q) {
    try {
      const r = item.action === 'bulkAssign' ? await apiCall('bulkAssign', item.payload) : await apiCall('update', item.payload);
      if (!r.ok) throw new Error(r.error || 'Échec');
    } catch (e) { rest.push(item); }
  }
  setQueue(rest);
  if (!rest.length) { toast('Toutes les saisies en attente ont été envoyées ✓', 'ok'); await loadData(true); }
  else toast(rest.length + ' saisie(s) encore en échec — réessayez plus tard.', 'err');
}

/* ---------------- MODE DÉMO (données locales, aucune écriture réelle) ---------------- */
function demoArticle(o) {
  const base = Object.assign({
    id: '', bci: '', of: '', article: '', photoUrl: '', photoFileId: '', qte: '', couleur: '',
    dateExigee: '', dateExport: '', tole: 'Oui', atelier: '', priorite: '', semDebut: '', semFin: '',
    soudure: '', assembleurs: '', soudeurs: '', dressage: '', laser: '', laserDebut: '', laserFin: '', laserStatut: '', dateDebut: '', dateFin: '', dateSortie: '',
    qteFabriquee: '', fabTerminee: '', remarques: '', historique: '', lastMod: ''
  }, o);
  base.statut = computeStatut(base);
  base.enRetard = isLate(base);
  base.alertes = base.alertes || [];
  if (!base.photoUrl && !base._demoPhotoFail) base.alertes.push('Photo absente');
  if (String(base.qte) === '') base.alertes.push('Qté vide');
  if (!base.of) base.alertes.push('N°OF vide');
  if (base.dateExport && base.dateExigee && daysBetween(base.dateExport, base.dateExigee) > 60) base.alertes.push("Date d'export antérieure de " + daysBetween(base.dateExport, base.dateExigee) + " jours à la date exigée");
  return base;
}
const demoState = { articles: null, codes: null };
function initDemo() {
  if (demoState.articles) return;
  demoState.articles = [
    demoArticle({ id:'MMI-000001', bci:'26-10-001', of:'0001', article:'Boite à Roulement BSP15', photoUrl:'https://drive.google.com/file/d/DEMO-PHOTO-0001/view', photoFileId:'DEMO-PHOTO-0001', qte:5, couleur:'BRUT', dateExigee:'2026-01-27', dateExport:'2025-02-06', tole:'Oui', atelier:'Atelier A', priorite:'Haute', semDebut:'2026-S03', semFin:'2026-S04', soudure:'Terminé', assembleurs:'Mahdi, Adem', soudeurs:'Khalil', dressage:'Terminé', dateDebut:'2026-01-05', dateFin:'2026-02-04', dateSortie:'2026-02-05', qteFabriquee:5, fabTerminee:'Oui', remarques:'', historique:'[05/01/2026] (Atelier A) Démarrage' }),
    demoArticle({ id:'MMI-000002', bci:'26-01-001', of:'0002', article:'22-34409 Base assemblée', photoUrl:'https://drive.google.com/file/d/DEMO-PHOTO-0002/view', photoFileId:'DEMO-PHOTO-0002', qte:37, couleur:'BRUT', dateExigee:'2026-02-03', dateExport:'2026-02-03', atelier:'Atelier A', semDebut:'2026-S01', semFin:'2026-S02', soudure:'Terminé', assembleurs:'Rayen', soudeurs:'Motez', dressage:'Terminé', dateDebut:'2026-01-02', dateFin:'2026-01-20', qteFabriquee:37, fabTerminee:'Oui' }),
    demoArticle({ id:'MMI-000003', bci:'26-01-001', of:'0004', article:'22-34411 Côté Gauche assemblé', photoUrl:'https://drive.google.com/file/d/DEMO-PHOTO-0003/view', photoFileId:'DEMO-PHOTO-0003', qte:37, couleur:'BRUT', dateExigee:'2026-02-03', dateExport:'', atelier:'Atelier A', semDebut:'2026-S51', semFin:'2026-S52', soudure:'En cours', assembleurs:'Tarek, Hamza', soudeurs:'Bechir', dressage:'Pas commencé', dateDebut:'2026-12-14', qteFabriquee:12, remarques:'Sortie partielle en cours', historique:'[14/12/2026] (Atelier A) Démarrage' }),
    demoArticle({ id:'MMI-000004', bci:'26-02-003', of:'0017', article:'23-32365 Ensemble traverse AR', photoUrl:'https://drive.google.com/file/d/DEMO-PHOTO-0004/view', photoFileId:'DEMO-PHOTO-0004', qte:20, couleur:'GALVA', dateExigee:'2026-12-20', atelier:'Atelier B', priorite:'Urgente', semDebut:'2026-S50', semFin:'2026-S51', soudure:'Bloqué', assembleurs:'Khaled', soudeurs:'Sahbi', dressage:'En cours', remarques:'[BLOCAGE] Manque de tôle ép. 5mm', historique:'[15/12/2026] (Atelier B) Blocage — Manque de tôle ép. 5mm' }),
    demoArticle({ id:'MMI-000005', bci:'26-03-002', of:'', article:'AF6226-101 Montant Zingué', photoUrl:'', qte:8, couleur:'ZING', dateExigee:'2027-01-15', tole:'Non', atelier:'', remarques:'' }),
    demoArticle({ id:'MMI-000006', bci:'26-03-002', of:'0042', article:'AF6226-102 Plat pour porte', photoUrl:'https://drive.google.com/file/d/DEMO-PHOTO-0006/view', photoFileId:'DEMO-PHOTO-0006', qte:74, couleur:'RAL 5020 TX', dateExigee:'2027-01-15', tole:'En cours', atelier:'Cintrage et soudure laser', priorite:'Normale', semDebut:'2027-S02', semFin:'2027-S03', laser:'Oui', laserDebut:'2027-S02', laserFin:'2027-S03', laserStatut:'En cours', soudure:'Pas commencé', dressage:'Pas commencé' }),
    demoArticle({ id:'MMI-000007', bci:'26-04-001', of:'0043', article:'24-04195 Plat pour porte', photoUrl:'https://drive.google.com/file/d/DEMO-PHOTO-0007/view', photoFileId:'DEMO-PHOTO-0007', _demoPhotoFail:true, qte:'', couleur:'BRUT', dateExigee:'2026-11-30', atelier:'', semDebut:'2026-S49', semFin:'2026-S50', soudure:'Sans soudure', dressage:'Sans dressage' }),
    demoArticle({ id:'MMI-000008', bci:'26-18-005', of:'', article:'AF6226-382', photoUrl:'', qte:2, couleur:'RAL 5020 TX', dateExigee:'2027-01-15', tole:'Oui', atelier:'' })
  ];
  demoState.articles.forEach(a => { if (a.of) a.id = a.of; });
  const _ofCount = {};
  demoState.articles.forEach(a => { if (a.of) _ofCount[a.of] = (_ofCount[a.of] || 0) + 1; });
  demoState.articles.forEach(a => {
    if (a.of && _ofCount[a.of] > 1) a.alertes.push('N°OF dupliqué (' + _ofCount[a.of] + '×)');
    a.statut = computeStatut(a); a.enRetard = isLate(a);
  });
}
function demoProfileFromCode(code) {
  const c = String(code || '').trim().toUpperCase();
  if (c === 'DEMO-ADMIN') return { role: 'admin', label: 'Administrateur (démo)', atelier: null };
  if (c === '__DEMO_VISITEUR__' || c === 'DEMO-VISITEUR') return { role: 'visiteur', label: 'Visiteur (démo)', atelier: null };
  const map = { 'DEMO-A': 'Atelier A', 'DEMO-B': 'Atelier B', 'DEMO-C': 'Atelier C', 'DEMO-LASER': 'Cintrage et soudure laser' };
  if (map[c]) return { role: 'atelier', label: map[c], atelier: map[c] };
  return null;
}
function demoStrip(a, profile) {
  const c = JSON.parse(JSON.stringify(a));
  delete c._demoPhotoFail;
  if (profile && profile.role === 'visiteur') { c.assembleurs = ''; c.soudeurs = ''; c.remarques = ''; c.historique = ''; }
  return c;
}
async function demoDispatch(action, payload) {
  initDemo();
  const profile = state.profile || demoProfileFromCode(payload.code || '');
  if (action === 'login') {
    const p = demoProfileFromCode(payload.code);
    return p ? { ok: true, profile: p, ateliers: state.ateliers, workers: state.workers } : { ok: false, error: 'Code démo invalide. Utilisez DEMO-ADMIN, DEMO-A, DEMO-B, DEMO-C, DEMO-LASER ou DEMO-VISITEUR.' };
  }
  if (!profile) return { ok: false, error: 'Code invalide (démo)' };
  if (action === 'getData') {
    let arts = demoState.articles.filter(a => String(a.of || '').trim() !== '').map(a => demoStrip(a, profile));
    if (profile.role === 'atelier') arts = arts.filter(a => a.atelier === profile.atelier);
    return { ok: true, profile, articles: arts, totalSansFiltre: demoState.articles.length, ateliers: state.ateliers, workers: profile.role === 'visiteur' ? {} : state.workers, serverTime: new Date().toISOString(), importDetected: true, newHeadersReady: true };
  }
  if (action === 'photo') {
    const a = demoState.articles.find(x => x.photoFileId === payload.fileId);
    if (a && a._demoPhotoFail) return { ok: false, error: 'Photo inaccessible (démo)' };
    return { ok: true, dataUri: svgPlaceholder(a ? a.article : 'Photo MMI') };
  }
  if (action === 'update') {
    if (profile.role === 'visiteur') return { ok: false, error: 'Lecture seule' };
    const a = demoState.articles.find(x => x.id === payload.id);
    if (!a) return { ok: false, error: 'ID introuvable (démo)' };
    applyFieldsLocal(a, payload.fields || {});
    a.historique = (a.historique ? a.historique + '\n' : '') + historyLineDemo(profile, payload.actionLabel || 'Modification');
    a.lastMod = todayISO(); a.statut = computeStatut(a); a.enRetard = isLate(a);
    return { ok: true, article: demoStrip(a, profile) };
  }
  if (action === 'bulkAssign') {
    if (profile.role !== 'admin') return { ok: false, error: 'Admin uniquement' };
    let n = 0;
    (payload.ids || []).forEach(id => { const a = demoState.articles.find(x => x.id === id); if (a) { applyFieldsLocal(a, payload.fields || {}); n++; } });
    return { ok: true, count: n, missing: [] };
  }
  if (action === 'setupWorkersSheet') return { ok: true, created: false };
  if (action === 'getSettings') return { ok: true, ateliers: state.ateliers, workers: state.workers, workersDetail: state.workersDetail, codes: { admin: 'DEMO-ADMIN', visiteur: 'DEMO-VISITEUR', ateliers: { 'Atelier A': 'DEMO-A', 'Atelier B': 'DEMO-B', 'Atelier C': 'DEMO-C', 'Cintrage et soudure laser': 'DEMO-LASER' } } };
  if (action === 'saveSettings') {
    if (payload.ateliers) state.ateliers = payload.ateliers;
    if (payload.workers) state.workers = payload.workers;
    return { ok: true, ateliers: state.ateliers, workers: state.workers };
  }
  if (action === 'generateIds') return { ok: true, generated: 0, importDetected: true };
  if (action === 'audit') { const _c = {}; demoState.articles.forEach(a => { if (a.of) _c[a.of] = (_c[a.of] || 0) + 1; }); return { ok: true, rapport: { lignes: demoState.articles.filter(a => a.of).length, sansOF: demoState.articles.filter(a => !a.of).length, ofDupliquesGroupes: Object.values(_c).filter(n => n > 1).length } }; }
  return { ok: false, error: 'Action démo inconnue : ' + action };
}
function historyLineDemo(profile, label) {
  return '[' + fmtFR(todayISO()) + '] (' + (profile ? profile.label : '') + ') ' + label;
}

/* ---------------- Session / chargement ---------------- */
async function login(code) {
  state.code = String(code || '').trim();
  const r = await apiCall('login', { code: state.code });
  if (!r.ok) throw new Error(r.error || 'Connexion impossible');
  state.profile = r.profile;
  if (r.ateliers) state.ateliers = r.ateliers;
  if (r.workers && Object.keys(r.workers).length) state.workers = r.workers;
  if (r.workersDetail && Object.keys(r.workersDetail).length) state.workersDetail = r.workersDetail;
  localStorage.setItem('mmi_session', JSON.stringify({ code: state.code, profile: r.profile }));
  return r.profile;
}
async function loadData(silent, force) {
  try {
    const r = await apiCall('getData', force ? { force: true } : {});
    if (!r.ok) throw new Error(r.error || 'Lecture impossible');
    state.articles = (r.articles || []).filter(a => String(a.of || '').trim() !== '').map(a => { sanitizeArticle(a); a.statut = computeStatut(a); a.enRetard = isLate(a); return a; }); // v3 : sans N°OF = invisible/non compté
    if (r.ateliers) state.ateliers = r.ateliers;
    if (r.workers && Object.keys(r.workers).length) state.workers = r.workers;
  if (r.workersDetail && Object.keys(r.workersDetail).length) state.workersDetail = r.workersDetail;
    state.loadedAt = r.serverTime || new Date().toISOString();
    $('#apiBanner').classList.add('hidden');
    // (Bandeau IMPORTRANGE supprimé à la demande de l'utilisateur)
    updateMeta(); buildFilterOptions(); renderAll(); renderQueueBanner();
    return true;
  } catch (e) {
    if (!silent) { showApiBanner('' + esc(e.message) + ' <button class="btn" onclick="window.location.reload()">Recharger</button>'); toast(e.message, 'err'); }
    return false;
  }
}
function showApiBanner(html) { const b = $('#apiBanner'); b.innerHTML = html; b.classList.remove('hidden'); }
function updateMeta() {
  const el = $('#dataMeta'); if (!el) return;
  el.textContent = state.articles.length + ' article(s) chargé(s)' + (state.loadedAt ? ' · maj ' + new Date(state.loadedAt).toLocaleString('fr-FR') : '') + (DEMO ? ' · MODE DÉMO' : '');
}
function logout() {
  state.profile = null; state.code = ''; state.articles = []; state.planSelected.clear();
  localStorage.removeItem('mmi_session');
  $('#appView').classList.add('hidden'); $('#loginView').classList.remove('hidden');
  $('#loginError').classList.add('hidden'); $('#codeInput').value = '';
}

/* ---------------- Navigation / rendu global ---------------- */
function visibleViews() {
  const role = state.profile ? state.profile.role : 'visiteur';
  $$('#mainNav button').forEach(btn => {
    const roles = (btn.dataset.role || '').split(',').filter(Boolean);
    btn.classList.toggle('hidden', roles.length > 0 && !roles.includes(role));
  });
  buildSideAteliers();
}
function showView(v) {
  if (v === 'anomalies' && state.profile && state.profile.role !== 'admin') v = 'atelier'; // v7.3 : garde intégrée (avant : réécriture globale en fin de fichier)
  if (v === 'atelier' && state.profile && state.profile.role === 'atelier') state.atelierCourant = state.profile.atelier; // v7.4 : pas de vue laser pour les chefs
  state.view = v;
  $$('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
  $$('#mainNav button').forEach(b => { let act = b.dataset.view === v; if (act && v === 'atelier' && b.dataset.atelier) act = b.dataset.atelier === (state.atelierCourant || ''); b.classList.toggle('active', act); if(act) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });
  const _lbl = { portail:'Portail des services', dashboard:'Direction — Tableau de bord', planif:'Planification', atelier:'Mon atelier', recherche:'Recherche', analyses:'Analyses', anomalies:'Anomalies & photos', params:'Paramètres' };
  const _bc = $('#breadcrumb'); if (_bc) _bc.innerHTML = 'Portail <span style="margin:0 6px">/</span> <b>' + (v === 'atelier' ? ((state.atelierCourant === '__LASER_OP__') ? 'Cintrage et soudure laser (opération)' : (state.atelierCourant || 'Mon atelier')) : (_lbl[v] || v)) + '</b>';
  renderAll(); window.scrollTo({ top: 0 });
}
function updateNavCounts() {
  const A = state.articles;
  const c = st => A.filter(a => (a.statut || computeStatut(a)) === st).length;
  const retards = A.filter(isLate).length;
  const set = (k, v) => { const el = document.querySelector('[data-count-for="' + k + '"]'); if (!el) return; el.textContent = v; el.classList.toggle('hidden', !v); };
  set('dashboard', retards); set('planif', c('Non planifié')); set('atelier', c('Planifié'));
  set('analyses', retards); set('anomalies', A.filter(a => (a.alertes || []).length).length);
  set('laser', A.filter(a => a.laser === 'Oui').length);
  (state.ateliers || []).forEach(at => { if (!isLaserAtelier(at)) set('atelier:' + at, A.filter(a => a.atelier === at).length); });
  const ab = $('#alertsCount');
  if (ab) { const n = retards + c('Bloqué'); ab.textContent = n; ab.classList.toggle('hidden', !n); }
}
function renderAll() {
  if (!state.profile) return;
  visibleViews();
  $('#profilBadge').textContent = state.profile.label || state.profile.role;
  const _roleLbl = state.profile.role === 'admin' ? 'Administrateur' : state.profile.role === 'atelier' ? 'Chef d’atelier' : 'Visiteur';
  const _pr = $('#profilRole'); if (_pr) _pr.textContent = _roleLbl;
  const _av = $('#profilAvatar');
  if (_av) _av.textContent = (state.profile.label || 'MMI').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'MMI';
  updateNavCounts();
  ({ portail: renderPortail, dashboard: renderDashboard, planif: renderPlanif, atelier: renderAtelier,
     recherche: renderSearch, analyses: renderAnalyses, anomalies: renderAnomalies, params: renderParams })[state.view]?.();
  observePhotos(document);
}
function buildSideAteliers() {
  const zone = $('#sideAteliers'); if (!zone) return;
  const role = state.profile ? state.profile.role : 'visiteur';
  const key = role + '|' + (state.profile && state.profile.atelier ? state.profile.atelier : '') + '|' + (state.ateliers || []).join('|');
  if (state._sideAtKey === key && zone.children.length) return;
  state._sideAtKey = key;
  const palette = ['#14607c', '#1d4ed8', '#b91c1c', '#0f766e', '#6d28d9', '#9a3412'];
  const ats = (state.ateliers || []).filter(at => !isLaserAtelier(at)).filter(at => role !== 'atelier' || (state.profile && state.profile.atelier === at));
  zone.innerHTML = ats.map((at, i) => '<button data-view="atelier" data-role="admin,atelier" data-atelier="' + esc(at) + '"><span class="nav-ico" style="color:' + palette[i % palette.length] + '">' + ico('factory') + '</span><span class="nav-label">' + esc(at) + '</span><span class="nav-count hidden" data-count-for="atelier:' + esc(at) + '"></span></button>').join('');
  $$('#sideAteliers button').forEach(b => b.onclick = () => { state.atelierCourant = b.dataset.atelier; state.atelierTab = 'todo'; state.pages.atelier = 1; const _s = $('#atelierSearch'); if (_s) _s.value = ''; showView('atelier'); });
}
function svcStats(list) {
  return { total: list.length, done: list.filter(a => ['Terminé', 'Sorti', 'Exporté'].includes(a.statut || computeStatut(a))).length, late: list.filter(isLate).length };
}
function svcCard(color, title, desc, stats, open, icon) {
  return '<article class="svc-card" style="border-top:4px solid ' + color + '"><div class="svc-head">' + (icon ? '<span class="svc-ico">' + ico(icon) + '</span>' : '') + '<h3>' + esc(title) + '</h3></div><div class="svc-body"><p>' + esc(desc) + '</p><div class="svc-stats">' +
    stats.map(st => '<div><b' + (st[2] ? ' class="bad"' : '') + '>' + st[0] + '</b><span>' + esc(st[1]) + '</span></div>').join('') +
    '</div><button type="button" class="svc-open" data-open="' + esc(open) + '">' + ico('arrow') + '<span>Ouvrir le service</span></button></div></article>';
}
function renderPortail() {
  const A = state.articles || [];
  const role = state.profile ? state.profile.role : 'visiteur';
  const hero = $('#portailHero'); if (!hero) return;
  const retards = A.filter(isLate).length;
  const bloques = A.filter(a => (a.statut || computeStatut(a)) === 'Bloqué').length;
  hero.innerHTML = '<h2>Un espace par service, une seule base de données</h2><p class="hero-sub">Chaque service ouvre son espace avec ses indicateurs, ses listes et ses alertes. Le laser est une opération transversale : tout article marqué « Oui » y apparaît aussi, en plus de son atelier.</p><div class="hero-chips"><span class="hchip">' + A.length + ' OF</span><span class="hchip bad">' + retards + ' en retard</span><span class="hchip">' + bloques + ' bloqués</span></div>';
  const palette = ['#14607c', '#1d4ed8', '#b91c1c', '#0f766e', '#6d28d9', '#9a3412'];
  const cards = [];
  const sDir = svcStats(A);
  cards.push(svcCard('#14607c', 'Direction', 'Vue globale : avancement, retards et blocages.', [[sDir.total, 'OF'], [sDir.done, 'Terminés'], [sDir.late, 'En retard', sDir.late > 0]], 'dashboard', 'chart'));
  if (role === 'admin') {
    const np = A.filter(a => (a.statut || computeStatut(a)) === 'Non planifié').length;
    cards.push(svcCard('#6d28d9', 'Planification', 'Affecter les articles aux ateliers et aux semaines, gérer l’opération laser Oui/Non.', [[np, 'Non planifiés'], [sDir.total, 'OF'], [sDir.late, 'En retard', sDir.late > 0]], 'planif', 'calendar'));
  }
  (state.ateliers || []).filter(at => !isLaserAtelier(at)).forEach((at, i) => {
    if (role === 'atelier' && state.profile.atelier !== at) return;
    const s = svcStats(A.filter(a => a.atelier === at));
    cards.push(svcCard(palette[i % palette.length], at, 'Suivi des travaux de cet atelier.', [[s.total, 'OF'], [s.done, 'Terminés'], [s.late, 'En retard', s.late > 0]], 'atelier:' + at, 'factory'));
  });
  if (role === 'admin') {
    const s = svcStats(A.filter(a => a.laser === 'Oui' || isLaserAtelier(a.atelier)));
    cards.push(svcCard('#334155', 'Cintrage et soudure laser', 'Opération transversale : articles marqués « Oui » et leurs semaines laser.', [[s.total, 'OF'], [s.done, 'Terminés'], [s.late, 'En retard', s.late > 0]], 'atelier:__LASER_OP__', 'zap'));
  }
  cards.push(svcCard('#64748b', 'Recherche', 'Retrouver un article par OF, BCI, article, couleur ou ouvrier.', [[sDir.total, 'OF'], [(state.ateliers || []).length, 'Ateliers'], [sDir.late, 'En retard', sDir.late > 0]], 'recherche', 'search'));
  if (role === 'admin') {
    cards.push(svcCard('#0f766e', 'Analyses', 'Charges, délais, blocages et activité par atelier et par ouvrier.', [[sDir.total, 'OF'], [sDir.done, 'Terminés'], [bloques, 'Bloqués', bloques > 0]], 'analyses', 'trending'));
    cards.push(svcCard('#b91c1c', 'Anomalies & photos', 'Photos manquantes, quantités vides, N°OF dupliqués et incohérences.', [[A.filter(a => (a.alertes || []).length).length, 'Anomalies'], [sDir.total, 'OF'], [retards, 'En retard', retards > 0]], 'anomalies', 'alert'));
    cards.push(svcCard('#334155', 'Paramètres', 'Ateliers, ouvriers (feuille OUVRIERS), codes d’accès et audit des N°OF.', [[(state.ateliers || []).length, 'Ateliers'], [sDir.total, 'OF'], [0, 'Codes en Sheet']], 'params', 'settings'));
  } else if (role === 'atelier') {
    
  }
  $('#svcGrid').innerHTML = cards.join('');
  $$('#svcGrid [data-open]').forEach(b => b.onclick = () => {
    const o = b.dataset.open;
    if (o.indexOf('atelier:') === 0) { state.atelierCourant = o.slice(8); state.atelierTab = 'todo'; state.pages.atelier = 1; const _s = $('#atelierSearch'); if (_s) _s.value = ''; showView('atelier'); }
    else showView(o);
  });
}
function barsHTML(entries, color) {
  const max = Math.max(1, ...entries.map(e => e[1]));
  return entries.map(([label, v, extra]) =>
    '<div class="bar-row"><span class="blabel" title="' + esc(label) + '">' + esc(label) + '</span><span class="btrack"><span class="bfill" style="width:' + Math.round(v / max * 100) + '%;' + (color ? 'background:' + color : '') + '"></span></span><span class="bval">' + esc(extra != null ? extra : v) + '</span></div>'
  ).join('') || '<p class="muted small">Aucune donnée</p>';
}
function countBy(list, keyFn) {
  const m = new Map();
  list.forEach(a => { const k = keyFn(a) || '(vide)'; m.set(k, (m.get(k) || 0) + 1); });
  return Array.from(m.entries()).sort((x, y) => y[1] - x[1]);
}
function qtyBy(list, keyFn) {
  const m = new Map();
  list.forEach(a => { const k = keyFn(a) || '(vide)'; m.set(k, (m.get(k) || 0) + (parseFloat(a.qte) || 0)); });
  return m;
}

/* ---------------- Tableau de bord ---------------- */
function renderDashboard() {
  const A = state.articles, today = todayISO();
  const c = st => A.filter(a => (a.statut || computeStatut(a)) === st).length;
  const retards = A.filter(isLate);
  const exportes = A.filter(a => a.dateExport);
  const otd = exportes.length ? exportes.filter(a => a.dateExport <= a.dateExigee).length / exportes.length * 100 : null;
  const retardsJ = exportes.map(a => daysBetween(a.dateExigee, a.dateExport)).filter(x => x != null && x > 0);
  const retardMoyen = retardsJ.length ? Math.round(retardsJ.reduce((x, y) => x + y, 0) / retardsJ.length) : null;
  const qDemandee = A.reduce((x, a) => x + (parseFloat(a.qte) || 0), 0);
  const qExportee = exportes.reduce((x, a) => x + (parseFloat(a.qte) || 0), 0);
  const tauxExport = qDemandee > 0 ? Math.round(qExportee / qDemandee * 100) : 0;
  const bciSet = new Set(A.map(a => a.bci).filter(Boolean));
  // Hero : taux global d'exportation (quantités) + chips
  const hero = $('#heroPanel');
  if (hero) hero.innerHTML =
    '<h2>Vue consolidée de la production</h2>' +
    '<p class="hero-sub">Vue d’ensemble de l’usine : statuts des articles, taux d’exportation, livraison à temps et articles à traiter en priorité. Les statuts et les taux sont calculés automatiquement, jamais saisis.</p>' +
    '<div class="hero-chips">' +
      '<span class="hchip"><b>' + A.length + '</b> articles</span>' +
      '<span class="hchip"><b>' + exportes.length + '</b> exportés</span>' +
      '<span class="hchip bad"><b>' + retards.length + '</b> en retard</span>' +
      '<span class="hchip"><b>' + c('Bloqué') + '</b> bloqués</span>' +
      '<span class="hchip"><b>' + isoWeekKey(new Date()) + '</b> · ' + fmtFR(today) + '</span>' +
    '</div>' +
    '<div class="gauge-wrap"><div>' +
      '<div class="gauge-lab">Taux global d’exportation (quantités)</div>' +
      '<div class="gauge-big">' + tauxExport + ' %</div>' +
      '<div class="gauge-stats">' +
        '<div><span>Quantité demandée</span><b>' + qDemandee + '</b></div>' +
        '<div><span>Quantité exportée</span><b>' + qExportee + '</b></div>' +
        '<div><span>Quantité restante</span><b>' + Math.max(0, qDemandee - qExportee) + '</b></div>' +
        '<div><span>Articles en retard</span><b>' + retards.length + '</b></div>' +
      '</div></div>' +
      '<div><div class="gauge-track"><div class="gauge-fill" style="width:' + tauxExport + '%"></div></div>' +
      '<div class="gauge-scale"><span>0</span><span>25</span><span>50</span><span>75</span><span>100 %</span></div>' +
      '<p style="color:#b9d4de;font-size:.8rem;margin:8px 0 0">Livraison à temps (OF exportés à l’heure) : <b style="color:#fff">' + (otd == null ? '—' : otd.toFixed(1) + ' %') + '</b> · Retard moyen : <b style="color:#fff">' + (retardMoyen == null ? '—' : retardMoyen + ' jours') + '</b></p>' +
    '</div></div>';
  // Bandeau KPI
  const strip = $('#kpiStrip');
  if (strip) {
    const cells = [
      ['', A.length, 'Articles chargés'], ['', bciSet.size, 'Affaires BCI'],
      ['info', c('Planifié'), 'Planifiés'], ['', c('En cours'), 'En cours'],
      ['bad', c('Bloqué'), 'Bloqués'], ['ok', c('Terminé') + c('Sorti'), 'Terminés + sortis'],
      ['info', exportes.length, 'Exportés'], ['bad', retards.length, 'En retard'],
      ['ok', otd == null ? '—' : otd.toFixed(0) + ' %', 'Livraison à temps']
    ];
    strip.innerHTML = cells.map(x => '<div class="kpi-cell ' + x[0] + '"><div class="kn">' + x[1] + '</div><div class="kl">' + x[2] + '</div></div>').join('');
  }
  // À traiter en priorité : échéances ≤ 7 jours puis retards les plus anciens
  const in7 = new Date(today + 'T12:00:00'); in7.setDate(in7.getDate() + 7);
  const soon = A.filter(a => !a.dateExport && a.dateExigee && a.dateExigee >= today && parseISO(a.dateExigee) <= in7)
    .sort((x, y) => (x.dateExigee || '').localeCompare(y.dateExigee || ''));
  const lateSorted = retards.slice().sort((x, y) => (x.dateExigee || '').localeCompare(y.dateExigee || ''));
  const priority = soon.concat(lateSorted.filter(a => !soon.includes(a))).slice(0, 8);
  const pl = $('#priorityList');
  if (pl) {
    pl.innerHTML = priority.map(a => {
      const late = isLate(a);
      const dEl = late ? fmtFR(a.dateExigee) + ' · ' + (daysBetween(a.dateExigee, today) || 0) + ' j de retard' : 'exigé le ' + fmtFR(a.dateExigee);
      const qf = parseFloat(a.qteFabriquee);
      return '<button class="prio-item" data-fiche="' + esc(a.id) + '">' + photoImgHTML(a, 'mini-photo') +
        '<span class="prio-main"><span class="prio-title">' + esc(a.article || '(sans désignation)') + '</span>' +
        '<span class="prio-sub" style="display:block">' + esc(a.bci || '—') + ' · OF ' + esc(a.of || '—') + ' · Qté ' + esc(a.qte) + (!isNaN(qf) ? ' · fabriquée ' + esc(a.qteFabriquee) : '') + ' · ' + esc(a.couleur || '') + ' · ' + esc(a.atelier || 'Non planifié') + '</span></span>' +
        '<span class="prio-right">' + statutBadge(a) + '<span class="prio-date' + (late ? ' late' : '') + '">' + dEl + '</span></span></button>';
    }).join('') || '<p class="muted small">Aucune priorité immédiate </p>';
    wireFicheButtons(pl);
  }
  // Répartition des statuts (barres horizontales type maquette)
  const rs = $('#repStatuts');
  if (rs) {
    const order = ['Exporté', 'Sorti', 'Terminé', 'En cours', 'Bloqué', 'Planifié', 'Non planifié'];
    rs.innerHTML = barsHTML(order.map(st => [st, c(st), c(st) + ' art.']).filter(e => e[1] > 0));
  }
  const qAt = qtyBy(A, a => a.atelier || 'Non planifié');
  $('#repAtelier').innerHTML = barsHTML(countBy(A, a => a.atelier || 'Non planifié').slice(0, 8).map(([k, v]) => [k, v, v + ' art. · ' + (qAt.get(k) || 0) + ' qté']));
  $('#repCouleur').innerHTML = barsHTML(countBy(A, a => a.couleur || '(vide)').slice(0, 8).map(([k, v]) => [k, v, v + ' art.']));
  $('#repBci').innerHTML = barsHTML(countBy(A, a => a.bci || '(vide)').slice(0, 8).map(([k, v]) => [k, v, v + ' art.']));
  const parMois = new Map();
  A.forEach(a => { const d = parseISO(a.dateExigee); if (d) { const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); parMois.set(k, (parMois.get(k) || 0) + 1); } });
  $('#repMois').innerHTML = barsHTML(Array.from(parMois.entries()).sort().map(([k, v]) => [k, v, v + ' art.']), '#0f766e');
  $('#nbSansTole').textContent = A.filter(a => normText(a.tole) === 'non').length + ' article(s)';
  $('#tauxOTD').textContent = otd == null ? '—' : otd.toFixed(1) + ' % (' + exportes.filter(a => a.dateExport <= a.dateExigee).length + '/' + exportes.length + ')';
  $('#retardMoyen').textContent = retardMoyen == null ? '—' : retardMoyen + ' jours';
  const tb = $('#tblRetards tbody');
  tb.innerHTML = retards.slice().sort((x, y) => (x.dateExigee || '').localeCompare(y.dateExigee || '')).slice(0, 50).map(a =>
    '<tr>' + '<td>' + photoImgHTML(a, 'mini-photo') + '</td><td class="of-cell">' + esc(a.of || '—') + '</td><td><a href="#" data-fiche="' + esc(a.id) + '">' + esc(a.article) + '</a></td><td>' + esc(a.bci) + '</td><td>' + esc(a.atelier || '—') + '</td><td>' + fmtFR(a.dateExigee) + '</td><td><b class="muted">' + (daysBetween(a.dateExigee, today) || 0) + ' j</b></td><td>' + statutBadge(a) + '</td></tr>'
  ).join('') || '<tr><td colspan="8" class="muted">Aucun retard </td></tr>';
  observePhotos($('#view-dashboard'));
}

/* ---------------- Planification (admin) ---------------- */
const LASER_ATELIER = 'Cintrage et soudure laser';
const LASER_STATUT_LIST = ['Pas commencé','En cours','En attente','Bloqué','Terminé','Sans objet'];
function isLaserAtelier(v) { return normText(v) === normText(LASER_ATELIER); }
function laserBadgeHTML(a) {
  return (a && a.laser === 'Oui') ? '<span class="badge laser">Laser · ' + esc(a.laserDebut || '—') + ' → ' + esc(a.laserFin || '—') + '</span>' : '';
}
function syncPlanLaserBox(prefill) {
  const box = $('#laserPlanBox'); if (!box) return;
  box.classList.remove('hidden');
  const oui = $('#planLaserSelect').value === 'Oui';
  $('#laserWeeksBox').classList.toggle('hidden', !oui);
  if (prefill && oui) {
    if (!$('#planLaserDebut').value) $('#planLaserDebut').value = $('#planSemDebut').value;
    if (!$('#planLaserFin').value) $('#planLaserFin').value = $('#planSemFin').value;
  }
}
function wirePlanLaser() {
  const pa = $('#planAtelier'), pl = $('#planLaserSelect');
  if (pa && !pa.dataset.laserWired) { pa.dataset.laserWired = '1'; pa.onchange = () => syncPlanLaserBox(true); }
  if (pl && !pl.dataset.laserWired) { pl.dataset.laserWired = '1'; pl.onchange = () => syncPlanLaserBox(true); }
  ['planSemDebut', 'planSemFin'].forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.dataset.laserWired) { el.dataset.laserWired = '1'; el.addEventListener('change', () => syncPlanLaserBox(false)); }
  });
  syncPlanLaserBox(false);
}
function planWarnings(list, fields) {
  const w = [];
  list.forEach(a => {
    if (normText(a.tole) === 'non') w.push('« ' + (a.article || a.id) + ' » est planifié SANS TÔLE (Présence de tôle = Non).');
    if (fields.semFin && a.dateExigee) {
      const finWeek = weekInputToStored(fields.semFin);
      if (finWeek > weekOfArticle({ dateExigee: a.dateExigee })) w.push('« ' + (a.article || a.id) + ' » : semaine de fin prévue ' + finWeek + ' APRÈS sa date exigée (' + fmtFR(a.dateExigee) + ').');
    }
    if (fields.laser === 'Oui' && fields.laserFin && a.dateExigee) {
      const lf = weekInputToStored(fields.laserFin);
      if (lf > weekOfArticle({ dateExigee: a.dateExigee })) w.push('« ' + (a.article || a.id) + ' » : soudure laser planifiée jusqu’en ' + lf + ', APRÈS sa date exigée (' + fmtFR(a.dateExigee) + ').');
    }
  });
  return w;
}
function renderPlanif() {
  if (state.profile.role !== 'admin') return;
  const sel = $('#planAtelier');
  sel.innerHTML = state.ateliers.map(a => '<option>' + esc(a) + '</option>').join('');
  wirePlanLaser();
  const q = normText($('#planSearch').value || '');
  const toleF = $('#planToleFilter').value;
  let list = state.articles.filter(a => !a.atelier && (a.statut === 'Non planifié' || a.statut === ''));
  if (q) list = list.filter(a => normText([a.article, a.bci, a.of, a.couleur].join(' ')).includes(q));
  if (toleF) list = list.filter(a => a.tole === toleF);
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE));
  state.pages.plan = Math.min(state.pages.plan, totalPages);
  const page = list.slice((state.pages.plan - 1) * PAGE, state.pages.plan * PAGE);
  $('#planList').innerHTML = '<p class="small muted">' + list.length + ' article(s) non planifié(s) · ' + state.planSelected.size + ' sélectionné(s) (la sélection survit au changement de page)</p>' +
    '<div class="tblwrap"><table class="tbl"><thead><tr><th style="width:36px"><input type="checkbox" id="planCheckAll" title="Tout cocher sur cette page"></th><th>Photo</th><th>ARTICLE</th><th>BCI</th><th>N°OF</th><th>Qté</th><th>Couleur</th><th>Date exigée</th><th>Tôle</th><th></th></tr></thead><tbody>' +
    page.map(a =>
      '<tr><td><input type="checkbox" class="planCheck" data-id="' + esc(a.id) + '" ' + (state.planSelected.has(a.id) ? 'checked' : '') + (a.id ? '' : ' disabled title="Sans N°OF : ligne exclue"') + ' aria-label="Sélectionner"></td>' +
      '<td>' + photoImgHTML(a, 'mini-photo') + '</td><td><b>' + esc(a.article) + '</b>' + laserBadgeHTML(a) + '</td><td>' + esc(a.bci) + '</td><td>' + esc(a.of) + '</td><td>' + esc(a.qte) + '</td><td>' + esc(a.couleur) + '</td><td>' + fmtFR(a.dateExigee) + '</td>' +
      '<td>' + (a.tole === 'Non' ? '<span class="badge tole-non">Non</span>' : a.tole === 'En cours' ? '<span class="badge tole-encours">En cours</span>' : esc(a.tole || '—')) + '</td>' +
      '<td><button class="btn" data-fiche="' + esc(a.id) + '">Fiche</button></td></tr>'
    ).join('') + (page.length ? '' : '<tr><td colspan="10" class="muted">Aucun article non planifié avec ces critères </td></tr>') + '</tbody></table></div>';
  $('#planPageInfo').textContent = 'Page ' + state.pages.plan + ' / ' + totalPages;
  $('#planSelCount').textContent = state.planSelected.size;
  $$('.planCheck').forEach(cb => cb.onchange = () => { cb.checked ? state.planSelected.add(cb.dataset.id) : state.planSelected.delete(cb.dataset.id); $('#planSelCount').textContent = state.planSelected.size; });
  const all = $('#planCheckAll');
  if (all) all.onchange = () => { page.forEach(a => all.checked ? state.planSelected.add(a.id) : state.planSelected.delete(a.id)); renderPlanif(); };
  renderPlanningGrid();
  observePhotos($('#view-planif'));
}
function weekKeyToDate(k) {
  const m = String(k || '').match(/(\d{4})-S(\d{1,2})/i); if (!m) return null;
  const y = +m[1], w = +m[2];
  const jan4 = new Date(y, 0, 4);
  const dow = (jan4.getDay() + 6) % 7;
  const mon = new Date(jan4); mon.setDate(jan4.getDate() - dow + (w - 1) * 7);
  return mon;
}
function weekOffsetFrom(k, refKey) {
  const a = weekKeyToDate(refKey), b = weekKeyToDate(k);
  return (a && b) ? Math.round((b - a) / (7 * 86400000)) : null;
}
function weekOfLaser(a) {
  const s = (a.laserDebut || '').match(/(\d{4})-S(\d{1,2})/i);
  if (s) return s[1] + '-S' + s[2].padStart(2, '0');
  return weekOfArticle(a);
}
function renderPlanningGrid() {
  const cur = isoWeekKey(new Date());
  const weeksSet = new Set([cur]);
  state.articles.forEach(a => {
    const w = weekOfArticle(a); if (w && a.atelier) weeksSet.add(w);
    if (a.laser === 'Oui') { const lw = weekOfLaser(a); if (lw) weeksSet.add(lw); }
  });
  let weeks = Array.from(weeksSet).sort().filter(w => { const o = weekOffsetFrom(w, cur); return o === null || o >= -2; });
  if (!weeks.includes(cur)) weeks.unshift(cur);
  weeks = weeks.slice(0, 14);
  const palette = ['#14607c', '#1d4ed8', '#b91c1c', '#0f766e', '#6d28d9', '#9a3412', '#0369a1'];
  const rowsAt = state.ateliers.filter(at => !isLaserAtelier(at));
  const blockHTML = (a, color) => '<button type="button" class="plan-block" style="background:' + color + '" data-fiche="' + esc(a.id) + '" title="' + esc((a.of ? 'OF ' + a.of + ' · ' : '') + (a.article || '') + ' · Qté ' + esc(a.qte) + ' · ' + fmtFR(a.dateExigee) + ' · ' + esc(a.statut || '')) + '">' + esc((a.of ? a.of + ' ' : '') + (a.article || '')) + '</button>';
  const cellHTML = (list, color) => {
    if (!list.length) return '<span class="muted">—</span>';
    const qty = list.reduce((s2, a) => s2 + (parseFloat(a.qte) || 0), 0);
    const late = list.filter(isLate).length;
    return list.map(a => blockHTML(a, color)).join('') + '<div class="plan-charge">' + list.length + ' art. · ' + qty + ' qté' + (late ? ' · <span class="wk-late">' + late + '</span>' : '') + '</div>';
  };
  let html = '<table class="plan plan-weeks"><thead><tr><th class="plan-at-head">Atelier</th>' + weeks.map(w => {
    const off = weekOffsetFrom(w, cur);
    const rel = off === 0 ? 'Semaine +0 · actuelle' : off > 0 ? 'Semaine +' + off : 'Semaine ' + off;
    return '<th' + (off === 0 ? ' class="plan-cur-week"' : '') + '>' + esc(rel) + '<br><small>' + esc(w) + '</small></th>';
  }).join('') + '</tr></thead><tbody>';
  rowsAt.forEach((at, i) => {
    html += '<tr><th class="plan-at-name">' + esc(at) + '</th>';
    weeks.forEach(w => {
      const cell = state.articles.filter(a => a.atelier === at && weekOfArticle(a) === w);
      html += '<td data-week="' + esc(w) + '" data-atelier="' + esc(at) + '">' + cellHTML(cell, palette[i % palette.length]) + '</td>';
    });
    html += '</tr>';
  });
  html += '<tr data-row="Cintrage"><th class="plan-at-name">Cintrage</th>' + weeks.map(w => '<td>' + cellHTML(state.articles.filter(a => a.cintrage === 'Oui' && opWeek(a, a.cintrageDebut) === w), '#475569') + '</td>').join('') + '</tr>';
  html += '<tr class="plan-laser-row"><th class="plan-at-name plan-laser-head">Soudure laser</th>';
  weeks.forEach(w => {
    const cell = state.articles.filter(a => (a.laser === 'Oui' && weekOfLaser(a) === w) || (isLaserAtelier(a.atelier) && weekOfArticle(a) === w));
    html += '<td data-week="' + esc(w) + '" data-atelier="__LASER__">' + cellHTML(cell, '#334155') + '</td>';
  });
  html += '</tr></tbody></table>';
  $('#planningGrid').innerHTML = html;
  filterGrid();
  $$('#planningGrid td[data-week]').forEach(td => td.onclick = () => {
    state.planCell = { week: td.dataset.week, atelier: td.dataset.atelier };
    renderPlanCell();
  });
  if (state.planCell) renderPlanCell();
}
function renderPlanCell() {
  const { week, atelier } = state.planCell;
  const isLaserRow = atelier === '__LASER__';
  const list = isLaserRow
    ? state.articles.filter(a => (a.laser === 'Oui' && weekOfLaser(a) === week) || (isLaserAtelier(a.atelier) && weekOfArticle(a) === week))
    : state.articles.filter(a => a.atelier === atelier && weekOfArticle(a) === week);
  $('#planCellList').innerHTML = '<h4 style="margin:6px 0">Semaine ' + esc(week) + ' — ' + esc(isLaserRow ? 'Opération Cintrage et soudure laser' : atelier) + ' (' + list.length + ')</h4>' +
    (list.length ? '<div class="tblwrap" style="max-height:300px"><table class="tbl"><thead><tr><th>Photo</th><th>ARTICLE</th><th>BCI</th><th>N°OF</th><th>Qté</th><th>Date exigée</th><th>Statut</th><th></th></tr></thead><tbody>' +
      list.map(a => '<tr><td>' + photoImgHTML(a, 'mini-photo') + '</td><td>' + esc(a.article) + laserBadgeHTML(a) + (isLaserRow && a.atelier ? ' <span class="small muted">(' + esc(a.atelier) + ')</span>' : '') + '</td><td>' + esc(a.bci) + '</td><td>' + esc(a.of) + '</td><td>' + esc(a.qte) + '</td><td>' + fmtFR(a.dateExigee) + '</td><td>' + statutBadge(a) + '</td><td><button class="btn" data-fiche="' + esc(a.id) + '">Fiche / déplacer</button></td></tr>').join('') +
      '</tbody></table></div>' : '<p class="muted small">Cellule vide.</p>');
  observePhotos($('#planCellList'));
}
async function assignSelected() {
  const ids = Array.from(state.planSelected).filter(Boolean);
  if (!ids.length) { toast('Sélectionnez au moins un article (avec N°OF) à affecter.', 'err', 5000); return; }
  const fields = { 'Atelier': $('#planAtelier').value, 'Semaine début prévue': weekInputToStored($('#planSemDebut').value), 'Semaine fin prévue': weekInputToStored($('#planSemFin').value), 'Priorité': $('#planPriorite').value };
  {
    const loui = $('#planLaserSelect') ? $('#planLaserSelect').value : 'Non';
    fields['Soudure laser'] = loui;
    if (loui === 'Oui') {
      fields['Semaine début laser'] = weekInputToStored(($('#planLaserDebut') || {}).value || $('#planSemDebut').value);
      fields['Semaine fin laser'] = weekInputToStored(($('#planLaserFin') || {}).value || $('#planSemFin').value);
    } else { fields['Semaine début laser'] = ''; fields['Semaine fin laser'] = ''; fields['Statut laser'] = 'Sans objet'; }
  }
  { const c = $('#planCintrage').value === 'Oui';
    fields['Cintrage'] = c ? 'Oui' : 'Non';
    fields['Semaine début cintrage'] = c ? weekInputToStored($('#planCinDebut').value || $('#planSemDebut').value) : '';
    fields['Semaine fin cintrage'] = c ? weekInputToStored($('#planCinFin').value || $('#planSemFin').value) : ''; }
  const list = state.articles.filter(a => ids.includes(a.id));
  const warns = planWarnings(list, { semFin: $('#planSemFin').value, laser: fields['Soudure laser'], laserFin: ($('#planLaserFin') || {}).value });
  const doAssign = async () => {
    try {
      const r = await apiCall('bulkAssign', { ids, fields });
      if (!r.ok) throw new Error(r.error);
      list.forEach(a => applyFieldsLocal(a, fields));
      state.planSelected.clear();
      toast('✓ ' + (r.count != null ? r.count : ids.length) + ' article(s) affecté(s) à ' + fields['Atelier'], 'ok');
      renderAll();
    } catch (e) { enqueue('bulkAssign', { ids, fields }, 'Affectation ×' + ids.length); toast('Réseau : affectation mise en attente d\'envoi.', 'err'); renderAll(); }
  };
  if (warns.length) openConfirm('Alertes de planification', warns.map(w => '<p>• ' + esc(w) + '</p>').join('') + '<p><b>Affecter quand même ?</b></p>', 'Affecter quand même', doAssign);
  else doAssign();
}

/* ---------------- Atelier (chef) : cartes + gros boutons ---------------- */
function atelierTabOf(a) {
  const st = a.statut || computeStatut(a);
  if (st === 'Bloqué') return 'bloques';
  if (st === 'Terminé' || st === 'Sorti' || st === 'Exporté') return 'termines';
  if (st === 'En cours') return 'encours';
  if (st === 'Planifié') return 'todo';
  return 'todo';
}
function workersForAtelier(atelier, kind) {
  const out = [];
  const det = state.workersDetail && state.workersDetail[kind === 'soudeurs' ? 'soudeurs' : 'assembleurs'];
  const mine = (det && det[atelier] && det[atelier].length) ? det[atelier] : ((state.workers && state.workers[atelier]) || []);
  out.push(...mine.map(n => ({ name: n, groupe: atelier })));
  state.ateliers.forEach(at => { if (at !== atelier) out.push({ name: at, groupe: 'Intervenant (autre atelier)' }); });
  out.push({ name: 'TOLE', groupe: 'Intervenant' }, { name: 'LASER', groupe: 'Intervenant' });
  return out;
}
function chipsHTML(article, field, atelier) {
  const selected = new Set(splitNames(article[field]).map(x => normText(x)));
  const list = workersForAtelier(atelier, field);
  return '<select multiple class="js-workers" data-field="' + field + '" size="5" aria-label="Choisir les ' + (field === 'soudeurs' ? 'soudeurs' : 'assembleurs') + ' dans la liste">' +
    list.map(w => '<option value="' + esc(w.name) + '" title="' + esc(w.groupe) + '" ' + (selected.has(normText(w.name)) ? 'selected' : '') + '>' + esc(w.name) + (w.groupe && normText(w.groupe) !== normText(atelier) ? ' — ' + esc(w.groupe) : '') + '</option>').join('') + '</select>';
}
function renderAtelier() {
  const role = state.profile.role;
  if (role === 'visiteur') return;
  if (!state.atelierCourant) state.atelierCourant = role === 'atelier' ? state.profile.atelier : state.ateliers[0];
  if (role === 'atelier') { state.atelierCourant = state.profile.atelier; const _z = $('#atelierSwitchZone'); if (_z) _z.innerHTML = ''; } // v7.4 : chef = son atelier uniquement, aucun sélecteur laser
  $('#atelierTitle').textContent = (state.atelierCourant === '__LASER_OP__' ? 'Cintrage et soudure laser (opération)' : '' + state.atelierCourant) + (role === 'admin' ? ' (vue administr.)' : '');
  let switcher = '';
  if (role === 'admin') {
    switcher = '<div class="rowflex" style="margin-bottom:10px"><div><label class="f">Atelier affiché</label><select id="atelierSwitch">' +
      state.ateliers.map(a => '<option ' + (a === state.atelierCourant ? 'selected' : '') + '>' + esc(a) + '</option>').join('') + '<option value="__LASER_OP__" ' + (state.atelierCourant === '__LASER_OP__' ? 'selected' : '') + '>Cintrage et soudure laser (opération)</option>' + '</select></div></div>';
    const zone = $('#atelierSwitchZone'); if (zone) zone.innerHTML = switcher;
    const sw = $('#atelierSwitch'); if (sw) sw.onchange = () => { state.atelierCourant = sw.value; state.atelierTab = 'todo'; state.pages.atelier = 1; const _s = $('#atelierSearch'); if (_s) _s.value = ''; renderAtelier(); };
  }
  let mine = state.atelierCourant === '__LASER_OP__'
    ? state.articles.filter(a => a.laser === 'Oui' || isLaserAtelier(a.atelier))
    : state.articles.filter(a => a.atelier === state.atelierCourant);
  const counts = { todo: 0, encours: 0, bloques: 0, termines: 0 };
  mine.forEach(a => counts[atelierTabOf(a)]++);
  $$('#atelierTabs .cnt').forEach(el => el.textContent = counts[el.dataset.c] || 0);
  $$('#atelierTabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === state.atelierTab));
  const q = normText($('#atelierSearch') ? $('#atelierSearch').value || '' : '');
  const qTokens = q.split(/\s+/).filter(Boolean); // v7.4 : recherche par mots (comme la Recherche globale)
  let list = mine.filter(a => atelierTabOf(a) === state.atelierTab);
  if (qTokens.length) list = list.filter(a => { const hay = normText([a.article, a.bci, a.of, a.couleur, a.assembleurs, a.soudeurs, a.statut, a.tole, a.priorite, a.remarques].join(' ')); return qTokens.every(t => hay.includes(t)); });
  const prioRank = p => ({ 'Urgente': 0, 'Haute': 1, 'Normale': 2, 'Basse': 3 }[p] ?? 2);
  const sort = ($('#atelierSort') || {}).value || 'exigee';
  list.sort((x, y) => sort === 'prio' ? prioRank(x.priorite) - prioRank(y.priorite) : sort === 'article' ? normText(x.article).localeCompare(normText(y.article)) : (x.dateExigee || '9999').localeCompare(y.dateExigee || '9999'));
  const pageSize = state.atelierView === 'list' ? 25 : PAGE_CARDS;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  state.pages.atelier = Math.min(state.pages.atelier, totalPages);
  const page = list.slice((state.pages.atelier - 1) * pageSize, state.pages.atelier * pageSize);
  $('#atelierPageInfo').textContent = 'Page ' + state.pages.atelier + ' / ' + totalPages + ' · ' + list.length + ' article(s)';
  const gridBtn = $('#viewGridBtn'), listBtn = $('#viewListBtn');
  if (gridBtn) { gridBtn.classList.toggle('active', state.atelierView !== 'list'); gridBtn.onclick = () => { state.atelierView = 'grid'; try { localStorage.setItem('mmiAtelierView2', 'grid'); } catch (e) {} state.pages.atelier = 1; renderAtelier(); }; }
  if (listBtn) { listBtn.classList.toggle('active', state.atelierView === 'list'); listBtn.onclick = () => { state.atelierView = 'list'; try { localStorage.setItem('mmiAtelierView2', 'list'); } catch (e) {} state.pages.atelier = 1; renderAtelier(); }; }
  const cont = $('#atelierCards');
  cont.className = state.atelierView === 'list' ? 'atelier-table-mode' : 'cards grid-mode';
  if (state.atelierView === 'list') {
    cont.innerHTML = page.length
      ? '<div class="tblwrap atelier-tblwrap"><table class="tbl atelier-tbl"><thead><tr><th>Photo</th><th>N°OF</th><th>ARTICLE</th><th>BCI</th><th>Qté</th><th>Couleur</th><th>Date exigée</th><th>Tôle</th><th>Statut</th><th>Soudure</th><th>Nom des assembleurs</th><th>Nom des soudeurs</th><th>Dressage</th><th>Qté fab.</th><th>Remarques</th><th>Actions</th></tr></thead><tbody>' + page.map(atelierRowHTML).join('') + '</tbody></table></div>'
      : '<div class="panel muted">Aucun article dans cet onglet pour le moment.</div>';
  } else {
    cont.innerHTML = page.map(atelierCardHTML).join('') || '<div class="panel muted">Aucun article dans cet onglet pour le moment.</div>';
  }
  wireAtelierCards();
  wireFicheButtons($('#atelierCards'));
  observePhotos($('#atelierCards'));
}
const OPS = [
  { t: 'Cintrage', f: ['Cintrage', 'Semaine début cintrage', 'Semaine fin cintrage', 'Statut cintrage'], k: ['cintrage', 'cintrageDebut', 'cintrageFin', 'cintrageStatut'] },
  { t: 'Soudure laser', f: ['Soudure laser', 'Semaine début laser', 'Semaine fin laser', 'Statut laser'], k: ['laser', 'laserDebut', 'laserFin', 'laserStatut'] }
];
function laserCardBlockHTML(a) {
  if (state.profile && state.profile.role === 'atelier') return ''; // v7.4 : blocs cintrage/laser masqués pour les chefs d'atelier
  const admin = state.profile && state.profile.role === 'admin';
  return OPS.map((o, i) => {
    const [on, d, f, st] = o.k.map(k => a[k] || ''), oui = on === 'Oui';
    const head = '<div class="laser-box"><div class="laser-title">' + o.t + '</div>';
    if (!admin) return head + '<b>' + (oui ? 'OUI' : 'NON') + '</b>' + (oui ? ' · semaines ' + esc(d || '—') + ' → ' + esc(f || '—') + ' · ' + esc(st || 'Pas commencé') : '') + '</div>';
    return head + '<div class="rowflex"><select data-op="' + i + '" data-j="0" aria-label="' + o.t + '"><option value="Non">NON</option><option value="Oui"' + (oui ? ' selected' : '') + '>OUI</option></select>' +
      '<input type="week" data-op="' + i + '" data-j="1" aria-label="Semaine début" value="' + esc(storedWeekToInput(d)) + '"><input type="week" data-op="' + i + '" data-j="2" aria-label="Semaine fin" value="' + esc(storedWeekToInput(f)) + '">' +
      '<select data-op="' + i + '" data-j="3" aria-label="Statut">' + LASER_STATUT_LIST.map(x => '<option' + (st === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div></div>';
  }).join('');
}
function atelierEditFieldsHTML(a) {
  return laserCardBlockHTML(a) +
    '<label class="f">Soudure</label><select class="js-soudure">' + SOUDURE_LIST.map(s => '<option ' + (a.soudure === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select>' +
    '<label class="f">Dressage</label><select class="js-dressage">' + DRESSAGE_LIST.map(s => '<option ' + (a.dressage === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select>' +
    '<label class="f">Assembleurs — choisir dans la liste (feuille OUVRIERS)</label>' + chipsHTML(a, 'assembleurs', state.atelierCourant) +
    '<label class="f">Soudeurs — choisir dans la liste (feuille OUVRIERS)</label>' + chipsHTML(a, 'soudeurs', state.atelierCourant) +
    '<label class="f">Quantité fabriquée</label><input type="number" class="js-qtefab" min="0" step="1" value="' + esc(a.qteFabriquee != null && a.qteFabriquee !== '' ? a.qteFabriquee : '') + '" placeholder="Sortie partielle possible">' +
    '<label class="f">Remarques</label><textarea class="js-remarques" placeholder="Remarques de l&#39;atelier…">' + esc(a.remarques || '') + '</textarea>' +
    (a.dateDebut || a.dateFin || a.dateSortie ? '<p class="small muted">Début : ' + fmtFR(a.dateDebut) + ' · Fin : ' + fmtFR(a.dateFin) + ' · Sortie : ' + fmtFR(a.dateSortie) + '</p>' : '') +
    '<div class="actions">' +
      '<button class="btn ok big js-start">' + ico('play') + '<span>Démarrer</span></button>' +
      '<button class="btn warn big js-block">Bloquer</button>' +
      '<button class="btn primary big js-finish">Terminer</button>' +
      '<button class="btn big js-out">Sortie atelier</button>' +
      '<button class="btn big js-save full primary">Enregistrer la saisie</button>' +
    '</div>';
}

function atelierRowHTML(a) {
  // v7.4 : ligne de tableau compacte façon « Recherche » — petite photo, N°OF d'abord,
  // saisie directe dans le tableau (soudure / assembleurs / soudeurs / dressage, comme la feuille DONNE).
  const stCls = v => v === 'Terminé' ? ' st-ok' : (v === 'Bloqué' ? ' st-bad' : (v === 'En cours' ? ' st-warn' : ''));
  const selSoudure = '<select class="js-soudure' + stCls(a.soudure) + '" aria-label="Soudure">' + SOUDURE_LIST.map(s => '<option ' + (a.soudure === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select>';
  const selDressage = '<select class="js-dressage' + stCls(a.dressage) + '" aria-label="Dressage">' + DRESSAGE_LIST.map(s => '<option ' + (a.dressage === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select>';
  const alerts = alertChips(a);
  return '<tr class="acard" data-card="' + esc(a.id) + '">' +
    '<td>' + photoImgHTML(a, 'mini-photo') + '</td>' +
    '<td class="of-cell">' + esc(a.of || '—') + '</td>' +
    '<td><a href="#" data-fiche="' + esc(a.id) + '"><b>' + esc(a.article || '(article sans désignation)') + '</b></a>' + (alerts ? '<br>' + alerts : '') + laserBadgeHTML(a) + '</td>' +
    '<td>' + esc(a.bci || '—') + '</td>' +
    '<td>' + esc(a.qte) + '</td>' +
    '<td>' + esc(a.couleur || '—') + '</td>' +
    '<td class="nowrap">' + fmtFR(a.dateExigee) + '</td>' +
    '<td>' + (normText(a.tole) === 'non' ? '<span class="badge tole-non">Non</span>' : esc(a.tole || '—')) + '</td>' +
    '<td>' + statutBadge(a) + '</td>' +
    '<td>' + selSoudure + '</td>' +
    '<td>' + chipsHTML(a, 'assembleurs', a.atelier || '') + '</td>' +
    '<td>' + chipsHTML(a, 'soudeurs', a.atelier || '') + '</td>' +
    '<td>' + selDressage + '</td>' +
    '<td><input type="number" class="js-qtefab qtefab-in" min="0" step="1" value="' + esc(a.qteFabriquee != null && a.qteFabriquee !== '' ? a.qteFabriquee : '') + '" placeholder="—" aria-label="Quantité fabriquée"></td>' +
    '<td><input type="text" class="js-remarques remarque-in" value="' + esc(a.remarques || '') + '" placeholder="Remarques…" aria-label="Remarques"></td>' +
    '<td><div class="atelier-actions">' +
      '<button type="button" class="btn sm ok js-start">' + ico('play') + '<span>Démarrer</span></button>' +
      '<button type="button" class="btn sm warn js-block">Bloquer</button>' +
      '<button type="button" class="btn sm js-finish">Terminer</button>' +
      '<button type="button" class="btn sm js-out">Sortie</button>' +
      '<button type="button" class="btn sm primary js-save">Enregistrer</button>' +
      '<button type="button" class="btn sm" data-fiche="' + esc(a.id) + '">Fiche</button>' +
    '</div></td></tr>';
}

function atelierCardHTML(a) {
  const q = parseFloat(a.qte), qf = parseFloat(a.qteFabriquee);
  const pct = (!isNaN(q) && q > 0 && !isNaN(qf)) ? Math.min(100, Math.round(qf / q * 100)) : 0;
  const fid = a.photoFileId || extractFileId(a.photoUrl);
  const photoBlock = fid || a.photoUrl
    ? '<img class="js-photo" data-sz="520" data-fid="' + esc(fid) + '" data-url="' + esc(a.photoUrl || '') + '" data-aid="' + esc(a.id) + '" data-label="' + esc(a.article) + '" alt="Photo ' + esc(a.article) + '">'
    : '<div class="ph-empty"><br><b>Sans photo</b><br><span class="small">Perspective absente dans DONNE</span></div>';
  return '<article class="acard" data-card="' + esc(a.id) + '">' +
    '<div class="ph">' + photoBlock + '<div class="badges">' + statutBadge(a) +
      (normText(a.tole) === 'non' ? '<span class="badge tole-non">Sans tôle</span>' : '') + '</div></div>' +
    '<div class="body"><h4>' + esc(a.article || '(article sans désignation)') + '</h4>' +
    alertChips(a) +
    '<dl class="kv"><dt>BCI</dt><dd>' + esc(a.bci) + '</dd><dt>N°OF</dt><dd>' + esc(a.of || '—') + '</dd>' +
    '<dt>Quantité</dt><dd>' + esc(a.qte) + (a.qteFabriquee !== '' && a.qteFabriquee != null ? ' · fabriquée : ' + esc(a.qteFabriquee) : '') + '</dd>' +
    '<dt>Couleur</dt><dd>' + esc(a.couleur || '—') + '</dd><dt>Date exigée</dt><dd>' + fmtFR(a.dateExigee) + '</dd>' +
    '<dt>Semaines prévues</dt><dd>' + esc(a.semDebut || '—') + ' → ' + esc(a.semFin || '—') + '</dd>' +
    '<dt>Tôle</dt><dd>' + esc(a.tole || '—') + '</dd><dt>Priorité</dt><dd>' + esc(a.priorite || '—') + '</dd>' + (a.laser ? '<dt>Soudure laser</dt><dd>' + esc(a.laser) + (a.laser === 'Oui' ? ' · ' + esc(a.laserDebut || '—') + ' → ' + esc(a.laserFin || '—') + (a.laserStatut ? ' · ' + esc(a.laserStatut) : '') : '') + '</dd>' : '') + '</dl>' +
    (pct ? '<div class="progress"><i style="width:' + pct + '%"></i></div><div class="small muted">' + pct + ' % fabriqué</div>' : '') +
    laserCardBlockHTML(a) +
    '<label class="f">Soudure</label><select class="js-soudure">' + SOUDURE_LIST.map(s => '<option ' + (a.soudure === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select>' +
    '<label class="f">Dressage</label><select class="js-dressage">' + DRESSAGE_LIST.map(s => '<option ' + (a.dressage === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select>' +
    '<label class="f">Assembleurs — liste déroulante (feuille OUVRIERS)</label>' + chipsHTML(a, 'assembleurs', state.atelierCourant) +
    '<label class="f">Soudeurs — liste déroulante (feuille OUVRIERS)</label>' + chipsHTML(a, 'soudeurs', state.atelierCourant) +
    '<label class="f">Quantité fabriquée</label><input type="number" class="js-qtefab" min="0" step="1" value="' + esc(a.qteFabriquee != null && a.qteFabriquee !== '' ? a.qteFabriquee : '') + '" placeholder="Sortie partielle possible">' +
    '<label class="f">Remarques</label><textarea class="js-remarques" placeholder="Remarques de l&#39;atelier…">' + esc(a.remarques || '') + '</textarea>' +
    (a.dateDebut || a.dateFin || a.dateSortie ? '<p class="small muted">Début : ' + fmtFR(a.dateDebut) + ' · Fin : ' + fmtFR(a.dateFin) + ' · Sortie : ' + fmtFR(a.dateSortie) + '</p>' : '') +
    '<div class="actions">' +
      '<button class="btn ok big js-start">' + ico('play') + '<span>Démarrer</span></button>' +
      '<button class="btn warn big js-block">Bloquer</button>' +
      '<button class="btn primary big js-finish">Terminer</button>' +
      '<button class="btn big js-out">Sortie atelier</button>' +
      '<button class="btn big js-save full primary">Enregistrer la saisie</button>' +
    '</div></div></article>';
}
function readCardFields(card) {
  const names = field => { const sel = card.querySelector('select.js-workers[data-field="' + field + '"]'); if (sel) return Array.from(sel.selectedOptions).map(o => o.value).join(', '); return Array.from(card.querySelectorAll('.chips[data-field="' + field + '"] .chip.on')).map(c => c.dataset.name).join(', '); };
  const f = {
    'Soudure': card.querySelector('.js-soudure').value,
    'Dressage': card.querySelector('.js-dressage').value,
    'Assembleurs': names('assembleurs'), 'Soudeurs': names('soudeurs'),
    'Qté fabriquée': card.querySelector('.js-qtefab').value === '' ? '' : Number(card.querySelector('.js-qtefab').value),
    'Remarques': card.querySelector('.js-remarques').value.trim()
  };
  card.querySelectorAll('[data-op]').forEach(el => {
    const o = OPS[el.dataset.op], j = +el.dataset.j;
    f[o.f[j]] = (j === 1 || j === 2) ? weekInputToStored(el.value) : el.value;
  });
  return f;
}
async function saveArticle(id, fields, label, motif) {
  if (!id) { toast('N°OF manquant pour cet article.', 'err', 6000); return false; }
  const a = state.articles.find(x => x.id === id); if (!a) return false;
  applyFieldsLocal(a, fields); // mise à jour locale immédiate (optimiste)
  try {
    const r = await apiCall('update', { id, fields, actionLabel: label, motif: motif || '' });
    if (!r.ok) throw new Error(r.error);
    if (r.article) { const i = state.articles.findIndex(x => x.id === id); state.articles[i] = r.article; }
    toast('✓ Enregistré', 'ok', 2200);
    return true;
  } catch (e) {
    enqueue('update', { id, fields, actionLabel: label, motif: motif || '' }, label + ' — ' + (a.article || id));
    toast('Hors réseau : saisie conservée, envoi différé.', 'err', 4200);
    return false;
  }
}
function wireAtelierCards() {
  $$('#atelierCards .acard').forEach(card => {
    const id = card.dataset.card;
    card.querySelectorAll('.js-soudure,.js-dressage').forEach(sel => { const paint = () => { sel.classList.remove('st-ok','st-warn','st-bad'); if (sel.value === 'Terminé') sel.classList.add('st-ok'); else if (sel.value === 'Bloqué') sel.classList.add('st-bad'); else if (sel.value === 'En cours') sel.classList.add('st-warn'); }; paint(); sel.onchange = paint; });
    card.querySelectorAll('.js-chip').forEach(ch => ch.onclick = () => ch.classList.toggle('on'));
    const ph = card.querySelector('img.js-photo'); if (ph) ph.onclick = () => { const a = state.articles.find(x => x.id === id); if (a) openLightbox(a); };
    card.querySelector('.js-save').onclick = async () => {
      const y = window.scrollY;
      const ok = await saveArticle(id, readCardFields(card), 'Saisie atelier');
      renderAtelierPreserveScroll(y);
    };
    card.querySelector('.js-start').onclick = async () => {
      const f = readCardFields(card);
      f['Date début réelle'] = todayISO();
      if (!f['Soudure'] || f['Soudure'] === 'Pas commencé') f['Soudure'] = 'En cours';
      await saveArticle(id, f, 'Démarrage');
      state.atelierTab = 'encours'; state.pages.atelier = 1;
      renderAtelierPreserveScroll(window.scrollY);
    };
    card.querySelector('.js-finish').onclick = async () => {
      const f = readCardFields(card);
      const a = state.articles.find(x => x.id === id);
      f['Date fin réelle'] = todayISO(); f['Fabrication terminée'] = 'Oui';
      if (f['Qté fabriquée'] === '' && a && a.qte) f['Qté fabriquée'] = Number(a.qte);
      await saveArticle(id, f, 'Fabrication terminée');
      state.atelierTab = 'termines'; state.pages.atelier = 1;
      renderAtelierPreserveScroll(window.scrollY);
    };
    card.querySelector('.js-out').onclick = async () => {
      const a = state.articles.find(x => x.id === id);
      const go = async () => {
        const f = readCardFields(card); f['Date de sortie atelier'] = todayISO();
        await saveArticle(id, f, 'Sortie atelier');
        state.atelierTab = 'termines'; state.pages.atelier = 1;
        renderAtelierPreserveScroll(window.scrollY);
      };
      if (a && a.fabTerminee !== 'Oui' && !a.dateFin) openConfirm('Sortie atelier', '<p>Cet article n\'est pas marqué « Fabrication terminée ». Enregistrer quand même la sortie ?</p>', 'Enregistrer la sortie', go);
      else go();
    };
    card.querySelector('.js-block').onclick = () => {
      openModal('<div class="mhead"><h2>Bloquer l\'article</h2><button class="btn" data-close aria-label="Fermer">' + ico('x') + '</button></div>' +
        '<p class="muted small">Motif <b>obligatoire</b> (contrôlé aussi côté serveur). Il sera ajouté aux remarques et à l\'historique.</p>' +
        '<label class="f">Bloquer</label><select id="blockWhat"><option value="Soudure">Soudure</option><option value="Dressage">Dressage</option><option value="Les deux">Soudure + Dressage</option></select>' +
        '<label class="f">Motif du blocage</label><textarea id="blockMotif" placeholder="Ex. manque de tôle, panne machine, pièce en attente…"></textarea>' +
        '<button class="btn warn big" id="blockConfirm" style="width:100%;margin-top:12px">Confirmer le blocage</button>');
      $('#blockConfirm').onclick = async () => {
        const motif = $('#blockMotif').value.trim();
        if (!motif) { toast('Motif obligatoire.', 'err'); return; }
        const what = $('#blockWhat').value;
        const f = readCardFields(card);
        if (what === 'Soudure' || what === 'Les deux') f['Soudure'] = 'Bloqué';
        if (what === 'Dressage' || what === 'Les deux') f['Dressage'] = 'Bloqué';
        closeModal();
        await saveArticle(id, f, 'Blocage', motif);
        state.atelierTab = 'bloques'; state.pages.atelier = 1;
        renderAtelierPreserveScroll(window.scrollY);
      };
    };
  });
}
function renderAtelierPreserveScroll(y) { renderAtelier(); requestAnimationFrame(() => window.scrollTo(0, y)); }

/* ---------------- Recherche ---------------- */
function buildFilterOptions() {
  const fill = (sel, values, allLabel) => {
    const el = $(sel); if (!el) return;
    const cur = el.value;
    el.innerHTML = '<option value="">' + allLabel + '</option>' + values.map(v => '<option ' + (v === cur ? 'selected' : '') + '>' + esc(v) + '</option>').join('');
  };
  fill('#fAtelier', state.ateliers, 'Atelier : tous');
  fill('#fCouleur', Array.from(new Set(state.articles.map(a => a.couleur).filter(Boolean))).sort(), 'Couleur : toutes');
  fill('#fSemaine', Array.from(new Set(state.articles.map(a => (a.semDebut || '').match(/\d{4}-S\d{2}/)?.[0]).filter(Boolean))).sort(), 'Semaine prévue : toutes');
}
function filteredSearch() {
  const q = normText($('#searchQ').value || '');
  const tokens = q.split(/\s+/).filter(Boolean);
  const fAt = $('#fAtelier').value, fSt = $('#fStatut').value, fTo = $('#fTole').value,
        fCo = $('#fCouleur').value, fSe = $('#fSemaine').value,
        d1 = $('#fDateDebut').value, d2 = $('#fDateFin').value, onlyLate = $('#fRetard').checked;
  return state.articles.filter(a => {
    if (fAt && a.atelier !== fAt) return false;
    if (fSt && (a.statut || computeStatut(a)) !== fSt) return false;
    if (fTo && a.tole !== fTo) return false;
    if (fCo && a.couleur !== fCo) return false;
    if (fSe && !(a.semDebut || '').includes(fSe) && weekOfArticle(a) !== fSe) return false;
    if (d1 && (!a.dateExigee || a.dateExigee < d1)) return false;
    if (d2 && (!a.dateExigee || a.dateExigee > d2)) return false;
    if (onlyLate && !isLate(a)) return false;
    if (tokens.length) {
      const hay = normText([a.article, a.bci, a.of, a.couleur, a.atelier, a.assembleurs, a.soudeurs, a.priorite].join(' '));
      if (!tokens.every(t => hay.includes(t))) return false;
    }
    return true;
  });
}
function searchRowHTML(a) {
  return '<tr><td><input type="checkbox" class="searchCheck" data-id="' + esc(a.id) + '"></td><td>' + photoImgHTML(a, 'mini-photo') + '</td>' +
    '<td class="of-cell">' + esc(a.of || '—') + '</td>' +
    '<td><a href="#" data-fiche="' + esc(a.id) + '"><b>' + esc(a.article) + '</b></a><br>' + alertChips(a) + '</td>' +
    '<td>' + esc(a.bci) + '</td><td>' + esc(a.qte) + '</td><td>' + esc(a.couleur) + '</td>' +
    '<td class="nowrap">' + fmtFR(a.dateExigee) + '</td><td>' + esc(a.atelier || 'Non planifié') + '</td>' +
    '<td>' + (a.tole === 'Non' ? '<span class="badge tole-non">Non</span>' : esc(a.tole || '—')) + '</td><td>' + statutBadge(a) + '</td>' +
    '<td><button class="btn" data-fiche="' + esc(a.id) + '">Fiche</button></td></tr>';
}
function renderSearch() {
  const list = filteredSearch();
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE));
  state.pages.search = Math.min(state.pages.search, totalPages);
  const page = list.slice((state.pages.search - 1) * PAGE, state.pages.search * PAGE);
  $('#tblSearch tbody').innerHTML = page.map(searchRowHTML).join('') || '<tr><td colspan="12" class="muted">Aucun résultat.</td></tr>';
  $('#searchSummary').textContent = list.length + ' résultat(s)' + (list.length > PAGE ? ' — page ' + state.pages.search + '/' + totalPages : '');
  $('#searchPageInfo').textContent = 'Page ' + state.pages.search + ' / ' + totalPages;
  wireFicheButtons($('#view-recherche'));
  observePhotos($('#tblSearch'));
}
function exportExcel(list) {
  const visiteur = state.profile.role === 'visiteur';
  const cols = ['N°OF', 'BCI-Destination', 'ARTICLE', 'Qte', 'Couleur / traitement', "Date exigée d'expédition", "Date réelle d'export", 'Présence de tôle', 'Atelier', 'Priorité', 'Semaine début', 'Semaine fin', 'Soudure laser', 'Sem. début laser', 'Sem. fin laser', 'Soudure', 'Dressage', 'Date début réelle', 'Date fin réelle', 'Date sortie atelier', 'Qté fabriquée', 'Fabrication terminée', 'Statut'];
  if (!visiteur) cols.push('Assembleurs', 'Soudeurs', 'Remarques');
  const cell = v => '<Cell><Data ss:Type="String">' + esc(v == null ? '' : v) + '</Data></Cell>';
  const rows = list.map(a => {
    const vals = [a.of, a.bci, a.article, a.qte, a.couleur, fmtFR(a.dateExigee), fmtFR(a.dateExport), a.tole, a.atelier, a.priorite, a.semDebut, a.semFin, a.laser, a.laserDebut, a.laserFin, a.soudure, a.dressage, fmtFR(a.dateDebut), fmtFR(a.dateFin), fmtFR(a.dateSortie), a.qteFabriquee, a.fabTerminee, a.statut || computeStatut(a)];
    if (!visiteur) vals.push(a.assembleurs, a.soudeurs, a.remarques);
    return '<Row>' + vals.map(cell).join('') + '</Row>';
  }).join('');
  const xml = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="MMI Production"><Table>' +
    '<Row>' + cols.map(cell).join('') + '</Row>' + rows + '</Table></Worksheet></Workbook>';
  downloadBlob(new Blob(['﻿' + xml], { type: 'application/vnd.ms-excel' }), 'MMI-Production-' + todayISO() + '.xls');
}
function exportPdf(list) {
  const visiteur = state.profile.role === 'visiteur';
  const rows = list.slice(0, 500).map(a =>
    '<tr><td>' + printPhotoHTML(a) + '</td><td><b>' + esc(a.of || '—') + '</b></td><td>' + esc(a.article) + '</td><td>' + esc(a.bci) + '</td><td>' + esc(a.qte) + '</td><td>' + esc(a.couleur) + '</td><td>' + fmtFR(a.dateExigee) + '</td><td>' + esc(a.atelier || '—') + '</td><td>' + esc(a.statut || computeStatut(a)) + '</td>' + (visiteur ? '' : '<td>' + esc(a.assembleurs) + '</td><td>' + esc(a.soudeurs) + '</td>') + '</tr>').join('');
  $('#printArea').innerHTML = '<div class="print-head"><img src="assets/logo.png" alt="MMI"><div><h2>MMI — Moderne Métal International</h2><p>Export du ' + fmtFR(todayISO()) + ' · ' + list.length + ' article(s)' + (list.length > 500 ? ' · 500 premiers affichés ci-dessous' : '') + '</p></div></div>' +
    '<table border="1" cellspacing="0" cellpadding="5" style="border-collapse:collapse;width:100%;font-size:11px"><thead><tr><th>Photo</th><th>N°OF</th><th>ARTICLE</th><th>BCI</th><th>Qté</th><th>Couleur</th><th>Date exigée</th><th>Atelier</th><th>Statut</th>' + (visiteur ? '' : '<th>Assembleurs</th><th>Soudeurs</th>') + '</tr></thead><tbody>' + rows + '</tbody></table>';
  doPrint(null, '');
}
function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
}

/* ---------------- Fiche article ---------------- */
function openModal(html) { $('#modalBox').innerHTML = html; $('#modalBack').classList.remove('hidden');
  $$('#modalBox [data-close]').forEach(b => b.onclick = closeModal); }
function closeModal() { $('#modalBack').classList.add('hidden'); }
function openConfirm(title, bodyHTML, okLabel, onOk) {
  openModal('<div class="mhead"><h2>' + esc(title) + '</h2><button class="btn" data-close aria-label="Fermer">' + ico('x') + '</button></div><div>' + bodyHTML + '</div>' +
    '<div class="rowflex" style="margin-top:14px"><button class="btn big" data-close>Annuler</button><button class="btn primary big" id="confirmOk">' + esc(okLabel) + '</button></div>');
  $('#confirmOk').onclick = async () => { closeModal(); await onOk(); };
}
function ficheSteps(a) {
  const stSoud = v => (v === 'Terminé') ? 'done' : (v === 'Sans soudure') ? 'skip' : (v === 'Bloqué') ? 'blocked' : (v === 'En cours') ? 'current' : 'todo';
  const stDres = v => (v === 'Terminé') ? 'done' : (v === 'Sans dressage') ? 'skip' : (v === 'Bloqué') ? 'blocked' : (v === 'En cours') ? 'current' : 'todo';
  const steps = [
    { label: 'Planifié', state: a.atelier ? 'done' : 'current', info: a.atelier ? (a.atelier + ' · ' + (a.semDebut || '—') + ' → ' + (a.semFin || '—')) : 'Aucun atelier affecté' },
    { label: 'Démarré', state: a.dateDebut ? 'done' : (a.atelier ? 'current' : 'todo'), info: a.dateDebut ? fmtFR(a.dateDebut) : 'En attente de démarrage' },
    { label: 'Soudure', state: stSoud(a.soudure), info: a.soudure || 'Non renseigné' },
    { label: 'Dressage', state: stDres(a.dressage), info: a.dressage || 'Non renseigné' },
    { label: 'Fabrication terminée', state: (a.fabTerminee === 'Oui' || a.dateFin) ? 'done' : (a.dateDebut ? 'current' : 'todo'), info: a.dateFin ? fmtFR(a.dateFin) : (a.fabTerminee || 'En cours') },
    { label: 'Sortie atelier', state: a.dateSortie ? 'done' : (a.dateFin ? 'current' : 'todo'), info: a.dateSortie ? fmtFR(a.dateSortie) : '—' },
    { label: 'Exporté', state: a.dateExport ? 'done' : (a.dateSortie ? 'current' : 'todo'), info: a.dateExport ? fmtFR(a.dateExport) : '—' }
  ];
  if (a.laser === 'Oui') steps.splice(3, 0, { label: 'Soudure laser', state: stSoud(a.laserStatut), info: (a.laserDebut || '—') + ' → ' + (a.laserFin || '—') + (a.laserStatut ? ' · ' + a.laserStatut : '') });
  return steps;
}
function printFiche(a) {
  const role = state.profile.role;
  const row = (k, v) => '<tr><td style="padding:5px 8px;border:1px solid #ccc;color:#555;background:#f3f4f6;width:34%">' + k + '</td><td style="padding:5px 8px;border:1px solid #ccc">' + (v === '' || v == null ? '—' : esc(v)) + '</td></tr>';
  const fid = a.photoFileId || extractFileId(a.photoUrl);
  $('#printArea').innerHTML =
    '<div style="font-family:Arial,sans-serif;color:#111">' +
    '<img src="assets/logo.png" style="height:52px"><h1 style="font-size:20px;margin:8px 0 2px">Fiche article — ' + esc(a.article || '') + '</h1>' +
    '<p style="color:#555;margin:0 0 12px">BCI ' + esc(a.bci || '—') + ' · N°OF ' + esc(a.of || '—') + ' · Qté ' + esc(a.qte) + ' · ' + esc(a.couleur || '') + ' · Statut : ' + esc(a.statut || computeStatut(a)) + '</p>' +
    '<div style="float:right;text-align:center;margin:0 0 10px 16px;border:1px solid #999;padding:8px"><img src="' + esc(articleQrSrc(a)) + '" style="width:118px;height:118px;display:block" alt="QR fiche"><div style="font-size:10px;margin-top:4px">Scannez pour ouvrir la fiche<br><b>' + esc(a.of || '—') + '</b></div></div>' +
    (fid ? '<p><img src="https://drive.google.com/thumbnail?id=' + esc(fid) + '&sz=w800" style="max-width:280px;border-radius:8px"></p>' : '') +
    '<table style="border-collapse:collapse;width:100%;font-size:13px">' +
    row('BCI-Destination', a.bci) + row('N°OF', a.of) + row('Article', a.article) + row('Quantité / fabriquée', a.qte + ' / ' + (a.qteFabriquee || '—')) +
    row('Couleur / traitement', a.couleur) + row('Présence de tôle', a.tole) + row('Atelier', a.atelier || 'Non planifié') + row('Priorité', a.priorite) +
    row('Semaines prévues', (a.semDebut || '—') + ' → ' + (a.semFin || '—')) + row('Soudure laser', a.laser === 'Oui' ? ('Oui · ' + (a.laserDebut || '—') + ' → ' + (a.laserFin || '—')) : (a.laser || '—')) + row("Date exigée d'expédition", fmtFR(a.dateExigee)) + row("Date réelle d'export", fmtFR(a.dateExport)) +
    row('Date début réelle', fmtFR(a.dateDebut)) + row('Date fin réelle', fmtFR(a.dateFin)) + row('Date sortie atelier', fmtFR(a.dateSortie)) +
    (role !== 'visiteur' ? row('Soudure', a.soudure) + row('Dressage', a.dressage) + row('Assembleurs', a.assembleurs) + row('Soudeurs', a.soudeurs) + row('Remarques', a.remarques) : '') +
    '</table>' +
    (a.alertes && a.alertes.length ? '<h3>Alertes</h3><ul>' + a.alertes.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
    '<p style="color:#777;font-size:11px;margin-top:14px">MMI — Moderne Métal International · Fiche imprimée le ' + fmtFR(todayISO()) + ' · N°OF : ' + esc(a.of || '—') + '<br>Lien direct (QR) : ' + esc(articleQrUrl(a)) + '</p></div>';
  doPrint(null, 'fiche');
}
function openFiche(id) {
  const a = state.articles.find(x => x.id === id); if (!a) return;
  const role = state.profile.role;
  const visiteur = role === 'visiteur';
  const q = parseFloat(a.qte), qf = parseFloat(a.qteFabriquee);
  const pct = (!isNaN(q) && q > 0 && !isNaN(qf)) ? Math.min(100, Math.round(qf / q * 100)) : 0;
  const reste = (!isNaN(q) && !isNaN(qf)) ? Math.max(0, q - qf) : null;
  const jRetard = isLate(a) ? (daysBetween(a.dateExigee, todayISO()) || 0) : 0;
  const jRestants = (!a.dateExport && a.dateExigee && a.dateExigee >= todayISO()) ? daysBetween(todayISO(), a.dateExigee) : null;
  const fid = a.photoFileId || extractFileId(a.photoUrl);
  const fld = (k, v) => '<div class="fld"><span>' + k + '</span><b>' + (v === '' || v == null ? '—' : esc(v)) + '</b></div>';
  // Alertes enrichies (bannières colorées type maquette)
  const alerts = [];
  if (isLate(a)) alerts.push({ cls: 'err', txt: 'Article en retard de ' + jRetard + ' jour(s) — date exigée ' + fmtFR(a.dateExigee) + ' dépassée, pas encore exporté.' });
  if (normText(a.tole) === 'non') alerts.push({ cls: 'warn', txt: 'Aucune tôle présente (Présence de tôle = Non) : la fabrication peut être bloquée.' });
  (a.alertes || []).forEach(x => {
    if (alerts.some(z => z.txt.includes(x))) return;
    const cls = /erreur|antérieure|Photo absente/i.test(x) ? 'err' : /vidé|dupliqué|illisible/i.test(x) ? 'warn' : 'warn';
    alerts.push({ cls: cls, txt: x.replace(/^/, '• ') });
  });
  const steps = ficheSteps(a);
  const histLines = visiteur ? [] : String(a.historique || '').split('\n').map(x => x.trim()).filter(Boolean);
  const histHTML = histLines.length
    ? '<ul class="fhisto">' + histLines.map(line => {
        const m = line.match(/^\[([^\]]+)\]\s*(.*)$/);
        return '<li><span class="hdate">' + esc(m ? m[1] : '') + '</span><span class="htxt">' + esc(m ? m[2] : line) + '</span></li>';
      }).join('') + '</ul>'
    : '<p class="muted small">Aucun historique pour le moment.</p>';
  const chips = (str) => splitNames(str).length
    ? '<div class="fchips">' + splitNames(str).map(n => '<span class="fchip">' + esc(n) + '</span>').join('') + '</div>' : '<span class="muted">—</span>';

  openModal(
    '<div class="fiche-head"><div><h2>' + esc(a.article || 'Article') + '</h2>' +
    '<p class="fiche-sub">BCI ' + esc(a.bci || '—') + ' · N°OF ' + esc(a.of || '—') + ' · ' + esc(a.couleur || '—') + ' · Réf. N°OF ' + esc(a.id || a.of || '—') + '</p></div>' +
    '<button class="btn" data-close aria-label="Fermer">' + ico('x') + '</button></div>' +
    '<p style="margin:10px 0 0">' + statutBadge(a) + (jRestants != null ? ' <span class="badge st-Planifié">' + jRestants + ' j restants</span>' : '') + '</p>' +
    alerts.map(z => '<div class="falert ' + z.cls + '">' + esc(z.txt) + '</div>').join('') +
    '<div class="fiche-actions">' +
      '<button class="btn" id="fichePrint">' + ico('printer') + '<span>Imprimer la fiche</span></button>' +
      (a.photoUrl ? '<a class="btn" href="' + esc(a.photoUrl) + '" target="_blank" rel="noopener" style="text-decoration:none">Ouvrir la photo dans Drive ↗</a>' : '') +
      (role === 'atelier' ? '<button class="btn primary" id="ficheGoAtelier">Ouvrir dans « Mon atelier »</button>' : '') +
    '</div>' +
    '<div class="fiche-qr"><div>' + articleQrImg(a, 'fiche-qr-img') + '</div><div><b>QR code de la fiche</b><p class="small muted">Scannez avec la caméra du téléphone pour ouvrir directement cette fiche (OF ' + esc(a.of || '—') + ').</p><p class="fiche-qr-url">' + esc(articleQrUrl(a)) + '</p></div></div>' +
    '<div class="fiche-grid">' +
      // Colonne photo
      '<div class="fiche-photo-panel">' +
        (fid || a.photoUrl
          ? '<img class="fiche-photo js-photo" data-sz="1000" data-fid="' + esc(fid) + '" data-url="' + esc(a.photoUrl || '') + '" data-aid="' + esc(a.id) + '" data-label="' + esc(a.article) + '" alt="Photo de l\'article" style="cursor:zoom-in">' +
            '<p class="small muted" style="margin:8px 0 0">Cliquez la photo pour l’agrandir</p>'
          : '<div class="fiche-photo-empty"><span class="bigico"></span><b>Aucune image</b><br>Perspective vide dans DONNE<br><span class="small">Ajoutez le lien Drive dans la colonne D (source).</span></div>') +
      '</div>' +
      // Colonne infos
      '<div>' +
        '<div class="fsec"><h4>Identification</h4><div class="fgrid">' +
          fld('BCI-Destination', a.bci) + fld('N°OF', a.of) + fld('Réf. N°OF', a.id) +
          fld('Article', a.article) + fld('Couleur / traitement', a.couleur) + fld('Présence de tôle', a.tole) +
        '</div></div>' +
        '<div class="fsec"><h4>Quantités &amp; expédition</h4><div class="fgrid">' +
          fld('Quantité demandée', a.qte) + fld('Quantité fabriquée', a.qteFabriquee === '' || a.qteFabriquee == null ? '—' : a.qteFabriquee) + fld('Restante à fabriquer', reste == null ? '—' : reste) +
          fld("Date exigée d'expédition", fmtFR(a.dateExigee)) + fld("Date réelle d'export", fmtFR(a.dateExport)) +
          fld('Échéance', jRetard ? jRetard + ' j de retard' : (jRestants != null ? jRestants + ' j restants' : (a.dateExport ? 'Exporté' : '—'))) +
        '</div>' +
          (pct ? '<div class="fprogress"><i style="width:' + pct + '%"></i></div><div class="small muted">' + pct + ' % fabriqué (' + esc(a.qteFabriquee) + ' / ' + esc(a.qte) + ')</div>' : '') +
        '</div>' +
        '<div class="fsec"><h4>Planification</h4><div class="fgrid">' +
          fld('Atelier', a.atelier || 'Non planifié') + fld('Priorité', a.priorite) + fld('Semaines prévues', (a.semDebut || '—') + ' → ' + (a.semFin || '—')) + ((a.laser || isLaserAtelier(a.atelier)) ? fld('Soudure laser', a.laser === 'Oui' ? ('Oui · ' + (a.laserDebut || '—') + ' → ' + (a.laserFin || '—')) : (a.laser || 'Non')) : '') +
        '</div></div>' +
        (visiteur ? '' :
        '<div class="fsec"><h4>Production</h4><div class="fgrid">' +
          fld('Soudure', a.soudure) + fld('Dressage', a.dressage) + (a.laserStatut ? fld('Statut laser', a.laserStatut) : '') + fld('Fabrication terminée', a.fabTerminee) +
          fld('Date début réelle', fmtFR(a.dateDebut)) + fld('Date fin réelle', fmtFR(a.dateFin)) + fld('Date sortie atelier', fmtFR(a.dateSortie)) +
        '</div>' +
        '<div style="margin-top:10px"><div class="fstep-s" style="margin-bottom:4px">Assembleurs</div>' + chips(a.assembleurs) + '</div>' +
        '<div style="margin-top:8px"><div class="fstep-s" style="margin-bottom:4px">Soudeurs</div>' + chips(a.soudeurs) + '</div></div>') +
      '</div>' +
    '</div>' +
    // Frise des étapes
    '<div class="fsec" style="margin-top:16px"><h4>Frise des étapes</h4><ol class="ftimeline">' +
      steps.map((st, i) => '<li class="' + st.state + '"><span class="fdot">' + (st.state === 'done' ? '✓' : st.state === 'blocked' ? '!' : st.state === 'current' ? '●' : st.state === 'skip' ? '–' : (i + 1)) + '</span><div><div class="fstep-t">' + esc(st.label) + '</div><div class="fstep-s">' + esc(st.info) + '</div></div></li>').join('') +
    '</ol></div>' +
    (visiteur ? '<p class="small muted">Profil visiteur : noms des ouvriers et remarques internes masqués.</p>' :
      (a.remarques ? '<div class="fsec"><h4>Remarques</h4><div class="remarque-box">' + esc(a.remarques) + '</div></div>' : '') +
      '<div class="fsec"><h4>Historique</h4>' + histHTML + '</div>') +
    (role === 'admin' ?
      '<hr style="border-color:var(--line)"><div class="fsec"><h4>Déplacer / planifier (administrateur)</h4>' +
      (a.id ? '' : '<div class="falert warn">Sans N°OF : cet article ne peut pas être déplacé.</div>') +
      '<div class="rowflex">' +
      '<div><label class="f">Atelier</label><select id="ficheAtelier"><option value="">— Non planifié —</option>' + state.ateliers.map(x => '<option ' + (a.atelier === x ? 'selected' : '') + '>' + esc(x) + '</option>').join('') + '</select></div>' +
      '<div><label class="f">Semaine début</label><input type="week" id="ficheSemDebut" value="' + esc(storedWeekToInput(a.semDebut)) + '"></div>' +
      '<div><label class="f">Semaine fin</label><input type="week" id="ficheSemFin" value="' + esc(storedWeekToInput(a.semFin)) + '"></div>' +
      '<div><label class="f">Priorité</label><select id="fichePrio">' + ['Basse', 'Normale', 'Haute', 'Urgente'].map(pp => '<option ' + (a.priorite === pp ? 'selected' : '') + '>' + pp + '</option>').join('') + '</select></div></div>' +
      '<div id="ficheLaserBox" class="laser-box"><div class="laser-title">Opération Soudure laser</div><div class="rowflex"><div><label class="f">Soudure laser nécessaire ?</label><select id="ficheLaserSel"><option ' + (a.laser !== 'Oui' ? 'selected' : '') + '>Non</option><option ' + (a.laser === 'Oui' ? 'selected' : '') + '>Oui</option></select></div><div id="ficheLaserWeeks" class="' + (a.laser === 'Oui' ? '' : 'hidden') + '"><label class="f">Semaines laser prévues</label><div class="rowflex"><input type="week" id="ficheLaserDebut" value="' + esc(storedWeekToInput(a.laserDebut)) + '"><input type="week" id="ficheLaserFin" value="' + esc(storedWeekToInput(a.laserFin)) + '"></div></div></div></div>' +
      '<button class="btn primary big" id="ficheSaveMove" style="margin-top:12px" ' + (a.id ? '' : 'disabled') + '>Enregistrer le déplacement</button></div>' : '')
  );
  const fp = $('#modalBox .fiche-photo'); if (fp) fp.onclick = () => openLightbox(a);
  const pr2 = $('#fichePrint'); if (pr2) pr2.onclick = () => printFiche(a);
  const syncFicheLaser = () => {
    if (!$('#ficheLaserBox')) return;
    const wk = $('#ficheLaserWeeks');
    if (wk) wk.classList.toggle('hidden', $('#ficheLaserSel').value !== 'Oui');
  };
  const faSel = $('#ficheAtelier'), flSel = $('#ficheLaserSel');
  if (faSel) faSel.onchange = syncFicheLaser;
  if (flSel) flSel.onchange = syncFicheLaser;
  syncFicheLaser();
  const mv = $('#ficheSaveMove');
  if (mv) mv.onclick = async () => {
    const fields = { 'Atelier': $('#ficheAtelier').value, 'Semaine début prévue': weekInputToStored($('#ficheSemDebut').value), 'Semaine fin prévue': weekInputToStored($('#ficheSemFin').value), 'Priorité': $('#fichePrio').value };
    {
      const lo = $('#ficheLaserSel') ? $('#ficheLaserSel').value : 'Non';
      fields['Soudure laser'] = lo;
      if (lo === 'Oui') {
        fields['Semaine début laser'] = weekInputToStored($('#ficheLaserDebut').value || $('#ficheSemDebut').value);
        fields['Semaine fin laser'] = weekInputToStored($('#ficheLaserFin').value || $('#ficheSemFin').value);
      } else { fields['Semaine début laser'] = ''; fields['Semaine fin laser'] = ''; fields['Statut laser'] = 'Sans objet'; }
    }
    await saveArticle(a.id, fields, 'Déplacement / planification');
    closeModal(); renderAll();
  };
  const ga = $('#ficheGoAtelier');
  if (ga) ga.onclick = () => { closeModal(); state.atelierCourant = a.atelier || state.atelierCourant; state.atelierTab = atelierTabOf(a); showView('atelier'); };
  observePhotos($('#modalBox'));
}

function wireFicheButtons(root) {
  // Les clics [data-fiche] sont gérés par délégation globale (voir init) : rien à attacher ici.
  // Vol. : les mini-photos ouvrent le grand format.
  (root || document).querySelectorAll('img.mini-photo').forEach(im => {
    im.onclick = () => { const a = state.articles.find(x => x.id === im.dataset.aid); if (a) openLightbox(a); };
  });
}

/* ---------------- Analyses (admin) ---------------- */
function renderAnalyses() {
  if (state.profile.role !== 'admin') return;
  const A = state.articles;
  const curWeek = isoWeekKey(new Date());
  const _doneAll = A.filter(a => ['Terminé', 'Sorti', 'Exporté'].includes(a.statut || computeStatut(a)) && a.semFin && a.dateFin);
  const _respectAll = _doneAll.length ? Math.round(_doneAll.filter(a => {
    const wk = (a.semFin || '').match(/(\d{4})-S(\d{1,2})/); if (!wk) return false;
    return isoWeekKey(parseISO(a.dateFin)) <= wk[1] + '-S' + wk[2].padStart(2, '0');
  }).length / _doneAll.length * 100) : null;
  const _dursAll = A.map(a => daysBetween(a.dateDebut, a.dateFin)).filter(x => x != null && x >= 0);
  const _dureeAll = _dursAll.length ? (_dursAll.reduce((x, y) => x + y, 0) / _dursAll.length).toFixed(1) + ' j' : '—';
  const _ak = $('#analyseKpis');
  if (_ak) {
    const _cells = [
      ['', A.length, 'Articles analysés'], ['ok', _respectAll == null ? '—' : _respectAll + ' %', 'Respect sem. fin prévue'],
      ['info', _dureeAll, 'Durée moy. de fabrication'], ['bad', A.filter(a => (a.statut || computeStatut(a)) === 'Bloqué').length, 'Articles bloqués'],
      ['bad', A.filter(isLate).length, 'En retard'], ['ok', A.filter(a => a.dateExport).length, 'Exportés']
    ];
    _ak.innerHTML = _cells.map(x => '<div class="kpi-cell ' + x[0] + '"><div class="kn">' + x[1] + '</div><div class="kl">' + x[2] + '</div></div>').join('');
  }
  const _rsa = $('#repStatutsAnalyse');
  if (_rsa) {
    const _order = ['Exporté', 'Sorti', 'Terminé', 'En cours', 'Bloqué', 'Planifié', 'Non planifié'];
    _rsa.innerHTML = barsHTML(_order.map(st => [st, A.filter(a => (a.statut || computeStatut(a)) === st).length, A.filter(a => (a.statut || computeStatut(a)) === st).length + ' art.']).filter(e => e[1] > 0));
  }
  const rows = state.ateliers.map(at => {
    const list = A.filter(a => a.atelier === at);
    const st = s => list.filter(a => (a.statut || computeStatut(a)) === s).length;
    const prevWeek = list.filter(a => weekOfArticle(a) === curWeek);
    const done = list.filter(a => ['Terminé', 'Sorti', 'Exporté'].includes(a.statut || computeStatut(a)));
    const withSemFin = done.filter(a => a.semFin && a.dateFin);
    const respecte = withSemFin.length ? Math.round(withSemFin.filter(a => {
      const wkFin = (a.semFin || '').match(/(\d{4})-S(\d{1,2})/); if (!wkFin) return false;
      return isoWeekKey(parseISO(a.dateFin)) <= wkFin[1] + '-S' + wkFin[2].padStart(2, '0');
    }).length / withSemFin.length * 100) : null;
    const durs = list.map(a => daysBetween(a.dateDebut, a.dateFin)).filter(x => x != null && x >= 0);
    const dureeMoy = durs.length ? (durs.reduce((s, x) => s + x, 0) / durs.length).toFixed(1) + ' j' : '—';
    const retards = list.filter(isLate).length;
    const blocages = list.filter(a => a.statut === 'Bloqué').length;
    const qtyPrevSemaine = prevWeek.reduce((s, a) => s + (parseFloat(a.qte) || 0), 0);
    return [at, list.length, prevWeek.length + ' art. · ' + qtyPrevSemaine + ' qté', done.length, respecte == null ? '—' : respecte + ' %', dureeMoy, blocages, retards,
      st('En cours'), st('Exporté')];
  });
  $('#tblAnalyseAteliers').innerHTML = '<thead><tr><th>Atelier</th><th>Articles</th><th>Charge prévue (cette semaine)</th><th>Terminés + sortis + exportés</th><th>Respect sem. fin prévue</th><th>Durée moy. fabrication</th><th>Bloqués</th><th>En retard</th><th>En cours</th><th>Exportés</th></tr></thead><tbody>' +
    rows.map(r => '<tr>' + r.map((c, i) => '<td>' + (i === 0 ? '<b>' + esc(c) + '</b>' : esc(c)) + '</td>').join('') + '</tr>').join('') +
    '</tbody>';
  // Motifs de blocage (historique + remarques)
  const motifs = new Map();
  A.forEach(a => {
    const txts = [a.remarques || '', ...(a.historique || '').split('\n')];
    txts.forEach(t => {
      const m = t.match(/\[BLOCAGE\]\s*(.+)/i) || t.match(/Blocage\s*[—-]\s*(.+)/i);
      if (m) { const k = m[1].trim().slice(0, 90); motifs.set(k, (motifs.get(k) || 0) + 1); }
    });
  });
  $('#repBlocages').innerHTML = barsHTML(Array.from(motifs.entries()).sort((x, y) => y[1] - x[1]).slice(0, 10).map(([k, v]) => [k, v, v + '×']), '#dc2626');
  // Activité ouvriers (pondérée 1/n)
  const ouv = new Map();
  const addOuv = (namesStr, a, role) => {
    const names = splitNames(namesStr); if (!names.length) return;
    const w = 1 / names.length, qty = (parseFloat(a.qte) || 0) * w;
    names.forEach(n => {
      const e = ouv.get(n) || { name: n, asm: 0, sou: 0, qty: 0 };
      if (role === 'asm') e.asm += w; else e.sou += w;
      e.qty += qty; ouv.set(n, e);
    });
  };
  A.forEach(a => { addOuv(a.assembleurs, a, 'asm'); addOuv(a.soudeurs, a, 'sou'); });
  const top = Array.from(ouv.values()).sort((x, y) => (y.asm + y.sou) - (x.asm + x.sou)).slice(0, 60);
  $('#tblOuvriers').innerHTML = '<thead><tr><th>Ouvrier / intervenant</th><th>Assemblages (éq.)</th><th>Soudures (éq.)</th><th>Quantité (éq.)</th></tr></thead><tbody>' +
    top.map(o => '<tr><td><b>' + esc(o.name) + '</b></td><td>' + o.asm.toFixed(1) + '</td><td>' + o.sou.toFixed(1) + '</td><td>' + Math.round(o.qty) + '</td></tr>').join('') +
    (top.length ? '' : '<tr><td colspan="4" class="muted">Aucune saisie d\'ouvrier pour le moment.</td></tr>') + '</tbody>';
}

/* ---------------- Anomalies & photos ---------------- */
function anomaliesList() {
  const f = ($('#anomFilter') || {}).value || '';
  return state.articles.filter(a => {
    const texts = (a.alertes || []).join(' | ') + (state.photoInaccessible.has(a.id) ? ' Photo inaccessible' : '');
    if (!texts.trim()) return false;
    if (!f) return true;
    return normText(texts).includes(normText(f));
  });
}
function renderAnomalies() {
  const A = state.articles;
  const count = pred => A.filter(pred).length;
  const chips = [
    ['Photos absentes', count(a => (a.alertes || []).includes('Photo absente'))],
    ['Photos inaccessibles testées', state.photoInaccessible.size],
    ['Qté vide', count(a => (a.alertes || []).includes('Qté vide'))],
    ['Erreurs de formule', count(a => (a.alertes || []).some(x => x.indexOf('Erreur') === 0))],
    ['Dates incohérentes', count(a => (a.alertes || []).some(x => x.includes('antérieure')))],
    ['N°OF vide/dupliqué', count(a => (a.alertes || []).some(x => x.includes('N°OF')))],
    ['Articles avec N°OF dupliqué', count(a => (a.alertes || []).some(x => x.includes('N°OF dupliqué')))]
  ];
  $('#anomaliesSummary').innerHTML = chips.map(c => '<span class="badge" style="background:var(--bg);color:var(--ink);border:1px solid var(--line);margin:2px">' + esc(c[0]) + ' : <b>' + c[1] + '</b></span>').join('');
  const list = anomaliesList();
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE));
  state.pages.anom = Math.min(state.pages.anom, totalPages);
  const page = list.slice((state.pages.anom - 1) * PAGE, state.pages.anom * PAGE);
  $('#anomPageInfo').textContent = 'Page ' + state.pages.anom + ' / ' + totalPages + ' · ' + list.length + ' article(s) avec anomalie';
  $('#anomaliesList').innerHTML = '<div class="tblwrap"><table class="tbl"><thead><tr><th>Photo</th><th>N°OF</th><th>ARTICLE</th><th>BCI</th><th>Qté</th><th>Atelier</th><th>Anomalies</th><th></th></tr></thead><tbody>' +
    page.map(a => '<tr><td>' + photoImgHTML(a, 'mini-photo') + '</td><td class="of-cell">' + esc(a.of || '—') + '</td><td>' + esc(a.article) + '</td><td>' + esc(a.bci) + '</td><td>' + esc(a.qte) + '</td><td>' + esc(a.atelier || '—') + '</td><td>' + alertChips(a) + (state.photoInaccessible.has(a.id) ? ' <span class="alertchip">Photo inaccessible (testée)</span>' : '') + '</td><td><button class="btn" data-fiche="' + esc(a.id) + '">Fiche</button></td></tr>').join('') +
    (page.length ? '' : '<tr><td colspan="8" class="muted">Aucune anomalie pour ce filtre </td></tr>') + '</tbody></table></div>';
  wireFicheButtons($('#view-anomalies'));
  observePhotos($('#view-anomalies'));
}
async function testPhotos() {
  const zone = $('#photoTestResult');
  const candidates = state.articles.filter(a => a.photoFileId || extractFileId(a.photoUrl)).slice(0, 60);
  if (!candidates.length) { zone.innerHTML = '<div class="banner err">Aucun lien photo à tester.</div>'; return; }
  zone.innerHTML = '<div class="panel"><span class="spin"></span> Test des photos via Apps Script (Drive, fichiers privés) — ' + candidates.length + ' photo(s)…</div>';
  let ok = 0; const fails = [];
  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    const fid = a.photoFileId || extractFileId(a.photoUrl);
    try { await fetchPhotoDataUri(fid, 200, a.id).then(u => { if (!u || u.indexOf('data:image') !== 0) throw new Error('bad'); }); ok++; state.photoInaccessible.delete(a.id); }
    catch (e) { state.photoInaccessible.add(a.id); fails.push(a); }
  }
  zone.innerHTML = '<div class="panel"><h3>Résultat du test photos</h3><p>' + ok + '/' + candidates.length + ' photo(s) affichées via Apps Script.</p>' +
    (fails.length ? '<p><b>Photo(s) inaccessible(s) :</b></p><ul>' + fails.map(a => '<li>' + esc(a.bci) + ' · ' + esc(a.article) + ' · N°OF ' + esc(a.of || '—') + ' — <a href="#" data-fiche="' + esc(a.id) + '">fiche</a></li>').join('') + '</ul><p class="small muted">Causes usuelles : fichier supprimé de Drive, lien copié différent, fichier non-image. Vérifiez la colonne Perspective à la source.</p>' : '<p class="muted">Toutes les photos testées s\'affichent ✓</p>') + '</div>';
  wireFicheButtons(zone);
  renderAnomalies();
}

/* ---------------- Paramètres (admin) ---------------- */
async function renderParams() {
  if (state.profile.role !== 'admin') return;
  if (!state.settings) {
    try {
      const r = await apiCall('getSettings', {});
      if (r.ok) state.settings = r;
    } catch (e) { toast(e.message, 'err'); }
  }
  const s = state.settings || { ateliers: state.ateliers, workers: state.workers, codes: { admin: '', visiteur: '', ateliers: {} } };
  $('#paramAteliers').value = (s.ateliers || state.ateliers).join('\n');
  const zone = $('#paramWorkersZone');
  zone.innerHTML = (s.ateliers || state.ateliers).map(at =>
    '<label class="f">Ouvriers — ' + esc(at) + ' (feuille OUVRIERS du Sheet si présente — sinon un par ligne)</label><textarea class="paramWorkers" data-at="' + esc(at) + '" rows="5">' + esc(((s.workers || {})[at] || []).join('\n')) + '</textarea>'
  ).join('');
  $('#paramCodeAdmin').value = (s.codes && s.codes.admin) || '';
  $('#paramCodeVisiteur').value = (s.codes && s.codes.visiteur) || '';
  const codesAt = (s.codes && s.codes.ateliers) || {};
  $('#paramAtelierCodes').innerHTML = '<label class="f">Codes par atelier (un code par chef d\'atelier)</label>' +
    (s.ateliers || state.ateliers).map(at => '<div class="rowflex" style="margin-bottom:6px"><div class="muted" style="align-self:center"><b>' + esc(at) + '</b></div><div><input type="text" class="paramCodeAtelier" data-at="' + esc(at) + '" value="' + esc(codesAt[at] || '') + '"></div></div>').join('');
}

/* ---------------- Init / événements ---------------- */
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  $('#themeBtn').innerHTML = ico(t === 'dark' ? 'sun' : 'moon') + '<span>' + (t === 'dark' ? 'Thème clair' : 'Thème sombre') + '</span>';
  localStorage.setItem('mmi_theme', t);
}
function enterApp(profile) {
  $('#loginView').classList.add('hidden');
  $('#appView').classList.remove('hidden');
  $('#demoBanner').classList.toggle('hidden', !DEMO);
  if (!state.atelierCourant) state.atelierCourant = profile.role === 'atelier' ? profile.atelier : null;
  visibleViews();
  const def = profile.role === 'atelier' ? 'atelier' : 'portail';
  showView(def);
  loadData().then(() => { renderAll(); processQueue(); tryOpenQrPending(); }); // v7.5 : ouverture auto de la fiche demandée par QR
}
async function tryLogin(code) {
  const btn = $('#loginBtn'); btn.disabled = true; btn.textContent = 'Connexion…';
  $('#loginError').classList.add('hidden');
  try {
    const profile = await login(code);
    enterApp(profile);
  } catch (e) {
    const box = $('#loginError'); box.textContent = '' + e.message; box.classList.remove('hidden');
  } finally { btn.disabled = false; btn.innerHTML = ico('arrow') + '<span>Se connecter</span>'; }
}
function init() {
  stashQrPendingFromUrl(); // v7.5 : lien QR (?of=…) conservé jusqu'après la connexion
  applyTheme(localStorage.getItem('mmi_theme') || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  $('#themeBtn').onclick = () => applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  if (DEMO) {
    $('#loginDemoBanner').classList.remove('hidden');
    $('.login-help').innerHTML += '<br><b style="color:#c8102e">Codes démo :</b> DEMO-ADMIN (admin) · DEMO-A / DEMO-B / DEMO-C / DEMO-LASER (chefs) · DEMO-VISITEUR (lecture seule).';
  }
  $('#loginForm').onsubmit = ev => { ev.preventDefault(); tryLogin($('#codeInput').value); };
  $('#visitBtn').onclick = () => {
    if (DEMO) tryLogin('__DEMO_VISITEUR__');
    else if ((CFG.VISITOR_CODE || '').trim()) tryLogin(CFG.VISITOR_CODE);
    else { $('#codeInput').focus(); toast('Entrez le code visiteur fourni par l’administrateur.', 'err', 5000); }
  };
  $('#logoutBtn').onclick = logout;
  const _lob = $('#logoutBtnSide'); if (_lob) _lob.onclick = logout;
  const _ab = $('#alertsBtn');
  if (_ab) _ab.onclick = () => showView(state.profile && state.profile.role === 'visiteur' ? 'dashboard' : 'anomalies');
  const _qb = $('#qrBtn'); if (_qb) _qb.onclick = () => openQrScanner(); // v7.5 : scanner QR intégré
  const _gs = $('#globalSearch');
  if (_gs) {
    let _gdt;
    const _go = () => {
      const v = _gs.value.trim(); if (v.length < 2) return;
      if (state.view !== 'recherche') showView('recherche');
      const q = $('#searchQ'); if (q && q.value !== v) { q.value = v; state.pages.search = 1; renderSearch(); }
    };
    _gs.addEventListener('input', () => { clearTimeout(_gdt); _gdt = setTimeout(_go, 350); });
    _gs.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); _go(); } });
  }
  document.addEventListener('keydown', e => {
    if (e.key === '/' && state.profile && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) {
      e.preventDefault(); const g = $('#globalSearch'); if (g) g.focus();
    }
  });
  $('#refreshBtn').onclick = () => { loadData(false, true).then(ok => toast(ok ? 'Données actualisées ✓ (relecture complète du Sheet)' : 'Actualisation échouée — réessayez.', ok ? 'ok' : 'err', 2200)); };
  $$('#mainNav button').forEach(b => b.onclick = () => { if (b.dataset.atelier) { state.atelierCourant = b.dataset.atelier; state.pages.atelier = 1; } showView(b.dataset.view); });
  // Recherche
  let deb;
  const debounced = fn => ev => { clearTimeout(deb); deb = setTimeout(() => { state.pages.search = 1; fn(); }, 160); };
  $('#searchQ').addEventListener('input', debounced(renderSearch));
  ['fAtelier', 'fStatut', 'fTole', 'fCouleur', 'fSemaine', 'fDateDebut', 'fDateFin', 'fRetard'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => { state.pages.search = 1; renderSearch(); });
  });
  $('#searchPrev').onclick = () => { if (state.pages.search > 1) { state.pages.search--; renderSearch(); } };
  $('#searchNext').onclick = () => { state.pages.search++; renderSearch(); };
  $('#exportExcelBtn').onclick = () => exportExcel(filteredSearch());
  $('#exportPdfBtn').onclick = () => exportPdf(filteredSearch());
  // Planification
  $('#planSearch').addEventListener('input', () => { state.pages.plan = 1; renderPlanif(); });
  $('#planToleFilter').onchange = () => { state.pages.plan = 1; renderPlanif(); };
  $('#planAssignBtn').onclick = assignSelected;
  $('#planPrev').onclick = () => { if (state.pages.plan > 1) { state.pages.plan--; renderPlanif(); } };
  $('#planNext').onclick = () => { state.pages.plan++; renderPlanif(); };
  // Atelier
  $$('#atelierTabs button').forEach(b => b.onclick = () => { state.atelierTab = b.dataset.tab; state.pages.atelier = 1; renderAtelier(); });
  $('#atelierSearch').addEventListener('input', () => { state.pages.atelier = 1; renderAtelier(); });
  $('#atelierSort').onchange = () => { state.pages.atelier = 1; renderAtelier(); };
  $('#atelierPrev').onclick = () => { if (state.pages.atelier > 1) { state.pages.atelier--; renderAtelier(); } };
  $('#atelierNext').onclick = () => { state.pages.atelier++; renderAtelier(); };
  // Anomalies
  $('#anomFilter').onchange = () => { state.pages.anom = 1; renderAnomalies(); };
  $('#testPhotosBtn').onclick = testPhotos;
  $('#anomPrev').onclick = () => { if (state.pages.anom > 1) { state.pages.anom--; renderAnomalies(); } };
  $('#anomNext').onclick = () => { state.pages.anom++; renderAnomalies(); };
  // Paramètres
  $('#paramSaveBtn').onclick = async () => {
    const ateliers = $('#paramAteliers').value.split('\n').map(x => x.trim()).filter(Boolean);
    const workers = {};
    $$('.paramWorkers').forEach(t => workers[t.dataset.at] = t.value.split('\n').map(x => x.trim()).filter(Boolean));
    const codesAt = {};
    $$('.paramCodeAtelier').forEach(i => { if (i.value.trim()) codesAt[i.dataset.at] = i.value.trim(); });
    const payload = { ateliers, workers, codes: { admin: $('#paramCodeAdmin').value.trim(), visiteur: $('#paramCodeVisiteur').value.trim(), ateliers: codesAt } };
    try {
      const r = await apiCall('saveSettings', payload);
      if (!r.ok) throw new Error(r.error);
      state.ateliers = payload.ateliers; state.workers = payload.workers; state.settings = null;
      toast('✓ Paramètres enregistrés (Apps Script + feuille OUVRIERS si présente).', 'ok');
      buildFilterOptions(); renderAll();
    } catch (e) { toast(e.message, 'err'); }
  };
  const cwsBtn = $('#createWorkersSheetBtn');
  if (cwsBtn) cwsBtn.onclick = async () => {
    try {
      const r = await apiCall('setupWorkersSheet', {});
      if (!r.ok) throw new Error(r.error);
      toast(r.created ? '✓ Feuille OUVRIERS créée dans le Sheet : remplissez Atelier · Type · Nom · Actif — les noms descendent dans les listes déroulantes.' : 'La feuille OUVRIERS existe déjà : modifiez les noms directement dans le Sheet.', 'ok', 7000);
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#genIdsBtn').onclick = async () => {
    try {
      const r = await apiCall('audit', {});
      if (!r.ok) throw new Error(r.error || 'Audit impossible');
      const rep = r.rapport || {};
      const msg = 'Lignes comptées (avec N°OF) : ' + (rep.lignes ?? '—') + ' · Sans N°OF (exclues) : ' + (rep.sansOF ?? '—') + ' · Groupes N°OF dupliqués : ' + (rep.ofDupliquesGroupes ?? '—');
      $('#genIdsMsg').textContent = msg;
      toast('Audit N°OF — ' + msg, 'ok', 7000);
    } catch (e) { $('#genIdsMsg').textContent = e.message; toast(e.message, 'err', 6000); }
  };
  // Modale + lightbox
  $('#modalBack').addEventListener('click', e => { if (e.target.id === 'modalBack') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); $('#lightbox').classList.add('hidden'); } });
  $('#lightbox').onclick = () => $('#lightbox').classList.add('hidden');
  document.addEventListener('click', e => {
    const f = e.target.closest('[data-fiche]');
    if (f) { e.preventDefault(); openFiche(f.dataset.fiche); }
  });
  // Hors-ligne : retenter la file au retour du réseau
  window.addEventListener('online', () => { if (state.profile) processQueue(); });
  // Actualisation régulière (sans écraser une saisie en cours dans une carte)
  const refreshSec = CFG.REFRESH_SECONDS || 120;
  if (refreshSec > 0) setInterval(() => {
    if (!state.profile || document.hidden) return;
    const editing = document.activeElement && document.activeElement.closest && document.activeElement.closest('.acard');
    if (editing) return;
    loadData(true);
  }, refreshSec * 1000);
  // PWA
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredPrompt = e;
    $('#installZone').innerHTML = '<button class="btn" id="installBtn">Installer l\'application</button>';
    $('#installBtn').onclick = async () => { if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('#installZone').innerHTML = ''; } };
  });
  renderQueueBanner();
  // Restauration de session
  try {
    const sess = JSON.parse(localStorage.getItem('mmi_session') || 'null');
    if (sess && sess.code) {
      state.code = sess.code; state.profile = sess.profile;
      enterApp(sess.profile);
    }
  } catch (e) { /* session illisible : écran de connexion */ }
  if (DEMO) initDemo();
}
document.addEventListener('DOMContentLoaded', init);

/* ---- v7.1 : ouvriers en liste déroulante, champs laser visibles seulement si OUI ---- */
(function () {
  function dropdown(sel) {
    sel.dataset.dd = '1'; sel.hidden = true;
    const d = document.createElement('details'), s = document.createElement('summary'), box = document.createElement('div');
    d.className = 'dd'; box.className = 'dd-list';
    const label = () => { const v = Array.from(sel.selectedOptions).map(o => o.value); s.textContent = v.length ? v.join(', ') : 'Choisir…'; };
    Array.from(sel.options).forEach(o => {
      const l = document.createElement('label'), c = document.createElement('input');
      c.type = 'checkbox'; c.checked = o.selected;
      c.onchange = () => { o.selected = c.checked; label(); sel.dispatchEvent(new Event('change', { bubbles: true })); };
      l.append(c, ' ' + o.textContent); box.append(l);
    });
    label(); d.append(s, box); sel.after(d);
  }
  function laser(sel) {
    let n = sel.nextElementSibling;
    while (n) { n.hidden = sel.value !== 'Oui'; n = n.nextElementSibling; }
  }
  function enhance() {
    document.querySelectorAll('select.js-workers:not([data-dd])').forEach(dropdown);
    document.querySelectorAll('select.js-laser:not([data-lz])').forEach(s => { s.dataset.lz = '1'; s.addEventListener('change', () => laser(s)); laser(s); });
  }
  new MutationObserver(enhance).observe(document.body, { childList: true, subtree: true });
  enhance();
})();

/* ---- v7.2 : planning par atelier, impression ---- */
function opWeek(a, v) { const m = (v || '').match(/(\d{4})-S(\d{1,2})/i); return m ? m[1] + '-S' + m[2].padStart(2, '0') : weekOfArticle(a); }
function planTable(at) {
  const rows = state.articles.filter(a => at === 'Cintrage' ? a.cintrage === 'Oui' : at === 'Soudure laser' ? a.laser === 'Oui' : a.atelier === at)
    .map(a => [at === 'Cintrage' ? opWeek(a, a.cintrageDebut) : at === 'Soudure laser' ? opWeek(a, a.laserDebut) : weekOfArticle(a), a])
    .filter(r => !['Sorti', 'Exporté'].includes(r[1].statut)).sort((x, y) => String(x[0]).localeCompare(String(y[0])));
  return '<div class="print-head"><img src="assets/logo.png" alt="MMI"><div><h2>Planning — ' + esc(at) + '</h2><p>Édité le ' + fmtFR(todayISO()) + ' · ' + rows.length + ' article(s) · Moderne Métal International</p></div></div><table class="tbl"><thead><tr>' +
    ['QR', 'Photo', 'N°OF', 'Semaine', 'Article', 'BCI', 'Qté', 'Couleur', 'Date exigée', 'Cintrage', 'Soudure laser', 'Statut'].map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(([w, a]) => '<tr><td><img class="print-qr" src="' + esc(articleQrSrc(a)) + '" alt="QR ' + esc(a.of || '') + '"></td><td>' + printPhotoHTML(a) + '</td><td><b>' + esc(a.of || '—') + '</b></td>' + [w || '—', a.article, a.bci, a.qte, a.couleur || '—', fmtFR(a.dateExigee), a.cintrage === 'Oui' ? 'OUI' : 'NON', a.laser === 'Oui' ? 'OUI' : 'NON', a.statut || computeStatut(a)].map(v => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
}
function doPrint(html, mode) {
  const pa = $('#printArea'); if (!pa) { window.print(); return; }
  if (typeof html === 'string') pa.innerHTML = html;
  pa.classList.remove('hidden');
  document.body.classList.remove('printing', 'printing-fiche', 'print-plan');
  document.body.classList.add(mode === 'fiche' ? 'printing-fiche' : 'printing');
  const done = () => { document.body.classList.remove('printing', 'printing-fiche', 'print-plan'); };
  window.addEventListener('afterprint', done, { once: true });
  const pendingImgs = Array.from(pa.querySelectorAll('img')).filter(im => !im.complete);
  const imgsReady = pendingImgs.length
    ? Promise.race([Promise.all(pendingImgs.map(im => new Promise(res => { im.addEventListener('load', res, { once: true }); im.addEventListener('error', res, { once: true }); }))), new Promise(res => setTimeout(res, 1800))])
    : Promise.resolve();
  imgsReady.then(() => setTimeout(() => { window.print(); setTimeout(done, 800); }, mode === 'fiche' ? 200 : 80));
}
function printArea(html) { doPrint(html, ''); }
window.addEventListener('afterprint', () => document.body.classList.remove('printing', 'printing-fiche', 'print-plan'));
function filterGrid() {
  const v = $('#gridFilter') ? $('#gridFilter').value : '';
  $$('#planningGrid tbody tr').forEach(tr => { const n = tr.classList.contains('plan-laser-row') ? 'Soudure laser' : (tr.dataset.row || tr.querySelector('th').textContent); tr.hidden = !!v && n !== v; });
}
(function () {
  const bar = document.createElement('div'); bar.className = 'rowflex';
  bar.innerHTML = '<select id="gridFilter" aria-label="Filtrer par atelier"></select><button type="button" class="btn" id="gridPrint">' + ico('printer') + '<span>Imprimer</span></button>';
  $('#planningGrid').before(bar);
  const sel = $('#gridFilter');
  const fill = () => { const v = sel.value; sel.innerHTML = '<option value="">Tous les ateliers</option>' + state.ateliers.concat('Cintrage', 'Soudure laser').map(x => '<option>' + esc(x) + '</option>').join(''); sel.value = v; };
  fill(); sel.onfocus = fill; sel.onchange = filterGrid;
  $('#gridPrint').onclick = () => printArea(sel.value ? planTable(sel.value) : '<h2>Planning par semaine</h2>' + $('#planningGrid').innerHTML);
  const b = document.createElement('button'); b.type = 'button'; b.className = 'btn primary'; b.innerHTML = ico('calendar') + '<span>Planning de l’atelier</span>';
  $('#atelierSwitchZone').before(b);
  b.onclick = () => {
    const at = state.atelierCourant === '__LASER_OP__' ? 'Soudure laser' : state.atelierCourant;
    openModal('<div style="overflow:auto">' + planTable(at) + '</div><button type="button" class="btn primary" id="modalPrint">' + ico('printer') + '<span>Imprimer</span></button> <button type="button" class="btn" id="modalShut">' + ico('x') + '<span>Fermer</span></button>');
    $('#modalPrint').onclick = () => printArea(planTable(at)); $('#modalShut').onclick = closeModal;
  };
  /* v7.3 : la garde « anomalies réservé admin » est intégrée dans showView(). */
})();


/* ========================================================================
   v7.5 — QR code : lien direct vers la fiche article + scanner intégré
   Formats reconnus (anciens plans de fabrication ET nouveaux QR de l'app) :
     BCC:… / BCI:… / OF:0037 / ART:CODE désignation / QTE:… / COUL:… / EXP:…
     https://raies3006.github.io/mmi-production/?of=OF0037&id=…
     OF0037 (texte libre) — la caméra native du téléphone ouvre les URL.
   ======================================================================== */
/* QRPURE-START */
function qrDigits(v) { return String(v || '').replace(/\D/g, '').replace(/^0+(?=\d)/, ''); }
function qrArtCode(s) { const tok = normText(String(s || '')).trim().split(/[^a-z0-9]+/).filter(Boolean); return tok.length ? tok[0] : ''; }
function parseQrText(text) {
  const raw = String(text || '').trim();
  const p = { raw: raw, of: '', bci: '', art: '', coul: '', qte: '', exp: '', id: '', bcc: '' };
  if (!raw) return p;
  try {
    const u = new URL(raw);
    const sp = u.searchParams;
    p.of = sp.get('of') || sp.get('OF') || '';
    p.id = sp.get('id') || sp.get('ID') || '';
    p.bci = sp.get('bci') || sp.get('BCI') || '';
    p.art = sp.get('article') || sp.get('art') || sp.get('ART') || '';
    if (!p.of) { const m2 = (u.pathname + ' ' + u.search).match(/\bof[\s\-:=]*0*(\d{1,6})\b/i); if (m2) p.of = m2[1]; }
    if (p.of || p.id || p.art || p.bci) return p;
  } catch (e) { /* pas une URL : formats ci-dessous */ }
  if (raw.indexOf('=') > -1 && !/\n/.test(raw)) {
    try {
      const sp = new URLSearchParams(raw.replace(/^#/, ''));
      if (sp.has('of') || sp.has('id') || sp.has('article') || sp.has('art') || sp.has('bci')) {
        p.of = sp.get('of') || ''; p.id = sp.get('id') || ''; p.bci = sp.get('bci') || '';
        p.art = sp.get('article') || sp.get('art') || ''; return p;
      }
    } catch (e) { }
  }
  let saw = false;
  raw.split(/\r?\n/).forEach(L => {
    const m = L.match(/^\s*(BCC|BCI|OF|ART|QTE|COUL|EXP)\s*:\s*(.*)$/i);
    if (!m) return; saw = true;
    const k = m[1].toUpperCase(), v = m[2].trim();
    if (k === 'OF') p.of = v; else if (k === 'BCI') p.bci = v; else if (k === 'ART') p.art = v;
    else if (k === 'COUL') p.coul = v; else if (k === 'QTE') p.qte = v; else if (k === 'EXP') p.exp = v; else if (k === 'BCC') p.bcc = v;
  });
  if (saw) return p;
  if (/^OF[\s\-]*\d+$/i.test(raw) || /^\d{1,6}$/.test(raw)) p.of = raw;
  else if (raw.length >= 3) p.art = raw;
  return p;
}
function findArticleByQr(list, p) {
  if (!p || !list || !list.length) return null;
  if (p.id) { const byId = list.find(a => String(a.id) === String(p.id)); if (byId) return byId; }
  const ofD = qrDigits(p.of), bciN = normText(p.bci), artN = normText(p.art), artCode = qrArtCode(p.art), coulN = normText(p.coul);
  let best = null, bestScore = 0;
  list.forEach(a => {
    let s = 0;
    if (ofD && qrDigits(a.of) === ofD) s += 50;
    if (bciN && normText(a.bci) === bciN) s += 25;
    if (artN && normText(a.article) === artN) s += 60;
    else if (artCode && qrArtCode(a.article) === artCode) s += 35;
    else if (artN && normText(a.article).includes(artN)) s += 20;
    if (coulN && normText(a.couleur) === coulN) s += 5;
    if (p.qte && !isNaN(parseFloat(a.qte)) && parseFloat(a.qte) === parseFloat(p.qte)) s += 3;
    if (s > bestScore) { bestScore = s; best = a; }
  });
  return bestScore >= 35 ? best : null;
}
/* QRPURE-END */

const QR_PROD_URL = 'https://raies3006.github.io/mmi-production/';
function appQrBase() {
  const cfgUrl = (typeof CFG !== 'undefined' && CFG && CFG.APP_URL) ? String(CFG.APP_URL).trim() : '';
  if (cfgUrl) return cfgUrl.replace(/\/?$/, '/');
  const h = (location.hostname || '');
  if (h === 'raies3006.github.io') return location.origin + location.pathname.replace(/[^/]*$/, '');
  if (!h || h === 'localhost' || h === '127.0.0.1' || /e2b\.app$/i.test(h)) return QR_PROD_URL;
  return location.origin + location.pathname.replace(/[^/]*$/, '');
}
function articleQrUrl(a) {
  const p = new URLSearchParams();
  if (a.of) p.set('of', String(a.of));
  if (a.id) p.set('id', String(a.id));
  return appQrBase() + '?' + p.toString();
}
function makeQrDataUrl(text) {
  try {
    if (typeof qrcode !== 'function') return '';
    const qr = qrcode(0, 'M'); qr.addData(String(text)); qr.make();
    return qr.createDataURL(8, 24);
  } catch (e) { return ''; }
}
function articleQrSrc(a) {
  const url = articleQrUrl(a);
  return makeQrDataUrl(url) || ('https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=10&data=' + encodeURIComponent(url));
}
function articleQrImg(a, cls) {
  return '<img class="qr-img ' + (cls || '') + '" src="' + esc(articleQrSrc(a)) + '" alt="QR — ouvrir la fiche ' + esc(a.of || '') + '">';
}
/* Lien profond : ?of=…&id=… conservé (sessionStorage) jusqu'après la connexion */
let qrPendingConsumed = false;
function qrParamsFromLocation() {
  const o = {};
  try {
    const sp = new URLSearchParams(location.search);
    ['of', 'id', 'bci', 'article', 'art'].forEach(k => { if (sp.get(k)) o[k] = sp.get(k); });
    const h = new URLSearchParams(location.hash.replace(/^#/, '').split('&').filter(x => /^(of|id|bci|article|art)=/i.test(x)).join('&'));
    ['of', 'id', 'bci', 'article', 'art'].forEach(k => { if (!o[k] && h.get(k)) o[k] = h.get(k); });
  } catch (e) { }
  return (o.of || o.id || o.article || o.art || o.bci) ? o : null;
}
function stashQrPendingFromUrl() {
  const o = qrParamsFromLocation(); if (!o) return;
  try { sessionStorage.setItem('mmi_qr_pending', '?' + new URLSearchParams(o).toString()); } catch (e) { }
}
function takeQrPending() {
  try { const t = sessionStorage.getItem('mmi_qr_pending'); if (t) { sessionStorage.removeItem('mmi_qr_pending'); return t; } } catch (e) { }
  const o = qrParamsFromLocation();
  return o ? ('?' + new URLSearchParams(o).toString()) : '';
}
function cleanQrUrl() { try { if (location.search || location.hash) history.replaceState({}, document.title, location.pathname); } catch (e) { } }
function openArticleFromQrText(text, origin) {
  const p = parseQrText(text);
  if (!state.articles || !state.articles.length) { toast('Données pas encore chargées — réessayez dans un instant.', 'err', 5000); return false; }
  const a = findArticleByQr(state.articles, p);
  if (a) { openFiche(a.id); toast('QR code : fiche ' + (a.of || '') + ' ouverte ✓', 'ok', 4500); return true; }
  const label = p.of || p.art || p.bci || '';
  toast('Aucun article trouvé pour ce QR code' + (label ? ' (' + label + ')' : '') + ' — article absent du planning ?', 'err', 6000);
  try {
    if (state.view !== 'recherche') showView('recherche');
    const term = p.of || p.art || p.bci || '';
    const qEl = $('#searchQ'); if (qEl && term) { qEl.value = term; state.pages.search = 1; renderSearch(); }
    const g = $('#globalSearch'); if (g && term) g.value = term;
  } catch (e) { }
  return false;
}
function tryOpenQrPending() {
  if (qrPendingConsumed) return false;
  qrPendingConsumed = true;
  const txt = takeQrPending(); if (!txt) return false;
  cleanQrUrl();
  return openArticleFromQrText(txt, 'lien');
}
/* Scanner intégré (BarcodeDetector — Chrome/Android ; iPhone : caméra native sur les QR URL) */
let qrStream = null, qrScanTimer = null;
function setQrStatus(t) { const el = $('#qrStatus'); if (el) el.textContent = t; }
function stopQrScanner() {
  if (qrStream) { qrStream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } }); qrStream = null; }
  if (qrScanTimer) { clearTimeout(qrScanTimer); qrScanTimer = null; }
  const v = $('#qrVideo'); if (v) { try { v.pause(); } catch (e) { } v.srcObject = null; }
}
async function openQrScanner() {
  openModal('<div class="mhead"><h2>' + ico('scan') + ' Scanner un QR code</h2><button class="btn" id="qrClose1" aria-label="Fermer">' + ico('x') + '</button></div>' +
    '<p class="small muted">Pointez la caméra vers le QR code d\'un plan de fabrication (ancien format BCI / OF / ART, ou nouveau QR de l\'application) : la fiche de l\'article s\'ouvrira automatiquement.</p>' +
    '<video id="qrVideo" class="qr-video" playsinline muted></video>' +
    '<p id="qrStatus" class="small" style="margin:8px 0">Démarrage de la caméra…</p>' +
    '<div class="rowflex"><input type="text" id="qrManual" placeholder="Ou collez ici le texte du QR (OF, code article…)"><button type="button" class="btn primary" id="qrManualBtn">Ouvrir</button></div>' +
    '<button type="button" class="btn" id="qrClose2" style="margin-top:10px">Fermer</button>');
  const close = () => { stopQrScanner(); closeModal(); };
  const c1 = $('#qrClose1'), c2 = $('#qrClose2');
  if (c1) c1.onclick = close; if (c2) c2.onclick = close;
  const man = () => { const v = ($('#qrManual') || {}).value; if (!v || !String(v).trim()) return; stopQrScanner(); closeModal(); openArticleFromQrText(v, 'manuel'); };
  const mb = $('#qrManualBtn'); if (mb) mb.onclick = man;
  const mi = $('#qrManual'); if (mi) mi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); man(); } });
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('unsupported');
    qrStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    const vid = $('#qrVideo'); vid.srcObject = qrStream; await vid.play();
    if (!('BarcodeDetector' in window)) {
      setQrStatus('Caméra ouverte, mais ce navigateur ne décode pas les QR codes (cas iPhone/Safari). Scannez le nouveau QR imprimé par l\'application avec la caméra native, ou collez le texte du code ci-dessous.');
      return;
    }
    let det = null;
    try { det = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { det = null; }
    if (!det) { setQrStatus('Décodage QR non disponible sur cet appareil — collez le texte du code ci-dessous, ou utilisez la caméra native sur le nouveau QR (URL).'); return; }
    setQrStatus('Caméra active — visez le QR code…');
    const loop = async () => {
      if (!qrStream) return;
      if ($('#modalBack').classList.contains('hidden')) { stopQrScanner(); return; }
      const v2 = $('#qrVideo');
      if (!v2 || !v2.videoWidth) { qrScanTimer = setTimeout(loop, 350); return; }
      try {
        const codes = await det.detect(v2);
        if (codes && codes.length && codes[0].rawValue) {
          const txt = codes[0].rawValue;
          stopQrScanner(); closeModal(); openArticleFromQrText(txt, 'caméra'); return;
        }
      } catch (e) { }
      qrScanTimer = setTimeout(loop, 220);
    };
    loop();
  } catch (e) {
    setQrStatus('Caméra indisponible (' + (e && e.name === 'NotAllowedError' ? 'autorisation refusée' : 'non compatible') + '). Collez le texte du QR ci-dessous — ou scannez le nouveau QR (URL) avec la caméra native du téléphone.');
  }
}

/* QRGEN-LIB-START — qrcode-generator 1.4.4 (MIT, kazuhikoarase) : génération QR hors-ligne, intégré pour garder un seul fichier app.js */
var qrcode=function(){function i(t,r){function a(t,r){g=function(t){for(var r=new Array(t),e=0;e<t;e+=1){r[e]=new Array(t);for(var n=0;n<t;n+=1)r[e][n]=null}return r}(l=4*u+17),e(0,0),e(l-7,0),e(0,l-7),i(),o(),v(t,r),7<=u&&h(t),null==n&&(n=w(u,f,c)),d(n,r)}var u=t,f=y[r],g=null,l=0,n=null,c=[],s={},e=function(t,r){for(var e=-1;e<=7;e+=1)if(!(t+e<=-1||l<=t+e))for(var n=-1;n<=7;n+=1)r+n<=-1||l<=r+n||(g[t+e][r+n]=0<=e&&e<=6&&(0==n||6==n)||0<=n&&n<=6&&(0==e||6==e)||2<=e&&e<=4&&2<=n&&n<=4)},o=function(){for(var t=8;t<l-8;t+=1)null==g[t][6]&&(g[t][6]=t%2==0);for(var r=8;r<l-8;r+=1)null==g[6][r]&&(g[6][r]=r%2==0)},i=function(){for(var t=B.getPatternPosition(u),r=0;r<t.length;r+=1)for(var e=0;e<t.length;e+=1){var n=t[r],o=t[e];if(null==g[n][o])for(var i=-2;i<=2;i+=1)for(var a=-2;a<=2;a+=1)g[n+i][o+a]=-2==i||2==i||-2==a||2==a||0==i&&0==a}},h=function(t){for(var r=B.getBCHTypeNumber(u),e=0;e<18;e+=1){var n=!t&&1==(r>>e&1);g[Math.floor(e/3)][e%3+l-8-3]=n}for(e=0;e<18;e+=1){n=!t&&1==(r>>e&1);g[e%3+l-8-3][Math.floor(e/3)]=n}},v=function(t,r){for(var e=f<<3|r,n=B.getBCHTypeInfo(e),o=0;o<15;o+=1){var i=!t&&1==(n>>o&1);o<6?g[o][8]=i:o<8?g[o+1][8]=i:g[l-15+o][8]=i}for(o=0;o<15;o+=1){i=!t&&1==(n>>o&1);o<8?g[8][l-o-1]=i:o<9?g[8][15-o-1+1]=i:g[8][15-o-1]=i}g[l-8][8]=!t},d=function(t,r){for(var e=-1,n=l-1,o=7,i=0,a=B.getMaskFunction(r),u=l-1;0<u;u-=2)for(6==u&&(u-=1);;){for(var f=0;f<2;f+=1)if(null==g[n][u-f]){var c=!1;i<t.length&&(c=1==(t[i]>>>o&1)),a(n,u-f)&&(c=!c),g[n][u-f]=c,-1==(o-=1)&&(i+=1,o=7)}if((n+=e)<0||l<=n){n-=e,e=-e;break}}},w=function(t,r,e){for(var n=b.getRSBlocks(t,r),o=M(),i=0;i<e.length;i+=1){var a=e[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var u=0;for(i=0;i<n.length;i+=1)u+=n[i].dataCount;if(o.getLengthInBits()>8*u)throw"code length overflow. ("+o.getLengthInBits()+">"+8*u+")";for(o.getLengthInBits()+4<=8*u&&o.put(0,4);o.getLengthInBits()%8!=0;)o.putBit(!1);for(;!(o.getLengthInBits()>=8*u||(o.put(236,8),o.getLengthInBits()>=8*u));)o.put(17,8);return function(t,r){for(var e=0,n=0,o=0,i=new Array(r.length),a=new Array(r.length),u=0;u<r.length;u+=1){var f=r[u].dataCount,c=r[u].totalCount-f;n=Math.max(n,f),o=Math.max(o,c),i[u]=new Array(f);for(var g=0;g<i[u].length;g+=1)i[u][g]=255&t.getBuffer()[g+e];e+=f;var l=B.getErrorCorrectPolynomial(c),h=C(i[u],l.getLength()-1).mod(l);a[u]=new Array(l.getLength()-1);for(g=0;g<a[u].length;g+=1){var s=g+h.getLength()-a[u].length;a[u][g]=0<=s?h.getAt(s):0}}var v=0;for(g=0;g<r.length;g+=1)v+=r[g].totalCount;var d=new Array(v),w=0;for(g=0;g<n;g+=1)for(u=0;u<r.length;u+=1)g<i[u].length&&(d[w]=i[u][g],w+=1);for(g=0;g<o;g+=1)for(u=0;u<r.length;u+=1)g<a[u].length&&(d[w]=a[u][g],w+=1);return d}(o,n)};s.addData=function(t,r){var e=null;switch(r=r||"Byte"){case"Numeric":e=x(t);break;case"Alphanumeric":e=m(t);break;case"Byte":e=L(t);break;case"Kanji":e=D(t);break;default:throw"mode:"+r}c.push(e),n=null},s.isDark=function(t,r){if(t<0||l<=t||r<0||l<=r)throw t+","+r;return g[t][r]},s.getModuleCount=function(){return l},s.make=function(){if(u<1){for(var t=1;t<40;t++){for(var r=b.getRSBlocks(t,f),e=M(),n=0;n<c.length;n++){var o=c[n];e.put(o.getMode(),4),e.put(o.getLength(),B.getLengthInBits(o.getMode(),t)),o.write(e)}var i=0;for(n=0;n<r.length;n++)i+=r[n].dataCount;if(e.getLengthInBits()<=8*i)break}u=t}a(!1,function(){for(var t=0,r=0,e=0;e<8;e+=1){a(!0,e);var n=B.getLostPoint(s);(0==e||n<t)&&(t=n,r=e)}return r}())},s.createTableTag=function(t,r){t=t||2;var e="";e+='<table style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: "+(r=void 0===r?4*t:r)+"px;",e+='">',e+="<tbody>";for(var n=0;n<s.getModuleCount();n+=1){e+="<tr>";for(var o=0;o<s.getModuleCount();o+=1)e+='<td style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: 0px;",e+=" width: "+t+"px;",e+=" height: "+t+"px;",e+=" background-color: ",e+=s.isDark(n,o)?"#000000":"#ffffff",e+=";",e+='"/>';e+="</tr>"}return e+="</tbody>",e+="</table>"},s.createSvgTag=function(t,r,e,n){var o={};"object"==typeof t&&(t=(o=t).cellSize,r=o.margin,e=o.alt,n=o.title),t=t||2,r=void 0===r?4*t:r,(e="string"==typeof e?{text:e}:e||{}).text=e.text||null,e.id=e.text?e.id||"qrcode-description":null,(n="string"==typeof n?{text:n}:n||{}).text=n.text||null,n.id=n.text?n.id||"qrcode-title":null;var i,a,u,f,c=s.getModuleCount()*t+2*r,g="";for(f="l"+t+",0 0,"+t+" -"+t+",0 0,-"+t+"z ",g+='<svg version="1.1" xmlns="http://www.w3.org/2000/svg"',g+=o.scalable?"":' width="'+c+'px" height="'+c+'px"',g+=' viewBox="0 0 '+c+" "+c+'" ',g+=' preserveAspectRatio="xMinYMin meet"',g+=n.text||e.text?' role="img" aria-labelledby="'+p([n.id,e.id].join(" ").trim())+'"':"",g+=">",g+=n.text?'<title id="'+p(n.id)+'">'+p(n.text)+"</title>":"",g+=e.text?'<description id="'+p(e.id)+'">'+p(e.text)+"</description>":"",g+='<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>',g+='<path d="',a=0;a<s.getModuleCount();a+=1)for(u=a*t+r,i=0;i<s.getModuleCount();i+=1)s.isDark(a,i)&&(g+="M"+(i*t+r)+","+u+f);return g+='" stroke="transparent" fill="black"/>',g+="</svg>"},s.createDataURL=function(o,t){o=o||2,t=void 0===t?4*o:t;var r=s.getModuleCount()*o+2*t,i=t,a=r-t;return I(r,r,function(t,r){if(i<=t&&t<a&&i<=r&&r<a){var e=Math.floor((t-i)/o),n=Math.floor((r-i)/o);return s.isDark(n,e)?0:1}return 1})},s.createImgTag=function(t,r,e){t=t||2,r=void 0===r?4*t:r;var n=s.getModuleCount()*t+2*r,o="";return o+="<img",o+=' src="',o+=s.createDataURL(t,r),o+='"',o+=' width="',o+=n,o+='"',o+=' height="',o+=n,o+='"',e&&(o+=' alt="',o+=p(e),o+='"'),o+="/>"};var p=function(t){for(var r="",e=0;e<t.length;e+=1){var n=t.charAt(e);switch(n){case"<":r+="&lt;";break;case">":r+="&gt;";break;case"&":r+="&amp;";break;case'"':r+="&quot;";break;default:r+=n}}return r};return s.createASCII=function(t,r){if((t=t||1)<2)return function(t){t=void 0===t?2:t;var r,e,n,o,i,a=1*s.getModuleCount()+2*t,u=t,f=a-t,c={"██":"█","█ ":"▀"," █":"▄","  ":" "},g={"██":"▀","█ ":"▀"," █":" ","  ":" "},l="";for(r=0;r<a;r+=2){for(n=Math.floor((r-u)/1),o=Math.floor((r+1-u)/1),e=0;e<a;e+=1)i="█",u<=e&&e<f&&u<=r&&r<f&&s.isDark(n,Math.floor((e-u)/1))&&(i=" "),u<=e&&e<f&&u<=r+1&&r+1<f&&s.isDark(o,Math.floor((e-u)/1))?i+=" ":i+="█",l+=t<1&&f<=r+1?g[i]:c[i];l+="\n"}return a%2&&0<t?l.substring(0,l.length-a-1)+Array(1+a).join("▀"):l.substring(0,l.length-1)}(r);t-=1,r=void 0===r?2*t:r;var e,n,o,i,a=s.getModuleCount()*t+2*r,u=r,f=a-r,c=Array(t+1).join("██"),g=Array(t+1).join("  "),l="",h="";for(e=0;e<a;e+=1){for(o=Math.floor((e-u)/t),h="",n=0;n<a;n+=1)i=1,u<=n&&n<f&&u<=e&&e<f&&s.isDark(o,Math.floor((n-u)/t))&&(i=0),h+=i?c:g;for(o=0;o<t;o+=1)l+=h+"\n"}return l.substring(0,l.length-1)},s.renderTo2dContext=function(t,r){r=r||2;for(var e=s.getModuleCount(),n=0;n<e;n++)for(var o=0;o<e;o++)t.fillStyle=s.isDark(n,o)?"black":"white",t.fillRect(n*r,o*r,r,r)},s}i.stringToBytes=(i.stringToBytesFuncs={default:function(t){for(var r=[],e=0;e<t.length;e+=1){var n=t.charCodeAt(e);r.push(255&n)}return r}}).default,i.createStringToBytes=function(u,f){var i=function(){function t(){var t=r.read();if(-1==t)throw"eof";return t}for(var r=S(u),e=0,n={};;){var o=r.read();if(-1==o)break;var i=t(),a=t()<<8|t();n[String.fromCharCode(o<<8|i)]=a,e+=1}if(e!=f)throw e+" != "+f;return n}(),a="?".charCodeAt(0);return function(t){for(var r=[],e=0;e<t.length;e+=1){var n=t.charCodeAt(e);if(n<128)r.push(n);else{var o=i[t.charAt(e)];"number"==typeof o?(255&o)==o?r.push(o):(r.push(o>>>8),r.push(255&o)):r.push(a)}}return r}};var r,t,a=1,u=2,o=4,f=8,y={L:1,M:0,Q:3,H:2},e=0,n=1,c=2,g=3,l=4,h=5,s=6,v=7,B=(r=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],(t={}).getBCHTypeInfo=function(t){for(var r=t<<10;0<=d(r)-d(1335);)r^=1335<<d(r)-d(1335);return 21522^(t<<10|r)},t.getBCHTypeNumber=function(t){for(var r=t<<12;0<=d(r)-d(7973);)r^=7973<<d(r)-d(7973);return t<<12|r},t.getPatternPosition=function(t){return r[t-1]},t.getMaskFunction=function(t){switch(t){case e:return function(t,r){return(t+r)%2==0};case n:return function(t,r){return t%2==0};case c:return function(t,r){return r%3==0};case g:return function(t,r){return(t+r)%3==0};case l:return function(t,r){return(Math.floor(t/2)+Math.floor(r/3))%2==0};case h:return function(t,r){return t*r%2+t*r%3==0};case s:return function(t,r){return(t*r%2+t*r%3)%2==0};case v:return function(t,r){return(t*r%3+(t+r)%2)%2==0};default:throw"bad maskPattern:"+t}},t.getErrorCorrectPolynomial=function(t){for(var r=C([1],0),e=0;e<t;e+=1)r=r.multiply(C([1,w.gexp(e)],0));return r},t.getLengthInBits=function(t,r){if(1<=r&&r<10)switch(t){case a:return 10;case u:return 9;case o:case f:return 8;default:throw"mode:"+t}else if(r<27)switch(t){case a:return 12;case u:return 11;case o:return 16;case f:return 10;default:throw"mode:"+t}else{if(!(r<41))throw"type:"+r;switch(t){case a:return 14;case u:return 13;case o:return 16;case f:return 12;default:throw"mode:"+t}}},t.getLostPoint=function(t){for(var r=t.getModuleCount(),e=0,n=0;n<r;n+=1)for(var o=0;o<r;o+=1){for(var i=0,a=t.isDark(n,o),u=-1;u<=1;u+=1)if(!(n+u<0||r<=n+u))for(var f=-1;f<=1;f+=1)o+f<0||r<=o+f||0==u&&0==f||a==t.isDark(n+u,o+f)&&(i+=1);5<i&&(e+=3+i-5)}for(n=0;n<r-1;n+=1)for(o=0;o<r-1;o+=1){var c=0;t.isDark(n,o)&&(c+=1),t.isDark(n+1,o)&&(c+=1),t.isDark(n,o+1)&&(c+=1),t.isDark(n+1,o+1)&&(c+=1),0!=c&&4!=c||(e+=3)}for(n=0;n<r;n+=1)for(o=0;o<r-6;o+=1)t.isDark(n,o)&&!t.isDark(n,o+1)&&t.isDark(n,o+2)&&t.isDark(n,o+3)&&t.isDark(n,o+4)&&!t.isDark(n,o+5)&&t.isDark(n,o+6)&&(e+=40);for(o=0;o<r;o+=1)for(n=0;n<r-6;n+=1)t.isDark(n,o)&&!t.isDark(n+1,o)&&t.isDark(n+2,o)&&t.isDark(n+3,o)&&t.isDark(n+4,o)&&!t.isDark(n+5,o)&&t.isDark(n+6,o)&&(e+=40);var g=0;for(o=0;o<r;o+=1)for(n=0;n<r;n+=1)t.isDark(n,o)&&(g+=1);return e+=Math.abs(100*g/r/r-50)/5*10},t);function d(t){for(var r=0;0!=t;)r+=1,t>>>=1;return r}var w=function(){for(var r=new Array(256),e=new Array(256),t=0;t<8;t+=1)r[t]=1<<t;for(t=8;t<256;t+=1)r[t]=r[t-4]^r[t-5]^r[t-6]^r[t-8];for(t=0;t<255;t+=1)e[r[t]]=t;var n={glog:function(t){if(t<1)throw"glog("+t+")";return e[t]},gexp:function(t){for(;t<0;)t+=255;for(;256<=t;)t-=255;return r[t]}};return n}();function C(n,o){if(void 0===n.length)throw n.length+"/"+o;var r=function(){for(var t=0;t<n.length&&0==n[t];)t+=1;for(var r=new Array(n.length-t+o),e=0;e<n.length-t;e+=1)r[e]=n[e+t];return r}(),i={getAt:function(t){return r[t]},getLength:function(){return r.length},multiply:function(t){for(var r=new Array(i.getLength()+t.getLength()-1),e=0;e<i.getLength();e+=1)for(var n=0;n<t.getLength();n+=1)r[e+n]^=w.gexp(w.glog(i.getAt(e))+w.glog(t.getAt(n)));return C(r,0)},mod:function(t){if(i.getLength()-t.getLength()<0)return i;for(var r=w.glog(i.getAt(0))-w.glog(t.getAt(0)),e=new Array(i.getLength()),n=0;n<i.getLength();n+=1)e[n]=i.getAt(n);for(n=0;n<t.getLength();n+=1)e[n]^=w.gexp(w.glog(t.getAt(n))+r);return C(e,0).mod(t)}};return i}function p(){var e=[],o={writeByte:function(t){e.push(255&t)},writeShort:function(t){o.writeByte(t),o.writeByte(t>>>8)},writeBytes:function(t,r,e){r=r||0,e=e||t.length;for(var n=0;n<e;n+=1)o.writeByte(t[n+r])},writeString:function(t){for(var r=0;r<t.length;r+=1)o.writeByte(t.charCodeAt(r))},toByteArray:function(){return e},toString:function(){var t="";t+="[";for(var r=0;r<e.length;r+=1)0<r&&(t+=","),t+=e[r];return t+="]"}};return o}var k,A,b=(k=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],(A={}).getRSBlocks=function(t,r){var e=function(t,r){switch(r){case y.L:return k[4*(t-1)+0];case y.M:return k[4*(t-1)+1];case y.Q:return k[4*(t-1)+2];case y.H:return k[4*(t-1)+3];default:return}}(t,r);if(void 0===e)throw"bad rs block @ typeNumber:"+t+"/errorCorrectionLevel:"+r;for(var n,o,i=e.length/3,a=[],u=0;u<i;u+=1)for(var f=e[3*u+0],c=e[3*u+1],g=e[3*u+2],l=0;l<f;l+=1)a.push((n=g,o=void 0,(o={}).totalCount=c,o.dataCount=n,o));return a},A),M=function(){var e=[],n=0,o={getBuffer:function(){return e},getAt:function(t){var r=Math.floor(t/8);return 1==(e[r]>>>7-t%8&1)},put:function(t,r){for(var e=0;e<r;e+=1)o.putBit(1==(t>>>r-e-1&1))},getLengthInBits:function(){return n},putBit:function(t){var r=Math.floor(n/8);e.length<=r&&e.push(0),t&&(e[r]|=128>>>n%8),n+=1}};return o},x=function(t){var r=a,n=t,e={getMode:function(){return r},getLength:function(t){return n.length},write:function(t){for(var r=n,e=0;e+2<r.length;)t.put(o(r.substring(e,e+3)),10),e+=3;e<r.length&&(r.length-e==1?t.put(o(r.substring(e,e+1)),4):r.length-e==2&&t.put(o(r.substring(e,e+2)),7))}},o=function(t){for(var r=0,e=0;e<t.length;e+=1)r=10*r+i(t.charAt(e));return r},i=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);throw"illegal char :"+t};return e},m=function(t){var r=u,n=t,e={getMode:function(){return r},getLength:function(t){return n.length},write:function(t){for(var r=n,e=0;e+1<r.length;)t.put(45*o(r.charAt(e))+o(r.charAt(e+1)),11),e+=2;e<r.length&&t.put(o(r.charAt(e)),6)}},o=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);if("A"<=t&&t<="Z")return t.charCodeAt(0)-"A".charCodeAt(0)+10;switch(t){case" ":return 36;case"$":return 37;case"%":return 38;case"*":return 39;case"+":return 40;case"-":return 41;case".":return 42;case"/":return 43;case":":return 44;default:throw"illegal char :"+t}};return e},L=function(t){var r=o,e=i.stringToBytes(t),n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=0;r<e.length;r+=1)t.put(e[r],8)}};return n},D=function(t){var r=f,e=i.stringToBytesFuncs.SJIS;if(!e)throw"sjis not supported.";!function(){var t=e("友");if(2!=t.length||38726!=(t[0]<<8|t[1]))throw"sjis not supported."}();var o=e(t),n={getMode:function(){return r},getLength:function(t){return~~(o.length/2)},write:function(t){for(var r=o,e=0;e+1<r.length;){var n=(255&r[e])<<8|255&r[e+1];if(33088<=n&&n<=40956)n-=33088;else{if(!(57408<=n&&n<=60351))throw"illegal char at "+(e+1)+"/"+n;n-=49472}n=192*(n>>>8&255)+(255&n),t.put(n,13),e+=2}if(e<r.length)throw"illegal char at "+(e+1)}};return n},S=function(t){var e=t,n=0,o=0,i=0,r={read:function(){for(;i<8;){if(n>=e.length){if(0==i)return-1;throw"unexpected end of file./"+i}var t=e.charAt(n);if(n+=1,"="==t)return i=0,-1;t.match(/^\s$/)||(o=o<<6|a(t.charCodeAt(0)),i+=6)}var r=o>>>i-8&255;return i-=8,r}},a=function(t){if(65<=t&&t<=90)return t-65;if(97<=t&&t<=122)return t-97+26;if(48<=t&&t<=57)return t-48+52;if(43==t)return 62;if(47==t)return 63;throw"c:"+t};return r},I=function(t,r,e){for(var n=function(t,r){var n=t,o=r,l=new Array(t*r),e={setPixel:function(t,r,e){l[r*n+t]=e},write:function(t){t.writeString("GIF87a"),t.writeShort(n),t.writeShort(o),t.writeByte(128),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(255),t.writeByte(255),t.writeByte(255),t.writeString(","),t.writeShort(0),t.writeShort(0),t.writeShort(n),t.writeShort(o),t.writeByte(0);var r=i(2);t.writeByte(2);for(var e=0;255<r.length-e;)t.writeByte(255),t.writeBytes(r,e,255),e+=255;t.writeByte(r.length-e),t.writeBytes(r,e,r.length-e),t.writeByte(0),t.writeString(";")}},i=function(t){for(var r=1<<t,e=1+(1<<t),n=t+1,o=h(),i=0;i<r;i+=1)o.add(String.fromCharCode(i));o.add(String.fromCharCode(r)),o.add(String.fromCharCode(e));var a=p(),u=function(t){var e=t,n=0,o=0,r={write:function(t,r){if(t>>>r!=0)throw"length over";for(;8<=n+r;)e.writeByte(255&(t<<n|o)),r-=8-n,t>>>=8-n,n=o=0;o|=t<<n,n+=r},flush:function(){0<n&&e.writeByte(o)}};return r}(a);u.write(r,n);var f=0,c=String.fromCharCode(l[f]);for(f+=1;f<l.length;){var g=String.fromCharCode(l[f]);f+=1,o.contains(c+g)?c+=g:(u.write(o.indexOf(c),n),o.size()<4095&&(o.size()==1<<n&&(n+=1),o.add(c+g)),c=g)}return u.write(o.indexOf(c),n),u.write(e,n),u.flush(),a.toByteArray()},h=function(){var r={},e=0,n={add:function(t){if(n.contains(t))throw"dup key:"+t;r[t]=e,e+=1},size:function(){return e},indexOf:function(t){return r[t]},contains:function(t){return void 0!==r[t]}};return n};return e}(t,r),o=0;o<r;o+=1)for(var i=0;i<t;i+=1)n.setPixel(i,o,e(i,o));var a=p();n.write(a);for(var u=function(){function e(t){a+=String.fromCharCode(r(63&t))}var n=0,o=0,i=0,a="",t={},r=function(t){if(t<0);else{if(t<26)return 65+t;if(t<52)return t-26+97;if(t<62)return t-52+48;if(62==t)return 43;if(63==t)return 47}throw"n:"+t};return t.writeByte=function(t){for(n=n<<8|255&t,o+=8,i+=1;6<=o;)e(n>>>o-6),o-=6},t.flush=function(){if(0<o&&(e(n<<6-o),o=n=0),i%3!=0)for(var t=3-i%3,r=0;r<t;r+=1)a+="="},t.toString=function(){return a},t}(),f=a.toByteArray(),c=0;c<f.length;c+=1)u.writeByte(f[c]);return u.flush(),"data:image/gif;base64,"+u};return i}();qrcode.stringToBytesFuncs["UTF-8"]=function(t){return function(t){for(var r=[],e=0;e<t.length;e++){var n=t.charCodeAt(e);n<128?r.push(n):n<2048?r.push(192|n>>6,128|63&n):n<55296||57344<=n?r.push(224|n>>12,128|n>>6&63,128|63&n):(e++,n=65536+((1023&n)<<10|1023&t.charCodeAt(e)),r.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|63&n))}return r}(t)},function(t){"function"==typeof define&&define.amd?define([],t):"object"==typeof exports&&(module.exports=t())}(function(){return qrcode});
/* QRGEN-LIB-END */
