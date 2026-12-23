// Fails when source comments or docs reference private spec requirement IDs
// that do not exist in this open-source repository.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const rootMarkdown = readdirSync(root)
  .filter((entry) => entry.endsWith('.md'))
  .map((entry) => path.join(root, entry));
const roots = ['src', 'tests', 'examples', 'docs', ...rootMarkdown];
const skipPrefixes = [
  'node_modules',
  'dist',
  'lib',
  'test-results',
  'playwright-report',
  'docs/.vitepress/dist',
  'docs/.vitepress/cache',
  'docs/public/api',
];
const extensions = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.md', '.html', '.css']);

const patterns = [
  ['satisfies requirement', /\bSatisfies\s+Requirements?\b/],
  ['numbered requirement', /\bRequirements?\s+\d+(?:\.\d+)?/],
  ['short requirement reference', /\bReq\s+\d+(?:\.\d+)?/],
  ['validates requirement', /\bValidates(?::\s*Requirements|\s+Requirements)\b/],
  ['internal feature name', /\bFeature:\s*camera-system/],
  ['spec property number', /\bProperty\s+\d+\b/],
];

function normalize(file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function shouldSkip(file) {
  const relative = normalize(file);
  return skipPrefixes.some((prefix) => relative === prefix || relative.startsWith(`${prefix}/`));
}

function walk(target, files) {
  if (shouldSkip(target)) return;
  const stats = statSync(target);
  if (stats.isDirectory()) {
    for (const entry of readdirSync(target)) {
      walk(path.join(target, entry), files);
    }
    return;
  }
  if (extensions.has(path.extname(target))) files.push(target);
}

const files = [];
for (const entry of roots) {
  const target = path.join(root, entry);
  try {
    walk(target, files);
  } catch {
    // Optional top-level docs may not exist in every checkout.
  }
}

const findings = [];
for (const file of files) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const [label, pattern] of patterns) {
      if (pattern.test(line)) {
        findings.push(`${normalize(file)}:${index + 1}: ${label}: ${line.trim()}`);
        break;
      }
    }
  });
}

if (findings.length > 0) {
  console.error('Documentation reference check failed:\n');
  for (const finding of findings) console.error(`  ${finding}`);
  console.error(`\n${findings.length} finding(s) in ${files.length} files.`);
  process.exit(1);
}

console.log(`Documentation reference check passed (${files.length} files scanned).`);
