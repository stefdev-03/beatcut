# AGENTS.md — osu! Practice Map Maker

This is the guide for any coding agent working in this repository. Read it fully before you write code, and follow the build order in **Section 6**. If something here disagrees with the code, the code is newer: say so to the user, don't silently pick one.

---

## 1. What we are building

A **browser-only web app** that turns one hard part of an osu! beatmap into its own short practice map.

1. The player drops in an `.osz` file (a ZIP archive holding the song, images and one or more `.osu` difficulty files).
2. They pick an **osu!standard** difficulty and select a section on a timeline.
3. The app cuts the hit objects **and** the audio to that section, with a short lead-in.
4. They can tweak AR / CS / OD / HP.
5. They download a **new** `.osz` that imports into osu! without overwriting the original map.

**Users:** osu!standard players who want to drill hard sections.

**Hard constraints**
- **Angular with TypeScript is mandatory.** Do not introduce React, Vue, Svelte or plain JS files.
- **No backend.** No server, accounts, API keys or analytics. Every file is processed on the user's device.
- **osu!standard only** (`Mode: 0`). Ignore taiko, catch and mania difficulties when listing.
- The original `.osz` is never changed. Exports are always new files.

**Out of scope:** other game modes, storyboards, video, user accounts, cloud sync, uploading to osu! servers.

---

## 2. Tech stack (use exactly this)

| Concern | Use | Notes |
|---|---|---|
| Framework | **Angular (latest stable) + TypeScript, strict mode** | Standalone components only, no NgModules. |
| Routing | **Angular Router** | Routes: `/` (import), `/library`, `/map/:difficultyId` (editor). |
| State | **Angular signals + injectable services** | No NgRx, Akita or other state libraries. |
| Storage | **IndexedDB** | Behind one service. Stores raw `.osz` blobs plus parsed metadata. |
| `.osu` parsing/writing | **`osu-parsers`** (npm) | Use the string-based decode/encode APIs only; the path-based ones need Node's `fs`. |
| ZIP (`.osz`) | **`fflate`** | `unzip`/`zip` (async) or `unzipSync`/`zipSync` inside the worker. |
| Audio | **Web Audio API** | `decodeAudioData` to get PCM, then slice samples. |
| Heavy work | **Web Worker** | WAV encoding and `.osz` packaging run in a worker. |
| Timeline graph | **`<canvas>`** | Object-density graph and selection overlay. |
| Tests | **Vitest** | Required for all cutting and timing logic. |
| Hosting | **Netlify** | Static build with single-page-app fallback. |

**Do not add other runtime dependencies** without asking the user first. Small dev-only tooling (lint, formatting) is fine.

### Angular conventions
- Standalone components, `ChangeDetectionStrategy.OnPush`, `inject()` instead of constructor injection.
- Signal inputs/outputs: `input()`, `input.required()`, `output()`, `model()`. Use `computed()` for derived state, `effect()` only for side effects (e.g. redrawing the canvas).
- Built-in control flow: `@if`, `@for` (with `track`), `@switch`. Not `*ngIf` / `*ngFor`.
- Lazy-load each route with `loadComponent`.
- Keep components thin. All osu!/audio logic lives in plain TypeScript in `src/app/core/` with **no Angular imports**, so it can be unit-tested and used inside the worker.
- No `any`. Model `.osu` concepts with explicit types.

---

## 3. Project structure

```
src/
  app/
    app.config.ts            # providers, router
    app.routes.ts            # '', 'library', 'map/:difficultyId', '**' -> redirect ''
    core/                    # framework-free logic (pure functions, fully tested)
      osz/
        read-osz.ts          # unzip, find .osu files, filter Mode 0, collect assets
        write-osz.ts         # zip files into a new .osz (Uint8Array)
      beatmap/
        parse.ts             # thin wrapper around osu-parsers decode
        serialize.ts         # thin wrapper around osu-parsers encode
        timing.ts            # active timing point at t, beat length, SV, slider duration
        density.ts           # bucket hit objects into bins for the graph
      cut/
        cut-beatmap.ts       # THE core function: (beatmap, section, options) -> new beatmap
        expand-section.ts    # grow section so sliders/spinners stay whole
        carry-timing.ts      # carry active red + green points into the section
        shift-times.ts       # subtract audio start from every timestamp
      audio/
        slice-pcm.ts         # cut AudioBuffer channel data to [start, end] + fade
        encode-wav.ts        # Float32 PCM -> 16-bit PCM WAV bytes
      difficulty/
        apply-settings.ts    # set AR/CS/OD/HP with clamping
      time-format.ts         # ms <-> "mm:ss.mmm"
    data/
      library.store.ts       # IndexedDB wrapper (open, put, get, list, delete)
      library.service.ts     # signals: maps[], loading, error
    workers/
      export.worker.ts       # WAV encode + zip; receives transferable buffers
      export.client.ts       # typed promise wrapper around the worker
    features/
      import/                # route ''
        import-page.component.ts
        file-drop-zone.component.ts
      library/               # route '/library'
        library-page.component.ts
        map-library.component.ts
        difficulty-card.component.ts
      editor/                # route '/map/:difficultyId'
        editor-page.component.ts
        section-timeline.component.ts   # canvas
        section-inputs.component.ts     # keyboard-accessible start/end
        difficulty-settings.component.ts
        export-panel.component.ts
    shared/
      status-message.component.ts       # loading / empty / error
public/
  _redirects                 # "/*  /index.html  200"
  sample/                    # bundled sample map (provided by the user, see §9)
netlify.toml
```

