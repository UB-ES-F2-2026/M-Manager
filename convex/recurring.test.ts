/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { DAY_OF_MONTH_MESSAGE } from "./lib/recurrenceFrequencies";
import schema from "./schema";

// US2.5 · Recurring movements: rules from the form, upcoming payments, daily cron.
// US2.6 · Movements linked to the rule that created them.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const RENT = {
  type: "expense" as const,
  amountCents: 75000,
  date: Date.UTC(2026, 2, 15), // 15 Mar 2026
  category: "housing" as const,
  concept: "Lloguer",
};

const MONTHLY = {
  frequency: "monthly" as const,
  dayOfMonth: 15,
  monthOfYear: 3,
};

const YEARLY = {
  frequency: "yearly" as const,
  dayOfMonth: 15,
  monthOfYear: 3,
};

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function signedInAs(t: TestConvex, name: string) {
  const userId = await t.run((ctx) => ctx.db.insert("users", { name }));
  return { userId, client: t.withIdentity({ subject: `${userId}|session` }) };
}

async function expectConvexError(
  promise: Promise<unknown>,
  expected: { code: string; message?: string },
) {
  const error: unknown = await promise.then(
    () => expect.fail(`Expected ${expected.code}`),
    (rejection: unknown) => rejection,
  );
  expect(error).toBeInstanceOf(ConvexError);
  const data: unknown = (error as { data: unknown }).data;
  const parsed: unknown = typeof data === "string" ? JSON.parse(data) : data;
  expect(parsed).toMatchObject(expected);
}

function listRules(t: TestConvex) {
  return t.run((ctx) => ctx.db.query("recurringTransactions").collect());
}

function listTransactions(t: TestConvex) {
  return t.run((ctx) => ctx.db.query("transactions").collect());
}

function getRuleForSource(t: TestConvex, sourceTransactionId: Id<"transactions">) {
  return t.run(async (ctx) =>
    ctx.db
      .query("recurringTransactions")
      .withIndex("by_source_transaction", (q) =>
        q.eq("sourceTransactionId", sourceTransactionId),
      )
      .unique(),
  );
}

