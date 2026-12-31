import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = join(__dirname, '..', '..', 'scripts', 'check-package.js');

/** A built package that loads through every entry the script tries, with the `exports` given. */
function fakeBuild(dir: string, conditions: Record<string, string>): void {
  const write = (file: string, content: string) => writeFileSync(join(dir, file), content, 'utf8');

  write('package.json', JSON.stringify({ name: '@openfeature/tck', version: '0.0.0', exports: { '.': conditions } }));
  write(
    'index.cjs.js',
    [
      'exports.CANONICAL_FLAGS_PATH = __filename;',
      'exports.CONTROL_API_PATH = __filename;',
      "exports.FEATURES_GLOB = require('node:path').join(__dirname, 'features', '*.feature');",
      'exports.runProviderTck = () => undefined;',
    ].join('\n'),
  );
  write('index.esm.js', 'export const runProviderTck = () => undefined;');
  mkdirSync(join(dir, 'features'));
  write(join('features', 'a.feature'), 'Feature: a');
}

describe('the check of the packed package', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tck-fake-build-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const check = () => spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });

  it('passes a package whose every entry leads to CommonJS', () => {
    fakeBuild(dir, { default: './index.cjs.js' });

    expect(check().stderr).toBe('');
    expect(check().status).toBe(0);
  }, 60_000);

  it('fails one with any entry that leads to the ES build, under a condition it does not load with', () => {
    fakeBuild(dir, { browser: './index.esm.js', default: './index.cjs.js' });

    const { status, stderr } = check();

    expect(stderr).toContain('"exports" leads to the ES build: ./index.esm.js');
    expect(status).toBe(1);
  }, 60_000);
});
