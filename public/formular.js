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

  // Die geladenen Module im Format aus VERTRAG.md. Beim Absenden werden
  // daraus nur "note" und "fixiert" neu gesetzt, alles andere bleibt gleich.
  let module = [];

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
      formularAufbauen();
    } catch (fehler) {
      zeigeFehler(["Das Beispiel konnte nicht geladen werden. Bitte später erneut versuchen."]);
    }
  }

  // Wird von einlesen.js aufgerufen, wenn der OC-Text eingelesen wurde.
  // Danach läuft alles genauso wie beim Beispiel.
  function moduleUebernehmen(neueModule) {
    fehlerliste.textContent = "";
    ergebnisZuruecksetzen();
    module = neueModule;
    formularAufbauen();
  }

  // ---------- 2. Formular aufbauen ----------

  function formularAufbauen() {
    // Vorher leeren, damit beim zweiten Laden nichts doppelt erscheint.
    semesterListe.textContent = "";

    // Alle vorkommenden Semester einmal sammeln und aufsteigend sortieren.
    const semesterNummern = [...new Set(module.map((m) => m.semester))];
    semesterNummern.sort((a, b) => a - b);

    for (const nummer of semesterNummern) {
      const fieldset = document.createElement("fieldset");
      const legend = document.createElement("legend");
      legend.textContent = "Semester " + nummer;
      fieldset.appendChild(legend);

      // Wrapper nur fürs Aussehen: Alle Zeilen eines Semesters stehen
      // zusammen in einer Box mit Hintergrund und runden Ecken.
      const box = document.createElement("div");
      box.className = "modul-box";
      for (const modul of module) {
        if (modul.semester === nummer) {
          box.appendChild(modulZeile(modul));
        }
      }
      fieldset.appendChild(box);
      semesterListe.appendChild(fieldset);
    }

    hFormular.focus();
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
      info.append(name, cp, status);
      zeile.append(info);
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
    if (modul.status === "benotet" && modul.note !== null) {
      notenFeld.value = mitKomma(modul.note);
    }

    info.append(name, cp);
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
    }

    return zeile;
  }

  // ---------- 3. Absenden ----------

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

  // ---------- 4. Antwort anzeigen ----------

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

  // Die einzige Funktion, die von außen erreichbar ist. einlesen.js braucht
  // sie, um die eingelesenen Module an das Formular zu geben.
  window.formularMitModulen = moduleUebernehmen;
})();
