/* Compatibilité avec les vieux navigateurs (Internet Explorer 11, premières versions d'Edge).
   Sur un navigateur récent, ce fichier ne fait rien. */
(function () {
  "use strict";

  // Affiche les erreurs du script en bas de l'écran : utile pour comprendre un écran vide sur la tablette.
  window.onerror = function (message, fichier, ligne) {
    var s = document.getElementById("statut");
    if (s) s.textContent = "Erreur : " + message + " (" + String(fichier).split("/").pop() + ":" + ligne + ")";
  };

  if (window.Promise) return;

  // Promise minimale : de quoi faire tourner then / catch / resolve / reject / all.
  function MiniPromise(executeur) {
    var self = this, verrou = false;
    self.etat = 0; // 0 en attente, 1 tenue, 2 rompue
    self.valeur = undefined;
    self.attente = [];

    function finir(etat, valeur) {
      self.etat = etat;
      self.valeur = valeur;
      setTimeout(function () {
        var l = self.attente;
        self.attente = [];
        for (var i = 0; i < l.length; i++) l[i]();
      }, 0);
    }
    function resoudre(v) {
      if (v && (typeof v === "object" || typeof v === "function") && typeof v.then === "function") {
        var fait = false;
        try {
          v.then(function (x) { if (!fait) { fait = true; resoudre(x); } },
            function (r) { if (!fait) { fait = true; finir(2, r); } });
        } catch (e) { if (!fait) { fait = true; finir(2, e); } }
      } else {
        finir(1, v);
      }
    }
    try {
      executeur(function (v) { if (!verrou) { verrou = true; resoudre(v); } },
        function (r) { if (!verrou) { verrou = true; finir(2, r); } });
    } catch (e) {
      if (!verrou) { verrou = true; finir(2, e); }
    }
  }

  MiniPromise.prototype.then = function (siOk, siErreur) {
    var self = this;
    return new MiniPromise(function (ok, ko) {
      function traiter() {
        var f = self.etat === 1 ? siOk : siErreur;
        if (typeof f !== "function") { (self.etat === 1 ? ok : ko)(self.valeur); return; }
        try { ok(f(self.valeur)); } catch (e) { ko(e); }
      }
      if (self.etat) setTimeout(traiter, 0); else self.attente.push(traiter);
    });
  };
  MiniPromise.prototype["catch"] = function (siErreur) { return this.then(null, siErreur); };
  MiniPromise.resolve = function (v) { return new MiniPromise(function (ok) { ok(v); }); };
  MiniPromise.reject = function (r) { return new MiniPromise(function (ok, ko) { ko(r); }); };
  MiniPromise.all = function (liste) {
    return new MiniPromise(function (ok, ko) {
      var restant = liste.length, resultats = [];
      if (!restant) { ok(resultats); return; }
      liste.forEach(function (p, i) {
        MiniPromise.resolve(p).then(function (v) {
          resultats[i] = v;
          if (--restant === 0) ok(resultats);
        }, ko);
      });
    });
  };

  window.Promise = MiniPromise;
})();
