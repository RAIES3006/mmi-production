/* Navigation téléphone : menu ☰ + barre du bas */
(function () {
  const $1 = s => document.querySelector(s);
  const side = $1('.sidebar'), top = $1('.topbar2');
  if (!side || !top) return;
  const burger = document.createElement('button');
  burger.className = 'iconbtn2 m-only'; burger.textContent = '☰';
  burger.setAttribute('aria-label', 'Menu'); top.prepend(burger);
  const shade = document.createElement('div'); shade.className = 'm-shade';
  const bar = document.createElement('nav'); bar.className = 'm-bar m-only';
  const toggle = open => document.body.classList.toggle('m-open', open);
  const click = s => { const e = $1(s); if (e) e.click(); };
  const mine = () => [...side.querySelectorAll('[data-view="atelier"]')]
    .find(b => b.offsetParent !== null || getComputedStyle(b).display !== 'none');
  [['Atelier', () => { const b = mine(); b ? b.click() : toggle(true); }],
   ['Recherche', () => click('[data-view="recherche"]')],
   ['Scanner QR', () => click('#qrBtn')],
   ['Alertes', () => click('#alertsBtn')]
  ].forEach(([label, fn]) => {
    const b = document.createElement('button'); b.textContent = label;
    b.onclick = () => { toggle(false); fn(); }; bar.appendChild(b);
  });
  $1('.layout').append(shade, bar);
  burger.onclick = () => toggle(true);
  shade.onclick = () => toggle(false);
  side.addEventListener('click', e => { if (e.target.closest('[data-view]')) toggle(false); });
})();

/* Cartes atelier sur téléphone : actions en haut, saisie détaillée repliée */
(function () {
  const add = () => document.querySelectorAll('.acard .body').forEach(body => {
    if (body.querySelector('.m-more-btn')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn m-only m-more-btn'; b.textContent = 'Saisie détaillée ▾';
    b.onclick = () => { const open = body.classList.toggle('m-more'); b.textContent = open ? 'Masquer la saisie ▴' : 'Saisie détaillée ▾'; };
    body.appendChild(b);
  });
  new MutationObserver(add).observe(document.body, { childList: true, subtree: true });
  add();
})();
