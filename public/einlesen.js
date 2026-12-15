/**
 * einlesen.js: Parser für den OC-Studienverlauf.
 * Macht aus dem eingefügten OC-Text eine Modulliste im Format aus VERTRAG.md
 * (id, name, cp, semester, status, note, fixiert, kolloquium).
 * Teilt Module laut data/regel.json auf (z. B. "Thesis / Kolloquium"),
 * überspringt Kompetenz-Checks und meldet nicht erkannte Zeilen als Hinweis.
 * Eingefügten Text nur per textContent ausgeben, nie per innerHTML.
 * Zuständig: Frontend
 */
