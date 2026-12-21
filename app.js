/* Tableau de bord minimaliste — aucune dépendance, aucune clé d'API.
   Économie de batterie :
   - une seule minuterie par minute pilote l'horloge et les mises à jour ;
   - rien ne se télécharge ni ne bouge quand la page est cachée ou en mode nuit ;
   - les dernières données sont gardées en mémoire locale (pas d'écran vide hors ligne). */
(function () {
  "use strict";

  var C = window.CONFIG || {};
  // Lit un paramètre de l'adresse (?ville=Paris), sans URLSearchParams que les vieux navigateurs ignorent
  function parametre(nom) {
    var m = new RegExp("[?&]" + nom + "=([^&#]*)").exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : null;
  }
  if (parametre("ville")) C.ville = parametre("ville");
  var flux = C.flux || [];
  var ACCENT_DESIGN = "#e08a62";

  function $(id) { return document.getElementById(id); }
  // classList.toggle(nom, oui/non) ne marche pas sur Internet Explorer
  function basculer(e, cls, oui) { if (oui) e.classList.add(cls); else e.classList.remove(cls); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function majuscule(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function hhmm(d) { return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  var nuit = false;
  function estNuit(d) {
    if (!C.nuit) return false;
    var h = d.getHours(), a = C.nuit.debut, b = C.nuit.fin;
    return a > b ? (h >= a || h < b) : (h >= a && h < b);
  }
  function enPause() { return document.hidden || nuit; }

  /* ---------- Mémoire locale ---------- */
  function garder(cle, v) {
    try { localStorage.setItem("tdb:" + cle, JSON.stringify({ t: Date.now(), v: v })); } catch (e) { /* plein */ }
  }
  function relire(cle) {
    try { return JSON.parse(localStorage.getItem("tdb:" + cle)); } catch (e) { return null; }
  }

  /* ---------- Réseau ---------- */
  // XMLHttpRequest plutôt que fetch : fonctionne aussi sur les vieux navigateurs.
  function telecharger(url, type) {
    return new Promise(function (ok, ko) {
      var x = new XMLHttpRequest();
      x.open("GET", url, true);
      x.timeout = 15000;
      x.onload = function () {
        if (x.status < 200 || x.status >= 300) { ko(new Error("HTTP " + x.status)); return; }
        if (type === "texte") { ok(x.responseText); return; }
        try { ok(JSON.parse(x.responseText)); } catch (e) { ko(e); }
      };
      x.onerror = x.ontimeout = function () { ko(new Error("Réseau indisponible")); };
      x.send();
    });
  }

  // Transforme du HTML externe en texte brut, sans jamais l'exécuter ni charger ses images.
  var parseur = new DOMParser();
  function texte(html) {
    if (!html) return "";
    var t = parseur.parseFromString(String(html), "text/html").body.textContent || "";
    return t.replace(/\s+/g, " ").trim();
  }

  /* ---------- Statut (minuscule, en bas à droite) ---------- */
  var etat = { meteo: null, actu: null, erreur: false };
  function majStatut() {
    var s = $("statut");
    s.textContent = "";
    if (etat.erreur) s.appendChild(el("span", "hors-ligne", "● hors ligne  "));
    var parts = [];
    if (etat.meteo) parts.push("météo " + hhmm(new Date(etat.meteo)));
    if (etat.actu) parts.push("actu " + hhmm(new Date(etat.actu)));
    s.appendChild(document.createTextNode(parts.join(" · ")));
  }

  /* ---------- Horloge ---------- */
  var heureAffichee = "";
  function afficherHeure(d) {
    var txt = hhmm(d), box = $("heure");
    if (!box.children.length) {
      for (var i = 0; i < txt.length; i++) box.appendChild(el("span", i === 2 ? "deux-points" : "chiffre", txt[i]));
    } else {
      for (var j = 0; j < txt.length; j++) {
        if (j === 2 || txt[j] === heureAffichee[j]) continue;
        var c = box.children[j];
        c.textContent = txt[j];
        c.classList.remove("tic");
        void c.offsetWidth; // relance l'animation
        c.classList.add("tic");
      }
    }
    heureAffichee = txt;
    $("date").textContent = majuscule(d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }));
  }

  /* ---------- Icônes météo (SVG dessinés ici, rien à télécharger) ---------- */
  var WMO = {
    0: ["Ciel dégagé", "clair"], 1: ["Plutôt dégagé", "clair"], 2: ["Partiellement nuageux", "partiel"],
    3: ["Couvert", "couvert"], 45: ["Brouillard", "brouillard"], 48: ["Brouillard givrant", "brouillard"],
    51: ["Bruine légère", "bruine"], 53: ["Bruine", "bruine"], 55: ["Bruine dense", "bruine"],
    56: ["Bruine verglaçante", "bruine"], 57: ["Bruine verglaçante", "bruine"],
    61: ["Pluie faible", "pluie"], 63: ["Pluie", "pluie"], 65: ["Forte pluie", "pluie"],
    66: ["Pluie verglaçante", "pluie"], 67: ["Pluie verglaçante", "pluie"],
    71: ["Neige faible", "neige"], 73: ["Neige", "neige"], 75: ["Forte neige", "neige"], 77: ["Grains de neige", "neige"],
    80: ["Averses", "pluie"], 81: ["Averses", "pluie"], 82: ["Fortes averses", "pluie"],
    85: ["Averses de neige", "neige"], 86: ["Fortes averses de neige", "neige"],
    95: ["Orage", "orage"], 96: ["Orage et grêle", "orage"], 99: ["Orage et grêle", "orage"]
  };
  function wmo(code) { return WMO[code] || ["—", "couvert"]; }

  function f1(n) { return Math.round(n * 10) / 10; }
  function soleil(cx, cy, r) {
    var rayons = "";
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
      rayons += '<line class="ra" x1="' + f1(cx + c * (r + 4)) + '" y1="' + f1(cy + s * (r + 4)) +
        '" x2="' + f1(cx + c * (r + 9)) + '" y2="' + f1(cy + s * (r + 9)) + '"/>';
    }
    return '<g class="ra-g">' + rayons + '</g><circle class="so" cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>';
  }
  function lune(tx, ty, s) {
    return '<g transform="translate(' + tx + ' ' + ty + ') scale(' + s + ')"><path class="lu" d="M40 12a20 20 0 1 0 14 34 16 16 0 0 1-14-34z"/></g>';
  }
  function nuage(tx, ty, s, cls) {
    return '<g transform="translate(' + tx + ' ' + ty + ') scale(' + s + ')"><g class="nu-a"><path class="' + (cls || "nu") +
      '" d="M18 50h28a11 11 0 0 0 1-22 15 15 0 0 0-29-3 12 12 0 0 0 0 25z"/></g></g>';
  }
  function gouttes(n) {
    var xs = n === 3 ? [24, 33, 42] : [20, 27, 34, 41, 48], g = "";
    for (var i = 0; i < xs.length; i++) g += '<line class="go" x1="' + xs[i] + '" y1="49" x2="' + (xs[i] - 2) + '" y2="56"/>';
    return "<g>" + g + "</g>";
  }
  function flocons() {
    var pts = [[22, 52], [32, 56], [42, 52], [27, 60], [38, 61]], g = "";
    for (var i = 0; i < pts.length; i++) g += '<circle class="ne" cx="' + pts[i][0] + '" cy="' + pts[i][1] + '" r="2.4"/>';
    return "<g>" + g + "</g>";
  }
  function icone(code, jour) {
    var c = "";
    switch (wmo(code)[1]) {
      case "clair": c = jour ? soleil(32, 32, 13) : lune(-4, 0, 1); break;
      case "partiel": c = (jour ? soleil(24, 22, 10) : lune(-8, -8, .8)) + nuage(8, 6, .85); break;
      case "couvert": c = nuage(12, -8, .7, "nu2") + nuage(0, 0, 1); break;
      case "brouillard": c = nuage(0, -6, 1) + '<line class="br" x1="14" y1="52" x2="50" y2="52"/><line class="br" x1="20" y1="59" x2="44" y2="59"/>'; break;
      case "bruine": c = nuage(0, -6, 1) + gouttes(3); break;
      case "pluie": c = nuage(0, -6, 1) + gouttes(5); break;
      case "neige": c = nuage(0, -8, 1) + flocons(); break;
      case "orage": c = nuage(0, -8, 1) + '<polygon class="ec" points="33,42 25,55 32,55 28,64 41,50 34,50 38,42"/>'; break;
    }
    return '<svg viewBox="0 0 64 64" aria-hidden="true">' + c + "</svg>";
  }

  /* ---------- Météo ---------- */
  function obtenirLieu() {
    var ville = C.ville || "Lyon", cle = "lieu:" + ville.toLowerCase(), cache = relire(cle);
    if (cache) return Promise.resolve(cache.v);
    return telecharger("https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=" + encodeURIComponent(ville))
      .then(function (j) {
        if (!j.results || !j.results.length) throw new Error("Ville introuvable : " + ville);
        var r = j.results[0], lieu = { lat: r.latitude, lon: r.longitude, nom: r.name };
        garder(cle, lieu);
        return lieu;
      });
  }

  function majMeteo() {
    return obtenirLieu().then(function (lieu) {
      return telecharger("https://api.open-meteo.com/v1/forecast?latitude=" + lieu.lat + "&longitude=" + lieu.lon +
        "&current=temperature_2m,apparent_temperature,is_day,weather_code" +
        "&hourly=weather_code,precipitation_probability" +
        "&daily=weather_code,temperature_2m_max,temperature_2m_min" +
        "&timezone=auto&forecast_days=5").then(function (prev) {
        var data = { lieu: lieu, prev: prev };
        garder("meteo", data);
        etat.meteo = Date.now();
        afficherMeteo(data, true);
      });
    });
  }

  function afficherMeteo(data, anime) {
    var p = data.prev, cur = p.current, d = p.daily, h = p.hourly, info = wmo(cur.weather_code);

    var ic = $("meteo-icone");
    ic.innerHTML = icone(cur.weather_code, cur.is_day);
    basculer(ic, "ambiant", !!C.animationsAmbiantes);
    if (anime) { ic.classList.remove("anime"); void ic.offsetWidth; ic.classList.add("anime"); }

    $("meteo-temp").textContent = Math.round(cur.temperature_2m) + "°";
    $("meteo-desc").textContent = info[0];

    // Ligne d'info : ville, ressenti, et pluie à venir dans les 6 h s'il ne pleut pas déjà
    var ligne = $("meteo-info");
    ligne.textContent = data.lieu.nom + " · ressenti " + Math.round(cur.apparent_temperature) + "°";
    if (!/bruine|pluie|orage|neige/.test(info[1])) {
      var maintenant = cur.time.slice(0, 13), i0 = 0;
      while (i0 < h.time.length - 1 && h.time[i0].slice(0, 13) < maintenant) i0++;
      for (var k = i0 + 1; k <= i0 + 6 && k < h.time.length; k++) {
        if (h.precipitation_probability[k] >= 50) {
          var quoi = wmo(h.weather_code[k])[1] === "neige" ? "neige" : "pluie";
          ligne.appendChild(el("span", "pluie", " · " + quoi + " vers " + parseInt(h.time[k].slice(11, 13), 10) + " h"));
          break;
        }
      }
    }

    var jz = $("jours");
    jz.textContent = "";
    for (var q = 0; q < d.time.length && q < 5; q++) {
      var date = new Date(d.time[q] + "T12:00:00");
      var nom = q === 0 ? "Aujourd'hui" : q === 1 ? "Demain" : majuscule(date.toLocaleDateString("fr-FR", { weekday: "long" }));
      var col = el("div", "jour");
      col.appendChild(el("div", "n", nom));
      var icj = el("div", "ic");
      icj.innerHTML = icone(d.weather_code[q], 1);
      col.appendChild(icj);
      var t = el("div", "t", Math.round(d.temperature_2m_max[q]) + "° ");
      t.appendChild(el("span", null, Math.round(d.temperature_2m_min[q]) + "°"));
      col.appendChild(t);
      jz.appendChild(col);
    }
  }

  /* ---------- Actualités ---------- */
  var actus = [], iActu = 0;

  function dateRSS(s) {
    if (!s) return 0;
    // rss2json renvoie « AAAA-MM-JJ HH:MM:SS » en UTC
    var t = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? Date.parse(s.replace(" ", "T") + "Z") : Date.parse(s);
    return isNaN(t) ? 0 : t;
  }

  function imageSure(u) { return typeof u === "string" && /^https:\/\//.test(u) ? u : ""; }

  function lireFlux(f) {
    return telecharger("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(f.url)).then(function (j) {
      if (j.status !== "ok") throw new Error(j.message || "rss2json");
      return j.items.map(function (it) {
        return {
          titre: texte(it.title), date: dateRSS(it.pubDate), source: f.nom,
          image: imageSure(it.thumbnail || (it.enclosure && it.enclosure.link))
        };
      });
    }).catch(function () {
      // Secours : un relais qui ajoute les en-têtes CORS, puis lecture du XML ici
      return telecharger("https://api.allorigins.win/raw?url=" + encodeURIComponent(f.url), "texte").then(function (xml) {
        var doc = parseur.parseFromString(xml, "text/xml"), MRSS = "http://search.yahoo.com/mrss/";
        return Array.prototype.map.call(doc.getElementsByTagName("item"), function (it) {
          function champ(n) { var e = it.getElementsByTagName(n)[0]; return e ? e.textContent : ""; }
          var media = it.getElementsByTagName("enclosure")[0] || it.getElementsByTagNameNS(MRSS, "content")[0] ||
            it.getElementsByTagNameNS(MRSS, "thumbnail")[0];
          return {
            titre: texte(champ("title")), date: dateRSS(champ("pubDate")), source: f.nom,
            image: imageSure(media ? media.getAttribute("url") : "")
          };
        });
      });
    });
  }

  function couleurSource(nom) {
    for (var i = 0; i < flux.length; i++) if (flux[i].nom === nom && flux[i].couleur) return flux[i].couleur;
    return "#6db3ff";
  }
  function initiales(nom) {
    var mots = nom.replace(/^(le|la|les|l')\s*/i, "").split(/[\s-]+/);
    return mots.length > 1 ? (mots[0][0] + mots[1][0]).toUpperCase() : nom.slice(0, 2).toUpperCase();
  }

  // Précharge l'image d'un titre ; rend la main quand elle est prête (ou au bout de 3 s).
  function precharger(a, suite) {
    if (!a || !a.image) return suite();
    var img = new Image(), fini = false;
    function ok() { if (!fini) { fini = true; suite(); } }
    img.onload = img.onerror = ok;
    setTimeout(ok, 3000);
    img.src = a.image;
  }

  function majActu() {
    return Promise.all(flux.map(function (f) { return lireFlux(f).catch(function () { return null; }); })).then(function (listes) {
      var tous = [], vus = {}, echecs = 0;
      listes.forEach(function (l) { if (l) tous = tous.concat(l); else echecs++; });
      if (!tous.length) throw new Error("Aucun flux disponible");
      tous.sort(function (a, b) { return b.date - a.date; });
      var res = [];
      tous.forEach(function (a) {
        var k = a.titre.toLowerCase();
        if (a.titre && !vus[k]) { vus[k] = 1; res.push(a); }
      });
      actus = res.slice(0, 20);
      iActu = 0;
      garder("actu", actus);
      etat.actu = Date.now();
      fondu(afficherActu);
      if (echecs) throw new Error(echecs + " flux en échec");
    });
  }

  function ilya(t) {
    if (!t) return "";
    var m = Math.round((Date.now() - t) / 6e4);
    if (m < 2) return "à l'instant";
    if (m < 60) return "il y a " + m + " min";
    if (m < 24 * 60) return "il y a " + Math.round(m / 60) + " h";
    return new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  }

  function afficherActu() {
    if (!actus.length) return;
    var n = actus.length, i = iActu % n, a = actus[i];
    // Couleur : celle de la source en thème sombre, la terracotta en thème design
    var coul = theme === "design" ? ACCENT_DESIGN : couleurSource(a.source);

    var pastille = $("actu-source");
    pastille.textContent = a.source;
    pastille.style.color = pastille.style.borderColor = coul;
    $("actu-quand").textContent = ilya(a.date);
    $("actu-titre").textContent = a.titre;

    // Visuel : la photo de l'article, posée par-dessus les initiales de la source
    // (si la photo manque ou ne charge pas, ce sont les initiales qu'on voit)
    var mono = $("actu-mono"), img = $("actu-image");
    mono.textContent = initiales(a.source);
    mono.style.backgroundColor = coul;
    img.classList.remove("zoom");
    img.style.backgroundImage = a.image ? 'url("' + a.image.replace(/["\\\n]/g, encodeURIComponent) + '")' : "none";
    if (a.image) {
      void img.offsetWidth; // relance l'animation
      img.classList.add("zoom");
    }

    // Un trait par titre : déjà vus en gris, l'actuel en couleur
    var seg = $("actu-segments");
    if (seg.children.length !== n) {
      seg.textContent = "";
      for (var k = 0; k < n; k++) seg.appendChild(el("span"));
    }
    for (var s = 0; s < n; s++) {
      seg.children[s].className = s < i ? "vu" : "";
      seg.children[s].style.backgroundColor = s === i ? coul : "";
    }
  }

  function fondu(maj) {
    var zone = $("actu-zone");
    zone.classList.add("sortie");
    setTimeout(function () { maj(); zone.classList.remove("sortie"); }, 520);
  }

  function actuSuivante() {
    if (enPause() || actus.length < 2) return;
    var suivant = (iActu + 1) % actus.length;
    precharger(actus[suivant], function () {
      fondu(function () { iActu = suivant; afficherActu(); });
    });
  }

  /* ---------- Tâches planifiées (vérifiées une fois par minute) ---------- */
  var taches = [
    { nom: "meteo", toutes: (C.majMeteo || 15) * 6e4, faire: majMeteo, dernier: 0 },
    { nom: "actu", toutes: (C.majActu || 60) * 6e4, faire: majActu, dernier: 0 }
  ];

  function lancer(t) {
    t.dernier = Date.now();
    t.enCours = true;
    t.faire().then(function () {
      t.enEchec = false;
    }, function (e) {
      t.enEchec = true;
      t.dernier = Date.now() - t.toutes + 2 * 6e4; // réessayer dans 2 minutes
      if (window.console) console.warn("[" + t.nom + "]", e && e.message ? e.message : e);
    }).then(function () {
      t.enCours = false;
      etat.erreur = taches.some(function (x) { return x.enEchec; });
      majStatut();
    });
  }

  function planifier() {
    if (enPause()) return;
    taches.forEach(function (t) {
      if (!t.enCours && Date.now() - t.dernier >= t.toutes) lancer(t);
    });
  }

  /* ---------- Mode nuit & écran allumé ---------- */
  var verrou = null;
  function garderEcranAllume() {
    if (!navigator.wakeLock || document.hidden || verrou) return;
    if (nuit && C.eteindreLaNuit) return;
    navigator.wakeLock.request("screen").then(function (v) {
      verrou = v;
      v.addEventListener("release", function () { verrou = null; });
    }, function () { /* refusé : Windows gère la mise en veille */ });
  }

  function majNuit(d) {
    var n = estNuit(d);
    if (n === nuit) return;
    nuit = n;
    basculer(document.body, "nuit", nuit);
    if (nuit && C.eteindreLaNuit) { if (verrou) verrou.release(); } else garderEcranAllume();
  }

  /* ---------- Boucle principale : une fois par minute ---------- */
  function minute() {
    var d = new Date();
    afficherHeure(d);
    majNuit(d);
    // Rechargement complet périodique (jamais la nuit ni page cachée : on attend le réveil)
    if (C.rechargementAuto > 0 && !enPause() && performance.now() >= C.rechargementAuto * 6e4) {
      location.reload();
      return;
    }
    planifier();
    majStatut();
    setTimeout(minute, 60000 - d.getSeconds() * 1000 - d.getMilliseconds() + 30);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) return;
    var d = new Date();
    afficherHeure(d);
    majNuit(d);
    planifier();
    garderEcranAllume();
  });

  // Un appui : plein écran, et la nuit, tout réapparaît 30 secondes.
  var coupDoeil = null;
  document.addEventListener("click", function () {
    var de = document.documentElement;
    var pleinEcran = de.requestFullscreen || de.webkitRequestFullscreen || de.msRequestFullscreen;
    if (!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement) && pleinEcran) {
      try {
        var r = pleinEcran.call(de);
        if (r && r["catch"]) r["catch"](function () {});
      } catch (e) { /* refusé */ }
    }
    garderEcranAllume();
    if (nuit) {
      document.body.classList.remove("nuit");
      clearTimeout(coupDoeil);
      coupDoeil = setTimeout(function () { if (nuit) document.body.classList.add("nuit"); }, 30000);
    }
  });

  /* ---------- Thème : « sombre » ou « design » ---------- */
  function appliquerTheme(t) {
    basculer(document.body, "theme-design", t === "design");
    if (actus.length) afficherActu(); // recalcule les couleurs du visuel
  }
  var theme = parametre("theme") || (relire("theme") || {}).v || C.theme || "design";
  appliquerTheme(theme);
  // Double appui : on change de thème, et le choix est retenu sur la tablette.
  document.addEventListener("dblclick", function () {
    theme = theme === "design" ? "sombre" : "design";
    garder("theme", theme);
    appliquerTheme(theme);
  });

  /* ---------- Démarrage ---------- */
  var cacheMeteo = relire("meteo");
  if (cacheMeteo && cacheMeteo.v.lieu && cacheMeteo.v.lieu.nom.toLowerCase() === String(C.ville).toLowerCase()) {
    try { afficherMeteo(cacheMeteo.v, false); etat.meteo = taches[0].dernier = cacheMeteo.t; } catch (e) { /* cache d'une ancienne version */ }
  }
  var cacheActu = relire("actu");
  if (cacheActu) { actus = cacheActu.v; etat.actu = taches[1].dernier = cacheActu.t; afficherActu(); }

  minute();
  garderEcranAllume();
  setInterval(actuSuivante, (C.rotationActu || 20) * 1000);
})();
