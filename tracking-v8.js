/* MMI Production — V8.0 Smart Industrial Tracking
 * Frontend-only view. Uses existing article fields and existing fiche workflow.
 */
'use strict';
function trackingV8Status(a) {
  const s = a.statut || computeStatut(a);
  if (s === 'Bloqué') return 'blocked';
  if (s === 'Terminé' || s === 'Sorti' || s === 'Exporté') return 'done';
  if (s === 'En cours') return 'active';
  return 'planned';
}
function trackingV8Stage(label, raw) {
  const v = String(raw || '').trim();
  let cls = '', shown = v || 'À lancer';
  if (v === 'Terminé' || v === 'Sans soudure' || v === 'Sans dressage') cls = 'done';
  else if (v === 'En cours' || v === 'En attente') cls = 'running';
  else if (v === 'Bloqué') cls = 'blocked';
  return '<div class="tracking-stage '+cls+'"><span>'+esc(label)+'</span><b>'+esc(shown)+'</b></div>';
}
function trackingV8RenderCard(a) {
  const q = Number(a.qte), qf = Number(a.qteFabriquee);
  const validQ = Number.isFinite(q) && q > 0;
  const made = Number.isFinite(qf) && qf >= 0 ? qf : 0;
  const pct = validQ ? Math.max(0,Math.min(100,Math.round(made/q*100))) : 0;
  const remain = validQ ? Math.max(0,q-made) : null;
  const status = a.statut || computeStatut(a);
  const late = isLate(a), blocked = status === 'Bloqué';
  const due = a.dateExigee ? fmtFR(a.dateExigee) : '—';
  const qty = validQ ? (made+' / '+q+' u') : (String(a.qteFabriquee || '—')+' / '+String(a.qte || '—'));
  const laser = a.laser === 'Oui' || a.cintrage === 'Oui';
  const stages = [
    trackingV8Stage('Cintrage', laser ? (a.cintrageStatut || (a.cintrage === 'Oui' ? 'À suivre' : '—')) : '—'),
    trackingV8Stage('Soudure', a.soudure || '—'),
    trackingV8Stage('Dressage', a.dressage || '—'),
    trackingV8Stage('Fabrication', a.fabTerminee === 'Oui' || (validQ && made >= q) ? 'Terminé' : (made > 0 ? 'En cours' : 'À lancer'))
  ].join('');
  return '<article class="tracking-card'+(late?' is-late':'')+(blocked?' is-blocked':'')+'" data-fiche="'+esc(a.id)+'" tabindex="0" role="button" aria-label="Ouvrir la fiche '+esc(a.of || a.article)+'">'+
    '<div class="tracking-card-top"><div><div class="tracking-code">OF '+esc(a.of || '—')+' · BCI '+esc(a.bci || '—')+'</div><h3>'+esc(a.article || 'Article sans désignation')+'</h3></div>'+statutBadge(a)+'</div>'+
    '<div class="tracking-meta"><span>Atelier : <b>'+esc(a.atelier || 'Non affecté')+'</b></span><span>Échéance : <b>'+due+'</b></span>'+(late?'<span class="badge late">En retard</span>':'')+'</div>'+
    '<div class="tracking-qty"><span>Fabriqué : '+esc(qty)+'</span><span>'+pct+'%'+(remain!==null?' · reste '+remain:'')+'</span></div>'+
    '<div class="tracking-progress" aria-label="Avancement '+pct+'%"><i style="width:'+pct+'%"></i></div>'+
    '<div class="tracking-stages">'+stages+'</div>'+
    '<div class="tracking-meta"><span>Début : <b>'+fmtFR(a.dateDebut)+'</b></span><span>Fin : <b>'+fmtFR(a.dateFin)+'</b></span><span>Sortie : <b>'+fmtFR(a.dateSortie)+'</b></span></div>'+
    '</article>';
}
function renderTrackingV8() {
  const host = $('#trackingBoard'); if (!host || !state.profile) return;
  const role = state.profile.role;
  let list = state.articles.slice();
  if (role === 'atelier') list = list.filter(a => normText(a.atelier) === normText(state.profile.atelier));
  const search = ($('#trackingSearch') || {}).value || '';
  const filter = ($('#trackingFilter') || {}).value || 'all';
  const q = normText(search);
  if (q) list = list.filter(a => [a.of,a.bci,a.article,a.id,a.couleur].some(v => normText(v).includes(q)));
  if (filter === 'active') list = list.filter(a => trackingV8Status(a) === 'active');
  if (filter === 'blocked') list = list.filter(a => trackingV8Status(a) === 'blocked');
  if (filter === 'late') list = list.filter(isLate);
  if (filter === 'done') list = list.filter(a => trackingV8Status(a) === 'done');
  list.sort((a,b) => Number(isLate(b))-Number(isLate(a)) || String(a.dateExigee || '9999').localeCompare(String(b.dateExigee || '9999')));
  const base = role === 'atelier' ? state.articles.filter(a => normText(a.atelier) === normText(state.profile.atelier)) : state.articles;
  const total = base.length, active = base.filter(a=>trackingV8Status(a)==='active').length;
  const blocked = base.filter(a=>trackingV8Status(a)==='blocked').length, done = base.filter(a=>trackingV8Status(a)==='done').length;
  const late = base.filter(isLate).length;
  const pct = total ? Math.round(base.reduce((n,a)=>n+(Number(a.qte)>0?Math.min(100,Math.max(0,(Number(a.qteFabriquee)||0)/Number(a.qte)*100)):0),0)/total) : 0;
  $('#trackingKpis').innerHTML = [
    ['Articles',total,''],['En cours',active,'blue'],['Terminés',done,'green'],['Bloqués',blocked,'amber'],['Retards',late,'red']
  ].map(x=>'<div class="tracking-kpi '+x[2]+'"><b>'+x[1]+'</b><span>'+x[0]+'</span></div>').join('');
  const sync = $('#trackingSync');
  if(sync) sync.textContent = 'Dernière actualisation : '+(state.loadedAt ? new Date(state.loadedAt).toLocaleString('fr-FR') : '—')+' · File locale : '+getQueue().length;
  const summary = $('#trackingSummary');
  if(summary) summary.textContent = list.length+' article(s) affiché(s) · Avancement moyen des quantités : '+pct+'%'+(role==='atelier'?' · '+state.profile.atelier:'');
  host.innerHTML = list.length ? list.map(trackingV8RenderCard).join('') : '<div class="tracking-empty">Aucun article ne correspond à ces filtres.</div>';
}
(function initTrackingV8(){
  document.addEventListener('input',e=>{if(e.target && e.target.id==='trackingSearch') renderTrackingV8();});
  document.addEventListener('change',e=>{if(e.target && e.target.id==='trackingFilter') renderTrackingV8();});
  document.addEventListener('click',e=>{
    if(e.target && e.target.id==='trackingRefresh'){loadData(true,true);return;}
    const card=e.target.closest && e.target.closest('.tracking-card');
    if(card && e.target.tagName!=='BUTTON') openFiche(card.dataset.fiche);
  });
  document.addEventListener('keydown',e=>{
    if((e.key==='Enter'||e.key===' ') && e.target && e.target.classList && e.target.classList.contains('tracking-card')){e.preventDefault();openFiche(e.target.dataset.fiche);}
  });
})();
