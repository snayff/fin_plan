import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database", () => ({ prisma: prismaMock }));

import { importService } from "./import.service";

beforeEach(() => resetPrismaMocks());

describe("importService.validateImportData — duplicate members", () => {
  it("rejects an export that repeats a member name", () => {
    const result = importService.validateImportData({
      schemaVersion: 2,
      members: [{ name: "Alex" }, { name: "Alex" }],
    });
    expect(result.valid).toBe(false);
    expect(result.errors?.join(" ")).toMatch(/Duplicate member names/i);
  });
});
