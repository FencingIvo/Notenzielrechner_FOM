# VERTRAG.md

Gemeinsame Absprache zwischen Frontend und Backend: Datenmodell,
Schnittstelle (POST /api/berechnung), Rechenregel, Validierung und
Zuständigkeiten. Einzige Schnittstelle zwischen den Rollen, wird nur
gemeinsam geändert.

Zuständig: gemeinsam
# VERTRAG.md – Notenziel-Rechner
Stand: 28.12.2026 · Kevin Chodowiec, Ivo Wundling

## 1. Datenmodell
### Modul
| Feld | Typ | Bedeutung |
|---|---|---|
| id | String | `crypto.randomUUID()`, auch für selbst hinzugefügte Module |
| name | String | Modulname |
| cp | Zahl | Credit Points (Kompetenz-Checks: 0) |
| semester | Zahl | Fachsemester |
| status | String | `benotet` · `offen` · `anerkannt` · `bestanden` |
| note | Zahl / null | Dezimalzahl mit Punkt (1.7), im Formular mit Komma |
| fixiert | Boolean | erwartete Note festgesetzt (nur bei `offen`) |
| kolloquium | Boolean | nur beim Kolloquium `true` |
| teilleistungen | Array (optional) | nur bei Modulen mit mehreren Prüfungen |

### Teilleistung
| Feld | Typ | Bedeutung |
|---|---|---|
| art | String | z. B. „Klausur“, „Große Seminararbeit“ |
| gewicht | Zahl / null | größer 0 bis 1, alle zusammen = 1. Steht nicht im OC-Text, muss deshalb immer von Hand eingegeben werden. Der Parser setzt `null`. |
| note | Zahl / null | erwartete Teilnote |
| fixiert | Boolean | Teilnote festgesetzt (bei allen Teilleistungen eines Moduls gleich) |

### Regeln
- `benotet`: Note ist ein Fakt. Korrigierbar (falls falsch erkannt), aber nicht fixierbar.
- `offen`: bekommt den benötigten Schnitt, außer es ist fixiert. „Nicht bestanden“ zählt als `offen`.
- `anerkannt` (ohne Note) und `bestanden` (z. B. Kompetenz-Checks): werden angezeigt, zählen aber nicht in die Note.
- Teilleistungen: **alle oder keine**.
  - Alle fixiert: Jede braucht Note **und** Gewicht, auch wenn der OC-Text das Gewicht nicht enthält. Der Server bildet daraus die Modulnote (gewichtete Summe), das Modul gilt als fixiert. `note` des Moduls bleibt in der Anfrage `null`.
  - Keine fixiert: Das Modul ist normal `offen` und bekommt den benötigten Schnitt. Gewichte sind dann nicht nötig.
  - Nur einige fixiert: Fehler 400. Grund: Sonst bräuchten Rechenkern, Validierung, Anzeige und Tests einen Sonderfall für halb bekannte Module.
- Der Parser teilt den OC-Block „Thesis / Kolloquium“ (12 CP) in Thesis (9 CP) und Kolloquium (3 CP, `kolloquium: true`).

### beispiel.json
```json
{
  "studiengang": "Wirtschaftsinformatik – Business Information Systems",
  "module": [
    {
      "id": "3f0c9a52-6d1e-4b7a-9c35-1e8f2a7b4d10",
      "name": "Management Basics",
      "cp": 10,
      "semester": 1,
      "status": "benotet",
      "note": 1.7,
      "fixiert": false,
      "kolloquium": false
    },
    {
      "id": "b81d47e6-2c9f-4f03-8a6b-5d70c3e91f24",
      "name": "IT-Infrastruktur",
      "cp": 6,
      "semester": 3,
      "status": "offen",
      "note": null,
      "fixiert": true,
      "kolloquium": false,
      "teilleistungen": [
        { "art": "Klausur", "gewicht": 0.5, "note": 2.0, "fixiert": true },
        { "art": "Präsentation", "gewicht": 0.5, "note": 1.0, "fixiert": true }
      ]
    },
    {
      "id": "e5a2706b-94d3-4c18-b7f1-08c6d25e3a97",
      "name": "Kolloquium",
      "cp": 3,
      "semester": 7,
      "status": "offen",
      "note": null,
      "fixiert": false,
      "kolloquium": true
    }
  ]
}
```
So sieht jedes Modul aus, in `beispiel.json` und in der Anfrage (Abschnitt 2). Der Ausschnitt zeigt ein benotetes Modul, ein offenes mit fixierten Teilleistungen und das Kolloquium. Alle Felder sind immer vorhanden, nur `teilleistungen` darf fehlen. Die Werte (auch CP und Semester) sind Beispielwerte.

