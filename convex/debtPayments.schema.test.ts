/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";

// US3.4 · Schema of debt payments (a debt paid from an account or cash)
// and of `paidOffAt`, which the payment mutation and net worth rely on.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const DUE_DATE = Date.parse("2026-12-01T00:00:00.000Z");
const PAYMENT_DATE_1 = Date.parse("2026-11-10T00:00:00.000Z");
const PAYMENT_DATE_2 = Date.parse("2026-11-20T00:00:00.000Z");

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function seed(t: TestConvex) {
  return t.run(async (ctx) => {
    const ana = await ctx.db.insert("users", { name: "Ana" });
    const debt1 = await ctx.db.insert("debts", {userId: ana, concept: "Cotxe", amountCents: 10000, dueDate: DUE_DATE });
    const debt2 = await ctx.db.insert("debts", {userId: ana, concept: "Targeta", amountCents: 750, dueDate: DUE_DATE});
    const bank = await ctx.db.insert("assets", { userId: ana, name: "CaixaBank", type: "bankAccount", amountCents: 15000});
    return { ana, debt1, debt2, bank};
  });
}

describe("US3.4 · debtPayments schema", () => {
  it("stores the debt payments", async () => {
    const t = setup();
    const { ana, debt1, bank } = await seed(t);
    const payment = {
      userId: ana,
      debtId: debt1,
      accountId: bank,
      amountCents: 2500,
      date: PAYMENT_DATE_1,
    };

    const stored = await t.run(async (ctx) =>
      ctx.db.get(await ctx.db.insert("debtPayments",payment)),
    );

    expect(stored).toMatchObject(payment);
  });

  it("lists only one debt's payments ordered by date", async () => {
    const t = setup();
    const { ana, debt1, debt2, bank } = await seed(t);

    const amounts = await t.run(async (ctx) => {
        await ctx.db.insert("debtPayments", {
            userId: ana,
            debtId: debt1,
            accountId: bank,
            amountCents: 3000,
            date: PAYMENT_DATE_2,
          });
          await ctx.db.insert("debtPayments", {
            userId: ana,
            debtId: debt1,
            accountId: bank,
            amountCents: 1500,
            date: PAYMENT_DATE_1,
          });
          await ctx.db.insert("debtPayments", {
            userId: ana,
            debtId: debt2,
            accountId: bank,
            amountCents: 500,
            date: PAYMENT_DATE_1,
      });
      const payments = await ctx.db
        .query("debtPayments")
        .withIndex("by_debt_and_date", (q) => q.eq("debtId", debt1))
        .collect();
      return payments.map((payment) => payment.amountCents);
    });

    expect(amounts).toEqual([1500, 3000]);
  });

  it("rejects a debt payment without an account", async () => {
    const t = setup();
    const { ana, debt1 } = await seed(t);

    await expect(
      t.run(async (ctx) => {
        // @ts-expect-error: accountId is required.
        await ctx.db.insert("debtPayments", {
          userId: ana,
          debtId: debt1,
          amountCents: 1000,
          date: PAYMENT_DATE_1,
        });
      }),
    ).rejects.toThrow();
  });

  it("allows optional paidOffAt on debts", async () => {
    const t = setup();
    const { debt1 } = await seed(t);

    const before = await t.run((ctx) => ctx.db.get(debt1));
    expect(before?.paidOffAt).toBeUndefined();

    const after = await t.run(async (ctx) => {
      await ctx.db.patch(debt1, { paidOffAt: PAYMENT_DATE_2 });
      return ctx.db.get(debt1);
    });

    expect(after?.paidOffAt).toBe(PAYMENT_DATE_2);
  });
});
