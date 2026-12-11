import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

/**
 * Root ESLint config: everything that is not an app's `src/`.
 *
 * The two apps keep their own flat configs (`apps/backend/eslint.config.js`,
 * `apps/frontend/eslint.config.js`) with the audit, design-system and query-key
 * rules, and `bun run lint` runs them through Turbo against `src/`. This config
 * covers the rest of the repo, run from the root by `bun run lint:root`:
 *
 *  - `packages/shared` (source and tests)
 *  - the Playwright suite (`apps/frontend/e2e`, `playwright.config.ts`)
 *  - the root `scripts/` and each app's `scripts/`
 *  - Prisma seed and data scripts, and the build and tooling configs
 *
 * Ownership is by path: `apps/{backend,frontend}/src/**` belongs to the app
 * config, everything else to this one. `.lintstagedrc.js` routes staged files
 * the same way.
 */
const unusedVars = [
  "error",
  {
    argsIgnorePattern: "^_",
    varsIgnorePattern: "^_",
    caughtErrorsIgnorePattern: "^_",
    ignoreRestSiblings: true,
  },
];

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/",
      "**/dist/",
      "**/coverage/",
      "**/.turbo/",
      "apps/backend/src/",
      "apps/frontend/src/",
      "apps/backend/prisma/migrations/",
      "apps/frontend/playwright-report/",
      "apps/frontend/test-results/",
      "apps/frontend/.lighthouseci/",
      "docs/",
      ".claude/",
      ".agents/",
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Everything here runs under Bun or Node (scripts, configs, Playwright).
    languageOptions: {
      globals: { ...globals.node, Bun: "readonly" },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": unusedVars,
    },
  },
  {
    // The shared package runs in the browser bundle too: no Node globals.
    files: ["packages/shared/**/*.ts"],
    languageOptions: {
      globals: { ...globals["shared-node-browser"] },
    },
  },
  {
    // Playwright page callbacks (`page.evaluate`) run in the browser.
    files: ["apps/frontend/e2e/**/*.ts"],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
  },
  {
    // CommonJS tooling config (Lighthouse CI).
    files: ["**/*.cjs"],
    languageOptions: {
      sourceType: "commonjs",
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  }
);
