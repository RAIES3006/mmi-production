# Guide d'installation — Plateforme de production MMI

**Moderne Métal International · Tôlerie Industrielle** — Planification et suivi de production
Frontend HTML/CSS/JS (GitHub Pages, PWA) · Backend Google Apps Script · Source unique : la feuille **DONNE** de votre Google Sheet « Planning de production MMI » (3 620 articles constatés le 28/12/2026).

> **Durée totale : ~20 minutes.** Suivez les étapes dans l'ordre. Après chaque étape, faites la vérification indiquée avant de continuer.

---

## ⚠ À lire d'abord — constat important sur votre Sheet (28/12/2026)

En inspectant votre feuille **DONNE**, j'ai constaté qu'elle est **alimentée par des formules `IMPORTRANGE`** (ligne d'ancrage 2, colonnes A, C, D, E, F, I…) vers d'autres fichiers (Tableau de Bord, photos, suivi tôlerie).

**Conséquence directe :** si les fichiers sources sont **triés**, ou si des lignes sont **insérées/supprimées au milieu**, les lignes de DONNE peuvent **se décaler**. Or les ID de la plateforme sont *figés sur la ligne* : ils ne « suivraient » plus les articles.

Règles à respecter :
1. **Ne triez jamais DONNE**, n'insérez pas de lignes au milieu de DONNE.
2. Les nouveaux articles doivent arriver **en fin de source** uniquement.
3. Testez toujours d'abord sur une **copie** du Sheet (Étape 1).
4. `setup()` détecte cet import et **refuse de générer les ID** tant que vous n'avez pas confirmé le risque (Étape 3). Ceci est volontaire.

La plateforme ne modifie **jamais** les colonnes A→I (elles restent pilotées par vos formules/imports). Elle écrit uniquement à droite (colonnes créées par `setup()`), repérées **par leur en-tête**, jamais par lettre ni par numéro de ligne.

---

## Structure des fichiers livrés

| Fichier | Rôle |
|---|---|
| `index.html` | Page principale (connexion, tableau de bord, planification, atelier, recherche, analyses, anomalies, paramètres) |
| `style.css` | Design industriel, mode clair/sombre, mobile |
| `app.js` | Toute la logique : API, photos Drive, file hors-ligne, exports Excel/PDF |
| `config.js` | **Seul fichier à modifier** après déploiement : l'URL de l'API Apps Script |
| `manifest.webmanifest` + `sw.js` | Installation PWA (écran d'accueil téléphone) |
| `assets/logo.png`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` | Votre logo MMI + icônes d'application générées |
| `apps-script/Code.gs` | Backend à déployer dans le Sheet (à ne pas publier sur GitHub Pages) |
| `apps-script/appsscript.json` | Manifest Apps Script si vous utilisez `clasp` (optionnel) |
| `GUIDE-INSTALLATION.md` | Ce guide |

Aucun code d'accès, aucun nom d'ouvrier « en dur » côté production : les codes, ateliers et ouvriers vivent dans les **Script Properties** (Étape 2) et sont modifiables depuis l'application (Paramètres, administrateur).

---

## Étape 1 — Copie de test + audit de DONNE

1. Ouvrez votre Google Sheet **« Planning de production MMI »**.
2. **Fichier → Faire une copie** → nommez-la p. ex. `Planning de production MMI — TEST`.
3. Dans la **copie**, ouvrez **Extensions → Apps Script**.
4. Collez le contenu de `apps-script/Code.gs` (remplacez tout), enregistrez 💾.

**Vérification :** dans Apps Script, exécutez la fonction **`auditDonneMenu`** (menu déroulant des fonctions, en haut) → **Exécutions** : vous devez voir le rapport (lignes, photos absentes, Qté vides, dates incohérentes, N°OF vides/doublonnés, `importInfo`). Sur votre Sheet actuel, attendez-vous à : 3 620 lignes, import détecté, et des anomalies du type de la ligne 1 (date réelle d'export 06/02/2025 antérieure de plusieurs mois à la date exigée 27/01/2026), des photos absentes en fin de liste (col. D vide), des N°OF vides.

---

## Étape 2 — `setup()` : colonnes de suivi + codes d'accès

Dans Apps Script (sur la copie d'abord, puis sur le vrai Sheet) :

1. Exécutez **`setup()`**. Autorisez les accès demandés (Sheet + Drive pour les photos).
2. Une fenêtre de confirmation s'affiche. Points attendus :
   - les colonnes de droite sont créées dans DONNE : `ID, Atelier, Priorité, Semaine début prévue, Semaine fin prévue, Soudure, Assembleurs, Soudeurs, Dressage, Date début réelle, Date fin réelle, Date de sortie atelier, Qté fabriquée, Fabrication terminée, Remarques, Historique, Dernière modification` ;
   - ⚠ un avertissement « DONNE est alimentée par IMPORTRANGE… » (normal vu le constat ci-dessus) : les ID ne sont **pas** encore générés.
3. **Changez les codes par défaut** : ⚙️ *Paramètres du projet* → *Propriétés du script* :
   - `ADMIN_CODE` (ex. un mot de passe long propre à vous) ;
   - `VISITOR_CODE` ;
   - `ATELIER_CODES` au format JSON, un code par atelier, p. ex. :
     `{"Atelier A":"…","Atelier B":"…","Atelier C":"…","Cintrage et soudure laser":"…"}`
   - `ATELIERS` et `WORKERS` sont déjà initialisés (vos listes initiales) : vous pourrez les modifier ensuite dans l'application → Paramètres.

> **💡 Méthode plus simple pour les codes (recommandée) :** lancez la fonction **`setupCodesSheet`** dans Apps Script — un nouvel onglet **CODES_ACCES** apparaît dans le Sheet. Écrivez le nom de chaque personne et son code dans la colonne Code (ajoutez des lignes pour plusieurs personnes dans le même atelier). La plateforme lit les codes depuis cette feuille dès qu'elle contient des codes. ⚠️ Quiconque peut ouvrir le Sheet voit les codes : limitez le partage du fichier aux personnes de confiance.

4. **Ne mettez jamais ces codes dans GitHub** (ni dans `config.js`).

**Vérification :** les en-têtes des nouvelles colonnes sont en rouge (couleur MMI), la ligne 1 est figée, les listes déroulantes (Priorité, Soudure, Dressage…) existent sur les nouvelles colonnes. Colonnes A→I inchangées.

> 💡 **Astuce :** un menu **« MMI Production »** apparaît dans la barre du Sheet (recharger la page) : Installer/setup, Générer les ID manquants, Audit.

---

## Étape 3 — Génération des ID (décision à prendre en connaissance de cause)

Les ID (`MMI-000001`, `MMI-000002`…) identifient chaque ligne de façon stable côté plateforme. Le **N°OF ne sert jamais d'identifiant** (souvent vide, parfois dupliqué — constaté dans votre Sheet).

1. Sur la **copie de test**, exécutez **`setupGenerateIdsForce()`** : les ID sont créés pour toutes les lignes ayant un article/BCI.
2. **Vérification sur la copie :** les ID sont remplis en colonne ID, aucun ID en double, colonnes A→I intactes.
3. Si le test est OK et que vos sources n'ajoutent des lignes **qu'en fin** (pas de tri, pas d'insertion au milieu) : répétez sur le **vrai Sheet** : `setup()` (si pas déjà fait) puis `setupGenerateIdsForce()`.
4. Quand de nouvelles lignes arriveront en fin de source : menu Sheet **« MMI Production → Générer les ID manquants »**, ou application → Paramètres (admin) → *Générer les ID manquants*. C'est idempotent : seuls les ID manquants sont créés.

> Si, un jour, vous devez trier ou réinsérer au milieu dans les sources : **régénérez proprement** — faites une copie, videz la colonne ID + les colonnes de suivi sur la copie, relancez la génération, puis seulement ensuite replanifiez. Ne mélangez jamais deux générations.

---

## Étape 4 — Déployer l'API Apps Script (Web App)

1. Dans Apps Script : **Déployer → Nouveau déploiement** → type **Application Web**.
2. Description : `MMI Production API v1`.
3. **Exécuter en tant que : Moi** (le propriétaire du Sheet — c'est ce compte qui lira Drive pour les photos privées).
4. **Qui peut accéder : Tout le monde** (*ANYONE_ANONYMOUS*) : indispensable pour que GitHub Pages (domaine différent) puisse appeler l'API sans connexion Google. **La sécurité est assurée par vos codes**, revérifiés côté serveur à chaque appel.
5. **Déployer**, autorisez si demandé, puis copiez l'URL : `https://script.google.com/macros/s/XXXX/exec`

**Vérification :** ouvrez dans le navigateur `…/exec?action=ping` → vous devez obtenir `{"ok":true,"app":"MMI Production",…}`.
(Pour les mises à jour du code : **Déployer → Gérer les déploiements → nouvelle version**, sinon l'URL continue de servir l'ancienne version.)

---

## Étape 5 — Publier le site sur GitHub Pages

1. Créez un dépôt GitHub (public de préférence pour Pages gratuit ; pensez-y : le site est public, mais **vos données restent protégées par les codes** et les photos passent par Apps Script).
2. Déposez à la **racine** du dépôt : `index.html`, `style.css`, `app.js`, `config.js`, `manifest.webmanifest`, `sw.js`, `assets/…`, `.nojekyll`, `GUIDE-INSTALLATION.md`, `README.md`. (Le dossier `apps-script/` peut rester dans le dépôt comme référence — il n'est pas servi comme site.)
3. Modifiez **`config.js`** : collez l'URL `/exec` de l'Étape 4 dans `API_URL`. Committez.
4. **Settings → Pages** : branche `main`, dossier `/ (root)` → Save. Attendez 1 minute.

**Vérification :** ouvrez `https://<votre-compte>.github.io/<dépôt>/` → l'écran avec le logo MMI s'affiche **sans** le bandeau orange « Mode démo ». Connectez-vous avec votre `ADMIN_CODE` : le tableau de bord charge vos articles, **les photos de la colonne D s'affichent** (miniatures servies par Apps Script, fichiers privés inclus).

➡ *C'est la vérification de l'Étape 1 de la livraison (« Lecture de DONNE, setup(), profils, photos »).*

---

## Étape 6 — Installer sur téléphone / tablette (chefs d'atelier)

1. Envoyez aux chefs d'atelier l'URL du site + **leur code propre** (un code par atelier).
2. **Android (Chrome)** : ouvrir le site avec le code de l'atelier → menu ⋮ → *Installer l'application / Ajouter à l'écran d'accueil*.
3. **iPhone/iPad (Safari)** : bouton Partager ↑ → *Sur l'écran d'accueil*.
4. L'interface « Mon atelier » est en gros boutons : **À démarrer / En cours / Bloqués / Terminés**, boutons **Démarrer** (date du jour), **Bloquer** (motif obligatoire), **Terminer**, **Sortie atelier**, choix multiples d'assembleurs/soudeurs (incl. autres ateliers en intervenants, **TOLE**, **LASER**), Soudure et Dressage en listes, quantité fabriquée (sortie partielle possible), remarques.

**Vérification :** un chef connecté avec le code Atelier A ne voit **que** les articles de l'Atelier A, et ne peut pas réaffecter un article d'un autre atelier (refusé côté serveur). Le profil **visiteur** ne voit ni les noms d'ouvriers ni les remarques internes.

---

## Étape 7 — Utilisation quotidienne

- **Administrateur** : onglet *Planification* → sélection multiple des articles non planifiés → atelier + semaines prévues + priorité → *Affecter*. Alertes si article planifié **sans tôle** ou **après sa date exigée** (confirmation demandée). Le *planning par semaine × atelier* montre la charge (articles · quantité) ; cliquez une cellule, puis *Fiche / déplacer* pour changer d'atelier/semaine.
- **Chefs d'atelier** : saisie du suivi (ci-dessus). En cas de coupure réseau, la saisie est **conservée sur l'appareil** et envoyée automatiquement au retour du réseau (bandeau « saisies en attente »).
- **Recherche** : barre unique instantanée (article, BCI, N°OF, couleur, ouvrier — accents tolérés : tapez `assemblee`), filtres combinables (atelier, statut, semaine, période, tôle), fiche complète avec photo et historique, **exports Excel et PDF**.
- **Analyses (admin)** : tableau de bord global (à temps, retard moyen, répartition atelier/BCI/couleur, sans tôle), comparaison des ateliers (charge, respect des semaines, durée moyenne, blocages et motifs, retards), activité par ouvrier **pondérée** (un travail partagé compte 1/n par personne).
- **Anomalies & photos** : liste des articles avec photo absente/inaccessible, Qté vide, erreurs de formule, dates incohérentes, N°OF vide/dupliqué, ID manquant + bouton *Tester l'affichage des photos*. Corrigez les colonnes A→I **à la source** (vos imports), jamais via la plateforme.
- **Paramètres (admin)** : ateliers, ouvriers par atelier, codes d'accès, génération des ID manquants.

### Statuts calculés automatiquement
`Non planifié` (pas d'atelier) → `Planifié` → `En cours` (début réel, soudure/dressage en cours ou quantité fabriquée > 0) → `Bloqué` (soudure ou dressage = Bloqué) → `Terminé` (fabrication terminée = Oui, ou quantité fabriquée ≥ quantité avec date de fin) → `Sorti` (date de sortie atelier) → `Exporté` (date réelle d'export). Badge **En retard** : date exigée dépassée sans date réelle d'export.

---

## Dépannage

| Symptôme | Cause / solution |
|---|---|
| Bandeau orange « Mode démo » | `config.js` → `API_URL` vide ou non déployé. Mettez l'URL `/exec`, rechargez (Ctrl+F5). |
| « Code d'accès invalide » | Code modifié dans les Script Properties : l'utilisateur doit se reconnecter avec le nouveau code (sessions = code mémorisé sur l'appareil). |
| Erreur CORS / réseau | Les appels partent déjà en POST `text/plain` (anti-préflight). Vérifiez que le déploiement est bien « Tout le monde » et que vous utilisez l'URL `…/exec` (jamais `/dev`). |
| Photos qui ne s'affichent pas | 1) Onglet *Anomalies & photos* → bouton de test. 2) Le fichier Drive doit exister et être une image. La plateforme extrait l'ID des liens `/file/d/ID/view`, `open?id=`, `thumbnail?id=`, liens bruts et liens en texte enrichi. 3) Le script doit être *Exécuter en tant que* le propriétaire ayant accès à Drive. |
| `#REF!` / `#VALEUR!` dans DONNE | Autorisez l'accès IMPORTRANGE dans le Sheet source (cliquer la cellule → Autoriser l'accès), ou corrigez la formule à la source. La plateforme le signale en anomalie, sans planter. |
| Réponse lente (~3 600 lignes) | Normal au 1er chargement (Apps Script). Ensuite : cache navigateur + actualisation toutes les 2 min (`REFRESH_SECONDS` dans `config.js`). |
| Nouvelle version du code sans effet | Déployer → **Gérer les déploiements → Nouvelle version** (l'URL reste la même). |
| ID décalés après une modif. de source | Voir l'avertissement en tête de guide : ne pas trier/insérer au milieu. Refaire une génération propre sur copie (Étape 3). |

---

## Sécurité — points d'attention

- Les **codes ne sont jamais dans GitHub** : uniquement dans les Script Properties. Le dépôt ne contient que l'URL publique de l'API.
- Chaque appel revérifie le code **côté serveur** ; le rôle « chef » est limité à son atelier ; le visiteur ne reçoit pas les ouvriers/remarques (nettoyage serveur).
- Changez les codes si un téléphone est perdu ; la session mémorisée sur l'appareil se révoque en changeant le code.
- Le Web App s'exécute « en tant que moi » : toute personne connaissant un code valide peut utiliser l'API avec ce code — traitez les codes comme des mots de passe.

Bon travail ! — MMI Production v1.0
