/* ============================================================
   MMI - Moderne Métal International · Plateforme de production
   config.js — SEUL fichier à modifier après déploiement Apps Script
   L'URL ci-dessous est PUBLIQUE (ce n'est pas un secret).
   Les codes d'accès ne sont JAMAIS ici : ils sont dans les
   Script Properties d'Apps Script.
   ============================================================ */
window.MMI_CONFIG = {
  // Étape 4 du guide : collez ici l'URL du Web App Apps Script,
  // p. ex. https://script.google.com/macros/s/AKfycbx1oIfsDTvO2-_iwWw4YiLbO6eAH591a7pmVHDXSNG3-41nTc-K7Kb1bwzQEU2sFuypSQ/exec
  // Laissez vide ("") => la plateforme démarre en MODE DÉMO
  // (données d'exemple, aucun accès à votre Sheet).
  API_URL: "https://script.google.com/macros/s/AKfycbzdrTnL7Cdr6Izt56W8L67XSmFMqj_0Dyghzt9hPlSZeHr_PAoZDzktzK74GqP8C0X0Gw/exec",

  APP_NAME: "MMI Production",
  COMPANY: "Moderne Métal International",
  SUBTITLE: "Tôlerie Industrielle — Planification & suivi de production",
  // URL publique de cette web app : base des QR codes imprimés (lien direct ?of=…)
  APP_URL: "https://raies3006.github.io/mmi-production/",
  SHEET_NAME: "DONNE",
  REFRESH_SECONDS: 300
};
