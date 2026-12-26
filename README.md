# Closette
Closette ist ein digitaler Kleiderschrank für Android. Kleidungsfotos, Favoriten, Outfits und Profil bleiben lokal auf dem Gerät. Eine weiße, frei drehbare Schaufensterfigur steht in weiblicher, männlicher und neutraler Ausführung zur Verfügung. Freiwillige Maße und grobe Fotokonturen passen die Proportionen an; die Figur wird nicht aus Fotos physisch rekonstruiert.

**Version 1.7.0:** Kamera und Galerie speichern Vorder-, Rück-, linke und rechte Kleidungsansicht separat. Ein lokaler EfficientNet-Lite0-ImageNet-Klassifikator schlägt unterstützte Kleidungsarten vor; nicht eindeutige oder nicht unterstützte Klassen werden manuell gewählt. Die aufgenommene Vorder- und Rückseite, linke und rechte Seite werden auf die drehbare geometrische Vorschau projiziert und an Übergängen überblendet. Fehlende Ansichten bleiben angenähert; keine fotorealistische Mehrbild-Rekonstruktion. Das bestehende Segmentierungsmodell speichert konstante Gewichte mit FP16, um beide KI-Modelle und den Klassifikator innerhalb des bisherigen OTA-Limits zu halten.

**Version 1.6.0:** Ein zweites lokales neuronales Modell, MediaPipe Pose Landmarker Lite (float16, Version 1), erkennt die Körperhaltung im Originalfoto. Sichtbare Stoffbereiche werden anhand von Schultern, Hüfte, Ellenbogen und Handgelenken in eine gerade Vorderseite und separate Ärmelbereiche umgerechnet. Bereits gespeicherte getragene Oberteile werden beim Anziehen erneut angepasst. Schnitt und vier Ankerpunkte können manuell korrigiert werden. Verdeckter Stoff und Rückseiten bleiben eine Annäherung; keine physische Stoffsimulation.

**Version 1.5.0:** Getragene Kleidung wird lokal per neuronaler semantischer Segmentierung von Google MediaPipe (Selfie Multiclass, Klasse clothes) erkannt. Das Modell unterscheidet Kleidung von Haut, Haaren und Hintergrund, unabhängig vom Aufdruck. Ein lokaler Kategorie-/Kantenschritt trennt aneinanderliegende Ober- und Unterteile näherungsweise. Optionale Bereichsbegrenzung, Polygon und Radierer erlauben Korrekturen. Flach ausgelegte Kleidung nutzt weiterhin die lokale Hintergrundentfernung. Sichtbare Fotodetails werden auf passende, mitrotierende 3D-Kleidungsformen (Oberteile, Jacken, Hosen, Röcke, Kleider, Schuhe) projiziert. Aus einem einzigen Foto können Rückseiten, verdeckte Partien und realer Stofffall nicht rekonstruiert werden; Seiten und Rückseite sind angenähert, Accessoires sind weiterhin 2D-Vorderansichten. Kein Upload persönlicher Bilder und keine kostenpflichtige KI-API.

Die MediaPipe Runtime und die vortrainierten Modelle werden bei jedem Build anhand festgeschriebener SHA-256-Prüfsummen bezogen: `python3 scripts/prepare-ai.py`. Die vollständige Web-Version wird mit `python3 scripts/package-update.py` reproduzierbar verpackt. GitHub Actions publiziert das Update erst nach Größen-, Syntax- und Archivprüfung. Das Format bleibt mit der bestehenden APK kompatibel.

## Android
GitHub Actions kompiliert eine APK aus dem Android-WebView-Wrapper und `web/`. Die Release-APK wird separat mit einem nicht öffentlichen Signaturschlüssel signiert. Bei üblichen Funktionsupdates lädt die in Closette integrierte Update-Funktion ein geprüftes ZIP aus `updates/`; Daten verbleiben im selben WebView-Speicher.

## Web
Die eigenständige Web-App befindet sich in `web/`. Keine privaten Kleidungsfotos gehören ins Repository.

## Installation und Aktualisierung
APK auf Android installieren (ab Android 8). Beim Aktualisieren mit derselben App-ID und Signatur bleiben Daten erhalten. Styling- und Funktionsupdates sind über Profil → Nach Updates suchen verfügbar. Änderungen am Android-Launcher-Symbol selbst benötigen eine neu signierte APK.
