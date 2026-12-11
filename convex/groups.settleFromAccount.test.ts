/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  ACCOUNT_NOT_FOUND_MESSAGE,
  INSUFFICIENT_BALANCE_MESSAGE,
  INVALID_ACCOUNT_MESSAGE,
  ONLY_DEBTOR_CHOOSES_ACCOUNT_MESSAGE,
} from "./groups";
import type { AssetType } from "./lib/assetTypes";
import schema from "./schema";

// US4.5 · «Pagat des de»: settling a debt from the debtor's account lowers its balance.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;
type User = Awaited<ReturnType<typeof asUser>>;

async function asUser(t: TestConvex, name: string) {
  const userId = await t.run((ctx) => ctx.db.insert("users", { name }));
  return { userId, client: t.withIdentity({ subject: `${userId}|session` }) };
}

async function expectError(
  promise: Promise<unknown>,
  code: string,
  expected: Record<string, unknown> = {},
) {
  const error: unknown = await promise.then(
    () => expect.fail(`Expected ${code}`),
    (rejection: unknown) => rejection,
  );
  expect(error).toBeInstanceOf(ConvexError);
  const data: unknown = (error as { data: unknown }).data;
  const parsed: unknown = typeof data === "string" ? JSON.parse(data) : data;
  expect(parsed).toMatchObject({ code, ...expected });
}

/**
 * Ana (Admin), Bert and Carla in «Viatge a Roma». Ana pays a 6000 dinner split
 * between her and Bert, so «Per saldar» is «Bert paga a Ana 30,00 €».
 */
async function seedDebt(t: TestConvex) {
  const ana = await asUser(t, "Ana");
  const bert = await asUser(t, "Bert");
  const carla = await asUser(t, "Carla");
  const groupId = await ana.client.mutation(api.groups.create, { name: "Viatge a Roma" });
  const code = (await t.run((ctx) => ctx.db.get(groupId)))?.code ?? "";
  await bert.client.mutation(api.groups.join, { code });
  await carla.client.mutation(api.groups.join, { code });
  await ana.client.mutation(api.groups.createExpense, {
    groupId,
    concept: "Sopar",
    amountCents: 6000,
    paidBy: ana.userId,
    split: { mode: "equal", participants: [ana.userId, bert.userId] },
  });
  return { ana, bert, carla, groupId };
}

function addAccount(
  t: TestConvex,
  owner: User,
  amountCents: number,
  type: AssetType = "bankAccount",
  name = "Compte nòmina",
) {
  return t.run((ctx) =>
    ctx.db.insert("assets", { userId: owner.userId, name, type, amountCents }),
  );
}

async function balanceOf(t: TestConvex, accountId: Id<"assets">) {
  return (await t.run((ctx) => ctx.db.get(accountId)))?.amountCents;
}

function settle(
  by: User,
  groupId: Id<"groups">,
  from: User,
  to: User,
  fromAccountId?: Id<"assets">,
) {
  return by.client.mutation(api.groups.settleDebt, {
    groupId,
    fromUserId: from.userId,
    toUserId: to.userId,
    amountCents: 3000,
    fromAccountId,
  });
}

function settlements(t: TestConvex) {
  return t.run((ctx) => ctx.db.query("groupSettlements").collect());
}

describe("US4.5 · groups.settleDebt from an account", () => {
  it("lowers the debtor's account by the amount and leaves the payment pending", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedDebt(t);
    const accountId = await addAccount(t, bert, 10000);

    const settlementId = await settle(bert, groupId, bert, ana, accountId);

    expect(await balanceOf(t, accountId)).toBe(7000);
    const settlement = await t.run((ctx) => ctx.db.get(settlementId));
    expect(settlement).toMatchObject({
      fromUserId: bert.userId,
      toUserId: ana.userId,
      amountCents: 3000,
      fromAccountId: accountId,
      confirmation: "pending",
    });
    expect(settlement?.toAccountId).toBeUndefined();
    const { balances, transfers } =
      (await bert.client.query(api.groups.getBalances, { groupId })) ?? {};
    expect(balances?.every((balance) => balance.balanceCents === 0)).toBe(true);
    expect(transfers).toEqual([]);
  });

  it("works from cash and may leave the account at exactly 0", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedDebt(t);
    const cashId = await addAccount(t, bert, 3000, "cash", "Efectiu");

    await settle(bert, groupId, bert, ana, cashId);

    expect(await balanceOf(t, cashId)).toBe(0);
  });

  it("fails without enough balance, saying how much there is, and saves nothing", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedDebt(t);
    const accountId = await addAccount(t, bert, 2999);

    await expectError(settle(bert, groupId, bert, ana, accountId), "INSUFFICIENT_BALANCE", {
      message: INSUFFICIENT_BALANCE_MESSAGE,
      balanceCents: 2999,
      accountName: "Compte nòmina",
    });

    expect(await balanceOf(t, accountId)).toBe(2999);
    expect(await settlements(t)).toEqual([]);
  });

  it("«Sense compte» changes no account and is still pending", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedDebt(t);
    const accountId = await addAccount(t, bert, 10000);

    await settle(bert, groupId, bert, ana);

    expect(await balanceOf(t, accountId)).toBe(10000);
    const [settlement] = await settlements(t);
    expect(settlement.fromAccountId).toBeUndefined();
    expect(settlement.confirmation).toBe("pending");
  });

  it("another member records it «Sense compte» but cannot choose an account", async () => {
    const t = setup();
    const { ana, bert, carla, groupId } = await seedDebt(t);
    const bertAccount = await addAccount(t, bert, 10000);
    const carlaAccount = await addAccount(t, carla, 10000);

    for (const accountId of [bertAccount, carlaAccount]) {
      await expectError(settle(carla, groupId, bert, ana, accountId), "NOT_ALLOWED", {
        message: ONLY_DEBTOR_CHOOSES_ACCOUNT_MESSAGE,
      });
    }
    expect(await settlements(t)).toEqual([]);

    await settle(carla, groupId, bert, ana);

    const [settlement] = await settlements(t);
    expect(settlement).toMatchObject({ recordedBy: carla.userId, confirmation: "pending" });
    expect(settlement.fromAccountId).toBeUndefined();
    expect(await balanceOf(t, bertAccount)).toBe(10000);
    expect(await balanceOf(t, carlaAccount)).toBe(10000);
  });

  it("only accepts the debtor's own bank account or cash", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedDebt(t);
    const anaAccount = await addAccount(t, ana, 10000);
    const investment = await addAccount(t, bert, 10000, "investment", "Fons");

    await expectError(settle(bert, groupId, bert, ana, anaAccount), "NOT_FOUND", {
      message: ACCOUNT_NOT_FOUND_MESSAGE,
    });
    await expectError(settle(bert, groupId, bert, ana, investment), "INVALID_ACCOUNT", {
      message: INVALID_ACCOUNT_MESSAGE,
    });

    expect(await balanceOf(t, anaAccount)).toBe(10000);
    expect(await balanceOf(t, investment)).toBe(10000);
    expect(await settlements(t)).toEqual([]);
  });

  it("a payment waiting for confirmation does not stop closing the group", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedDebt(t);
    const accountId = await addAccount(t, bert, 10000);
    await settle(bert, groupId, bert, ana, accountId);

    await ana.client.mutation(api.groups.close, { groupId });

    expect((await t.run((ctx) => ctx.db.get(groupId)))?.closedAt).toEqual(expect.any(Number));
  });
});
