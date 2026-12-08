/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// US3.6 · Transfers between the user's own accounts: both balances move at
// once, they are neither income nor expense, and edits keep balances right.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const DEC_1 = Date.UTC(2026, 11, 1);
const DEC_5 = Date.UTC(2026, 11, 5);
const DEC_10 = Date.UTC(2026, 11, 10);

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function signedInAs(t: TestConvex, name: string) {
  const userId = await t.run((ctx) => ctx.db.insert("users", { name }));
  return { userId, client: t.withIdentity({ subject: `${userId}|session` }) };
}

async function addAsset(
  t: TestConvex,
  userId: Id<"users">,
  name: string,
  amountCents: number,
  type: "bankAccount" | "cash" | "investment" = "bankAccount",
) {
  return t.run((ctx) => ctx.db.insert("assets", { userId, name, type, amountCents }));
}

async function balanceOf(t: TestConvex, accountId: Id<"assets">) {
  return t.run(async (ctx) => (await ctx.db.get(accountId))?.amountCents);
}

async function expectConvexError(
  promise: Promise<unknown>,
  expected: Record<string, unknown>,
) {
  const error: unknown = await promise.then(
    () => expect.fail(`Expected ${String(expected.code)}`),
    (rejection: unknown) => rejection,
  );
  expect(error).toBeInstanceOf(ConvexError);
  const data: unknown = (error as { data: unknown }).data;
  const parsed: unknown = typeof data === "string" ? JSON.parse(data) : data;
  expect(parsed).toMatchObject(expected);
}

/** Ana with «Compte nòmina» (1.000 €) and «Estalvis» (500 €). */
async function anaWithTwoAccounts(t: TestConvex) {
  const ana = await signedInAs(t, "Ana");
  const payroll = await addAsset(t, ana.userId, "Compte nòmina", 100000);
  const savings = await addAsset(t, ana.userId, "Estalvis", 50000);
  return { ...ana, payroll, savings };
}

