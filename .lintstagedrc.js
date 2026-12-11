import path from "path";

/**
 * Monorepo-aware lint-staged config.
 *
 * ESLint: two kinds of flat config, owned by path (see eslint.config.js).
 *  - `apps/backend/src/**` and `apps/frontend/src/**` belong to the app's own
 *    config. ESLint runs *from inside* the app so its relative `files: ["src/**"]`
 *    globs match: invoked from the repo root with absolute paths, those
 *    overrides would silently never apply and the hook would lint more strictly
 *    than CI (or miss the design-system and audit rules).
 *  - Everything else (packages/shared, the e2e suite, scripts, tooling configs)
 *    belongs to the root config and is linted from the root.
 *
 * Prettier then formats every staged file it understands (`--ignore-unknown`
 * skips the rest; `.prettierignore` lists the files it must not touch). It runs
 * after `eslint --fix`, so the committed file is always Prettier's output, the
 * same as `bun run format:check` in CI expects.
 *
 * lint-staged re-calls this function with half the files when a command would
 * be too long, so a large commit does not overflow the Windows command line.
 */

const APP_SOURCE = ["apps/backend", "apps/frontend"];
const LINTABLE = /\.(?:js|jsx|ts|tsx|cjs|mjs)$/;

const toPosix = (p) => p.replace(/\\/g, "/");
const quote = (p) => `"${toPosix(p)}"`;

export default (stagedFiles) => {
  const root = process.cwd();
  /** @type {Record<string, string[]>} app dir -> absolute file paths */
  const byApp = {};
  /** @type {string[]} */
  const rootLint = [];

  for (const file of stagedFiles) {
    if (!LINTABLE.test(file)) continue;
    const rel = toPosix(path.relative(root, file));
    const app = APP_SOURCE.find((dir) => rel.startsWith(`${dir}/src/`));
    if (app) (byApp[app] ??= []).push(file);
    else rootLint.push(file);
  }

  const commands = Object.entries(byApp).map(([app, files]) => {
    const appAbs = path.resolve(root, app);
    // Paths relative to the app so its relative `files` overrides match.
    const list = files.map((f) => quote(path.relative(appAbs, f))).join(" ");
    // `sh -c` so the `cd` runs: lint-staged spawns commands without a shell.
    return `sh -c 'cd "${app}" && eslint --fix --max-warnings=0 --no-warn-ignored ${list}'`;
  });

  if (rootLint.length > 0) {
    // --no-warn-ignored: files the root config ignores (app src handled above).
    commands.push(
      `eslint --fix --max-warnings=0 --no-warn-ignored ${rootLint.map(quote).join(" ")}`
    );
  }

  if (stagedFiles.length > 0) {
    commands.push(`prettier --write --ignore-unknown ${stagedFiles.map(quote).join(" ")}`);
  }

  // Privacy gate: scan the whole tree for leaked personal data on every commit.
  // Run repo-wide (no file args); it's fast and reads working-tree content.
  commands.push("bun scripts/check-privacy.ts");

  return commands;
};
