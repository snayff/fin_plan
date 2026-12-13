import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";
import { buildMember } from "../test/fixtures";

mock.module("../config/database", () => ({ prisma: prismaMock }));

import { exportService } from "./export.service";
import { AuthorizationError, NotFoundError } from "../utils/errors";

// Error paths only. Exporting real data is in export-import.db.test.ts.

beforeEach(() => resetPrismaMocks());

describe("exportService.buildExport", () => {
  it("rejects non-owners", async () => {
    prismaMock.member.findFirst.mockResolvedValue(buildMember({ role: "member" }));
    await expect(exportService.buildExport("household-1", "user-1")).rejects.toThrow(
      AuthorizationError
    );
  });

  it("rejects a household that no longer exists", async () => {
    prismaMock.member.findFirst.mockResolvedValue(buildMember({ role: "owner" }));
    prismaMock.household.findUnique.mockResolvedValue(null);
    await expect(exportService.buildExport("missing", "user-1")).rejects.toThrow(NotFoundError);
  });
});
