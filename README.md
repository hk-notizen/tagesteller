# Tagesteller

Ein schlanker Kalorien- und Nährwert-Tracker als Web-App (PWA) fürs iPhone.

- Profil mit Tagesziel (Mifflin-St-Jeor) und Makro-Verteilung
- Tagebuch mit Frühstück, Mittagessen, Abendessen und Snacks
- Lebensmittelsuche über [Open Food Facts](https://openfoodfacts.org) (ODbL) und eigene Lebensmittel
- Barcode-Scanner mit der Kamera (ZXing)
- Alle Daten bleiben lokal auf dem Gerät (localStorage), Sicherung als JSON-Datei

Reine statische Dateien ohne Build-Schritt, gehostet über GitHub Pages.
Bei jeder Änderung an den App-Dateien `VERSION` in `sw.js` erhöhen, damit installierte Apps das Update laden.
