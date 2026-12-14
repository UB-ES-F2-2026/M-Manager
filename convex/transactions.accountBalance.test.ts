/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// US3.5 · Account balances follow the movements: creating, editing or deleting
// a movement with an account changes that account's balance at the same time.
// A balance may end at 0 but never below, and «Sense compte» changes nothing.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const NOV_10 = Date.UTC(2026, 10, 10);

const GROCERIES = {
  type: "expense",
  amountCents: 4000,
  date: NOV_10,
  category: "groceries",
  concept: "Supermercat",
} as const;

const SALARY = {
  type: "income",
  amountCents: 150000,
  date: NOV_10,
  category: "salary",
  concept: "Nòmina",
} as const;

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

/** Ana with a bank account of 1.000 €, 50 € in cash and an investment of 500 €. */
async function setupAna() {
  const t = setup();
  const ana = await signedInAs(t, "Ana");
  const { bankId, cashId, investmentId } = await t.run(async (ctx) => ({
    bankId: await ctx.db.insert("assets", {
      userId: ana.userId,
      name: "CaixaBank",
      type: "bankAccount",
      amountCents: 100000,
    }),
    cashId: await ctx.db.insert("assets", {
      userId: ana.userId,
      name: "Efectiu",
      type: "cash",
      amountCents: 5000,
    }),
    investmentId: await ctx.db.insert("assets", {
      userId: ana.userId,
      name: "Fons indexat",
      type: "investment",
      amountCents: 50000,
    }),
  }));
  return { t, ana, bankId, cashId, investmentId };
}

async function balanceOf(t: TestConvex, accountId: Id<"assets">) {
  const account = await t.run((ctx) => ctx.db.get(accountId));
  return account?.amountCents;
}

function getTransaction(t: TestConvex, transactionId: Id<"transactions">) {
  return t.run((ctx) => ctx.db.get(transactionId));
}

function listTransactions(t: TestConvex) {
  return t.run((ctx) => ctx.db.query("transactions").collect());
}

describe("US3.5 · creating a movement changes the account's balance", () => {
  it("an income adds its amount to the account", async () => {
    const { t, ana, bankId } = await setupAna();

    await ana.client.mutation(api.transactions.create, { ...SALARY, accountId: bankId });

    expect(await balanceOf(t, bankId)).toBe(250000);
  });

  it("an expense takes its amount from the account", async () => {
    const { t, ana, bankId } = await setupAna();

    await ana.client.mutation(api.transactions.create, { ...GROCERIES, accountId: bankId });

    expect(await balanceOf(t, bankId)).toBe(96000);
  });

  it("an expense can leave the account at exactly 0", async () => {
    const { t, ana, cashId } = await setupAna();

    await ana.client.mutation(api.transactions.create, {
      ...GROCERIES,
      amountCents: 5000,
      accountId: cashId,
    });

    expect(await balanceOf(t, cashId)).toBe(0);
  });

  it("does not save an expense that would leave the account below 0", async () => {
    const { t, ana, cashId } = await setupAna();

    await expectConvexError(
      ana.client.mutation(api.transactions.create, {
        ...GROCERIES,
        amountCents: 5001,
        accountId: cashId,
      }),
      {
        code: "INSUFFICIENT_BALANCE",
        balanceCents: 5000,
        accountName: "Efectiu",
      },
    );

    expect(await balanceOf(t, cashId)).toBe(5000);
    expect(await listTransactions(t)).toEqual([]);
  });

  it("only accepts a bank account or cash", async () => {
    const { t, ana, investmentId } = await setupAna();

    await expectConvexError(
      ana.client.mutation(api.transactions.create, { ...SALARY, accountId: investmentId }),
      { code: "INVALID_ACCOUNT" },
    );

    expect(await balanceOf(t, investmentId)).toBe(50000);
    expect(await listTransactions(t)).toEqual([]);
  });

  it("does not use another user's account", async () => {
    const { t, bankId } = await setupAna();
    const bert = await signedInAs(t, "Bert");

    await expectConvexError(
      bert.client.mutation(api.transactions.create, { ...GROCERIES, accountId: bankId }),
      { code: "NOT_FOUND", message: "No s'ha trobat aquest compte." },
    );

    expect(await balanceOf(t, bankId)).toBe(100000);
    expect(await listTransactions(t)).toEqual([]);
  });

  it("a «Sense compte» movement changes no balance", async () => {
    const { t, ana, bankId, cashId } = await setupAna();

    const transactionId = await ana.client.mutation(api.transactions.create, GROCERIES);

    expect(await balanceOf(t, bankId)).toBe(100000);
    expect(await balanceOf(t, cashId)).toBe(5000);
    expect((await getTransaction(t, transactionId))?.accountId).toBeUndefined();
  });

  it("liquidity follows the balance, and net worth with it", async () => {
    const { ana, bankId } = await setupAna();
    const before = await ana.client.query(api.netWorth.summary, {});

    await ana.client.mutation(api.transactions.create, { ...SALARY, accountId: bankId });
    await ana.client.mutation(api.transactions.create, { ...GROCERIES, accountId: bankId });

    expect(await ana.client.query(api.netWorth.summary, {})).toEqual({
      netWorthCents: before.netWorthCents + 150000 - 4000,
      liquidityCents: before.liquidityCents + 150000 - 4000,
    });
  });
});

/** Ana with an expense of 40 € already saved from her bank account (960 € left). */
async function setupAnaWithExpense() {
  const setupResult = await setupAna();
  const { ana, bankId } = setupResult;
  const transactionId = await ana.client.mutation(api.transactions.create, {
    ...GROCERIES,
    accountId: bankId,
  });
  return { ...setupResult, transactionId };
}

