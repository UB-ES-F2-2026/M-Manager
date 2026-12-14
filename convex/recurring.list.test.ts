/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { RecurrenceStatus } from "./lib/recurringStatus";
import schema from "./schema";

// US2.6 · «Moviments recurrents»: every recurring payment of the user, with its
// state, so the screen can group them into active, paused and finished.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const MARCH_15 = Date.UTC(2026, 2, 15);

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function signedInAs(t: TestConvex, name: string) {
  const userId = await t.run((ctx) => ctx.db.insert("users", { name }));
  return { userId, client: t.withIdentity({ subject: `${userId}|session` }) };
}

async function expectConvexError(promise: Promise<unknown>, expected: { code: string }) {
  const error: unknown = await promise.then(
    () => expect.fail(`Expected ${expected.code}`),
    (rejection: unknown) => rejection,
  );
  expect(error).toBeInstanceOf(ConvexError);
  const data: unknown = (error as { data: unknown }).data;
  const parsed: unknown = typeof data === "string" ? JSON.parse(data) : data;
  expect(parsed).toMatchObject(expected);
}

/**
 * Inserts a monthly expense and its rule directly, so the setup does not
 * depend on the mutations. Without `status` the rule is like one saved before US2.6.
 */
async function insertRule(
  t: TestConvex,
  userId: Id<"users">,
  concept: string,
  status?: RecurrenceStatus,
) {
  return t.run(async (ctx) => {
    const movement = {
      userId,
      type: "expense" as const,
      amountCents: 1000,
      category: "subscriptions" as const,
      concept,
    };
    const sourceTransactionId = await ctx.db.insert("transactions", {
      ...movement,
      date: MARCH_15,
    });
    const ruleId = await ctx.db.insert("recurringTransactions", {
      ...movement,
      sourceTransactionId,
      frequency: "monthly",
      dayOfMonth: 15,
      monthOfYear: 3,
      ...(status === undefined ? {} : { status }),
    });
    return { ruleId, sourceTransactionId };
  });
}

describe("US2.6 · list every recurring payment", () => {
  it("returns active, paused and finished payments with their status", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    await insertRule(t, ana.userId, "Gimnàs", "active");
    await insertRule(t, ana.userId, "Netflix", "paused");
    await insertRule(t, ana.userId, "Spotify", "finished");

    const payments = await ana.client.query(api.recurring.list, {});

    expect(payments.map(({ concept, status }) => ({ concept, status }))).toEqual([
      { concept: "Gimnàs", status: "active" },
      { concept: "Netflix", status: "paused" },
      { concept: "Spotify", status: "finished" },
    ]);
  });

  it("gives each payment the same data as get", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const { ruleId } = await insertRule(t, ana.userId, "Netflix", "paused");

    const [payment] = await ana.client.query(api.recurring.list, {});

    expect(payment).toEqual(
      await ana.client.query(api.recurring.get, { recurringId: String(ruleId) }),
    );
  });

  it("shows a rule saved before US2.6 (no status) as active", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    await insertRule(t, ana.userId, "Lloguer");

    const payments = await ana.client.query(api.recurring.list, {});

    expect(payments).toHaveLength(1);
    expect(payments[0].status).toBe("active");
  });

  it("sorts the payments by concept in Catalan order", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    for (const concept of ["Lloguer", "aigua", "Àpats", "Gimnàs"]) {
      await insertRule(t, ana.userId, concept);
    }

    const payments = await ana.client.query(api.recurring.list, {});

    expect(payments.map((payment) => payment.concept)).toEqual([
      "aigua",
      "Àpats",
      "Gimnàs",
      "Lloguer",
    ]);
  });

  it("only returns the caller's payments", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const biel = await signedInAs(t, "Biel");
    await insertRule(t, ana.userId, "Netflix");
    await insertRule(t, biel.userId, "Spotify");

    const payments = await ana.client.query(api.recurring.list, {});

    expect(payments.map((payment) => payment.concept)).toEqual(["Netflix"]);
  });

  it("returns an empty list when the user has no recurring payments", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");

    expect(await ana.client.query(api.recurring.list, {})).toEqual([]);
  });

  it("requires a signed-in user", async () => {
    const t = setup();

    await expectConvexError(t.query(api.recurring.list, {}), { code: "UNAUTHENTICATED" });
  });
});
