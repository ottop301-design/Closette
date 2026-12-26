# Closette
Ein eigenständiger digitaler Kleiderschrank für Android. Kleidungsfotos, Favoriten, Outfits und Profil werden lokal auf dem Gerät gespeichert. Die App bietet eine stilisierte Avatar-Vorschau, keine fotorealistische Anprobe.

## Android
GitHub Actions kompiliert eine APK aus dem Android-WebView-Wrapper und `web/`. Die Release-APK wird separat mit einem nicht öffentlichen Signaturschlüssel signiert. Bei üblichen Funktionsupdates lädt die in Closette integrierte Update-Funktion ein geprüftes ZIP aus `updates/`; Daten verbleiben im selben WebView-Speicher.

## Web
Die eigenständige Web-App befindet sich in `web/`. Keine privaten Kleidungsfotos gehören ins Repository.
