// Pre-Token Radar — the runnable entry behind the dashboard.
//
// One pass, no network, no clock, no randomness:
//
//   snapshot in -> model (lib/model.ts) -> board.json + data.js out,
//   dashboard/ and screenshots/ carried across, dossier.json written last.
//
// The vendored library (vendor/makefun-board.ts) rebuilds the dossier from
// exactly the bytes this program leaves in the output directory, so the
// dossier is assembled only after everything else is in place. Run it
// twice on the same snapshot and the same repository and every output
// byte repeats.
//
// Inputs and outputs:
//   --input <file|dir>   the sealed snapshot (default /input, or a
//                        directory holding snapshot.json)
//   --output <dir>       where results land (default: $MAKEFUN_OUTPUT_DIR,
//                        else /output)
// Screenshots travel inside the repository as base64 text (<name>.png.b64)
// because the channel that published the repository carries text only;
// this program restores the exact captured PNG bytes on the way out.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { PLAIN_NAME, buildDossier } from './vendor/makefun-board.ts';

// The gate's budgets, restated here so the run fails with the same numbers
// the scorer enforces: dossier text, screenshot count and size, page size.
const DOSSIER_TEXT_BUDGET = 65_536;
const SHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const PAGE_LIMITS = { max_files: 400, max_bytes: 4_194_304 };
const SHOTS_WANTED = '3 or 4 (the board, a detail view, a filtered view)';

const repoDir = fileURLToPath(new URL('.', import.meta.url));

/** Print a refusal to stderr and stop the run with the given exit code. */
function refuse(message: string, code: number): never {
  process.stderr.write(`pre-token radar: ${message}\n`);
  process.exit(code);
}

/**
 * Read one command-line flag. Both spellings count — `--name value` and
 * `--name=value` — with the spaced spelling winning when both appear, and
 * `fallback` when neither does.
 */
function flagValue(name: string, fallback: string): string {
  const argv = process.argv;
  const at = argv.indexOf(`--${name}`);
  if (at !== -1 && at + 1 < argv.length) return argv[at + 1]!;
  const prefix = `--${name}=`;
  const joined = argv.find((entry) => entry.startsWith(prefix));
  return joined === undefined ? fallback : joined.slice(prefix.length);
}

/** Where the snapshot lives: the file itself, or snapshot.json inside the named directory. */
function snapshotPath(): string {
  const given = flagValue('input', '/input');
  return given.endsWith('.json') ? given : join(given, 'snapshot.json');
}

const inputPath = snapshotPath();
if (!existsSync(inputPath)) {
  refuse(`no snapshot found at ${inputPath} — pass --input <snapshot.json|directory> or mount the sealed /input`, 2);
}
const outDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputPath, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const complaint = boardIssue(board, snapshot);
if (complaint !== null) {
  refuse(`the model produced a board the gate will not take: ${complaint}`, 1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), JSON.stringify({ rows: board }) + '\n');
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

/** Copy a directory's plain files across, skipping dot-names and anything that is not a file. */
function carryFiles(source: string, target: string): string[] {
  if (!existsSync(source)) return [];
  mkdirSync(target, { recursive: true });
  const carried: string[] = [];
  for (const name of readdirSync(source)) {
    if (name.startsWith('.')) continue;
    const from = join(source, name);
    if (!statSync(from).isFile()) continue;
    copyFileSync(from, join(target, name));
    carried.push(name);
  }
  return carried;
}

const pageFiles = carryFiles(join(repoDir, 'dashboard'), join(outDir, 'dashboard'));

/**
 * Restore the screenshots: a `<name>.png.b64` text file decodes back to the
 * captured image bytes under `<name>.png`; a file that is already an image
 * is copied untouched. Returns the image names now sitting in the output.
 */
function restoreShots(source: string, target: string): string[] {
  if (!existsSync(source)) return [];
  mkdirSync(target, { recursive: true });
  const restored: string[] = [];
  for (const name of readdirSync(source)) {
    if (name.startsWith('.')) continue;
    const from = join(source, name);
    if (!statSync(from).isFile()) continue;
    if (name.endsWith('.b64')) {
      const imageName = name.slice(0, name.length - '.b64'.length);
      const encoded = readFileSync(from, 'utf8').replace(/\s+/g, '');
      writeFileSync(join(target, imageName), Buffer.from(encoded, 'base64'));
      restored.push(imageName);
    } else {
      copyFileSync(from, join(target, name));
      restored.push(name);
    }
  }
  return restored;
}

const shots = restoreShots(join(repoDir, 'screenshots'), join(outDir, 'screenshots'));
if (shots.length < 3 || shots.length > SHOT_LIMITS.max) {
  refuse(`screenshots/ produced ${shots.length} image(s); the entry hands in ${SHOTS_WANTED}`, 1);
}
for (const name of shots) {
  if (!PLAIN_NAME.test(name)) {
    refuse(`screenshots/${name}: an image name is letters, digits and . _ -, 1 to 128 characters`, 1);
  }
}

// Last write of the run: the dossier summarises the finished output tree.
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, {
    text_max_bytes: DOSSIER_TEXT_BUDGET,
    screenshots: SHOT_LIMITS,
    dashboard: PAGE_LIMITS,
  }),
);

process.stdout.write(
  `pre-token radar: scanned ${snapshot.protocols.length} protocols (${snapshot.watchlist.length} on the watchlist); ` +
    `${board.length} launch candidates ranked, ${radar.aside_size} products set aside, ${radar.live_size} live comparables\n` +
    `pre-token radar: wrote board.json (${board.length} rows), data.js, dashboard/ (${pageFiles.length} files), ` +
    `screenshots/ (${shots.length} images) and dossier.json\n`,
);
