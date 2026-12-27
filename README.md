# beat!cut

Turn the hardest part of an osu! beatmap into its own short practice map, right in your browser.

**Try it:** https://beatcut.stevdev03.workers.dev/

![The beat!cut editor with a section selected](docs/screenshots/04-editor.png)

Pick a map, select the part you keep failing, and download it as a new `.osz`. The practice map imports into osu! next to the original, so nothing you already have gets overwritten.

Everything runs on your device. There is no server, no account and no upload. Imported maps are saved in this browser's database (IndexedDB) until you delete them. They are copies and don't sync to other devices, so keep your original `.osz` files.

If you have any questions about how beat!cut works, check the **FAQ** page in the app for answers.

## Guide for how everything works:

### 1. Import a map

Drop one or more `.osz` files on the page or choose them with the file button. Every osu!standard difficulty in the set is read and the set is added to your library.

![Import screen](docs/screenshots/02-imported.png)

### 2. Choose a difficulty

The library keeps every set you have imported. Open the dropdown to pick a difficulty, then press Continue to open it in the editor.

![Library with the difficulty list open](docs/screenshots/03-library-difficulties.png)

### 3. Select a section

The graph shows how dense the map is across the whole song, so hard parts are easy to spot. Drag the handles or type exact start and end times. The lead-in sets how much music plays before the first note. If the selection starts or ends in the middle of a slider or spinner, it grows to keep that object whole.

You can create as many practice difficulties as you want in one `.osz` using the **+** (add) and **duplicate** buttons in the section switcher, and jump between them with the dropdown or **<** / **>** arrows. The timeline always focuses on the currently selected difficulty so overlapping sections never get in the way, and the **lock** button in the Section header lets every difficulty share the same timestamps.

![Section timeline with the section switcher and selected part highlighted](docs/screenshots/07-section-timeline.png)

### 4. Preview the section

Press play to hear the section and see its notes at the same time, like in the osu! editor. Drag the slider to jump to any moment. The preview updates live with your edited settings, including lead-in, circle size (CS), approach rate (AR) and speed, so you can see how the practice map will look and play before exporting.

![Preview panel with a slider and a stream on the playfield](docs/screenshots/12-preview.png)

Notes play hitsounds in time with the music. Hover over the music or hitsound icon to change its volume. Both start at 50%.

![Hitsound volume slider open in the preview](docs/screenshots/13-preview-volume.png)

### 5. Adjust the difficulty

Change AR, CS, OD and HP from 0 to 10. Changed values are highlighted in gold (with sliders shifting red when harder and green when easier), and **Reset** puts everything back.

![Difficulty settings with changed values](docs/screenshots/05-difficulty-settings.png)

### 6. Change the speed

Slow a section down to learn it or speed it up to overtrain it, anywhere from 0.1x to 2x. The new BPM, length, AR and OD are shown before you export, and **Reset** puts the speed back.

![Speed panel set to 1.25x](docs/screenshots/06-speed.png)

The lock buttons on the section, difficulty settings and speed panels apply the same timestamps, stats or speed to every difficulty at once (showing **All N** when locked across multiple difficulties).

### 7. Export

The summary shows the active section, its length, the number of objects and the exact audio range. **Export practice map(s)** builds the new `.osz` with per-clip progress and **Download .osz** saves it. If the audio feels slightly early or late in game, open Audio offset and nudge it by a few milliseconds.

![Export panel after building the map](docs/screenshots/08-export.png)

## On mobile

The whole app works on a phone. The file button replaces drag and drop, and the timeline handles can be moved by touch.

<p>
  <img src="docs/screenshots/11-mobile-library.png" alt="Library on a phone" width="260">
  &nbsp;&nbsp;
  <img src="docs/screenshots/10-mobile-editor.png" alt="Editor on a phone" width="260">
</p>

## What the exported map contains

The new `.osz` holds your cut difficulty (or difficulties), the trimmed audio as WAV file(s), the background image and any custom hitsounds. Difficulties sharing the same time window and speed automatically reuse one WAV file to keep exports smaller, and colliding difficulty names are disambiguated automatically. Tempo and slider speed changes from before the cut are carried over, so every section stays in sync with the music. Storyboards, videos and other difficulties are left out. Each difficulty name gets a Practice tag with its time range, plus the rate when it isn't 1x, so you can find it in song select.

## Built with

Angular and TypeScript, [osu-parsers](https://www.npmjs.com/package/osu-parsers) for reading and writing `.osu` files, [fflate](https://www.npmjs.com/package/fflate) for the `.osz` archives and the Web Audio API for cutting the song. Audio encoding and packaging run in a Web Worker so the page stays responsive. The site is hosted on Cloudflare Workers as a static build.

## Development

Requires Node 24 or newer.

```bash
npm install
npm start          # dev server at http://localhost:4200/
npm test           # unit tests (Vitest)
npm run build      # production build in dist/
```

`npm start` and `npm run build` first download the Clash Display font used by the header (see `scripts/fetch-font.mts`). Its licence does not allow sharing it in a public repository, so it is not committed. If the download fails, the header falls back to Raleway.

Not affiliated with or endorsed by ppy Pty Ltd.

## How it was made

Beatcut was made with AI assistance using Claude Code. Throughout the project I gave it instructions for scaffolding, tests, styling and debugging. The main instruction file I gave it is [AGENTS.md](AGENTS.md). I got inspired for the idea from similar projects within the osu! game community (one of the main ones being osu-trainer), but mine works a bit differently and has a couple of extra implemented features that I came up with. I was reviewing the code and whenever there were problems on the project with either the UI, exporting file, or collision of elements, I guided the AI as to how it could fix it. I experimented with a circle style difficulty choosing UI, but at the end decided to go with a dropdown list style due to the previous design being impractical for maps with more than 20 difficulties. I did multiple tests on the exporting function to see if all difficulties render with the proper stats for the practice difficulty to make sure that everything is accurate and the music is synched properly (pretty important since this is a rhythm game where every accurate click matters). At first I tried hosting on Netlify, but decided to later switch to Cloudflare since it was more convenient for the free hosting.

<br>

These are just some of the things I did in order to assure that the web app works as intended. Full dev cycle is in the [DEVLOG](DEVLOG.md) file.