The eight planned components from the proposal map to: **file drop zone, map library, difficulty card, section timeline, section inputs, difficulty settings, export panel, status message.** Build those; avoid adding many more.

---

## 4. Domain primer: the `.osu` details that matter

You must understand these to cut maps correctly. Check `osu-parsers`' own types for how each one is exposed, and read the official file-format docs (osu! wiki, "osu! (file format)") if unsure.

- **All times are milliseconds from the start of the audio file.**
- `[General]`: `AudioFilename`, `AudioLeadIn`, `PreviewTime`, `Mode`.
- `[Metadata]`: `Title`, `Artist`, `Creator`, `Version` (difficulty name), `BeatmapID`, `BeatmapSetID`, `Tags`.
- `[Difficulty]`: `HPDrainRate`, `CircleSize`, `OverallDifficulty`, `ApproachRate`, `SliderMultiplier`, `SliderTickRate`.
- `[Editor]`: `Bookmarks` (comma-separated times).
- `[Events]`: background image, **video** and **storyboard** lines, and **breaks** (`2,start,end`).
- `[TimingPoints]`: `time, beatLength, meter, sampleSet, sampleIndex, volume, uninherited, effects`
  - **Uninherited ("red")** points set tempo: `beatLength` = ms per beat.
  - **Inherited ("green")** points set slider speed: `beatLength` is negative; SV multiplier = `-100 / beatLength`.
  - A red point resets SV to 1.0, so a green point must come **at or after** its red point to take effect.
  - The first red point's timing also applies to everything before it.
- `[HitObjects]`: `x, y, time, type, hitSound, ...`
  - Type bits: 1 = circle, 2 = slider, 8 = spinner, 4 = new combo.
  - Spinner has an `endTime`.
  - **Slider duration** = `length / (SliderMultiplier * 100 * SV) * beatLength * slides`, using the red point and green point active at the slider's start.
- Other files in the `.osz`: background images, custom hitsound `.wav`/`.ogg` samples, maybe a video and a `.osb` storyboard.

---

## 5. The cutting algorithm (the hard part)

Write everything here as **pure functions** in `core/cut/` and test them before building UI around them.

**Input:** decoded beatmap, `section = { startMs, endMs }`, `options = { leadInMs, settings }`.
**Output:** a new beatmap object (never mutate the input) plus `audioStartMs` and `audioEndMs` for the audio cut.

Steps, in order:

1. **Expand the section so objects stay whole.**
   - If a slider or spinner starts before `startMs` and ends after it, move `startMs` back to that object's start.
   - If one starts before `endMs` and ends after it, move `endMs` forward to that object's end.
   - Repeat until stable.
2. **Choose the audio window.**
   `audioStartMs = max(0, startMs - leadInMs)`; `audioEndMs = min(songLength, endMs + tailMs)` (small tail, e.g. 1000 ms). Default `leadInMs` is about 2000 ms and the user can change it.
