/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  ACCOUNT_NOT_FOUND_MESSAGE,
  INVALID_ACCOUNT_MESSAGE,
  SETTLEMENT_NOT_FOUND_MESSAGE,
  SETTLEMENT_NOT_PENDING_MESSAGE,
} from "./groups";
import type { AssetType } from "./lib/assetTypes";
import schema from "./schema";

// US4.5 · «Pagaments per confirmar» and «Confirmar recepció» (#236).

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

async function asUser(t: TestConvex, name: string) {
  const userId = await t.run((ctx) => ctx.db.insert("users", { name }));
  return { userId, client: t.withIdentity({ subject: `${userId}|session` }) };
}

async function expectError(promise: Promise<unknown>, code: string, message?: string) {
  const error: unknown = await promise.then(
    () => expect.fail(`Expected ${code}`),
    (rejection: unknown) => rejection,
  );
  expect(error).toBeInstanceOf(ConvexError);
  const data: unknown = (error as { data: unknown }).data;
  const parsed: unknown = typeof data === "string" ? JSON.parse(data) : data;
  expect(parsed).toMatchObject(message === undefined ? { code } : { code, message });
}

function addAccount(
  t: TestConvex,
  userId: Id<"users">,
  name: string,
  amountCents: number,
  type: AssetType = "bankAccount",
) {
  return t.run((ctx) => ctx.db.insert("assets", { userId, name, type, amountCents }));
}

function balanceOf(t: TestConvex, accountId: Id<"assets">) {
  return t.run(async (ctx) => (await ctx.db.get(accountId))?.amountCents);
}

/**
 * Ana pays 900 split equally among Ana, Bert and Carla: Bert and Carla owe
 * Ana 300 each. Bert settles his part, so it waits for Ana's
 * confirmation. Dani is not a member.
 */
async function seedPendingPayment(t: TestConvex) {
  const ana = await asUser(t, "Ana");
  const bert = await asUser(t, "Bert");
  const carla = await asUser(t, "Carla");
  const dani = await asUser(t, "Dani");
  const groupId = await ana.client.mutation(api.groups.create, { name: "Viatge a Roma" });
  const code = (await t.run((ctx) => ctx.db.get(groupId)))?.code ?? "";
  await bert.client.mutation(api.groups.join, { code });
  await carla.client.mutation(api.groups.join, { code });
  await ana.client.mutation(api.groups.createExpense, {
    groupId,
    concept: "Hotel",
    amountCents: 900,
    paidBy: ana.userId,
    split: { mode: "equal", participants: [ana.userId, bert.userId, carla.userId] },
  });
  const settlementId = await bert.client.mutation(api.groups.settleDebt, {
    groupId,
    fromUserId: bert.userId,
    toUserId: ana.userId,
    amountCents: 300,
  });
  return { ana, bert, carla, dani, groupId, settlementId };
}

function getSettlement(t: TestConvex, settlementId: Id<"groupSettlements">) {
  return t.run((ctx) => ctx.db.get(settlementId));
}

