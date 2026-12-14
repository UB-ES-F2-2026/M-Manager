/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// US3.4 · Paying a debt from an account or cash: the debt and the account go
// down together, the debt is paid off at 0, and the payment is not a movement.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const DUE_DATE = Date.UTC(2026, 11, 31); // 31 Dec 2026
const PAYMENT_DATE = Date.UTC(2026, 10, 10); // 10 Nov 2026
const LATER_PAYMENT_DATE = Date.UTC(2026, 10, 20); // 20 Nov 2026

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

/** A debt of 1.000 €, a bank account of 2.000 € and an investment of 500 €. */
async function seed(
  t: TestConvex,
  userId: Id<"users">,
  { debtCents = 100000, bankCents = 200000 } = {},
) {
  return t.run(async (ctx) => {
    const debtId = await ctx.db.insert("debts", {
      userId,
      concept: "Préstec cotxe",
      amountCents: debtCents,
      dueDate: DUE_DATE,
    });
    const bankId = await ctx.db.insert("assets", {
      userId,
      name: "CaixaBank",
      type: "bankAccount",
      amountCents: bankCents,
    });
    const investmentId = await ctx.db.insert("assets", {
      userId,
      name: "Fons indexat",
      type: "investment",
      amountCents: 50000,
    });
    return { debtId, bankId, investmentId };
  });
}

/** The debt, the account and every payment, to check that nothing changed. */
function snapshot(
  t: TestConvex,
  debtId: Id<"debts">,
  accountId: Id<"assets">,
) {
  return t.run(async (ctx) => ({
    debt: await ctx.db.get(debtId),
    account: await ctx.db.get(accountId),
    payments: await ctx.db.query("debtPayments").collect(),
  }));
}

describe("US3.4 AC1 · partial payment", () => {
  it("lowers the debt and the account by the amount paid", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId);

    await client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 30000,
      date: PAYMENT_DATE,
    });

    const { debt, account } = await snapshot(t, debtId, bankId);
    expect(debt?.amountCents).toBe(70000);
    expect(debt?.paidOffAt).toBeUndefined();
    expect(account?.amountCents).toBe(170000);
  });

  it("stores the payment with its debt, account, amount and date", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId);

    const paymentId = await client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 30000,
      date: PAYMENT_DATE,
    });

    const payment = await t.run((ctx) => ctx.db.get(paymentId));
    expect(payment).toMatchObject({
      userId,
      debtId,
      accountId: bankId,
      amountCents: 30000,
      date: PAYMENT_DATE,
    });
  });

  it("keeps net worth and lowers liquidity by the amount paid", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId);

    const before = await client.query(api.netWorth.summary, {});
    await client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 30000,
      date: PAYMENT_DATE,
    });
    const after = await client.query(api.netWorth.summary, {});

    expect(before).toEqual({ netWorthCents: 150000, liquidityCents: 200000 });
    expect(after).toEqual({ netWorthCents: 150000, liquidityCents: 170000 });
  });

  it("can also pay from cash", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId } = await seed(t, userId);
    const cashId = await t.run((ctx) =>
      ctx.db.insert("assets", {
        userId,
        name: "Cartera",
        type: "cash",
        amountCents: 10000,
      }),
    );

    await client.mutation(api.debtPayments.record, {
      debtId,
      accountId: cashId,
      amountCents: 4000,
      date: PAYMENT_DATE,
    });

    const { debt, account } = await snapshot(t, debtId, cashId);
    expect(debt?.amountCents).toBe(96000);
    expect(account?.amountCents).toBe(6000);
  });
});

describe("US3.4 AC3 · limits", () => {
  it("rejects more than what is pending and changes nothing", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId);
    const before = await snapshot(t, debtId, bankId);

    await expectConvexError(
      client.mutation(api.debtPayments.record, {
        debtId,
        accountId: bankId,
        amountCents: 100001,
        date: PAYMENT_DATE,
      }),
      {
        code: "AMOUNT_EXCEEDS_DEBT",
        message: "L'import supera el que queda per pagar.",
        pendingCents: 100000,
      },
    );

    expect(await snapshot(t, debtId, bankId)).toEqual(before);
  });

  it("rejects more than the account's balance and changes nothing", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId, { bankCents: 20000 });
    const before = await snapshot(t, debtId, bankId);

    await expectConvexError(
      client.mutation(api.debtPayments.record, {
        debtId,
        accountId: bankId,
        amountCents: 30000,
        date: PAYMENT_DATE,
      }),
      {
        code: "INSUFFICIENT_BALANCE",
        message: "No hi ha prou saldo al compte.",
        balanceCents: 20000,
        accountName: "CaixaBank",
      },
    );

    expect(await snapshot(t, debtId, bankId)).toEqual(before);
  });

  it.each([0, -50000, 12.5])(
    "rejects an amount of %s cents and changes nothing",
    async (amountCents) => {
      const t = setup();
      const { userId, client } = await signedInAs(t, "Ana");
      const { debtId, bankId } = await seed(t, userId);
      const before = await snapshot(t, debtId, bankId);

      await expectConvexError(
        client.mutation(api.debtPayments.record, {
          debtId,
          accountId: bankId,
          amountCents,
          date: PAYMENT_DATE,
        }),
        { code: "INVALID_AMOUNT" },
      );

      expect(await snapshot(t, debtId, bankId)).toEqual(before);
    },
  );

  it("rejects an invalid date and changes nothing", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId);
    const before = await snapshot(t, debtId, bankId);

    await expectConvexError(
      client.mutation(api.debtPayments.record, {
        debtId,
        accountId: bankId,
        amountCents: 30000,
        date: 1.5,
      }),
      { code: "INVALID_DATE" },
    );

    expect(await snapshot(t, debtId, bankId)).toEqual(before);
  });

  it("allows paying the whole balance and leaves the account at 0", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId, { bankCents: 30000 });

    await client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 30000,
      date: PAYMENT_DATE,
    });

    const { debt, account } = await snapshot(t, debtId, bankId);
    expect(account?.amountCents).toBe(0);
    expect(debt?.amountCents).toBe(70000);
  });
});

