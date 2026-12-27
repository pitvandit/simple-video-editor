# Architektura LocalCut

LocalCut to statyczny edytor wideo local-first. Montaż, podgląd i eksport działają w przeglądarce. Materiały wideo nie są wysyłane na serwer.

## Granice systemu

- Brak backendu produkcyjnego, logowania i zewnętrznego storage.
- Hosting: statyczny frontend (np. Vercel).
- Oryginalne pliki użytkownika pozostają niezmienione.
- Model projektu jest przygotowany pod późniejsze konta, autosave i synchronizację, ale Etap 1 ich nie implementuje.

## Warstwy

1. **UI** (`app`, `editor`, panele) czyta stan i wywołuje akcje.
2. **Stan** (`state`) trzyma projekt, UI edytora i historię komend.
3. **Domena** (`project-manager`, `media-import`, `timeline`, `preview-engine`, `composition`, `export-engine`) zawiera logikę niezależną od widoku.
4. **API przeglądarki**: File, Blob, Object URL, File System Access, Canvas, HTMLVideoElement, Web Workers, FFmpeg.wasm.

## Czas

Czas montażu jest liczbą sekund (`number`). Timecode wyświetlany jest z FPS projektu. Precyzja klatki liczona jest jako `1 / fps`.

## Pliki lokalne

- Import korzysta z File API i, gdzie to możliwe, File System Access API.
- `project.media` przechowuje tylko metadane. `File`, handle, Object URL i miniatura żyją w `mediaRuntimeStore`.
- JSON projektu zapisuje metadane, fingerprint (`name`, `sizeBytes`, `lastModified`) i lokalne odwołanie `localRef` do uchwytu pliku. Nie zapisuje zawartości wideo ani ścieżki dyskowej, bo przeglądarka nie pozwala otworzyć pliku po samej ścieżce.
- Bloby wideo nie trafiają do `localStorage` ani IndexedDB.
- IndexedDB przechowuje wyłącznie dokument projektu i, w Chromium, `FileSystemFileHandle`. To nie są kopie filmów.
- Object URL wideo i miniatur są zwalniane przy usunięciu materiału i zamknięciu projektu.
- Metadane kontenera (kodek, FPS, audio) są czytane z wycinków pliku, bez ładowania całego materiału do RAM.
- Miniatury są kodowane w Web Workerze przez `OffscreenCanvas`.
- Aplikacja startuje od ekranu z logo oraz wyborem nowego albo istniejącego projektu. Nowy projekt najpierw otwiera Project Settings; dopiero potwierdzenie przechodzi do edytora. Zamknięcie projektu czyści sesję i wraca do tego ekranu.
- Po wczytaniu JSON aplikacja otwiera pliki przez zapisane uchwyty. Wskazanie ponowne jest potrzebne dopiero wtedy, gdy uchwytu nie ma albo pliku nie da się już odczytać.

## Kompozycja

Podgląd i eksport korzystają z tej samej funkcji `composeFrame`. Backend to Canvas 2D za interfejsem `Compositor`, z możliwością podmiany na WebGL.

Wyższa ścieżka wideo jest rysowana nad niższą. Klipy na różnych ścieżkach mogą nachodzić na siebie w czasie.

Preview Engine trzyma pulę `HTMLVideoElement`, synchronizuje aktywne klipy do playheada i rysuje klatkę w `requestAnimationFrame`. Dekodowane są tylko źródła widoczne w bieżącym czasie.

## Workery i pamięć

- Miniatury i FFmpeg.wasm działają poza wątkiem UI.
- `@ffmpeg/ffmpeg` ładuje lokalny `@ffmpeg/core` w osobnym workerze. Worker jest bundlowany przez Vite, żeby na hostingu statycznym nie brakowało jego modułów. Rdzeń nie jest pobierany z CDN.
- Liczba jednocześnie dekodowanych filmów jest ograniczona pulą elementów `<video>` w podglądzie i eksporcie.
- Przy dużych plikach aplikacja ostrzega, że podgląd i eksport mogą zużyć dużo pamięci. Źródła nadal nie są kopiowane do RAM w całości przy imporcie.
- Eksport składa klatki przez `composeFrame`, zapisuje JPEG-i pojedynczo do pamięci FFmpeg i koduje MP4/H.264 albo WebM/VP9. Źródła audio są dekodowane po jednym pliku; duże pliki są zapisywane do FFmpeg partiami. W eksporcie można pominąć audio; gdy timeline nie ma ścieżki dźwiękowej, ta opcja jest wyłączona.
- Anulowanie eksportu przerywa pętlę klatek i kończy worker FFmpeg.

Build produkcyjny używa jednowątkowego `@ffmpeg/core`, więc Apache nie musi ustawiać `SharedArrayBuffer`. W `dist` jest `.htaccess` z typem MIME `application/wasm`.

## Historia edycji

Undo/Redo operuje na komendach montażowych, bez binariów. Playhead i zoom nie trafiają do stosu historii.

Klip na timeline jest nieniszczącym wycinkiem źródła: `sourceStart`/`sourceEnd` wskazują fragment pliku, a `timelineStart`/`duration` pozycję na osi. `speed` przyspiesza odtwarzanie: czas źródła płynie jako `sourceStart + czasLokalny * speed`, a `duration` na osi wynosi `(sourceEnd - sourceStart) / speed`. Przycinanie i split zmieniają tylko te dane. Klipy na tej samej ścieżce nie nachodzą na siebie; na różnych ścieżkach mogą.

## Rozszerzenia

Model `Clip.kind` zostawia miejsce na napisy, grafiki, zdjęcia, dodatkowe audio, efekty, keyframes i animacje bez zmiany obecnego kontraktu klipu wideo.
