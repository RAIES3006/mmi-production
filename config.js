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
  API_URL: "https://script.google.com/macros/s/AKfycbxRPA4w91CZKcKZr31t5Zpu2zgusoFKX5-q-_XPtZpgYWP5jsmglzOtldzpYgrtJCMe6Q/exec",

  APP_NAME: "MMI Production",
  COMPANY: "Moderne Métal International",
  SUBTITLE: "Tôlerie Industrielle — Planification & suivi de production",
  SHEET_NAME: "DONNE",
  // Codes clients : le 2e segment du BCI désigne le client (dossier serveur "{DOSSIER}-{CLIENT}").
  // Si l'orthographe d'un nom de dossier diffère sur le serveur, corrigez-la ici (une seule ligne à changer).
  CLIENTS_CODES: {
    "01": "ECOPAL", "02": "CHARLATTE", "03": "MILOCO", "04": "E-TEX", "05": "KOMAX",
    "06": "Ferronnerie ARRAIS", "07": "J3T", "08": "IP Mirador", "09": "SUNROCK", "10": "Fourmifor",
    "11": "Joubert North France", "12": "ERVOR", "13": "CMR", "14": "MECALLIANCE-AMGP", "15": "ODITEL",
    "16": "FER DU SUD", "17": "METAL 2000", "18": "ISITEC INTERNATIONAL", "19": "SCALEO INDUSTRIES", "20": "LASERSEVEN",
    "21": "Serrurerie Thiery Suire STS", "22": "SPI", "23": "MMI", "24": "CHARLATTE AMERICA", "25": "CAFFINI",
    "26": "GL-events", "27": "ALCOR", "28": "TELENCO NETWORKS", "29": "Zilis"
  },
  // Dossier de l'article sur le serveur (disque Z:) — bouton « Ouvrir le dossier » de la fiche.
  // Jetons : {BCI} {YEAR} (27→2027) {DOSSIER} (2e segment du BCI) {CLIENT} (CLIENTS_CODES) {ARTICLE_CODE} {OF} {ARTICLE}
  SERVER_FILE_TEMPLATE: "Z:\\1-Dossier de Lancement MMI\\{YEAR}\\{DOSSIER}-{CLIENT}\\{BCI}",
  REFRESH_SECONDS: 300
};
