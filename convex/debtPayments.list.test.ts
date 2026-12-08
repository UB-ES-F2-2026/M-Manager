/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// US3.4 · History of a debt's payments on its edit screen:
// «{data} · {import} · {compte}», newest first.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const DUE_DATE = Date.UTC(2026, 11, 31); // 31 Dec 2026
const NOV_10 = Date.UTC(2026, 10, 10);
const NOV_20 = Date.UTC(2026, 10, 20);
const DEC_1 = Date.UTC(2026, 11, 1);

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

/** A debt of 1.000 €, a bank account of 2.000 € and 300 € in cash. */
async function seed(t: TestConvex, userId: Id<"users">) {
  return t.run(async (ctx) => ({
    debtId: await ctx.db.insert("debts", {
      userId,
      concept: "Préstec cotxe",
      amountCents: 100000,
      dueDate: DUE_DATE,
    }),
    bankId: await ctx.db.insert("assets", {
      userId,
      name: "CaixaBank",
      type: "bankAccount",
      amountCents: 200000,
    }),
    cashId: await ctx.db.insert("assets", {
      userId,
      name: "Efectiu",
      type: "cash",
      amountCents: 30000,
    }),
  }));
}

/** Inserts a payment directly, so the order of the dates is under the test's control. */
function insertPayment(
  t: TestConvex,
  payment: {
    userId: Id<"users">;
    debtId: Id<"debts">;
    accountId: Id<"assets">;
    amountCents: number;
    date: number;
  },
) {
  return t.run((ctx) => ctx.db.insert("debtPayments", payment));
}

describe("US3.4 · payments of a debt", () => {
  it("lists the debt's payments newest first, with the account's name", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const { debtId, bankId, cashId } = await seed(t, ana.userId);
    const base = { userId: ana.userId, debtId };
    await insertPayment(t, { ...base, accountId: bankId, amountCents: 20000, date: NOV_10 });
    await insertPayment(t, { ...base, accountId: cashId, amountCents: 5000, date: DEC_1 });
    await insertPayment(t, { ...base, accountId: bankId, amountCents: 10000, date: NOV_20 });

    const payments = await ana.client.query(api.debtPayments.listForDebt, {
      debtId: String(debtId),
    });

    expect(payments).toMatchObject([
      { date: DEC_1, amountCents: 5000, accountId: cashId, accountName: "Efectiu" },
      { date: NOV_20, amountCents: 10000, accountId: bankId, accountName: "CaixaBank" },
      { date: NOV_10, amountCents: 20000, accountId: bankId, accountName: "CaixaBank" },
    ]);
  });

  it("shows a payment recorded with debtPayments.record", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, ana.userId);
    const paymentId = await ana.client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 25000,
      date: NOV_10,
    });

    expect(
      await ana.client.query(api.debtPayments.listForDebt, { debtId: String(debtId) }),
    ).toEqual([
      {
        _id: paymentId,
        date: NOV_10,
        amountCents: 25000,
        accountId: bankId,
        accountName: "CaixaBank",
      },
    ]);
  });

  it("only lists the payments of that debt", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const { debtId, bankId } = await seed(t, ana.userId);
    const otherDebtId = await t.run((ctx) =>
      ctx.db.insert("debts", {
        userId: ana.userId,
        concept: "Hipoteca",
        amountCents: 500000,
        dueDate: DUE_DATE,
      }),
    );
    const base = { userId: ana.userId, accountId: bankId, date: NOV_10 };
    await insertPayment(t, { ...base, debtId, amountCents: 1000 });
    await insertPayment(t, { ...base, debtId: otherDebtId, amountCents: 2000 });

    const payments = await ana.client.query(api.debtPayments.listForDebt, {
      debtId: String(debtId),
    });

    expect(payments?.map((payment) => payment.amountCents)).toEqual([1000]);
  });

  it("returns an empty list for a debt without payments", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const { debtId } = await seed(t, ana.userId);

    expect(
      await ana.client.query(api.debtPayments.listForDebt, { debtId: String(debtId) }),
    ).toEqual([]);
  });

  it("gives a null account name when the account was deleted", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const { debtId, cashId } = await seed(t, ana.userId);
    await insertPayment(t, {
      userId: ana.userId,
      debtId,
      accountId: cashId,
      amountCents: 1000,
      date: NOV_10,
    });
    await t.run((ctx) => ctx.db.delete(cashId));

    const payments = await ana.client.query(api.debtPayments.listForDebt, {
      debtId: String(debtId),
    });

    expect(payments).toMatchObject([{ amountCents: 1000, accountName: null }]);
  });

  it("returns null for another user's debt, a deleted debt or a malformed id", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const biel = await signedInAs(t, "Biel");
    const { debtId, bankId } = await seed(t, ana.userId);
    await insertPayment(t, {
      userId: ana.userId,
      debtId,
      accountId: bankId,
      amountCents: 1000,
      date: NOV_10,
    });

    expect(
      await biel.client.query(api.debtPayments.listForDebt, { debtId: String(debtId) }),
    ).toBeNull();
    expect(
      await ana.client.query(api.debtPayments.listForDebt, { debtId: "not-an-id" }),
    ).toBeNull();

    await t.run((ctx) => ctx.db.delete(debtId));
    expect(
      await ana.client.query(api.debtPayments.listForDebt, { debtId: String(debtId) }),
    ).toBeNull();
  });

  it("requires a signed-in user", async () => {
    const t = setup();

    await expectConvexError(t.query(api.debtPayments.listForDebt, { debtId: "x" }), {
      code: "UNAUTHENTICATED",
    });
  });
});