describe("US3.6 · create a transfer", () => {
  it("moves the amount from the origin to the destination", async () => {
    const t = setup();
    const { client, payroll, savings } = await anaWithTwoAccounts(t);

    await client.mutation(api.transfers.create, {
      fromAccountId: payroll,
      toAccountId: savings,
      amountCents: 20000,
      date: DEC_1,
    });

    expect(await balanceOf(t, payroll)).toBe(80000);
    expect(await balanceOf(t, savings)).toBe(70000);
  });

  it("stores «Transferència» when the concept is empty and trims it otherwise", async () => {
    const t = setup();
    const { client, payroll, savings } = await anaWithTwoAccounts(t);

    const withoutConcept = await client.mutation(api.transfers.create, {
      fromAccountId: payroll,
      toAccountId: savings,
      amountCents: 100,
      date: DEC_1,
      concept: "   ",
    });
    const withConcept = await client.mutation(api.transfers.create, {
      fromAccountId: payroll,
      toAccountId: savings,
      amountCents: 100,
      date: DEC_1,
      concept: "  Estalvi del mes  ",
    });

    const concepts = await t.run(async (ctx) => [
      (await ctx.db.get(withoutConcept))?.concept,
      (await ctx.db.get(withConcept))?.concept,
    ]);
    expect(concepts).toEqual(["Transferència", "Estalvi del mes"]);
  });

  it("is neither income nor expense: savings and net worth do not change", async () => {
    const t = setup();
    const { client, payroll, savings } = await anaWithTwoAccounts(t);
    const before = await client.query(api.netWorth.summary, {});

    await client.mutation(api.transfers.create, {
      fromAccountId: payroll,
      toAccountId: savings,
      amountCents: 30000,
      date: DEC_1,
    });

    expect(await client.query(api.netWorth.summary, {})).toEqual(before);
    expect(
      await client.query(api.transactions.monthlySavings, {
        monthStart: DEC_1,
        monthEnd: Date.UTC(2026, 11, 31),
      }),
    ).toEqual({ incomeCents: 0, expenseCents: 0, savingsCents: 0 });
    expect(await t.run((ctx) => ctx.db.query("transactions").collect())).toEqual([]);
  });

  it("allows leaving the origin at exactly 0", async () => {
    const t = setup();
    const { client, payroll, savings } = await anaWithTwoAccounts(t);

    await client.mutation(api.transfers.create, {
      fromAccountId: savings,
      toAccountId: payroll,
      amountCents: 50000,
      date: DEC_1,
    });

    expect(await balanceOf(t, savings)).toBe(0);
    expect(await balanceOf(t, payroll)).toBe(150000);
  });

  it("rejects more than the origin's balance and saves nothing", async () => {
    const t = setup();
    const { client, payroll, savings } = await anaWithTwoAccounts(t);

    await expectConvexError(
      client.mutation(api.transfers.create, {
        fromAccountId: savings,
        toAccountId: payroll,
        amountCents: 50001,
        date: DEC_1,
      }),
      { code: "INSUFFICIENT_BALANCE", balanceCents: 50000, accountName: "Estalvis" },
    );

    expect(await balanceOf(t, savings)).toBe(50000);
    expect(await balanceOf(t, payroll)).toBe(100000);
    expect(await t.run((ctx) => ctx.db.query("transfers").collect())).toEqual([]);
  });

  it("rejects the same account as origin and destination", async () => {
    const t = setup();
    const { client, payroll } = await anaWithTwoAccounts(t);

    await expectConvexError(
      client.mutation(api.transfers.create, {
        fromAccountId: payroll,
        toAccountId: payroll,
        amountCents: 100,
        date: DEC_1,
      }),
      { code: "SAME_ACCOUNT" },
    );
  });

  it("only accepts bank accounts and cash", async () => {
    const t = setup();
    const { client, userId, payroll } = await anaWithTwoAccounts(t);
    const fund = await addAsset(t, userId, "Fons indexat", 300000, "investment");
    const wallet = await addAsset(t, userId, "Cartera", 2000, "cash");

    await expectConvexError(
      client.mutation(api.transfers.create, {
        fromAccountId: fund,
        toAccountId: payroll,
        amountCents: 100,
        date: DEC_1,
      }),
      { code: "INVALID_ACCOUNT" },
    );

    await client.mutation(api.transfers.create, {
      fromAccountId: wallet,
      toAccountId: payroll,
      amountCents: 2000,
      date: DEC_1,
    });
    expect(await balanceOf(t, wallet)).toBe(0);
  });

  it("does not use another user's account", async () => {
    const t = setup();
    const { client, payroll } = await anaWithTwoAccounts(t);
    const bert = await signedInAs(t, "Bert");
    const bertAccount = await addAsset(t, bert.userId, "Compte de Bert", 100000);

    await expectConvexError(
      client.mutation(api.transfers.create, {
        fromAccountId: payroll,
        toAccountId: bertAccount,
        amountCents: 100,
        date: DEC_1,
      }),
      { code: "NOT_FOUND" },
    );
    expect(await balanceOf(t, bertAccount)).toBe(100000);
  });

  it("rejects invalid amounts and anonymous users", async () => {
    const t = setup();
    const { client, payroll, savings } = await anaWithTwoAccounts(t);

    await expectConvexError(
      client.mutation(api.transfers.create, {
        fromAccountId: payroll,
        toAccountId: savings,
        amountCents: 0,
        date: DEC_1,
      }),
      { code: "INVALID_AMOUNT" },
    );
    await expectConvexError(
      t.mutation(api.transfers.create, {
        fromAccountId: payroll,
        toAccountId: savings,
        amountCents: 100,
        date: DEC_1,
      }),
      { code: "UNAUTHENTICATED" },
    );
  });
});

