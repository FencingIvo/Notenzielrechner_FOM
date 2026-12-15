/**
 * server.js: Node-Server des Notenziel-Rechners.
 * Liefert die statischen Dateien aus public/ aus (richtiger Content-Type,
 * 404, Schutz gegen ../-Pfade) und stellt den Endpunkt POST /api/berechnung
 * bereit. Prüft dort alle Eingaben (400/405/413/415) und ruft lib/rechnung.js auf.
 * Die Rechenregel liest er nur aus seiner eigenen data/regel.json.
 * Start mit: npm start
 * Zuständig: Backend
 */
