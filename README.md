# LocalCut

Lokalny edytor wideo działający w przeglądarce. Materiały pozostają na komputerze użytkownika — aplikacja nie wysyła filmów na serwer.

## Aktualny zakres

- ekran startowy z logo, nowym projektem (z Project Settings) i otwarciem istniejącego
- layout edytora (Media Library, Preview, Inspector, Timeline)
- lokalny model projektu
- Project Settings
- import filmów MP4, MOV, WebM i AVI z dysku
- Media Library z metadanymi i miniaturami
- wielowarstwowy timeline: dodawanie, przesuwanie, trim, split, duplicate, usuwanie
- Undo / Redo dla operacji montażowych
- Preview Engine: odtwarzanie warstw, crop, transformacje, opacity, audio, przejścia i prędkość klipu
- lokalny eksport MP4/H.264 i WebM/VP9 przez FFmpeg.wasm, z opcją bez audio, postępem, anulowaniem, pobraniem i zapisem File System Access
- zapis i odczyt projektu JSON z lokalnymi odwołaniami do plików, automatyczne przywracanie podglądu, relink tylko gdy pliku nie da się otworzyć

## Uruchomienie

```bash
npm install
npm run dev
```

## Wdrożenie

```bash
npm run build
```

Skopiuj zawartość `dist` na serwer statyczny, także do podkatalogu. Na Apache zostaw plik `.htaccess` z `dist`, żeby `.wasm` było serwowane jako `application/wasm`.

## Dokumentacja

Decyzje techniczne: [docs/architecture.md](docs/architecture.md)