describe("US2.5 AC1 · recurrence from the transaction form", () => {
  it("creates a monthly rule when create sends recurrence", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");

    const transactionId = await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    const rule = await getRuleForSource(t, transactionId);
    expect(rule).toMatchObject({
      userId,
      sourceTransactionId: transactionId,
      type: RENT.type,
      amountCents: RENT.amountCents,
      category: RENT.category,
      concept: RENT.concept,
      frequency: "monthly",
      dayOfMonth: 15,
      monthOfYear: 3,
      lastMaterializedAt: RENT.date,
    });
  });

  it("does not create a rule when create omits recurrence", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");

    await client.mutation(api.transactions.create, RENT);

    expect(await listRules(t)).toHaveLength(0);
  });

  it("rejects a day outside 1–28 and stores nothing", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");

    await expectConvexError(
      client.mutation(api.transactions.create, {
        ...RENT,
        recurrence: { ...MONTHLY, dayOfMonth: 29 },
      }),
      { code: "INVALID_DAY_OF_MONTH", message: DAY_OF_MONTH_MESSAGE },
    );
    expect(await listTransactions(t)).toHaveLength(0);
    expect(await listRules(t)).toHaveLength(0);
  });

  it("forTransaction returns the rule for the edit form", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    const transactionId = await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: YEARLY,
    });

    expect(
      await client.query(api.recurring.forTransaction, {
        transactionId: String(transactionId),
      }),
    ).toEqual({
      frequency: "yearly",
      dayOfMonth: 15,
      monthOfYear: 3,
    });
  });

  it("forTransaction returns null for another user or a bad id", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const biel = await signedInAs(t, "Biel");
    const transactionId = await ana.client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    expect(
      await biel.client.query(api.recurring.forTransaction, {
        transactionId: String(transactionId),
      }),
    ).toBeNull();
    expect(
      await ana.client.query(api.recurring.forTransaction, {
        transactionId: "not-an-id",
      }),
    ).toBeNull();
  });

  it("update with null removes the rule and keeps the transaction", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    const transactionId = await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    await client.mutation(api.transactions.update, {
      transactionId,
      ...RENT,
      recurrence: null,
    });

    expect(await getRuleForSource(t, transactionId)).toBeNull();
    expect(await listTransactions(t)).toHaveLength(1);
  });

  it("update without recurrence keeps the rule and its payment data (US2.6)", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    const transactionId = await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    await client.mutation(api.transactions.update, {
      transactionId,
      ...RENT,
      amountCents: 80000,
      concept: "Lloguer pis",
    });

    const rule = await getRuleForSource(t, transactionId);
    expect(rule).toMatchObject({
      amountCents: RENT.amountCents,
      concept: RENT.concept,
      frequency: "monthly",
      dayOfMonth: 15,
    });
  });

  it("saving the source movement with the switch on only changes the rule's frequency and day (US2.6)", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    const transactionId = await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    // What the edit form sends: the movement's fields plus the recurrence settings.
    await client.mutation(api.transactions.update, {
      transactionId,
      ...RENT,
      amountCents: 80000,
      concept: "Lloguer pis",
      recurrence: { ...MONTHLY, dayOfMonth: 20 },
    });

    expect(await getRuleForSource(t, transactionId)).toMatchObject({
      type: RENT.type,
      amountCents: RENT.amountCents,
      category: RENT.category,
      concept: RENT.concept,
      frequency: "monthly",
      dayOfMonth: 20,
    });
    // The movement itself does change.
    expect(await t.run((ctx) => ctx.db.get(transactionId))).toMatchObject({
      amountCents: 80000,
      concept: "Lloguer pis",
    });
  });

  it("remove deletes the rule together with the transaction", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    const transactionId = await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    await client.mutation(api.transactions.remove, { transactionId });

    expect(await listTransactions(t)).toHaveLength(0);
    expect(await listRules(t)).toHaveLength(0);
  });

  it("requires a signed-in user for forTransaction", async () => {
    const t = setup();
    await expectConvexError(
      t.query(api.recurring.forTransaction, { transactionId: "x" }),
      { code: "UNAUTHENTICATED" },
    );
  });
});

describe("US2.5 AC2 · upcoming payments", () => {
  it("lists occurrences in the range, sorted by date", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    const sourceId = await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    const rangeStart = Date.UTC(2026, 3, 1); // 1 Apr
    const rangeEnd = Date.UTC(2026, 4, 31); // 31 May
    const payments = await client.query(api.recurring.upcomingPayments, {
      rangeStart,
      rangeEnd,
    });

    expect(payments).toEqual([
      {
        date: Date.UTC(2026, 3, 15),
        type: "expense",
        amountCents: 75000,
        category: "housing",
        concept: "Lloguer",
        frequency: "monthly",
        sourceTransactionId: sourceId,
      },
      {
        date: Date.UTC(2026, 4, 15),
        type: "expense",
        amountCents: 75000,
        category: "housing",
        concept: "Lloguer",
        frequency: "monthly",
        sourceTransactionId: sourceId,
      },
    ]);
  });

  it("yearly rules only match the anchor month", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: YEARLY,
    });

    const april = await client.query(api.recurring.upcomingPayments, {
      rangeStart: Date.UTC(2026, 3, 1),
      rangeEnd: Date.UTC(2026, 3, 30),
    });
    const marchNextYear = await client.query(api.recurring.upcomingPayments, {
      rangeStart: Date.UTC(2027, 2, 1),
      rangeEnd: Date.UTC(2027, 2, 31),
    });

    expect(april).toHaveLength(0);
    expect(marchNextYear).toHaveLength(1);
    expect(marchNextYear[0]?.date).toBe(Date.UTC(2027, 2, 15));
  });

  it("does not show another user's rules", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const biel = await signedInAs(t, "Biel");
    await ana.client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    const payments = await biel.client.query(api.recurring.upcomingPayments, {
      rangeStart: Date.UTC(2026, 3, 1),
      rangeEnd: Date.UTC(2026, 3, 30),
    });
    expect(payments).toEqual([]);
  });

  it("rejects an inverted date range", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");

    await expectConvexError(
      client.query(api.recurring.upcomingPayments, {
        rangeStart: Date.UTC(2026, 4, 1),
        rangeEnd: Date.UTC(2026, 3, 1),
      }),
      { code: "INVALID_DATE_RANGE" },
    );
  });

  it("requires a signed-in user", async () => {
    const t = setup();
    await expectConvexError(
      t.query(api.recurring.upcomingPayments, {
        rangeStart: Date.UTC(2026, 3, 1),
        rangeEnd: Date.UTC(2026, 3, 30),
      }),
      { code: "UNAUTHENTICATED" },
    );
  });
});

