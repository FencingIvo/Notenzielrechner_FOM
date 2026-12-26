/**
 * einlesen.js: Parser für den OC-Studienverlauf.
 * Macht aus dem eingefügten OC-Text eine Modulliste im Format aus VERTRAG.md
 * (id, name, cp, semester, status, note, fixiert, kolloquium).
 * Teilt Module laut data/regel.json auf (z. B. "Thesis / Kolloquium"),
 * überspringt Kompetenz-Checks und meldet nicht erkannte Zeilen als Hinweis.
 * Eingefügten Text nur per textContent ausgeben, nie per innerHTML.
 * Zuständig: Ivo (K-03 übernommen)
 */

// So ist der Text aus dem Online-Campus aufgebaut (siehe data/beispiel-oc.txt):
//
//   2. Fachsemester 28/28 ECTS        <- Semesterkopf
//   5 ECTS                            <- hier fängt ein Modul an
//   Fallstudie/Wissenschaftliches Arbeiten
//   1,7                               <- Note, fehlt bei offenen Modulen
//   Große Seminararbeit               <- eine oder mehrere Prüfungsformen
//   Präsentation
//
// Kompetenz-Checks haben keine ECTS-Zeile, die fangen direkt mit dem Namen an.
//
// Der Parser selbst fasst die Seite nicht an: Text und Regel rein, Module
// und nicht erkannte Zeilen raus.
function ocTextEinlesen(text, regel) {
  const module = [];
  const nichtErkannt = [];
  let studiengang = null;
  let semester = null;   // null, solange noch kein Semesterkopf kam
  let block = null;      // das Modul, das gerade gelesen wird

  function neuerBlock(zeile, cp) {
    return {
      zeile: zeile,
      cp: cp,
      name: null,
      note: null,
      statusText: null,
      pruefungen: [],
      kompetenzCheck: false
    };
  }

  function neuesModul(name, cp, status, note, istKolloquium) {
    return {
      id: crypto.randomUUID(),
      name: name,
      cp: cp,
      semester: semester === null ? 1 : semester,
      status: status,
      note: note,
      fixiert: false,
      kolloquium: istKolloquium
    };
  }

  // Macht aus dem gesammelten Block ein fertiges Modul. Wird aufgerufen,
  // sobald das nächste Modul oder Semester anfängt, und einmal am Ende.
  function blockAbschliessen() {
    if (block === null) {
      return;
    }
    const fertig = block;
    block = null;

    // ECTS-Zeile, nach der kein Modulname mehr kam
    if (fertig.name === null) {
      nichtErkannt.push(fertig.zeile);
      return;
    }

    // Kompetenz-Checks haben 0 CP und zählen nicht in die Note.
    if (fertig.kompetenzCheck) {
      return;
    }

    // "nicht bestanden" und eine 5,0 zählen laut Vertrag als offen.
    // Steht bei "anerkannt" oder "bestanden" eine Note dabei, zählt sie, das
    // Modul ist dann ganz normal benotet.
    const hatNote = fertig.note !== null && fertig.note <= regel.notenMax;
    let status = "offen";
    let note = null;
    if (hatNote && fertig.statusText !== "nicht bestanden") {
      status = "benotet";
      note = fertig.note;
    } else if (fertig.statusText === "anerkannt") {
      status = "anerkannt";
    } else if (fertig.statusText === "bestanden") {
      status = "bestanden";
    }

    // Module wie "Thesis / Kolloquium" stehen im OC als ein Block und werden
    // laut regel.json in mehrere Module aufgeteilt.
    const aufteilung = regel.aufteilen.find((eintrag) => eintrag.oc === fertig.name);
    if (aufteilung) {
      for (const teil of aufteilung.teile) {
        module.push(neuesModul(teil.name, teil.cp, status, note, teil.kolloquium === true));
      }
      return;
    }

    const modul = neuesModul(fertig.name, fertig.cp, status, note, false);

    // Mehr als eine Prüfungsform heißt Teilleistungen. Das Gewicht steht
    // nicht im OC-Text und bleibt deshalb null.
    if (fertig.pruefungen.length > 1) {
      modul.teilleistungen = fertig.pruefungen.map((art) => {
        return { art: art, gewicht: null, note: note, fixiert: false };
      });
    }

    module.push(modul);
  }

  for (const rohzeile of text.split("\n")) {
    const zeile = rohzeile.trim();
    if (zeile === "") {
      continue;
    }

    // "3. Fachsemester 19/27 ECTS" oder am Ende nur "8. Fachsemester"
    const semesterkopf = zeile.match(/^(\d+)\.\s*Fachsemester/);
    if (semesterkopf) {
      blockAbschliessen();
      semester = parseInt(semesterkopf[1], 10);
      continue;
    }

    // "5 ECTS": ein neues Modul fängt an, der Name steht in der nächsten Zeile
    const ects = zeile.match(/^(\d+(?:[.,]\d+)?)\s*ECTS$/);
    if (ects) {
      blockAbschliessen();
      block = neuerBlock(zeile, parseFloat(ects[1].replace(",", ".")));
      continue;
    }

    if (block !== null && block.name === null) {
      block.name = zeile;
      continue;
    }

    if (zeile.startsWith("Kompetenz-Check")) {
      blockAbschliessen();
      block = neuerBlock(zeile, 0);
      block.name = zeile;
      block.kompetenzCheck = true;
      continue;
    }

    // Zeilen, die zu keinem Modul gehören
    if (block === null) {
      if (semester === null) {
        // Kopf der Seite: Studiengang, "84 / 180 ECTS" und "Legende"
        if (/^\d+\s*\/\s*\d+\s*ECTS$/.test(zeile) || zeile === "Legende") {
          continue;
        }
        if (studiengang === null) {
          studiengang = zeile;
          continue;
        }
      }
      nichtErkannt.push(zeile);
      continue;
    }

    // Ab hier gehört die Zeile zum aktuellen Modul.
    const kleingeschrieben = zeile.toLowerCase();

    // Note wie "2,3". Die steht direkt nach dem Namen, also vor den Prüfungsformen.
    if (/^[1-5][,.]\d$/.test(zeile)) {
      if (block.note === null && block.pruefungen.length === 0) {
        block.note = parseFloat(zeile.replace(",", "."));
      } else {
        nichtErkannt.push(zeile);
      }
      continue;
    }

    if (kleingeschrieben === "anerkannt" || kleingeschrieben === "bestanden" || kleingeschrieben === "nicht bestanden") {
      block.statusText = kleingeschrieben;
      continue;
    }

    // Alles andere ist eine Prüfungsform (Klausur, Präsentation, ...).
    block.pruefungen.push(zeile);
  }

  blockAbschliessen();

  return { studiengang: studiengang, module: module, nichtErkannt: nichtErkannt };
}

