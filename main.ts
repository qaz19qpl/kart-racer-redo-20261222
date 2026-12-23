// main.ts — hand-in program for Solaris Shores GP.
//
// Copies this repository's game/ and screenshots/ into the output directory
// (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and writes
// dossier.json with the kit's buildDossier. Deterministic: same repository,
// same bytes, every run. Only the three known outputs are replaced; the
// output directory itself is never removed or re-permissioned.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Caps from the competition rules: 160 KiB of dossier text, at most four
// screenshots of 256 KiB, game/ within 993 entries / 48 MiB / 1000-byte paths.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function replaceTree(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  if (!existsSync(from)) throw new Error(`missing ${name}/ in repository`);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true, dereference: false });
}

function main(): void {
  mkdirSync(outputDir, { recursive: true });
  replaceTree('game');
  replaceTree('screenshots');
  const dossier = buildDossier(outputDir, CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`solaris-shores-gp: wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${outputDir}`);
}

main();
