import { describe, test, expect } from "bun:test";
import { fileURLToPath } from "node:url";

// Boots config/env.ts in a fresh subprocess with a crafted environment. The
// module validates process.env at import time, so the only faithful way to
// assert "production refuses this secret" is to actually import it with that
// env and observe whether the process exits non-zero.

// fileURLToPath (not URL#pathname) so Windows gets "C:\..." rather than "/C:/...".
const ENV_PATH = fileURLToPath(new URL("./env.ts", import.meta.url));
const BACKEND_DIR = fileURLToPath(new URL("../..", import.meta.url));

const strong = (label: string): string =>
  `${label}-strong-random-value-at-least-32-characters-long-xyz`;

const PROD_BASELINE: Record<string, string> = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://finplan:pw@localhost:5432/finplan_prod",
  JWT_SECRET: strong("jwt"),
  JWT_REFRESH_SECRET: strong("jwt-refresh"),
  COOKIE_SECRET: strong("cookie"),
  CSRF_SECRET: strong("csrf"),
};

function boot(overrides: Record<string, string | undefined>): {
  code: number | null;
  stderr: string;
} {
  // Start from a clean env (only PATH/HOME so bun itself can run) — never
  // inherit the test harness's NODE_ENV=test or its baseline secrets.
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    ...PROD_BASELINE,
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }

  // process.execPath is the running bun binary. Spawning plain "bun" can resolve
  // to a .cmd shim on Windows, which refuses arguments containing quotes.
  const proc = Bun.spawnSync(
    [process.execPath, "-e", `await import(${JSON.stringify(ENV_PATH)})`],
    {
      env,
      cwd: BACKEND_DIR,
      stdout: "pipe",
      stderr: "pipe",
    }
  );
  return { code: proc.exitCode, stderr: proc.stderr.toString() };
}

describe("env boot validation (production)", () => {
  test("boots with all-strong production secrets", () => {
    expect(boot({}).code).toBe(0);
  });

  test("refuses a weak COOKIE_SECRET in production", () => {
    const result = boot({ COOKIE_SECRET: "change-me-please-still-32-chars-long-xx" });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("COOKIE_SECRET");
  });

  test("refuses a missing COOKIE_SECRET in production", () => {
    const result = boot({ COOKIE_SECRET: undefined });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("COOKIE_SECRET");
  });

  test("refuses a too-short COOKIE_SECRET in production", () => {
    const result = boot({ COOKIE_SECRET: "short" });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("COOKIE_SECRET");
  });

  test("refuses the unedited .env.example placeholder in production", () => {
    const result = boot({ COOKIE_SECRET: "REPLACE_WITH_RANDOM_STRING_MINIMUM_32_CHARS" });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("COOKIE_SECRET");
  });

  test("refuses a weak CSRF_SECRET in production", () => {
    const result = boot({ CSRF_SECRET: "test-value-still-32-characters-long-xxxx" });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("CSRF_SECRET");
  });

  test("refuses a missing CSRF_SECRET in production", () => {
    const result = boot({ CSRF_SECRET: undefined });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("CSRF_SECRET");
  });

  test("refuses a too-short CSRF_SECRET in production", () => {
    const result = boot({ CSRF_SECRET: "short" });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("CSRF_SECRET");
  });

  test("still refuses a weak JWT_SECRET in production (regression)", () => {
    const result = boot({ JWT_SECRET: "secret-value-still-32-characters-long-xx" });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("JWT_SECRET");
  });
});

describe("env boot validation (non-production)", () => {
  test("permits a missing CSRF_SECRET outside production", () => {
    const result = boot({ NODE_ENV: "development", CSRF_SECRET: undefined });
    expect(result.code).toBe(0);
  });

  test("permits weak-looking secrets outside production", () => {
    // 'test' is a weak token, but the strength gate only applies in production.
    const result = boot({
      NODE_ENV: "development",
      COOKIE_SECRET: "test-cookie-secret-at-least-32-characters-long",
    });
    expect(result.code).toBe(0);
  });
});

describe("env boot validation (SMTP)", () => {
  test("boots with a complete SMTP configuration", () => {
    const result = boot({
      SMTP_HOST: "smtp.example.com",
      SMTP_USER: "mailer",
      SMTP_PASS: "smtp-password",
    });
    expect(result.code).toBe(0);
  });

  test("refuses a partial SMTP configuration and names what is missing", () => {
    const result = boot({ SMTP_HOST: "smtp.example.com" });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("SMTP is partially configured");
    expect(result.stderr).toContain("SMTP_USER, SMTP_PASS");
  });
});

// docker-compose.yml passes optional settings through as `${VAR:-}`, which sets
// them to "" when the deployment leaves them unset. An empty value must behave
// exactly like an absent one, so the defaults apply.
describe("env boot validation (empty values)", () => {
  const EMPTY_OPTIONALS = {
    SMTP_HOST: "",
    SMTP_PORT: "",
    SMTP_USER: "",
    SMTP_PASS: "",
    FROM_EMAIL: "",
    APP_URL: "",
    RATE_LIMIT_REDIS_URL: "",
    DATABASE_POOL_MAX: "",
    DATABASE_POOL_TIMEOUT_MS: "",
  };

  test("boots when optional settings are present but empty", () => {
    const result = boot(EMPTY_OPTIONALS);
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
  });

  test("applies the defaults for empty optional settings", () => {
    const env: Record<string, string> = {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      ...PROD_BASELINE,
      ...EMPTY_OPTIONALS,
    };
    const script = `const { config } = await import(${JSON.stringify(ENV_PATH)});
console.log(JSON.stringify({ port: config.SMTP_PORT, from: config.FROM_EMAIL, app: config.APP_URL, host: config.SMTP_HOST ?? null }));`;
    const proc = Bun.spawnSync([process.execPath, "-e", script], {
      env,
      cwd: BACKEND_DIR,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(proc.exitCode).toBe(0);
    expect(JSON.parse(proc.stdout.toString().trim())).toEqual({
      port: 587,
      from: "noreply@finplan.app",
      app: "http://localhost:3000",
      host: null,
    });
  });

  test("still refuses an empty required secret", () => {
    const result = boot({ JWT_SECRET: "" });
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("JWT_SECRET");
  });
});