3. **Keep hit objects** with `startTime` in `[startMs, endMs]`. Set the **new-combo flag on the first kept object**.
4. **Carry over timing.**
   - Find the red point active at `startMs` (tempo `B`, meter, sample settings, kiai flag) and the green point active there (SV).
   - **Place the first red point on the original beat grid:** the first grid beat at or after `audioStartMs` is `T0 + ceil((audioStartMs - T0) / B) * B` (where `T0` is the active red point's time). Using bar lines (`B * meter`) keeps measures aligned too; prefer that if it lands before the first object.
   - Add a copy of the active green point at the **same time** as that red point, listed after it.
   - Keep every red/green point that falls inside `[audioStartMs, audioEndMs]`.
5. **Shift every timestamp** by `-audioStartMs`: hit object times, spinner end times, timing points, breaks, `PreviewTime`, bookmarks.
6. **Clean up events.**
   - Keep breaks that sit fully inside the window, shifted; drop the rest.
   - **Remove storyboard and video** entirely. Keep the background image.
   - `PreviewTime`: shifted value if it lands inside the window, else `0`.
   - Drop bookmarks outside the window.
7. **Rewrite metadata so it can't overwrite the original.**
   - `Version` → `"<original version> [Practice mm:ss–mm:ss]"`.
   - `BeatmapID = 0`, `BeatmapSetID = -1`.
   - Append `practice` to `Tags`.
   - `AudioFilename` → the new WAV name (e.g. `practice.wav`).
8. **Apply difficulty settings** (AR/CS/OD/HP, range 0–10, step 0.1, clamped).

**Audio cut** (`core/audio/`):
- Decode the original audio with `decodeAudioData` **on the main thread** (it is not reliably available inside workers).
- Convert `audioStartMs/audioEndMs` to sample indices with the buffer's real `sampleRate`.
- Slice each channel, apply a short fade-in/out (about 10 ms) to avoid clicks.
- Transfer the `Float32Array`s to the worker, which encodes a 16-bit PCM WAV.
- **Export WAV first** (the proposal's choice): it avoids compressed-format encoder delay. MP3 decoding can still add a small offset depending on the browser, so offer a small **global offset** setting (± ms, default 0) applied to `audioStartMs`, and test the result in-game.

**Packaging the new `.osz`** (in the worker):
- Include: the new `.osu`, `practice.wav`, the background image, custom hitsound sample files.
- Exclude: the original audio, video files, `.osb` files, other difficulties' `.osu` files.
- Filename: `"<Artist> - <Title> (Practice mm-ss to mm-ss).osz"`, sanitized for file systems.

### Required tests (Vitest), before any UI uses this logic
Compare known inputs against expected timestamps:
- Constant tempo map: objects, breaks, preview and bookmarks shifted correctly.
- Section starting mid-slider and ending mid-spinner gets expanded.
- Tempo change long before the cut is carried over; first red point lands on the original grid.
- SV change before the cut is carried over and placed at/after the red point.
- Several tempo changes inside the section are kept and shifted.
- First kept object has the new-combo bit.
- Storyboard/video removed, background kept.
- Metadata rewritten (`Version`, IDs, `AudioFilename`).
- Settings clamped to 0–10.
- `osu-parsers` round trip: decode → encode → decode gives equal hit objects and timing points (catches lossy serialization early).
- WAV encoder: header fields correct, sample count matches the slice length.
- `time-format`: `ms ↔ mm:ss.mmm` both ways.

Build small fixtures as `.osu` text strings in the test files. Don't commit copyrighted maps.

---

## 6. Build order (step by step)

Work through these milestones in order. Finish each one, including its checks, before moving on. Commit after each milestone.

### Step 1 — Scaffold
- `ng new` with routing, SCSS, strict mode, standalone. Remove placeholder content.
- Set up Vitest (recent Angular versions use it as the default `ng test` runner; otherwise configure it directly for the `core/` folder).
- Add `osu-parsers` and `fflate`.
- Create the three routes with empty lazy-loaded page components and a `**` redirect.
- Add `public/_redirects` and `netlify.toml`.
- **Done when:** `ng build` and `ng test` pass and all three routes render.

### Step 2 — Core parsing
- `read-osz.ts`: unzip, list `.osu` files, decode each, keep `Mode 0`, return metadata (title, artist, creator, version, object count, length, background filename) plus the raw file map.
- `timing.ts`: active red/green point at time `t`, slider duration, object end time. Compute slider end times yourself unless you have confirmed the library provides them correctly.
- `density.ts`: object counts per bin.
- **Done when:** unit tests pass for these, including the round-trip test.

### Step 3 — Cutting logic (the hard part, prototype first)
- Implement Section 5 for a **constant-tempo** map first. Test it.
- Then add changing tempo and slider speed. Test again.
- **Done when:** all Section 5 tests pass. Ask the user to check a constant-tempo export in osu! before going further if possible.

### Step 4 — Audio + export worker
- `slice-pcm.ts`, `encode-wav.ts`, `write-osz.ts`, `export.worker.ts`, `export.client.ts`.
- Post messages with transferable `ArrayBuffer`s; report progress and errors back.
- **Done when:** a hard-coded test flow produces a downloadable `.osz` from a sample map.

### Step 5 — Import screen and library
- `file-drop-zone`: drag and drop **and** a file picker button. On mobile, drag and drop doesn't exist, so the picker must work alone. Some mobile browsers grey out custom extensions with `accept=".osz"`, so validate the file by contents (ZIP containing `.osu`) rather than trusting `accept`.
- `library.store.ts`: IndexedDB database with a `maps` store (`id`, raw `.osz` blob, metadata, import date). Generate IDs with `crypto.randomUUID()`. Each difficulty gets its own `difficultyId` for the editor route.
- `map-library` + `difficulty-card`: list sets and their osu!standard difficulties; delete a set; open a difficulty in the editor.
- **Done when:** imported maps survive a page refresh, and invalid files show a clear error.

### Step 6 — Editor screen
- Load the difficulty by `:difficultyId`; show "not found" if missing (deep links must work after refresh).
- `section-timeline` (canvas): density graph across the song, draggable selection handles, click to set start, high-DPI aware (`devicePixelRatio`), redraws on resize.
- `section-inputs`: start/end text inputs in `mm:ss.mmm`, plus lead-in. Fully keyboard usable, labelled, validated (start < end, inside song length). Timeline and inputs share one signal so they always agree. Show the expanded section if objects forced it wider.
- `difficulty-settings`: AR/CS/OD/HP sliders + number inputs, 0–10, step 0.1, reset to original.
- `export-panel`: summary (section, object count, duration), Export button, progress, download link via `URL.createObjectURL` (revoke afterwards).
- **Done when:** a full import → select → export flow works end to end.

### Step 7 — States, layout, accessibility
- `status-message` for **loading, empty and error** states on every screen (empty library, no osu!standard difficulties, decode failure, unsupported audio, export failure).
- Responsive layout for desktop and mobile; timeline usable by touch.
- Visible focus styles, labels on all inputs, `aria-live` for status messages, sufficient contrast.
- **Done when:** every screen has been checked at a phone width and a desktop width.

### Step 8 — Sample map and deploy
- Wire a "Try the sample map" button to the bundled sample in `public/sample/`.
- Deploy to Netlify; confirm deep links like `/map/<id>` load directly.

### Step 9 — Nice to have (only after all must-haves work)
In this order, each one optional:
1. Audio preview of the selected section (Web Audio playback with lead-in).
2. Visual preview of objects on a canvas (circles/sliders at playfield positions over time).
3. Export several practice sections at once.
4. Playback rate change (resample audio and scale all timestamps and beat lengths).

---

## 7. Must-have feature checklist

- [ ] Import `.osz` by drag and drop or file picker; list its osu!standard difficulties.
- [ ] Keep imported maps in a local library (IndexedDB).
- [ ] Select a section on a timeline with object density, plus keyboard-accessible start/end inputs.
- [ ] Cut hit objects and audio to the section, with a short lead-in.
- [ ] Carry over tempo and slider speed at the cut so the map stays in sync.
- [ ] Adjust AR, CS, OD, HP.
- [ ] Export a new `.osz` that imports into osu! without overwriting the original.
- [ ] Clear loading, empty and error states on desktop and mobile.

---

## 8. Commands

```bash
npm install
npm start          # ng serve
npm test           # Vitest
npm run build      # production build
```

Before calling any task done: `npm test` and `npm run build` must both pass with no TypeScript errors.

**netlify.toml** (adjust the output folder to the real project name):
```toml
[build]
  command = "npm run build"
  publish = "dist/<project-name>/browser"
```
**public/_redirects**
```
/*  /index.html  200
```

---

## 9. Rules for the agent

- Keep all osu!/audio logic in `core/` as pure, tested functions. Components call services; services call `core/`.
- Never mutate parsed beatmaps in place; return new objects.
- Never block the UI: decode on the main thread is fine, but WAV encoding and zipping go in the worker.
- Free memory: revoke object URLs, don't keep decoded `AudioBuffer`s around after export.
- If the `osu-parsers` API differs from what this guide assumes, follow the library's actual types and note the difference for the user.
- Keep the UI simple. Prefer finishing must-haves well over adding extra features.
- When a sync problem can only be confirmed in the game, say so plainly and ask the user to test the exported file in osu!.
