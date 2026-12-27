# Devlog

## 2026-11-27

- Sent the project proposal: Beatcut, a browser-only Angular app that turns one
  hard section of an osu! beatmap into its own short practice map. Drop in an
  `.osz`, pick an osu!standard difficulty, select a section on a timeline,
  tweak AR/CS/OD/HP and download a new `.osz` that imports into osu! without
  overwriting the original map. No backend: every file is processed on the
  user's device.

## 2026-11-29

- Proposal accepted.

## 2026-12-12

- Created the Angular project with Angular CLI 22.3 (Node 24, npm 11): project
  `beatcut`, SCSS, routing, no SSR, standalone components. Strict mode is on in
  `tsconfig.json` together with `strictTemplates`. Vitest is Angular 22's
  default `ng test` runner, so it needed no extra setup.
- I used AI (Claude Code) for the scaffolding, with my instructions in
  `AGENTS.md`.
- Removed the generated welcome page and the placeholder test; `App` is now a
  minimal `OnPush` shell.
- Added `osu-parsers` 4.1.7 (read/write `.osu`) and `fflate` 0.8.4 (zip/unzip
  `.osz`). `osu-classes` 3.1.0 is a peer dependency of `osu-parsers`; npm
  installed it automatically, but I added it to `package.json` explicitly since
  my own code imports its types (`Beatmap`, `HitObject`, `TimingPoint`).
- Routes: `/` (import), `/library`, `/map/:difficultyId` (editor), and `**`
  redirecting to `/`. Each page is lazy-loaded with `loadComponent` and sets a
  tab title. The editor gets `difficultyId` as a signal input through
  `withComponentInputBinding()`. Small top nav (Import, Library) with an
  active-link style.
- Hosting config for Netlify: `netlify.toml` (publish `dist/beatcut/browser`,
  Node 24) and `public/_redirects` so deep links like `/map/<id>` load the app
  instead of a 404.
- 5 tests (shell renders, each route shows its page, unknown paths redirect).
  Main bundle ~224 kB (~60 kB transferred).
- Quick check that `osu-parsers` works the way I planned: the string-based
  `decodeFromString` / `encodeToString` exist and the browser build doesn't
  need Node's `fs`; slider end times come out right (a test slider ended at
  3750 ms, matching the formula). One surprise: the encoder adds an extra green
  (SV ×1.0) timing point at every red point, so the round-trip test has to
  account for it.

## 2026-12-13

- Core parsing, all framework-free in `src/app/core/`:
  - `read-osz.ts`: `readOsz(bytes)` unzips, decodes every `.osu`, keeps only
    `Mode: 0`, and returns a summary per difficulty (title, artist, creator,
    version, object count, length, audio and background paths). Non-standard
    and unreadable `.osu` files go into a `skipped` list instead of failing the
    whole set. Errors are an `OszReadError` with a code (`not-a-zip`,
    `no-osu-files`, `no-standard-difficulties`). File lookup is
    case-insensitive and accepts backslash paths.
  - `parse.ts` / `serialize.ts`: thin wrappers around the string APIs. Parsing
    rejects text without the `osu file format` header and handles a BOM and
    Windows line endings.
  - `timing.ts`: active red/green point at a time, SV, beat length, slider
    duration, object end times.
  - `density.ts`: object counts per bin for the timeline graph.
  - `time-format.ts` (pulled forward): ms ↔ `mm:ss.mmm`.
- What I learned about `osu-parsers` / `osu-classes`:
  - The timing model is different from the raw file. A red line becomes a
    `TimingPoint`, a green line a `DifficultyPoint` (SV), and kiai and sample
    settings are separate `EffectPoint` / `SamplePoint` lists. My timing code
    works on those lists.
  - Bug in the library: the timing point encoder keeps the "last SV / kiai /
    sample" in static fields that are never reset. Encoding a map with SV ×0.5
    and then a constant-SV map wrote the second one at SV ×0.5. I now write
    `[TimingPoints]` myself, which also gets rid of the extra SV ×1 lines.
  - The encoder writes an empty `Bookmarks:` line, which reads back as a
    bookmark at 0. Dropped it.
  - The encoder loses some hit object sample settings (custom sample index,
    slider edge addition sets, and it writes slider default samples as explicit
    Normal/100). Timing is fine, but custom hitsounds could sound wrong.
    Fixed later the same day.
  - I used AI to help me work around these library bugs.
