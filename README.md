# Music Playlist Manager (C++ arrays)

INF 311 Data Structures: another application of arrays.

- `PlaylistManager.cpp`: the main file. Parallel arrays for titles, artists, lengths and music files, plus add / insert / remove / move / next / previous / repeat / find / shuffle, all in C++.
- `music/`: the songs that load when the page opens. Their lengths are read from the files automatically. To use your own songs, put them in this folder and edit the `MUSIC` list at the top of `app.js`.
- `images/background.png`: the page background.
- `playlist_manager.wasm`: PlaylistManager.cpp compiled to WebAssembly.
- `index.html`, `style.css`, `app.js`: the page that draws the interface and calls the C++ functions.

## Rebuild the .wasm

    clang --target=wasm32 -O2 -nostdlib -ffreestanding -fno-builtin -Wl,--no-entry -o playlist_manager.wasm PlaylistManager.cpp

(`zig c++ --target=wasm32-freestanding` with the same flags works too.)

## Run locally

Browsers will not load a .wasm from a file:// address, so use a small local server:

    python3 -m http.server 8000

then open http://localhost:8000.

## Deploy

Upload this folder as a static site (Vercel, Render static site, GitHub Pages). No build step is needed.