describe("US3.6 · edit and delete a transfer", () => {
  async function withTransfer(t: TestConvex) {
    const ana = await anaWithTwoAccounts(t);
    const transferId = await ana.client.mutation(api.transfers.create, {
      fromAccountId: ana.payroll,
      toAccountId: ana.savings,
      amountCents: 20000,
      date: DEC_1,
    });
    // Balances now: payroll 800 €, savings 700 €.
    return { ...ana, transferId };
  }

  it("recalculates both balances when the amount changes", async () => {
    const t = setup();
    const { client, payroll, savings, transferId } = await withTransfer(t);

    await client.mutation(api.transfers.update, {
      transferId,
      fromAccountId: payroll,
      toAccountId: savings,
      amountCents: 5000,
      date: DEC_1,
    });

    expect(await balanceOf(t, payroll)).toBe(95000);
    expect(await balanceOf(t, savings)).toBe(55000);
  });

  it("gives the money back to the old destination when it changes", async () => {
    const t = setup();
    const { client, userId, payroll, savings, transferId } = await withTransfer(t);
    const cash = await addAsset(t, userId, "Efectiu", 1000, "cash");

    await client.mutation(api.transfers.update, {
      transferId,
      fromAccountId: payroll,
      toAccountId: cash,
      amountCents: 20000,
      date: DEC_1,
    });

    expect(await balanceOf(t, payroll)).toBe(80000);
    expect(await balanceOf(t, savings)).toBe(50000);
    expect(await balanceOf(t, cash)).toBe(21000);
  });

  it("changes only the concept even if the destination already spent the money", async () => {
    const t = setup();
    const { client, payroll, savings, transferId } = await withTransfer(t);
    await t.run((ctx) => ctx.db.patch(savings, { amountCents: 0 }));

    await client.mutation(api.transfers.update, {
      transferId,
      fromAccountId: payroll,
      toAccountId: savings,
      amountCents: 20000,
      date: DEC_5,
      concept: "Estalvi de desembre",
    });

    expect(await balanceOf(t, payroll)).toBe(80000);
    expect(await balanceOf(t, savings)).toBe(0);
    const stored = await t.run((ctx) => ctx.db.get(transferId));
    expect(stored).toMatchObject({ concept: "Estalvi de desembre", date: DEC_5 });
  });

  it("does not save an edit that leaves an account below 0", async () => {
    const t = setup();
    const { client, payroll, savings, transferId } = await withTransfer(t);

    await expectConvexError(
      client.mutation(api.transfers.update, {
        transferId,
        fromAccountId: payroll,
        toAccountId: savings,
        amountCents: 100001,
        date: DEC_1,
      }),
      { code: "INSUFFICIENT_BALANCE", accountName: "Compte nòmina" },
    );

    expect(await balanceOf(t, payroll)).toBe(80000);
    expect(await balanceOf(t, savings)).toBe(70000);
    expect(await t.run((ctx) => ctx.db.get(transferId))).toMatchObject({ amountCents: 20000 });
  });

  it("puts both balances back where they were when deleted", async () => {
    const t = setup();
    const { client, payroll, savings, transferId } = await withTransfer(t);

    await client.mutation(api.transfers.remove, { transferId });

    expect(await balanceOf(t, payroll)).toBe(100000);
    expect(await balanceOf(t, savings)).toBe(50000);
    expect(await t.run((ctx) => ctx.db.get(transferId))).toBeNull();
  });

  it("does not delete it if the destination no longer has the money", async () => {
    const t = setup();
    const { client, savings, transferId } = await withTransfer(t);
    await t.run((ctx) => ctx.db.patch(savings, { amountCents: 100 }));

    await expectConvexError(client.mutation(api.transfers.remove, { transferId }), {
      code: "INSUFFICIENT_BALANCE",
      balanceCents: 100,
      accountName: "Estalvis",
    });
    expect(await t.run((ctx) => ctx.db.get(transferId))).not.toBeNull();
  });

  it("does not let another user edit or delete it", async () => {
    const t = setup();
    const { payroll, savings, transferId } = await withTransfer(t);
    const bert = await signedInAs(t, "Bert");

    await expectConvexError(
      bert.client.mutation(api.transfers.update, {
        transferId,
        fromAccountId: payroll,
        toAccountId: savings,
        amountCents: 1,
        date: DEC_1,
      }),
      { code: "NOT_FOUND" },
    );
    await expectConvexError(bert.client.mutation(api.transfers.remove, { transferId }), {
      code: "NOT_FOUND",
    });
    expect(await balanceOf(t, payroll)).toBe(80000);
  });
});

