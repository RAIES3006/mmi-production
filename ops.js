/* Suivi cintrage / soudure laser : Démarrer · En cours · Terminé + nom de l'ouvrier */
(function () {
  const OP = [
    { t: 'Cintrage', on: 'cintrage', st: 'cintrageStatut', w: 'cintrageOuvrier', fs: 'Statut cintrage', fw: 'Ouvrier cintrage', d: 'cintrageDebut', f: 'cintrageFin' },
    { t: 'Soudure laser', on: 'laser', st: 'laserStatut', w: 'laserOuvrier', fs: 'Statut laser', fw: 'Ouvrier laser', d: 'laserDebut', f: 'laserFin' }
  ];
  OP.forEach(o => { FIELD_CAMEL[o.fw] = o.w; });
  document.head.insertAdjacentHTML('beforeend', '<style>.acard .body>.suivi{display:block!important}.acard .body:has(>.suivi)>.m-more-btn{display:none!important}</style>');
  const inOps = () => state.atelierCourant === '__LASER_OP__';
  const active = a => OP.filter(o => a[o.on] === 'Oui');
  const names = () => {
    const all = state.workers || {}, mine = state.profile && all[state.profile.atelier];
    return mine && mine.length ? mine : [...new Set([].concat(...Object.values(all)))];
  };
  const panel = (a, o, i) => {
    const st = a[o.st] || 'Pas commencé', who = a[o.w] || '', list = names();
    if (who && !list.includes(who)) list.push(who);
    const color = { 'En cours': '#d97706', 'Terminé': '#16a34a', 'Bloqué': '#dc2626' }[st] || '#64748b';
    const btn = (s, label) => '<button type="button" class="btn big" data-i="' + i + '" data-s="' + s + '"' + (st === s ? ' style="background:' + color + ';color:#fff"' : '') + '>' + label + '</button>';
    return '<div class="laser-box suivi"><div class="laser-title">' + o.t + ' · <span style="color:' + color + '">' + esc(st) + '</span></div>' +
      (a[o.d] ? '<div class="small muted">Semaines ' + esc(a[o.d]) + ' → ' + esc(a[o.f] || '—') + '</div>' : '') +
      '<label class="f">Ouvrier</label><select data-w="' + i + '" style="width:100%;min-height:44px"><option value="">— choisir —</option>' +
      list.map(n => '<option' + (n === who ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px">' +
      btn('En cours', st === 'En cours' ? 'En cours' : 'Démarrer') + btn('Terminé', 'Terminé') + btn('Bloqué', 'Bloqué') + '</div></div>';
  };

  const card0 = atelierCardHTML, wire0 = wireAtelierCards, tab0 = atelierTabOf;
  atelierTabOf = function (a) {
    if (!inOps()) return tab0(a);
    const s = active(a).map(o => a[o.st]);
    if (s.includes('Bloqué')) return 'bloques';
    if (s.length && s.every(x => x === 'Terminé')) return 'termines';
    return s.some(x => x === 'En cours' || x === 'Terminé') ? 'encours' : 'todo';
  };
  atelierCardHTML = function (a) {
    if (!inOps()) return card0(a);
    const box = document.createElement('div');
    box.innerHTML = card0(a);
    const body = box.querySelector('.body');
    [...body.children].forEach(e => { if (!e.matches('h4,dl.kv')) e.remove(); });
    body.insertAdjacentHTML('beforeend', OP.map((o, i) => a[o.on] === 'Oui' ? panel(a, o, i) : '').join(''));
    return box.innerHTML;
  };
  wireAtelierCards = function () {
    if (!inOps()) return wire0();
    $$('#atelierCards .acard').forEach(card => {
      const id = card.dataset.card, find = () => state.articles.find(x => x.id === id);
      const ph = card.querySelector('img.js-photo'); if (ph) ph.onclick = () => openLightbox(find());
      const send = async (o, fields, label) => {
        const y = window.scrollY;
        await saveArticle(id, fields, label);
        state.atelierTab = atelierTabOf(find()); state.pages.atelier = 1;
        renderAtelierPreserveScroll(y);
      };
      card.querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
        const o = OP[b.dataset.i], who = card.querySelector('[data-w="' + b.dataset.i + '"]').value, s = b.dataset.s;
        if (!who && s !== 'Bloqué') return toast('Choisissez d’abord le nom de l’ouvrier.', 'err', 4000);
        if (s === 'Terminé' && b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirmer ?'; return; }
        send(o, { [o.fs]: s, [o.fw]: who }, o.t + ' : ' + s + (who ? ' (' + who + ')' : ''));
      });
    });
  };
})();
