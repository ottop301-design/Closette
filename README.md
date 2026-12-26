# Closette
Ein eigenständiger digitaler Kleiderschrank für Android. Kleidungsfotos, Favoriten, Outfits und Profil werden lokal auf dem Gerät gespeichert. Die App bietet einen vor Ort berechneten, frei um 360 Grad drehbaren und stilisierten 3D-Avatar mit auswählbarem Geschlecht, Haarfarbe und freiwilligen Körpermaßen (WebGL oder CPU-Rasterizer). Vier geführte persönliche Fotoansichten werden lokal gespeichert und können zur groben Konturanpassung der Figur ausgewertet werden. Manuelle Maße haben Vorrang. Es erfolgt keine Gesichtserkennung oder physische 3D-Körperrekonstruktion. Aufgenommene Kleidung wird vorne als anpassbare 2D-Collage dargestellt; Seiten und Rücken zeigen eine vereinfachte 3D-Farbvorschau. Die lokalen Freistellungswerkzeuge arbeiten am besten mit kontrastreichem Hintergrund. Die Kleidungsart ist aus einem umfangreichen durchsuchbaren Katalog wählbar; eine KI-Markenidentifikation oder 3D-Anprobe ist nicht enthalten. Neue Schränke sind leer. Bis zu zehn Kategorien können ausgewählt und Kleidungsstücke auf vier seitenweise sichtbaren Rädern durchgesehen werden.

## Android
GitHub Actions kompiliert eine APK aus dem Android-WebView-Wrapper und `web/`. Die Release-APK wird separat mit einem nicht öffentlichen Signaturschlüssel signiert. Bei üblichen Funktionsupdates lädt die in Closette integrierte Update-Funktion ein geprüftes ZIP aus `updates/`; Daten verbleiben im selben WebView-Speicher.

## Web
Die eigenständige Web-App befindet sich in `web/`. Keine privaten Kleidungsfotos gehören ins Repository.

## Installation und Aktualisierung
APK auf Android installieren (ab Android 8). Beim Aktualisieren mit derselben App-ID und Signatur bleiben Daten erhalten. Styling- und Funktionsupdates sind über Profil → Nach Updates suchen verfügbar. Änderungen am Android-Launcher-Symbol selbst benötigen eine neu signierte APK.
