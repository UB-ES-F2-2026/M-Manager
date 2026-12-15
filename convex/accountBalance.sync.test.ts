/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// #255 · Shared account-balance helper: closed accounts and removeAsset across
// transfers, debt payments and group settlements.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const DEC_1 = Date.UTC(2026, 11, 1);

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function asUser(t: TestConvex, name: string) {
  const userId = await t.run((ctx) => ctx.db.insert("users", { name }));
  return { userId, client: t.withIdentity({ subject: `${userId}|session` }) };
}

async function addAccount(
  t: TestConvex,
  userId: Id<"users">,
  name: string,
  amountCents: number,
) {
  return t.run((ctx) =>
    ctx.db.insert("assets", { userId, name, type: "bankAccount", amountCents }),
  );
}

async function closeAccount(t: TestConvex, accountId: Id<"assets">) {
  await t.run((ctx) => ctx.db.patch(accountId, { amountCents: 0, closedAt: DEC_1 }));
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

describe("#255 · closed accounts cannot change balance", () => {
  it("rejects a transfer from or to a closed account", async () => {
    const t = setup();
    const ana = await asUser(t, "Ana");
    const open = await addAccount(t, ana.userId, "Obert", 100000);
    const closed = await addAccount(t, ana.userId, "Tancat", 0);
    await closeAccount(t, closed);

    await expectConvexError(
      ana.client.mutation(api.transfers.create, {
        fromAccountId: closed,
        toAccountId: open,
        amountCents: 1000,
        date: DEC_1,
        concept: "Prova",
      }),
      { code: "ACCOUNT_CLOSED", accountName: "Tancat" },
    );
    await expectConvexError(
      ana.client.mutation(api.transfers.create, {
        fromAccountId: open,
        toAccountId: closed,
        amountCents: 1000,
        date: DEC_1,
        concept: "Prova",
      }),
      { code: "ACCOUNT_CLOSED", accountName: "Tancat" },
    );
  });

  it("rejects a debt payment from a closed account", async () => {
    const t = setup();
    const ana = await asUser(t, "Ana");
    const accountId = await addAccount(t, ana.userId, "Caixa", 0);
    await closeAccount(t, accountId);
    const debtId = await t.run((ctx) =>
      ctx.db.insert("debts", {
        userId: ana.userId,
        concept: "Préstec",
        amountCents: 5000,
        dueDate: Date.UTC(2027, 0, 1),
      }),
    );

    await expectConvexError(
      ana.client.mutation(api.debtPayments.record, {
        debtId,
        accountId,
        amountCents: 1000,
        date: DEC_1,
      }),
      { code: "ACCOUNT_CLOSED", accountName: "Caixa" },
    );
  });

  it("rejects settling or confirming with a closed account", async () => {
    const t = setup();
    const ana = await asUser(t, "Ana");
    const bert = await asUser(t, "Bert");
    const groupId = await ana.client.mutation(api.groups.create, { name: "Pis" });
    const code = (await t.run((ctx) => ctx.db.get(groupId)))?.code ?? "";
    await bert.client.mutation(api.groups.join, { code });
    await ana.client.mutation(api.groups.createExpense, {
      groupId,
      concept: "Compra",
      amountCents: 6000,
      paidBy: ana.userId,
      split: { mode: "equal", participants: [ana.userId, bert.userId] },
    });

    const bertClosed = await addAccount(t, bert.userId, "Bert tancat", 0);
    await closeAccount(t, bertClosed);
    await expectConvexError(
      bert.client.mutation(api.groups.settleDebt, {
        groupId,
        fromUserId: bert.userId,
        toUserId: ana.userId,
        amountCents: 3000,
        fromAccountId: bertClosed,
      }),
      { code: "ACCOUNT_CLOSED", accountName: "Bert tancat" },
    );

    const bertOpen = await addAccount(t, bert.userId, "Bert obert", 100000);
    const settlementId = await bert.client.mutation(api.groups.settleDebt, {
      groupId,
      fromUserId: bert.userId,
      toUserId: ana.userId,
      amountCents: 3000,
      fromAccountId: bertOpen,
    });
    const anaClosed = await addAccount(t, ana.userId, "Ana tancat", 0);
    await closeAccount(t, anaClosed);
    await expectConvexError(
      ana.client.mutation(api.groups.confirmSettlement, {
        settlementId,
        accountId: anaClosed,
      }),
      { code: "ACCOUNT_CLOSED", accountName: "Ana tancat" },
    );
  });
});

describe("#255 · removeAsset looks at every table that uses the account", () => {
  it("blocks deleting an account used in a transfer, debt payment or settlement", async () => {
    const t = setup();
    const ana = await asUser(t, "Ana");
    const bert = await asUser(t, "Bert");

    const from = await addAccount(t, ana.userId, "Origen", 100000);
    const to = await addAccount(t, ana.userId, "Destí", 50000);
    await ana.client.mutation(api.transfers.create, {
      fromAccountId: from,
      toAccountId: to,
      amountCents: 1000,
      date: DEC_1,
      concept: "Traspas",
    });
    await expectConvexError(
      ana.client.mutation(api.netWorth.removeAsset, { assetId: from }),
      { code: "ACCOUNT_HAS_MOVEMENTS" },
    );

    const payAccount = await addAccount(t, ana.userId, "Pagaments", 100000);
    const debtId = await t.run((ctx) =>
      ctx.db.insert("debts", {
        userId: ana.userId,
        concept: "Deute",
        amountCents: 2000,
        dueDate: Date.UTC(2027, 0, 1),
      }),
    );
    await ana.client.mutation(api.debtPayments.record, {
      debtId,
      accountId: payAccount,
      amountCents: 500,
      date: DEC_1,
    });
    await expectConvexError(
      ana.client.mutation(api.netWorth.removeAsset, { assetId: payAccount }),
      { code: "ACCOUNT_HAS_MOVEMENTS" },
    );

    const groupId = await ana.client.mutation(api.groups.create, { name: "Grup" });
    const code = (await t.run((ctx) => ctx.db.get(groupId)))?.code ?? "";
    await bert.client.mutation(api.groups.join, { code });
    await ana.client.mutation(api.groups.createExpense, {
      groupId,
      concept: "Sopar",
      amountCents: 4000,
      paidBy: ana.userId,
      split: { mode: "equal", participants: [ana.userId, bert.userId] },
    });
    const bertAccount = await addAccount(t, bert.userId, "Bert paga", 100000);
    await bert.client.mutation(api.groups.settleDebt, {
      groupId,
      fromUserId: bert.userId,
      toUserId: ana.userId,
      amountCents: 2000,
      fromAccountId: bertAccount,
    });
    await expectConvexError(
      bert.client.mutation(api.netWorth.removeAsset, { assetId: bertAccount }),
      { code: "ACCOUNT_HAS_MOVEMENTS" },
    );
  });
});
