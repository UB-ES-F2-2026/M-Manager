/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// US2.6 + US3.5 · Changing the account of a recurring payment from «Editar el
// recurrent»: only the movements generated from now on use the new account,
// and the account must be one of the user's open bank accounts or cash.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const RENT = {
  type: "expense" as const,
  amountCents: 75000,
  date: Date.UTC(2026, 2, 15), // 15 Mar 2026
  category: "housing" as const,
  concept: "Lloguer",
};

const MONTHLY = { frequency: "monthly" as const, dayOfMonth: 15, monthOfYear: 3 };

/** What «Editar el recurrent» sends besides the account. */
const RENT_EDIT = {
  amountCents: RENT.amountCents,
  category: RENT.category,
  concept: RENT.concept,
  recurrence: MONTHLY,
};

/** 15 Apr 2026 at noon UTC: the next day the monthly rent is due. */
const APRIL_15 = Date.UTC(2026, 3, 15, 12, 0, 0);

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
  expected: Record<string, unknown> & { code: string },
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

function addAsset(
  t: TestConvex,
  userId: Id<"users">,
  asset: { name: string; type: "bankAccount" | "cash" | "investment"; closedAt?: number },
) {
  return t.run((ctx) => ctx.db.insert("assets", { userId, amountCents: 200000, ...asset }));
}

async function balanceOf(t: TestConvex, accountId: Id<"assets">) {
  return (await t.run((ctx) => ctx.db.get(accountId)))?.amountCents;
}

function getRule(t: TestConvex, ruleId: Id<"recurringTransactions">) {
  return t.run((ctx) => ctx.db.get(ruleId));
}

/** The movement the daily job generated on APRIL_15, if any. */
async function generatedOnApril15(t: TestConvex) {
  const movements = await t.run((ctx) => ctx.db.query("transactions").collect());
  return movements.find((movement) => movement.date > RENT.date);
}

/**
 * Ana pays a monthly rent from her bank account (2.000 €, 1.250 € after the
 * first rent). She also has 2.000 € in cash.
 */
async function anaWithRentFromBank() {
  const t = setup();
  const ana = await signedInAs(t, "Ana");
  const bankId = await addAsset(t, ana.userId, { name: "CaixaBank", type: "bankAccount" });
  const cashId = await addAsset(t, ana.userId, { name: "Efectiu", type: "cash" });
  await ana.client.mutation(api.transactions.create, {
    ...RENT,
    accountId: bankId,
    recurrence: MONTHLY,
  });
  const rules = await t.run((ctx) => ctx.db.query("recurringTransactions").collect());
  expect(rules).toHaveLength(1);
  expect(rules[0].accountId).toBe(bankId);
  return { t, ana, bankId, cashId, ruleId: rules[0]._id };
}

describe("US2.6 · change the account of a recurring payment", () => {
  it("the next generated movement uses the new account, and no money moves when saving", async () => {
    const { t, ana, bankId, cashId, ruleId } = await anaWithRentFromBank();

    await ana.client.mutation(api.recurring.update, {
      recurringId: ruleId,
      ...RENT_EDIT,
      accountId: cashId,
    });

    expect((await getRule(t, ruleId))?.accountId).toBe(cashId);
    expect(await balanceOf(t, bankId)).toBe(125000);
    expect(await balanceOf(t, cashId)).toBe(200000);

    await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 });

    expect((await generatedOnApril15(t))?.accountId).toBe(cashId);
    expect(await balanceOf(t, bankId)).toBe(125000);
    expect(await balanceOf(t, cashId)).toBe(125000);
  });

  it("without accountId the payment becomes «Sense compte»", async () => {
    const { t, ana, bankId, ruleId } = await anaWithRentFromBank();

    await ana.client.mutation(api.recurring.update, { recurringId: ruleId, ...RENT_EDIT });

    expect((await getRule(t, ruleId))?.accountId).toBeUndefined();

    await t.mutation(internal.recurring.materializeDue, { nowMs: APRIL_15 });

    expect((await generatedOnApril15(t))?.accountId).toBeUndefined();
    expect(await balanceOf(t, bankId)).toBe(125000);
  });

  it("can give an account to a «Sense compte» payment", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const cashId = await addAsset(t, ana.userId, { name: "Efectiu", type: "cash" });
    await ana.client.mutation(api.transactions.create, { ...RENT, recurrence: MONTHLY });
    const [rule] = await t.run((ctx) => ctx.db.query("recurringTransactions").collect());

    await ana.client.mutation(api.recurring.update, {
      recurringId: rule._id,
      ...RENT_EDIT,
      accountId: cashId,
    });

    expect((await getRule(t, rule._id))?.accountId).toBe(cashId);
  });

  it("can change the account of a paused payment", async () => {
    const { t, ana, cashId, ruleId } = await anaWithRentFromBank();
    await ana.client.mutation(api.recurring.pause, { recurringId: ruleId });

    await ana.client.mutation(api.recurring.update, {
      recurringId: ruleId,
      ...RENT_EDIT,
      accountId: cashId,
    });

    expect(await getRule(t, ruleId)).toMatchObject({ accountId: cashId, status: "paused" });
  });
});

