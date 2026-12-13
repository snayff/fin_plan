import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from "fastify";
import { apiContract, errorResponseSchema, type ApiRoute } from "@finplan/shared";
import { buildApp } from "../../app";

/**
 * Response-contract checks for journey tests.
 *
 * `enforceContract(app)` wraps `app.inject` so every response is parsed with
 * its route's schema from the shared `apiContract` (and every error with the
 * error envelope). A body that does not match, a 2xx from a route with no
 * contract entry, or a body on a 204 route throws, failing the test that made
 * the request. Journey tests run against a real database, so this checks what
 * the backend actually sends, not what a mock says it sends.
 */

interface CompiledRoute {
  key: ApiRoute;
  method: string;
  regex: RegExp;
  params: number;
}

const compiled: CompiledRoute[] = (Object.keys(apiContract) as ApiRoute[])
  .map((key) => {
    const [method, path] = key.split(" ") as [string, string];
    const source = path
      .split("/")
      .map((seg) => (seg.startsWith(":") ? "[^/]+" : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
      .join("/");
    return {
      key,
      method,
      regex: new RegExp(`^${source}$`),
      params: (path.match(/:/g) ?? []).length,
    };
  })
  // Static segments win over params, as in the router: `/households/export`
  // before `/households/:id`.
  .sort((a, b) => a.params - b.params);

/** The contract key a request resolves to, or undefined if none matches. */
export function matchRoute(method: string, url: string): ApiRoute | undefined {
  let path = url.split("?")[0]!;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  const upper = method.toUpperCase();
  return compiled.find((r) => r.method === upper && r.regex.test(path))?.key;
}

/** Why a response breaks the contract, or null when it keeps it. */
export function contractViolation(
  method: string,
  url: string,
  statusCode: number,
  rawBody: string
): string | null {
  const where = `${method.toUpperCase()} ${url} → ${statusCode}`;
  const body = rawBody === "" ? undefined : (JSON.parse(rawBody) as unknown);

  if (statusCode >= 400) {
    const parsed = errorResponseSchema.safeParse(body);
    return parsed.success ? null : `${where}: error body is not the error envelope: ${rawBody}`;
  }

  const key = matchRoute(method, url);
  if (!key) return `${where}: no response contract for this route (add it to apiContract)`;

  const parsed = apiContract[key].res.safeParse(body);
  if (parsed.success) return null;
  const issues = parsed.error.issues
    .slice(0, 5)
    .map((i) => `  ${i.path.join(".") || "(body)"}: ${i.message}`)
    .join("\n");
  return `${where}: body does not match ${key}\n${issues}`;
}

/** Make every `app.inject` call on this instance check the response contract. */
export function enforceContract(app: FastifyInstance): void {
  const inject = app.inject.bind(app) as (opts: InjectOptions) => Promise<LightMyRequestResponse>;
  const checked = async (opts: InjectOptions): Promise<LightMyRequestResponse> => {
    const res = await inject(opts);
    const url = typeof opts.url === "string" ? opts.url : String(opts.url ?? opts.path ?? "/");
    const violation = contractViolation(opts.method ?? "GET", url, res.statusCode, res.body);
    if (violation) throw new Error(`Response contract broken: ${violation}`);
    return res;
  };
  Object.defineProperty(app, "inject", { value: checked, configurable: true, writable: true });
}

/**
 * Builds the app and lists every route it registers, as contract keys
 * (`"GET /api/households/:id"`). HEAD and OPTIONS are left out, and a path
 * registered both with and without a trailing slash is listed once.
 */
export async function buildAppWithRouteList(): Promise<{ app: FastifyInstance; routes: string[] }> {
  const keys = new Set<string>();
  const app = await buildApp({
    onRoute: (route) => {
      const methods = Array.isArray(route.method) ? route.method : [route.method];
      const url =
        route.url.length > 1 && route.url.endsWith("/") ? route.url.slice(0, -1) : route.url;
      for (const method of methods) {
        if (method === "HEAD" || method === "OPTIONS") continue;
        keys.add(`${method} ${url}`);
      }
    },
  });
  await app.ready();
  return { app, routes: [...keys].sort() };
}
