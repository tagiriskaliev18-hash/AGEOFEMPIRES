import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from '../node_modules/esbuild/lib/main.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const gameDir = path.resolve(__dirname, '..');
const testsDir = path.join(gameDir, 'tests');

function collectTestFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTestFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      files.push(full);
    }
  }
  return files.sort();
}

const testFiles = collectTestFiles(testsDir);
if (testFiles.length === 0) {
  console.error(`No *.test.ts files found in ${testsDir}`);
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'okami-rts-tests-'));
const bundledFiles = [];

try {
  for (let i = 0; i < testFiles.length; i++) {
    const srcFile = testFiles[i];
    const outFile = path.join(tmpDir, `${i}-${path.basename(srcFile, '.ts')}.mjs`);
    await esbuild.build({
      entryPoints: [srcFile],
      outfile: outFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      external: ['node:*'],
      sourcemap: 'inline',
    });
    bundledFiles.push(outFile);
  }

  const res = spawnSync(process.execPath, ['--test', ...bundledFiles], {
    cwd: gameDir,
    stdio: 'inherit',
  });
  process.exitCode = res.status ?? 1;
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
