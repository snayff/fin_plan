import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { matchRoute } from "./contract";

/**
 * A small HTTP client over `app.inject` for journey tests: it keeps cookies
 * between calls (refresh token, CSRF secret), sends the CSRF header on every
 * state-changing request, and carries the bearer token once one is set.
 *
 * Routes are named by their contract key (`"GET /api/households/:id"`, as in
 * the shared `apiContract`) plus the values of their path params, so a test
 * says which route it means rather than building URLs by hand.
 */
export class ApiTestClient {
  private cookies = new Map<string, string>();
  private csrfToken: string | null = null;
  accessToken: string | null = null;

  constructor(private readonly app: FastifyInstance) {}

  async call(
    key: string,
    opts: {
      params?: Record<string, string | number>;
      query?: Record<string, string | number | boolean>;
      body?: unknown;
      /** Send no bearer token, even when one is set. */
      anonymous?: boolean;
    } = {}
  ): Promise<LightMyRequestResponse> {
    const [method, pattern] = splitKey(key);
    const url = fillPath(pattern, opts.params ?? {}) + queryString(opts.query);
    if (matchRoute(method, url) !== key) {
      throw new Error(`${method} ${url} does not resolve to "${key}" in the API contract`);
    }

    const headers: Record<string, string> = {};
    if (method !== "GET") {
      headers["x-csrf-token"] = await this.csrf();
    }
    if (this.accessToken && !opts.anonymous) {
      headers.authorization = `Bearer ${this.accessToken}`;
    }
    if (opts.body !== undefined) headers["content-type"] = "application/json";
    const cookie = this.cookieHeader();
    if (cookie) headers.cookie = cookie;

    const res = await this.app.inject({
      method: method as "GET",
      url,
      headers,
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
    this.storeCookies(res);
    return res;
  }

  private async csrf(): Promise<string> {
    if (this.csrfToken) return this.csrfToken;
    const res = await this.app.inject({
      method: "GET",
      url: "/api/auth/csrf-token",
      headers: this.cookieHeader() ? { cookie: this.cookieHeader() } : {},
    });
    this.storeCookies(res);
    this.csrfToken = (JSON.parse(res.body) as { csrfToken: string }).csrfToken;
    return this.csrfToken;
  }

  private cookieHeader(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private storeCookies(res: LightMyRequestResponse): void {
    const raw = res.headers["set-cookie"];
    const list = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
    for (const c of list) {
      const pair = c.split(";")[0]!;
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      if (value === "" || /expires=Thu, 01 Jan 1970/i.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}

export function splitKey(key: string): [string, string] {
  const space = key.indexOf(" ");
  return [key.slice(0, space), key.slice(space + 1)];
}

function fillPath(pattern: string, params: Record<string, string | number>): string {
  return pattern.replace(/:([A-Za-z]+)/g, (_m, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`Missing path param "${name}" for ${pattern}`);
    return encodeURIComponent(String(value));
  });
}

function queryString(query?: Record<string, string | number | boolean>): string {
  if (!query) return "";
  const qs = new URLSearchParams(
    Object.entries(query).map(([k, v]): [string, string] => [k, String(v)])
  );
  return `?${qs.toString()}`;
}
