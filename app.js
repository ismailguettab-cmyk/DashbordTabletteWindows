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
  if (parametre("ville")) { C.ville = parametre("ville"); C.latitude = C.longitude = null; }
  var flux = C.flux || [];
  var ACCENT_DESIGN = "#e3f0ff";

  function $(id) { return document.getElementById(id); }
  // classList.toggle(nom, oui/non) ne marche pas sur Internet Explorer
  function basculer(e, cls, oui) { if (oui) e.classList.add(cls); else e.classList.remove(cls); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function majuscule(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  // Date en français, sans les caractères invisibles qu'Internet Explorer glisse dedans
  function dateFr(d, options) { return d.toLocaleDateString("fr-FR", options).replace(/[‎‏]/g, ""); }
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

  // Relais de secours pour les flux RSS (ajoute les en-têtes qui autorisent la lecture depuis la page)
  var RELAIS = "https://api.allorigins.win/raw?url=";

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
    // En cas d'échec, on dit quoi et pourquoi (utile pour comprendre un souci sur la tablette)
    if (etat.erreur) s.appendChild(el("span", "hors-ligne", "● " + etat.erreur + "  "));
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
    $("date").textContent = majuscule(dateFr(d, { weekday: "long", day: "numeric", month: "long" }));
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
  // cat : clair, partiel, couvert, brouillard, bruine, pluie, neige ou orage
  function icone(cat, jour) {
    var c = "";
    switch (cat) {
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

  /* ---------- Météo ----------
     Deux sources, ramenées au même format :
     - Open-Meteo, la plus complète, pour les navigateurs récents ;
     - MET Norway (institut météo norvégien, couvre le monde entier), que les vieux Windows
       savent joindre : Open-Meteo n'accepte plus leurs méthodes de chiffrement.
     La source qui a marché est retenue, pour ne pas retenter l'autre à chaque fois. */

  function obtenirLieu() {
    if (C.latitude != null && C.longitude != null) {
      return Promise.resolve({ lat: C.latitude, lon: C.longitude, nom: C.ville || "" });
    }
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

  function cleJour(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }

  function depuisOpenMeteo(lieu) {
    return telecharger("https://api.open-meteo.com/v1/forecast?latitude=" + lieu.lat + "&longitude=" + lieu.lon +
      "&current=temperature_2m,apparent_temperature,is_day,weather_code" +
      "&hourly=weather_code,precipitation_probability" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min" +
      "&timezone=auto&forecast_days=6").then(function (p) {
      var cur = p.current, h = p.hourly, d = p.daily, info = wmo(cur.weather_code);
      var m = { temp: cur.temperature_2m, ressenti: cur.apparent_temperature, cat: info[1], desc: info[0], jour: !!cur.is_day, pluie: "", jours: [] };
      var i0 = 0, maintenant = cur.time.slice(0, 13);
      while (i0 < h.time.length - 1 && h.time[i0].slice(0, 13) < maintenant) i0++;
      for (var k = i0 + 1; k <= i0 + 6 && k < h.time.length; k++) {
        if (h.precipitation_probability[k] >= 50) {
          m.pluie = (wmo(h.weather_code[k])[1] === "neige" ? "neige" : "pluie") + " vers " + parseInt(h.time[k].slice(11, 13), 10) + " h";
          break;
        }
      }
      for (var q = 0; q < d.time.length; q++) {
        m.jours.push({ date: d.time[q], cat: wmo(d.weather_code[q])[1], max: d.temperature_2m_max[q], min: d.temperature_2m_min[q] });
      }
      return m;
    });
  }

  // Codes de MET Norway (« lightrainshowers_day »…) → libellé français et type d'icône
  function symbole(code) {
    code = code || "cloudy";
    var base = code.replace(/_(day|night|polartwilight)$/, ""), r;
    if (base === "clearsky") r = ["Ciel dégagé", "clair"];
    else if (base === "fair") r = ["Plutôt dégagé", "clair"];
    else if (base === "partlycloudy") r = ["Partiellement nuageux", "partiel"];
    else if (base === "cloudy") r = ["Couvert", "couvert"];
    else if (base === "fog") r = ["Brouillard", "brouillard"];
    else if (/thunder/.test(base)) r = ["Orage", "orage"];
    else if (/sleet/.test(base)) r = ["Pluie et neige", "neige"];
    else if (/snow/.test(base)) r = [/showers/.test(base) ? "Averses de neige" : /^light/.test(base) ? "Neige faible" : /^heavy/.test(base) ? "Forte neige" : "Neige", "neige"];
    else if (/rain/.test(base)) r = [/showers/.test(base) ? "Averses" : /^light/.test(base) ? "Pluie faible" : /^heavy/.test(base) ? "Forte pluie" : "Pluie", /^light/.test(base) ? "bruine" : "pluie"];
    else r = ["Couvert", "couvert"];
    return { desc: r[0], cat: r[1], jour: !/_night$/.test(code) };
  }

  // Température ressentie (refroidissement éolien, formule de Météo-France / Environnement Canada)
  function ressenti(t, ventKmh) {
    if (t > 10 || ventKmh < 4.8) return t;
    var v = Math.pow(ventKmh, 0.16);
    return 13.12 + 0.6215 * t - 11.37 * v + 0.3965 * t * v;
  }

  function depuisMetNorway(lieu) {
    var lat = Math.round(lieu.lat * 1e4) / 1e4, lon = Math.round(lieu.lon * 1e4) / 1e4;
    return telecharger("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=" + lat + "&lon=" + lon).then(function (j) {
      var serie = j.properties.timeseries, maintenant = Date.now(), i0 = 0;
      // Créneau de l'heure en cours
      while (i0 < serie.length - 1 && Date.parse(serie[i0 + 1].time) <= maintenant) i0++;
      var cur = serie[i0], det = cur.data.instant.details;
      var suite = cur.data.next_1_hours || cur.data.next_6_hours || {};
      var s = symbole(suite.summary && suite.summary.symbol_code);
      var m = {
        temp: det.air_temperature, ressenti: ressenti(det.air_temperature, det.wind_speed * 3.6),
        cat: s.cat, desc: s.desc, jour: s.jour, pluie: "", jours: []
      };
      for (var k = i0 + 1; k <= i0 + 6 && k < serie.length; k++) {
        var n1 = serie[k].data.next_1_hours;
        if (n1 && n1.details && n1.details.precipitation_amount >= 0.3) {
          m.pluie = (/snow|sleet/.test(n1.summary.symbol_code) ? "neige" : "pluie") + " vers " + new Date(Date.parse(serie[k].time)).getHours() + " h";
          break;
        }
      }
      // Jours : min et max des températures prévues, ciel de la mi-journée
      var parJour = {}, ordre = [];
      for (var i = i0; i < serie.length; i++) {
        var quand = new Date(Date.parse(serie[i].time)), cle = cleJour(quand), t = serie[i].data.instant.details.air_temperature;
        if (!parJour[cle]) { parJour[cle] = { date: cle, min: t, max: t, cat: "", ecart: 99 }; ordre.push(cle); }
        var jr = parJour[cle];
        if (t < jr.min) jr.min = t;
        if (t > jr.max) jr.max = t;
        var bloc = serie[i].data.next_6_hours || serie[i].data.next_1_hours;
        var ecart = Math.abs(quand.getHours() - 12);
        if (bloc && bloc.summary && ecart < jr.ecart) { jr.ecart = ecart; jr.cat = symbole(bloc.summary.symbol_code).cat; }
      }
      for (var q = 0; q < ordre.length; q++) m.jours.push(parJour[ordre[q]]);
      return m;
    });
  }

  var sourceMeteo = (relire("source-meteo") || {}).v || "open-meteo";
  function majMeteo() {
    return obtenirLieu().then(function (lieu) {
      var sources = sourceMeteo === "met-norway" ? [depuisMetNorway, depuisOpenMeteo] : [depuisOpenMeteo, depuisMetNorway];
      return sources[0](lieu)["catch"](function () {
        return sources[1](lieu).then(function (m) {
          sourceMeteo = sources[1] === depuisMetNorway ? "met-norway" : "open-meteo";
          garder("source-meteo", sourceMeteo);
          return m;
        });
      }).then(function (m) {
        m.lieu = lieu;
        garder("meteo", m);
        etat.meteo = Date.now();
        afficherMeteo(m, true);
      });
    });
  }

  function afficherMeteo(m, anime) {
    // Le fond animé suit le temps qu'il fait
    classeGroupe("meteo-", m.cat);
    basculer(document.documentElement, "est-jour", !!m.jour);
    basculer(document.documentElement, "est-nuit", !m.jour);

    var ic = $("meteo-icone");
    ic.innerHTML = icone(m.cat, m.jour);
    basculer(ic, "ambiant", !!C.animationsAmbiantes);
    if (anime) { ic.classList.remove("anime"); void ic.offsetWidth; ic.classList.add("anime"); }

    $("meteo-temp").textContent = Math.round(m.temp) + "°";
    $("meteo-desc").textContent = m.desc;

    // Sous la température : le max et le min de la journée
    var mm = $("meteo-minmax");
    mm.textContent = "";
    if (m.jours.length) {
      var auj = m.jours[0];
      var mxj = el("span", "mx");
      mxj.appendChild(el("span", "fleche", "▲"));
      mxj.appendChild(document.createTextNode(Math.round(auj.max) + "°"));
      var mnj = el("span", "mn");
      mnj.appendChild(el("span", "fleche", "▼"));
      mnj.appendChild(document.createTextNode(Math.round(auj.min) + "°"));
      mm.appendChild(mxj);
      mm.appendChild(mnj);
    }

    // Ligne d'info : ville, ressenti, et pluie à venir dans les 6 h s'il ne pleut pas déjà
    var ligne = $("meteo-info");
    ligne.textContent = " · ressenti " + Math.round(m.ressenti) + "° · " + m.lieu.nom;
    if (m.pluie && !/bruine|pluie|orage|neige/.test(m.cat)) ligne.appendChild(el("span", "pluie", " · " + m.pluie));

    var jz = $("jours");
    jz.textContent = "";
    // Aujourd'hui est déjà en haut : on montre les 5 jours suivants, chacun dans sa carte
    for (var q = 1; q < m.jours.length && q <= 5; q++) {
      var j = m.jours[q], p = j.date.split("-");
      var date = new Date(+p[0], +p[1] - 1, +p[2], 12);
      var nom = q === 1 ? "Demain" : majuscule(dateFr(date, { weekday: "long" }));
      var carte = el("div", "jour");
      carte.appendChild(el("div", "n", nom));
      var icj = el("div", "ic");
      icj.innerHTML = icone(j.cat || "couvert", true);
      carte.appendChild(icj);
      // max (flèche montante, doré) et min (flèche descendante, bleu)
      var t = el("div", "t");
      var mx = el("span", "mx");
      mx.appendChild(el("span", "fleche", "▲"));
      mx.appendChild(document.createTextNode(Math.round(j.max) + "°"));
      var mn = el("span", "mn");
      mn.appendChild(el("span", "fleche", "▼"));
      mn.appendChild(document.createTextNode(Math.round(j.min) + "°"));
      t.appendChild(mx);
      t.appendChild(mn);
      carte.appendChild(t);
      jz.appendChild(carte);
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
  // Résumé de l'article en texte brut, coupé proprement s'il est long
  function resume(html) {
    var s = texte(html);
    return s.length > 260 ? s.slice(0, 257).replace(/\s\S*$/, "") + "…" : s;
  }

  function lireFlux(f) {
    return telecharger("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(f.url)).then(function (j) {
      if (j.status !== "ok") throw new Error(j.message || "rss2json");
      return j.items.map(function (it) {
        return {
          titre: texte(it.title), date: dateRSS(it.pubDate), source: f.nom, resume: resume(it.description),
          image: imageSure(it.thumbnail || (it.enclosure && it.enclosure.link))
        };
      });
    }).catch(function () {
      // Secours : un relais qui ajoute les en-têtes CORS, puis lecture du XML ici
      return telecharger(RELAIS + encodeURIComponent(f.url), "texte").then(function (xml) {
        var doc = parseur.parseFromString(xml, "text/xml"), MRSS = "http://search.yahoo.com/mrss/";
        return Array.prototype.map.call(doc.getElementsByTagName("item"), function (it) {
          function champ(n) { var e = it.getElementsByTagName(n)[0]; return e ? e.textContent : ""; }
          var media = it.getElementsByTagName("enclosure")[0] || it.getElementsByTagNameNS(MRSS, "content")[0] ||
            it.getElementsByTagNameNS(MRSS, "thumbnail")[0];
          return {
            titre: texte(champ("title")), date: dateRSS(champ("pubDate")), source: f.nom, resume: resume(champ("description")),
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
    return dateFr(new Date(t), { day: "numeric", month: "short" });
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
    img.style.backgroundImage = a.image ? 'url("' + a.image.replace(/["\\\n]/g, encodeURIComponent) + '")' : "none";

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
    // 1. l'ancien titre s'efface sur place ; 2. le nouveau entre par étapes (voir .arrive dans le CSS)
    var zone = $("actu-zone");
    zone.classList.remove("arrive");
    zone.classList.add("sortie");
    setTimeout(function () {
      maj();
      zone.classList.remove("sortie");
      void zone.offsetWidth; // relance les animations d'entrée
      zone.classList.add("arrive");
    }, 420);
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
    { nom: "meteo", libelle: "météo", toutes: (C.majMeteo || 15) * 6e4, faire: majMeteo, dernier: 0 },
    { nom: "actu", libelle: "actu", toutes: (C.majActu || 60) * 6e4, faire: majActu, dernier: 0 }
  ];

  function lancer(t) {
    t.dernier = Date.now();
    t.enCours = true;
    var essai;
    // Une erreur dans le code d'affichage doit aussi être rattrapée, pas bloquer la tâche
    try { essai = t.faire(); } catch (e) { essai = Promise.reject(e); }
    essai.then(function () {
      t.echec = "";
    }, function (e) {
      t.echec = t.libelle + " : " + (e && e.message ? e.message : String(e));
      t.dernier = Date.now() - t.toutes + 2 * 6e4; // réessayer dans 2 minutes
      if (window.console) console.warn(t.echec);
    }).then(function () {
      t.enCours = false;
      etat.erreur = taches.map(function (x) { return x.echec; }).filter(Boolean).join(" · ");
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
    basculer(document.documentElement, "nuit", nuit);
    if (nuit && C.eteindreLaNuit) { if (verrou) verrou.release(); } else garderEcranAllume();
  }

  /* ---------- Boucle principale : une fois par minute ---------- */
  function minute() {
    var d = new Date();
    afficherHeure(d);
    majNuit(d);
    classeGroupe("moment-", momentDuJour(d));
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
    basculer(document.documentElement, "pause", document.hidden); // fige le fond animé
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
      basculer(document.body, "nuit", false);
      basculer(document.documentElement, "nuit", false);
      clearTimeout(coupDoeil);
      coupDoeil = setTimeout(function () {
        if (!nuit) return;
        basculer(document.body, "nuit", true);
        basculer(document.documentElement, "nuit", true);
      }, 30000);
    }
  });

  /* ---------- Thème : « sombre » ou « design » ---------- */
  function appliquerTheme(t) {
    basculer(document.body, "theme-design", t === "design");
    basculer(document.documentElement, "theme-design", t === "design");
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

  /* ---------- Fond animé ---------- */

  // Remplace, sur <html>, la classe qui commence par ce préfixe (ex. « meteo-pluie » → « meteo-neige »)
  function classeGroupe(prefixe, valeur) {
    var de = document.documentElement;
    var garde = de.className.split(/\s+/).filter(function (c) { return c && c.indexOf(prefixe) !== 0; });
    if (valeur) garde.push(prefixe + valeur);
    de.className = garde.join(" ");
  }

  function momentDuJour(d) {
    var h = d.getHours();
    if (h >= 6 && h < 11) return "matin";
    if (h >= 11 && h < 16) return "jour";
    if (h >= 16 && h < 19) return "soir";
    return "soiree";
  }

  function hasard(min, max) { return min + Math.random() * (max - min); }
  function f2(n) { return Math.round(n * 100) / 100; }

  // Construit une fois les couches du fond ; le CSS montre seulement celles qui vont avec la météo
  function construireFond() {
    var fond = $("fond");
    if (!fond || C.fondAnime === false) return;
    var h = '<div class="ciel ciel-matin"></div><div class="ciel ciel-jour"></div>' +
      '<div class="ciel ciel-soir"></div><div class="ciel ciel-soiree"></div>' +
      '<div class="tache t1"></div><div class="tache t2"></div><div class="tache t3"></div>' +
      '<div class="tache t4"></div><div class="tache t5"></div>' +
      '<div class="voile v1"></div><div class="voile v2"></div>' +
      '<div class="halo"></div>';
    var i;
    // Petites lumières qui montent, de tailles et vitesses variées
    for (i = 0; i < 18; i++) {
      var dl = hasard(14, 28), tl = f2(hasard(1.5, 5));
      h += '<div class="lumiere" style="left:' + f2(hasard(0, 100)) + '%;width:' + tl + 'vh;height:' + tl + 'vh;opacity:' + f2(hasard(.4, 1)) +
        ';animation-duration:' + f2(dl) + 's;animation-delay:-' + f2(hasard(0, dl)) + 's"></div>';
    }
    h += '<div class="nuages">';
    var hauteurs = [4, 30, 58];
    for (i = 0; i < 3; i++) {
      var duree = hasard(55, 85);
      h += '<div class="nuage" style="top:' + hauteurs[i] + 'vh;animation-duration:' + f2(duree) + 's;animation-delay:-' + f2(hasard(0, duree)) + 's"></div>';
    }
    h += '</div><div class="pluie">';
    for (i = 0; i < 40; i++) {
      var dp = hasard(.8, 1.5);
      h += '<div class="goutte" style="left:' + f2(hasard(0, 104)) + '%;animation-duration:' + f2(dp) + 's;animation-delay:-' + f2(hasard(0, dp)) + 's"></div>';
    }
    h += '</div><div class="neige">';
    for (i = 0; i < 40; i++) {
      var dn = hasard(9, 18), taille = f2(hasard(4, 9));
      h += '<div class="flocon" style="left:' + f2(hasard(0, 100)) + '%;width:' + taille + 'px;height:' + taille + 'px;opacity:' + f2(hasard(.5, 1)) +
        ';animation-duration:' + f2(dn) + 's;animation-delay:-' + f2(hasard(0, dn)) + 's"></div>';
    }
    h += '</div><div class="etoiles">';
    for (i = 0; i < 35; i++) {
      h += '<div class="etoile" style="left:' + f2(hasard(0, 100)) + '%;top:' + f2(hasard(0, 65)) + '%;animation-duration:' + f2(hasard(2.5, 6)) +
        's;animation-delay:-' + f2(hasard(0, 6)) + 's"></div>';
    }
    h += '</div><div class="eclair"></div>';
    fond.innerHTML = h;
  }

  /* ---------- Démarrage ---------- */
  construireFond();
  classeGroupe("moment-", momentDuJour(new Date()));
  var cacheMeteo = relire("meteo");
  if (cacheMeteo && cacheMeteo.v.temp != null && cacheMeteo.v.lieu &&
      cacheMeteo.v.lieu.nom.toLowerCase() === String(C.ville).toLowerCase()) {
    try { afficherMeteo(cacheMeteo.v, false); etat.meteo = taches[0].dernier = cacheMeteo.t; } catch (e) { /* cache d'une ancienne version */ }
  }
  var cacheActu = relire("actu");
  if (cacheActu && cacheActu.v && cacheActu.v.length && "resume" in cacheActu.v[0]) { actus = cacheActu.v; etat.actu = taches[1].dernier = cacheActu.t; afficherActu(); }

  minute();
  garderEcranAllume();
  setInterval(actuSuivante, (C.rotationActu || 20) * 1000);
})();