describe("US2.5 AC3 · daily materialization", () => {
  it("creates a normal transaction on the matching day", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    // Source date is a different day so the cron is allowed to materialize today.
    await client.mutation(api.transactions.create, {
      ...RENT,
      date: Date.UTC(2026, 2, 1),
      recurrence: MONTHLY,
    });

    const result = await t.mutation(internal.recurring.materializeDue, {
      nowMs: Date.UTC(2026, 3, 15, 12, 0, 0), // 15 Apr noon UTC
    });

    expect(result).toEqual({ created: 1 });
    const transactions = await listTransactions(t);
    expect(transactions).toHaveLength(2);
    const generated = transactions.find((row) => row.date === Date.UTC(2026, 3, 15));
    expect(generated).toMatchObject({
      userId,
      type: "expense",
      amountCents: 75000,
      category: "housing",
      concept: "Lloguer",
      date: Date.UTC(2026, 3, 15),
    });
    expect(await listRules(t)).toHaveLength(1);
    expect((await listRules(t))[0]?.lastMaterializedAt).toBe(Date.UTC(2026, 3, 15));
  });

  it("does not create a second transaction the same day", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    await client.mutation(api.transactions.create, {
      ...RENT,
      date: Date.UTC(2026, 2, 1),
      recurrence: MONTHLY,
    });

    const nowMs = Date.UTC(2026, 3, 15, 8, 0, 0);
    expect(await t.mutation(internal.recurring.materializeDue, { nowMs })).toEqual({
      created: 1,
    });
    expect(await t.mutation(internal.recurring.materializeDue, { nowMs })).toEqual({
      created: 0,
    });
    expect(await listTransactions(t)).toHaveLength(2);
  });

  it("skips the create day because lastMaterializedAt was set on insert", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    await client.mutation(api.transactions.create, {
      ...RENT,
      date: Date.UTC(2026, 2, 15),
      recurrence: MONTHLY,
    });

    expect(
      await t.mutation(internal.recurring.materializeDue, {
        nowMs: Date.UTC(2026, 2, 15, 10, 0, 0),
      }),
    ).toEqual({ created: 0 });
    expect(await listTransactions(t)).toHaveLength(1);
  });

  it("does not materialize a yearly rule in the wrong month", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    await client.mutation(api.transactions.create, {
      ...RENT,
      date: Date.UTC(2026, 2, 1),
      recurrence: YEARLY,
    });

    expect(
      await t.mutation(internal.recurring.materializeDue, {
        nowMs: Date.UTC(2026, 3, 15, 12, 0, 0), // April
      }),
    ).toEqual({ created: 0 });
    expect(await listTransactions(t)).toHaveLength(1);
  });
});

