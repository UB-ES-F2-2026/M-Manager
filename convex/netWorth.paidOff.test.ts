/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// US3.4 · Progress of each debt (what has been paid so far) and the
// «Deutes liquidats» section with the paid-off debts.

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

/** A bank account of 5.000 €, to pay the debts from. */
function insertBank(t: TestConvex, userId: Id<"users">) {
  return t.run((ctx) =>
    ctx.db.insert("assets", {
      userId,
      name: "CaixaBank",
      type: "bankAccount",
      amountCents: 500000,
    }),
  );
}

/** Inserts a debt directly; with `paidOffAt` it is already paid off. */
function insertDebt(
  t: TestConvex,
  userId: Id<"users">,
  concept: string,
  amountCents: number,
  paidOffAt?: number,
) {
  return t.run((ctx) =>
    ctx.db.insert("debts", {
      userId,
      concept,
      amountCents,
      dueDate: DUE_DATE,
      ...(paidOffAt === undefined ? {} : { paidOffAt }),
    }),
  );
}

describe("US3.4 · what each pending debt has been paid (progress bar)", () => {
  it("adds up the debt's payments in paidCents", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const bankId = await insertBank(t, ana.userId);
    const debtId = await insertDebt(t, ana.userId, "Préstec cotxe", 100000);
    for (const [amountCents, date] of [
      [20000, NOV_10],
      [5000, NOV_20],
    ] as const) {
      await ana.client.mutation(api.debtPayments.record, {
        debtId,
        accountId: bankId,
        amountCents,
        date,
      });
    }

    const { debts } = await ana.client.query(api.netWorth.list, {});

    // 1.000 € at first: 250 € paid, 750 € pending.
    expect(debts).toMatchObject([{ _id: debtId, amountCents: 75000, paidCents: 25000 }]);
  });

  it("gives paidCents 0 to a debt without payments", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    await insertDebt(t, ana.userId, "Mòbil", 30000);

    const { debts } = await ana.client.query(api.netWorth.list, {});

    expect(debts).toMatchObject([{ amountCents: 30000, paidCents: 0 }]);
  });

  it("only counts the payments of each debt", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const bankId = await insertBank(t, ana.userId);
    const carId = await insertDebt(t, ana.userId, "Cotxe", 100000);
    const phoneId = await insertDebt(t, ana.userId, "Mòbil", 30000);
    await ana.client.mutation(api.debtPayments.record, {
      debtId: carId,
      accountId: bankId,
      amountCents: 10000,
      date: NOV_10,
    });
    await ana.client.mutation(api.debtPayments.record, {
      debtId: phoneId,
      accountId: bankId,
      amountCents: 3000,
      date: NOV_10,
    });

    const { debts } = await ana.client.query(api.netWorth.list, {});

    expect(Object.fromEntries(debts.map((debt) => [debt.concept, debt.paidCents]))).toEqual({
      Cotxe: 10000,
      Mòbil: 3000,
    });
  });
});

describe("US3.4 · «Deutes liquidats»", () => {
  it("lists the paid-off debts with their date and what was paid, and leaves them out of list", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const bankId = await insertBank(t, ana.userId);
    const debtId = await insertDebt(t, ana.userId, "Préstec cotxe", 100000);
    await ana.client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 40000,
      date: NOV_10,
    });
    await ana.client.mutation(api.debtPayments.record, {
      debtId,
      accountId: bankId,
      amountCents: 60000,
      date: NOV_20,
    });

    expect(await ana.client.query(api.netWorth.listPaidOff, {})).toMatchObject([
      { _id: debtId, concept: "Préstec cotxe", amountCents: 0, paidOffAt: NOV_20, paidCents: 100000 },
    ]);
    expect((await ana.client.query(api.netWorth.list, {})).debts).toEqual([]);
  });

  it("does not list pending debts", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    await insertDebt(t, ana.userId, "Mòbil", 30000);

    expect(await ana.client.query(api.netWorth.listPaidOff, {})).toEqual([]);
  });

  it("sorts the paid-off debts from the most recently paid off", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    await insertDebt(t, ana.userId, "Novembre 10", 0, NOV_10);
    await insertDebt(t, ana.userId, "Desembre 1", 0, DEC_1);
    await insertDebt(t, ana.userId, "Novembre 20", 0, NOV_20);

    const debts = await ana.client.query(api.netWorth.listPaidOff, {});

    expect(debts.map((debt) => debt.concept)).toEqual([
      "Desembre 1",
      "Novembre 20",
      "Novembre 10",
    ]);
  });

  it("gives paidCents 0 to a debt paid off by editing its amount to 0", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const debtId = await insertDebt(t, ana.userId, "Préstec familiar", 50000);

    await ana.client.mutation(api.netWorth.updateDebt, {
      debtId,
      concept: "Préstec familiar",
      amountCents: 0,
      dueDate: DUE_DATE,
    });

    expect(await ana.client.query(api.netWorth.listPaidOff, {})).toMatchObject([
      { _id: debtId, amountCents: 0, paidCents: 0 },
    ]);
  });

  it("only lists the caller's paid-off debts", async () => {
    const t = setup();
    const ana = await signedInAs(t, "Ana");
    const biel = await signedInAs(t, "Biel");
    await insertDebt(t, ana.userId, "De l'Ana", 0, NOV_10);
    await insertDebt(t, biel.userId, "Del Biel", 0, NOV_10);

    const debts = await ana.client.query(api.netWorth.listPaidOff, {});

    expect(debts.map((debt) => debt.concept)).toEqual(["De l'Ana"]);
  });

  it("requires a signed-in user", async () => {
    const t = setup();

    await expectConvexError(t.query(api.netWorth.listPaidOff, {}), {
      code: "UNAUTHENTICATED",
    });
  });
});
