import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(process.cwd(), 'lib');

const exists = (path) => {
  try {
    return statSync(path);
  } catch {
    return null;
  }
};

function collect(path, files = []) {
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const full = join(path, entry.name);
    if (entry.isDirectory()) collect(full, files);
    else if (entry.name.endsWith('.d.ts')) files.push(full);
  }
  return files;
}

const specifier = /((?:from\s*|import\s*\(\s*)['"])(\.\.?\/[^'"]+)(['"]\s*\)?)/g;
const terminal = /\.(?:js|mjs|cjs|json|d\.ts)$/;

function rewrite(file) {
  const source = readFileSync(file, 'utf8');
  let changed = false;
  const next = source.replace(specifier, (match, before, request, after) => {
    if (terminal.test(request)) return match;
    const target = resolve(dirname(file), request);
    const direct = exists(target);
    let replacement = request;
    if (direct?.isDirectory()) {
      replacement = `${request.replace(/\/$/, '')}/index.js`;
    } else if (exists(`${target}.d.ts`)) {
      replacement = `${request}.js`;
    }
    if (replacement === request) return match;
    changed = true;
    return `${before}${replacement}${after}`;
  });
  if (changed) writeFileSync(file, next);
}

const files = collect(root);
for (const file of files) rewrite(file);
console.log(`fixed declaration specifiers in ${files.length} files`);
