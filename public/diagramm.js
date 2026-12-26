/**
 * diagramm.js: Diagramm zur Ergebnisansicht.
 * Zeichnet zwei kleine Säulendiagramme als Inline-SVG ohne Bibliothek:
 * links die Endnote (bisher, Prognose, bestmöglich), rechts den Schnitt pro
 * Semester. Das Ziel ist in beiden eine gestrichelte Linie.
 * Zuständig: Ivo
 */
(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const container = document.getElementById("diagramm");

  // Zeichenfläche in SVG-Einheiten. Die echte Größe macht das CSS,
  // das SVG skaliert über viewBox mit.
  const BREITE = 400;
  const HOEHE = 270;
  const LINKS = 38;    // Platz für 1,0 bis 4,0
  const RECHTS = 350;  // danach kommt die Beschriftung "Ziel"
  const OBEN = 14;     // hier liegt die 1,0
  const UNTEN = 210;   // hier liegt die 4,0

  // createElement reicht bei SVG nicht, es braucht den Namensraum.
  function svgElement(name, attribute, text) {
    const element = document.createElementNS(SVG_NS, name);
    for (const schluessel in attribute) {
      element.setAttribute(schluessel, attribute[schluessel]);
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  }

  function htmlElement(name, klasse, text) {
    const element = document.createElement(name);
    element.className = klasse;
    element.textContent = text;
    return element;
  }

  // 1.7 -> "1,7"
  function mitKomma(zahl, stellen) {
    return zahl.toFixed(stellen).replace(".", ",");
  }

  // Note -> Höhe im SVG. y wächst im SVG nach unten, deshalb liegt die 1,0
  // von allein oben: Je höher die Säule, desto besser die Note.
  function yFuer(note) {
    return OBEN + (note - 1) / 3 * (UNTEN - OBEN);
  }

  // Zeichnet ein Diagramm. saeulen ist eine Liste aus
  // { name, note, stellen, offen }.
  function zeichneSaeulen(titel, saeulen, ziel) {
    const zielText = mitKomma(ziel, 1);

    // Screenreader lesen statt der Formen diesen Satz vor.
    const werte = saeulen.map((s) => s.name + " " + mitKomma(s.note, s.stellen));
    const svg = svgElement("svg", {
      viewBox: "0 0 " + BREITE + " " + HOEHE,
      role: "img",
      "aria-label": titel + ": " + werte.join(", ") + ". Ziel " + zielText + "."
    });

    // Hilfslinien
    for (let note = 1; note <= 4; note++) {
      const y = yFuer(note);
      svg.append(
        svgElement("line", { class: "d-raster", x1: LINKS, x2: RECHTS, y1: y, y2: y }),
        svgElement("text", { class: "d-achse", x: LINKS - 8, y: y + 5, "text-anchor": "end" }, mitKomma(note, 1))
      );
    }

    // Säulen, Wert und Name stehen darunter. So stößt keine Zahl mit der
    // Ziellinie zusammen, egal wie hoch die Säule ist.
    const platz = (RECHTS - LINKS) / saeulen.length;
    const dicke = Math.min(platz * 0.62, 44);
    saeulen.forEach((s, i) => {
      const mitte = LINKS + platz * (i + 0.5);
      const y = Math.min(yFuer(s.note), UNTEN - 2); // bei 4,0 bleibt ein Strich
      svg.append(
        svgElement("rect", {
          class: s.offen ? "d-offen" : "d-benotet",
          x: mitte - dicke / 2, y: y, width: dicke, height: UNTEN - y, rx: 3
        }),
        svgElement("text", { class: "d-wert", x: mitte, y: UNTEN + 24, "text-anchor": "middle" }, mitKomma(s.note, s.stellen)),
        svgElement("text", { class: "d-name", x: mitte, y: UNTEN + 45, "text-anchor": "middle" }, s.kurz || s.name)
      );
    });

    // Ziel: Linie bei 1,7 und ein Streifen bis 1,8. Es wird abgeschnitten,
    // also zählt alles unter 1,8 noch als 1,7.
    const yZiel = yFuer(ziel);
    const yGrenze = yFuer(Math.min(ziel + 0.1, 4));
    svg.append(
      svgElement("rect", { class: "d-zielstreifen", x: LINKS, y: yZiel, width: RECHTS - LINKS, height: yGrenze - yZiel }),
      svgElement("line", { class: "d-ziel", x1: LINKS, x2: RECHTS, y1: yZiel, y2: yZiel }),
      svgElement("text", { class: "d-zieltext", x: RECHTS + 6, y: yZiel + 5 }, "Ziel")
    );
    return svg;
  }

  function teil(titel, saeulen, ziel) {
    const box = htmlElement("div", "d-teil", "");
    box.append(htmlElement("h3", "d-titel", titel), zeichneSaeulen(titel, saeulen, ziel));
    return box;
  }

  // Wird nach jeder Berechnung aufgerufen.
  // antwort: Antwort 200 vom Server. anfrage: das, was gesendet wurde.
  // Die Anfrage wird gebraucht, weil Ziel und Status nicht in der Antwort stehen.
  function diagrammZeichnen(antwort, anfrage) {
    // Ohne Endnote (z. B. alles anerkannt) gibt es nichts zu zeichnen. Leeren,
    // damit nicht das Diagramm der letzten Berechnung stehen bleibt.
    if (antwort.prognose === null) {
      container.replaceChildren();
      return;
    }

    const ziel = anfrage.zielschnitt;
    const offene = anfrage.module.filter((modul) => modul.status === "offen");

    const endnote = [];
    if (antwort.aktuellerSchnitt !== null) {
      endnote.push({ name: "Bisher", note: antwort.aktuellerSchnitt, stellen: 2, offen: false });
    }
    endnote.push(
      { name: "Prognose", note: antwort.prognose, stellen: 1, offen: offene.length > 0 },
      { name: "Bestmöglich", note: antwort.bestMoeglich, stellen: 1, offen: offene.length > 0 }
    );

    const semester = antwort.semesterPrognose.map((eintrag) => ({
      name: "Semester " + eintrag.semester,
      kurz: eintrag.semester + ".",
      note: eintrag.schnitt,
      stellen: 2,
      offen: offene.some((modul) => modul.semester === eintrag.semester)
    }));

    const teile = [teil("Endnote", endnote, ziel)];
    if (semester.length > 0) {
      teile.push(teil("Schnitt pro Semester", semester, ziel));
    }

    const legende = document.createElement("figcaption");
    legende.append(
      htmlElement("span", "d-legende d-legende-benotet", "benotet"),
      htmlElement("span", "d-legende d-legende-offen", "mit offenen Modulen"),
      htmlElement("span", "d-legende d-legende-ziel", "Ziel " + mitKomma(ziel, 1) + " (unter " + mitKomma(ziel + 0.1, 1) + " reicht)"),
      htmlElement("span", "", "Je höher die Säule, desto besser die Note.")
    );

    // Ersetzt das alte Diagramm komplett, deshalb ist es nach jeder
    // Neuberechnung aktuell und nie doppelt da.
    container.replaceChildren(...teile, legende);
  }

  window.diagrammZeichnen = diagrammZeichnen;
})();
