import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/** The prefix canonical features are identified under: their path in the spec's asset directory. */
export const CANONICAL_PREFIX = 'gherkin';

/** The reserved prefix an adopter's features are identified under, per Appendix F. */
export const EXTENSION_PREFIX = 'extensions';

/** The path of `file` under `root`, behind `prefix`, with forward slashes on every platform. */
export function featureUri(prefix: string, root: string, file: string): string {
  return `${prefix}/${relative(root, file).split(sep).join('/')}`;
}

/** One extension feature file, resolved and checked. */
export interface ExtensionFeatureFile {
  /**
   * What identifies the feature a scenario belongs to: `extensions/` and the file's path under the
   * directory that named it, or its file name where the file was named itself.
   */
  uri: string;
  /** The absolute path it was found at. */
  path: string;
}

/**
 * Every `.feature` file in a directory *tree*, as a path under `dir`, in a stable order.
 *
 * Recursive, because a scan of direct children under-collects silently: an adopter who groups
 * features into subdirectories gets a run missing scenarios and no word about it.
 *
 * Ordered by entry name at each level, depth first, rather than by whole path, so the order does not
 * depend on the platform's separator: `dir/x.feature` sorts before `dir.feature` under `/` and after
 * it under `\`, which would make Jest's test order differ between a machine and CI.
 *
 * Symlinks are followed, a silently skipped symlinked directory being the thing this recursion
 * exists to stop. `visited` holds the real path of every directory already walked, which stops a
 * link pointing at an ancestor from recursing forever.
 */
export function featureFiles(dir: string): string[] {
  const found: string[] = [];
  collect(dir, found, new Set());
  return found;
}

function collect(dir: string, into: string[], visited: Set<string>): void {
  const real = realpathSync(dir);
  if (visited.has(real)) {
    return;
  }
  visited.add(real);

  // `statSync` rather than `readdirSync`'s own dirents, so a symlinked subdirectory is walked
  // rather than passed over as "not a directory".
  for (const entry of readdirSync(dir).sort()) {
    const child = join(dir, entry);
    if (statSync(child).isDirectory()) {
      collect(child, into, visited);
    } else if (extname(entry) === '.feature') {
      into.push(child);
    }
  }
}

/** Whether `child` is `parent` or sits underneath it, on any platform's separator and casing. */
function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === '' || (!isAbsolute(rel) && !rel.split(sep).includes('..'));
}

/**
 * Resolves the feature files an adopter contributed, and refuses any that could be taken for, or
 * run beside, another one.
 *
 * Each path is either a directory -- every `.feature` file anywhere under it, in the stable order
 * {@link featureFiles} defines -- or a single `.feature` file.
 *
 * A feature is identified by prefix and path, `extensions/` here against `gherkin/` for the
 * canonical set, so an extension cannot displace a canonical feature whatever its file is called.
 * What is left to refuse:
 *
 *   - an extension file may not live inside the canonical asset directory, which would run a
 *     canonical feature a second time and record two outcomes for one scenario;
 *   - two files may not end up with the same identity, as equally named files of two directories
 *     would;
 *   - one file may not be named twice, which would run it twice.
 */
export function resolveExtensionFeatures(paths: readonly string[], canonicalDir: string): ExtensionFeatureFile[] {
  // Real paths on both sides, so that no symlink, to a file or to a directory, leads back in unseen.
  const canonicalRoot = realpathSync(canonicalDir);
  const claimed = new Map<string, string>();
  const taken = new Set<string>();
  const resolved: ExtensionFeatureFile[] = [];

  for (const raw of paths) {
    const path = resolve(raw);

    if (!existsSync(path)) {
      throw new Error(
        `tck: extensionFeatures names ${path}, which does not exist. It is resolved against ` +
          `the working directory, so pass an absolute path -- join(__dirname, 'features') rather ` +
          `than a workspace-relative one, which resolves differently depending on where the runner ` +
          `was started.`,
      );
    }

    const directory = statSync(path).isDirectory();

    if (!directory && extname(path) !== '.feature') {
      throw new Error(`tck: extensionFeatures names ${path}, which is neither a directory nor a .feature file.`);
    }

    const files = directory ? featureFiles(path) : [path];

    if (!files.length) {
      throw new Error(
        `tck: extensionFeatures names the directory ${path}, which contains no .feature files -- ` +
          `and neither does any directory under it, since the scan is recursive.`,
      );
    }

    for (const file of files) {
      const real = realpathSync(file);

      if (isInside(canonicalRoot, real)) {
        throw new Error(
          `tck: extensionFeatures names ${file}, which is inside the canonical asset directory ` +
            `${canonicalRoot}. The canonical features are always loaded; naming them again would run ` +
            `them twice and record two outcomes for one scenario.`,
        );
      }

      const uri = featureUri(EXTENSION_PREFIX, directory ? path : dirname(path), file);

      if (taken.has(real)) {
        throw new Error(`tck: the extension feature ${file} is named twice, which would run it twice.`);
      }

      const already = claimed.get(uri);
      if (already) {
        throw new Error(
          `tck: two extension features are at ${uri} -- ${already} and ${file}. This path identifies ` +
            `a scenario's feature, so it has to be unique.`,
        );
      }

      taken.add(real);
      claimed.set(uri, file);
      resolved.push({ uri, path: file });
    }
  }

  return resolved;
}
