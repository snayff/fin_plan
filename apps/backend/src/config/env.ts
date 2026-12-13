import { z } from "zod";

// Example/weak values rejected in production for every secret below.
// "replace" catches the REPLACE_WITH_… placeholders shipped in .env.example.
const WEAK_SECRETS = [
  "your-super-secret",
  "change-this",
  "change-me",
  "replace",
  "example",
  "test",
  "development",
  "password",
  "secret",
];

const isWeakSecret = (val: string): boolean =>
  WEAK_SECRETS.some((weak) => val.toLowerCase().includes(weak));

/** A required secret (min 32 chars) that must not be a weak/example value in production. */
const strongSecret = (name: string) =>
  z
    .string()
    .min(32)
    .refine((val) => process.env.NODE_ENV !== "production" || !isWeakSecret(val), {
      message: `${name} must be a strong random string in production. Generate with: openssl rand -base64 64`,
    });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.string().default("3001").transform(Number),

  // Database
  DATABASE_URL: z.string().url(),

  // JWT
  JWT_SECRET: strongSecret("JWT_SECRET"),
  JWT_REFRESH_SECRET: strongSecret("JWT_REFRESH_SECRET"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),

  // Cookie Security
  COOKIE_SECRET: strongSecret("COOKIE_SECRET"),

  // CSRF Protection. Required and strong in production: checked on the whole
  // object below, because zod skips an optional field's refinement when the
  // key is absent.
  CSRF_SECRET: z.string().min(32).optional(),

  // CORS
  CORS_ORIGIN: z.string().default("http://localhost:3000"),

  // Rate Limiting
  // Enabled by default so production (and any env that doesn't opt out) is protected.
  // Set RATE_LIMIT_ENABLED=false in dev/E2E, where the whole browser suite shares one
  // source IP through the Vite proxy and would otherwise exhaust the per-IP auth caps.
  RATE_LIMIT_ENABLED: z
    .string()
    .default("true")
    .transform((v) => v !== "false"),
  RATE_LIMIT_MAX: z.string().default("500").transform(Number),
  RATE_LIMIT_TIME_WINDOW: z.string().default("15m"),
  // Optional shared store for rate-limit counters. The default @fastify/rate-limit
  // store is in-memory and therefore per-process, so under N replicas each auth
  // cap effectively multiplies by N. Set this to a redis:// (or rediss://) URL to
  // back the limiter with Redis and enforce one global bucket across instances.
  // When unset, the in-memory store is used (unchanged single-process behaviour).
  RATE_LIMIT_REDIS_URL: z.string().url().optional(),

  // Email (SMTP)
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().default("587").transform(Number),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  FROM_EMAIL: z.string().email().default("noreply@finplan.app"),
  APP_URL: z.string().url().default("http://localhost:3000"),
});

// SMTP settings are all-or-nothing. A partial set would look configured to an
// operator but could never send, so refuse to boot rather than fail quietly
// at the first password reset.
const SMTP_KEYS = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"] as const;
const validatedEnvSchema = envSchema.superRefine((env, ctx) => {
  if (
    process.env.NODE_ENV === "production" &&
    (env.CSRF_SECRET === undefined || isWeakSecret(env.CSRF_SECRET))
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["CSRF_SECRET"],
      message:
        "CSRF_SECRET is required in production (min 32 chars) and must be a strong random string. Generate with: openssl rand -base64 64",
    });
  }
  const set = SMTP_KEYS.filter((key) => Boolean(env[key]));
  if (set.length > 0 && set.length < SMTP_KEYS.length) {
    const missing = SMTP_KEYS.filter((key) => !env[key]);
    ctx.addIssue({
      code: "custom",
      path: [missing.join("/")],
      message: `SMTP is partially configured: set ${missing.join(", ")} as well, or unset all of ${SMTP_KEYS.join(", ")}`,
    });
  }
});

export type Env = z.infer<typeof envSchema>;

/**
 * process.env without empty values. docker-compose.yml passes optional
 * settings through as `${VAR:-}`, which yields "" when the deployment leaves
 * them unset; treating "" as absent lets the schema defaults apply instead of
 * failing validation (an empty FROM_EMAIL is not an email). A required value
 * that is empty is still reported as missing.
 */
function definedEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== ""
    )
  );
}

function validateEnv(): Env {
  try {
    return validatedEnvSchema.parse(definedEnv());
  } catch (error) {
    if (error instanceof z.ZodError) {
      const missingVars = error.issues.map((err) => err.path.join(".")).join(", ");
      const details = error.issues.filter((err) => err.code === "custom").map((err) => err.message);
      throw new Error(
        [`Missing or invalid environment variables: ${missingVars}`, ...details].join(". "),
        { cause: error }
      );
    }
    throw error;
  }
}

export const config = validateEnv();
