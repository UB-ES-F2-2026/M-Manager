/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// US3.5 · Closing accounts: only an account with balance 0 can be closed, a
// closed account's balance no longer changes, and an account with movements
// can be closed but not deleted.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const NOV_10 = Date.UTC(2026, 10, 10);

const GROCERIES = {
  type: "expense",
  amountCents: 4000,
  date: NOV_10,
  category: "groceries",
  concept: "Supermercat",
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

/** Ana with a bank account of 1.000 €, an empty cash account and an investment. */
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
      amountCents: 0,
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

function getAsset(t: TestConvex, assetId: Id<"assets">) {
  return t.run((ctx) => ctx.db.get(assetId));
}

/** Leaves the bank account at 0 with a movement and closes it. */
async function closedBankWithMovement() {
  const setupResult = await setupAna();
  const { t, ana, bankId } = setupResult;
  const transactionId = await ana.client.mutation(api.transactions.create, {
    ...GROCERIES,
    accountId: bankId,
  });
  await t.run((ctx) => ctx.db.patch(bankId, { amountCents: 0 }));
  await ana.client.mutation(api.netWorth.closeAccount, { assetId: bankId });
  return { ...setupResult, transactionId };
}

describe("netWorth.closeAccount", () => {
  it("closes an account with balance 0", async () => {
    const { t, ana, cashId } = await setupAna();

    await ana.client.mutation(api.netWorth.closeAccount, { assetId: cashId });

    const cash = await getAsset(t, cashId);
    expect(cash?.closedAt).toEqual(expect.any(Number));
  });

  it("rejects an account whose balance is not 0", async () => {
    const { t, ana, bankId } = await setupAna();

    await expectConvexError(
      ana.client.mutation(api.netWorth.closeAccount, { assetId: bankId }),
      { code: "ACCOUNT_NOT_EMPTY", message: "Només es pot tancar un compte amb saldo 0." },
    );
    expect((await getAsset(t, bankId))?.closedAt).toBeUndefined();
  });

  it("rejects an asset that is not a bank account or cash", async () => {
    const { t, ana, investmentId } = await setupAna();
    await t.run((ctx) => ctx.db.patch(investmentId, { amountCents: 0 }));

    await expectConvexError(
      ana.client.mutation(api.netWorth.closeAccount, { assetId: investmentId }),
      { code: "INVALID_ACCOUNT" },
    );
  });

  it("rejects an account that is already closed", async () => {
    const { ana, cashId } = await setupAna();
    await ana.client.mutation(api.netWorth.closeAccount, { assetId: cashId });

    await expectConvexError(
      ana.client.mutation(api.netWorth.closeAccount, { assetId: cashId }),
      { code: "ACCOUNT_CLOSED" },
    );
  });

  it("does not let another user close the account", async () => {
    const { t, cashId } = await setupAna();
    const bob = await signedInAs(t, "Bob");

    await expectConvexError(
      bob.client.mutation(api.netWorth.closeAccount, { assetId: cashId }),
      { code: "NOT_FOUND" },
    );
    expect((await getAsset(t, cashId))?.closedAt).toBeUndefined();
  });

  it("requires a signed-in user", async () => {
    const { t, cashId } = await setupAna();

    await expectConvexError(
      t.mutation(api.netWorth.closeAccount, { assetId: cashId }),
      { code: "UNAUTHENTICATED" },
    );
  });
});

describe("movements with a closed account", () => {
  it("cannot create a movement with a closed account", async () => {
    const { t, ana, cashId } = await setupAna();
    await ana.client.mutation(api.netWorth.closeAccount, { assetId: cashId });

    await expectConvexError(
      ana.client.mutation(api.transactions.create, {
        type: "income",
        amountCents: 2000,
        date: NOV_10,
        category: "salary",
        concept: "Venda",
        accountId: cashId,
      }),
      { code: "ACCOUNT_CLOSED", accountName: "Efectiu" },
    );
    const movements = await t.run((ctx) => ctx.db.query("transactions").collect());
    expect(movements).toHaveLength(0);
  });

  it("still edits the concept of a movement of a closed account", async () => {
    const { t, ana, bankId, transactionId } = await closedBankWithMovement();

    await ana.client.mutation(api.transactions.update, {
      transactionId,
      ...GROCERIES,
      concept: "Mercadona",
      accountId: bankId,
    });

    const movement = await t.run((ctx) => ctx.db.get(transactionId));
    expect(movement?.concept).toBe("Mercadona");
  });

  it("cannot change the amount of a movement of a closed account", async () => {
    const { ana, bankId, transactionId } = await closedBankWithMovement();

    await expectConvexError(
      ana.client.mutation(api.transactions.update, {
        transactionId,
        ...GROCERIES,
        amountCents: 3000,
        accountId: bankId,
      }),
      { code: "ACCOUNT_CLOSED" },
    );
  });

  it("cannot delete a movement of a closed account", async () => {
    const { t, ana, transactionId } = await closedBankWithMovement();

    await expectConvexError(
      ana.client.mutation(api.transactions.remove, { transactionId }),
      { code: "ACCOUNT_CLOSED" },
    );
    expect(await t.run((ctx) => ctx.db.get(transactionId))).not.toBeNull();
  });
});

describe("netWorth.removeAsset with accounts", () => {
  it("does not delete an account with movements", async () => {
    const { t, ana, bankId } = await setupAna();
    await ana.client.mutation(api.transactions.create, { ...GROCERIES, accountId: bankId });

    await expectConvexError(
      ana.client.mutation(api.netWorth.removeAsset, { assetId: bankId }),
      {
        code: "ACCOUNT_HAS_MOVEMENTS",
        message: "Aquest compte té moviments i no es pot esborrar. Tanca'l en lloc d'esborrar-lo.",
      },
    );
    expect(await getAsset(t, bankId)).not.toBeNull();
  });

  it("deletes an account without movements", async () => {
    const { t, ana, bankId } = await setupAna();
    await ana.client.mutation(api.transactions.create, GROCERIES);

    await ana.client.mutation(api.netWorth.removeAsset, { assetId: bankId });

    expect(await getAsset(t, bankId)).toBeNull();
  });
});

describe("netWorth.updateAsset with accounts", () => {
  it("lets an account's balance be set to 0 by hand", async () => {
    const { t, ana, bankId } = await setupAna();

    await ana.client.mutation(api.netWorth.updateAsset, {
      assetId: bankId,
      name: "CaixaBank",
      type: "bankAccount",
      amountCents: 0,
    });

    expect((await getAsset(t, bankId))?.amountCents).toBe(0);
  });

  it("rejects a negative balance", async () => {
    const { ana, bankId } = await setupAna();

    await expectConvexError(
      ana.client.mutation(api.netWorth.updateAsset, {
        assetId: bankId,
        name: "CaixaBank",
        type: "bankAccount",
        amountCents: -100,
      }),
      { code: "INVALID_AMOUNT" },
    );
  });

  it("keeps other assets above 0", async () => {
    const { ana, investmentId } = await setupAna();

    await expectConvexError(
      ana.client.mutation(api.netWorth.updateAsset, {
        assetId: investmentId,
        name: "Fons indexat",
        type: "investment",
        amountCents: 0,
      }),
      { code: "INVALID_AMOUNT" },
    );
  });

  it("cannot edit a closed account", async () => {
    const { ana, cashId } = await setupAna();
    await ana.client.mutation(api.netWorth.closeAccount, { assetId: cashId });

    await expectConvexError(
      ana.client.mutation(api.netWorth.updateAsset, {
        assetId: cashId,
        name: "Efectiu",
        type: "cash",
        amountCents: 1000,
      }),
      { code: "ACCOUNT_CLOSED" },
    );
  });

  it("keeps an account with movements a bank account or cash", async () => {
    const { t, ana, bankId } = await setupAna();
    await ana.client.mutation(api.transactions.create, { ...GROCERIES, accountId: bankId });

    await expectConvexError(
      ana.client.mutation(api.netWorth.updateAsset, {
        assetId: bankId,
        name: "CaixaBank",
        type: "investment",
        amountCents: 96000,
      }),
      { code: "ACCOUNT_HAS_MOVEMENTS" },
    );
    expect((await getAsset(t, bankId))?.type).toBe("bankAccount");

    await ana.client.mutation(api.netWorth.updateAsset, {
      assetId: bankId,
      name: "CaixaBank",
      type: "cash",
      amountCents: 96000,
    });
    expect((await getAsset(t, bankId))?.type).toBe("cash");
  });

  it("changes the type of an account without movements", async () => {
    const { t, ana, bankId } = await setupAna();

    await ana.client.mutation(api.netWorth.updateAsset, {
      assetId: bankId,
      name: "CaixaBank",
      type: "investment",
      amountCents: 100000,
    });

    expect((await getAsset(t, bankId))?.type).toBe("investment");
  });
});
