/**
 * server.js: Node-Server des Notenziel-Rechners.
 * Liefert die statischen Dateien aus public/ aus (richtiger Content-Type,
 * 404, Schutz gegen ../-Pfade) und stellt den Endpunkt POST /api/berechnung
 * bereit. Prüft dort alle Eingaben (400/405/413/415) und ruft lib/rechnung.js auf.
 * Die Rechenregel liest er nur aus public/data/regel.json, nie aus der Anfrage.
 * Start mit: npm start
 * Zuständig: Backend
 */

const express = require("express");
const path = require("path");

const { berechne } = require("./lib/rechnung.js");
// Wird einmal beim Start gelesen. Der Browser holt sich dieselbe Datei.
const regel = require("./public/data/regel.json");

// StackBlitz gibt den Port über die Umgebungsvariable vor, lokal nehmen wir 3000.
const PORT = process.env.PORT || 3000;
const PUBLIC_ORDNER = path.join(__dirname, "public");
// Ein kompletter Studienverlauf hat um die 10 kB, 100 kB reichen also locker.
const MAX_GROESSE = "100kb";
const STATUS_WERTE = ["benotet", "offen", "anerkannt", "bestanden"];

const app = express();

// Alles aus public/ ausliefern. express.static sucht sich den Content-Type
// selbst über die Dateiendung raus (.json -> application/json, .css -> text/css)
// und liefert bei "/" automatisch die index.html.
// Pfade mit ../ lässt es nicht durch, man kommt also nicht aus public/ raus
// und z. B. nicht an die server.js.
app.use(express.static(PUBLIC_ORDNER));

// ---------- Validierung (VERTRAG.md, Abschnitt 2 und 4) ----------

function fehlt(wert) {
  return wert === undefined || wert === null;
}

function istZahl(wert) {
  return typeof wert === "number" && Number.isFinite(wert);
}

function imNotenbereich(wert) {
  return istZahl(wert) && wert >= regel.notenMin && wert <= regel.notenMax;
}

// 1.7 -> true, 1.75 -> false
function hatEineNachkommastelle(zahl) {
  return Math.round(zahl * 10) / 10 === zahl;
}

// Baut die Antwort für einen einzelnen Fehler im selben Format wie die 400er Liste.
function einFehler(feld, meldung) {
  return { fehler: [{ feld: feld, meldung: meldung }] };
}

// Prüft die Teilleistungen eines Moduls. Gibt true zurück, wenn alle fixiert
// sind, das braucht pruefeModul für die Frage, ob das Modul ohne eigene Note
// fixiert sein darf.
function pruefeTeilleistungen(modul, melde) {
  const teile = modul.teilleistungen;
  if (!Array.isArray(teile) || teile.length === 0) {
    return false;
  }

  const feld = modul.id + ".teilleistungen";
  let anzahlFixiert = 0;
  let zehntelprozentSumme = 0;
  let gewichteStimmen = true;

  for (let n = 0; n < teile.length; n++) {
    const teil = teile[n];
    const feldTeil = feld + "." + n;

    if (teil === null || typeof teil !== "object") {
      melde(feldTeil + ".art", "Art der Teilleistung fehlt");
      gewichteStimmen = false;
      continue;
    }

    if (typeof teil.art !== "string" || teil.art.trim() === "") {
      melde(feldTeil + ".art", "Art der Teilleistung fehlt");
    }

    const fixiert = teil.fixiert === true;
    if (fixiert) {
      anzahlFixiert++;
    }

    if (fehlt(teil.gewicht)) {
      // Das Gewicht steht nicht im OC-Text, es fehlt also oft. Schlimm ist
      // das nur, wenn die Teilleistung fixiert ist.
      if (fixiert) {
        melde(feldTeil + ".gewicht", "Gewicht fehlt");
      }
      gewichteStimmen = false;
    } else if (!istZahl(teil.gewicht) || teil.gewicht <= 0 || teil.gewicht > 1) {
      melde(feldTeil + ".gewicht", "Gewicht muss über 0 % und höchstens 100 % sein");
      gewichteStimmen = false;
    } else {
      // In Zehntelprozent zusammenzählen, damit auch 12,5 % + 87,5 % passt.
      // Als ganze Zahlen, weil 0.7 + 0.2 + 0.1 in JavaScript nicht genau 1 ist.
      zehntelprozentSumme += Math.round(teil.gewicht * 1000);
    }

    if (fehlt(teil.note)) {
      if (fixiert) {
        melde(feldTeil + ".note", "Teilnote fehlt");
      }
    } else if (!imNotenbereich(teil.note) || !hatEineNachkommastelle(teil.note)) {
      melde(feldTeil + ".note", "Teilnote muss zwischen 1,0 und 4,0 liegen, mit einer Nachkommastelle");
    }
  }

  const alleFixiert = anzahlFixiert === teile.length;
  if (anzahlFixiert > 0 && !alleFixiert) {
    melde(feld, "Bitte alle Teilleistungen fixieren oder keine");
  }
  if (alleFixiert && gewichteStimmen && zehntelprozentSumme !== 1000) {
    melde(feld, "Gewichte müssen zusammen 100 % ergeben");
  }

  return alleFixiert;
}

