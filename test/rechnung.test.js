/**
 * rechnung.test.js: automatische Tests für lib/rechnung.js (node:test).
 * Prüft u. a. die Testfälle aus dem Arbeitsplan (Grenzwert, Gleitkomma-Fall
 * 1,13 statt 1,14), bestmöglich, unerreichbar, nichts mehr offen, alles fixiert.
 * Prüft außerdem, ob der Parser (einlesen.js) nicht bestandene Module erkennt.
 * Start mit: npm test
 * Zuständig: Backend
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { berechne, inHundertstel } = require("../lib/rechnung.js");
const regel = require("../public/data/regel.json");

// Baut ein Modul im Format aus VERTRAG.md. Die id ist für die Rechnung egal,
// semester zählt nur für semesterPrognose.
function modul(name, cp, status, note) {
  return {
    id: name,
    name: name,
    cp: cp,
    semester: 1,
    status: status,
    note: note,
    fixiert: false,
    kolloquium: false
  };
}

function kolloquium() {
  const k = modul("Kolloquium", 3, "offen", null);
  k.kolloquium = true;
  return k;
}

// Testdatensatz A aus Issue I-03
function datensatzA() {
  return [
    modul("M1", 10, "benotet", 2.0),
    modul("M2", 8, "benotet", 2.3),
    modul("M3", 7, "offen", null),
    modul("Thesis", 9, "offen", null),
    kolloquium()
  ];
}

test("A, Ziel 2,0: benötigt 2,06 und bestmöglich 1,5", () => {
  const ergebnis = berechne(datensatzA(), 2.0, regel);
  assert.strictEqual(ergebnis.erreichbar, true);
  assert.strictEqual(ergebnis.benoetigterSchnitt, 2.06);
  assert.strictEqual(ergebnis.bestMoeglich, 1.5);
  assert.strictEqual(ergebnis.prognose, 2.0);
});

test("A, Ziel 3,0: benötigt 3,97", () => {
  const ergebnis = berechne(datensatzA(), 3.0, regel);
  assert.strictEqual(ergebnis.benoetigterSchnitt, 3.97);
  assert.strictEqual(ergebnis.prognose, 3.0);
});

test("A, Ziel 1,3: nicht erreichbar, bestmöglich 1,5", () => {
  const ergebnis = berechne(datensatzA(), 1.3, regel);
  assert.strictEqual(ergebnis.erreichbar, false);
  assert.strictEqual(ergebnis.benoetigterSchnitt, null);
  assert.strictEqual(ergebnis.bestMoeglich, 1.5);
  // unerreichbar -> Prognose ist das Bestmögliche
  assert.strictEqual(ergebnis.prognose, 1.5);
});

test("A, Ziel 3,3: schon mit 4,0 erreicht, mit Hinweis", () => {
  const ergebnis = berechne(datensatzA(), 3.3, regel);
  assert.strictEqual(ergebnis.erreichbar, true);
  assert.strictEqual(ergebnis.benoetigterSchnitt, 4.0);
  assert.strictEqual(ergebnis.hinweise.length, 1);
});

test("A, Ziel 2,0: kein Hinweis, wenn nichts Besonderes ist", () => {
  const ergebnis = berechne(datensatzA(), 2.0, regel);
  assert.deepStrictEqual(ergebnis.hinweise, []);
});

test("Gleitkommafalle: 2,3 × 8 CP ergibt exakt 18,4", () => {
  // In Hundertstel sind das 230 × 8 = 1840, also genau 18,40.
  assert.strictEqual(inHundertstel(2.3) * 8, 1840);
  // Zum Vergleich, warum nicht mit Kommazahlen gerechnet wird:
  assert.notStrictEqual(1.1 * 3, 3.3);
  assert.strictEqual(inHundertstel(1.1) * 3, 330);
});

test("A: aktueller Schnitt nur aus den benoteten Modulen", () => {
  // (2,0 × 10 + 2,3 × 8) / 18 = 2,1333...
  const ergebnis = berechne(datensatzA(), 2.0, regel);
  assert.strictEqual(ergebnis.aktuellerSchnitt, 2.13);
});

test("noch nichts benotet: aktueller Schnitt ist null", () => {
  const module = [
    modul("M1", 10, "offen", null),
    modul("Thesis", 9, "offen", null),
    kolloquium()
  ];
  const ergebnis = berechne(module, 2.0, regel);
  assert.strictEqual(ergebnis.aktuellerSchnitt, null);
  // alles offen: jede Note bis 2,09 ergibt abgeschnitten noch 2,0
  assert.strictEqual(ergebnis.benoetigterSchnitt, 2.09);
});

test("anerkannt und bestanden zählen nicht mit", () => {
  const module = datensatzA();
  module.push(modul("Anerkanntes Modul", 5, "anerkannt", null));
  module.push(modul("Kompetenz-Check", 0, "bestanden", null));
  const ergebnis = berechne(module, 2.0, regel);
  assert.strictEqual(ergebnis.benoetigterSchnitt, 2.06);
  assert.strictEqual(ergebnis.bestMoeglich, 1.5);
});

test("fixierte Note zählt wie eine echte Note", () => {
  const module = datensatzA();
  module[2].fixiert = true;   // M3 mit 7 CP
  module[2].note = 1.0;
  const ergebnis = berechne(module, 2.0, regel);
  // Thesis und Kolloquium dürfen dafür schlechter sein als 2,06
  assert.strictEqual(ergebnis.benoetigterSchnitt, 2.65);
  // der aktuelle Schnitt bleibt gleich, fixiert ist ja noch keine echte Note
  assert.strictEqual(ergebnis.aktuellerSchnitt, 2.13);
});

// ---------- Testfälle aus VERTRAG.md, Abschnitt 3 ----------
// Beide haben 177 CP ohne Kolloquium (168 CP Module + 9 CP Thesis).

test("Vertrag Testfall 1: 110 CP mit Schnitt 2,08, Ziel 1,7 -> 1,44", () => {
  // 2,0 × 90 + 2,3 × 13 + 2,7 × 7 = 228,8 und 228,8 / 110 = 2,08
  const module = [
    modul("benotet a", 90, "benotet", 2.0),
    modul("benotet b", 13, "benotet", 2.3),
    modul("benotet c", 7, "benotet", 2.7),
    modul("offene Module", 58, "offen", null),
    modul("Thesis", 9, "offen", null),
    kolloquium()
  ];
  const ergebnis = berechne(module, 1.7, regel);
  assert.strictEqual(ergebnis.aktuellerSchnitt, 2.08);
  assert.strictEqual(ergebnis.benoetigterSchnitt, 1.44);
  assert.strictEqual(ergebnis.bestMoeglich, 1.6);
  assert.strictEqual(ergebnis.prognose, 1.7);
});

test("Vertrag Testfall 2: Grenze genau auf zwei Stellen, 1,13 statt 1,14", () => {
  // 105 benotete CP mit Notensumme 2,0 × 40 + 2,3 × 15 + 2,7 × 50 = 249,5.
  // Mit 1,14 kommt genau 1,8 raus und das ist nicht mehr kleiner als 1,8.
  const module = [
    modul("benotet a", 40, "benotet", 2.0),
    modul("benotet b", 15, "benotet", 2.3),
    modul("benotet c", 50, "benotet", 2.7),
    modul("offene Module", 63, "offen", null),
    modul("Thesis", 9, "offen", null),
    kolloquium()
  ];
  const ergebnis = berechne(module, 1.7, regel);
  assert.strictEqual(ergebnis.erreichbar, true);
  assert.strictEqual(ergebnis.benoetigterSchnitt, 1.13);
  assert.strictEqual(ergebnis.bestMoeglich, 1.7);
});

// ---------- I-06: Randfälle und Zusatzwerte ----------

test("A: nächste Notenstufe, 2,06 -> 2,0 und 3,97 -> 3,7", () => {
  assert.strictEqual(berechne(datensatzA(), 2.0, regel).naechsteNotenstufe, 2.0);
  assert.strictEqual(berechne(datensatzA(), 3.0, regel).naechsteNotenstufe, 3.7);
});

test("unerreichbar: keine Notenstufe, Semester rechnen offene Module mit 1,0", () => {
  const module = datensatzA();
  module[2].semester = 2;
  const ergebnis = berechne(module, 1.3, regel);
  assert.strictEqual(ergebnis.erreichbar, false);
  assert.strictEqual(ergebnis.naechsteNotenstufe, null);
  assert.deepStrictEqual(ergebnis.semesterPrognose[1], { semester: 2, schnitt: 1.0 });
});

test("nichts mehr offen: Prognose ist die Endnote, mit Hinweis", () => {
  const module = datensatzA();
  for (const m of module) {
    m.status = "benotet";
    m.note = 2.0;
  }
  const ergebnis = berechne(module, 2.0, regel);
  assert.strictEqual(ergebnis.erreichbar, true);
  assert.strictEqual(ergebnis.benoetigterSchnitt, null);
  assert.strictEqual(ergebnis.prognose, 2.0);
  assert.deepStrictEqual(ergebnis.hinweise, ["Es ist nichts mehr offen. Deine Endnote ist 2,0."]);
  assert.strictEqual(berechne(module, 1.9, regel).erreichbar, false);
});

test("alle offenen fixiert: Prognose mit den fixierten Noten, mit Hinweis", () => {
  const module = datensatzA();
  for (const m of module.slice(2)) {
    m.fixiert = true;
    m.note = 1.0;
  }
  const ergebnis = berechne(module, 2.0, regel);
  assert.strictEqual(ergebnis.benoetigterSchnitt, null);
  assert.strictEqual(ergebnis.prognose, 1.5);
  assert.deepStrictEqual(ergebnis.hinweise, ["Alle offenen Module sind fixiert. Mit diesen Noten wird deine Endnote 1,5."]);
});

test("Ziel schon mit 4,0 erreicht: Notenstufe ist 4,0", () => {
  assert.strictEqual(berechne(datensatzA(), 3.3, regel).naechsteNotenstufe, 4.0);
});

test("alles anerkannt: keine Endnote, aber ein Hinweis", () => {
  const module = datensatzA();
  for (const m of module) {
    m.status = "anerkannt";
    m.note = null;
  }
  const ergebnis = berechne(module, 2.0, regel);
  assert.strictEqual(ergebnis.prognose, null);
  assert.strictEqual(ergebnis.bestMoeglich, null);
  assert.deepStrictEqual(ergebnis.semesterPrognose, []);
  assert.strictEqual(ergebnis.hinweise.length, 1);
});

test("nur die Module anerkannt, Kolloquium offen: auch keine Endnote", () => {
  const module = datensatzA();
  for (const m of module.slice(0, 4)) {
    m.status = "anerkannt";
    m.note = null;
  }
  assert.strictEqual(berechne(module, 2.0, regel).prognose, null);
});

test("anerkannt ohne Note: zählt auch im Semesterschnitt nicht", () => {
  const module = datensatzA();
  const anerkannt = modul("Anerkannt", 5, "anerkannt", null);
  anerkannt.semester = 2;
  module.push(anerkannt);
  const ergebnis = berechne(module, 2.0, regel);
  assert.strictEqual(ergebnis.benoetigterSchnitt, 2.06);
  assert.deepStrictEqual(ergebnis.semesterPrognose.map((s) => s.semester), [1]);
});

test("Schnitt pro Semester: nach Semester sortiert, offene mit dem benötigten Schnitt", () => {
  const module = datensatzA();
  module[0].semester = 3;
  module[1].semester = 1;
  module[2].semester = 3;
  module[3].semester = 10;
  module[4].semester = 10;
  // Semester 3: (2,0 × 10 + 2,06 × 7) / 17 = 2,0247
  assert.deepStrictEqual(berechne(module, 2.0, regel).semesterPrognose, [
    { semester: 1, schnitt: 2.3 },
    { semester: 3, schnitt: 2.02 },
    { semester: 10, schnitt: 2.06 }
  ]);
});

test("alle Teilleistungen fixiert: gewichtete Modulnote, nicht gerundet", () => {
  const m = modul("Projekt", 10, "offen", null);
  m.fixiert = true;
  m.teilleistungen = [
    { art: "Projektarbeit", gewicht: 0.7, note: 1.7, fixiert: true },
    { art: "Präsentation", gewicht: 0.3, note: 2.0, fixiert: true }
  ];
  const k = kolloquium();
  k.status = "benotet";

  // 0,7 × 1,7 + 0,3 × 2,0 = 1,79
  // Kolloquium 1,8: 0,9 × 1,79 + 0,18 = 1,791. Auf 1,8 gerundet käme 1,8 raus.
  k.note = 1.8;
  assert.strictEqual(berechne([m, k], 1.7, regel).prognose, 1.7);
  // Kolloquium 1,9: 0,9 × 1,79 + 0,19 = 1,801. Auf 1,7 abgeschnitten käme 1,7 raus.
  k.note = 1.9;
  assert.strictEqual(berechne([m, k], 1.7, regel).prognose, 1.8);
});

test("Gewichte mit Nachkommastelle: 12,5 % und 87,5 % werden nicht gerundet", () => {
  const m = modul("Projekt", 10, "offen", null);
  m.fixiert = true;
  m.teilleistungen = [
    { art: "Präsentation", gewicht: 0.125, note: 1.0, fixiert: true },
    { art: "Klausur", gewicht: 0.875, note: 2.0, fixiert: true }
  ];
  const k = kolloquium();
  k.status = "benotet";
  k.note = 1.1;

  // 0,125 × 1,0 + 0,875 × 2,0 = 1,875, Endnote 0,9 × 1,875 + 0,11 = 1,7975.
  // Mit 13 % und 88 % gerechnet käme 1,811 und damit 1,8 raus.
  assert.strictEqual(berechne([m, k], 1.7, regel).prognose, 1.7);
});

test("Teilleistungen nicht fixiert: Modul bleibt normal offen", () => {
  const module = datensatzA();
  module[2].teilleistungen = [
    { art: "Klausur", gewicht: null, note: null, fixiert: false },
    { art: "Präsentation", gewicht: null, note: null, fixiert: false }
  ];
  assert.strictEqual(berechne(module, 2.0, regel).benoetigterSchnitt, 2.06);
});

// ---------- Durchgefallen: Parser und Rechnung zusammen ----------

// einlesen.js ist ein Browser-Skript und hat kein module.exports. Deshalb wird
// es hier mit einem leeren Ersatz für document geladen.
function ladeParser() {
  const code = fs.readFileSync(path.join(__dirname, "../public/einlesen.js"), "utf8");
  const umgebung = {
    crypto: globalThis.crypto,
    document: { getElementById: () => ({ addEventListener: () => {} }) },
    window: {}
  };
  vm.runInNewContext(code, umgebung);
  return umgebung.ocTextEinlesen;
}

// So kann ein nicht bestandenes Modul im Text stehen.
const DURCHGEFALLEN = {
  "ohne Note": [],
  "mit 5,0": ["5,0"],
  "mit nicht bestanden": ["nicht bestanden"],
  "mit 5,0 und nicht bestanden": ["5,0", "nicht bestanden"]
};

for (const [fall, zeilen] of Object.entries(DURCHGEFALLEN)) {
  test("durchgefallen " + fall + ": Modul ist offen und wird mitgerechnet", () => {
    const text = ["1. Fachsemester 10/15 ECTS", "10 ECTS", "Management Basics", "2,0", "Klausur",
      "5 ECTS", "Mathematik", ...zeilen, "Klausur",
      "7. Fachsemester 0/12 ECTS", "12 ECTS", "Thesis / Kolloquium", "Abschlussarbeit"].join("\n");
    const gelesen = ladeParser()(text, regel);
    const mathe = gelesen.module.find((m) => m.name === "Mathematik");

    assert.strictEqual(gelesen.nichtErkannt.length, 0);
    assert.strictEqual(mathe.status, "offen");
    assert.strictEqual(mathe.note, null);
    assert.strictEqual(mathe.cp, 5);
    assert.strictEqual(mathe.semester, 1);
    assert.strictEqual(mathe.teilleistungen, undefined);
    // Die 5,0 darf nicht in den aktuellen Schnitt rutschen.
    assert.strictEqual(berechne(gelesen.module, 2.0, regel).aktuellerSchnitt, 2.0);
  });
}

test("anerkannt mit Note ist benotet, ohne Note bleibt es anerkannt", () => {
  const text = ["1. Fachsemester 10/10 ECTS",
    "5 ECTS", "Mathematik", "2,3", "anerkannt",
    "5 ECTS", "Englisch", "anerkannt"].join("\n");
  const [mathe, englisch] = ladeParser()(text, regel).module;
  assert.strictEqual(mathe.status, "benotet");
  assert.strictEqual(mathe.note, 2.3);
  assert.strictEqual(englisch.status, "anerkannt");
  assert.strictEqual(englisch.note, null);
});
