/**
 * formular.js: Logik des Eingabeformulars.
 * Lädt das Beispiel per fetch, baut das Formular aus der Modulliste,
 * Module hinzufügen/löschen, Noten fixieren, Zielschnitt.
 * Prüft die Eingaben im Browser (Constraint Validation API, Fehler am Feld
 * per aria-describedby/aria-invalid) und schickt die Daten per
 * POST /api/berechnung an den Server. Ordnet 400-Antworten dem richtigen
 * Feld zu und meldet Netzwerkfehler.
 * Zuständig: Frontend
 */
