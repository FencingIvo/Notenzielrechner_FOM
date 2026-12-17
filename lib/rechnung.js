/**
 * rechnung.js: Rechenkern nach § 35 RPO.
 * Reine Funktion ohne Server-Kram: bekommt Module, Zielschnitt und Regel und
 * liefert benoetigterSchnitt, erreichbar, bestMoeglich und prognose.
 * Endnote wird nach der 1. Nachkommastelle abgeschnitten, nicht gerundet.
 * Ganzzahlig rechnen, um Gleitkommafehler am Grenzwert zu vermeiden.
 * Wird von server.js benutzt und in test/rechnung.test.js getestet.
 * Zuständig: Backend
 */

// Noten kommen als Kommazahl an (2.3). Zum Rechnen wird daraus eine ganze
// Zahl in Hundertstel (230), weil JavaScript mit Kommazahlen an der Grenze
// daneben liegt (0.1 + 0.2 ist z. B. nicht genau 0.3).
// Hundertstel und nicht Zehntel, weil der benötigte Schnitt zwei
// Nachkommastellen hat.
function inHundertstel(note) {
  return Math.round(note * 100);
}

// Geht einmal durch alle Module und zählt zusammen, was für die Formel
// gebraucht wird. Das Kolloquium wird extra gemerkt, weil es mit 10 % einzeln
// in die Endnote geht.
function zusammenzaehlen(modulListe) {
  const stand = {
    cpGesamt: 0,          // CP aller Module, die in die Note zählen (ohne Kolloquium)
    cpOffen: 0,           // davon noch offen und nicht fixiert
    summeBekannt: 0,      // Note × CP von allem, was schon feststeht (in Hundertstel)
    cpBenotet: 0,         // nur die wirklich benoteten, für aktuellerSchnitt
    summeBenotet: 0,
    kolloquiumNote: null  // in Hundertstel, null heißt noch offen
  };

  for (const modul of modulListe) {
    // anerkannt und bestanden werden angezeigt, zählen aber nicht in die Note.
    if (modul.status !== "benotet" && modul.status !== "offen") {
      continue;
    }

    // Fest steht eine Note, wenn das Modul benotet ist oder wenn der Nutzer
    // eine erwartete Note fixiert hat.
    // Fixierte Teilleistungen (note ist dann null) kommen erst mit I-06,
    // bis dahin zählt so ein Modul als offen.
    const stehtFest = modul.status === "benotet" || (modul.fixiert && modul.note !== null);

    if (modul.kolloquium) {
      if (stehtFest) {
        stand.kolloquiumNote = inHundertstel(modul.note);
      }
      continue;
    }

    stand.cpGesamt += modul.cp;
    if (stehtFest) {
      stand.summeBekannt += inHundertstel(modul.note) * modul.cp;
    } else {
      stand.cpOffen += modul.cp;
    }

    if (modul.status === "benotet") {
      stand.cpBenotet += modul.cp;
      stand.summeBenotet += inHundertstel(modul.note) * modul.cp;
    }
  }

  return stand;
}

// Rechnerische Endnote, wenn jedes offene Modul die Note x bekommt
// (x in Hundertstel). Die Formel aus § 35:
//   Endnote = 0,9 × (summeBekannt + x × cpOffen) / cpGesamt + 0,1 × Kolloquium
// Damit nichts geteilt werden muss, ist die ganze Gleichung mit
// 1000 × cpGesamt malgenommen. Zurück kommt also Endnote × 1000 × cpGesamt
// als ganze Zahl.
function endnoteMalTausend(stand, regel, x) {
  // 0.9 -> 9 und 0.1 -> 1
  const anteilModule = Math.round(regel.anteilModule * 10);
  const anteilKolloquium = Math.round(regel.anteilKolloquium * 10);

  // Ist das Kolloquium noch offen, bekommt es auch die Note x.
  let kolloquium = stand.kolloquiumNote;
  if (kolloquium === null) {
    kolloquium = x;
  }

  return anteilModule * (stand.summeBekannt + x * stand.cpOffen)
    + anteilKolloquium * stand.cpGesamt * kolloquium;
}

// Schneidet nach der ersten Nachkommastelle ab (§ 26), also 1,79 -> 1,7.
function abschneiden(stand, wert) {
  return Math.floor(wert / (100 * stand.cpGesamt)) / 10;
}

function berechne(modulListe, zielschnitt, regel) {
  const stand = zusammenzaehlen(modulListe);
  const notenMin = inHundertstel(regel.notenMin);
  const notenMax = inHundertstel(regel.notenMax);
  const hinweise = [];

  // Ziel 1,7 ist erreicht, solange die rechnerische Endnote echt kleiner als
  // 1,8 ist. Die Grenze muss genauso malgenommen sein wie in endnoteMalTausend.
  const zielZehntel = Math.round(zielschnitt * 10);
  const grenze = (zielZehntel + 1) * 100 * stand.cpGesamt;

  function zielErreichtMit(x) {
    return endnoteMalTausend(stand, regel, x) < grenze;
  }

  const gibtOffene = stand.cpOffen > 0 || stand.kolloquiumNote === null;

  // Von 4,00 runter bis 1,00 jede Note ausprobieren. Die erste, mit der das
  // Ziel noch klappt, ist die schlechteste Note, die man sich leisten kann.
  // Einfach ausrechnen und abrunden geht nicht, weil das Ergebnis dann falsch
  // ist, wenn die Grenze genau auf zwei Nachkommastellen liegt (Testfall 2
  // im Vertrag: 1,14 ergibt genau 1,8, richtig ist 1,13).
  let benoetigt = null;
  if (gibtOffene) {
    for (let x = notenMax; x >= notenMin; x--) {
      if (zielErreichtMit(x)) {
        benoetigt = x;
        break;
      }
    }
  }

  // Ohne offene Module hängt die Endnote nicht mehr von x ab, dann wird nur
  // geschaut, ob sie das Ziel erreicht.
  let erreichbar;
  if (gibtOffene) {
    erreichbar = benoetigt !== null;
  } else {
    erreichbar = zielErreichtMit(notenMin);
  }

  const bestMoeglich = abschneiden(stand, endnoteMalTausend(stand, regel, notenMin));

  // Ist das Ziel nicht zu schaffen (oder nichts mehr offen), ist die Prognose
  // das Gleiche wie bestMoeglich.
  let prognose = bestMoeglich;
  if (benoetigt !== null) {
    prognose = abschneiden(stand, endnoteMalTausend(stand, regel, benoetigt));
  }

  if (benoetigt === notenMax) {
    hinweise.push("Dein Ziel ist schon erreicht, auch wenn du alle offenen Module nur mit 4,0 bestehst.");
  }

  let aktuellerSchnitt = null;
  if (stand.cpBenotet > 0) {
    aktuellerSchnitt = Math.round(stand.summeBenotet / stand.cpBenotet) / 100;
  }

  return {
    aktuellerSchnitt: aktuellerSchnitt,
    erreichbar: erreichbar,
    benoetigterSchnitt: benoetigt === null ? null : benoetigt / 100,
    naechsteNotenstufe: null,   // kommt mit I-06
    prognose: prognose,
    bestMoeglich: bestMoeglich,
    semesterPrognose: [],       // kommt mit I-06
    hinweise: hinweise
  };
}

module.exports = { berechne, inHundertstel };