Herkunft: anonymisiert. Die Noten sind fiktiv (ausgedacht), die Module stammen aus dem Studiengang „Wirtschaftsinformatik – Business Information Systems“. Dazu `beispiel-oc.txt`: derselbe Datensatz als OC-Text zum Testen des Parsers, ebenfalls mit fiktiven Noten.

### regel.json
```json
{
  "quelle": "§ 35 RPO i. d. F. vom 01.09.2026",
  "anteilModule": 0.9,
  "anteilKolloquium": 0.1,
  "nachkommastellen": 1,
  "verfahren": "abschneiden",
  "notenMin": 1.0,
  "notenMax": 4.0,
  "notenstufen": [1.0, 1.3, 1.7, 2.0, 2.3, 2.7, 3.0, 3.3, 3.7, 4.0],
  "aufteilen": [
    {
      "oc": "Thesis / Kolloquium",
      "teile": [
        { "name": "Thesis", "cp": 9 },
        { "name": "Kolloquium", "cp": 3, "kolloquium": true }
      ]
    }
  ]
}
```
Die Rechenregel steht nur hier, nicht in `beispiel.json`. Browser und Server lesen dieselbe Datei, der Server nimmt die Regel nie aus der Anfrage.

## 2. Schnittstelle
`POST /api/berechnung`, Content-Type `application/json`

### Anfrage
```json
{
  "zielschnitt": 1.7,
  "module": [
    {
      "id": "3f0c9a52-6d1e-4b7a-9c35-1e8f2a7b4d10",
      "name": "Management Basics",
      "cp": 10,
      "semester": 1,
      "status": "benotet",
      "note": 1.7,
      "fixiert": false,
      "kolloquium": false
    },
    {
      "id": "b81d47e6-2c9f-4f03-8a6b-5d70c3e91f24",
      "name": "IT-Infrastruktur",
      "cp": 6,
      "semester": 3,
      "status": "offen",
      "note": null,
      "fixiert": true,
      "kolloquium": false,
      "teilleistungen": [
        { "art": "Klausur", "gewicht": 0.5, "note": 2.0, "fixiert": true },
        { "art": "Präsentation", "gewicht": 0.5, "note": 1.0, "fixiert": true }
      ]
    },
    {
      "id": "e5a2706b-94d3-4c18-b7f1-08c6d25e3a97",
      "name": "Kolloquium",
      "cp": 3,
      "semester": 7,
      "status": "offen",
      "note": null,
      "fixiert": false,
      "kolloquium": true
    }
  ]
}
```
`module` hat genau dasselbe Format wie in `beispiel.json`. Gesendet werden immer alle Module, nicht nur die offenen. Die Regel wird nicht mitgeschickt, der Server liest sie aus `public/data/regel.json`.

