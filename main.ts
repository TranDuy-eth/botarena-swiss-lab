// BotArena entry packager (Node 22 stdlib only, zero build step).
// Copies static game/ and screenshots/ to MAKEFUN_OUTPUT_DIR (or /output)
// and generates canonical dossier.json via the unchanged vendored library.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const ROOT_DIR = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const DOSSIER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function packageEntry(): void {
  const srcGame = join(ROOT_DIR, 'game');
  const srcShots = join(ROOT_DIR, 'screenshots');
  const dstGame = join(OUTPUT_DIR, 'game');
  const dstShots = join(OUTPUT_DIR, 'screenshots');

  mkdirSync(OUTPUT_DIR, { recursive: true });
  cpSync(srcGame, dstGame, { recursive: true, force: true });
  mkdirSync(dstShots, { recursive: true });
  if (existsSync(srcShots)) {
    cpSync(srcShots, dstShots, { recursive: true, force: true });
  }

  try {
    const dossierBytes = buildDossier(OUTPUT_DIR, DOSSIER_CAPS);
    writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossierBytes);
    console.log(`BotArena dossier written: ${dossierBytes.length} bytes -> ${join(OUTPUT_DIR, 'dossier.json')}`);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`Dossier refused (${err.limit ?? 'input'}): ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

packageEntry();
