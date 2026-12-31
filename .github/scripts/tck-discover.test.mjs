// node --test .github/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { changedFiles, main, matrix, select, strayMarkers, suites } from './tck-discover.mjs';

const script = fileURLToPath(new URL('./tck-discover.mjs', import.meta.url));
/** The workspace's own modules, for a run of the script against a workspace made up here. */
const modules = fileURLToPath(new URL('../../node_modules', import.meta.url));

const FLAGD = 'libs/providers/flagd';
const OFREP = 'libs/providers/ofrep';
const PLAIN = 'libs/providers/env-var';
const BOTH = ['providers-flagd', 'providers-ofrep'];

let root;

function write(path, text = '') {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** A workspace with two providers that have a suite, one that has none, a hook and a shared library. */
function graph(dependencies = {}) {
  const node = (folder, tck) => ({
    data: {
      root: folder,
      targets: { test: {}, ...(tck ? { tck: { options: { jestConfig: `${folder}/src/tck/jest.config.ts` } } } : {}) },
    },
  });
  return {
    nodes: {
      'providers-flagd': node(FLAGD, true),
      'providers-ofrep': node(OFREP, true),
      'providers-env-var': node(PLAIN, false),
      debounce: node('libs/hooks/debounce', false),
      tck: node('libs/shared/tck', false),
    },
    dependencies,
  };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tck-discover-'));
  for (const folder of [FLAGD, OFREP]) {
    write(`${folder}/project.json`, '{}');
    write(`${folder}/src/tck/suite.spec.ts`);
  }
  write(`${PLAIN}/project.json`, '{}');
  write('libs/hooks/debounce/project.json', '{}');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const selected = (changed, dependencies) => select(root, graph(dependencies), changed).map(({ project }) => project);

describe('which suites run', () => {
  it('runs the one provider a change is in', () => {
    assert.deepEqual(selected([`${FLAGD}/src/x.ts`]), ['providers-flagd']);
  });

  it('runs a provider for a readme in its own folder', () => {
    assert.deepEqual(selected([`${OFREP}/README.md`]), ['providers-ofrep']);
  });

  it('runs every suite for a change to shared code, the workspace or the workflow', () => {
    for (const file of [
      'libs/shared/tck/src/index.ts',
      'libs/shared/tck-backend/docker-compose.yaml',
      'libs/shared/tck/spec',
      'package-lock.json',
      '.github/workflows/ci.yml',
      '.gitmodules',
      'libs/providers/shared.config.js',
    ]) {
      assert.deepEqual(selected([file]), BOTH, file);
    }
  });

  it('runs nothing for documentation outside the providers', () => {
    assert.deepEqual(selected(['README.md', 'libs/shared/tck/README.md', 'libs/providers/README.md', 'LICENSE']), []);
  });

  it('runs nothing for a hook or a provider without a suite', () => {
    assert.deepEqual(selected(['libs/hooks/debounce/src/x.ts', `${PLAIN}/src/x.ts`]), []);
  });

  it('follows the dependencies nx knows, through further ones', () => {
    const dependencies = {
      'providers-ofrep': [{ target: 'tck' }, { target: 'npm:jest' }],
      tck: [{ target: 'providers-env-var' }],
    };
    assert.deepEqual(selected([`${PLAIN}/src/x.ts`], dependencies), ['providers-ofrep']);
  });

  it('runs every suite when a touched provider or hook folder is gone, its dependents being unknowable', () => {
    assert.deepEqual(selected(['libs/providers/removed/src/x.ts']), BOTH);
    assert.deepEqual(selected(['libs/hooks/renamed/README.md']), BOTH);
  });

  it('follows a dependency named by nx project name', () => {
    write(
      `${OFREP}/project.json`,
      JSON.stringify({ targets: { tck: { dependsOn: [{ projects: ['providers-flagd'], target: 'generate' }] } } }),
    );
    assert.deepEqual(selected([`${FLAGD}/src/x.ts`]), BOTH);
  });

  it('runs a suite that points into another provider with that one', () => {
    write(`${OFREP}/src/tck/suite.spec.ts`, "const compose = join(__dirname, '..', '..', '..', 'flagd', 'c.yaml');");
    assert.deepEqual(selected([`${FLAGD}/c.yaml`]), BOTH);
  });

  it('does not take a longer name, or a word in a comment, for a path', () => {
    write(`${OFREP}/src/tck/suite.spec.ts`, "// flagd serves OFREP\nconst a = '../flagd-web/x';");
    assert.deepEqual(selected([`${FLAGD}/src/x.ts`]), ['providers-flagd']);
  });
});

describe('the matrices', () => {
  it('blocks for the suite whose folder has the marker', () => {
    write(`${FLAGD}/.tck-blocking`);
    assert.deepEqual(matrix(root, suites(graph())), {
      blocking: [{ name: 'flagd', project: 'providers-flagd', path: FLAGD }],
      informing: [{ name: 'ofrep', project: 'providers-ofrep', path: OFREP }],
    });
  });

  it('finds a marker that no suite reads', () => {
    write(`${FLAGD}/.tck-blocking`);
    write(`${PLAIN}/.tck-blocking`);
    assert.deepEqual(strayMarkers(root, graph()), [join(root, PLAIN, '.tck-blocking')]);
  });
});

describe('the script', () => {
  const run = async (given, ...args) => {
    const said = [];
    const file = join(root, 'graph.json');
    writeFileSync(file, JSON.stringify({ graph: given }));
    const status = await main(['--root', root, '--graph', file, ...args], {
      say: (line) => said.push(line),
      output: join(root, 'output'),
    });
    return { status, said: said.join('\n') };
  };
  const written = () => readFileSync(join(root, 'output'), 'utf8');

  it('writes both lists to the step output, every suite for a push', async () => {
    assert.equal((await run(graph(), '--event', 'push')).status, 0);
    assert.match(written(), /^blocking=\[\]\ninforming=\[\{"name":"flagd".*"name":"ofrep".*\]\n$/);
  });

  it('writes two empty lists where no project has a suite', async () => {
    assert.equal((await run({ nodes: {}, dependencies: {} }, '--event', 'push')).status, 0);
    assert.equal(written(), 'blocking=[]\ninforming=[]\n');
  });

  it('fails for a marker without a tck target', async () => {
    write(`${PLAIN}/.tck-blocking`);
    const { status, said } = await run(graph(), '--event', 'push');
    assert.equal(status, 1);
    assert.match(said, /::error::tck: .*env-var.*no nx "tck" target/);
  });
});

describe('the script run by node', () => {
  const run = (path, ...args) =>
    spawnSync(process.execPath, [path, '--root', root, '--event', 'push', ...args], {
      encoding: 'utf8',
      env: { ...process.env, NX_DAEMON: 'false', GITHUB_OUTPUT: '' },
    });

  it('fails on a project nx cannot read, rather than finding no suite in it', () => {
    write('nx.json', '{}');
    write('package.json', '{ "name": "w", "version": "0.0.0" }');
    write('libs/providers/x/project.json', '{ broken');
    symlinkSync(modules, join(root, 'node_modules'), 'dir');

    const { status, stdout, stderr } = run(script);

    assert.equal(status, 1, stdout + stderr);
    assert.match(stdout, /::error::tck: nx cannot read the workspace:[^]*libs\/providers\/x\/project\.json/);
    assert.doesNotMatch(stdout, /blocking=/);
  });

  it('does its work when started through a symlink', () => {
    const link = join(root, 'linked.mjs');
    symlinkSync(script, link);
    write('graph.json', JSON.stringify({ graph: graph() }));

    const { status, stdout } = run(link, '--graph', join(root, 'graph.json'));

    assert.equal(status, 0);
    assert.match(stdout, /informing=\[\{"name":"flagd"/);
  });
});

describe('what a pull request changed', () => {
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args],
      { cwd: root, encoding: 'utf8', stdio: 'pipe' },
    ).trim();
  const commit = () => {
    git('add', '-A');
    git('commit', '-q', '-m', 'c', '--allow-empty');
    return git('rev-parse', 'HEAD');
  };
  const said = [];
  const changed = (base, head) => changedFiles(root, 'pull_request', base, head, (line) => said.push(line));

  beforeEach(() => {
    said.length = 0;
    git('init', '-q');
  });

  it('is only what the head added, whatever the base did since', () => {
    const start = commit();
    write(`${FLAGD}/src/x.ts`);
    const head = commit();
    git('checkout', '-q', start);
    write('package-lock.json');
    const base = commit();

    assert.deepEqual(changed(base, head), [`${FLAGD}/src/x.ts`]);
  });

  it('names both ends of a file moved out of a provider', () => {
    write(`${FLAGD}/src/x.ts`, 'content that git can follow\n'.repeat(9));
    const base = commit();
    mkdirSync(join(root, PLAIN, 'src'), { recursive: true });
    renameSync(join(root, FLAGD, 'src/x.ts'), join(root, PLAIN, 'src/x.ts'));
    const head = commit();

    assert.deepEqual(changed(base, head).sort(), [`${PLAIN}/src/x.ts`, `${FLAGD}/src/x.ts`].sort());
  });

  it('is unknown, with a warning, for a base git does not have', () => {
    assert.equal(changed('0'.repeat(40), commit()), undefined);
    assert.match(said.join('\n'), /::warning::tck: cannot tell what changed/);
  });

  it('is unknown, with a warning, without a base', () => {
    assert.equal(changed('', ''), undefined);
    assert.match(said.join('\n'), /::warning::/);
  });
});
