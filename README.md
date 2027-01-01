# KageShelf

<p align="center"><img src="build/icons/256x256.png" width="112" alt="KageShelf application icon" /></p>

**A local-first desktop organizer for anime libraries prepared for Jellyfin.**

> **Release status:** `1.1.1` — latest stable release. Published packages are available through GitHub Releases.

KageShelf helps you turn a folder of downloaded episodes into a reviewable, Jellyfin-friendly library structure. It is built with Electron, React, and TypeScript for Windows and Linux. Media files stay on your computer: the app scans locally and only contacts AniList when you search for anime metadata.

## Features

- **Local library scanning** for supported video files and matching subtitle sidecars.
- **Episode detection for common release names**, such as `[Group] Title - 05 (1080p) [HASH]`, `Title S2 - 05`, `Title 2nd Season - 05`, `S01E05`, `1x05`, `13v2`, `E14`, `Ep17` and `Specials/Title OVA 01`. Creditless openings/endings, PVs and trailers are flagged instead of being guessed as episodes.
- **AniList metadata lookup** with explicit, manual association saved locally.
- **Episode corrections** for cases where automatic filename detection needs help, with a guided "next pending file" review flow.
- **Ignore files** that should not be organized (extras, samples, duplicates); they and their paired subtitles stay out of the plan.
- **Reviewable organization plans** with proposed paths and destination-conflict checks before any copy begins.
- **Verified copying** using SHA-256 checks, with the source files left untouched.
- **Execution history and recovery** including cancellation, resume, and guarded rollback of files the app can prove it created.
- **Desktop interface** built with React, Electron, TypeScript, and Lucide icons.

## Downloads