### Antwort 200
```json
{
  "aktuellerSchnitt": 2.08,
  "erreichbar": true,
  "benoetigterSchnitt": 1.44,
  "naechsteNotenstufe": 1.3,
  "prognose": 1.7,
  "bestMoeglich": 1.6,
  "semesterPrognose": [ { "semester": 5, "schnitt": 1.44 } ],
  "hinweise": []
}
```
| Feld | Typ | Wofür |
|---|---|---|
| aktuellerSchnitt | Zahl / null | Ist-Stand: CP-gewichteter Schnitt der `benotet`en Module ohne Kolloquium, 2 Nachkommastellen. `null`, wenn noch nichts benotet ist. |
| erreichbar | Boolean | Ob der Zielschnitt noch zu schaffen ist. Steuert, ob die Ergebnisansicht Noten oder den Fehlerfall zeigt. |
| benoetigterSchnitt | Zahl / null | Note, die in jedem offenen, nicht fixierten Modul höchstens herauskommen darf. Hauptergebnis, 2 Nachkommastellen. `null` siehe Fälle unten. |
| naechsteNotenstufe | Zahl / null | Schlechteste echte Notenstufe, die dafür noch reicht (z. B. 1,3 bei 1,44). `null`, wenn `benoetigterSchnitt` `null` ist. |
| prognose | Zahl / null | Endnote (abgeschnitten), wenn alle offenen Module genau `benoetigterSchnitt` bekommen. Ist das Ziel unerreichbar, gleich `bestMoeglich`. `null`, wenn keine Endnote berechenbar ist, weil das Kolloquium oder alle anderen Module `anerkannt` oder `bestanden` sind und damit nicht in die Note zählen. |
| bestMoeglich | Zahl / null | Endnote (abgeschnitten), wenn alle offenen Module 1,0 bekommen. Zeigt, was höchstens noch drin ist. `null` im selben Fall wie `prognose`. |
| semesterPrognose | Array | Ein Eintrag pro Semester für das Diagramm: `semester` (Zahl) und `schnitt` (Zahl, CP-gewichtet, 2 Nachkommastellen). |
| hinweise | Array von Strings | Texte für den Nutzer, die kein Fehler sind (z. B. „Ziel schon mit 4,0 erreicht“). Leer, wenn es nichts zu melden gibt. |

| Fall | benoetigterSchnitt | Sonst |
|---|---|---|
| Ziel erreichbar | Zahl | — |
| Ziel unerreichbar | null | `erreichbar: false`, `bestMoeglich` gefüllt |
| Ziel schon mit 4,0 erreicht | 4.0 | Hinweis |
| Keine offenen Module | null | Hinweis, `prognose` = Endnote |
| Alle offenen fixiert | null | Hinweis, `prognose` mit fixierten Noten |
| Nichts mehr offen / alle fixiert, Ziel verfehlt | null | `erreichbar: false`, Hinweis, `prognose` = `bestMoeglich` = Endnote |
| Keine Endnote berechenbar | null | `erreichbar: false`, `prognose` und `bestMoeglich` `null`, `semesterPrognose` leer, Hinweis |

### Antwort 400 (Liste aller Fehler)
```json
{ "fehler": [
  { "feld": "<id>.note", "meldung": "Note muss zwischen 1,0 und 4,0 liegen" },
  { "feld": "zielschnitt", "meldung": "Zielschnitt fehlt" }
] }
```
Der Server sammelt alle Fehler und schickt sie zusammen. `feld` nennt das Eingabefeld, damit das Formular die Meldung direkt dort anzeigt. `<id>` ist die Modul-ID, `<n>` die Position der Teilleistung ab 0.

