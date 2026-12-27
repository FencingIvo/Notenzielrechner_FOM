/**
 * formular.js: Logik des Eingabeformulars.
 * Lädt das Beispiel per fetch, baut das Formular aus der Modulliste,
 * Module hinzufügen/löschen, Noten fixieren, Teilleistungen offener
 * Module (Gewicht, Teilnote, alle zusammen fixieren), Zielschnitt,
 * Semester ein- und ausklappen (details/summary).
 * Prüft die Eingaben im Browser (Constraint Validation API, Fehler am Feld
 * per aria-describedby/aria-invalid) und schickt die Daten per
 * POST /api/berechnung an den Server. Ordnet 400-Antworten dem richtigen
 * Feld zu und meldet Netzwerkfehler.
 * Zuständig: Frontend
 */

// Alles steht in einer Funktion, die sofort ausgeführt wird. So landen die
// Variablen nicht im globalen Namensraum, den sich alle Skripte teilen.
(function () {
  const btnBeispiel = document.getElementById("btn-beispiel");
  const formular = document.getElementById("modulformular");
  const fehlerliste = document.getElementById("fehlerliste");
  const semesterListe = document.getElementById("semester-liste");
  const zielFeld = document.getElementById("zielschnitt");
  const hFormular = document.getElementById("h-formular");
  const ergebnis = document.getElementById("ergebnis");
  const hErgebnis = document.getElementById("h-ergebnis");

  // Elemente des Dialogs "Modul hinzufügen" (steht in index.html)
  const dialog = document.getElementById("dialog-modul");
  const dialogFormular = document.getElementById("dialog-formular");
  const neuName = document.getElementById("neu-name");
  const neuCp = document.getElementById("neu-cp");
  const neuSemester = document.getElementById("neu-semester");
  const neuStatusGruppe = document.getElementById("neu-status-gruppe");
  const neuNote = document.getElementById("neu-note");
  const neuFixiert = document.getElementById("neu-fixiert");
  const neuKolloquium = document.getElementById("neu-kolloquium");
  const kolloquiumHinweis = document.getElementById("neu-kolloquium-hinweis");
  const btnAbbrechen = document.getElementById("btn-dialog-abbrechen");

  // Die geladenen Module im Format aus VERTRAG.md. Beim Absenden werden
  // daraus nur "note", "fixiert" und bei offenen Modulen die
  // "teilleistungen" neu gesetzt, alles andere bleibt gleich.
  let module = [];

  // Anteil des Kolloquiums an der Endnote aus data/regel.json (z. B. 0.1).
  // Bleibt null, wenn die Regel nicht geladen werden konnte.
  let anteilKolloquium = null;

  // Merkt sich pro Semester, ob es auf- (true) oder zugeklappt (false) ist.
  // Schlüssel ist die Semesternummer. So bleibt der Zustand beim Neuaufbau
  // (hinzufügen/löschen) erhalten. Beim Laden wird die Map geleert, dann
  // gilt wieder der Standard aus formularAufbauen().
  const semesterOffen = new Map();

  // Felder, die gerade als fehlerhaft markiert sind. Brauchen wir, um die
  // Markierung vor der nächsten Prüfung wieder zu entfernen.
  let markierteFelder = [];

  // ---------- Hilfsfunktionen ----------

  // Zeigt eine Liste von Meldungen in #fehlerliste an (nur per textContent).
  function zeigeFehler(meldungen) {
    fehlerliste.textContent = "";
    const liste = document.createElement("ul");
    for (const meldung of meldungen) {
      const eintrag = document.createElement("li");
      eintrag.textContent = meldung;
      liste.appendChild(eintrag);
    }
    fehlerliste.appendChild(liste);
  }

  // Wandelt eine Eingabe wie "1,7" oder " 1.7 " in die Zahl 1.7 um.
  // Leere Felder und Texte, die keine Zahl sind, werden zu null.
  // Wichtig: parseFloat("1,7") ergibt 1, deshalb zuerst Komma -> Punkt.
  function zuZahl(text) {
    const bereinigt = text.replace(/\s/g, "").replace(",", ".");
    if (bereinigt === "") {
      return null;
    }
    const zahl = parseFloat(bereinigt);
    return Number.isNaN(zahl) ? null : zahl;
  }

  // Die Notenregel aus VERTRAG Abschnitt 4, für Noten und den Zielschnitt.
  // Gibt zurück, was nicht stimmt: "leer", "bereich" (keine Zahl oder
  // außerhalb 1,0–4,0), "nachkomma" (mehr als eine Nachkommastelle) oder ""
  // (in Ordnung). Die Nachkommastellen werden wie im Server am Zahlenwert
  // geprüft: "2,30" ist 2.3 und erlaubt, "1,75" nicht.
  function notenregel(text) {
    const bereinigt = text.replace(/\s/g, "");
    if (bereinigt === "") {
      return "leer";
    }
    // Nur Ziffern, optional Komma oder Punkt und weitere Ziffern. Sonst würde
    // z. B. "1,7x" durch parseFloat stillschweigend zu 1.7.
    if (!/^\d+([.,]\d+)?$/.test(bereinigt)) {
      return "bereich";
    }
    const zahl = zuZahl(bereinigt);
    if (zahl < 1 || zahl > 4) {
      return "bereich";
    }
    // 1.7 -> 17 -> 1.7 (gleich). 1.75 -> 17.5 -> gerundet 18 -> 1.8 (ungleich).
    if (Math.round(zahl * 10) / 10 !== zahl) {
      return "nachkomma";
    }
    return "";
  }

  // Die Regel für das Feld "Gewicht" (in Prozent), wie im Server. Gibt
  // zurück, was nicht stimmt: "leer", "bereich" (keine Zahl, nicht über 0
  // oder über 100) oder "" (in Ordnung). Ob "leer" ein Fehler ist, hängt am
  // Haken "Teilnoten fixieren", das prüft teilleistungenPruefen().
  function gewichtregel(text) {
    const bereinigt = text.replace(/\s/g, "");
    if (bereinigt === "") {
      return "leer";
    }
    // Wie bei notenregel(): Sonst würde z. B. "50abc" durch parseFloat
    // stillschweigend zu 50. Auch "-5" passt nicht und ist "bereich".
    if (!/^\d+([.,]\d+)?$/.test(bereinigt)) {
      return "bereich";
    }
    const prozent = zuZahl(bereinigt);
    if (prozent <= 0 || prozent > 100) {
      return "bereich";
    }
    return "";
  }

  // Wandelt das Feld "Gewicht" in das Gewicht aus dem VERTRAG um:
  // "50" -> 0.5, "7" -> 0.07, leer -> null.
  function gewichtAusProzent(text) {
    const prozent = zuZahl(text);
    if (prozent === null) {
      return null;
    }
    return prozent / 100;
  }

  // Blendet #ergebnis wieder aus und entfernt das alte Rohergebnis,
  // damit nach einem Fehler kein veraltetes Ergebnis sichtbar bleibt.
  function ergebnisZuruecksetzen() {
    ergebnis.hidden = true;
    const altesPre = ergebnis.querySelector("pre");
    if (altesPre) {
      altesPre.remove();
    }
  }

  // Zeigt eine Note mit Komma an: 2.3 -> "2,3", 2 -> "2,0".
  function mitKomma(note) {
    return note.toFixed(1).replace(".", ",");
  }

  // ---------- 1. Beispiel laden ----------

  async function beispielLaden() {
    fehlerZuruecksetzen();
    ergebnisZuruecksetzen();
    try {
      const antwort = await fetch("data/beispiel.json");
      if (!antwort.ok) {
        throw new Error("Status " + antwort.status);
      }
      const daten = await antwort.json();
      module = daten.module;
      // Neue Daten: gemerkte Klapp-Zustände gelten nicht mehr.
      semesterOffen.clear();
      formularAufbauen();
      hFormular.focus();
    } catch (fehler) {
      zeigeFehler(["Das Beispiel konnte nicht geladen werden. Bitte später erneut versuchen."]);
    }
  }

  // Lädt einmal beim Start die Regel, nur für den Kolloquium-Anteil.
  // Klappt es nicht, bleibt anteilKolloquium null (kein Fehler für den Nutzer).
  async function regelLaden() {
    try {
      const antwort = await fetch("data/regel.json");
      if (!antwort.ok) {
        throw new Error("Status " + antwort.status);
      }
      const regel = await antwort.json();
      if (typeof regel.anteilKolloquium === "number") {
        anteilKolloquium = regel.anteilKolloquium;
      }
    } catch (fehler) {
      anteilKolloquium = null;
    }
  }

  // Wird von einlesen.js aufgerufen, wenn der OC-Text eingelesen wurde.
  // Danach läuft alles genauso wie beim Beispiel.
  function moduleUebernehmen(neueModule) {
    fehlerZuruecksetzen();
    ergebnisZuruecksetzen();
    module = neueModule;
    // Wie beim Beispiel: wieder mit dem Standard-Klappzustand starten.
    semesterOffen.clear();
    formularAufbauen();
    hFormular.focus();
  }

  // ---------- 2. Formular aufbauen ----------

  // Baut die Semesterliste neu auf. Setzt den Fokus nicht selbst, das macht
  // der Aufrufer, weil das Ziel unterschiedlich ist (Überschrift, Notenfeld
  // oder Hinzufügen-Button).
  function formularAufbauen() {
    // Vorher leeren, damit beim zweiten Laden nichts doppelt erscheint.
    semesterListe.textContent = "";

    // Leerzustand: noch keine Module da.
    if (module.length === 0) {
      const leer = document.createElement("p");
      leer.className = "leerhinweis";
      leer.textContent = "Noch keine Module. Füge oben deinen Studienverlauf ein, lade das Beispiel oder trage Module von Hand ein.";
      semesterListe.appendChild(leer);
    }

    // Alle vorkommenden Semester einmal sammeln und aufsteigend sortieren.
    const semesterNummern = [...new Set(module.map((m) => m.semester))];
    semesterNummern.sort((a, b) => a - b);

    for (const nummer of semesterNummern) {
      const fieldset = document.createElement("fieldset");
      // Die legend bleibt für Screenreader (Name der Gruppe), ist aber nur
      // visuell versteckt. Sichtbar ist der Titel in der summary.
      const legend = document.createElement("legend");
      legend.className = "sr-only";
      legend.textContent = "Semester " + nummer;
      fieldset.appendChild(legend);

      // Wrapper nur fürs Aussehen: Alle Zeilen eines Semesters stehen
      // zusammen in einer Box mit Hintergrund und runden Ecken.
      // Nebenbei zählen wir für die Kopfzeile: Module, CP und offene Module.
      const box = document.createElement("div");
      box.className = "modul-box";
      let anzahl = 0;
      let cpSumme = 0;
      let anzahlOffen = 0;
      for (const modul of module) {
        if (modul.semester === nummer) {
          box.appendChild(modulZeile(modul));
          anzahl = anzahl + 1;
          cpSumme = cpSumme + modul.cp;
          if (modul.status === "offen") {
            anzahlOffen = anzahlOffen + 1;
          }
        }
      }

      // Letzte Zeile der Box: Modul zu diesem Semester hinzufügen.
      // Die ID mit der Semesternummer brauchen wir, um später den Fokus
      // auf genau diesen Button zu setzen.
      const hinzuZeile = document.createElement("div");
      hinzuZeile.className = "hinzufuegen-zeile";
      const hinzuButton = document.createElement("button");
      hinzuButton.type = "button";
      hinzuButton.className = "button button-sekundaer";
      hinzuButton.id = "btn-hinzu-" + nummer;
      hinzuButton.textContent = "+ Modul hinzufügen";
      // Für Screenreader mit Semester, sonst klingen alle Buttons gleich.
      hinzuButton.setAttribute("aria-label", "Modul hinzufügen in Semester " + nummer);
      hinzuButton.addEventListener("click", () => dialogOeffnen(nummer));
      hinzuZeile.appendChild(hinzuButton);
      box.appendChild(hinzuZeile);

      fieldset.appendChild(box);

      // Ein- und ausklappbarer Rahmen ums Semester. Die summary ist die
      // sichtbare Kopfzeile: Klick, Enter oder Leertaste klappt um.
      const details = document.createElement("details");
      details.className = "semester";
      const summary = document.createElement("summary");
      const titel = document.createElement("span");
      titel.className = "semester-titel";
      titel.textContent = "Semester " + nummer;
      // Info als Text, nicht nur als Farbe, z. B. "5 Module · 30 CP · 2 offen".
      const info = document.createElement("span");
      info.className = "semester-info";
      const modulWort = anzahl === 1 ? " Modul" : " Module";
      const offenText = anzahlOffen === 0 ? "erledigt" : anzahlOffen + " offen";
      info.textContent = anzahl + modulWort + " · " + cpSumme + " CP · " + offenText;
      summary.append(titel, info);
      details.append(summary, fieldset);

      // Zustand: gemerkt (nach Hinzufügen/Löschen) oder Standard (nach dem
      // Laden): Semester ohne offene Module zu, alle anderen offen.
      // Der Zustand wird gleich wieder in die Map geschrieben. Sonst würde
      // z. B. nach dem Löschen des letzten offenen Moduls neu gerechnet und
      // das Semester klappte von selbst zu.
      let offen;
      if (semesterOffen.has(nummer)) {
        offen = semesterOffen.get(nummer);
      } else {
        offen = anzahlOffen > 0;
      }
      semesterOffen.set(nummer, offen);
      details.open = offen;

      // Klappt der Nutzer um, merken wir uns den neuen Zustand.
      details.addEventListener("toggle", () => {
        semesterOffen.set(nummer, details.open);
      });

      semesterListe.appendChild(details);
    }

    // Unterer Button, sieht aus wie ein Platzhalter für das nächste Semester.
    // Leere Liste: erstes Modul, Semester bleibt im Dialog leer ("").
    // Sonst: neues Semester = höchstes vorhandenes Semester + 1.
    const neuButton = document.createElement("button");
    neuButton.type = "button";
    neuButton.className = "button button-platzhalter";
    neuButton.id = "btn-hinzu-neu";
    if (semesterNummern.length === 0) {
      neuButton.textContent = "+ Erstes Modul hinzufügen";
      neuButton.addEventListener("click", () => dialogOeffnen(""));
    } else {
      // semesterNummern ist aufsteigend sortiert, das letzte ist das höchste.
      const naechstes = semesterNummern[semesterNummern.length - 1] + 1;
      neuButton.textContent = "+ Semester hinzufügen";
      neuButton.addEventListener("click", () => dialogOeffnen(naechstes));
    }
    semesterListe.appendChild(neuButton);
  }

  // Baut die Zeile für ein Modul: Name, CP und je nach Status die Felder.
  // Die IDs haben ein Präfix ("note-", "fix-"), weil manche UUIDs mit einer
  // Ziffer beginnen und querySelector solche IDs sonst nicht findet.
  function modulZeile(modul) {
    const zeile = document.createElement("div");
    zeile.className = "modulzeile";
    const cp = document.createElement("span");
    cp.className = "modul-cp";
    // CP und Status in einer Zeile, z. B. "10 CP · benotet". Der Status
    // steht als Text da, damit man ihn nicht nur an der Farbe erkennt.
    cp.textContent = " " + modul.cp + " CP · " + modul.status + " ";

    // Wrapper nur fürs Aussehen: Name und CP stehen links untereinander.
    const info = document.createElement("div");
    info.className = "modul-info";

    // anerkannt / bestanden: nur anzeigen, kein Notenfeld.
    if (modul.status !== "benotet" && modul.status !== "offen") {
      const name = document.createElement("span");
      name.className = "modul-name";
      name.textContent = modul.name;
      info.append(name);
      if (modul.kolloquium) {
        info.append(kolloquiumSchild());
      }
      info.append(cp);
      zeile.append(info, entfernenButton(modul));
      return zeile;
    }

    // Der Modulname ist das sichtbare Label des Notenfelds. So liest ein
    // Screenreader beim Notenfeld den Modulnamen vor.
    const name = document.createElement("label");
    name.className = "modul-name";
    name.id = "name-" + modul.id;
    name.htmlFor = "note-" + modul.id;
    name.textContent = modul.name;

    const notenFeld = document.createElement("input");
    notenFeld.type = "text";
    notenFeld.className = "notenfeld";
    // Benotete Felder sehen per CSS dezenter aus, bleiben aber änderbar.
    if (modul.status === "benotet") {
      notenFeld.classList.add("notenfeld-benotet");
    }
    notenFeld.id = "note-" + modul.id;
    notenFeld.inputMode = "decimal";
    notenFeld.autocomplete = "off";
    // Auch bei offenen Modulen eine vorhandene Note anzeigen. Sonst wäre
    // eine eingetippte Note nach dem Neuaufbau (hinzufügen/löschen) weg.
    if (modul.note !== null) {
      notenFeld.value = mitKomma(modul.note);
    }

    info.append(name);
    if (modul.kolloquium) {
      info.append(kolloquiumSchild());
    }
    info.append(cp);
    zeile.append(info, notenFeld);

    // Bereich "Teilleistungen", falls das Modul einen bekommt (siehe unten).
    let bereich = null;

    // Nur offene Module bekommen die Checkbox "fixiert".
    if (modul.status === "offen") {
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.id = "fix-" + modul.id;
      checkbox.checked = modul.fixiert;

      const fixLabel = document.createElement("label");
      fixLabel.id = "fixlabel-" + modul.id;
      fixLabel.htmlFor = checkbox.id;
      fixLabel.textContent = "fixiert";

      // Sichtbar steht nur "fixiert". Damit der Screenreader auch sagt,
      // zu welchem Modul die Checkbox gehört, setzt sich der Name aus
      // "fixiert" und dem Modulnamen zusammen.
      checkbox.setAttribute("aria-labelledby", fixLabel.id + " " + name.id);

      // Wrapper nur fürs Aussehen: Checkbox und Label nebeneinander.
      const fix = document.createElement("div");
      fix.className = "fix";
      fix.append(checkbox, fixLabel);
      zeile.append(fix);

      // Automatisch fixieren: Haken setzen, sobald das Feld von leer auf
      // "hat Text" wechselt, Haken weg, sobald es wieder leer ist. Nur beim
      // Wechsel, damit ein selbst geänderter Haken beim Weitertippen bleibt.
      let warLeer = notenFeld.value.trim() === "";
      notenFeld.addEventListener("input", () => {
        const istLeer = notenFeld.value.trim() === "";
        if (istLeer !== warLeer) {
          checkbox.checked = !istLeer;
        }
        warLeer = istLeer;
      });

      // Offene Module mit Teilleistungen bekommen den Bereich
      // "Teilleistungen". Benotete Module nicht, ihre Teilleistungen
      // werden unverändert mitgeschickt.
      if (Array.isArray(modul.teilleistungen) && modul.teilleistungen.length > 0) {
        bereich = teilleistungenBereich(modul);
        // Die einzige Checkbox im Bereich: "Teilnoten fixieren".
        const teilFix = bereich.querySelector('input[type="checkbox"]');

        // Haken gesetzt: Die Modulnote rechnet der Server aus Gewicht und
        // Teilnote. Deshalb Notenfeld leer und gesperrt, "fixiert" angehakt
        // und gesperrt. Haken weg: beides wieder frei, Notenfeld leer,
        // "fixiert" nicht angehakt. Steht hier, weil nur modulZeile()
        // Notenfeld, Checkbox und warLeer kennt.
        const modulfelderAnpassen = () => {
          notenFeld.value = "";
          notenFeld.disabled = teilFix.checked;
          checkbox.checked = teilFix.checked;
          checkbox.disabled = teilFix.checked;
          // Das Notenfeld ist jetzt leer. Ohne diese Zeile würde die nächste
          // eingetippte Note "fixiert" nicht automatisch anhaken.
          warLeer = true;
          // Ein alter Fehler am Notenfeld passt nicht mehr zum leeren Feld.
          if (markierteFelder.includes(notenFeld)) {
            feldFehlerEntfernen(notenFeld);
          }
        };
        // Nach einem Neuaufbau (hinzufügen, löschen) kann der Haken schon
        // gesetzt sein, dann gleich sperren.
        if (teilFix.checked) {
          modulfelderAnpassen();
        }
        teilFix.addEventListener("change", modulfelderAnpassen);
      }
    }

    zeile.append(entfernenButton(modul));
    // Der Bereich kommt nach "Entfernen" und steht per CSS über die ganze
    // Breite unter der Zeile. So stimmt auch die Tab-Reihenfolge.
    if (bereich) {
      zeile.append(bereich);
    }
    return zeile;
  }

  // Baut den Bereich "Teilleistungen" eines offenen Moduls: ein fieldset mit
  // einer Zeile pro Teilleistung und am Ende der Checkbox "Teilnoten
  // fixieren". Sie gilt für alle Teilleistungen zusammen, weil der VERTRAG
  // "alle oder keine" verlangt. Was der Haken mit dem Notenfeld und
  // "fixiert" macht, steht in modulZeile().
  function teilleistungenBereich(modul) {
    const bereich = document.createElement("fieldset");
    bereich.className = "tl-bereich";
    const legende = document.createElement("legend");
    legende.id = "tl-legende-" + modul.id;
    legende.textContent = "Teilleistungen";
    // Name der Gruppe: "Teilleistungen" und der Modulname (das Label des
    // Notenfelds, ID "name-<id>"), wie bei der Checkbox "fixiert".
    bereich.setAttribute("aria-labelledby", legende.id + " name-" + modul.id);
    bereich.appendChild(legende);

    // n ist die Position ab 0, wie in den Feldnamen im VERTRAG.
    modul.teilleistungen.forEach((teil, n) => {
      bereich.appendChild(teilleistungZeile(modul, teil, n));
    });

    const teilFix = document.createElement("input");
    teilFix.type = "checkbox";
    teilFix.id = "tl-fix-" + modul.id;
    // Angehakt, wenn in den Daten alle Teilleistungen fixiert sind.
    teilFix.checked = alleTeileFixiert(modul);

    const fixLabel = document.createElement("label");
    fixLabel.id = "tl-fixlabel-" + modul.id;
    fixLabel.htmlFor = teilFix.id;
    fixLabel.textContent = "Teilnoten fixieren";
    // Wie bei "fixiert": Der Screenreader hört auch den Modulnamen.
    teilFix.setAttribute("aria-labelledby", fixLabel.id + " name-" + modul.id);

    // Kurzer Hinweis darunter, wird beim Fokus auf der Checkbox mit vorgelesen.
    const hinweis = document.createElement("p");
    hinweis.className = "hinweis";
    hinweis.id = "tl-hinweis-" + modul.id;
    hinweis.textContent = "Die Modulnote wird dann aus Gewicht und Teilnote berechnet.";
    teilFix.setAttribute("aria-describedby", hinweis.id);

    // Wrapper nur fürs Aussehen: Checkbox und Label nebeneinander.
    const fix = document.createElement("div");
    fix.className = "tl-fix";
    fix.append(teilFix, fixLabel);
    bereich.append(fix, hinweis);
    return bereich;
  }

  // Eine Zeile im Bereich "Teilleistungen": Art, Gewicht in % und Teilnote.
  // Sichtbar steht nur "Gewicht" bzw. "Teilnote". Per aria-labelledby hört
  // der Screenreader dazu die Art, z. B. "Klausur Gewicht %".
  function teilleistungZeile(modul, teil, n) {
    // Gemeinsames Ende der IDs dieser Teilleistung, z. B. "<id>-0".
    const endung = modul.id + "-" + n;
    const zeile = document.createElement("div");
    zeile.className = "tl-zeile";

    const art = document.createElement("span");
    art.className = "tl-art";
    art.id = "tl-art-" + endung;
    art.textContent = teil.art;

    // Gewicht im Formular in Prozent: 0.5 -> "50", null -> leer. Erst
    // × 10000 und runden, dann / 100: Das entfernt Rundungsfehler
    // (0.07 × 100 ergibt 7.000000000000001) und lässt höchstens zwei
    // Nachkommastellen stehen.
    const gewichtFeld = teilleistungFeld("tl-gewicht-" + endung);
    if (teil.gewicht !== null) {
      const prozent = Math.round(teil.gewicht * 10000) / 100;
      gewichtFeld.value = String(prozent).replace(".", ",");
    }
    const gewichtLabel = document.createElement("label");
    gewichtLabel.id = "tl-gewichtlabel-" + endung;
    gewichtLabel.htmlFor = gewichtFeld.id;
    gewichtLabel.textContent = "Gewicht";
    const prozentZeichen = document.createElement("span");
    prozentZeichen.id = "tl-prozent-" + endung;
    prozentZeichen.textContent = "%";
    gewichtFeld.setAttribute("aria-labelledby", art.id + " " + gewichtLabel.id + " " + prozentZeichen.id);

    // Teilnote mit Komma wie das Notenfeld: 2 -> "2,0", null -> leer.
    const teilnoteFeld = teilleistungFeld("tl-note-" + endung);
    if (teil.note !== null) {
      teilnoteFeld.value = mitKomma(teil.note);
    }
    const teilnoteLabel = document.createElement("label");
    teilnoteLabel.id = "tl-notelabel-" + endung;
    teilnoteLabel.htmlFor = teilnoteFeld.id;
    teilnoteLabel.textContent = "Teilnote";
    teilnoteFeld.setAttribute("aria-labelledby", art.id + " " + teilnoteLabel.id);

    // Wrapper nur fürs Aussehen: Label, Feld (und "%") nebeneinander.
    const gewicht = document.createElement("div");
    gewicht.className = "tl-feld";
    gewicht.append(gewichtLabel, gewichtFeld, prozentZeichen);
    const teilnote = document.createElement("div");
    teilnote.className = "tl-feld";
    teilnote.append(teilnoteLabel, teilnoteFeld);

    zeile.append(art, gewicht, teilnote);
    return zeile;
  }

  // Leeres Textfeld für Gewicht oder Teilnote, eingestellt wie das Notenfeld.
  function teilleistungFeld(id) {
    const feld = document.createElement("input");
    feld.type = "text";
    feld.className = "tl-eingabe";
    feld.id = id;
    feld.inputMode = "decimal";
    feld.autocomplete = "off";
    return feld;
  }

  // Schild "Kolloquium" unter dem Modulnamen, daneben der Anteil an der
  // Endnote. Das Wort steht als Text da, die Farbe ist nur Zusatz.
  function kolloquiumSchild() {
    const wrapper = document.createElement("div");
    wrapper.className = "kolloquium-info";
    const schild = document.createElement("span");
    schild.className = "schild";
    schild.textContent = "Kolloquium";
    const anteil = document.createElement("span");
    anteil.className = "kolloquium-anteil";
    if (anteilKolloquium === null) {
      anteil.textContent = "zählt gesondert in die Endnote";
    } else {
      // 0.1 -> 10. Math.round, weil 0.1 * 100 in JavaScript nicht genau 10 ist.
      anteil.textContent = "zählt mit " + Math.round(anteilKolloquium * 100) + " % in die Endnote";
    }
    wrapper.append(schild, anteil);
    return wrapper;
  }

  // Button "Entfernen" für eine Modulzeile. Sichtbar steht nur "Entfernen",
  // der Screenreader liest per aria-label z. B. "Datenbankmanagement entfernen".
  function entfernenButton(modul) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-sekundaer button-entfernen";
    button.textContent = "Entfernen";
    button.setAttribute("aria-label", modul.name + " entfernen");
    button.addEventListener("click", () => modulEntfernen(modul));
    return button;
  }

  // ---------- 3. Module hinzufügen und löschen ----------

  // Öffnet den Dialog. semester: Nummer des Semesters oder "" (leer lassen).
  function dialogOeffnen(semester) {
    // Alte Eingaben und alte Fehlermeldungen vom letzten Öffnen entfernen.
    // reset() löscht setCustomValidity nicht, deshalb von Hand.
    dialogFormular.reset();
    neuName.setCustomValidity("");
    neuNote.setCustomValidity("");
    neuCp.setCustomValidity("");
    neuSemester.value = semester;
    // Der Vorschlag (z. B. Semester 11) kann schon über der Grenze liegen.
    grenzePruefen(neuSemester, "Das Semester darf höchstens 10 sein.");

    // Es darf nur ein Kolloquium geben (VERTRAG Abschnitt 4).
    // find gibt das erste passende Modul zurück oder undefined.
    const kolloquium = module.find((m) => m.kolloquium);
    kolloquiumHinweis.hidden = kolloquium === undefined;
    if (kolloquium !== undefined) {
      kolloquiumHinweis.textContent = "Es gibt schon ein Kolloquium: " + kolloquium.name + " (Semester " + kolloquium.semester + ")";
    }

    dialogFelderAnpassen();
    dialog.showModal();
  }

  // Ersetzt die Browser-Meldung bei Überschreitung von max durch einen
  // eigenen deutschen Text. validity.rangeOverflow ist true, wenn der Wert
  // größer als max ist. Der Browser zeigt die Meldung beim Absenden.
  function grenzePruefen(feld, meldung) {
    feld.setCustomValidity("");
    if (feld.validity.rangeOverflow) {
      feld.setCustomValidity(meldung);
    }
  }

  // Gewählter Status im Dialog: "benotet" oder "offen".
  function statusImDialog() {
    return dialogFormular.elements["neu-status"].value;
  }

  // Schaltet die Dialogfelder je nach Status und Note an oder aus.
  // Deaktivierte Felder werden zusätzlich geleert bzw. der Haken entfernt.
  function dialogFelderAnpassen() {
    const status = statusImDialog();

    // Anerkannt (ohne Note): kein Notenfeld.
    const anerkannt = status === "anerkannt";
    neuNote.disabled = anerkannt;
    if (anerkannt) {
      neuNote.value = "";
    }

    // "Note fixieren" geht nur bei "Noch offen" und mit eingetragener Note.
    const fixErlaubt = status === "offen" && neuNote.value.trim() !== "";
    neuFixiert.disabled = !fixErlaubt;
    if (!fixErlaubt) {
      neuFixiert.checked = false;
    }

    // Kolloquium: nicht, wenn es schon eins gibt, und nicht bei "Anerkannt".
    const gibtKolloquium = module.some((m) => m.kolloquium);
    neuKolloquium.disabled = gibtKolloquium || anerkannt;
    if (neuKolloquium.disabled) {
      neuKolloquium.checked = false;
    }
  }

  // Prüft das Notenfeld im Dialog. Gibt eine Fehlermeldung zurück oder "".
  // Nutzt dieselbe Notenregel wie das Formular, z. B. ist "2,30" überall erlaubt.
  function notenFehler() {
    const pruefung = notenregel(neuNote.value);
    if (pruefung === "leer") {
      if (statusImDialog() === "benotet") {
        return "Bitte die Note eintragen, das Modul ist schon benotet.";
      }
      return "";
    }
    if (pruefung === "bereich") {
      return "Die Note muss zwischen 1,0 und 4,0 liegen.";
    }
    if (pruefung === "nachkomma") {
      return "Bitte die Note mit höchstens einer Nachkommastelle eingeben, z. B. 1,7.";
    }
    return "";
  }

  // Klick auf "Hinzufügen". Läuft erst, wenn der Browser required, min und
  // step schon erfolgreich geprüft hat.
  function dialogAbsenden(event) {
    // Dialog nicht automatisch schließen, erst unsere eigenen Prüfungen.
    event.preventDefault();

    // required lässt "   " durch, deshalb hier zusätzlich prüfen.
    if (neuName.value.trim() === "") {
      neuName.setCustomValidity("Bitte einen Modulnamen eintragen.");
      neuName.reportValidity();
      return;
    }
    const fehler = notenFehler();
    if (fehler !== "") {
      neuNote.setCustomValidity(fehler);
      neuNote.reportValidity();
      return;
    }

    // Neues Modul genau im Format aus VERTRAG Abschnitt 1, ohne Teilleistungen.
    const neuesModul = {
      id: crypto.randomUUID(),
      name: neuName.value.trim(),
      cp: Number(neuCp.value),
      semester: Number(neuSemester.value),
      status: statusImDialog(),
      note: zuZahl(neuNote.value),
      fixiert: neuFixiert.checked,
      kolloquium: neuKolloquium.checked
    };
    dialog.close();

    // Erst die Eingaben aus dem Formular übernehmen, sonst gehen eingetippte,
    // noch nicht abgeschickte Noten beim Neuaufbau verloren.
    module = moduleEinsammeln();
    module.push(neuesModul);
    // Das Semester des neuen Moduls aufklappen (auch ein ganz neues
    // Semester), sonst wäre das Notenfeld unten nicht fokussierbar.
    semesterOffen.set(neuesModul.semester, true);
    // Altes Ergebnis und alte Fehler passen nicht mehr zur Modulliste.
    fehlerZuruecksetzen();
    ergebnisZuruecksetzen();
    formularAufbauen();

    // Fokus auf das Notenfeld des neuen Moduls. Anerkannte Module haben
    // keins, dann auf den Hinzufügen-Button ihres Semesters.
    const neuesNotenfeld = document.getElementById("note-" + neuesModul.id);
    if (neuesNotenfeld) {
      neuesNotenfeld.focus();
    } else {
      document.getElementById("btn-hinzu-" + neuesModul.semester).focus();
    }
  }

  function modulEntfernen(modul) {
    if (!confirm("„" + modul.name + "“ wirklich entfernen?")) {
      return;
    }
    // Wie beim Hinzufügen: zuerst Eingaben übernehmen, dann neu aufbauen.
    module = moduleEinsammeln().filter((m) => m.id !== modul.id);
    fehlerZuruecksetzen();
    ergebnisZuruecksetzen();
    formularAufbauen();

    // Fokus auf den Hinzufügen-Button desselben Semesters. Gibt es das
    // Semester nicht mehr (war das letzte Modul), auf den allgemeinen Button.
    const semesterButton = document.getElementById("btn-hinzu-" + modul.semester);
    if (semesterButton) {
      semesterButton.focus();
    } else {
      document.getElementById("btn-hinzu-neu").focus();
    }
  }

  // ---------- 4. Prüfen und Fehler anzeigen ----------

  // Jeder Fehler ist ein Objekt { feldId, meldung, modul }:
  // feldId: ID des Feldes, an dem die Meldung erscheint (null = nur Liste),
  // meldung: Text wie in der 400-Tabelle im VERTRAG,
  // modul: betroffenes Modul (dann steht in der Liste sein Name davor) oder null.
  // Bei einer Teilleistung zusätzlich art: ihre Art, steht in der Liste
  // hinter dem Modulnamen, z. B. "IT-Infrastruktur, Klausur: Teilnote fehlt".
  // So sehen Browser-Fehler und Server-Fehler gleich aus und werden von
  // derselben Funktion fehlerAnzeigen() angezeigt.

  // Prüft alle Eingaben vor dem Senden. Gibt die Liste der Fehler zurück,
  // in der Reihenfolge, in der die Felder auf der Seite stehen.
  function eingabenPruefen() {
    const fehler = [];

    if (module.length === 0) {
      fehler.push({ feldId: "oc-text", meldung: "Bitte zuerst Studienverlauf einlesen oder Beispiel laden.", modul: null });
    } else {
      // Nach Semester sortiert, wie auf der Seite. sort() ändert das Array
      // selbst, deshalb zuerst eine Kopie ([...module]).
      const sortiert = [...module].sort((a, b) => a.semester - b.semester);
      for (const modul of sortiert) {
        const meldung = modulPruefen(modul);
        if (meldung !== "") {
          fehler.push({ feldId: "note-" + modul.id, meldung: meldung, modul: modul });
        }
        // Danach die Felder im Bereich "Teilleistungen", die stehen auf der
        // Seite unter der Modulzeile. "..." hängt die Einträge einzeln an.
        fehler.push(...teilleistungenPruefen(modul));
      }

      // Genau ein Kolloquium (VERTRAG Abschnitt 4).
      const kolloquien = sortiert.filter((m) => m.kolloquium);
      if (kolloquien.length === 0) {
        fehler.push({ feldId: "btn-hinzu-neu", meldung: "Kolloquium fehlt", modul: null });
      } else if (kolloquien.length > 1) {
        fehler.push({ feldId: "note-" + kolloquien[0].id, meldung: "Es darf nur ein Kolloquium geben", modul: null });
      }
    }

    const ziel = notenregel(zielFeld.value);
    if (ziel === "leer") {
      fehler.push({ feldId: "zielschnitt", meldung: "Zielschnitt fehlt", modul: null });
    } else if (ziel === "bereich") {
      fehler.push({ feldId: "zielschnitt", meldung: "Zielschnitt muss zwischen 1,0 und 4,0 liegen", modul: null });
    } else if (ziel === "nachkomma") {
      fehler.push({ feldId: "zielschnitt", meldung: "Zielschnitt darf nur eine Nachkommastelle haben", modul: null });
    }

    return fehler;
  }

  // Prüft das Notenfeld eines Moduls. Gibt die Meldung zurück oder "".
  function modulPruefen(modul) {
    const notenFeld = document.getElementById("note-" + modul.id);
    // anerkannt / bestanden haben kein Notenfeld, da gibt es nichts zu prüfen.
    if (!notenFeld) {
      return "";
    }
    const pruefung = notenregel(notenFeld.value);
    if (pruefung === "bereich") {
      return "Note muss zwischen 1,0 und 4,0 liegen";
    }
    if (pruefung === "nachkomma") {
      return "Note darf nur eine Nachkommastelle haben";
    }
    if (pruefung === "leer") {
      if (modul.status === "benotet") {
        return "Note fehlt";
      }
      // Fixiert ohne Note geht nur, wenn alle Teilleistungen fixiert sind
      // (dann rechnet der Server die Modulnote aus den Teilnoten). Dafür
      // zählt der Haken "Teilnoten fixieren" im Formular, nicht die alten
      // Daten in module.
      const checkbox = document.getElementById("fix-" + modul.id);
      const teilFix = document.getElementById("tl-fix-" + modul.id);
      const teileFixiert = teilFix !== null && teilFix.checked;
      if (checkbox && checkbox.checked && !teileFixiert) {
        return "Zum Fixieren muss eine Note eingetragen sein";
      }
    }
    return "";
  }

  // true, wenn das Modul Teilleistungen hat und in den Daten alle fixiert
  // sind. Setzt beim Aufbau den Haken "Teilnoten fixieren".
  function alleTeileFixiert(modul) {
    return Array.isArray(modul.teilleistungen)
      && modul.teilleistungen.length > 0
      && modul.teilleistungen.every((teil) => teil.fixiert === true);
  }

  // Prüft den Bereich "Teilleistungen" eines Moduls mit denselben Regeln und
  // Meldungen wie der Server (400-Tabelle im VERTRAG). Gelesen wird das
  // Formular. Gibt eine Liste von Fehlern zurück, leer, wenn alles stimmt
  // oder das Modul keinen Bereich hat.
  function teilleistungenPruefen(modul) {
    const fehler = [];
    const teilFix = document.getElementById("tl-fix-" + modul.id);
    // Nur offene Module mit Teilleistungen haben den Bereich.
    if (!teilFix) {
      return fehler;
    }
    let prozentSumme = 0;
    let gewichteGueltig = true;

    for (let n = 0; n < modul.teilleistungen.length; n++) {
      const art = modul.teilleistungen[n].art;
      const gewichtFeld = document.getElementById("tl-gewicht-" + modul.id + "-" + n);
      const teilnoteFeld = document.getElementById("tl-note-" + modul.id + "-" + n);

      const gewicht = gewichtregel(gewichtFeld.value);
      if (gewicht === "") {
        // In ganzen Prozent zusammenzählen wie der Server, aus dem Gewicht,
        // das auch gesendet wird. 0.7 + 0.2 + 0.1 ist in JavaScript nicht genau 1.
        prozentSumme = prozentSumme + Math.round(gewichtAusProzent(gewichtFeld.value) * 100);
      } else {
        // Leer oder ungültig: Die Summe wird dann nicht geprüft (wie im Server).
        gewichteGueltig = false;
        if (gewicht === "bereich") {
          fehler.push({ feldId: gewichtFeld.id, meldung: "Gewicht muss über 0 % und höchstens 100 % sein", modul: modul, art: art });
        } else if (teilFix.checked) {
          fehler.push({ feldId: gewichtFeld.id, meldung: "Gewicht fehlt", modul: modul, art: art });
        }
      }

      const teilnote = notenregel(teilnoteFeld.value);
      if (teilnote === "bereich" || teilnote === "nachkomma") {
        fehler.push({ feldId: teilnoteFeld.id, meldung: "Teilnote muss zwischen 1,0 und 4,0 liegen, mit einer Nachkommastelle", modul: modul, art: art });
      } else if (teilnote === "leer" && teilFix.checked) {
        fehler.push({ feldId: teilnoteFeld.id, meldung: "Teilnote fehlt", modul: modul, art: art });
      }
    }

    // Summe nur mit Haken und nur, wenn jedes Gewicht gültig ist. Die Meldung
    // steht am ersten Gewichtsfeld, in der Liste nur mit dem Modulnamen.
    if (teilFix.checked && gewichteGueltig && prozentSumme !== 100) {
      fehler.push({ feldId: "tl-gewicht-" + modul.id + "-0", meldung: "Gewichte müssen zusammen 100 % ergeben", modul: modul });
    }
    return fehler;
  }

  // Ordnet einen Eintrag aus der 400-Antwort einem Feld zu, z. B.
  // "zielschnitt" -> #zielschnitt, "<id>.note" -> #note-<id>,
  // "<id>.teilleistungen.0.gewicht" -> #tl-gewicht-<id>-0.
  function serverFehlerZuordnen(eintrag) {
    const feld = String(eintrag.feld);
    const meldung = String(eintrag.meldung);
    if (feld === "zielschnitt") {
      return { feldId: "zielschnitt", meldung: meldung, modul: null };
    }
    // Ohne Punkt (z. B. "anfrage", "module") gehört der Fehler zu keinem Modul.
    const punkt = feld.indexOf(".");
    if (punkt === -1) {
      return { feldId: null, meldung: meldung, modul: null };
    }
    // Vor dem ersten Punkt steht die Modul-ID, dahinter das Feld des Moduls.
    const id = feld.slice(0, punkt);
    const rest = feld.slice(punkt + 1);
    // find gibt undefined zurück, wenn es die ID nicht gibt, dann null.
    const modul = module.find((m) => m.id === id) || null;
    let feldId = null;
    let art = null;
    if (rest === "note" || rest === "fixiert") {
      feldId = "note-" + id;
    } else if (rest === "teilleistungen") {
      // Betrifft alle Teilleistungen zusammen (z. B. die Summe der
      // Gewichte): erstes Gewichtsfeld des Moduls.
      feldId = "tl-gewicht-" + id + "-0";
    } else if (rest.startsWith("teilleistungen.")) {
      // "teilleistungen.<n>.<feld>": n ist die Position ab 0,
      // feld ist "gewicht", "note" oder "art".
      const stuecke = rest.split(".");
      const n = Number(stuecke[1]);
      const unterfeld = stuecke[2];
      if (unterfeld === "gewicht") {
        feldId = "tl-gewicht-" + id + "-" + n;
      } else if (unterfeld === "note") {
        feldId = "tl-note-" + id + "-" + n;
      }
      // "art" hat kein Eingabefeld, steht also nur in der Liste. Die Art für
      // die Liste kommt aus den Moduldaten.
      if (modul && Array.isArray(modul.teilleistungen) && modul.teilleistungen[n]) {
        art = modul.teilleistungen[n].art;
      }
    }
    // name, cp, semester … haben kein Eingabefeld, also nur in die Liste.
    // Gibt es das Feld nicht (z. B. benotetes Modul ohne Bereich
    // "Teilleistungen"), zeigt fehlerAnzeigen() den Fehler auch nur in der Liste.
    return { feldId: feldId, meldung: meldung, modul: modul, art: art };
  }

  // Zeigt die Fehler oben in #fehlerliste (mit Link zum Feld) und am Feld
  // selbst an. Danach springt der Fokus auf die Liste.
  function fehlerAnzeigen(fehler) {
    fehlerliste.textContent = "";
    const titel = document.createElement("h3");
    titel.className = "fehlerliste-titel";
    titel.textContent = "Bitte korrigiere folgende Eingaben:";
    const liste = document.createElement("ul");

    for (const eintrag of fehler) {
      let text = eintrag.meldung;
      if (eintrag.modul && eintrag.art) {
        text = eintrag.modul.name + ", " + eintrag.art + ": " + eintrag.meldung;
      } else if (eintrag.modul) {
        text = eintrag.modul.name + ": " + eintrag.meldung;
      }
      const li = document.createElement("li");
      // Gibt es das Feld nicht (feldId null oder Element fehlt), nur Text.
      let feld = null;
      if (eintrag.feldId) {
        feld = document.getElementById(eintrag.feldId);
      }
      if (feld) {
        const link = document.createElement("a");
        link.href = "#" + feld.id;
        link.textContent = text;
        link.addEventListener("click", (event) => {
          // Nicht nur hinspringen, sondern Semester öffnen, fokussieren
          // und die Browser-Meldung am Feld zeigen.
          event.preventDefault();
          zumFeld(feld);
        });
        li.appendChild(link);
        // Hilfe nur unter dem Feld: Fehlt bei einem benoteten Modul die
        // Note, war es vielleicht falsch erkannt. Liste und Browser-Popup
        // behalten "Note fehlt" (wortgleich mit dem Server).
        let zusatz = "";
        if (eintrag.modul && eintrag.modul.status === "benotet" && eintrag.meldung === "Note fehlt") {
          zusatz = "Das Modul ist als benotet erkannt. Ist es noch offen, entferne es und füge es als ‚Noch offen‘ wieder hinzu.";
        }
        feldMarkieren(feld, eintrag.meldung, zusatz);
      } else {
        li.textContent = text;
      }
      liste.appendChild(li);
    }

    fehlerliste.append(titel, liste);
    // tabindex="-1" in index.html: Die Liste kann den Fokus per JS bekommen.
    // Die Seite scrollt hin, Screenreader lesen sie vor.
    fehlerliste.focus();
  }

  // Markiert ein Feld als fehlerhaft: Meldung für den Browser, aria-invalid,
  // sichtbare Meldung darunter, per aria-describedby mit dem Feld verbunden.
  // zusatz (optional) steht nur in der sichtbaren Meldung, nicht im Popup.
  function feldMarkieren(feld, meldung, zusatz) {
    // Ein Feld zeigt nur eine Meldung, die erste. In der Liste stehen alle.
    if (markierteFelder.includes(feld)) {
      return;
    }
    markierteFelder.push(feld);

    // Buttons mit type="button" prüft der Browser nicht (willValidate ist
    // false), dort gibt es keine Browser-Meldung und kein aria-invalid.
    if (feld.willValidate) {
      feld.setCustomValidity(meldung);
      feld.setAttribute("aria-invalid", "true");
    }

    const text = document.createElement("p");
    text.className = "feld-fehler";
    text.id = "fehler-" + feld.id;
    text.textContent = meldung;
    if (zusatz) {
      text.textContent = meldung + ". " + zusatz;
    }
    // In der Teilleistungszeile, der Modulzeile und der Zielbox ans Ende des
    // Containers, damit die Meldung per CSS über die ganze Breite darunter
    // steht. closest() nimmt den nächsten passenden Vorfahren, bei Gewicht
    // und Teilnote also die Teilleistungszeile. Sonst direkt hinter das Feld.
    const container = feld.closest(".tl-zeile, .modulzeile, .zielbox-eingabe");
    if (container) {
      // Hat die Modulzeile einen Bereich "Teilleistungen", kommt die Meldung
      // des Notenfelds davor, also direkt unter die Zeile des Moduls.
      const bereich = container.querySelector(".tl-bereich");
      if (bereich) {
        bereich.before(text);
      } else {
        container.appendChild(text);
      }
    } else {
      feld.after(text);
    }

    // Zusätzlich zu vorhandenen IDs (z. B. "zielschnitt-hinweis").
    const vorher = feld.getAttribute("aria-describedby");
    if (vorher) {
      feld.setAttribute("aria-describedby", vorher + " " + text.id);
    } else {
      feld.setAttribute("aria-describedby", text.id);
    }

    semesterAufklappen(feld);
  }

  // Macht feldMarkieren() rückgängig, aria-describedby wieder wie vorher.
  function feldFehlerEntfernen(feld) {
    const fehlerId = "fehler-" + feld.id;
    feld.setCustomValidity("");
    feld.removeAttribute("aria-invalid");
    const text = document.getElementById(fehlerId);
    if (text) {
      text.remove();
    }
    // Nur unsere Fehler-ID aus der Liste der IDs streichen.
    const ids = (feld.getAttribute("aria-describedby") || "")
      .split(" ")
      .filter((id) => id !== "" && id !== fehlerId);
    if (ids.length > 0) {
      feld.setAttribute("aria-describedby", ids.join(" "));
    } else {
      feld.removeAttribute("aria-describedby");
    }
    markierteFelder = markierteFelder.filter((f) => f !== feld);
  }

  // Leert die Fehlerliste und entfernt alle Feldfehler.
  function fehlerZuruecksetzen() {
    fehlerliste.textContent = "";
    // Kopie, weil feldFehlerEntfernen() die Liste beim Durchlaufen verkleinert.
    for (const feld of [...markierteFelder]) {
      feldFehlerEntfernen(feld);
    }
  }

  // Klappt das Semester auf, in dem das Feld steht (falls es zu ist).
  // details.open = true löst das Ereignis "toggle" aus. Dessen Listener aus
  // formularAufbauen() schreibt den Zustand in semesterOffen.
  function semesterAufklappen(feld) {
    const details = feld.closest("details.semester");
    if (details && !details.open) {
      details.open = true;
    }
  }

  // Klick auf einen Link in der Fehlerliste.
  function zumFeld(feld) {
    semesterAufklappen(feld);
    feld.focus();
    // Zeigt die Meldung aus setCustomValidity() als Browser-Popup am Feld.
    feld.reportValidity();
  }

  // ---------- 5. Absenden ----------

  // Sammelt die Eingaben ein. Jedes Modul wird kopiert ({ ...modul }), nur
  // "note" und "fixiert" werden aus dem Formular übernommen, bei Modulen mit
  // Bereich "Teilleistungen" auch die Teilleistungen (als neue Kopie).
  // Die Objekte in module selbst bleiben unverändert.
  function moduleEinsammeln() {
    return module.map((modul) => {
      const notenFeld = document.getElementById("note-" + modul.id);
      const checkbox = document.getElementById("fix-" + modul.id);
      const teilFix = document.getElementById("tl-fix-" + modul.id);
      const kopie = { ...modul };
      if (notenFeld) {
        kopie.note = zuZahl(notenFeld.value);
      }
      if (checkbox) {
        kopie.fixiert = checkbox.checked;
      }
      // Nur offene Module mit Teilleistungen haben den Bereich. Bei allen
      // anderen werden die Teilleistungen unverändert mitgeschickt.
      if (teilFix) {
        // { ...modul } kopiert nur die oberste Ebene, kopie.teilleistungen
        // wäre noch das alte Array. map() baut ein neues Array mit neuen
        // Objekten, genau mit den vier Feldern aus VERTRAG Abschnitt 1.
        kopie.teilleistungen = modul.teilleistungen.map((teil, n) => {
          const gewichtFeld = document.getElementById("tl-gewicht-" + modul.id + "-" + n);
          const teilnoteFeld = document.getElementById("tl-note-" + modul.id + "-" + n);
          return {
            art: teil.art,
            gewicht: gewichtAusProzent(gewichtFeld.value),
            note: zuZahl(teilnoteFeld.value),
            // Bei allen gleich, der VERTRAG verlangt "alle oder keine".
            fixiert: teilFix.checked
          };
        });
        // Mit Haken rechnet der Server die Modulnote aus den Teilnoten:
        // note des Moduls null, fixiert true (wie im Beispiel im VERTRAG).
        if (teilFix.checked) {
          kopie.note = null;
          kopie.fixiert = true;
        }
      }
      return kopie;
    });
  }

  async function absenden(event) {
    event.preventDefault();
    fehlerZuruecksetzen();
    ergebnisZuruecksetzen();

    // Erst im Browser prüfen. Bei Fehlern wird nichts gesendet.
    const browserFehler = eingabenPruefen();
    if (browserFehler.length > 0) {
      fehlerAnzeigen(browserFehler);
      return;
    }

    const anfrage = {
      zielschnitt: zuZahl(zielFeld.value),
      module: moduleEinsammeln()
    };

    let antwort;
    try {
      antwort = await fetch("/api/berechnung", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(anfrage)
      });
    } catch (fehler) {
      // fetch wirft nur, wenn der Server gar nicht antwortet.
      zeigeFehler(["Server nicht erreichbar. Läuft der Server?"]);
      return;
    }

    if (antwort.status !== 200 && antwort.status !== 400) {
      zeigeFehler(["Server-Fehler (Status " + antwort.status + ")"]);
      return;
    }

    let daten;
    try {
      daten = await antwort.json();
    } catch (fehler) {
      zeigeFehler(["Die Antwort des Servers ist kein gültiges JSON."]);
      return;
    }

    if (antwort.status === 200) {
      zeigeRohergebnis(daten);
      // Diagramm neu zeichnen (diagramm.js). Die Anfrage muss mit, weil Ziel und
      // Modulstatus nicht in der Antwort stehen.
      window.diagrammZeichnen(daten, anfrage);
    } else {
      // 400: jeden Eintrag einem Feld zuordnen und wie die Browser-Fehler zeigen.
      const fehlerListe = Array.isArray(daten.fehler) ? daten.fehler : [];
      if (fehlerListe.length === 0) {
        zeigeFehler(["Server-Fehler (Status 400)"]);
        return;
      }
      fehlerAnzeigen(fehlerListe.map(serverFehlerZuordnen));
    }
  }

  // ---------- 6. Antwort anzeigen ----------

  // Vorläufig: zeigt die Antwort roh als JSON. Die richtige Ergebnisansicht
  // kommt später in ergebnis.js.
  function zeigeRohergebnis(daten) {
    let pre = ergebnis.querySelector("pre");
    if (!pre) {
      pre = document.createElement("pre");
      ergebnis.appendChild(pre);
    }
    pre.textContent = JSON.stringify(daten, null, 2);
    ergebnis.hidden = false;
    hErgebnis.focus();
  }

  btnBeispiel.addEventListener("click", beispielLaden);
  formular.addEventListener("submit", absenden);

  // Ändert man ein markiertes Feld, verschwindet sein Feldfehler sofort.
  // Ein Listener für die ganze Seite reicht, weil "input" nach oben aufsteigt
  // (auch #oc-text, das außerhalb des Formulars steht). Die Liste oben bleibt.
  document.addEventListener("input", (event) => {
    if (markierteFelder.includes(event.target)) {
      feldFehlerEntfernen(event.target);
    }
    // Haken "fixiert" entfernt (Checkboxen lösen auch "input" aus): Der
    // Fehler "Zum Fixieren …" am Notenfeld desselben Moduls passt nicht mehr.
    // validationMessage ist der Text aus setCustomValidity().
    const ziel = event.target;
    if (ziel.type === "checkbox" && ziel.id.startsWith("fix-") && !ziel.checked) {
      const notenFeld = document.getElementById("note-" + ziel.id.slice(4));
      if (notenFeld && markierteFelder.includes(notenFeld)
        && notenFeld.validationMessage === "Zum Fixieren muss eine Note eingetragen sein") {
        feldFehlerEntfernen(notenFeld);
      }
    }
    // Haken "Teilnoten fixieren" entfernt: Ohne Haken braucht keine
    // Teilleistung Gewicht und Teilnote, und die Summe wird nicht geprüft.
    // Diese Feldfehler im Bereich verschwinden. "Gewicht muss über 0 % …"
    // und "Teilnote muss zwischen …" gelten auch ohne Haken und bleiben.
    if (ziel.type === "checkbox" && ziel.id.startsWith("tl-fix-") && !ziel.checked) {
      const nurMitHaken = ["Gewicht fehlt", "Teilnote fehlt", "Gewichte müssen zusammen 100 % ergeben"];
      const felder = ziel.closest(".tl-bereich").querySelectorAll(".tl-eingabe");
      for (const feld of felder) {
        if (markierteFelder.includes(feld) && nurMitHaken.includes(feld.validationMessage)) {
          feldFehlerEntfernen(feld);
        }
      }
    }
  });

  // Dialog: Absenden, Abbrechen (ohne Prüfung), Meldungen zurücksetzen,
  // sobald man das Feld ändert.
  dialogFormular.addEventListener("submit", dialogAbsenden);
  btnAbbrechen.addEventListener("click", () => dialog.close());
  neuName.addEventListener("input", () => neuName.setCustomValidity(""));
  neuCp.addEventListener("input", () => grenzePruefen(neuCp, "Höchstens 30 CP pro Modul."));
  neuSemester.addEventListener("input", () => grenzePruefen(neuSemester, "Das Semester darf höchstens 10 sein."));
  neuNote.addEventListener("input", () => {
    neuNote.setCustomValidity("");
    dialogFelderAnpassen();
  });
  // "change" eines Radiobuttons steigt bis zum fieldset auf. Der Status
  // entscheidet, ob die Note Pflicht ist, deshalb auch hier zurücksetzen.
  neuStatusGruppe.addEventListener("change", () => {
    neuNote.setCustomValidity("");
    dialogFelderAnpassen();
  });

  // Gleich beim Laden der Seite aufbauen: zeigt den Leerzustand mit Button.
  formularAufbauen();
  regelLaden();

  // Die einzige Funktion, die von außen erreichbar ist. einlesen.js braucht
  // sie, um die eingelesenen Module an das Formular zu geben.
  window.formularMitModulen = moduleUebernehmen;
})();