describe("US4.5 · groups.listPendingConfirmations", () => {
  it("AC2: the creditor sees «Bert t'ha pagat» with the amount", async () => {
    const t = setup();
    const { ana, groupId, settlementId } = await seedPendingPayment(t);

    expect(await ana.client.query(api.groups.listPendingConfirmations, { groupId })).toEqual([
      { _id: settlementId, fromName: "Bert", amountCents: 300 },
    ]);
  });

  it("nobody else sees it: not the debtor nor another member", async () => {
    const t = setup();
    const { bert, carla, groupId } = await seedPendingPayment(t);

    expect(await bert.client.query(api.groups.listPendingConfirmations, { groupId })).toEqual([]);
    expect(await carla.client.query(api.groups.listPendingConfirmations, { groupId })).toEqual([]);
  });

  it("leaves out confirmed settlements and those from before US4.5", async () => {
    const t = setup();
    const { ana, carla, groupId, settlementId } = await seedPendingPayment(t);
    await t.run((ctx) => ctx.db.patch(settlementId, { confirmation: "confirmed" }));
    const oldSettlementId = await carla.client.mutation(api.groups.settleDebt, {
      groupId,
      fromUserId: carla.userId,
      toUserId: ana.userId,
      amountCents: 300,
    });
    // Settlements from before US4.5 have no `confirmation`.
    await t.run((ctx) => ctx.db.patch(oldSettlementId, { confirmation: undefined }));

    expect(await ana.client.query(api.groups.listPendingConfirmations, { groupId })).toEqual([]);
  });

  it("still lists them once the group is closed (US4.4)", async () => {
    const t = setup();
    const { ana, carla, groupId, settlementId } = await seedPendingPayment(t);
    const carlaSettlementId = await carla.client.mutation(api.groups.settleDebt, {
      groupId,
      fromUserId: carla.userId,
      toUserId: ana.userId,
      amountCents: 300,
    });

    await ana.client.mutation(api.groups.close, { groupId });

    expect(await ana.client.query(api.groups.listPendingConfirmations, { groupId })).toEqual([
      expect.objectContaining({ _id: settlementId }),
      expect.objectContaining({ _id: carlaSettlementId }),
    ]);
  });

  it("returns null for someone outside the group and for a malformed id", async () => {
    const t = setup();
    const { ana, dani, groupId } = await seedPendingPayment(t);

    expect(await dani.client.query(api.groups.listPendingConfirmations, { groupId })).toBeNull();
    expect(
      await ana.client.query(api.groups.listPendingConfirmations, { groupId: "not-an-id" }),
    ).toBeNull();
  });
});