| feld | Auslöser | meldung |
|---|---|---|
| anfrage | Body ist kein gültiges JSON | Anfrage ist kein gültiges JSON |
| zielschnitt | fehlt | Zielschnitt fehlt |
| zielschnitt | keine Zahl oder außerhalb 1,0–4,0 | Zielschnitt muss zwischen 1,0 und 4,0 liegen |
| zielschnitt | mehr als eine Nachkommastelle | Zielschnitt darf nur eine Nachkommastelle haben |
| module | fehlt, kein Array oder leer | Mindestens ein Modul angeben |
| module | ein Modul ohne `id` | Modul ohne ID |
| module | mehr als ein Modul mit `kolloquium: true` | Es darf nur ein Kolloquium geben |
| module | kein Modul mit `kolloquium: true` | Kolloquium fehlt |
| `<id>.id` | ID kommt mehrfach vor | Modul-ID ist doppelt |
| `<id>.name` | fehlt oder leer | Modulname fehlt |
| `<id>.cp` | keine Zahl oder nicht größer 0 (Ausnahme: 0 bei `bestanden`) | Credit Points müssen größer als 0 sein |
| `<id>.semester` | keine ganze Zahl ab 1 | Semester muss eine ganze Zahl ab 1 sein |
| `<id>.status` | unbekannter Wert | Status ist ungültig |
| `<id>.note` | `benotet` ohne Note | Note fehlt |
| `<id>.note` | keine Zahl oder außerhalb 1,0–4,0 | Note muss zwischen 1,0 und 4,0 liegen |
| `<id>.note` | mehr als eine Nachkommastelle | Note darf nur eine Nachkommastelle haben |
| `<id>.note` | `fixiert` ohne Note und ohne fixierte Teilleistungen | Zum Fixieren muss eine Note eingetragen sein |
| `<id>.fixiert` | `fixiert` bei einem anderen Status als `offen` | Nur offene Module können fixiert werden |
| `<id>.teilleistungen` | nur einige Teilleistungen fixiert | Bitte alle Teilleistungen fixieren oder keine |
| `<id>.teilleistungen` | alle fixiert, Gewichte ergeben nicht 100 % | Gewichte müssen zusammen 100 % ergeben |
| `<id>.teilleistungen.<n>.art` | fehlt oder leer | Art der Teilleistung fehlt |
| `<id>.teilleistungen.<n>.gewicht` | fixiert ohne Gewicht | Gewicht fehlt |
| `<id>.teilleistungen.<n>.gewicht` | nicht größer 0 oder über 1 | Gewicht muss über 0 % und höchstens 100 % sein |
| `<id>.teilleistungen.<n>.note` | fixiert ohne Note | Teilnote fehlt |
| `<id>.teilleistungen.<n>.note` | außerhalb 1,0–4,0 oder mehr als eine Nachkommastelle | Teilnote muss zwischen 1,0 und 4,0 liegen, mit einer Nachkommastelle |

Ein unerreichbares Ziel ist **kein** Fehler, sondern Antwort 200 mit `erreichbar: false`.

## 3. Rechenregel (§ 35 RPO i. d. F. vom 01.09.2026)
- Endnote = 0,9 × CP-gewichteter Schnitt aller benoteten/fixierten/offenen Module außer Kolloquium + 0,1 × Kolloquium
- Abschneiden nach der 1. Nachkommastelle (§ 26): Ziel 1,7 ist erreicht, wenn der rechnerische Wert **< 1,8** ist.
- benoetigterSchnitt: größte einheitliche Note x für alle offenen, nicht fixierten Module (inkl. Kolloquium), mit der das Ziel erreicht wird. Gesucht ist der größte Wert mit 2 Nachkommastellen, bei dem der rechnerische Wert noch **echt kleiner** als Ziel + 0,1 ist. Einfaches Abrunden reicht nicht, wenn die Grenze genau auf 2 Nachkommastellen liegt (Testfall 2).
- Vergleiche mit ganzen Zahlen rechnen (Noten × 100), weil JavaScript sonst an der Grenze falsch liegt.
- bestMoeglich: Endnote, wenn alle offenen Module 1,0 bekommen (abgeschnitten).
- naechsteNotenstufe: größte Stufe aus 1,0 · 1,3 · 1,7 · 2,0 · 2,3 · 2,7 · 3,0 · 3,3 · 3,7 · 4,0, die ≤ benoetigterSchnitt ist.
- semesterPrognose: CP-gewichteter Schnitt pro Semester aus erledigten, fixierten und benötigten Noten.
- Beide Testfälle: 177 CP ohne Kolloquium (168 CP Module + 9 CP Thesis), dazu das Kolloquium.
- **Testfall 1:** 110 benotete CP mit Schnitt 2,08, Rest offen, Ziel 1,7 → benoetigterSchnitt **1,44**, Stufe 1,3, bestMoeglich 1,6. Probe: 1,44 ergibt 1,798 (→ 1,7), 1,45 ergibt 1,802 (→ 1,8).
- **Testfall 2:** 105 benotete CP mit Notensumme (Note × CP) 249,5, Rest offen, Ziel 1,7 → benoetigterSchnitt **1,13**, Stufe 1,0, bestMoeglich 1,7. Probe: 1,14 ergibt genau 1,8, Ziel verfehlt.

