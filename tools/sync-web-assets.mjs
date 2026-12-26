// The web directory is the source of truth for the Android WebView assets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'web');
const destination = path.join(root, 'android/app/src/main/assets/web');
const EXCLUDED_FILES = new Set([
  'rvx-local.html',
  'assets/branding/rvext-patcher-logo.png',
  '.gitignore',
  'vercel.json',
  'sw.js',
]);
let changed = 0;
let removed = 0;
const checkOnly = process.argv.includes('--check');
const differences = [];
function isExcluded(relPath) {
  return EXCLUDED_FILES.has(relPath.replaceAll('\\', '/'));
}
function sync(directory = '') {
  for (const entry of fs.readdirSync(path.join(source, directory), { withFileTypes: true })) {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) { sync(relative); continue; }
    if (isExcluded(relative)) continue;
    const input = fs.readFileSync(path.join(source, relative));
    const output = path.join(destination, relative);
    if (fs.existsSync(output) && input.equals(fs.readFileSync(output))) continue;
    if (checkOnly) {
      differences.push(relative.replaceAll('\\', '/'));
      continue;
    }
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, input);
    changed++;
  }
}
function pruneOrCheckExtra(directory = '') {
  const dirPath = path.join(destination, directory);
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const relative = path.join(directory, entry.name);
    const full = path.join(destination, relative);
    if (entry.isDirectory()) {
      pruneOrCheckExtra(relative);
      if (!checkOnly && fs.existsSync(full) && fs.readdirSync(full).length === 0) {
        fs.rmdirSync(full);
      }
      continue;
    }
    if (isExcluded(relative) || !fs.existsSync(path.join(source, relative))) {
      if (checkOnly) {
        differences.push(`extra:${relative.replaceAll('\\', '/')}`);
      } else {
        fs.rmSync(full, { force: true });
        removed++;
      }
    }
  }
}
sync();
pruneOrCheckExtra();
if (checkOnly) {
  if (differences.length) {
    console.error(`Android WebView assets differ from web/:\n${differences.join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log('Android WebView assets match web/ (excluding web-only files).');
  }
} else {
  console.log(`Android WebView: ${changed} asset(s) updated, ${removed} excluded/stale file(s) removed.`);
}
