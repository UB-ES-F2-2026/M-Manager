/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  ADMIN_CANNOT_LEAVE_MESSAGE,
  GROUP_CLOSED_MESSAGE,
  GROUP_NOT_FOUND_MESSAGE,
  ONLY_ADMIN_CAN_CLOSE_MESSAGE,
  PENDING_BALANCE_MESSAGE,
  PENDING_DEBTS_MESSAGE,
} from "./groups";
import schema from "./schema";

// US4.4 · Close a group (Admin, everyone «En pau») or leave it (not the Admin).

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

/** Ana (Admin) creates the group and Bert and Carla join it; Dani is not a member. */
async function seedGroup(t: TestConvex, name = "Viatge a Roma") {
  const ana = await asUser(t, "Ana");
  const bert = await asUser(t, "Bert");
  const carla = await asUser(t, "Carla");
  const dani = await asUser(t, "Dani");
  const groupId = await ana.client.mutation(api.groups.create, { name });
  const code = (await t.run((ctx) => ctx.db.get(groupId)))?.code ?? "";
  await bert.client.mutation(api.groups.join, { code });
  await carla.client.mutation(api.groups.join, { code });
  return { ana, bert, carla, dani, groupId };
}

/** `payer` pays 600 split equally between `payer` and `other`: `other` owes 300. */
function addDebt(t: TestConvex, groupId: Id<"groups">, payer: User, other: User) {
  return payer.client.mutation(api.groups.createExpense, {
    groupId,
    concept: "Sopar",
    amountCents: 600,
    paidBy: payer.userId,
    split: { mode: "equal", participants: [payer.userId, other.userId] },
  });
}

function settle(by: User, groupId: Id<"groups">, from: User, to: User) {
  return by.client.mutation(api.groups.settleDebt, {
    groupId,
    fromUserId: from.userId,
    toUserId: to.userId,
    amountCents: 300,
  });
}

describe("US4.4 · groups.close", () => {
  it("lets the Admin close a group where everyone is «En pau»", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedGroup(t);

    await ana.client.mutation(api.groups.close, { groupId });

    const detail = await bert.client.query(api.groups.get, { groupId });
    expect(detail?.closedAt).toEqual(expect.any(Number));
  });

  it("can close once the debts are settled, keeping history and balances", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedGroup(t);
    await addDebt(t, groupId, ana, bert);
    await settle(bert, groupId, bert, ana);

    await ana.client.mutation(api.groups.close, { groupId });

    expect(await bert.client.query(api.groups.listExpenses, { groupId })).toHaveLength(1);
    const balances = await bert.client.query(api.groups.getBalances, { groupId });
    expect(balances?.balances.every((row) => row.balanceCents === 0)).toBe(true);
  });

  it("refuses to close while there are pending debts", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedGroup(t);
    await addDebt(t, groupId, ana, bert);

    await expectError(
      ana.client.mutation(api.groups.close, { groupId }),
      "PENDING_DEBTS",
      PENDING_DEBTS_MESSAGE,
    );
    expect((await ana.client.query(api.groups.get, { groupId }))?.closedAt).toBeNull();
  });

  it("only lets the Admin close the group", async () => {
    const t = setup();
    const { bert, groupId } = await seedGroup(t);

    await expectError(
      bert.client.mutation(api.groups.close, { groupId }),
      "NOT_ALLOWED",
      ONLY_ADMIN_CAN_CLOSE_MESSAGE,
    );
  });

  it("does not close a group twice", async () => {
    const t = setup();
    const { ana, groupId } = await seedGroup(t);
    await ana.client.mutation(api.groups.close, { groupId });

    await expectError(
      ana.client.mutation(api.groups.close, { groupId }),
      "GROUP_CLOSED",
      GROUP_CLOSED_MESSAGE,
    );
  });

  it("answers NOT_FOUND to a non-member and for a malformed id", async () => {
    const t = setup();
    const { ana, dani, groupId } = await seedGroup(t);

    await expectError(
      dani.client.mutation(api.groups.close, { groupId }),
      "NOT_FOUND",
      GROUP_NOT_FOUND_MESSAGE,
    );
    await expectError(
      ana.client.mutation(api.groups.close, { groupId: "not-an-id" }),
      "NOT_FOUND",
      GROUP_NOT_FOUND_MESSAGE,
    );
  });

  it("requires a signed-in user", async () => {
    const t = setup();
    const { groupId } = await seedGroup(t);

    await expectError(t.mutation(api.groups.close, { groupId }), "UNAUTHENTICATED");
  });
});

