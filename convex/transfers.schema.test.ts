/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";

// US3.6 · Schema of transfers between two of the user's own accounts,
// listed in the history and in the «Compte» filter of both accounts.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function seed(t: TestConvex) {
  return t.run(async (ctx) => {
    const ana = await ctx.db.insert("users", { name: "Ana" });
    const payroll = await ctx.db.insert("assets", {
      userId: ana,
      name: "Compte nòmina",
      type: "bankAccount",
      amountCents: 100000,
    });
    const savings = await ctx.db.insert("assets", {
      userId: ana,
      name: "Estalvis",
      type: "bankAccount",
      amountCents: 50000,
    });
    const cash = await ctx.db.insert("assets", {
      userId: ana,
      name: "Efectiu",
      type: "cash",
      amountCents: 2000,
    });
    return { ana, payroll, savings, cash };
  });
}

describe("US3.6 · transfers schema", () => {
  it("stores origin, destination, amount, date and concept", async () => {
    const t = setup();
    const { ana, payroll, savings } = await seed(t);
    const transfer = {
      userId: ana,
      fromAccountId: payroll,
      toAccountId: savings,
      amountCents: 20000,
      date: Date.UTC(2026, 11, 1),
      concept: "Transferència",
    };

    const stored = await t.run(async (ctx) =>
      ctx.db.get(await ctx.db.insert("transfers", transfer)),
    );

    expect(stored).toMatchObject(transfer);
  });

  it("finds an account's transfers both as origin and as destination", async () => {
    const t = setup();
    const { ana, payroll, savings, cash } = await seed(t);

    const { outgoing, incoming } = await t.run(async (ctx) => {
      await ctx.db.insert("transfers", {
        userId: ana,
        fromAccountId: payroll,
        toAccountId: savings,
        amountCents: 100,
        date: Date.UTC(2026, 11, 1),
        concept: "Estalvi",
      });
      await ctx.db.insert("transfers", {
        userId: ana,
        fromAccountId: cash,
        toAccountId: payroll,
        amountCents: 200,
        date: Date.UTC(2026, 11, 2),
        concept: "Ingrés d'efectiu",
      });
      const outgoing = await ctx.db
        .query("transfers")
        .withIndex("by_from_account_and_date", (q) => q.eq("fromAccountId", payroll))
        .collect();
      const incoming = await ctx.db
        .query("transfers")
        .withIndex("by_to_account_and_date", (q) => q.eq("toAccountId", payroll))
        .collect();
      return { outgoing, incoming };
    });

    expect(outgoing.map((transfer) => transfer.amountCents)).toEqual([100]);
    expect(incoming.map((transfer) => transfer.amountCents)).toEqual([200]);
  });

  it("lists a user's transfers by date", async () => {
    const t = setup();
    const { ana, payroll, savings } = await seed(t);

    const concepts = await t.run(async (ctx) => {
      await ctx.db.insert("transfers", {
        userId: ana,
        fromAccountId: payroll,
        toAccountId: savings,
        amountCents: 100,
        date: Date.UTC(2026, 11, 5),
        concept: "Segona",
      });
      await ctx.db.insert("transfers", {
        userId: ana,
        fromAccountId: savings,
        toAccountId: payroll,
        amountCents: 100,
        date: Date.UTC(2026, 11, 1),
        concept: "Primera",
      });
      const transfers = await ctx.db
        .query("transfers")
        .withIndex("by_user_and_date", (q) => q.eq("userId", ana))
        .collect();
      return transfers.map((transfer) => transfer.concept);
    });

    expect(concepts).toEqual(["Primera", "Segona"]);
  });

  it("rejects a transfer without a destination account", async () => {
    const t = setup();
    const { ana, payroll } = await seed(t);

    await expect(
      t.run(async (ctx) => {
        // @ts-expect-error: toAccountId is required.
        await ctx.db.insert("transfers", {
          userId: ana,
          fromAccountId: payroll,
          amountCents: 100,
          date: Date.UTC(2026, 11, 1),
          concept: "Transferència",
        });
      }),
    ).rejects.toThrow();
  });
});