describe("US2.6 · the new account must be usable", () => {
  it("rejects an asset that is not a bank account or cash", async () => {
    const { t, ana, bankId, ruleId } = await anaWithRentFromBank();
    const fundId = await addAsset(t, ana.userId, { name: "Fons indexat", type: "investment" });

    await expectConvexError(
      ana.client.mutation(api.recurring.update, {
        recurringId: ruleId,
        ...RENT_EDIT,
        accountId: fundId,
      }),
      { code: "INVALID_ACCOUNT" },
    );

    expect((await getRule(t, ruleId))?.accountId).toBe(bankId);
  });

  it("rejects a closed account", async () => {
    const { t, ana, bankId, ruleId } = await anaWithRentFromBank();
    const oldId = await addAsset(t, ana.userId, {
      name: "Compte antic",
      type: "bankAccount",
      closedAt: Date.UTC(2026, 1, 1),
    });

    await expectConvexError(
      ana.client.mutation(api.recurring.update, {
        recurringId: ruleId,
        ...RENT_EDIT,
        accountId: oldId,
      }),
      {
        code: "ACCOUNT_CLOSED",
        message: "El compte Compte antic està tancat.",
        accountName: "Compte antic",
      },
    );

    expect((await getRule(t, ruleId))?.accountId).toBe(bankId);
  });

  it("rejects another user's account", async () => {
    const { t, ana, bankId, ruleId } = await anaWithRentFromBank();
    const biel = await signedInAs(t, "Biel");
    const bielBankId = await addAsset(t, biel.userId, { name: "Banc del Biel", type: "bankAccount" });

    await expectConvexError(
      ana.client.mutation(api.recurring.update, {
        recurringId: ruleId,
        ...RENT_EDIT,
        accountId: bielBankId,
      }),
      { code: "NOT_FOUND", message: "No s'ha trobat aquest compte." },
    );

    expect((await getRule(t, ruleId))?.accountId).toBe(bankId);
  });

  it("does not change anything else when the account is rejected", async () => {
    const { t, ana, ruleId } = await anaWithRentFromBank();
    const fundId = await addAsset(t, ana.userId, { name: "Fons indexat", type: "investment" });

    await expectConvexError(
      ana.client.mutation(api.recurring.update, {
        recurringId: ruleId,
        ...RENT_EDIT,
        amountCents: 80000,
        concept: "Lloguer pis",
        accountId: fundId,
      }),
      { code: "INVALID_ACCOUNT" },
    );

    expect(await getRule(t, ruleId)).toMatchObject({ amountCents: 75000, concept: "Lloguer" });
  });
});

describe("US2.6 · get and list show the account", () => {
  it("return the account of a payment, and none for «Sense compte»", async () => {
    const { ana, bankId, ruleId } = await anaWithRentFromBank();
    await ana.client.mutation(api.transactions.create, {
      ...RENT,
      concept: "Gimnàs",
      amountCents: 4000,
      recurrence: MONTHLY,
    });

    expect(
      await ana.client.query(api.recurring.get, { recurringId: String(ruleId) }),
    ).toMatchObject({ accountId: bankId });

    const payments = await ana.client.query(api.recurring.list, {});
    expect(payments.map((payment) => [payment.concept, payment.accountId])).toEqual([
      ["Gimnàs", undefined],
      ["Lloguer", bankId],
    ]);
    expect(payments[0]).not.toHaveProperty("accountId");
  });
});
