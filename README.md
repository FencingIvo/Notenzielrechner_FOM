# Notenziel-Rechner

Welche Noten brauche ich in den offenen Modulen, um meine Wunsch-Endnote zu erreichen?

## Zweck

Du fügst deinen Studienverlauf aus dem Online-Campus (OC) der FOM ein oder lädst ein Beispiel, prüfst die Noten und gibst dein Notenziel ein. Die App berechnet, welchen Schnitt du in jedem offenen Modul höchstens haben darfst, und zeigt das Ergebnis mit Diagramm.

**Hinweis:** Dies ist kein offizielles Angebot der FOM. Das Ergebnis ist ohne Gewähr, maßgeblich ist die Prüfungsordnung.

## Online ausprobieren

[Auf StackBlitz starten](https://stackblitz.com/github/FencingIvo/Notenzielrechner_FOM?startScript=start), ohne Anmeldung.

Getestet am 28.12.2026 im privaten Fenster:

- Chrome: läuft
- Firefox: läuft

## Lokal starten

Du brauchst [Node.js](https://nodejs.org/) ab Version 18.

```
npm install
npm start
```

Danach <http://localhost:3000> öffnen. Die Tests laufen mit `npm test`.

## Benutzung

1. **Studienverlauf einfügen:** Im Online-Campus „Studienverlauf & Prüfungen“ öffnen, als Liste sortieren, alles markieren, kopieren, einfügen und „Einlesen“ klicken. Oder „Beispiel laden“.
2. **Noten prüfen und Ziel festlegen:** Noten bei Bedarf korrigieren und das Notenziel eintragen, z. B. 1,7. Erwartete Noten in offenen Modulen lassen sich fixieren, sie werden dann fest eingerechnet. Auf „Berechnen“ klicken.
3. **Ergebnis:** Zeigt den benötigten Schnitt und die nächste passende Notenstufe, ein Diagramm und alle Module nach Semester. Ist das Ziel nicht mehr erreichbar, steht dort die bestmögliche Endnote.

## Datenherkunft

- **Deine Daten:** Der eingefügte OC-Text wird nur im Browser gelesen. Zum Rechnen gehen die Module und das Notenziel als JSON an den Server der App (`POST /api/berechnung`). Der Server speichert sie nicht und protokolliert keine Anfragen, nur unerwartete Fehler gibt er in der Konsole aus.
- **Schriftart:** Die Seite lädt ihre Schrift von Google Fonts. Beim Öffnen geht deshalb eine Anfrage an Google.
- **Rechenregel:** `public/data/regel.json`, nach § 35 RPO i. d. F. vom 01.09.2026.
- **Beispieldaten:** `beispiel.json` und `beispiel-oc.txt` in `public/data/`. Die Module stammen aus dem Studiengang Wirtschaftsinformatik, die Noten sind fiktiv.
- **Kopieren aus dem OC:** Leerzeilen und Leerraum am Zeilenanfang und -ende werden ignoriert. Nicht erkannte Zeilen zeigt die App an. In Chrome und Firefox getestet, alle Module werden erkannt.

## Aufbau

| Datei | Inhalt | Zuständig |
|---|---|---|
| `public/index.html` | die einzige Seite der App | Kevin |
| `public/formular.js` | Eingabeformular, Prüfung im Browser, Anfrage an den Server | Kevin |
| `public/einlesen.js` | Parser für den OC-Text | Ivo |
| `public/ergebnis.js` | Ergebnisansicht: Kopfbereich und Modulblöcke | Kevin |
| `public/diagramm.js` | Diagramme als SVG | Ivo |
| `public/data/beispiel.json`, `public/data/regel.json` | Beispieldaten und Rechenregel | Ivo |
| `server.js` | Server: liefert die Seite aus, prüft und beantwortet Anfragen | Ivo |
| `lib/rechnung.js` | Rechenkern | Ivo |
| `test/rechnung.test.js` | Tests | Ivo |
| `package.json` | Abhängigkeiten und Startbefehle | Ivo |
| `public/style.css` | Gestaltung | gemeinsam |
| `public/data/beispiel-oc.txt` | Beispiel als OC-Text | gemeinsam |
| `VERTRAG.md` | Absprache: Datenmodell, Schnittstelle, Rechenregel | gemeinsam |
| `README.md`, `CLAUDE.md` | diese Beschreibung, Regeln für Claude Code | gemeinsam |

### Dateien ohne Kommentar

- `public/data/beispiel-oc.txt`: derselbe Datensatz wie `beispiel.json`,
  aber als OC-Text, damit man den Parser testen kann. Enthält keinen
  Kommentar, weil der Parser jede zusätzliche Zeile als „nicht erkannt“ melden würde.

## Lizenz

MIT, siehe [LICENSE](LICENSE).

## Projekt

Entstanden im Modul Web-Technologie an der FOM. Team: Ivo ([FencingIvo](https://github.com/FencingIvo)) und Kevin ([kevinchodo](https://github.com/kevinchodo)).