## 4. Validierung (Browser und Server)
- Note: 1,0–4,0, Komma oder Punkt, eine Nachkommastelle
- Zielschnitt: Pflicht, 1,0–4,0, eine Nachkommastelle
- Neues Modul: Name, CP > 0, Semester, Note optional, Fixieren optional
- Fixiert nur mit eingetragener Note (oder wenn alle Teilleistungen fixiert sind)
- Teilleistungen: alle fixiert oder keine. Wenn fixiert, dann jede mit Note und Gewicht, Gewichte zusammen 100 % (in Zehntelprozent vergleichen, damit z. B. 12,5 % + 87,5 % geht; als ganze Zahlen, denn 0.7 + 0.2 + 0.1 ergibt in JavaScript nicht genau 1)
- Genau ein Modul muss das Kolloquium sein. Der Browser prüft das vor dem Senden, der Server antwortet sonst mit 400.
- Browser: Popup am Feld (Constraint Validation API) + Fehlerliste über dem Formular
- Server: prüft alles erneut, antwortet mit 400 und Fehlerliste

## 5. Zuständigkeiten
| Datei | Wer |
|---|---|
| public/index.html, public/formular.js | Kevin |
| public/einlesen.js (Parser für den OC-Text, K-03) | Ivo |
| public/ergebnis.js (Kopfbereich, Modulblöcke) | Kevin |
| public/diagramm.js (Ist, Ziel, Prognose, Semesterprognose) | Ivo |
| public/data/beispiel.json, public/data/regel.json | Ivo |
| server.js, lib/rechnung.js, test/rechnung.test.js, package.json | Ivo |
| public/style.css, public/data/beispiel-oc.txt, README.md, VERTRAG.md, CLAUDE.md | gemeinsam |

Schnittstelle Einlesen → Formular: `einlesen.js` übergibt die eingelesenen Module über `window.formularMitModulen(module)` an `formular.js`. Das Formular baut sich danach genauso auf wie beim Beispiel.

Eine Seite: Eingabe und Ergebnis stehen beide in `index.html`. Der Ergebnisbereich ist zuerst ausgeblendet. Nach der Antwort füllen ihn `ergebnis.js` und `diagramm.js`, dann wird er eingeblendet. Das Formular bleibt dabei ausgefüllt, so kann man direkt neu berechnen.

## 6. Arbeitsweise
- Branches `kevin/<thema>` und `ivo/<thema>`, Merge nach `main` per Pull Request, StackBlitz läuft auf `main`
- Fremde Dateien nur nach Absprache ändern
- Prompt-Protokoll in `protokoll/kevin/` und `protokoll/ivo/`: Datum, Ziel, Prompt wörtlich, Ausgabe/Screenshot, Fehler, Änderung. Screenshots als `JJJJ-MM-TT_nr.png`
- KI-Werkzeug: Claude Code (Modell und Version notieren)
- Offen: Prüfungsamt bestätigt Gewichtung der Thesis (zuständig: ___)
- Erledigt: Rechenregeln aus Abschnitt 3 in I-03 umgesetzt, Testfall 1 und 2 laufen als Tests in test/rechnung.test.js
- Offen: Wird die Modulnote aus Teilleistungen gerundet oder abgeschnitten? Bis zur Klärung wird mit der ungerundeten Summe gerechnet.
