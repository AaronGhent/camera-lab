import { cpSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docsDist = path.join(root, 'docs/.vitepress/dist');
const siteDocs = path.join(root, 'dist/docs');
const base = process.env.VITEPRESS_BASE ?? '/docs/';

function run(command, args, env = process.env) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.error) {
    throw new Error(`${command} failed to start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} exited with code ${result.status}`);
  }
}

try {
  run('pnpm', ['build:demo']);

  console.log(`Using VITEPRESS_BASE=${base}`);
  run('pnpm', ['docs:build'], { ...process.env, VITEPRESS_BASE: base });

  if (!existsSync(docsDist)) {
    throw new Error(`VitePress output missing at ${docsDist}`);
  }

  rmSync(siteDocs, { recursive: true, force: true });
  cpSync(docsDist, siteDocs, { recursive: true });
  console.log(`\nSite built in dist/ (docs base: ${base})`);
} catch (error) {
  console.error(`\nbuild-site failed: ${error.message}`);
  process.exit(1);
}