/** Monthly rent created on 1 Mar and materialized on 15 Apr. */
async function sourceAndGenerated(t: TestConvex) {
  const { client } = await signedInAs(t, "Ana");
  const sourceId = await client.mutation(api.transactions.create, {
    ...RENT,
    date: Date.UTC(2026, 2, 1),
    recurrence: MONTHLY,
  });
  await t.mutation(internal.recurring.materializeDue, {
    nowMs: Date.UTC(2026, 3, 15, 12, 0, 0),
  });
  const rule = await getRuleForSource(t, sourceId);
  const generated = (await listTransactions(t)).find((row) => row._id !== sourceId);
  if (rule === null || generated === undefined) {
    throw new Error("setup failed: expected a rule and a generated movement");
  }
  return { client, sourceId, ruleId: rule._id, generatedId: generated._id };
}

function getTransaction(t: TestConvex, transactionId: Id<"transactions">) {
  return t.run((ctx) => ctx.db.get(transactionId));
}

function getRule(t: TestConvex, ruleId: Id<"recurringTransactions">) {
  return t.run((ctx) => ctx.db.get(ruleId));
}

/** Runs the daily job at noon UTC of the given civil day. */
function runDailyJob(t: TestConvex, year: number, monthIndex: number, day: number) {
  return t.mutation(internal.recurring.materializeDue, {
    nowMs: Date.UTC(year, monthIndex, day, 12, 0, 0),
  });
}

describe("US2.6 AC1 · movements linked to their recurring rule", () => {
  it("the daily job links the generated movement to its rule", async () => {
    const t = setup();
    const { ruleId, generatedId } = await sourceAndGenerated(t);

    expect((await getTransaction(t, generatedId))?.recurringId).toBe(ruleId);
  });

  it("creating with recurrence links the source movement to the new rule", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    const transactionId = await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    const rule = await getRuleForSource(t, transactionId);
    expect(rule).not.toBeNull();
    expect((await getTransaction(t, transactionId))?.recurringId).toBe(rule?._id);
  });

  it("a one-off movement has no link", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    const transactionId = await client.mutation(api.transactions.create, RENT);

    expect((await getTransaction(t, transactionId))?.recurringId).toBeUndefined();
  });

  it("turning the recurrence off unlinks the source movement and deletes the rule", async () => {
    const t = setup();
    const { client } = await signedInAs(t, "Ana");
    const transactionId = await client.mutation(api.transactions.create, {
      ...RENT,
      recurrence: MONTHLY,
    });

    await client.mutation(api.transactions.update, {
      transactionId,
      ...RENT,
      recurrence: null,
    });

    expect(await getRuleForSource(t, transactionId)).toBeNull();
    expect((await getTransaction(t, transactionId))?.recurringId).toBeUndefined();
  });

  it("editing the source movement without touching the recurrence keeps the link", async () => {
    const t = setup();
    const { client, sourceId, ruleId } = await sourceAndGenerated(t);

    await client.mutation(api.transactions.update, {
      transactionId: sourceId,
      ...RENT,
      date: Date.UTC(2026, 2, 1),
      concept: "Lloguer pis",
    });

    expect(await getTransaction(t, sourceId)).toMatchObject({
      concept: "Lloguer pis",
      recurringId: ruleId,
    });
  });

  it("editing a generated movement changes only that movement, not the rule", async () => {
    const t = setup();
    const { client, ruleId, generatedId } = await sourceAndGenerated(t);

    await client.mutation(api.transactions.update, {
      transactionId: generatedId,
      ...RENT,
      date: Date.UTC(2026, 3, 15),
      amountCents: 80000,
    });

    expect(await getTransaction(t, generatedId)).toMatchObject({
      amountCents: 80000,
      recurringId: ruleId,
    });
    expect(await t.run((ctx) => ctx.db.get(ruleId))).toMatchObject({ amountCents: 75000 });
  });

  it("generated movements keep their link when the rule is deleted", async () => {
    const t = setup();
    const { client, sourceId, ruleId, generatedId } = await sourceAndGenerated(t);

    await client.mutation(api.transactions.update, {
      transactionId: sourceId,
      ...RENT,
      date: Date.UTC(2026, 2, 1),
      recurrence: null,
    });

    expect(await t.run((ctx) => ctx.db.get(ruleId))).toBeNull();
    expect((await getTransaction(t, generatedId))?.recurringId).toBe(ruleId);
  });

  it("a rule saved before US2.6 links its source movement on the next save", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    // Rule and source as US2.5 left them: no link on the movement.
    const transactionId = await t.run((ctx) =>
      ctx.db.insert("transactions", { userId, ...RENT }),
    );
    const ruleId = await t.run((ctx) =>
      ctx.db.insert("recurringTransactions", {
        userId,
        sourceTransactionId: transactionId,
        type: RENT.type,
        amountCents: RENT.amountCents,
        category: RENT.category,
        concept: RENT.concept,
        ...MONTHLY,
        lastMaterializedAt: RENT.date,
      }),
    );

    await client.mutation(api.transactions.update, {
      transactionId,
      ...RENT,
      recurrence: MONTHLY,
    });

    expect((await getTransaction(t, transactionId))?.recurringId).toBe(ruleId);
    expect(await listRules(t)).toHaveLength(1);
  });
});

