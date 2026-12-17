/**
 * rechnung.test.js: automatische Tests für lib/rechnung.js (node:test).
 * Prüft u. a. die Testfälle aus dem Arbeitsplan (Grenzwert, Gleitkomma-Fall
 * 1,13 statt 1,14), bestmöglich, unerreichbar, nichts mehr offen, alles fixiert.
 * Start mit: npm test
 * Zuständig: Backend
 */

const test = require("node:test");
const assert = require("node:assert");

const { berechne, inHundertstel } = require("../lib/rechnung.js");
const regel = require("../public/data/regel.json");

// Baut ein Modul im Format aus VERTRAG.md. id und semester sind für die
// Rechnung egal, müssen aber da sein.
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