describe("US3.4 AC4 · paying off a debt", () => {
  async function payOff(t: TestConvex) {
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId);
    await client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 60000,
      date: PAYMENT_DATE,
    });
    await client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 40000,
      date: LATER_PAYMENT_DATE,
    });
    return { userId, client, debtId, bankId };
  }

  it("marks the debt as paid off on the date of the last payment", async () => {
    const t = setup();
    const { debtId, bankId } = await payOff(t);

    const { debt, account, payments } = await snapshot(t, debtId, bankId);
    expect(debt?.amountCents).toBe(0);
    expect(debt?.paidOffAt).toBe(LATER_PAYMENT_DATE);
    expect(account?.amountCents).toBe(100000);
    expect(payments).toHaveLength(2);
  });

  it("leaves the paid-off debt out of «Actius i deutes»", async () => {
    const t = setup();
    const { client } = await payOff(t);

    const { assets, debts } = await client.query(api.netWorth.list, {});
    expect(debts).toEqual([]);
    expect(assets).toHaveLength(2);
  });

  it("rejects another payment once the debt is paid off", async () => {
    const t = setup();
    const { client, debtId, bankId } = await payOff(t);
    const before = await snapshot(t, debtId, bankId);

    await expectConvexError(
      client.mutation(api.debtPayments.record, {
        debtId,
        accountId: bankId,
        amountCents: 1000,
        date: LATER_PAYMENT_DATE,
      }),
      { code: "DEBT_PAID_OFF", message: "Aquest deute ja està liquidat." },
    );

    expect(await snapshot(t, debtId, bankId)).toEqual(before);
  });

  it("net worth ignores a paid-off debt even if it still has an amount", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    await t.run(async (ctx) => {
      await ctx.db.insert("assets", {
        userId,
        name: "CaixaBank",
        type: "bankAccount",
        amountCents: 200000,
      });
      await ctx.db.insert("debts", {
        userId,
        concept: "Préstec antic",
        amountCents: 50000,
        dueDate: DUE_DATE,
        paidOffAt: PAYMENT_DATE,
      });
    });

    const summary = await client.query(api.netWorth.summary, {});
    expect(summary).toEqual({ netWorthCents: 200000, liquidityCents: 200000 });
  });
});

describe("US3.4 · source account", () => {
  it("rejects paying from an asset that is not an account or cash", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, investmentId } = await seed(t, userId);
    const before = await snapshot(t, debtId, investmentId);

    await expectConvexError(
      client.mutation(api.debtPayments.record, {
        debtId,
        accountId: investmentId,
        amountCents: 10000,
        date: PAYMENT_DATE,
      }),
      { code: "INVALID_ACCOUNT" },
    );

    expect(await snapshot(t, debtId, investmentId)).toEqual(before);
  });
});

describe("US3.4 · ownership", () => {
  it("rejects paying another user's debt", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const bob = await signedInAs(t, "Bob");
    const { debtId } = await seed(t, bob.userId);
    const { bankId } = await seed(t, ana.userId);
    const before = await snapshot(t, debtId, bankId);

    await expectConvexError(
      ana.client.mutation(api.debtPayments.record, {
        debtId,
        accountId: bankId,
        amountCents: 10000,
        date: PAYMENT_DATE,
      }),
      { code: "NOT_FOUND", message: "No s'ha trobat aquest deute." },
    );

    expect(await snapshot(t, debtId, bankId)).toEqual(before);
  });

  it("rejects paying from another user's account", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const bob = await signedInAs(t, "Bob");
    const { debtId } = await seed(t, ana.userId);
    const { bankId } = await seed(t, bob.userId);
    const before = await snapshot(t, debtId, bankId);

    await expectConvexError(
      ana.client.mutation(api.debtPayments.record, {
        debtId,
        accountId: bankId,
        amountCents: 10000,
        date: PAYMENT_DATE,
      }),
      { code: "NOT_FOUND", message: "No s'ha trobat aquest compte." },
    );

    expect(await snapshot(t, debtId, bankId)).toEqual(before);
  });

  it("requires a session", async () => {
    const t = setup();
    const { userId } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId);

    await expectConvexError(
      t.mutation(api.debtPayments.record, {
        debtId,
        accountId: bankId,
        amountCents: 10000,
        date: PAYMENT_DATE,
      }),
      { code: "UNAUTHENTICATED" },
    );
  });
});

describe("US3.4 · a payment is not a movement", () => {
  it("does not create a transaction nor change the month's savings", async () => {
    const t = setup();
    const { userId, client } = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, userId);

    await client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 30000,
      date: PAYMENT_DATE,
    });

    const transactions = await t.run((ctx) =>
      ctx.db.query("transactions").collect(),
    );
    expect(transactions).toEqual([]);

    const savings = await client.query(api.transactions.monthlySavings, {
      monthStart: Date.UTC(2026, 10, 1),
      monthEnd: Date.UTC(2026, 10, 30, 23, 59, 59, 999),
    });
    expect(savings).toEqual({
      incomeCents: 0,
      expenseCents: 0,
      savingsCents: 0,
    });
  });
});
