// apps/frontend/src/test/msw/server.ts
import { setupServer } from "msw/node";
import { handlers } from "./handlers";

export const server = setupServer(...handlers);

/**
 * Requests that reached no handler, and handlers that threw (e.g. a fixture
 * that failed its schema), since the last test. setup.ts fails the test that
 * made them.
 */
export const mswProblems: string[] = [];

server.events.on("request:unhandled", ({ request }) => {
  mswProblems.push(`no handler for ${request.method} ${request.url}`);
});
server.events.on("unhandledException", ({ request, error }) => {
  mswProblems.push(`handler for ${request.method} ${request.url} threw: ${error.message}`);
});
