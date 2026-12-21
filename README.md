# DashbordTabletteWindows

Une page web qui transforme une vieille tablette Windows en panneau d'affichage. Elle tient dans quatre fichiers, n'a besoin d'aucune installation ni d'aucune clé d'API, et elle est pensée pour économiser la batterie.

## Ce qui s'affiche

Un écran d'ambiance pensé pour le paysage et lisible de loin, sans encadrés : une seule grille, des alignements nets et de fins traits.

- **En haut** : la date à gauche et la ville à droite, en petites capitales.
- **Au centre** : l'heure en très grand, un fin trait vertical, puis la **météo de Lyon** (icône, température, ciel, max ▲ et min ▼ du jour, ressenti, et « pluie vers 15 h » s'il va pleuvoir dans les 6 heures).
- **Ensuite** : les **5 prochains jours** en colonnes, avec l'icône du ciel, le max et le min.
- **En bas** : l'**actualité** sur une ligne (franceinfo et Le Monde) : une vignette, la source, le titre et un compteur. Un nouveau titre apparaît toutes les 20 secondes ; les actualités sont téléchargées une fois par heure.

Le thème design a un **fond vivant, piloté par la vraie météo** :

- **Le ciel réel de Lyon** : ses couleurs suivent la vraie hauteur du soleil, calculée minute par minute (nuit, heure bleue, crépuscule rosé, lever et coucher orangés, heure dorée, plein jour). Il se ternit quand le ciel est couvert. La nuit, la lune apparaît avec sa vraie phase du jour, et les étoiles si le ciel est dégagé.
- **Le vrai vent** : les particules et les nuages traversent l'écran dans la direction et à la vitesse réelles du vent (nord en haut, est à droite). Plus il souffle, plus elles vont vite et s'étirent en traînées. Le nombre de nuages suit la couverture nuageuse, la pluie penche avec le vent et sa densité suit les millimètres prévus.

Pour essayer sans attendre : `?heure=17:10` montre le ciel de cette heure-là, et `?vent=40&dir=270&nuages=80&pluie=3` simule un vent de 40 km/h venant de l'ouest, un ciel couvert à 80 % et 3 mm de pluie.

S'y ajoutent des lumières colorées et des voiles d'aurore, et selon la météo s'ajoutent un halo de soleil, des nuages qui passent, de la pluie, des flocons, des étoiles ou des éclairs. Il s'arrête la nuit et quand la page est cachée ; `fondAnime: false` dans la config le coupe.

Deux apparences au choix : **design** (bleu clair et lumineux) et **sombre** (noir, la plus économe). Un **double appui** sur l'écran passe de l'une à l'autre ; le choix est retenu. Le mode nuit repasse toujours en noir.

La page se recharge aussi entièrement toute seule toutes les 60 minutes (réglable), sauf la nuit.

## Ce qui économise la batterie

- Une seule minuterie par minute fait tout tourner : pas de secondes affichées, pas de calcul inutile.
- Les animations se jouent seulement quand quelque chose change, puis tout redevient immobile.
- Rien ne se télécharge quand la page est cachée ou la nuit.
- **Mode nuit** (23 h à 6 h par défaut) : seule l'heure reste, très atténuée, et Windows peut éteindre l'écran. Un appui sur l'écran fait tout réapparaître 30 secondes.
- La page garde les dernières données : si le Wi-Fi coupe, elle continue d'afficher quelque chose (un point rouge « hors ligne » apparaît en bas à droite).
- Polices de Windows, icônes dessinées en code : rien de lourd à charger.

## Installer sur la tablette

Le plus simple : ouvrez **https://ismailguettab-cmyk.github.io/DashbordTabletteWindows/** dans **Microsoft Edge** ou **Google Chrome**, puis touchez l'écran une fois pour passer en plein écran. Chaque modification envoyée sur GitHub arrive toute seule sur la tablette au rechargement suivant.

Sans Internet pour la page elle-même, on peut aussi copier le dossier sur la tablette et ouvrir `index.html`.

### Mode kiosque (recommandé)

Edge peut ouvrir la page en plein écran, sans barre ni onglets :

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --kiosk "https://ismailguettab-cmyk.github.io/DashbordTabletteWindows/" --edge-kiosk-type=fullscreen --no-first-run
```

Pour quitter le mode kiosque : **Alt + F4**.

### Lancement automatique au démarrage

1. Appuyez sur **Windows + R**, tapez `shell:startup`, puis Entrée.
2. Dans le dossier qui s'ouvre, faites un clic droit → **Nouveau** → **Raccourci**.
3. Collez la commande du mode kiosque ci-dessus (sans le `&` du début), puis validez.

### Réglages Windows conseillés

- **Luminosité** : la baisser est ce qui économise le plus. 30 à 50 % suffisent en intérieur.
- **Mise en veille de l'écran** : la page empêche l'écran de s'éteindre en journée et le laisse s'éteindre la nuit. Réglez la mise en veille de l'écran sur 5 à 10 minutes dans **Paramètres → Système → Alimentation**.
- **Batterie** : si la tablette reste branchée en permanence, activez si possible la limite de charge (souvent à 80 %) dans l'utilitaire du fabricant. La batterie s'usera beaucoup moins vite.

## Personnaliser

Tout se règle dans [config.js](config.js) : ville (Lyon par défaut), flux d'actualité et leur couleur, rythme du rechargement automatique (`rechargementAuto`, en minutes), rythmes de mise à jour, heures du mode nuit.

On peut aussi changer de ville sans toucher au fichier, en ajoutant `?ville=Paris` à l'adresse de la page.

## Sources de données

Toutes gratuites et sans inscription :

- Météo et position de la ville : [Open-Meteo](https://open-meteo.com)
- Actualités : les flux RSS configurés, lus via [rss2json](https://rss2json.com) (secours : [allorigins](https://allorigins.win))
