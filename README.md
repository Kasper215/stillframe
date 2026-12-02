# Stillframe

Stillframe is a Windows desktop anime library built with Tauri 2, React, TypeScript, Rust, and SQLite.

## Run locally

```powershell
npm install
npm run tauri dev
```

To create a production build:

```powershell
npm run tauri build
```

The Windows Rust toolchain and Visual Studio C++ Build Tools are required for Tauri.

## Current features

- Russian dark interface with home, catalog, library, and title pages.
- Live search, latest releases, title details, episodes, and HLS sources from AniLiberty API v1.
- Episode constellation and list views on the title page.
- Local SQLite library with statuses, watched episodes, playback positions, and JSON backup/restore commands.
- Saved title details cached in the WebView so library pages and manual episode marks remain available offline.
- HLS playback through hls.js.

## Shared contracts and boundaries

- `src/contracts.ts` defines the frontend catalog, library, and playback contract.
- `src/features/catalog/` implements that contract through Tauri commands.
- `src/features/library/` exposes SQLite library commands to the UI.
- `src/features/player/` owns playback, progress updates, and completion handling.
- `src-tauri/src/catalog/` maps AniLiberty API responses into app types.
- `src-tauri/src/library/` owns SQLite schema and backup import/export.

SQLite is stored in Tauri's app data directory as `library.sqlite` (on Windows: `%APPDATA%\com.stillframe.app\library.sqlite`).
