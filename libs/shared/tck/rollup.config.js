const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

/**
 * Takes out of the built package.json what `@nx/rollup` adds for bundlers: the `module` condition and
 * field, both pointing at the ES build. There `__dirname` does not exist, and this library finds the
 * assets it ships with it. Without them `import` gets the wrapper around the CommonJS build, and
 * `require` the build itself. scripts/check-package.js holds the package to that.
 */
function dropModuleEntry() {
  return {
    name: 'tck-drop-module-entry',
    writeBundle: {
      // After @nx/rollup's own hook, which writes the file once per output format.
      order: 'post',
      sequential: true,
      handler({ dir }) {
        const file = join(dir, 'package.json');
        const manifest = JSON.parse(readFileSync(file, 'utf8'));
        delete manifest.module;
        delete manifest.exports['.'].module;
        writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
      },
    },
  };
}

module.exports = (config) => ({ ...config, plugins: [...config.plugins, dropModuleEntry()] });