describe("US3.5 · editing a movement corrects the balances", () => {
  it("changing the amount only applies the difference", async () => {
    const { t, ana, bankId, transactionId } = await setupAnaWithExpense();

    await ana.client.mutation(api.transactions.update, {
      transactionId,
      ...GROCERIES,
      amountCents: 6000,
      accountId: bankId,
    });

    expect(await balanceOf(t, bankId)).toBe(94000);
  });

  it("turning an expense into an income adds twice the amount", async () => {
    const { t, ana, bankId, transactionId } = await setupAnaWithExpense();

    await ana.client.mutation(api.transactions.update, {
      transactionId,
      ...GROCERIES,
      type: "income",
      accountId: bankId,
    });

    expect(await balanceOf(t, bankId)).toBe(104000);
  });

  it("moving the movement to another account gives the money back to the first one", async () => {
    const { t, ana, bankId, cashId, transactionId } = await setupAnaWithExpense();

    await ana.client.mutation(api.transactions.update, {
      transactionId,
      ...GROCERIES,
      amountCents: 3000,
      accountId: cashId,
    });

    expect(await balanceOf(t, bankId)).toBe(100000);
    expect(await balanceOf(t, cashId)).toBe(2000);
    expect((await getTransaction(t, transactionId))?.accountId).toBe(cashId);
  });

  it("removing the account gives the money back and leaves the movement «Sense compte»", async () => {
    const { t, ana, bankId, transactionId } = await setupAnaWithExpense();

    await ana.client.mutation(api.transactions.update, { transactionId, ...GROCERIES });

    expect(await balanceOf(t, bankId)).toBe(100000);
    expect((await getTransaction(t, transactionId))?.accountId).toBeUndefined();
  });

  it("adding an account to a «Sense compte» movement changes its balance", async () => {
    const { t, ana, cashId } = await setupAna();
    const transactionId = await ana.client.mutation(api.transactions.create, GROCERIES);

    await ana.client.mutation(api.transactions.update, {
      transactionId,
      ...GROCERIES,
      accountId: cashId,
    });

    expect(await balanceOf(t, cashId)).toBe(1000);
  });

  it("changing only the concept works even when the account is at 0", async () => {
    const { t, ana, cashId } = await setupAna();
    const transactionId = await ana.client.mutation(api.transactions.create, {
      ...GROCERIES,
      amountCents: 5000,
      accountId: cashId,
    });

    await ana.client.mutation(api.transactions.update, {
      transactionId,
      ...GROCERIES,
      amountCents: 5000,
      concept: "Mercat",
      accountId: cashId,
    });

    expect(await balanceOf(t, cashId)).toBe(0);
    expect((await getTransaction(t, transactionId))?.concept).toBe("Mercat");
  });

  it("does not save an edit that would leave an account below 0", async () => {
    const { t, ana, bankId, cashId, transactionId } = await setupAnaWithExpense();

    await expectConvexError(
      ana.client.mutation(api.transactions.update, {
        transactionId,
        ...GROCERIES,
        amountCents: 6000,
        accountId: cashId,
      }),
      {
        code: "INSUFFICIENT_BALANCE",
        balanceCents: 5000,
        accountName: "Efectiu",
      },
    );

    expect(await balanceOf(t, bankId)).toBe(96000);
    expect(await balanceOf(t, cashId)).toBe(5000);
    expect(await getTransaction(t, transactionId)).toMatchObject({
      amountCents: 4000,
      accountId: bankId,
    });
  });
});

describe("US3.5 · deleting a movement undoes its effect on the balance", () => {
  it("deleting an expense gives the money back", async () => {
    const { t, ana, bankId, transactionId } = await setupAnaWithExpense();

    await ana.client.mutation(api.transactions.remove, { transactionId });

    expect(await balanceOf(t, bankId)).toBe(100000);
    expect(await getTransaction(t, transactionId)).toBeNull();
  });

  it("deleting an income takes the money away", async () => {
    const { t, ana, bankId } = await setupAna();
    const transactionId = await ana.client.mutation(api.transactions.create, {
      ...SALARY,
      accountId: bankId,
    });

    await ana.client.mutation(api.transactions.remove, { transactionId });

    expect(await balanceOf(t, bankId)).toBe(100000);
  });

  it("does not delete an income that has already been spent", async () => {
    const { t, ana, cashId } = await setupAna();
    const incomeId = await ana.client.mutation(api.transactions.create, {
      ...SALARY,
      amountCents: 2000,
      accountId: cashId,
    });
    await ana.client.mutation(api.transactions.create, {
      ...GROCERIES,
      amountCents: 7000,
      accountId: cashId,
    });

    await expectConvexError(ana.client.mutation(api.transactions.remove, { transactionId: incomeId }), {
      code: "INSUFFICIENT_BALANCE",
      balanceCents: 0,
      accountName: "Efectiu",
    });

    expect(await balanceOf(t, cashId)).toBe(0);
    expect(await getTransaction(t, incomeId)).not.toBeNull();
  });

  it("deleting a «Sense compte» movement changes no balance", async () => {
    const { t, ana, bankId, cashId } = await setupAna();
    const transactionId = await ana.client.mutation(api.transactions.create, SALARY);

    await ana.client.mutation(api.transactions.remove, { transactionId });

    expect(await balanceOf(t, bankId)).toBe(100000);
    expect(await balanceOf(t, cashId)).toBe(5000);
    expect(await getTransaction(t, transactionId)).toBeNull();
  });
});
