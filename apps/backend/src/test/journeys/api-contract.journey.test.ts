import { describe, it, expect, beforeAll, afterAll, beforeEach } from "bun:test";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { apiContract } from "@finplan/shared";
import { truncateAllTables } from "../helpers/test-db";
import { ApiTestClient } from "../helpers/api-client";
import { buildApp } from "../../app";
import { enforceContract } from "../helpers/contract";
import { authService } from "../../services/auth.service";

/**
 * Calls every route once against a real database. `enforceContract` parses
 * each response with its route's schema from the shared `apiContract`, so a
 * route whose body drifts from its schema fails here. The other journeys run
 * under the same check.
 */

/** Routes this journey does not call, and why. */
const NOT_CALLED: Record<string, string> = {
  "POST /api/households/import/restore/:backupId": "undo-import route, due for removal",
};

// One journey of ~150 sequential requests against a real database, each step
// using what the one before created. It takes about 5 s on an idle machine, the
// default per-test limit, so it gets a stated allowance rather than being split
// into tests that depend on each other's order.
const JOURNEY_TIMEOUT_MS = 30_000;

describe("API contract journey", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp();
    enforceContract(app);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await truncateAllTables();
  });

  it(
    "every route returns a body that matches its response contract",
    async () => {
      const owner = new ApiTestClient(app);
      const called = new Set<string>();
      const call = async (
        client: ApiTestClient,
        key: string,
        opts: Parameters<ApiTestClient["call"]>[1] = {}
      ): Promise<LightMyRequestResponse> => {
        const res = await client.call(key, opts);
        if (res.statusCode >= 400) throw new Error(`${key} → ${res.statusCode}: ${res.body}`);
        called.add(key);
        return res;
      };
      const json = <T = any>(res: LightMyRequestResponse): T => JSON.parse(res.body) as T;
      const year = new Date().getUTCFullYear();

      // ── Auth and household ────────────────────────────────────────────────
      await call(owner, "GET /health");
      await call(owner, "GET /api/auth/csrf-token");
      const reg = json(
        await call(owner, "POST /api/auth/register", {
          body: { email: "owner@test.com", password: "SecurePass123!", name: "Jane Smith" },
        })
      );
      owner.accessToken = reg.accessToken;
      const household = json(
        await call(owner, "POST /api/households", { body: { name: "Smith household" } })
      );
      const hh = household.id as string;
      const login = json(
        await call(owner, "POST /api/auth/login", {
          body: { email: "owner@test.com", password: "SecurePass123!", rememberMe: true },
        })
      );
      owner.accessToken = login.accessToken;
      owner.accessToken = json(
        await call(owner, "POST /api/auth/refresh", { body: {} })
      ).accessToken;
      await call(owner, "GET /api/auth/me");
      await call(owner, "PATCH /api/auth/me", { body: { name: "Jane Q Smith" } });
      await call(owner, "GET /api/auth/sessions");

      await call(owner, "GET /api/households");
      await call(owner, "PATCH /api/households/:id", {
        params: { id: hh },
        body: { name: "Smith family" },
      });

      // Invite a second person, who accepts with a new account.
      const invite = json(
        await call(owner, "POST /api/households/:id/invite", {
          params: { id: hh },
          body: { email: "member@test.com", name: "John Smith", role: "member" },
        })
      );
      await call(owner, "GET /api/auth/invite/:token", { params: { token: invite.token } });
      await call(owner, "GET /api/households/:id", { params: { id: hh } });
      const member = new ApiTestClient(app);
      const accepted = json(
        await call(member, "POST /api/auth/invite/:token/accept", {
          params: { token: invite.token },
          body: { name: "John Smith", email: "member@test.com", password: "SecurePass123!" },
        })
      );
      member.accessToken = accepted.accessToken;

      // A third person is invited and joins with an existing account.
      const third = new ApiTestClient(app);
      third.accessToken = json(
        await call(third, "POST /api/auth/register", {
          body: { email: "third@test.com", password: "SecurePass123!", name: "Sam Smith" },
        })
      ).accessToken;
      const invite2 = json(
        await call(owner, "POST /api/households/:id/invite", {
          params: { id: hh },
          body: { email: "third@test.com", name: "Sam Smith" },
        })
      );
      await call(third, "POST /api/auth/invite/:token/join", { params: { token: invite2.token } });
      // A pending invite to cancel later.
      await call(owner, "POST /api/households/:id/invite", {
        params: { id: hh },
        body: { email: "pending@test.com", name: "Pat Smith" },
      });
      const details = json(await call(owner, "GET /api/households/:id", { params: { id: hh } }));

      await call(owner, "PATCH /api/households/:householdId/members/:userId/role", {
        params: { householdId: hh, userId: accepted.user.id },
        body: { role: "admin" },
      });
      const profiles = json<any[]>(
        await call(owner, "GET /api/households/:id/member-profiles", { params: { id: hh } })
      );
      const ownerMember = profiles.find((p) => p.userId === reg.user.id);
      const child = json(
        await call(owner, "POST /api/households/:id/member-profiles", {
          params: { id: hh },
          body: { name: "Alex Smith", dateOfBirth: "2015-06-01T00:00:00.000Z" },
        })
      );
      await call(owner, "PATCH /api/households/:id/member-profiles/:memberId", {
        params: { id: hh, memberId: child.id },
        body: { retirementYear: 2080 },
      });

      // ── Settings ──────────────────────────────────────────────────────────
      await call(owner, "GET /api/settings");
      await call(owner, "PATCH /api/settings", { body: { showPence: true } });

      // ── Waterfall ─────────────────────────────────────────────────────────
      const incomeSubs = json<any[]>(
        await call(owner, "GET /api/waterfall/subcategories/:tier", { params: { tier: "income" } })
      );
      const committedSubs = json<any[]>(
        await call(owner, "GET /api/waterfall/subcategories/:tier", {
          params: { tier: "committed" },
        })
      );
      const discSubs = json<any[]>(
        await call(owner, "GET /api/waterfall/subcategories/:tier", {
          params: { tier: "discretionary" },
        })
      );
      await call(owner, "GET /api/waterfall/subcategories/:tier/counts", {
        params: { tier: "committed" },
      });

      const income = json(
        await call(owner, "POST /api/waterfall/income", {
          body: {
            name: "Salary",
            amount: 3000,
            frequency: "monthly",
            incomeType: "salary",
            dueDate: `${year}-01-25`,
            memberId: ownerMember.id,
            subcategoryId: incomeSubs[0].id,
          },
        })
      );
      await call(owner, "GET /api/waterfall/income");
      await call(owner, "PATCH /api/waterfall/income/:id", {
        params: { id: income.id },
        body: { notes: "Main job" },
      });
      await call(owner, "POST /api/waterfall/income/:id/confirm", { params: { id: income.id } });

      const bill = json(
        await call(owner, "POST /api/waterfall/committed", {
          body: {
            name: "Rent",
            amount: 1000,
            subcategoryId: committedSubs[0].id,
            dueDate: `${year}-01-01`,
          },
        })
      );
      await call(owner, "GET /api/waterfall/committed");
      await call(owner, "PATCH /api/waterfall/committed/:id", {
        params: { id: bill.id },
        body: { amount: 1050 },
      });
      await call(owner, "POST /api/waterfall/committed/:id/confirm", { params: { id: bill.id } });

      const yearly = json(
        await call(owner, "POST /api/waterfall/yearly", {
          body: {
            name: "Insurance",
            amount: 600,
            subcategoryId: committedSubs[0].id,
            dueDate: `${year}-09-01`,
          },
        })
      );
      await call(owner, "GET /api/waterfall/yearly");
      await call(owner, "PATCH /api/waterfall/yearly/:id", {
        params: { id: yearly.id },
        body: { name: "Home insurance" },
      });
      await call(owner, "POST /api/waterfall/yearly/:id/confirm", { params: { id: yearly.id } });

      const disc = json(
        await call(owner, "POST /api/waterfall/discretionary", {
          body: { name: "Groceries", amount: 400, subcategoryId: discSubs[0].id },
        })
      );
      await call(owner, "GET /api/waterfall/discretionary");
      await call(owner, "PATCH /api/waterfall/discretionary/:id", {
        params: { id: disc.id },
        body: { amount: 450 },
      });
      await call(owner, "POST /api/waterfall/discretionary/:id/confirm", {
        params: { id: disc.id },
      });

      // ── Assets and accounts ───────────────────────────────────────────────
      const asset = json(
        await call(owner, "POST /api/assets/assets", {
          body: { name: "House", type: "Property", initialValue: 250000 },
        })
      );
      await call(owner, "GET /api/assets/assets/:type", { params: { type: "Property" } });
      await call(owner, "PATCH /api/assets/assets/:id", {
        params: { id: asset.id },
        body: { growthRatePct: 3 },
      });
      await call(owner, "POST /api/assets/assets/:id/balance", {
        params: { id: asset.id },
        body: { value: 260000, date: `${year}-01-02` },
      });
      // Balance history: list, correct one entry, remove a throwaway entry.
      const assetExtra = json(
        await call(owner, "POST /api/assets/assets/:id/balance", {
          params: { id: asset.id },
          body: { value: 1, date: `${year}-01-01` },
        })
      );
      const assetHistory = json<{ id: string }[]>(
        await call(owner, "GET /api/assets/assets/:id/balances", { params: { id: asset.id } })
      );
      await call(owner, "PATCH /api/assets/assets/:id/balances/:balanceId", {
        params: { id: asset.id, balanceId: assetHistory[0]!.id },
        body: { note: "Corrected" },
      });
      await call(owner, "DELETE /api/assets/assets/:id/balances/:balanceId", {
        params: { id: asset.id, balanceId: assetExtra.id },
      });
      await call(owner, "POST /api/assets/assets/:id/confirm", { params: { id: asset.id } });

      const account = json(
        await call(owner, "POST /api/assets/accounts", {
          body: {
            name: "Easy saver",
            type: "Savings",
            memberId: ownerMember.id,
            isISA: true,
            initialValue: 5000,
          },
        })
      );
      const current = json(
        await call(owner, "POST /api/assets/accounts", {
          body: { name: "Joint current", type: "Current", initialValue: 1500 },
        })
      );
      await call(owner, "GET /api/assets/accounts/:type", { params: { type: "Savings" } });
      await call(owner, "PATCH /api/assets/accounts/:id", {
        params: { id: account.id },
        body: { monthlyContributionLimit: 500 },
      });
      await call(owner, "POST /api/assets/accounts/:id/balance", {
        params: { id: account.id },
        body: { value: 5200, date: `${year}-01-02` },
      });
      // Balance history: list, correct one entry, remove a throwaway entry.
      const accountExtra = json(
        await call(owner, "POST /api/assets/accounts/:id/balance", {
          params: { id: account.id },
          body: { value: 1, date: `${year}-01-01` },
        })
      );
      const accountHistory = json<{ id: string }[]>(
        await call(owner, "GET /api/assets/accounts/:id/balances", { params: { id: account.id } })
      );
      await call(owner, "PATCH /api/assets/accounts/:id/balances/:balanceId", {
        params: { id: account.id, balanceId: accountHistory[0]!.id },
        body: { note: "Corrected" },
      });
      await call(owner, "DELETE /api/assets/accounts/:id/balances/:balanceId", {
        params: { id: account.id, balanceId: accountExtra.id },
      });
      await call(owner, "POST /api/assets/accounts/:id/confirm", { params: { id: account.id } });
      await call(owner, "GET /api/assets/accounts/isa-allowance");
      await call(owner, "GET /api/assets/summary");

      const savings = json(
        await call(owner, "POST /api/waterfall/savings", {
          body: {
            name: "ISA saving",
            amount: 200,
            subcategoryId: discSubs.find((s) => s.name === "Savings")!.id,
            linkedAccountId: account.id,
          },
        })
      );
      await call(owner, "GET /api/waterfall/savings");
      await call(owner, "PATCH /api/waterfall/savings/:id", {
        params: { id: savings.id },
        body: { amount: 250 },
      });
      await call(owner, "POST /api/waterfall/savings/:id/confirm", { params: { id: savings.id } });

      await call(owner, "GET /api/waterfall");
      await call(owner, "GET /api/waterfall/financial-summary");
      await call(owner, "GET /api/waterfall/history/:type/:id", {
        params: { type: "income_source", id: income.id },
      });
      await call(owner, "POST /api/waterfall/confirm-batch", {
        body: { items: [{ type: "committed_item", id: bill.id }] },
      });
      const periods = json<any[]>(
        await call(owner, "GET /api/waterfall/periods/:itemType/:itemId", {
          params: { itemType: "committed_item", itemId: bill.id },
        })
      );
      const period = json(
        await call(owner, "POST /api/waterfall/periods", {
          body: {
            itemType: "committed_item",
            itemId: bill.id,
            startDate: `${year + 1}-01-01`,
            amount: 1100,
          },
        })
      );
      await call(owner, "PATCH /api/waterfall/periods/:id", {
        params: { id: period.id },
        body: { amount: 1150 },
      });
      await call(owner, "DELETE /api/waterfall/periods/:id", { params: { id: period.id } });
      expect(periods.length).toBeGreaterThan(0);

      const newSub = json(
        await call(owner, "POST /api/waterfall/subcategories/:tier", {
          params: { tier: "discretionary" },
          body: { name: "Hobbies" },
        })
      );
      const allDisc = json<any[]>(
        await call(owner, "GET /api/waterfall/subcategories/:tier", {
          params: { tier: "discretionary" },
        })
      );
      await call(owner, "PUT /api/waterfall/subcategories/:tier", {
        params: { tier: "discretionary" },
        body: {
          subcategories: [
            ...allDisc.filter((s) => s.name !== "Other"),
            ...allDisc.filter((s) => s.name === "Other"),
          ].map((s, i) => ({ id: s.id, name: s.name, sortOrder: i })),
          reassignments: [],
        },
      });
      expect(newSub.id).toBeDefined();

      // ── Cashflow, forecast, search ────────────────────────────────────────
      await call(owner, "GET /api/cashflow/projection", { query: { monthCount: 3 } });
      await call(owner, "GET /api/cashflow/month", {
        query: { year, month: new Date().getUTCMonth() + 1 },
      });
      await call(owner, "GET /api/cashflow/shortfall");
      await call(owner, "GET /api/cashflow/linkable-accounts");
      await call(owner, "PATCH /api/cashflow/linkable-accounts/:accountId", {
        params: { accountId: current.id },
        body: { isCashflowLinked: true },
      });
      await call(owner, "POST /api/cashflow/linkable-accounts/bulk", {
        body: { updates: [{ accountId: current.id, isCashflowLinked: false }] },
      });
      await call(owner, "GET /api/forecast", { query: { horizonYears: 10 } });
      await call(owner, "GET /api/search", { query: { q: "Rent" } });

      // ── Planner ───────────────────────────────────────────────────────────
      const purchase = json(
        await call(owner, "POST /api/planner/purchases", {
          body: { name: "Sofa", estimatedCost: 800, priority: "medium" },
        })
      );
      await call(owner, "GET /api/planner/purchases");
      await call(owner, "PATCH /api/planner/purchases/:id", {
        params: { id: purchase.id },
        body: { comment: "Spring sale" },
      });
      await call(owner, "GET /api/planner/budget/:year", { params: { year } });
      await call(owner, "PUT /api/planner/budget/:year", {
        params: { year },
        body: { purchaseBudget: 2000 },
      });
      await call(owner, "DELETE /api/planner/purchases/:id", { params: { id: purchase.id } });

      // ── Gifts ─────────────────────────────────────────────────────────────
      await call(owner, "GET /api/gifts/settings");
      await call(owner, "GET /api/gifts/state", { query: { year } });
      const person = json(
        await call(owner, "POST /api/gifts/people", { body: { name: "Grandma Smith" } })
      );
      await call(owner, "PATCH /api/gifts/people/:id", {
        params: { id: person.id },
        body: { notes: "Likes gardening" },
      });
      const event = json(
        await call(owner, "POST /api/gifts/events", {
          body: { name: "Anniversary", dateType: "shared", dateMonth: 6, dateDay: 12 },
        })
      );
      await call(owner, "PATCH /api/gifts/events/:id", {
        params: { id: event.id },
        body: { name: "Wedding anniversary" },
      });
      await call(owner, "PUT /api/gifts/allocations/:personId/:eventId/:year", {
        params: { personId: person.id, eventId: event.id, year },
        body: { planned: 50 },
      });
      await call(owner, "POST /api/gifts/allocations/bulk", {
        body: { cells: [{ personId: person.id, eventId: event.id, year, planned: 60 }] },
      });
      await call(owner, "GET /api/gifts/people/:id", {
        params: { id: person.id },
        query: { year },
      });
      await call(owner, "GET /api/gifts/upcoming", { query: { year } });
      await call(owner, "GET /api/gifts/years");
      await call(owner, "GET /api/gifts/config/people", { query: { year } });
      await call(owner, "GET /api/gifts/config/events");
      await call(owner, "GET /api/gifts/config/quick-add-matrix", { query: { year } });
      await call(owner, "PUT /api/gifts/budget/:year", {
        params: { year },
        body: { annualBudget: 500 },
      });
      await call(owner, "PUT /api/gifts/mode", { body: { mode: "synced" } });
      await call(owner, "DELETE /api/gifts/rollover-banner/:year", { params: { year } });
      await call(owner, "DELETE /api/gifts/events/:id", { params: { id: event.id } });
      await call(owner, "DELETE /api/gifts/people/:id", { params: { id: person.id } });

      // ── Snapshots and review session ──────────────────────────────────────
      const snapshot = json(
        await call(owner, "POST /api/snapshots", { body: { name: "Start of year" } })
      );
      await call(owner, "GET /api/snapshots");
      await call(owner, "GET /api/snapshots/:id", { params: { id: snapshot.id } });
      await call(owner, "PATCH /api/snapshots/:id", {
        params: { id: snapshot.id },
        body: { name: "January" },
      });
      await call(owner, "DELETE /api/snapshots/:id", { params: { id: snapshot.id } });

      await call(owner, "GET /api/review-session");
      await call(owner, "POST /api/review-session");
      await call(owner, "GET /api/review-session");
      await call(owner, "PATCH /api/review-session", { body: { currentStep: 1 } });
      await call(owner, "DELETE /api/review-session");

      // ── Audit and security activity ───────────────────────────────────────
      await call(owner, "GET /api/audit-log", { query: { limit: 5 } });
      await call(owner, "GET /api/security-activity", { query: { limit: 5 } });

      // ── Export and import ─────────────────────────────────────────────────
      const exported = json(await call(owner, "GET /api/households/export"));
      await call(owner, "POST /api/households/validate-import", { body: exported });
      // A new user imports the export as a household of their own. (The undo
      // route, POST /api/households/import/restore/:backupId, is not exercised:
      // it is due for removal.)
      const importer = new ApiTestClient(app);
      importer.accessToken = json(
        await call(importer, "POST /api/auth/register", {
          body: { email: "importer@test.com", password: "SecurePass123!", name: "Kim Smith" },
        })
      ).accessToken;
      await call(importer, "POST /api/households", { body: { name: "Kim's household" } });
      await call(importer, "POST /api/households/import", {
        query: { mode: "create_new" },
        body: exported,
      });

      // ── Deletes and exits ─────────────────────────────────────────────────
      await call(owner, "DELETE /api/waterfall/savings/:id", { params: { id: savings.id } });
      await call(owner, "DELETE /api/waterfall/discretionary/:id", { params: { id: disc.id } });
      await call(owner, "DELETE /api/waterfall/yearly/:id", { params: { id: yearly.id } });
      await call(owner, "DELETE /api/waterfall/committed/:id", { params: { id: bill.id } });
      await call(owner, "DELETE /api/waterfall/income/:id", { params: { id: income.id } });
      await call(owner, "POST /api/waterfall/subcategories/reset", {
        body: { tier: "discretionary", reassignments: [] },
      });
      await call(owner, "DELETE /api/waterfall/all", { body: { confirm: true } });
      await call(owner, "DELETE /api/assets/assets/:id", { params: { id: asset.id } });
      await call(owner, "DELETE /api/assets/accounts/:id", { params: { id: current.id } });

      await call(owner, "DELETE /api/households/:id/member-profiles/:memberId", {
        params: { id: hh, memberId: child.id },
      });
      const pending = (details.invites as any[]).find((i) => i.email === "pending@test.com");
      await call(owner, "DELETE /api/households/:id/invites/:inviteId", {
        params: { id: hh, inviteId: pending.id },
      });
      const thirdUserId = json(await call(third, "GET /api/auth/me")).id;
      const thirdMemberId = profiles.find((p) => p.userId === thirdUserId).id;
      await call(owner, "DELETE /api/households/:id/members/:memberId", {
        params: { id: hh, memberId: thirdMemberId },
      });

      // The member makes a second household, switches back, then leaves the first.
      const own = json(
        await call(member, "POST /api/households", { body: { name: "John's household" } })
      );
      await call(member, "POST /api/households/:id/switch", { params: { id: hh } });
      await call(member, "DELETE /api/households/:id/leave", { params: { id: hh } });
      await call(member, "POST /api/households/:id/switch", { params: { id: own.id } });
      await call(member, "DELETE /api/households/:id", { params: { id: own.id } });

      await call(owner, "POST /api/auth/change-password", {
        body: { currentPassword: "SecurePass123!", newPassword: "EvenMoreSecure456!" },
      });
      await call(owner, "POST /api/auth/forgot-password", {
        anonymous: true,
        body: { email: "owner@test.com" },
      });
      // The reset email is not sent in tests; issue the token directly.
      const reset = await authService.createPasswordResetToken("owner@test.com");
      await call(owner, "POST /api/auth/reset-password", {
        anonymous: true,
        body: { token: reset!.token, newPassword: "ResetPassword789!" },
      });

      const sessions = json(await call(third, "GET /api/auth/sessions")).sessions;
      await call(third, "DELETE /api/auth/sessions/:familyId", {
        params: { familyId: sessions[0].familyId },
      });
      const third2 = new ApiTestClient(app);
      third2.accessToken = json(
        await call(third2, "POST /api/auth/login", {
          body: { email: "third@test.com", password: "SecurePass123!" },
        })
      ).accessToken;
      await call(third2, "DELETE /api/auth/sessions");
      await call(third2, "POST /api/auth/logout", { body: {} });

      const uncalled = Object.keys(apiContract).filter((key) => !called.has(key));
      expect(uncalled).toEqual(Object.keys(NOT_CALLED));
    },
    JOURNEY_TIMEOUT_MS
  );
});