/** What «Editar el recurrent» sends: the rent with a new amount and concept. */
const RENT_EDIT = {
  amountCents: 80000,
  category: "housing" as const,
  concept: "Lloguer pis",
  recurrence: { ...MONTHLY, dayOfMonth: 20 },
};

describe("US2.6 · get one recurring payment", () => {
  it("returns the caller's rule with its status resolved", async () => {
    const t = setup();
    const { client, sourceId, ruleId } = await sourceAndGenerated(t);

    expect(await client.query(api.recurring.get, { recurringId: String(ruleId) })).toEqual({
      _id: ruleId,
      sourceTransactionId: sourceId,
      type: RENT.type,
      amountCents: RENT.amountCents,
      category: RENT.category,
      concept: RENT.concept,
      frequency: "monthly",
      dayOfMonth: 15,
      monthOfYear: 3,
      status: "active",
    });
  });

  it("returns null for another user's rule or a malformed id", async () => {
    const t = setup();
    const { ruleId } = await sourceAndGenerated(t);
    const biel = await signedInAs(t, "Biel");

    expect(await biel.client.query(api.recurring.get, { recurringId: String(ruleId) })).toBeNull();
    expect(await biel.client.query(api.recurring.get, { recurringId: "not-an-id" })).toBeNull();
  });

  it("requires a signed-in user", async () => {
    const t = setup();
    await expectConvexError(t.query(api.recurring.get, { recurringId: "x" }), {
      code: "UNAUTHENTICATED",
    });
  });
});

