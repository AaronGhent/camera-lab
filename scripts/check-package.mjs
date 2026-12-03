// Packs the library and checks it the way a consumer would use it.
//
// Run `pnpm build:lib` first. The check installs the tarball and the engine packages into a
// scratch project, so it needs network access unless the pnpm store already has them.
//
// Checks:
// 1. Every entry point in package.json "exports" imports in Node ESM.
// 2. A name exported by more than one entry point is the same declaration in each.
// 3. TypeScript reports no error in camera-lab's own declarations under node16 and bundler
//    module resolution. Errors in other packages are ignored: with Babylon and @types/three
//    installed together, tsc also reports errors inside their declarations.
// 4. publint and Are the Types Wrong (ESM-only profile) report no problems.
//
// CHECK_PACKAGE_DIR sets the parent of the scratch directory (default: the OS temp dir).
// CHECK_PACKAGE_KEEP=1 keeps the scratch directory.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLINT = 'publint@0.3.25';
const ATTW = '@arethetypeswrong/cli@0.18.5';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const failures = [];

if (!existsSync(path.join(root, 'lib'))) {
  console.error('lib/ is missing. Run `pnpm build:lib` first.');
  process.exit(1);
}

// "." -> camera-lab, "./core" -> camera-lab/core. package.json is not a code entry point.
const entries = Object.keys(pkg.exports)
  .filter((key) => key !== './package.json')
  .map((key) => (key === '.' ? pkg.name : `${pkg.name}/${key.slice(2)}`));

const pinned = (name) => pkg.devDependencies[name].replace(/^[\^~]/, '');
const installs = ['@babylonjs/core', '@babylonjs/gui', 'three', '@types/three', 'playcanvas', 'tweakpane', 'typescript'].map(
  (name) => `${name}@${pinned(name)}`,
);

function run(command, args, options = {}) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    ...options,
  });
  if (result.error) throw new Error(`${command} failed to start: ${result.error.message}`);
  return result;
}

// Always a fresh subdirectory, so cleanup never touches a directory the caller supplied.
const base = process.env.CHECK_PACKAGE_DIR ? path.resolve(process.env.CHECK_PACKAGE_DIR) : tmpdir();
mkdirSync(base, { recursive: true });
const work = mkdtempSync(path.join(base, 'camera-lab-check-'));
const consumer = path.join(work, 'consumer');

try {
  rmSync(consumer, { recursive: true, force: true });
  mkdirSync(consumer, { recursive: true });

  // 1. Pack and install into a scratch project.
  const packed = run('npm', ['pack', '--pack-destination', work, '--silent'], { cwd: root });
  if (packed.status !== 0) throw new Error(`npm pack failed:\n${packed.stderr}`);
  const tarball = path.join(work, packed.stdout.trim().split('\n').pop());
  console.log(`packed ${path.basename(tarball)}`);

  writeFileSync(
    path.join(consumer, 'package.json'),
    JSON.stringify({ name: 'consumer', private: true, type: 'module' }, null, 2),
  );
  const install = run(
    'pnpm',
    ['add', '--ignore-workspace', '--prefer-offline', tarball, ...installs],
    { cwd: consumer, stdio: 'inherit' },
  );
  if (install.status !== 0) throw new Error('installing the tarball into the scratch project failed');

  // 2. Runtime: every entry imports, and shared names are the same declaration.
  writeFileSync(
    path.join(consumer, 'check.mjs'),
    `const entries = ${JSON.stringify(entries)};
const seen = new Map();
const problems = [];
for (const entry of entries) {
  let mod;
  try {
    mod = await import(entry);
  } catch (error) {
    problems.push(\`\${entry} failed to import: \${error.message.split('\\n')[0]}\`);
    continue;
  }
  console.log(\`ok  \${entry.padEnd(26)} \${Object.keys(mod).length} exports\`);
  for (const [name, value] of Object.entries(mod)) {
    if (seen.has(name) && seen.get(name).value !== value) {
      problems.push(\`\${name} is exported by \${seen.get(name).entry} and \${entry} as different declarations\`);
    } else if (!seen.has(name)) {
      seen.set(name, { entry, value });
    }
  }
}
if (problems.length > 0) {
  console.error(problems.join('\\n'));
  process.exit(1);
}
`,
  );
  const runtime = run('node', ['check.mjs'], { cwd: consumer, stdio: 'inherit' });
  if (runtime.status !== 0) failures.push('runtime import check');

  // 3. Types: no error inside camera-lab's declarations under node16 and bundler resolution.
  writeFileSync(
    path.join(consumer, 'index.mts'),
    `${entries.map((entry, i) => `import * as e${i} from '${entry}';`).join('\n')}
export const all = [${entries.map((_, i) => `e${i}`).join(', ')}];
`,
  );
  const mine = (line) => /^index\.mts\(/.test(line) || /node_modules[\\/]camera-lab[\\/]/.test(line);
  for (const [name, module, moduleResolution] of [
    ['node16', 'node16', 'node16'],
    ['bundler', 'esnext', 'bundler'],
  ]) {
    const config = `tsconfig.${name}.json`;
    writeFileSync(
      path.join(consumer, config),
      JSON.stringify({
        compilerOptions: {
          module,
          moduleResolution,
          target: 'es2022',
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          types: [],
        },
        files: ['index.mts'],
      }),
    );
    const tsc = run('pnpm', ['exec', 'tsc', '-p', config], { cwd: consumer });
    const errors = (tsc.stdout ?? '').split('\n').filter((line) => line.includes('error TS'));
    const own = errors.filter(mine);
    console.log(`${name}: ${errors.length} errors in total, ${own.length} in camera-lab`);
    if (own.length > 0) {
      console.error(own.slice(0, 20).join('\n'));
      failures.push(`types under ${name} resolution`);
    }
  }

  // 4. Package linters, run against the tarball.
  const publint = run('pnpm', ['dlx', PUBLINT, 'run', tarball], { cwd: work, stdio: 'inherit' });
  if (publint.status !== 0) failures.push('publint');
  const attw = run(
    'pnpm',
    ['dlx', ATTW, '--profile', 'esm-only', '--no-emoji', '--no-color', tarball],
    { cwd: work, stdio: 'inherit' },
  );
  if (attw.status !== 0) failures.push('Are the Types Wrong');
} catch (error) {
  console.error(`\ncheck-package failed: ${error.message}`);
  failures.push('script error');
} finally {
  if (process.env.CHECK_PACKAGE_KEEP === '1') {
    console.log(`\nkept ${work}`);
  } else {
    rmSync(work, { recursive: true, force: true });
  }
}

if (failures.length > 0) {
  console.error(`\ncheck-package: FAILED (${failures.join(', ')})`);
  process.exit(1);
}
console.log('\ncheck-package: OK');
