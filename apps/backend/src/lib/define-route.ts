import type { FastifyInstance, FastifyReply, FastifyRequest, RouteShorthandOptions } from "fastify";
import {
  apiContract,
  paramsSchema,
  splitRoute,
  type ApiContractEntry,
  type ApiParsed,
  type ApiRoute,
} from "@finplan/shared";

export interface RouteInput<K extends ApiRoute> {
  req: FastifyRequest;
  reply: FastifyReply;
  params: ApiParsed<K, "params">;
  query: ApiParsed<K, "query">;
  body: ApiParsed<K, "body">;
}

/**
 * Register a route from the shared `apiContract`. The key names the method and
 * the full path; the path is registered relative to the plugin's prefix. The
 * route's params (see `paramsSchema`), `query` and `body` schemas are parsed before the handler
 * runs (a `ZodError` reaches the error handler as a 400). An input the contract
 * has no schema for is passed through raw.
 *
 * Auth (`preHandler`), rate limits and other route options are passed as
 * `opts`, exactly as with `fastify.get(...)`.
 */
export function defineRoute<K extends ApiRoute>(
  fastify: FastifyInstance,
  key: K,
  opts: RouteShorthandOptions,
  handler: (input: RouteInput<K>) => Promise<unknown>
): void {
  const { method, path } = splitRoute(key);
  if (!path.startsWith(fastify.prefix)) {
    throw new Error(`Route "${key}" is outside the plugin prefix "${fastify.prefix}"`);
  }
  const entry: ApiContractEntry = apiContract[key];
  const params = paramsSchema(key);
  const parse = (schema: ApiContractEntry["body"], value: unknown) =>
    schema ? schema.parse(value) : value;

  fastify.route({
    ...opts,
    method,
    url: path.slice(fastify.prefix.length) || "/",
    handler: (req, reply) =>
      handler({
        req,
        reply,
        params: parse(params, req.params),
        query: parse(entry.query, req.query),
        body: parse(entry.body, req.body),
      } as RouteInput<K>),
  });
}
