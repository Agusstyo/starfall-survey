// Starfall Survey - entrypoint.
// Copies game/ and screenshots/ from this repository to the output
// directory (/output, or MAKEFUN_OUTPUT_DIR when set) and writes
// dossier.json with the vendored kit buildDossier. Every source path
// resolves from import.meta.url, never from the working directory, so
// the grader can run this from anywhere. Plain direct writes, mode
// 0644, deterministic bytes: the same repository always writes the
// same dossier.

import { chmodSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR
  ? resolve(process.env.MAKEFUN_OUTPUT_DIR)
  : '/output';

const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(fromDir: string, toDir: string): number {
  let files = 0;
  mkdirSync(toDir, { recursive: true });
  const entries = readdirSync(fromDir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const from = join(fromDir, entry.name);
    const to = join(toDir, entry.name);
    if (entry.isDirectory()) {
      files += copyTree(from, to);
    } else if (entry.isFile()) {
      writeFileSync(to, readFileSync(from));
      chmodSync(to, 0o644);
      files++;
    } else {
      throw new Error('entrypoint: refusing to copy a non-file entry: ' + from);
    }
  }
  return files;
}

function main(): void {
  // Fail loudly and early if the repository layout is not what the
  // dossier builder expects, rather than writing a partial output.
  const indexStat = statSync(join(repoRoot, 'game', 'index.html'));
  if (!indexStat.isFile()) throw new Error('entrypoint: game/index.html is not a file under ' + repoRoot);
  const shotsStat = statSync(join(repoRoot, 'screenshots'));
  if (!shotsStat.isDirectory()) throw new Error('entrypoint: screenshots/ is not a directory under ' + repoRoot);
  mkdirSync(outputDir, { recursive: true });
  const gameFiles = copyTree(join(repoRoot, 'game'), join(outputDir, 'game'));
  const shotFiles = copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
  const dossier = buildDossier(outputDir, DOSSIER_CAPS);
  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  chmodSync(dossierPath, 0o644);
  console.log(
    'starfall-survey: copied ' + gameFiles + ' game files and ' + shotFiles
    + ' screenshots to ' + outputDir + '; dossier.json ' + dossier.length + ' bytes',
  );
}

main();
