/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// US3.5 · Schema of movements with an account: the field that the balance
// updates and the «Compte» filter in the history rely on.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const DAY = 24 * 60 * 60 * 1000;
const JAN_1 = new Date(2026, 0, 1).getTime();

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function seed(t: TestConvex) {
  return t.run(async (ctx) => {
    const ana = await ctx.db.insert("users", { name: "Ana" });
    const bank = await ctx.db.insert("assets", {
      userId: ana,
      name: "Compte corrent",
      type: "bankAccount",
      amountCents: 100000,
    });
    const cash = await ctx.db.insert("assets", {
      userId: ana,
      name: "Efectiu",
      type: "cash",
      amountCents: 5000,
    });
    return { ana, bank, cash };
  });
}

describe("US3.5 · transactions schema", () => {
  it("stores the account a movement uses", async () => {
    const t = setup();
    const { ana, bank } = await seed(t);
    const movement = {
      userId: ana,
      type: "expense" as const,
      amountCents: 2500,
      date: JAN_1,
      category: "groceries" as const,
      concept: "Supermercat",
      accountId: bank,
    };

    const stored = await t.run(async (ctx) =>
      ctx.db.get(await ctx.db.insert("transactions", movement)),
    );

    expect(stored).toMatchObject(movement);
  });

  it("still accepts movements without an account («Sense compte» and old ones)", async () => {
    const t = setup();
    const { ana } = await seed(t);

    const stored = await t.run(async (ctx) =>
      ctx.db.get(
        await ctx.db.insert("transactions", {
          userId: ana,
          type: "income",
          amountCents: 150000,
          date: JAN_1,
          category: "salary",
          concept: "Nòmina",
        }),
      ),
    );

    expect(stored).not.toBeNull();
    expect(stored?.accountId).toBeUndefined();
  });

  it("rejects an account that is not an asset", async () => {
    const t = setup();
    const { ana } = await seed(t);

    await expect(
      t.run(async (ctx) => {
        const debt = await ctx.db.insert("debts", {
          userId: ana,
          concept: "Préstec",
          amountCents: 100000,
          dueDate: JAN_1,
        });
        await ctx.db.insert("transactions", {
          userId: ana,
          type: "expense",
          amountCents: 2500,
          date: JAN_1,
          category: "other",
          concept: "Supermercat",
          // A debt id where an asset id is expected.
          accountId: debt as unknown as Id<"assets">,
        });
      }),
    ).rejects.toThrow();
  });

  it("lists only one account's movements, ordered by date", async () => {
    const t = setup();
    const { ana, bank, cash } = await seed(t);

    const concepts = await t.run(async (ctx) => {
      const base = { userId: ana, type: "expense" as const, category: "groceries" as const };
      await ctx.db.insert("transactions", {
        ...base,
        amountCents: 300,
        date: JAN_1 + 2 * DAY,
        concept: "Tercer",
        accountId: bank,
      });
      await ctx.db.insert("transactions", {
        ...base,
        amountCents: 100,
        date: JAN_1,
        concept: "Primer",
        accountId: bank,
      });
      await ctx.db.insert("transactions", {
        ...base,
        amountCents: 200,
        date: JAN_1 + DAY,
        concept: "Efectiu",
        accountId: cash,
      });
      await ctx.db.insert("transactions", {
        ...base,
        amountCents: 400,
        date: JAN_1 + DAY,
        concept: "Sense compte",
      });

      const movements = await ctx.db
        .query("transactions")
        .withIndex("by_account_and_date", (q) => q.eq("accountId", bank))
        .collect();
      return movements.map((movement) => movement.concept);
    });

    expect(concepts).toEqual(["Primer", "Tercer"]);
  });
});