describe("US2.6 · edit a recurring payment", () => {
  it("changes the rule only: past movements keep their data", async () => {
    const t = setup();
    const { client, sourceId, ruleId, generatedId } = await sourceAndGenerated(t);

    await client.mutation(api.recurring.update, { recurringId: ruleId, ...RENT_EDIT });

    expect(await getRule(t, ruleId)).toMatchObject({
      amountCents: 80000,
      concept: "Lloguer pis",
      dayOfMonth: 20,
    });
    for (const id of [sourceId, generatedId]) {
      expect(await getTransaction(t, id)).toMatchObject({
        amountCents: RENT.amountCents,
        concept: RENT.concept,
      });
    }
  });

  it("the next generated movement uses the new data, on the new day", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t);
    await client.mutation(api.recurring.update, { recurringId: ruleId, ...RENT_EDIT });

    expect(await runDailyJob(t, 2026, 4, 15)).toEqual({ created: 0 }); // old day
    expect(await runDailyJob(t, 2026, 4, 20)).toEqual({ created: 1 });

    const may = (await listTransactions(t)).find((row) => row.date === Date.UTC(2026, 4, 20));
    expect(may).toMatchObject({ amountCents: 80000, concept: "Lloguer pis", recurringId: ruleId });
  });

  it("trims the concept and rejects a zero amount, a day outside 1–28 and a blank concept", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t);

    await expectConvexError(
      client.mutation(api.recurring.update, { recurringId: ruleId, ...RENT_EDIT, amountCents: 0 }),
      { code: "INVALID_AMOUNT" },
    );
    await expectConvexError(
      client.mutation(api.recurring.update, {
        recurringId: ruleId,
        ...RENT_EDIT,
        recurrence: { ...MONTHLY, dayOfMonth: 29 },
      }),
      { code: "INVALID_DAY_OF_MONTH", message: DAY_OF_MONTH_MESSAGE },
    );
    await expectConvexError(
      client.mutation(api.recurring.update, { recurringId: ruleId, ...RENT_EDIT, concept: "  " }),
      { code: "INVALID_CONCEPT" },
    );
    expect(await getRule(t, ruleId)).toMatchObject({ amountCents: RENT.amountCents, dayOfMonth: 15 });

    await client.mutation(api.recurring.update, {
      recurringId: ruleId,
      ...RENT_EDIT,
      concept: "  Lloguer pis  ",
    });
    expect((await getRule(t, ruleId))?.concept).toBe("Lloguer pis");
  });

  it("another user's rule fails as not found", async () => {
    const t = setup();
    const { ruleId } = await sourceAndGenerated(t);
    const biel = await signedInAs(t, "Biel");

    await expectConvexError(
      biel.client.mutation(api.recurring.update, { recurringId: ruleId, ...RENT_EDIT }),
      { code: "NOT_FOUND" },
    );
  });

  it("a paused rule can be edited", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t);
    await client.mutation(api.recurring.pause, { recurringId: ruleId });

    await client.mutation(api.recurring.update, { recurringId: ruleId, ...RENT_EDIT });

    expect(await getRule(t, ruleId)).toMatchObject({ amountCents: 80000, status: "paused" });
  });

  it("saving the source movement afterwards does not undo the edit (option 1)", async () => {
    const t = setup();
    const { client, sourceId, ruleId } = await sourceAndGenerated(t);
    await client.mutation(api.recurring.update, { recurringId: ruleId, ...RENT_EDIT });

    // Fix a typo in the source movement from its form (switch on, as the form sends it).
    await client.mutation(api.transactions.update, {
      transactionId: sourceId,
      ...RENT,
      date: Date.UTC(2026, 2, 1),
      concept: "Lloguer (març)",
      recurrence: { ...MONTHLY, dayOfMonth: 20 },
    });

    expect(await getRule(t, ruleId)).toMatchObject({ amountCents: 80000, concept: "Lloguer pis" });
  });
});

