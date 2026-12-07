// apps/frontend/src/test/msw/contract.ts
//
// MSW handlers built from the shared API contract. A handler names its route
// by the contract key ("GET /api/settings"), and the body it serves is parsed
// against that route's schema, so a fixture that drifts from the wire shape
// fails the test that uses it instead of passing against a shape the backend
// never sends.
import { http, HttpResponse, type HttpResponseResolver, type PathParams } from "msw";
import {
  apiContract,
  errorResponseSchema,
  type ApiResponse,
  type ApiRoute,
} from "@finplan/shared";

/** The API origin the frontend's apiClient uses under test (see setup.ts). */
export const API_BASE = "http://localhost:3001";

type Method = "get" | "post" | "put" | "patch" | "delete";

function splitKey(key: ApiRoute): { method: Method; path: string } {
  const [method, path] = key.split(" ") as [string, string];
  return { method: method.toLowerCase() as Method, path: `${API_BASE}${path}` };
}

/** Parse a body against the route's schema; throws a readable error on drift. */
export function parseFor<K extends ApiRoute>(key: K, body: unknown): ApiResponse<K> {
  const result = apiContract[key].safeParse(body);
  if (!result.success) {
    throw new Error(
      `MSW fixture for "${key}" does not match the API contract:\n${result.error.message}`
    );
  }
  return result.data as ApiResponse<K>;
}

function respond<K extends ApiRoute>(key: K, body: ApiResponse<K>, status?: number) {
  const parsed = parseFor(key, body);
  if (parsed === undefined) return new HttpResponse(null, { status: status ?? 204 });
  return HttpResponse.json(parsed as never, { status: status ?? 200 });
}

interface ResolverInfo {
  request: Request;
  params: PathParams;
}

/**
 * A handler for one contract route.
 *
 * - `body` is the success body, or a function of the request that returns it
 *   (sync or async). It is validated against the route's schema every time it
 *   is served. Routes whose contract is `noContent` take `undefined` and
 *   answer 204.
 * - `status` overrides the success status (e.g. 201 for a create).
 */
export function mockRoute<K extends ApiRoute>(
  key: K,
  body: ApiResponse<K> | ((info: ResolverInfo) => ApiResponse<K> | Promise<ApiResponse<K>>),
  opts: { status?: number } = {}
) {
  const { method, path } = splitKey(key);
  const resolver: HttpResponseResolver = async ({ request, params }) => {
    const value =
      typeof body === "function"
        ? await (body as (info: ResolverInfo) => ApiResponse<K> | Promise<ApiResponse<K>>)({
            request,
            params,
          })
        : body;
    return respond(key, value, opts.status);
  };
  return http[method](path, resolver);
}

/** A handler that answers a contract route with an error body (validated too). */
export function mockError(
  key: ApiRoute,
  status: number,
  message: string,
  code = "ERROR"
) {
  const { method, path } = splitKey(key);
  const body = errorResponseSchema.parse({ error: { code, message } });
  return http[method](path, () => HttpResponse.json(body, { status }));
}
