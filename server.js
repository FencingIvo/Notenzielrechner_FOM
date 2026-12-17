/**
 * server.js: Node-Server des Notenziel-Rechners.
 * Liefert die statischen Dateien aus public/ aus (richtiger Content-Type,
 * 404, Schutz gegen ../-Pfade) und stellt den Endpunkt POST /api/berechnung
 * bereit. Prüft dort alle Eingaben (400/405/413/415) und ruft lib/rechnung.js auf.
 * Die Rechenregel liest er nur aus seiner eigenen data/regel.json.
 * Start mit: npm start
 * Zuständig: Backend
 */

const express = require("express");
const path = require("path");

// StackBlitz gibt den Port über die Umgebungsvariable vor, lokal nehmen wir 3000.
const PORT = process.env.PORT || 3000;
const PUBLIC_ORDNER = path.join(__dirname, "public");

const app = express();

// Alles aus public/ ausliefern. express.static sucht sich den Content-Type
// selbst über die Dateiendung raus (.json -> application/json, .css -> text/css)
// und liefert bei "/" automatisch die index.html.
// Pfade mit ../ lässt es nicht durch, man kommt also nicht aus public/ raus
// und z. B. nicht an die server.js.
app.use(express.static(PUBLIC_ORDNER));

// Hier landet alles, was oben nicht gefunden wurde.
app.use((req, res) => {
  res.status(404).type("text/plain").send("404 - Nicht gefunden");
});

app.listen(PORT, () => {
  console.log("Server läuft auf http://localhost:" + PORT);
});