function pruefeModul(modul, melde) {
  const feld = modul.id + ".";

  if (typeof modul.name !== "string" || modul.name.trim() === "") {
    melde(feld + "name", "Modulname fehlt");
  }

  // 0 CP gibt es nur bei bestanden (Kompetenz-Checks).
  const nullErlaubt = modul.status === "bestanden" && modul.cp === 0;
  if (!istZahl(modul.cp) || (modul.cp <= 0 && !nullErlaubt)) {
    melde(feld + "cp", "Credit Points müssen größer als 0 sein");
  }

  if (!Number.isInteger(modul.semester) || modul.semester < 1) {
    melde(feld + "semester", "Semester muss eine ganze Zahl ab 1 sein");
  }

  if (!STATUS_WERTE.includes(modul.status)) {
    melde(feld + "status", "Status ist ungültig");
  }

  const alleTeileFixiert = pruefeTeilleistungen(modul, melde);

  if (fehlt(modul.note)) {
    if (modul.status === "benotet") {
      melde(feld + "note", "Note fehlt");
    } else if (modul.status === "offen" && modul.fixiert === true && !alleTeileFixiert) {
      melde(feld + "note", "Zum Fixieren muss eine Note eingetragen sein");
    }
  } else if (!imNotenbereich(modul.note)) {
    melde(feld + "note", "Note muss zwischen 1,0 und 4,0 liegen");
  } else if (!hatEineNachkommastelle(modul.note)) {
    melde(feld + "note", "Note darf nur eine Nachkommastelle haben");
  }

  if (modul.fixiert === true && modul.status !== "offen") {
    melde(feld + "fixiert", "Nur offene Module können fixiert werden");
  }
}

// Prüft die ganze Anfrage und gibt alle Fehler als Liste zurück. Es wird
// nicht beim ersten Fehler abgebrochen, damit das Formular alles auf einmal
// anzeigen kann.
function pruefeAnfrage(anfrage) {
  const fehler = [];
  function melde(feld, meldung) {
    fehler.push({ feld: feld, meldung: meldung });
  }

  const ziel = anfrage.zielschnitt;
  if (fehlt(ziel)) {
    melde("zielschnitt", "Zielschnitt fehlt");
  } else if (!imNotenbereich(ziel)) {
    melde("zielschnitt", "Zielschnitt muss zwischen 1,0 und 4,0 liegen");
  } else if (!hatEineNachkommastelle(ziel)) {
    melde("zielschnitt", "Zielschnitt darf nur eine Nachkommastelle haben");
  }

  const modulListe = anfrage.module;
  if (!Array.isArray(modulListe) || modulListe.length === 0) {
    melde("module", "Mindestens ein Modul angeben");
    return fehler;
  }

  const ids = new Set();
  let anzahlKolloquium = 0;

  for (const modul of modulListe) {
    if (modul === null || typeof modul !== "object") {
      melde("module", "Modul ohne ID");
      continue;
    }
    if (modul.kolloquium === true) {
      anzahlKolloquium++;
    }
    // Ohne ID lässt sich kein Feld benennen, deshalb hier nicht weiter prüfen.
    if (typeof modul.id !== "string" || modul.id === "") {
      melde("module", "Modul ohne ID");
      continue;
    }
    if (ids.has(modul.id)) {
      melde(modul.id + ".id", "Modul-ID ist doppelt");
    }
    ids.add(modul.id);

    pruefeModul(modul, melde);
  }

  if (anzahlKolloquium > 1) {
    melde("module", "Es darf nur ein Kolloquium geben");
  } else if (anzahlKolloquium === 0) {
    melde("module", "Kolloquium fehlt");
  }

  return fehler;
}

// ---------- POST /api/berechnung ----------

// Läuft vor dem Einlesen des Bodys: falsche Methode und falscher
// Content-Type werden gleich abgewiesen.
function pruefeMethodeUndTyp(req, res, next) {
  if (req.method !== "POST") {
    res.set("Allow", "POST");
    res.status(405).json(einFehler("anfrage", "Nur POST ist erlaubt"));
    return;
  }

  // Kann auch "application/json; charset=utf-8" sein, deshalb startsWith.
  const contentType = (req.get("Content-Type") || "").toLowerCase();
  if (!contentType.startsWith("application/json")) {
    res.status(415).json(einFehler("anfrage", "Content-Type muss application/json sein"));
    return;
  }

  next();
}

function berechnung(req, res) {
  // Leerer Body: express.json() setzt dann nichts.
  if (req.body === undefined) {
    res.status(400).json(einFehler("anfrage", "Anfrage ist kein gültiges JSON"));
    return;
  }

  const fehler = pruefeAnfrage(req.body);
  if (fehler.length > 0) {
    res.status(400).json({ fehler: fehler });
    return;
  }

  // Die Regel kommt immer vom Server, egal was in der Anfrage steht.
  res.json(berechne(req.body.module, req.body.zielschnitt, regel));
}

// app.all statt app.post, damit GET usw. hier ankommen und eine 405 bekommen
// statt einer 404.
app.all("/api/berechnung", pruefeMethodeUndTyp, express.json({ limit: MAX_GROESSE }), berechnung);

// Hier landet alles, was oben nicht gefunden wurde.
app.use((req, res) => {
  res.status(404).type("text/plain").send("404 - Nicht gefunden");
});

// Fehler-Middleware (erkennt Express an den vier Parametern). Hier kommen die
// Fehler von express.json() an: Body zu groß oder kaputtes JSON.
app.use((err, req, res, next) => {
  if (err.type === "entity.too.large") {
    res.status(413).json(einFehler("anfrage", "Anfrage ist zu groß"));
    return;
  }
  if (err.type === "entity.parse.failed") {
    res.status(400).json(einFehler("anfrage", "Anfrage ist kein gültiges JSON"));
    return;
  }
  console.error(err);
  res.status(500).json(einFehler("anfrage", "Interner Serverfehler"));
});

app.listen(PORT, () => {
  console.log("Server läuft auf http://localhost:" + PORT);
});
