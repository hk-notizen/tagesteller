# Tagesteller – Stand und nächste Schritte

Stand: 27.11.2026

## Was fertig ist (Version 1)

- Live unter https://hk-notizen.github.io/tagesteller/ (GitHub Pages, Branch `main`, Ordner `/`)
- Auf Heikos iPhone als Home-Bildschirm-App installiert
- Profil mit Tagesziel (Mifflin-St-Jeor, Aktivität, Ziel in kg/Woche, Makro-Verteilung, eigenes Kalorienziel)
- Tagebuch mit Frühstück, Mittagessen, Abendessen, Snacks; Tageswechsel; Ring mit Restkalorien; Makro-Balken
- Suche über Open Food Facts (search.openfoodfacts.org, Nährwerte beim Antippen über api/v2/product)
- Eigene Lebensmittel, zuletzt verwendet, Barcode-Scanner (ZXing, manuelle Eingabe als Ausweichweg)
- Daten nur lokal (localStorage), Sicherung/Wiederherstellung als JSON-Datei
- Offline-Fähigkeit über Service Worker (`sw.js`, bei jeder Änderung `VERSION` erhöhen)

## Aufgaben, priorisiert

### Priorität 1: Alltagstauglichkeit
1. **Barcode-Scanner auf dem echten iPhone prüfen** (bisher nur am Computer getestet). Erkennung, Kamerafreigabe, Schließen; bei Bedarf Fokus/Auflösung anpassen oder Taschenlampe ergänzen.
2. **Profil-Erstanlage ohne Beispielwerte**: leere Felder mit Platzhaltern, damit niemand versehentlich Beispielzahlen übernimmt.
3. **Schneller eintragen**: Favoriten (Stern), „Mahlzeit von gestern kopieren“, Schnell-Kalorien ohne Lebensmittel.
4. **Update-Hinweis** in der App („Neue Version verfügbar, tippen zum Laden“).

### Priorität 2: Fortschritt sichtbar machen
5. **Gewichtsverlauf**: Gewicht eintragen, Diagramm über Wochen/Monate, Profilgewicht und Ziel automatisch nachziehen.
6. **Wasser**: Gläser/ml pro Tag mit Tagesziel.
7. **Sport/Bewegung**: verbrannte kcal eintragen, wahlweise dem Tagesziel gutschreiben.

### Priorität 3: Komfort und Auswertung
8. **Rezepte**: aus mehreren Lebensmitteln ein Gericht mit Portionen anlegen.
9. **Wochenübersicht**: Durchschnitt kcal/Makros, Tage im Ziel.
10. **Sicherungs-Erinnerung** (z. B. wöchentlich), weil die Daten nur auf dem iPhone liegen.

### Später / offen
- Endgültiger Name und Design („Tagesteller“ ist Arbeitstitel)
- Optional: Synchronisierung zwischen Geräten (bräuchte einen Server, bewusst noch nicht)

## Technische Hinweise für die Weiterentwicklung
- Reine statische Dateien ohne Build: `index.html`, `app.js`, `style.css`, `sw.js`, `manifest.webmanifest`, `vendor/zxing.min.js`.
- Datenmodell in `localStorage` unter `tagesteller.v1`: `profile`, `foods`, `diary[YYYY-MM-DD] = [Eintrag mit Nährwert-Kopie pro 100]`, `recent`. Änderungen am Modell abwärtskompatibel halten, Heikos Daten dürfen nicht verloren gehen.
- Open Food Facts: `cgi/search.pl` und `api/v2/search` sind aus dem Browser nicht erreichbar (CORS); `search.openfoodfacts.org/search` und `api/v2/product/{code}` funktionieren.
- Der Cloud-Container erreicht github.io und openfoodfacts.org nicht; Live-Tests über den eingebauten Browser auf Heikos Rechner, lokal mit Playwright und gemockten Antworten.
- Heiko braucht sehr kleinschrittige Anleitungen auf Deutsch. Links nie zum Antippen in der Claude-App geben, wenn Safari gebraucht wird (dortiger Mini-Browser hat kein Teilen-Menü). Im iOS-26-Safari liegt „Teilen“ hinter dem ≡-Symbol links in der Adressleiste.
