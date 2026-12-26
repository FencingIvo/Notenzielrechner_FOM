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
      // (dann rechnet der Server die Modulnote aus den Teilnoten).
      const checkbox = document.getElementById("fix-" + modul.id);
      if (checkbox && checkbox.checked && !alleTeileFixiert(modul)) {
        return "Zum Fixieren muss eine Note eingetragen sein";
      }
    }
    return "";
  }

  // true, wenn das Modul Teilleistungen hat und alle fixiert sind.
  function alleTeileFixiert(modul) {
    return Array.isArray(modul.teilleistungen)
      && modul.teilleistungen.length > 0
      && modul.teilleistungen.every((teil) => teil.fixiert === true);
  }

  // Ordnet einen Eintrag aus der 400-Antwort einem Feld zu, z. B.
  // "zielschnitt" -> #zielschnitt, "<id>.note" -> #note-<id>.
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
    if (rest === "note" || rest === "fixiert" || rest.startsWith("teilleistungen")) {
      feldId = "note-" + id;
    }
    // name, cp, semester … haben kein Eingabefeld, also nur in die Liste.
    return { feldId: feldId, meldung: meldung, modul: modul };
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
      if (eintrag.modul) {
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
    // In der Modulzeile und in der Zielbox ans Ende des Containers, damit
    // die Meldung per CSS über die ganze Breite darunter steht. Sonst
    // direkt hinter das Feld.
    const container = feld.closest(".modulzeile, .zielbox-eingabe");
    if (container) {
      container.appendChild(text);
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
