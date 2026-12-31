#!/usr/bin/env node
/**
 * Finds the projects with a conformance suite, and says which ones this run tests.
 *
 * A project has a suite when nx knows a `tck` target for it, and its job blocks when its folder holds
 * an empty `.tck-blocking` file. Two JSON lists come out, `blocking` and `informing`, one for each
 * matrix job in ci.yml.
 *
 * On a pull request a suite runs when a file in its provider's folder changed, or in a folder its
 * suite depends on. Anything changed outside the provider and hook folders, documentation aside, runs
 * every suite. So does everything that is not a pull request, and a pull request whose changes cannot
 * be determined.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MARKER = '.tck-blocking';
const COMPONENT_ROOTS = ['libs/providers', 'libs/hooks'];
const DOCUMENTATION_NAMES = new Set(['LICENSE', 'CODEOWNERS']);
/** The files of a suite that can point at another folder by path. */
const REFERRING = /\.(ts|js|mjs|cjs|json|ya?ml)$/;

/** Every file under `dir`, however deep, `node_modules` aside. */
function filesUnder(dir) {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules') {
      return [];
    }
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/**
 * The projects nx knows, with their targets and what they depend on.
 *
 * Asked through nx's own API, which throws where a project cannot be read; `nx graph --file` writes
 * what it could make of the workspace and succeeds.
 */
export async function readGraph(root) {
  // nx takes the workspace from the working directory, when it is first loaded.
  process.chdir(root);
  const { default: devkit } = await import('@nx/devkit');
  return devkit.createProjectGraphAsync();
}

