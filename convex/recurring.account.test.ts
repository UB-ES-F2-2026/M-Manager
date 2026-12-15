/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// US3.5 · A recurring movement remembers the account of the original movement,
// and each movement the daily job generates uses that same account. When the
// account cannot take it (deleted, closed, no longer liquid or not enough
// balance), the movement is saved «Sense compte» instead of stopping the job.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const RENT = {
  type: "expense" as const,
  amountCents: 75000,
  date: Date.UTC(2026, 2, 15), // 15 Mar 2026
  category: "housing" as const,
  concept: "Lloguer",
};

const SALARY = {
  type: "income" as const,
  amountCents: 150000,
  date: Date.UTC(2026, 2, 15),
  category: "salary" as const,
  concept: "Nòmina",
};

const MONTHLY = { frequency: "monthly" as const, dayOfMonth: 15, monthOfYear: 3 };

/** 15 Apr 2026 at noon UTC: the next day the monthly rules above are due. */
const APRIL_15 = Date.UTC(2026, 3, 15, 12, 0, 0);

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function signedInAs(t: TestConvex, name: string) {
  const userId = await t.run((ctx) => ctx.db.insert("users", { name }));
  return { userId, client: t.withIdentity({ subject: `${userId}|session` }) };
}

async function addAccount(t: TestConvex, userId: Id<"users">, amountCents: number) {
  return await t.run((ctx) =>
    ctx.db.insert("assets", { userId, name: "CaixaBank", type: "bankAccount", amountCents }),
  );
}

async function balanceOf(t: TestConvex, accountId: Id<"assets">) {
  return (await t.run((ctx) => ctx.db.get(accountId)))?.amountCents;
}

async function onlyRule(t: TestConvex) {
  const rules = await t.run((ctx) => ctx.db.query("recurringTransactions").collect());
  expect(rules).toHaveLength(1);
  return rules[0];
}

/** Movements the daily job generated for this user (dated on APRIL_15's day). */
async function generatedFor(t: TestConvex, userId: Id<"users">) {
  const movements = await t.run((ctx) =>
    ctx.db
      .query("transactions")
      .withIndex("by_user_and_date", (q) => q.eq("userId", userId))
      .collect(),
  );
  return movements.filter((movement) => movement.date > RENT.date);
}

/** Ana pays a monthly rent of 750 € from a bank account that starts at 2.000 €. */
async function anaWithRent() {
  const t = setup();
  const ana = await signedInAs(t, "Ana");
  const accountId = await addAccount(t, ana.userId, 200000);
  const transactionId = await ana.client.mutation(api.transactions.create, {
    ...RENT,
    accountId,
    recurrence: MONTHLY,
  });
  return { t, ana, accountId, transactionId };
}

describe("US3.5 · recurring rules remember the account", () => {
  it("stores the account of the original movement", async () => {
    const { t, accountId } = await anaWithRent();

    expect((await onlyRule(t)).accountId).toBe(accountId);
  });

  it("keeps the rule's account when the original movement's account changes (US2.6)", async () => {
    const { t, ana, accountId, transactionId } = await anaWithRent();
    const otherId = await addAccount(t, ana.userId, 100000);

    await ana.client.mutation(api.transactions.update, {
      transactionId,
      ...RENT,
      accountId: otherId,
    });

    // Editing the source movement only updates frequency/day of an existing
    // rule (US2.6); the payment data, including the account, is edited from
    // «Editar el recurrent» (#281 / #282).
    expect((await onlyRule(t)).accountId).toBe(accountId);
  });
});

describe("US3.5 · the daily job uses the rule's account", () => {
  it("takes a generated expense out of the account", async () => {
    const { t, ana, accountId } = await anaWithRent();
    expect(await balanceOf(t, accountId)).toBe(125000);

    await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 });

    expect(await balanceOf(t, accountId)).toBe(50000);
    const [generated] = await generatedFor(t, ana.userId);
    expect(generated.accountId).toBe(accountId);
  });

  it("adds a generated income to the account", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const accountId = await addAccount(t, ana.userId, 0);
    await ana.client.mutation(api.transactions.create, {
      ...SALARY,
      accountId,
      recurrence: MONTHLY,
    });

    await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 });

    expect(await balanceOf(t, accountId)).toBe(300000);
  });

  it("leaves «Sense compte» rules without an account", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    await ana.client.mutation(api.transactions.create, { ...RENT, recurrence: MONTHLY });

    await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 });

    const [generated] = await generatedFor(t, ana.userId);
    expect(generated.accountId).toBeUndefined();
  });
});

describe("US3.5 · the daily job falls back to «Sense compte»", () => {
  it("when the account does not have enough balance", async () => {
    const { t, ana, accountId } = await anaWithRent();
    await t.run((ctx) => ctx.db.patch(accountId, { amountCents: 10000 }));

    expect(await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 })).toEqual({
      created: 1,
    });

    expect(await balanceOf(t, accountId)).toBe(10000);
    const [generated] = await generatedFor(t, ana.userId);
    expect(generated.amountCents).toBe(75000);
    expect(generated.accountId).toBeUndefined();
  });

  it("when the account is closed", async () => {
    const { t, ana, accountId } = await anaWithRent();
    await t.run((ctx) => ctx.db.patch(accountId, { amountCents: 0, closedAt: RENT.date }));

    await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 });

    expect(await balanceOf(t, accountId)).toBe(0);
    const [generated] = await generatedFor(t, ana.userId);
    expect(generated.accountId).toBeUndefined();
  });

  it("when the account was deleted", async () => {
    const { t, ana, accountId } = await anaWithRent();
    await t.run((ctx) => ctx.db.delete(accountId));

    await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 });

    const [generated] = await generatedFor(t, ana.userId);
    expect(generated.accountId).toBeUndefined();
  });

  it("when the account is no longer a bank account or cash", async () => {
    const { t, ana, accountId } = await anaWithRent();
    await t.run((ctx) => ctx.db.patch(accountId, { type: "investment" }));

    await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 });

    expect(await balanceOf(t, accountId)).toBe(125000);
    const [generated] = await generatedFor(t, ana.userId);
    expect(generated.accountId).toBeUndefined();
  });

  it("does not stop other users' movements", async () => {
    const { t, ana, accountId } = await anaWithRent();
    await t.run((ctx) => ctx.db.patch(accountId, { amountCents: 0 }));
    const bob = await signedInAs(t, "Bob");
    const bobAccountId = await addAccount(t, bob.userId, 200000);
    await bob.client.mutation(api.transactions.create, {
      ...RENT,
      accountId: bobAccountId,
      recurrence: MONTHLY,
    });

    expect(await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 })).toEqual({
      created: 2,
    });

    expect(await generatedFor(t, ana.userId)).toHaveLength(1);
    const [bobGenerated] = await generatedFor(t, bob.userId);
    expect(bobGenerated.accountId).toBe(bobAccountId);
    expect(await balanceOf(t, bobAccountId)).toBe(50000);
  });
});