- 55 tests, written with AI help, including the decode → encode → decode round
  trip for a constant-tempo fixture and one with tempo and SV changes. Fixtures
  are small made-up `.osu` strings in the tests, no real maps.
- Cutting logic (`core/cut/`), the hard part. `cutBeatmap(source, section,
  options)`:
  1. Expand the section until no slider or spinner is cut in half.
  2. Keep objects that start inside it (error if there are none).
  3. Audio window: `start − leadIn` to `end + tail`, clamped to the song.
  4. Carry timing: the red point active at the first object is copied onto its
     own beat grid (first bar line after the audio start, else the first beat,
     else the last beat before it when the lead-in is shorter than a beat),
     rounded to whole ms and never after the first object. The full state is
     written there: red point, SV (green listed after the red), kiai and
     samples. Every later change up to the audio end is copied.
  5. Shift every time by `−audioStart`.
  6. Keep breaks inside the section, remove storyboard and video, keep the
     background, shift the preview time (or 0) and bookmarks.
  7. Rewrite metadata so it can't overwrite the original: `Version` →
     `"<version> [Practice mm:ss–mm:ss]"`, `BeatmapID 0`, `BeatmapSetID −1`,
     `practice` tag, `AudioFilename: practice.wav`.
  8. AR/CS/OD/HP clamped to 0–10, step 0.1.
  The source map is never changed (tested).
- Hitsound fix, also done with AI help: instead of going through the encoder,
  `hit-object-lines.ts` reads the original `[HitObjects]` lines and matches each one to its decoded
  object by time, type and position. Cutting only rewrites the time, the
  new-combo bit on the first object and the spinner end; everything else is
  copied byte for byte. This also handles lines the library silently drops
  (found in some osu!team "Aspire" maps with huge coordinates and `0,0,0,0,0`).
- Bugs found by running the cutter on real maps, which I fixed with AI help:
  - At 180 BPM (`333.333333333333` ms per beat) a beat can land at `x.99999`.
    The first red point then ended up 1 ms after the first object, which lost
    its slider speed. Fixed and tested.
  - Difficulty values are 32-bit floats in `osu-parsers` (CS 3.3 →
    `3.299999952316284`), so I write clean values.
  - The encoder keeps the source file's format version. Exports are now
    always v14, and v4-and-older maps get osu!'s 24 ms early-format offset
    added so they stay in sync.
- Real-map check: a local script ran the cutter on every osu!standard
  difficulty in my osu! Songs folder: 183 difficulties, 1092 cuts (3 sections ×
  2 lead-ins each). All of them matched their original lines and every kept
  object's start and end equals the original minus the audio start. Before the
  fixes above: 9 unmatched maps and 8 out-of-sync cuts.
