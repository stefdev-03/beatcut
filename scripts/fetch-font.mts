/**
 * Downloads Clash Display Bold from Fontshare into public/fonts/ (used by the header brand).
 *
 * The font is under the ITF Free Font License, which allows self-hosting on our own site but not
 * sharing the file through a public repository, so it is git-ignored and fetched before
 * `npm start` / `npm run build` instead. Does nothing if the file is already there. If the download
 * fails, it warns and exits 0: the header then falls back to Raleway.
 *
 * Run with Node 24+ (native TypeScript): `node scripts/fetch-font.mts`.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const SOURCE = 'https://api.fontshare.com/v2/fonts/download/clash-display';
const ENTRY = 'ClashDisplay_Complete/Fonts/WEB/fonts/ClashDisplay-Bold.woff2';
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'fonts', 'ClashDisplay-Bold.woff2');

async function main(): Promise<void> {
  if (existsSync(target)) {
    return;
  }
  const response = await fetch(SOURCE);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${SOURCE}`);
  }
  const zip = new Uint8Array(await response.arrayBuffer());
  const font = unzipSync(zip, { filter: (file) => file.name === ENTRY })[ENTRY];
  // Every WOFF2 file starts with the signature "wOF2".
  if (!font || new TextDecoder().decode(font.subarray(0, 4)) !== 'wOF2') {
    throw new Error(`${ENTRY} not found in the downloaded archive`);
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, font);
  console.log(`Clash Display Bold saved to ${target}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`Warning: couldn't fetch Clash Display (${message}). The header will use Raleway instead.`);
});
