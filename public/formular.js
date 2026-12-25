/**
 * formular.js: Logik des Eingabeformulars.
 * Lädt das Beispiel per fetch, baut das Formular aus der Modulliste,
 * Module hinzufügen/löschen, Noten fixieren, Zielschnitt,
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
  // daraus nur "note" und "fixiert" neu gesetzt, alles andere bleibt gleich.
  let module = [];

  // Anteil des Kolloquiums an der Endnote aus data/regel.json (z. B. 0.1).
  // Bleibt null, wenn die Regel nicht geladen werden konnte.
  let anteilKolloquium = null;

  // Merkt sich pro Semester, ob es auf- (true) oder zugeklappt (false) ist.
  // Schlüssel ist die Semesternummer. So bleibt der Zustand beim Neuaufbau
  // (hinzufügen/löschen) erhalten. Beim Laden wird die Map geleert, dann
  // gilt wieder der Standard aus formularAufbauen().
  const semesterOffen = new Map();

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
    fehlerliste.textContent = "";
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
    fehlerliste.textContent = "";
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
    cp.textContent = " " + modul.cp + " CP ";

    // Wrapper nur fürs Aussehen: Name und CP stehen links untereinander.
    const info = document.createElement("div");
    info.className = "modul-info";

    // anerkannt / bestanden: nur anzeigen, kein Notenfeld.
    if (modul.status !== "benotet" && modul.status !== "offen") {
      const name = document.createElement("span");
      name.className = "modul-name";
      name.textContent = modul.name;
      const status = document.createElement("span");
      status.className = "modul-status";
      status.textContent = modul.status;
      info.append(name);
      if (modul.kolloquium) {
        info.append(kolloquiumSchild());
      }
      info.append(cp, status);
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
    }

    zeile.append(entfernenButton(modul));
    return zeile;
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
  function notenFehler() {
    const text = neuNote.value.trim();
    if (text === "") {
      if (statusImDialog() === "benotet") {
        return "Bitte die Note eintragen, das Modul ist schon benotet.";
      }
      return "";
    }
    // Eine Ziffer, danach optional Komma/Punkt und genau eine Ziffer.
    if (!/^\d([.,]\d)?$/.test(text)) {
      return "Bitte die Note mit höchstens einer Nachkommastelle eingeben, z. B. 1,7.";
    }
    const note = zuZahl(text);
    if (note < 1 || note > 4) {
      return "Die Note muss zwischen 1,0 und 4,0 liegen.";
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
    fehlerliste.textContent = "";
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
    fehlerliste.textContent = "";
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

  // ---------- 4. Absenden ----------

  // Sammelt die Eingaben ein. Jedes Modul wird kopiert ({ ...modul }), nur
  // "note" und "fixiert" werden aus dem Formular übernommen.
  function moduleEinsammeln() {
    return module.map((modul) => {
      const notenFeld = document.getElementById("note-" + modul.id);
      const checkbox = document.getElementById("fix-" + modul.id);
      const kopie = { ...modul };
      if (notenFeld) {
        kopie.note = zuZahl(notenFeld.value);
      }
      if (checkbox) {
        kopie.fixiert = checkbox.checked;
      }
      return kopie;
    });
  }

  async function absenden(event) {
    event.preventDefault();
    fehlerliste.textContent = "";
    ergebnisZuruecksetzen();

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
    } else {
      // 400: alle Meldungen als Liste. Die Zuordnung zum Feld kommt später.
      const fehlerListe = Array.isArray(daten.fehler) ? daten.fehler : [];
      zeigeFehler(fehlerListe.map((f) => f.meldung));
    }
  }

  // ---------- 5. Antwort anzeigen ----------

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