describe("US4.4 · groups.leave", () => {
  it("lets a member who is «En pau» leave: the group leaves their list and they leave «Membres»", async () => {
    const t = setup();
    const { ana, bert, carla, groupId } = await seedGroup(t);

    await bert.client.mutation(api.groups.leave, { groupId });

    expect(await bert.client.query(api.groups.listMine, {})).toEqual([]);
    expect(await bert.client.query(api.groups.get, { groupId })).toBeNull();
    const detail = await ana.client.query(api.groups.get, { groupId });
    expect(detail?.members.map((member) => member.userId)).toEqual([ana.userId, carla.userId]);
  });

  it("keeps the expenses of the member who left, with their name, and the accounts still add up", async () => {
    const t = setup();
    const { ana, bert, carla, groupId } = await seedGroup(t);
    await addDebt(t, groupId, bert, ana);
    await addDebt(t, groupId, carla, ana);
    await settle(ana, groupId, ana, bert);

    await bert.client.mutation(api.groups.leave, { groupId });

    const history = await ana.client.query(api.groups.listExpenses, { groupId });
    expect(history?.map((expense) => expense.paidByName)).toEqual(["Carla", "Bert"]);
    const result = await ana.client.query(api.groups.getBalances, { groupId });
    expect(result?.balances).toEqual([
      { userId: ana.userId, name: "Ana", balanceCents: -300 },
      { userId: carla.userId, name: "Carla", balanceCents: 300 },
    ]);
    expect(result?.transfers).toEqual([
      expect.objectContaining({ fromUserId: ana.userId, toUserId: carla.userId, amountCents: 300 }),
    ]);
  });

  it.each([
    ["owes money", "debtor"],
    ["is owed money", "creditor"],
  ])("refuses to let a member leave while they %s", async (_, side) => {
    const t = setup();
    const { ana, bert, groupId } = await seedGroup(t);
    if (side === "debtor") {
      await addDebt(t, groupId, ana, bert);
    } else {
      await addDebt(t, groupId, bert, ana);
    }

    await expectError(
      bert.client.mutation(api.groups.leave, { groupId }),
      "PENDING_DEBTS",
      PENDING_BALANCE_MESSAGE,
    );
    expect(await bert.client.query(api.groups.get, { groupId })).not.toBeNull();
  });

  it("lets a member leave when the pending debts are between others", async () => {
    const t = setup();
    const { ana, bert, carla, groupId } = await seedGroup(t);
    await addDebt(t, groupId, ana, carla);

    await bert.client.mutation(api.groups.leave, { groupId });

    expect(await bert.client.query(api.groups.get, { groupId })).toBeNull();
  });

  it("does not let the Admin leave", async () => {
    const t = setup();
    const { ana, groupId } = await seedGroup(t);

    await expectError(
      ana.client.mutation(api.groups.leave, { groupId }),
      "NOT_ALLOWED",
      ADMIN_CANNOT_LEAVE_MESSAGE,
    );
  });

  it("answers NOT_FOUND to a non-member", async () => {
    const t = setup();
    const { dani, groupId } = await seedGroup(t);

    await expectError(
      dani.client.mutation(api.groups.leave, { groupId }),
      "NOT_FOUND",
      GROUP_NOT_FOUND_MESSAGE,
    );
  });

  it("requires a signed-in user", async () => {
    const t = setup();
    const { groupId } = await seedGroup(t);

    await expectError(t.mutation(api.groups.leave, { groupId }), "UNAUTHENTICATED");
  });
});

describe("US4.4 · closed groups in groups.listMine and groups.get", () => {
  it("lists the closed groups at the end, each part sorted by name", async () => {
    const t = setup();
    const ana = await asUser(t, "Ana");
    const zoo = await ana.client.mutation(api.groups.create, { name: "Zoo" });
    await ana.client.mutation(api.groups.create, { name: "Pis" });
    const beach = await ana.client.mutation(api.groups.create, { name: "Albufera" });
    await ana.client.mutation(api.groups.create, { name: "Sopars" });
    await ana.client.mutation(api.groups.close, { groupId: zoo });
    await ana.client.mutation(api.groups.close, { groupId: beach });

    const groups = await ana.client.query(api.groups.listMine, {});

    expect(groups.map((group) => group.name)).toEqual(["Pis", "Sopars", "Albufera", "Zoo"]);
    expect(groups.map((group) => group.closedAt !== null)).toEqual([false, false, true, true]);
  });

  it("returns closedAt as null while the group is open", async () => {
    const t = setup();
    const { ana, groupId } = await seedGroup(t);

    expect((await ana.client.query(api.groups.get, { groupId }))?.closedAt).toBeNull();
    expect((await ana.client.query(api.groups.listMine, {}))[0].closedAt).toBeNull();
  });
});
