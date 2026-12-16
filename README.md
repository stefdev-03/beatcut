# beat!cut

A browser-only web app that turns one hard part of an osu! beatmap into its own short practice map.

1. Drop in an `.osz` file (or pick one with the file button).
2. Choose an osu!standard difficulty and select a section on the timeline.
3. Optionally change AR / CS / OD / HP and the lead-in before the section.
4. Download a new `.osz` with just that section and its audio. It imports into osu! as a separate
   map, so the original is never overwritten.

Everything runs on your device: there is no server, account or upload. Imported maps are kept in
the browser's IndexedDB.

Built with Angular and TypeScript, [osu-parsers](https://www.npmjs.com/package/osu-parsers) for
reading and writing `.osu` files, [fflate](https://www.npmjs.com/package/fflate) for the `.osz`
archives and the Web Audio API for cutting the song.

## Development

Requires Node 24 or newer.

```bash
npm install
npm start          # dev server at http://localhost:4200/
npm test           # unit tests (Vitest)
npm run build      # production build in dist/
```

`npm start` and `npm run build` first download the Clash Display font used by the header (see
`scripts/fetch-font.mts`). Its licence does not allow sharing it in a public repository, so it is
not committed. If the download fails, the header falls back to Raleway.

Not affiliated with or endorsed by ppy Pty Ltd.
