/**
 * ergebnis.js: Ergebnisansicht.
 * Baut aus der Serverantwort und der Anfrage den Kopfbereich (aktueller
 * Schnitt, Ziel, benötigter Schnitt bzw. bestmöglich oder voraussichtliche
 * Endnote, Hinweise) und die Modulblöcke pro Semester. Wird nach jeder
 * Berechnung von formular.js aufgerufen und füllt beide Container neu.
 * Zuständig: Kevin
 */

// Wie in formular.js: Alles steht in einer Funktion, die sofort ausgeführt
// wird. So landen die Variablen nicht im globalen Namensraum.
(function () {
  const ergebnis = document.getElementById("ergebnis");
  const hErgebnis = document.getElementById("h-ergebnis");
  const kopf = document.getElementById("ergebnis-kopf");
  const semesterBereich = document.getElementById("ergebnis-semester");
  // Aus dem Formular (index.html), für den Button "Mit Ziel … rechnen".
  const formular = document.getElementById("modulformular");
  const zielFeld = document.getElementById("zielschnitt");

  // ---------- Hilfsfunktionen ----------

  // Zahl mit Komma und fester Anzahl Nachkommastellen:
  // mitKomma(1.44, 2) -> "1,44", mitKomma(2, 1) -> "2,0".
  function mitKomma(zahl, stellen) {
    return zahl.toFixed(stellen).replace(".", ",");
  }

  // Neues Element, klasse und text sind optional. Text immer per
  // textContent, nie per innerHTML: Modulnamen kommen aus eingefügtem Text,
  // darin stehendes HTML wird so nur als Text angezeigt und nie ausgeführt.
  function element(name, klasse, text) {
    const neu = document.createElement(name);
    if (klasse) {
      neu.className = klasse;
    }
    if (text !== undefined) {
      neu.textContent = text;
    }
    return neu;
  }

  // Ein Paar aus Begriff (dt) und Wert (dd). Das div fasst beide zusammen,
  // das ist in einer dl erlaubt und nötig, damit jedes Paar per CSS eine
  // Kachel wird. hervorheben: Hauptwert, mit Rahmen und größerer Zahl.
  function eintrag(begriff, wert, hervorheben) {
    const paar = element("div", hervorheben ? "e-wert e-wert-haupt" : "e-wert");
    paar.append(element("dt", "", begriff), element("dd", "", wert));
    return paar;
  }

  // ---------- 1. Kopf ----------

  // Werte als Beschreibungsliste, darunter ein Satz und die Hinweise.
  // Welche Werte dastehen, hängt vom Fall aus der Tabelle im VERTRAG ab.
  function kopfAufbauen(antwort, anfrage) {
    let aktuell = "noch keine Note";
    if (antwort.aktuellerSchnitt !== null) {
      aktuell = mitKomma(antwort.aktuellerSchnitt, 2);
    }
    const ziel = mitKomma(anfrage.zielschnitt, 1);

    const werte = element("dl", "e-werte");
    werte.append(
      eintrag("Aktueller Schnitt", aktuell, false),
      eintrag("Dein Ziel", ziel, false)
    );

    // Satz unter den Werten. Bleibt leer, wenn der Hinweis alles erklärt.
    let satz = "";
    // Button unter dem Satz, nur wenn das Ziel unerreichbar ist und noch
    // Module offen sind. Bleibt sonst null.
    let zielButton = null;

    // Die Reihenfolge der Fälle ist wichtig: Ohne Endnote schickt der
    // Server auch erreichbar: false und bestMoeglich: null. Deshalb wird
    // prognose zuerst geprüft.
    if (antwort.prognose === null) {
      // Keine Endnote berechenbar: nur die beiden Werte oben, den Grund
      // nennt der Hinweis.
    } else if (!antwort.erreichbar) {
      // Gibt es noch ein offenes, nicht fixiertes Modul, kann man sich
      // verbessern: Bestmöglich zeigen. Sonst (alles benotet oder fixiert)
      // steht die Endnote schon fest, den Rest sagt der Hinweis.
      const gibtOffene = anfrage.module.some((m) => m.status === "offen" && !m.fixiert);
      if (gibtOffene) {
        const best = mitKomma(antwort.bestMoeglich, 1);
        werte.append(eintrag("Bestmöglich", best, true));
        satz = "Dein Ziel " + ziel + " ist nicht mehr erreichbar. Bestmöglich ist noch " + best + ".";
        zielButton = mitZielRechnenButton(best);
      } else {
        werte.append(eintrag("Voraussichtliche Endnote", mitKomma(antwort.prognose, 1), true));
        satz = "Dein Ziel " + ziel + " wird mit diesen Noten nicht erreicht.";
      }
    } else if (antwort.benoetigterSchnitt === null) {
      // Erreichbar, aber nichts mehr offen oder alles fixiert: Es gibt
      // keinen benötigten Schnitt, nur die Endnote. Den Rest sagt der Hinweis.
      werte.append(eintrag("Voraussichtliche Endnote", mitKomma(antwort.prognose, 1), true));
    } else {
      const stufe = mitKomma(antwort.naechsteNotenstufe, 1);
      werte.append(
        eintrag("Benötigter Schnitt", mitKomma(antwort.benoetigterSchnitt, 2), true),
        eintrag("Nächste Notenstufe", stufe, false)
      );
      // Besser als 1,0 geht nicht, dann passt "oder besser" nicht.
      if (antwort.naechsteNotenstufe === 1.0) {
        satz = "Du brauchst in jedem offenen Modul eine 1,0, dann erreichst du dein Ziel " + ziel + ".";
      } else {
        satz = "Bekommst du in jedem offenen Modul eine " + stufe + " oder besser, erreichst du dein Ziel " + ziel + ".";
      }
    }

    const teile = [werte];
    if (satz !== "") {
      teile.push(element("p", "e-satz", satz));
    }
    if (zielButton !== null) {
      teile.push(zielButton);
    }

    // Hinweise nur, wenn es welche gibt, sonst keine leere Liste.
    if (antwort.hinweise.length > 0) {
      const hinweise = element("ul", "e-hinweise");
      // role="list": Safari mit VoiceOver liest Listen sonst teils nicht
      // als Liste vor (siehe auch Semesterlisten).
      hinweise.setAttribute("role", "list");
      for (const text of antwort.hinweise) {
        hinweise.append(element("li", "", text));
      }
      teile.push(hinweise);
    }

    // Ersetzt den alten Inhalt komplett, so steht nach einer
    // Neuberechnung nichts doppelt da.
    kopf.replaceChildren(...teile);
  }

  // Button "Mit Ziel 1,3 rechnen". ziel ist schon mit Komma, wie man es
  // selbst eintippen würde. Klick: Ziel ins Feld schreiben und das Formular
  // abschicken. requestSubmit() löst wie der Button "Berechnen" das Ereignis
  // "submit" aus, so laufen Prüfung und Berechnung aus formular.js wie
  // immer. submit() würde das Ereignis überspringen.
  function mitZielRechnenButton(ziel) {
    const button = element("button", "button button-sekundaer", "Mit Ziel " + ziel + " rechnen");
    button.type = "button";
    button.addEventListener("click", () => {
      zielFeld.value = ziel;
      formular.requestSubmit();
    });
    return button;
  }

  // ---------- 2. Semesterspalten ----------

  // Ein Abschnitt pro Semester (aufsteigend), darin eine Liste der Module.
  function semesterAufbauen(antwort, anfrage) {
    // Alle vorkommenden Semester einmal sammeln und sortieren, wie im Formular.
    const nummern = [...new Set(anfrage.module.map((m) => m.semester))];
    nummern.sort((a, b) => a - b);

    const abschnitte = [];
    for (const nummer of nummern) {
      const liste = element("ul", "e-module");
      // role="list": Mit list-style: none (style.css) liest Safari mit
      // VoiceOver die Liste sonst nicht als Liste vor.
      liste.setAttribute("role", "list");
      // filter behält die Reihenfolge der Anfrage bei.
      for (const modul of anfrage.module.filter((m) => m.semester === nummer)) {
        liste.append(modulBlock(modul, antwort));
      }
      const abschnitt = element("section", "e-semester");
      abschnitt.append(element("h3", "", "Semester " + nummer), liste);
      abschnitte.push(abschnitt);
    }

    semesterBereich.replaceChildren(...abschnitte);
  }

  // Ein Listeneintrag pro Modul: Name, ggf. Schild "Kolloquium", CP und
  // die Wertzeile. Die Klasse (z. B. "e-modul-offen") ist nur fürs Aussehen.
  function modulBlock(modul, antwort) {
    const zustand = modulZustand(modul, antwort);
    const block = element("li", "e-modul e-modul-" + zustand.art);
    block.append(element("span", "modul-name", modul.name));
    if (modul.kolloquium) {
      // Gleiche Klassen wie das Schild im Formular, damit es gleich aussieht.
      const info = element("div", "kolloquium-info");
      info.append(element("span", "schild", "Kolloquium"));
      block.append(info);
    }
    block.append(
      element("span", "modul-cp", modul.cp + " CP"),
      element("span", "e-modul-wert", zustand.text)
    );
    return block;
  }

  // Gibt zurück, was in der Wertzeile steht (text) und welche Art der Block
  // hat (art, für das CSS). Der Status steht immer als Wort im Text, die
  // Farbe kommt nur dazu.
  function modulZustand(modul, antwort) {
    if (modul.status === "benotet") {
      return { art: "benotet", text: mitKomma(modul.note, 1) + " · benotet" };
    }
    if (modul.status === "offen") {
      if (modul.fixiert && modul.note !== null) {
        return { art: "fixiert", text: "fixiert " + mitKomma(modul.note, 1) };
      }
      if (modul.fixiert) {
        // Alle Teilleistungen fixiert: Die Modulnote bildet nur der Server,
        // sie steht nicht in der Antwort. Deshalb hier keine Zahl.
        return { art: "fixiert", text: "fixiert (aus Teilnoten)" };
      }
      // Ohne benötigten Schnitt (z. B. Ziel unerreichbar) gibt es keine Note.
      if (antwort.benoetigterSchnitt === null) {
        return { art: "offen", text: "offen" };
      }
      return { art: "offen", text: "benötigt " + mitKomma(antwort.naechsteNotenstufe, 1) };
    }
    // anerkannt oder bestanden: wird angezeigt, zählt aber nicht in die Note.
    return { art: "zaehlt-nicht", text: modul.status + " · zählt nicht" };
  }

  // ---------- 3. Anzeigen ----------

  // Wird nach jeder Berechnung von formular.js aufgerufen.
  // antwort: Antwort 200 vom Server. anfrage: das, was gesendet wurde.
  // Die Anfrage wird gebraucht, weil Ziel, Module und Status nicht in der
  // Antwort stehen.
  function ergebnisAnzeigen(antwort, anfrage) {
    kopfAufbauen(antwort, anfrage);
    semesterAufbauen(antwort, anfrage);
    ergebnis.hidden = false;
    // tabindex="-1" in index.html: Die Überschrift kann den Fokus per JS
    // bekommen. Die Seite scrollt hin, Screenreader lesen sie vor.
    hErgebnis.focus();
  }

  // Die einzige Funktion, die von außen erreichbar ist. formular.js ruft
  // sie nach einer 200-Antwort auf.
  window.ergebnisAnzeigen = ergebnisAnzeigen;
})();
