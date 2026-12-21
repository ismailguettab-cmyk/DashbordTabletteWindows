/* Réglages du tableau de bord : modifiez ce fichier puis rechargez la page.
   Astuce : on peut aussi changer de ville sans toucher au fichier, avec index.html?ville=Paris */
window.CONFIG = {
  // Ville pour la météo, et sa position (latitude, longitude).
  // Pour changer de ville, mettez son nom et ses coordonnées (clic droit sur Google Maps).
  ville: "Lyon",
  latitude: 45.7578,
  longitude: 4.832,

  // Flux RSS d'actualité (n'importe quel flux RSS public fonctionne).
  // couleur : celle du badge de la source et de la barre de progression.
  flux: [
    { nom: "franceinfo", url: "https://www.franceinfo.fr/titres.rss", couleur: "#ffcc33" },
    { nom: "Le Monde", url: "https://www.lemonde.fr/rss/une.xml", couleur: "#6db3ff" }
  ],

  // Rythmes (plus c'est espacé, plus la batterie tient).
  rotationActu: 20,  // secondes entre deux titres affichés
  majActu: 60,       // minutes entre deux téléchargements des actualités
  majMeteo: 15,      // minutes entre deux mises à jour de la météo

  // Apparence : "sombre" (noir, le plus économe) ou "design" (bleu clair et lumineux).
  // Sur la tablette, un double appui sur l'écran passe de l'un à l'autre (le choix est retenu).
  theme: "design",

  // Fond animé du thème design : ciel qui suit l'heure, lumières qui dérivent,
  // et pluie, neige, soleil, nuages ou étoiles selon la météo. false pour un fond fixe.
  fondAnime: true,

  // Mode nuit : seule l'heure reste affichée, rien ne se télécharge.
  nuit: { debut: 23, fin: 6 },
  // La nuit, laisser Windows éteindre l'écran (économie maximale).
  eteindreLaNuit: true,

  // La page se recharge entièrement toute seule toutes les X minutes (0 = jamais).
  // Les données sont aussi mises à jour entre deux rechargements (voir majMeteo / majActu).
  rechargementAuto: 60,

  // false : l'icône météo s'anime seulement à chaque mise à jour (économe).
  // true  : elle bouge en continu (consomme davantage).
  animationsAmbiantes: false
};
