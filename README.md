# Neo Arcade

Neo Geo and arcade games from your own ROMs, in WebPC. FinalBurn Neo plays them,
through [Nostalgist](https://nostalgist.js.org) (RetroArch in the browser); the core
ships in `core/`, so it works offline.

- Its folder is App Files/Neo Arcade (its folder in App Files, code and all): put
  your ROMs in `roms/` (zip files named by their set: `mslug.zip`) with `neogeo.zip`,
  the Neo Geo BIOS. It needs no permission to reach them.
- Pictures: `snaps/<set>.png`; a game without one gets it after a while of play (F12
  takes one any time).
- Saved games: `saves/<set>.state` (F2 saves, F4 loads).

- Import copies zips you pick into `roms/`; Options > Background puts a picture of yours
  behind the frontend (copied into `theme/`).

ROMs and BIOS are not included: they belong to their owners.

## The RAGE theme

The frontend is NeoRAGEx 5.2's, measured from it pixel by pixel at 640 x 480 and scaled to
the window: five panels in a 10 px blue tube, traced when the app opens (each title written
as the trace passes it), the panels darkening the picture behind them, its blue buttons and
scroll bar. Esc during a game brings it back.

Its letters are our own pixel fonts in `fonts/`: RAGE (11 px cells: the list, titles,
buttons) and RAGE Tall (19 px: the options), built from the drawings in `fonts/src/` by
`fonts/build.py` (fontTools). The letters NeoRAGEx shows were copied from it; the rest
(accents, ñ, signs, the tall lowercase) were drawn in the same style.

## Third parties

- `nostalgist.js`: Nostalgist 0.22.0, MIT (`LICENSE-nostalgist.txt`).
- `core/fbneo_libretro.{js,wasm}`: FinalBurn Neo's libretro core, RetroArch 1.22.2
  Emscripten build from [retroarch-emscripten-build](https://github.com/arianrhodsandlot/retroarch-emscripten-build)
  (v1.22.2). FinalBurn Neo is free for non-commercial use; its license is in
  `LICENSE-fbneo.txt` and its source at https://github.com/libretro/FBNeo.
