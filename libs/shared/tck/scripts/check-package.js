/**
 * Packs the built library, installs it the way npm would, and loads it through every entry a
 * resolver may pick, each time finding the assets it ships.
 *
 * The library locates its feature files, flag set and control document from `__dirname`, which only
 * exists in CommonJS. So no entry of the package may lead to the ES build, and nothing short of
 * loading the packed package shows that one does.
 */
const { execFileSync } = require('node:child_process');
const { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } = require('node:fs');
const { join, resolve } = require('node:path');

const root = resolve(__dirname, '..', '..', '..', '..');
// Another directory only for the check's own test.
const built = process.argv[2] ?? join(root, 'dist', 'libs', 'shared', 'tck');

/** Runs inside the consumer, so it may use nothing from this file. */
function verify(tck, fs, path) {
  for (const file of [tck.CANONICAL_FLAGS_PATH, tck.CONTROL_API_PATH]) {
    if (!fs.existsSync(file)) {
      throw new Error(`no asset at ${file}`);
    }
  }
  const features = path.dirname(tck.FEATURES_GLOB);
  if (!fs.readdirSync(features).some((file) => file.endsWith('.feature'))) {
    throw new Error(`no feature files in ${features}`);
  }
  if (typeof tck.runProviderTck !== 'function') {
    throw new Error('runProviderTck is not exported');
  }
}

/** Every file an `exports` map can lead to, whatever conditions it takes to get there. */
const targets = (entry) => (typeof entry === 'string' ? [entry] : Object.values(entry ?? {}).flatMap(targets));

const REQUIRE = ['-e', `(${verify})(require('@openfeature/tck'), require('node:fs'), require('node:path'))`];
const IMPORT = [
  '--input-type=module',
  '-e',
  `import * as tck from '@openfeature/tck'; import * as fs from 'node:fs'; import * as path from 'node:path'; (${verify})(tck, fs, path)`,
];

const ENTRIES = {
  require: REQUIRE,
  import: IMPORT,
  'require with --conditions=module': ['--conditions=module', ...REQUIRE],
  'import with --conditions=module': ['--conditions=module', ...IMPORT],
};

// Under dist/, so that the peer dependencies resolve from the workspace's node_modules.
mkdirSync(join(root, 'dist'), { recursive: true });
const consumer = mkdtempSync(join(root, 'dist', 'tck-package-check-'));
const failures = [];

try {
  const packed = execFileSync('npm', ['pack', built, '--pack-destination', consumer, '--silent'], { encoding: 'utf8' });
  execFileSync('tar', ['-xzf', join(consumer, packed.trim().split('\n').pop()), '-C', consumer]);

  const scope = join(consumer, 'node_modules', '@openfeature');
  mkdirSync(scope, { recursive: true });
  renameSync(join(consumer, 'package'), join(scope, 'tck'));

  // For a resolver that does not read `exports`.
  const manifest = JSON.parse(readFileSync(join(scope, 'tck', 'package.json'), 'utf8'));
  if (manifest.module) {
    failures.push(`package.json has a "module" field, ${manifest.module}, the ES build`);
  }
  // Loading cannot try every condition there is, so the targets are read as well.
  for (const target of targets(manifest.exports).filter((file) => file.endsWith('index.esm.js'))) {
    failures.push(`"exports" leads to the ES build: ${target}`);
  }

  for (const [entry, args] of Object.entries(ENTRIES)) {
    try {
      execFileSync(process.execPath, args, { cwd: consumer, encoding: 'utf8', stdio: 'pipe' });
    } catch (error) {
      const reason = /^\w*Error.*$/m.exec(error.stderr)?.[0] ?? error.stderr;
      failures.push(`${entry}: ${reason}`);
    }
  }
} finally {
  rmSync(consumer, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`The packed @openfeature/tck does not load everywhere:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`The packed @openfeature/tck loads through ${Object.keys(ENTRIES).join(', ')}.`);
