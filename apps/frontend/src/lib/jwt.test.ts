import { describe, it, expect } from "bun:test";
import { decodeAccessTokenExpMs } from "./jwt";

function base64url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function makeToken(payload: Record<string, unknown>): string {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  return `${header}.${base64url(JSON.stringify(payload))}.signature`;
}

describe("decodeAccessTokenExpMs", () => {
  const exp = Math.floor(Date.now() / 1000) + 900;

  it.each([
    ["a standard token", makeToken({ sub: "user-1", exp })],
    // base64url-specific characters (-, _) without padding
    ["a payload with base64url-specific characters", makeToken({ data: ">>>>???", exp })],
  ])("returns the exp claim in milliseconds for %s", (_name, token) => {
    expect(decodeAccessTokenExpMs(token)).toBe(exp * 1000);
  });

  it.each([
    ["the token has no exp claim", makeToken({ sub: "user-1" })],
    ["exp is not numeric", makeToken({ sub: "user-1", exp: "not-a-number" })],
    ["there are too many segments", "not.a.jwt.at.all"],
    ["there is only one segment", "only-one-segment"],
    ["the payload is not valid base64url JSON", "aaa.!!!.zzz"],
    ["the input is empty", ""],
  ])("returns null when %s", (_name, token) => {
    expect(decodeAccessTokenExpMs(token)).toBeNull();
  });
});
