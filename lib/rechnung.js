/**
 * rechnung.js: Rechenkern nach § 35 RPO.
 * Reine Funktion ohne Server-Kram: bekommt Module, Zielschnitt und Regel und
 * liefert die komplette Antwort aus VERTRAG.md, Abschnitt 2.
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

// Bekannte Noten werden in Zehntausendstel gemerkt. Zwei Stellen mehr als
// oben, weil eine Modulnote aus Teilleistungen vier Nachkommastellen haben
// kann (1,3 × 12,5 % = 0,1625).
function inZehntausendstel(note) {
  return Math.round(note * 10000);
}

// 1.7 -> "1,7", für die Hinweistexte
function mitKomma(note) {
  return note.toFixed(1).replace(".", ",");
}

// anerkannt und bestanden werden angezeigt, zählen aber nicht in die Note.
function zaehltInDieNote(modul) {
  return modul.status === "benotet" || modul.status === "offen";
}

// Note in Zehntausendstel, wenn sie feststeht, sonst null. Fest steht sie, wenn
// das Modul benotet ist oder der Nutzer eine erwartete Note fixiert hat.
function bekannteNote(modul) {
  if (modul.status === "benotet") {
    return inZehntausendstel(modul.note);
  }

  // Alle Teilleistungen fixiert: gewichtete Summe, wird nicht gerundet.
  // Teilnote in Zehnteln × Gewicht in Zehntelprozent ergibt genau
  // Zehntausendstel.
  const teile = modul.teilleistungen;
  if (Array.isArray(teile) && teile.length > 0 && teile.every((teil) => teil.fixiert)) {
    let summe = 0;
    for (const teil of teile) {
      summe += Math.round(teil.note * 10) * Math.round(teil.gewicht * 1000);
    }
    return summe;
  }

  if (modul.fixiert && modul.note !== null) {
    return inZehntausendstel(modul.note);
  }
  return null;
}

// Geht einmal durch alle Module und zählt zusammen, was für die Formel
// gebraucht wird. Das Kolloquium wird extra gemerkt, weil es mit 10 % einzeln
// in die Endnote geht.
function zusammenzaehlen(modulListe) {
  const stand = {
    cpGesamt: 0,          // CP aller Module, die in die Note zählen (ohne Kolloquium)
    cpOffen: 0,           // davon noch offen und nicht fixiert
    summeBekannt: 0,      // Note × CP von allem, was schon feststeht (in Zehntausendstel)
    cpBenotet: 0,         // nur die wirklich benoteten, für aktuellerSchnitt
    summeBenotet: 0,
    kolloquiumZaehlt: false,
    kolloquiumNote: null, // in Zehntausendstel, null heißt noch offen
    gibtUnbenotete: false // irgendein Modul ist noch offen, auch wenn es fixiert ist
  };

  for (const modul of modulListe) {
    if (!zaehltInDieNote(modul)) {
      continue;
    }

    const note = bekannteNote(modul);
    if (modul.status === "offen") {
      stand.gibtUnbenotete = true;
    }

    if (modul.kolloquium) {
      stand.kolloquiumZaehlt = true;
      stand.kolloquiumNote = note;
      continue;
    }

    stand.cpGesamt += modul.cp;
    if (note !== null) {
      stand.summeBekannt += note * modul.cp;
    } else {
      stand.cpOffen += modul.cp;
    }

    if (modul.status === "benotet") {
      stand.cpBenotet += modul.cp;
      stand.summeBenotet += note * modul.cp;
    }
  }

  return stand;
}

// Rechnerische Endnote, wenn jedes offene Modul die Note x bekommt
// (x in Hundertstel). Die Formel aus § 35:
//   Endnote = 0,9 × (summeBekannt + x × cpOffen) / cpGesamt + 0,1 × Kolloquium
// Damit nichts geteilt werden muss, ist die ganze Gleichung mit
// 100000 × cpGesamt malgenommen. Zurück kommt also Endnote × 100000 × cpGesamt
// als ganze Zahl.
function endnoteMalHunderttausend(stand, regel, x) {
  // 0.9 -> 9 und 0.1 -> 1
  const anteilModule = Math.round(regel.anteilModule * 10);
  const anteilKolloquium = Math.round(regel.anteilKolloquium * 10);

  // x ist in Hundertstel, die Summen sind in Zehntausendstel.
  const xZehntausendstel = x * 100;

  // Ist das Kolloquium noch offen, bekommt es auch die Note x.
  let kolloquium = stand.kolloquiumNote;
  if (kolloquium === null) {
    kolloquium = xZehntausendstel;
  }

  return anteilModule * (stand.summeBekannt + xZehntausendstel * stand.cpOffen)
    + anteilKolloquium * stand.cpGesamt * kolloquium;
}

// Schneidet nach der ersten Nachkommastelle ab (§ 26), also 1,79 -> 1,7.
function abschneiden(stand, wert) {
  return Math.floor(wert / (10000 * stand.cpGesamt)) / 10;
}

// Größte echte Notenstufe, die noch reicht (1,44 -> 1,3). x in Hundertstel.
function notenstufeFuer(x, regel) {
  const passende = regel.notenstufen.filter((stufe) => inHundertstel(stufe) <= x);
  return Math.max(...passende);
}

// CP-gewichteter Schnitt pro Semester für das Diagramm. Offene Module zählen
// mit x (in Hundertstel). Das Kolloquium zählt hier mit seinen CP mit.
// Semester, in denen nichts in die Note zählt, fehlen in der Liste.
function schnittProSemester(modulListe, x) {
  const semester = new Map();
  for (const modul of modulListe) {
    if (!zaehltInDieNote(modul)) {
      continue;
    }
    const note = bekannteNote(modul);
    const summe = semester.get(modul.semester) || { cp: 0, noten: 0 };
    summe.cp += modul.cp;
    summe.noten += (note === null ? x * 100 : note) * modul.cp;
    semester.set(modul.semester, summe);
  }

  return [...semester.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([nummer, summe]) => ({
      semester: nummer,
      schnitt: Math.round(summe.noten / summe.cp / 100) / 100
    }));
}

function berechne(modulListe, zielschnitt, regel) {
  const stand = zusammenzaehlen(modulListe);
  const notenMin = inHundertstel(regel.notenMin);
  const notenMax = inHundertstel(regel.notenMax);
  const hinweise = [];

  let aktuellerSchnitt = null;
  if (stand.cpBenotet > 0) {
    aktuellerSchnitt = Math.round(stand.summeBenotet / stand.cpBenotet / 100) / 100;
  }

  // Die Formel braucht Module und Kolloquium. Ist eins davon komplett ohne
  // Note anerkannt, gibt es keine Endnote (und es würde durch 0 geteilt).
  if (stand.cpGesamt === 0 || !stand.kolloquiumZaehlt) {
    return {
      aktuellerSchnitt: aktuellerSchnitt,
      erreichbar: false,
      benoetigterSchnitt: null,
      naechsteNotenstufe: null,
      prognose: null,
      bestMoeglich: null,
      semesterPrognose: [],
      hinweise: ["Es lässt sich keine Endnote berechnen, weil die Module oder das Kolloquium ohne Note anerkannt sind."]
    };
  }

  // Ziel 1,7 ist erreicht, solange die rechnerische Endnote echt kleiner als
  // 1,8 ist. Die Grenze muss genauso malgenommen sein wie in
  // endnoteMalHunderttausend.
  const zielZehntel = Math.round(zielschnitt * 10);
  const grenze = (zielZehntel + 1) * 10000 * stand.cpGesamt;

  function zielErreichtMit(x) {
    return endnoteMalHunderttausend(stand, regel, x) < grenze;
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

  const bestMoeglich = abschneiden(stand, endnoteMalHunderttausend(stand, regel, notenMin));

  // Ist das Ziel nicht zu schaffen (oder nichts mehr offen), ist die Prognose
  // das Gleiche wie bestMoeglich.
  let prognose = bestMoeglich;
  if (benoetigt !== null) {
    prognose = abschneiden(stand, endnoteMalHunderttausend(stand, regel, benoetigt));
  }

  if (benoetigt === notenMax) {
    hinweise.push("Dein Ziel ist schon erreicht, auch wenn du alle offenen Module nur mit 4,0 bestehst.");
  }

  if (!gibtOffene) {
    if (stand.gibtUnbenotete) {
      hinweise.push("Alle offenen Module sind fixiert. Mit diesen Noten wird deine Endnote " + mitKomma(prognose) + ".");
    } else {
      hinweise.push("Es ist nichts mehr offen. Deine Endnote ist " + mitKomma(prognose) + ".");
    }
  }

  return {
    aktuellerSchnitt: aktuellerSchnitt,
    erreichbar: erreichbar,
    benoetigterSchnitt: benoetigt === null ? null : benoetigt / 100,
    naechsteNotenstufe: benoetigt === null ? null : notenstufeFuer(benoetigt, regel),
    prognose: prognose,
    bestMoeglich: bestMoeglich,
    // Ist das Ziel unerreichbar, zählen offene Module mit 1,0 wie bei prognose.
    semesterPrognose: schnittProSemester(modulListe, benoetigt === null ? notenMin : benoetigt),
    hinweise: hinweise
  };
}

module.exports = { berechne, inHundertstel };