describe("US4.5 · groups.confirmSettlement", () => {
  it("AC2: confirming into an account raises it by the amount and clears the notice", async () => {
    const t = setup();
    const { ana, groupId, settlementId } = await seedPendingPayment(t);
    const payroll = await addAccount(t, ana.userId, "Compte nòmina", 1000);

    await ana.client.mutation(api.groups.confirmSettlement, { settlementId, accountId: payroll });

    expect(await balanceOf(t, payroll)).toBe(1300);
    expect(await getSettlement(t, settlementId)).toMatchObject({
      confirmation: "confirmed",
      toAccountId: payroll,
    });
    expect(await ana.client.query(api.groups.listPendingConfirmations, { groupId })).toEqual([]);
  });

  it("cash also counts as an account", async () => {
    const t = setup();
    const { ana, settlementId } = await seedPendingPayment(t);
    const cash = await addAccount(t, ana.userId, "Efectiu", 0, "cash");

    await ana.client.mutation(api.groups.confirmSettlement, { settlementId, accountId: cash });

    expect(await balanceOf(t, cash)).toBe(300);
  });

  it("«Sense compte» confirms it without changing any balance", async () => {
    const t = setup();
    const { ana, groupId, settlementId } = await seedPendingPayment(t);
    const payroll = await addAccount(t, ana.userId, "Compte nòmina", 1000);

    await ana.client.mutation(api.groups.confirmSettlement, { settlementId });

    expect(await balanceOf(t, payroll)).toBe(1000);
    const settlement = await getSettlement(t, settlementId);
    expect(settlement?.confirmation).toBe("confirmed");
    expect(settlement?.toAccountId).toBeUndefined();
    expect(await ana.client.query(api.groups.listPendingConfirmations, { groupId })).toEqual([]);
  });

  it("AC3: until the creditor confirms, their account does not change", async () => {
    const t = setup();
    const { ana, settlementId } = await seedPendingPayment(t);
    const payroll = await addAccount(t, ana.userId, "Compte nòmina", 1000);

    expect(await balanceOf(t, payroll)).toBe(1000);
    expect((await getSettlement(t, settlementId))?.confirmation).toBe("pending");
  });

  it("does not change the group balances, which already counted the payment", async () => {
    const t = setup();
    const { ana, groupId, settlementId } = await seedPendingPayment(t);
    const before = await ana.client.query(api.groups.getBalances, { groupId });

    await ana.client.mutation(api.groups.confirmSettlement, { settlementId });

    expect(await ana.client.query(api.groups.getBalances, { groupId })).toEqual(before);
  });

  it("AC3: nobody but the creditor can confirm it, and nothing changes", async () => {
    const t = setup();
    const { bert, carla, dani, settlementId } = await seedPendingPayment(t);
    const bertAccount = await addAccount(t, bert.userId, "Compte d'en Bert", 500);

    for (const other of [bert, carla, dani]) {
      await expectError(
        other.client.mutation(api.groups.confirmSettlement, { settlementId }),
        "NOT_FOUND",
        SETTLEMENT_NOT_FOUND_MESSAGE,
      );
    }
    await expectError(
      bert.client.mutation(api.groups.confirmSettlement, { settlementId, accountId: bertAccount }),
      "NOT_FOUND",
    );

    expect(await balanceOf(t, bertAccount)).toBe(500);
    expect((await getSettlement(t, settlementId))?.confirmation).toBe("pending");
  });

  it("cannot confirm twice, so the account only goes up once", async () => {
    const t = setup();
    const { ana, settlementId } = await seedPendingPayment(t);
    const payroll = await addAccount(t, ana.userId, "Compte nòmina", 1000);
    await ana.client.mutation(api.groups.confirmSettlement, { settlementId, accountId: payroll });

    await expectError(
      ana.client.mutation(api.groups.confirmSettlement, { settlementId, accountId: payroll }),
      "SETTLEMENT_NOT_PENDING",
      SETTLEMENT_NOT_PENDING_MESSAGE,
    );
    expect(await balanceOf(t, payroll)).toBe(1300);
  });

  it("a settlement from before US4.5 has nothing to confirm", async () => {
    const t = setup();
    const { ana, settlementId } = await seedPendingPayment(t);
    await t.run((ctx) => ctx.db.patch(settlementId, { confirmation: undefined }));

    await expectError(
      ana.client.mutation(api.groups.confirmSettlement, { settlementId }),
      "SETTLEMENT_NOT_PENDING",
    );
  });

  it("rejects another user's account and an asset that is not an account", async () => {
    const t = setup();
    const { ana, bert, settlementId } = await seedPendingPayment(t);
    const bertAccount = await addAccount(t, bert.userId, "Compte d'en Bert", 500);
    const car = await addAccount(t, ana.userId, "Cotxe", 800000, "vehicle");

    await expectError(
      ana.client.mutation(api.groups.confirmSettlement, { settlementId, accountId: bertAccount }),
      "NOT_FOUND",
      ACCOUNT_NOT_FOUND_MESSAGE,
    );
    await expectError(
      ana.client.mutation(api.groups.confirmSettlement, { settlementId, accountId: car }),
      "INVALID_ACCOUNT",
      INVALID_ACCOUNT_MESSAGE,
    );

    expect(await balanceOf(t, bertAccount)).toBe(500);
    expect(await balanceOf(t, car)).toBe(800000);
    expect((await getSettlement(t, settlementId))?.confirmation).toBe("pending");
  });

  it("can be confirmed after the group is closed (US4.4)", async () => {
    const t = setup();
    const { ana, carla, groupId, settlementId } = await seedPendingPayment(t);
    await carla.client.mutation(api.groups.settleDebt, {
      groupId,
      fromUserId: carla.userId,
      toUserId: ana.userId,
      amountCents: 300,
    });
    await ana.client.mutation(api.groups.close, { groupId });
    const payroll = await addAccount(t, ana.userId, "Compte nòmina", 0);

    await ana.client.mutation(api.groups.confirmSettlement, { settlementId, accountId: payroll });

    expect(await balanceOf(t, payroll)).toBe(300);
  });

  it("rejects anonymous calls", async () => {
    const t = setup();
    const { settlementId } = await seedPendingPayment(t);

    await expectError(
      t.mutation(api.groups.confirmSettlement, { settlementId }),
      "UNAUTHENTICATED",
    );
  });
});