describe("US2.6 · pause and resume", () => {
  it("a paused rule generates nothing and is left out of «Pròxims pagaments»", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t);

    await client.mutation(api.recurring.pause, { recurringId: ruleId });

    expect((await getRule(t, ruleId))?.status).toBe("paused");
    expect(await runDailyJob(t, 2026, 4, 15)).toEqual({ created: 0 });
    expect(
      await client.query(api.recurring.upcomingPayments, {
        rangeStart: Date.UTC(2026, 4, 1),
        rangeEnd: Date.UTC(2026, 5, 30),
      }),
    ).toEqual([]);
  });

  it("only an active rule can be paused", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t);
    await client.mutation(api.recurring.pause, { recurringId: ruleId });

    await expectConvexError(client.mutation(api.recurring.pause, { recurringId: ruleId }), {
      code: "INVALID_ACTION",
    });
  });

  it("resuming generates again from the next payment day, without backfilling", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t); // 1 Mar source + 15 Apr generated
    await client.mutation(api.recurring.pause, { recurringId: ruleId });
    expect(await runDailyJob(t, 2026, 4, 15)).toEqual({ created: 0 }); // 15 May, paused

    await client.mutation(api.recurring.resume, { recurringId: ruleId });
    expect((await getRule(t, ruleId))?.status).toBe("active");

    // Resumed on 20 May: May is not generated afterwards.
    expect(await runDailyJob(t, 2026, 4, 20)).toEqual({ created: 0 });
    expect(await listTransactions(t)).toHaveLength(2);
    // The next payment day works again.
    expect(await runDailyJob(t, 2026, 5, 15)).toEqual({ created: 1 });
    expect(await listTransactions(t)).toHaveLength(3);
  });

  it("only a paused rule can be resumed", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t);

    await expectConvexError(client.mutation(api.recurring.resume, { recurringId: ruleId }), {
      code: "INVALID_ACTION",
    });
  });

  it("another user cannot pause, resume or finish the rule", async () => {
    const t = setup();
    const { ruleId } = await sourceAndGenerated(t);
    const biel = await signedInAs(t, "Biel");

    for (const action of [api.recurring.pause, api.recurring.resume, api.recurring.finish]) {
      await expectConvexError(biel.client.mutation(action, { recurringId: ruleId }), {
        code: "NOT_FOUND",
      });
    }
    expect((await getRule(t, ruleId))?.status).toBeUndefined();
  });
});

describe("US2.6 · finish", () => {
  it("a finished rule generates nothing else and keeps what it generated", async () => {
    const t = setup();
    const { client, sourceId, ruleId, generatedId } = await sourceAndGenerated(t);

    await client.mutation(api.recurring.finish, { recurringId: ruleId });

    expect((await getRule(t, ruleId))?.status).toBe("finished");
    expect(await runDailyJob(t, 2026, 4, 15)).toEqual({ created: 0 });
    const remaining = (await listTransactions(t)).map((row) => row._id);
    expect(remaining).toEqual(expect.arrayContaining([sourceId, generatedId]));
    expect(remaining).toHaveLength(2);
    expect((await getTransaction(t, generatedId))?.recurringId).toBe(ruleId);
    expect(
      await client.query(api.recurring.upcomingPayments, {
        rangeStart: Date.UTC(2026, 4, 1),
        rangeEnd: Date.UTC(2026, 5, 30),
      }),
    ).toEqual([]);
  });

  it("a paused rule can be finished", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t);
    await client.mutation(api.recurring.pause, { recurringId: ruleId });

    await client.mutation(api.recurring.finish, { recurringId: ruleId });

    expect((await getRule(t, ruleId))?.status).toBe("finished");
  });

  it("cannot be undone: a finished rule accepts no other action", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t);
    await client.mutation(api.recurring.finish, { recurringId: ruleId });

    for (const action of [api.recurring.pause, api.recurring.resume, api.recurring.finish]) {
      await expectConvexError(client.mutation(action, { recurringId: ruleId }), {
        code: "INVALID_ACTION",
      });
    }
    await expectConvexError(
      client.mutation(api.recurring.update, { recurringId: ruleId, ...RENT_EDIT }),
      { code: "INVALID_ACTION" },
    );
    expect(await getRule(t, ruleId)).toMatchObject({
      status: "finished",
      amountCents: RENT.amountCents,
    });
  });
});

describe("US2.6 · rules saved before US2.6 (no status)", () => {
  it("count as active: the job generates them, get says active and they can be paused", async () => {
    const t = setup();
    const { client, ruleId } = await sourceAndGenerated(t);
    expect((await getRule(t, ruleId))?.status).toBeUndefined();

    expect(await client.query(api.recurring.get, { recurringId: String(ruleId) })).toMatchObject({
      status: "active",
    });
    expect(await runDailyJob(t, 2026, 4, 15)).toEqual({ created: 1 });

    await client.mutation(api.recurring.pause, { recurringId: ruleId });
    expect((await getRule(t, ruleId))?.status).toBe("paused");
  });
});