/** The projects that have a conformance suite. */
export function suites(graph) {
  return Object.entries(graph.nodes)
    .filter(([, node]) => node.data.targets?.tck)
    .map(([project, node]) => ({ project, path: node.data.root, target: node.data.targets.tck }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** `.tck-blocking` files that no suite reads, each of them a suite someone believes is required. */
export function strayMarkers(root, graph) {
  const read = new Set(suites(graph).map(({ path }) => resolve(root, path, MARKER)));
  return filesUnder(resolve(root, 'libs')).filter((file) => basename(file) === MARKER && !read.has(file));
}

/** The provider or hook folder a file is in, or `undefined` if it is in none. */
function componentOf(file) {
  const parts = file.split('/');
  const rootOf = parts.slice(0, 2).join('/');
  return parts.length > 3 && COMPONENT_ROOTS.includes(rootOf) ? parts.slice(0, 3).join('/') : undefined;
}

/**
 * The provider and hook folders a suite needs, its own included.
 *
 * What nx derives from imports and manifests, and what the suite's own files name by path, which is
 * how one points at another provider's Compose file. A mention is enough: running a suite too often
 * costs minutes and too seldom costs the check.
 */
export function dependsOn(root, graph, suite) {
  const components = COMPONENT_ROOTS.flatMap((componentRoot) => {
    const dir = resolve(root, componentRoot);
    return existsSync(dir)
      ? readdirSync(dir)
          .filter((name) => statSync(join(dir, name)).isDirectory())
          .map((name) => `${componentRoot}/${name}`)
      : [];
  });

  const jestConfig = suite.target.options?.jestConfig;
  const referring = [join(suite.path, 'project.json'), ...(jestConfig ? [dirname(jestConfig)] : [])]
    .flatMap((path) => {
      const full = resolve(root, path);
      return existsSync(full) && statSync(full).isDirectory() ? filesUnder(full) : [full];
    })
    .filter((file) => REFERRING.test(file) && existsSync(file))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');

  const needed = new Set([suite.path]);
  const visited = new Set();
  const pending = [suite.project];
  const literal = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  for (const folder of components) {
    const projects = Object.keys(graph.nodes).filter((project) => graph.nodes[project].data.root === folder);
    const named = [
      // The folder's name as a whole path segment, as in '../flagd/' or join(dir, 'flagd').
      `(?<=[/'"\`])${literal(basename(folder))}(?=[/'"\`])`,
      // Or the nx project by name, as in "projects": ["providers-flagd"] or "providers-flagd:generate".
      ...projects.map((project) => `(?<=['"\`])${literal(project)}(?=['"\`:])`),
    ];
    if (folder !== suite.path && new RegExp(named.join('|')).test(referring)) {
      needed.add(folder);
      pending.push(...projects);
    }
  }

  while (pending.length) {
    const project = pending.pop();
    if (visited.has(project) || !graph.nodes[project]) {
      continue;
    }
    visited.add(project);
    const folder = graph.nodes[project].data.root;
    if (components.includes(folder)) {
      needed.add(folder);
    }
    pending.push(...(graph.dependencies[project] ?? []).map(({ target }) => target));
  }

  return needed;
}

function isDocumentation(file) {
  return file.endsWith('.md') || DOCUMENTATION_NAMES.has(basename(file));
}

/** The suites to run for these changed files, or all of them for `undefined`. */
export function select(root, graph, changed) {
  const found = suites(graph);
  if (changed === undefined) {
    return found;
  }

  const touched = new Set();
  for (const file of changed) {
    const component = componentOf(file);
    if (component) {
      // Gone from the tree, deleted or renamed: what depended on it cannot be derived any more.
      if (!existsSync(resolve(root, component))) {
        return found;
      }
      touched.add(component);
    } else if (!isDocumentation(file)) {
      return found;
    }
  }
  return found.filter((suite) => [...dependsOn(root, graph, suite)].some((folder) => touched.has(folder)));
}

/** What a pull request changes against its own base, or `undefined` for "run all". */
export function changedFiles(root, event, base, head, say = console.log) {
  if (event !== 'pull_request') {
    say(`tck: ${event || 'no'} event, running every suite`);
    return undefined;
  }
  if (!base || !head) {
    say('::warning::tck: no base or head commit, running every suite');
    return undefined;
  }
  try {
    // Three dots: what the head added since it left the base, whichever branch that is. No renames,
    // so that a file moved out of a folder names both ends.
    const output = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', `${base}...${head}`], {
      cwd: root,
      encoding: 'utf8',
      stdio: 'pipe',
      maxBuffer: 64 * 1024 * 1024,
    });
    return output.split('\0').filter(Boolean);
  } catch (error) {
    const reason = String(error.stderr || error.message)
      .split(/\s+/)
      .join(' ')
      .trim();
    say(`::warning::tck: cannot tell what changed, running every suite: ${reason}`);
    return undefined;
  }
}

/** Splits the selected suites into the two jobs' matrices. */
export function matrix(root, selected) {
  const lists = { blocking: [], informing: [] };
  for (const { project, path } of selected) {
    const kind = existsSync(resolve(root, path, MARKER)) ? 'blocking' : 'informing';
    lists[kind].push({ name: basename(path), project, path });
  }
  return lists;
}

/** An error's message and those nx nests in it, which are the ones naming the file, on one line. */
function reasons(error) {
  const nested = error.getErrors?.() ?? error.errors ?? [];
  return [error, ...nested]
    .map(({ message }) => message)
    .join(' ')
    .split(/\s+/)
    .join(' ');
}

/** `--name value` pairs, and `--changed` followed by any number of files. */
function options(args) {
  const found = {};
  for (let index = 0; index < args.length; index += 1) {
    const name = args[index].slice(2);
    if (name === 'changed') {
      found.changed = args.slice(index + 1);
      break;
    }
    found[name] = args[(index += 1)];
  }
  return found;
}

export async function main(args, { say = console.log, output = process.env.GITHUB_OUTPUT } = {}) {
  const given = options(args);
  const root = resolve(given.root ?? '.');
  // `--graph` and `--changed` stand in for nx and git, to try a case by hand.
  let graph;
  try {
    graph = given.graph ? JSON.parse(readFileSync(given.graph, 'utf8')).graph : await readGraph(root);
  } catch (error) {
    say(`::error::tck: nx cannot read the workspace: ${reasons(error)}`);
    return 1;
  }

  const stray = strayMarkers(root, graph);
  if (stray.length) {
    for (const file of stray) {
      say(`::error::tck: ${file} marks a suite as blocking, but its folder has no nx "tck" target`);
    }
    return 1;
  }

  const changed = given.changed ?? changedFiles(root, given.event, given.base, given.head, say);
  const lines = Object.entries(matrix(root, select(root, graph, changed))).map(
    ([kind, entries]) => `${kind}=${JSON.stringify(entries)}`,
  );
  say(lines.join('\n'));
  if (output) {
    appendFileSync(output, `${lines.join('\n')}\n`);
  }
  return 0;
}

// Node resolves a symlinked script before it names the module, so the argument has to be resolved too,
// or the script would do nothing and exit 0.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(await main(process.argv.slice(2)));
}
