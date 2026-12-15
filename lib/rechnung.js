/**
 * rechnung.js: Rechenkern nach § 35 RPO.
 * Reine Funktion ohne Server-Kram: bekommt Module, Zielschnitt und Regel und
 * liefert benoetigterSchnitt, erreichbar, bestMoeglich und prognose.
 * Endnote wird nach der 1. Nachkommastelle abgeschnitten, nicht gerundet.
 * Ganzzahlig rechnen, um Gleitkommafehler am Grenzwert zu vermeiden.
 * Wird von server.js benutzt und in test/rechnung.test.js getestet.
 * Zuständig: Backend
 */