- First in-game test: cut a section of *Tose Proeski - Ako me poglednes vo oci
  [Take's Hard]* (01:38.658–03:23.478) with the script and played it in osu!.
- 111 tests.

## 2026-12-14

- Audio and export:
  - `slice-pcm.ts`: copies `[start, end)` of each channel using the buffer's
    real sample rate, pads with silence outside the song (so a negative offset
    still keeps sync) and adds a 10 ms linear fade in/out against clicks.
  - `encode-wav.ts`: 16-bit little-endian PCM WAV with a 44-byte header.
  - `decode-audio.ts`: `decodeAudioData` on the main thread, via an
    `OfflineAudioContext` at 44.1 kHz. Browsers resample to the context's rate
    anyway, so a fixed rate keeps exports predictable and ~9% smaller than
    48 kHz.
  - `write-osz.ts`: picks the assets (new `.osu`, `practice.wav`, background,
    hitsound files by osu!'s naming plus custom per-object samples from the
    kept lines; never the song, video, `.osb` or other difficulties), builds
    the file names and zips everything. `.osz` name: `Artist - Title (Practice
    mm-ss to mm-ss).osz`.
  - `export.worker.ts` + `export.client.ts`: WAV encoding and zipping run in a
    Web Worker; the sliced audio is sent as transferable buffers, and the worker
    reports progress and errors. Falls back to the main thread when `Worker` is
    missing (tests).
- Slicing stays on the main thread because it's just a copy, and those copies
  are what get transferred, so the decoded song stays usable for another
  export.
- Global audio offset (± ms, default 0): positive values cut the audio later
  in the song. UI comes with the editor.
- A temporary test flow on the Import page (pick a file, difficulty, times,
  export) produced a 4.2 MB `.osz` for the Tose Proeski map in ~0.6 s, with the
  `.osu`, a 22.3 s `practice.wav` and the background.
- 135 tests.

## 2026-12-15

- Import screen and library:
  - `file-drop-zone`: drag and drop and a "Choose files" button that works on
    its own on mobile, several files at once. Files are checked by content (ZIP
    magic bytes, then `readOsz`), not by extension. There's no `accept`
    attribute at all, since some mobile browsers grey out `.osz`.
  - IndexedDB (`beatcut` v1) with two stores: `maps` (metadata, with a
    multi-entry `byDifficulty` index for the editor route and `bySha256` for
    duplicates) and `archives` (the raw `.osz` blob). Keeping the blobs in their
    own store means listing the library never loads an archive. Put and delete
    touch both stores in one transaction.
  - Importing the same file twice says "already in your library" instead of
    storing it again.
  - The storage is behind an injection token, so the service is tested with an
    in-memory store (jsdom has no IndexedDB).
  - `status-message` for loading and error states, pulled forward.
  - The editor looks up the difficulty by `:difficultyId`, so deep links work
    after a refresh, and shows "Difficulty not found" otherwise.
- Checked in the browser: a mania-only set and a text file give two clear
  errors; *killy killy JOKER* (7 difficulties) imports and survives a reload;
  deleting empties both stores.
- Design: dark theme with CSS variables, Raleway self-hosted through
  `@fontsource-variable/raleway` (no third-party font requests), a pink
  "Choose files" button with a static osu!-style triangle pattern, and a
  "not affiliated with ppy Pty Ltd" disclaimer. Some of these changes were made
  due to the initial default look from the AI being very boring and bland.
- Editor screen, the full import → select → export flow:
  - `plan-section.ts`: the first three steps of a cut (expand, keep objects,
    audio window) without building the map, cheap enough to run on every drag
    frame. `cutBeatmap` now uses it too, so the preview and the export can't
    disagree.
  - `section-timeline`: canvas density graph with draggable handles, drag to
    move, drag to draw a new section, click to set the start. High-DPI aware,
    redraws on resize, touch through pointer events.
  - `section-inputs`: Start/End as `mm:ss.mmm` plus lead-in. They commit on
    Enter or blur so half-typed times don't move the timeline; Arrow Up/Down
    nudges by 100 ms (Shift 1 s). They share one signal with the timeline and
    show when objects widened the section.
  - `difficulty-settings`: AR/CS/OD/HP sliders and number fields with a
    "was …" note and a reset.
  - `export-panel`: summary, Export button, progress, download link (the
    object URL is revoked on the next export or when leaving the page), and the
    global audio offset (−500 to +500 ms, saved in `localStorage`).
- The default selection is the densest 20 s of the map. The song is decoded
  only at export and dropped afterwards.
- Tested with *Harumachi Clover [Insane]*: a 3.4 MB `.osz` in ~1 s with
  `Version: Insane [Practice 00:13–00:26]`, AR 9.5, IDs 0 / −1, and the first
  object at 2172 ms (13.172 s − 11.000 s lead-in start).
- 172 tests.
- Library redesign: replaced the boxed difficulty cards with a ring picker
  (title in a centre circle, difficulties around it as coloured circles,
  native radio buttons for keyboard use) and a Continue button. Also a white
  waveform logo, a darker neutral theme, the brand spelled "beat!cut", and
  import feedback shown by the drop-zone icon itself (pulses while reading,
  green on success, red on error) with one short line under it instead of big
  message boxes.

## 2026-12-16

- Accessibility covers keyboard use only. I left out the full screen-reader and
  contrast review from the original plan, since osu! itself depends on sight.
- Keyboard support:
  - The timeline is focusable. Left/Right moves the section by 1 s, Shift by
    5 s, Home/End jump to the start/end of the map.
  - After each route change, focus moves to `<main>`, so the next Tab starts at
    the page content.
- Library: the ring was replaced by a difficulty drop-down. It's a custom
  select-only combobox, because a native `<select>` can't limit the open list
  to 4 rows (arrows, Home/End, Enter/Space, Escape, Tab, closes on outside
  click). It opens upwards when there's no room below. This went through a
  couple of changes because some of the initial looks had blank spots and the
  text wasn't evenly distributed in the display, which was partly the AI's fault.
- Header brand in Clash Display Bold. The ITF license doesn't allow sharing the
  font through a public repo, so the file is git-ignored and
  `scripts/fetch-font.mts` downloads it from Fontshare in `prestart` /
  `prebuild`. If that fails it only warns and the header falls back to
  Raleway.
- Star ratings with a new dependency, `osu-standard-stable` 5.0.1. Each
  difficulty gets a ring-and-dot circle in osu!'s difficulty colour spectrum,
  and difficulties are sorted by stars. Sets imported earlier are backfilled
  once after the library loads. The values may differ slightly from what
  osu! shows today.
- Checked the star ratings in the browser with *Flamewall* (2.36 / 3.52 /
  5.33 / 7.59 / 10.21★) and *new beginnings* (1.15★), and checked the backfill
  by removing the field from stored entries and reloading.
- Background thumbnails: on import, the set's background is scaled to max
  1280 px and stored as a JPEG blob (~30–160 kB) using `createImageBitmap` +
  `OffscreenCanvas`. Each library card shows it behind the content at 40%
  opacity. Object URLs are revoked when a set leaves the list. This was also
  tested with a couple of looks. First tested with 70% opacity and grey text, but
  some of the text and background blended and didn't look good, which is why I went
  with white text and 40% opacity. The grey text was an AI default, which I had to
  fix manually.
- New logo: the waveform traced into a single SVG path with a diagonal cut,
  also used as the drop-zone mask.
- Cleanup pass for unused code: removed the unused `@angular/forms`
  dependency, a few never-read fields and options, unused CSS variables and
  rules, and merged the three copies of the triangle button into one global
  class. `tsc --noUnusedLocals --noUnusedParameters` passes. Checked in the
  browser afterwards with a test map made from the fixtures: an export through
  the worker still works, and there are no console errors.
- Readability pass: grey text on the editor, import and library pages is now
  white, with key values and key names in bold.
- "Delete set" now deletes in one click (no confirmation step).
- New empty library state with an "Import maps" button, and a purple
  circle-pattern style for "Import more".
- Editor header shows the star rating (in gold) and the set's background, like
  the library cards. This is to give it more style and cool looks.
- Several practice sections in one export (up to 5). Each section becomes its
  own difficulty with its own slice of the song (`practice-1.wav`,
  `practice-2.wav`, …) and its own AR/CS/OD/HP. Changed settings go into the
  difficulty name (e.g. `[Practice 00:13–00:26 AR10 OD9]`), so two
  difficulties of the same range can be told apart. The other sections are
  drawn faintly on the timeline and can be clicked to edit them; numbered round
  buttons switch between them. Currently limited to 5, but there are plans for
  expanding this to more in the future.
- Tests for multiple sections: several cuts packed into
  one `.osz`, each with its own audio file; adding up to 5 sections and removing them; every section
  planned; settings kept separate per section; and changed settings in the
  name, so two sections with the same range stay apart.
- 187 tests.

## 2026-12-17

- Speed (playback rate) per section, 0.1x to 2x, with BPM, length, AR and OD
  shown before > after. How a rate-changed map is written
  (`core/difficulty/rate.ts`), based on how osu-trainer does it:
  - Every time becomes `(t − audioStart) / rate`, rounded to whole ms. Red
    point beat lengths are divided by the rate; SV stays the same, so sliders
    speed up with the beat.
  - AR: the approach time is divided by the rate and turned back into an AR.
    OD: the 300 hit window is divided by the rate. Both are clamped to 0–10
    (e.g. AR 9 at 1.5x = 10.33, written as 10). CS and HP don't change.
  - Lead-in, tail and the audio offset stay the length the player typed.
- Audio is time-stretched with a pitch-preserving WSOLA (40 ms Hann frames,
  each moved up to ±10 ms to the best-matching spot), like DT/HT. It runs in
  the export worker. No new dependencies.
- Checked with a generated click-track set: at 1.5x a 23.5 s window became a
  15.67 s WAV in ~0.4 s, and every note was within 3–10 ms of its click, with no
  drift. At 0.1x the start of a hit gets smeared (up to ~80 ms).
- Lock buttons for settings and speed: while locked, a change applies to every
  section and new sections copy it.
- Made the speed and export panels more compact. This was because the AI kept leaving
  unused blank spaces, which is why I had to shorten them.
- Deployed the app. Before deploying, a fresh clone of `main` built cleanly
  with `npm ci` + `npm run build`, including the font download. Checked the
  live site afterwards: the font loads; `/map/does-not-exist` loaded directly
  shows "Difficulty not found"; and a generated test set (24 circles and a 15 s
  click-track WAV) imported and opened in the editor. Its `/map/<id>` page
  reloaded fine, and the export ran through the worker and gave a 30.5 kB
  `.osz`, with no console errors.
- Replaced Netlify hosting with Cloudflare Workers: `wrangler.jsonc`
  serves the built app as static assets with
  `not_found_handling: "single-page-application"`, so `/map/<id>` links load
  directly, and `.node-version` = 24 so the build can run the font script.
  Every push to `main` deploys.
- I skipped the "Try the sample map" button. Users bring their own maps: people
  wouldn't be using this website if they weren't osu! players.
- 212 tests.

## 2026-12-19

- Music preview in the editor: play/pause, position slider, an "Include
  lead-in" checkbox and volume. The numbered buttons pick which section to
  preview, the same selection as the Section panel. The slider is yellow
  during the lead-in and white during the section, and playback stops at the
  end of the section.
- The clip is cut exactly like the export (expanded section, audio offset and
  the section's speed; `core/audio/preview-clip.ts`). Speed changes run in a
  separate `stretch.worker.ts`.
- Only the clip is kept in memory, so changing the section or speed stops
  playback and the next play decodes the song again.
- Checked the preview in the browser with a generated click-track set.
- 221 tests.
- Imported exported practice `.osz` files into osu! and played them: the
  notes and the cut audio stay in sync.

## 2026-12-21

- Added the "How it was made" section to the README, which covers how I used AI,
  and added this DEVLOG to the repo. The professor's feedback had asked for both.
  There was no separate change request for this project.

## 2026-12-26

- Throughout the project I gave the AI instructions for scaffolding, tests,
  styling and debugging.
- Committed `AGENTS.md`. It is the original plan, so some details changed since.
- README: maps are stored in IndexedDB, not "local storage", so I corrected
  that.
- The lock buttons for settings and speed were two copies of the same code. They are now one `lock-button` component with its own tests.
- 223 tests.
- since its the holiday season, I got inspired to add a "snowfall" effect on the website. Many websites have a feature like this, so I wanted to implement something similar
- Object preview in the Preview panel: the notes of the section are drawn on a
  playfield above the music controls, like in the osu! editor. It shows circles
  with approach circles and combo numbers, sliders with a ball and reverse
  arrows, stacked notes and spinners.
- After trying it I had the look changed: stronger colors, no box around the
  playfield and no outline on the numbers. Combo colors keep their hue but are
  made more vivid, and grey combos get one of the default osu! colors instead.
- Hitsounds in the preview. They play on circles, slider starts, turns and ends,
  and spinner ends, at the volume set in the map.
- Music and hitsounds have separate volume icons. Hovering over one opens a
  vertical slider with the percentage. Both start at 50%.
- The play and volume buttons are now plain icons with a highlight that grows in
  on hover.
- Recalculating the preview for a 20 s section of a generated 2,500-object map
  takes about 8 ms, and about 50 ms when the whole map is selected.
- Tested in the browser with a generated map and a real one, at desktop and
  phone width.
- Added the preview to the README with two new screenshots, and retook the
  desktop and phone editor screenshots so they show it.
- 240 tests.
- Added a looping background video (`public/video/videoloopbackground.mp4`) on
  the Import page at 30% opacity behind the snowfall and page content, hidden
  when reduced motion is preferred.
- Compressed the background video from 25.3 MiB (HEVC) down to 5.83 MiB (H.264
  `avc1`, `yuv420p`, CRF 24, `+faststart`, audio stripped) while keeping
  1440×1080 at 60 fps, so it stays well under Cloudflare Workers' 25 MiB
  per-asset limit and plays across all browsers.
- Changed the file drop-zone outline from a dashed grey border to a solid pink
  border (`#c4246b`) matching the "Choose files" button.
- Clarified in the README that the editor preview reflects edited stats (CS,
  AR, speed and lead-in) live before exporting.

## 2026-12-27

- Updated the file drop zone to a frosted-glass style (translucent dark fill
  with `backdrop-filter: blur(14px) saturate(1.2)`, rounder corners and a soft
  shadow) so it blends into the background video instead of looking like a flat
  opaque box.
- Redesigned the top header across all pages into a floating pill matching the
  width and frosted-glass style of the drop zone, with pill-shaped nav links
  and a solid pink (`#c4246b`) active tab state (removed an initial glow effect
  the AI added that didn't look good).
- Increased the translucent pink border on both the header pill and the drop
  zone to `2.5px`.
- Fixed a library card alignment bug where sets with skipped non-standard
  difficulties (or warnings) widened the right-hand metadata column and shifted
  its text and buttons left compared to other cards; gave the column a fixed
  width (`12rem`) and consistent metadata grid tracks so every card lines up.
- Adjusted the header bar and nav link corners from pill-shaped (`9999px`) to
  match the drop zone (`12px`) and its button (`10px`).
- Added a lazy-loaded FAQ page (`/faq`) next to Library in the top navigation
  bar with 11 expandable accordion Q&As based on the README. Styled with the
  frosted-glass + pink-bordered container, `#121212` rounded cards with circular
  `+` / `×` toggle buttons, plain white text with bold key terms, the looping
  background video, and an `sr-only` heading matching the other pages.
- Fixed a header overflow bug on narrow screens (`<= 560px`) where adding the
  third nav link caused items to clip outside the header bar. Replaced the
  inline links at narrow widths with a burger menu button that opens a compact,
  right-aligned floating dropdown (closes on link click, navigation, outside
  click or `Escape`).
- Retook the outdated README screenshots (`02-imported.png`,
  `03-library-difficulties.png`, `04-editor.png`, `11-mobile-library.png`) to
  reflect the redesigned header, drop zone, background video, snowfall and
  library card alignment fix, and added a note in the README pointing readers to
  the FAQ page for questions.
- Added unit tests for the FAQ accordion, `/faq` route and mobile burger menu
  toggle (244 tests).
- Removed the 5-difficulty cap (`MAX_SECTIONS`) so users can create and export
  unlimited practice difficulties in a single `.osz`, replacing the hard limit
  with a non-blocking warning in the Export panel when the estimated export
  exceeds 100 MB.
- Added `duplicateSection()` (inserts a copy of the active difficulty's range,
  settings and speed right after it), memoized per-section plans with a
  `WeakMap` to keep timeline dragging smooth at high difficulty counts, and
  added a timestamp lock button in the Section panel header (separated by a `|`
  divider, toggling between unlocked and locked padlock icons) so all
  difficulties can share the same timestamps.
- Updated the export pipeline (`write-osz.ts`, `export.client.ts`,
  `export.worker.ts`) to deduplicate audio clips by
  `(audioStartMs, audioEndMs, rate, offsetMs)`, stream entries into the archive
  with `fflate`'s `Zip` + `ZipPassThrough` for `.wav` files (encoding one clip
  at a time and releasing PCM buffers immediately), report per-clip progress
  (`Encoding WAV (3 / 12)…`), disambiguate colliding `.osu` versions/filenames,
  and use a compact `(Practice - N difficulties).osz` filename for 3+
  difficulties or long titles.
- Switched `SectionTimelineComponent` to individual active-section editing
  (no overlapping inactive bands or click interception) and replaced the row of
  numbered section buttons with a compact `SectionSwitcherComponent`
  (`<`, `5 / 8` dropdown listing `1: mm:ss–mm:ss` with rate/stat badges, `>`,
  `+`, duplicate, `-`) plus a synced `< 5 / 8 >` stepper in the Preview panel
  header and `All N` labels on locked Difficulty settings / Speed buttons.
- Repositioned `Reset to original` (Difficulty settings) and `Reset to 1x`
  (Speed) into compact pill buttons in their panel headers next to the lock
  buttons.
- Fixed several UI bugs found during local testing: removed the horizontal
  scrollbar and extra empty gray space inside the section switcher dropdown,
  kept the multi-difficulty export button label concise
  (`Export practice maps`), and switched the Export panel summary to fixed
  desktop CSS grid tracks so changing stats or speed no longer shifts the
  Export button or wraps `Download .osz` onto a second row.
- Added unit tests with AI assistance for safe `.osz` naming, `.osu` collision
  disambiguation, audio deduplication, 12+ sections, duplicating, timestamp
  locking, and the section switcher (259 tests).
- Fixed a UI bug for mobile view where buttons don't arrange properly (the
  section switcher combobox stretched to 100% width and pushed the add,
  duplicate, remove and lock buttons out of alignment) and updated the mobile
  editor README screenshot.
- Made small responsive UI tweaks in the editor panels:
  - Grouped the Section header navigation (`<`, dropdown, `>`) and action buttons
    (`+`, duplicate, `-`, divider and timestamp lock) so they wrap cleanly into
    two rows at the narrowest mobile widths instead of leaving the lock button
    on a separate third row.
  - Shortened `Reset to original` and `Reset to 1x` to `Reset` (keeping
    descriptive `aria-label` / `title` attributes) and adjusted `.section-head`
    flex sizing so `Difficulty settings` wraps onto two lines on the left while
    `Reset` and the section/lock button stay side-by-side in the top-right
    corner, matching the Speed panel.
  - Removed the always-reserved right-hand `"was …"` column in the Difficulty
    settings grid so the AR/CS/OD/HP sliders fill the full width and the number
    inputs align flush with the right edge on desktop, moving `"was …"` directly
    under the changed number input only when modified.
- Follow-up UI and bug fixes in the editor:
  - Removed the `"was …"` original-value labels in the Difficulty settings panel
    since the gold highlight and slider colour shift already show when a stat
    differs from the original.
  - Changed the Speed panel's rate row grid from `10.5rem 1fr 6rem` to
    `auto 1fr 6rem` to remove the extra blank space between `Rate` and the
    slider.
  - Fixed Difficulty settings not turning AR/OD gold or shifting slider colour
    when speed rate changes affected them, by comparing against the map's
    `originalSettings` instead of `originalAtRate()`.
- Added "back to top" button for users who scroll down the page a bit further than usual.