// Der Teil mit der Seite: Button "Einlesen", Hinweise anzeigen und die Module
// an das Formular weitergeben. Wie in formular.js in einer Funktion, damit die
// Variablen nicht global werden.
(function () {
  const btnEinlesen = document.getElementById("btn-einlesen");
  const textFeld = document.getElementById("oc-text");
  const hinweise = document.getElementById("einlesen-hinweise");

  // Zeigt einen Text und darunter (falls vorhanden) eine Liste von Zeilen.
  // Die Zeilen kommen aus dem eingefügten Text, deshalb nur textContent.
  function zeigeHinweis(text, zeilen) {
    hinweise.textContent = "";
    const absatz = document.createElement("p");
    absatz.textContent = text;
    hinweise.appendChild(absatz);

    if (zeilen.length > 0) {
      const liste = document.createElement("ul");
      for (const zeile of zeilen) {
        const eintrag = document.createElement("li");
        eintrag.textContent = zeile;
        liste.appendChild(eintrag);
      }
      hinweise.appendChild(liste);
    }
  }

  async function einlesen() {
    hinweise.textContent = "";

    const text = textFeld.value;
    if (text.trim() === "") {
      zeigeHinweis("Bitte zuerst den Text aus dem Online-Campus einfügen.", []);
      textFeld.focus();
      return;
    }

    // Dieselbe Datei, die auch der Server liest.
    let regel;
    try {
      const antwort = await fetch("data/regel.json");
      if (!antwort.ok) {
        throw new Error("Status " + antwort.status);
      }
      regel = await antwort.json();
    } catch (fehler) {
      zeigeHinweis("Die Regel konnte nicht geladen werden. Bitte später erneut versuchen.", []);
      return;
    }

    const ergebnis = ocTextEinlesen(text, regel);

    if (ergebnis.module.length === 0) {
      zeigeHinweis("Im Text wurden keine Module erkannt. Ist das der Studienverlauf aus dem Online-Campus?", []);
      return;
    }

    if (ergebnis.nichtErkannt.length > 0) {
      zeigeHinweis("Diese Zeilen wurden nicht erkannt und fehlen im Formular:", ergebnis.nichtErkannt);
    }

    // Ab hier derselbe Formularaufbau wie beim Beispiel (formular.js).
    window.formularMitModulen(ergebnis.module);
  }

  btnEinlesen.addEventListener("click", einlesen);
})();