describe("US3.6 · transfers in the history", () => {
  async function anaWithThreeTransfers(t: TestConvex) {
    const ana = await anaWithTwoAccounts(t);
    const cash = await addAsset(t, ana.userId, "Efectiu", 5000, "cash");
    const create = (
      fromAccountId: Id<"assets">,
      toAccountId: Id<"assets">,
      date: number,
      concept: string,
    ) =>
      ana.client.mutation(api.transfers.create, {
        fromAccountId,
        toAccountId,
        amountCents: 1000,
        date,
        concept,
      });
    await create(ana.payroll, ana.savings, DEC_1, "Primera");
    await create(cash, ana.payroll, DEC_5, "Segona");
    await create(ana.savings, cash, DEC_10, "Tercera");
    return { ...ana, cash };
  }

  it("lists the user's transfers newest first with both account names", async () => {
    const t = setup();
    const { client } = await anaWithThreeTransfers(t);
    const bert = await signedInAs(t, "Bert");
    const bertA = await addAsset(t, bert.userId, "A", 1000);
    const bertB = await addAsset(t, bert.userId, "B", 1000);
    await bert.client.mutation(api.transfers.create, {
      fromAccountId: bertA,
      toAccountId: bertB,
      amountCents: 100,
      date: DEC_5,
    });

    const transfers = await client.query(api.transfers.list, {});

    expect(transfers.map((transfer) => transfer.concept)).toEqual([
      "Tercera",
      "Segona",
      "Primera",
    ]);
    expect(transfers[1]).toMatchObject({
      fromAccountName: "Efectiu",
      toAccountName: "Compte nòmina",
    });
  });

  it("shows a transfer in both accounts with the «Compte» filter", async () => {
    const t = setup();
    const { client, payroll, savings } = await anaWithThreeTransfers(t);

    const ofPayroll = await client.query(api.transfers.list, { accountId: payroll });
    const ofSavings = await client.query(api.transfers.list, { accountId: savings });

    expect(ofPayroll.map((transfer) => transfer.concept)).toEqual(["Segona", "Primera"]);
    expect(ofSavings.map((transfer) => transfer.concept)).toEqual(["Tercera", "Primera"]);
  });

  it("combines the account filter with the date range", async () => {
    const t = setup();
    const { client, savings } = await anaWithThreeTransfers(t);

    const transfers = await client.query(api.transfers.list, {
      accountId: savings,
      from: DEC_5,
      to: DEC_10,
    });
    const allInRange = await client.query(api.transfers.list, { from: DEC_5, to: DEC_5 });

    expect(transfers.map((transfer) => transfer.concept)).toEqual(["Tercera"]);
    expect(allInRange.map((transfer) => transfer.concept)).toEqual(["Segona"]);
  });

  it("does not filter by another user's account", async () => {
    const t = setup();
    const { client } = await anaWithThreeTransfers(t);
    const bert = await signedInAs(t, "Bert");
    const bertAccount = await addAsset(t, bert.userId, "Compte de Bert", 1000);

    await expectConvexError(client.query(api.transfers.list, { accountId: bertAccount }), {
      code: "NOT_FOUND",
    });
  });

  it("loads one transfer for the edit form, or null if it is not the user's", async () => {
    const t = setup();
    const { client, payroll, savings } = await anaWithTwoAccounts(t);
    const transferId = await client.mutation(api.transfers.create, {
      fromAccountId: payroll,
      toAccountId: savings,
      amountCents: 1000,
      date: DEC_1,
    });
    const bert = await signedInAs(t, "Bert");

    expect(await client.query(api.transfers.get, { transferId })).toMatchObject({
      amountCents: 1000,
      concept: "Transferència",
    });
    expect(await bert.client.query(api.transfers.get, { transferId })).toBeNull();
    expect(await client.query(api.transfers.get, { transferId: "not-an-id" })).toBeNull();
  });
});
