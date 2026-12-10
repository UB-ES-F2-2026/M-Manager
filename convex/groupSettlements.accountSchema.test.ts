/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";

// US4.5 · Settlements paid from an account and confirmed by the creditor:
// the debtor's account, the confirmation state and the creditor's account.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function seed(t: TestConvex) {
  return t.run(async (ctx) => {
    const ana = await ctx.db.insert("users", { name: "Ana" });
    const bert = await ctx.db.insert("users", { name: "Bert" });
    const groupId = await ctx.db.insert("groups", { name: "Pis", description: "", code: "K7M2QX" });
    const bertPayroll = await ctx.db.insert("assets", {
      userId: bert,
      name: "Compte nòmina",
      type: "bankAccount",
      amountCents: 10_000,
    });
    const anaCash = await ctx.db.insert("assets", {
      userId: ana,
      name: "Efectiu",
      type: "cash",
      amountCents: 2_000,
    });
    const settlement = {
      groupId,
      fromUserId: bert,
      toUserId: ana,
      amountCents: 3_000,
      recordedBy: bert,
    };
    return { bertPayroll, anaCash, settlement };
  });
}

describe("US4.5 · groupSettlements account and confirmation fields", () => {
  it("keeps the settlements saved before US4.5 valid, without accounts or confirmation", async () => {
    const t = setup();
    const { settlement } = await seed(t);

    const stored = await t.run(async (ctx) =>
      ctx.db.get(await ctx.db.insert("groupSettlements", settlement)),
    );

    expect(stored).toMatchObject(settlement);
    expect(stored?.fromAccountId).toBeUndefined();
    expect(stored?.confirmation).toBeUndefined();
    expect(stored?.toAccountId).toBeUndefined();
  });

  it("stores a payment from the debtor's account, pending confirmation", async () => {
    const t = setup();
    const { settlement, bertPayroll } = await seed(t);

    const stored = await t.run(async (ctx) =>
      ctx.db.get(
        await ctx.db.insert("groupSettlements", {
          ...settlement,
          fromAccountId: bertPayroll,
          confirmation: "pending",
        }),
      ),
    );

    expect(stored).toMatchObject({ fromAccountId: bertPayroll, confirmation: "pending" });
    expect(stored?.toAccountId).toBeUndefined();
  });

  it("stores the creditor's account once confirmed, or none for «Sense compte»", async () => {
    const t = setup();
    const { settlement, anaCash } = await seed(t);

    const [toAccount, withoutAccount] = await t.run(async (ctx) => {
      const first = await ctx.db.insert("groupSettlements", { ...settlement, confirmation: "pending" });
      await ctx.db.patch(first, { confirmation: "confirmed", toAccountId: anaCash });
      const second = await ctx.db.insert("groupSettlements", {
        ...settlement,
        confirmation: "confirmed",
      });
      return [await ctx.db.get(first), await ctx.db.get(second)];
    });

    expect(toAccount).toMatchObject({ confirmation: "confirmed", toAccountId: anaCash });
    expect(withoutAccount?.confirmation).toBe("confirmed");
    expect(withoutAccount?.toAccountId).toBeUndefined();
  });

  it("rejects a confirmation state other than pending or confirmed", async () => {
    const t = setup();
    const { settlement } = await seed(t);

    await expect(
      t.run(async (ctx) => {
        await ctx.db.insert("groupSettlements", {
          ...settlement,
          // @ts-expect-error: only "pending" or "confirmed".
          confirmation: "rejected",
        });
      }),
    ).rejects.toThrow();
  });
});