Download the latest release from the [GitHub Releases page](https://github.com/GuilhermeCanina/kageshelf/releases). Published packages are currently intended for **Windows x64** and **Linux x64**.

- **Windows Setup:** guided installer with Start Menu and Desktop shortcuts.
- **Windows Portable:** run without installing.
- **Linux AppImage:** single-file application package.

Windows binaries are not code-signed, so Windows SmartScreen or antivirus software may show a warning. On Linux systems without FUSE 2, an AppImage may need to be launched with `--appimage-extract-and-run`.

## Server version (Docker)

KageShelf can also run on a home server, such as ZimaOS, next to Jellyfin. You open it in the browser, choose the downloaded folder (with the original release names), and it organizes the series directly into the Jellyfin library on the server's disk, without copying anything over the network.

1. Copy [`docker-compose.yml`](docker-compose.yml) and change:
   - `KAGESHELF_PASSWORD`, the login password. With **Lembrar neste navegador** checked, a browser stays signed in for a year, across restarts and updates, until you click **Sair** or change the password;
   - `PUID` and `PGID`, the owner of the downloads (needed to move them out);
   - `KAGESHELF_ROOTS`, the folders the app may see;
   - `KAGESHELF_LIBRARY`, the Jellyfin TV library folder;
   - `KAGESHELF_MOVIE_LIBRARY`, the Jellyfin movie library folder, used when the AniList entry is a movie. A movie with more than one episode goes to the series library.

   If you choose one of the libraries as the destination, KageShelf creates the title's folder inside it, for example `Filmes/BLOOD-C The Last Dark (2012)`.
2. Start it with `docker compose up -d`, or import the file as a custom app in ZimaOS.
3. Open `http://SERVER-IP:8790` and sign in.

**Move or copy.** On the plan screen you choose between:
- **Mover** (default on the server): each file is checked by SHA-256 and then leaves the downloads folder. When downloads and library are on the same disk and in the same volume, the move is instant and uses no extra space.
- **Copiar**: the originals stay where they are.

Both are recorded in the history and can be reverted. Reverting a move puts the files back with their original names.

**Same volume.** Mount downloads and library through one volume, as the example does with `/DATA`. Two separate volumes look like different disks to Linux, and a move then becomes copy, verify and delete.

**Running without Docker.** Build the image yourself with `docker build -t kageshelf .`, or run the server directly with `npm run build:server && KAGESHELF_ROOTS=/your/folders npm run start:server`.

## 1.1.1 patch notes

- Clean the series name taken from release-style source folders (for example `Fool.Night.S01.1080p.NF.WEB-DL.DUAL.DDP5.1.H.264-VARYG` becomes `Fool Night`), so the destination follows Jellyfin's `Series Name (year)/Season 01/Series Name S01E01.mkv` layout and the AniList search starts from the real title. Season, resolution, source, codec, audio and group tags are dropped; a year in the name is kept for the folder.

## 1.1.0 release notes

- Rewrite filename episode detection: release blocks in brackets or parentheses are discarded first, version tags (`v2`) are ignored, and `E14`, `Ep17_`, `#08`, `1x05`, `S01.E05`, `Title - 16 - Episode Title`, `[05]` and season hints (`S2`, `Season 2`, `2nd Season`) are recognized.
- Fix files inside a generic `Specials/` folder being reported as ambiguous when the name carries its own marker (e.g. `OVA 01`), and ignore release-group tags such as `[SP-Subs]` when looking for special markers.
- Allow ignoring a file during review, so a single extra no longer blocks the approval of the whole plan.
- Read file metadata concurrently during scans.
- Make the AniList request limiter robust to timers that fire slightly early.
- Interface: keyboard navigation in the file list, "next pending file" during review, status filters, in-app confirmation dialogs, percentage progress bars, recognized-format reference in Settings and an error screen instead of a blank window. The version shown in the app now comes from `package.json`.
- Split the renderer into page and component modules.
- New dark interface: sidebar navigation, a series header with the AniList cover over a blurred backdrop and an identification progress bar, rounded file list with status pills and a side panel for corrections, AniList and the destination tree. The accent colour follows the cover colour of the associated AniList entry (now fetched together with the banner image).
- Update Electron to 45.6.1, Vite to 7.3.8 and Lucide to 1.88.0.
- Force the build-time `tar` dependency of electron-builder to 8.x, clearing the high-severity advisories that made the release workflow's `npm audit` fail.
- Move the release workflow to the Node 24 versions of its GitHub Actions.

## 1.0.1 patch notes

- Improve recovery and rollback when an interruption occurs between file publication and journal commit.
- Prevent execution of organization plans after their reviewed inputs become stale.
- Ignore outdated asynchronous analysis and metadata responses.
- Schedule concurrent AniList requests to respect the minimum start interval.
- Strengthen IPC frame validation and reduce GitHub Actions permissions to the minimum required.
- Prevent conflicting interface operations while an organization execution is active.

## Development

### Requirements

- Node.js 24 (see `.nvmrc`)
- npm

### Install and run

```bash
npm ci
npm run dev
```

### Quality checks

```bash
npm run typecheck
npm test
npm run build
npm audit --audit-level=high
```

Or run the first three checks together:

```bash
npm run validate
```

### Package locally

```bash
# Windows x64: NSIS installer + portable executable
npm run package:windows

# Linux x64: AppImage
npm run package:linux
```

Artifacts are written to `release/` and are intentionally excluded from Git. Windows packages should be built and smoke-tested on Windows; Linux packages should be tested on the target distribution.

## Safe operation

KageShelf starts with a read-only preview. Review the proposed organization plan and approve it explicitly before copying. Existing destination files are treated as conflicts; they are not silently overwritten. Keep a backup of important libraries and test with disposable folders before processing a large collection. Rollback is conservative and removes only files whose ownership and integrity can be verified.

The app keeps the legacy local application-data directory during the rename from Jellyfin Anime Supremo so existing associations, episode corrections, and execution history remain available. The installer retains the legacy application ID to support an in-place upgrade from the release candidate. The stable `1.0.0` release was published after CI and real-platform validation. The `1.0.1` patch focused on recovery, rollback, and application-state reliability. The `1.1.0` release adds the new episode detection, file exclusion and interface, and was published after its cross-platform CI validation passed. The `1.1.1` patch fixes series names taken from release-style folder names.

## License

KageShelf is distributed under the MIT License. Third-party notices are listed in [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).

## Em português

O KageShelf é um organizador desktop local de bibliotecas de anime para Jellyfin. Ele oferece prévia antes de copiar, associação manual com o AniList, correção de episódios, detecção de conflitos, cópia verificada por SHA-256 e histórico com retomada e reversão protegida. Os arquivos de mídia permanecem no computador.
