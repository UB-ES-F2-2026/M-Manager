/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { GROUP_CLOSED_MESSAGE, GROUP_NOT_FOUND_MESSAGE } from "./groups";
import schema from "./schema";

// US4.4 · A closed group is read-only: no expenses, settlements or new members.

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

/** Ana (Admin) and Bert share a group with one settled expense; then Ana closes it. */
async function seedClosedGroup(t: TestConvex) {
  const ana = await asUser(t, "Ana");
  const bert = await asUser(t, "Bert");
  const groupId = await ana.client.mutation(api.groups.create, { name: "Viatge a Roma" });
  const code = (await t.run((ctx) => ctx.db.get(groupId)))?.code ?? "";
  await bert.client.mutation(api.groups.join, { code });
  await ana.client.mutation(api.groups.createExpense, {
    groupId,
    concept: "Hotel",
    amountCents: 600,
    paidBy: ana.userId,
    split: { mode: "equal", participants: [ana.userId, bert.userId] },
  });
  await bert.client.mutation(api.groups.settleDebt, {
    groupId,
    fromUserId: bert.userId,
    toUserId: ana.userId,
    amountCents: 300,
  });
  await ana.client.mutation(api.groups.close, { groupId });
  return { ana, bert, groupId, code };
}

function count(t: TestConvex, table: "groupExpenses" | "groupSettlements" | "groupMembers") {
  return t.run(async (ctx) => (await ctx.db.query(table).collect()).length);
}

function expense(groupId: Id<"groups">, payer: Id<"users">) {
  return {
    groupId,
    concept: "Sopar",
    amountCents: 1000,
    paidBy: payer,
    split: { mode: "equal" as const, participants: [payer] },
  };
}

describe("US4.4 · closed groups are read-only", () => {
  it("does not accept new expenses", async () => {
    const t = setup();
    const { bert, groupId } = await seedClosedGroup(t);

    await expectError(
      bert.client.mutation(api.groups.createExpense, expense(groupId, bert.userId)),
      "GROUP_CLOSED",
      GROUP_CLOSED_MESSAGE,
    );
    expect(await count(t, "groupExpenses")).toBe(1);
  });

  it("does not accept settlements", async () => {
    const t = setup();
    const { ana, bert, groupId } = await seedClosedGroup(t);

    await expectError(
      ana.client.mutation(api.groups.settleDebt, {
        groupId,
        fromUserId: bert.userId,
        toUserId: ana.userId,
        amountCents: 300,
      }),
      "GROUP_CLOSED",
      GROUP_CLOSED_MESSAGE,
    );
    expect(await count(t, "groupSettlements")).toBe(1);
  });

  it("does not let anyone new join with the code", async () => {
    const t = setup();
    const { code } = await seedClosedGroup(t);
    const carla = await asUser(t, "Carla");

    await expectError(
      carla.client.mutation(api.groups.join, { code }),
      "GROUP_CLOSED",
      GROUP_CLOSED_MESSAGE,
    );
    expect(await carla.client.query(api.groups.listMine, {})).toEqual([]);
    expect(await count(t, "groupMembers")).toBe(2);
  });

  it("still sends a member who opens the invite link to the group, read-only", async () => {
    const t = setup();
    const { bert, groupId, code } = await seedClosedGroup(t);

    expect(await bert.client.mutation(api.groups.join, { code })).toEqual({
      groupId,
      alreadyMember: true,
    });
  });

  it("keeps its history and balances readable", async () => {
    const t = setup();
    const { bert, groupId } = await seedClosedGroup(t);

    expect(await bert.client.query(api.groups.listExpenses, { groupId })).toHaveLength(1);
    const result = await bert.client.query(api.groups.getBalances, { groupId });
    expect(result?.balances.every((row) => row.balanceCents === 0)).toBe(true);
    expect(result?.transfers).toEqual([]);
  });

  it("still answers NOT_FOUND, not GROUP_CLOSED, to a non-member", async () => {
    const t = setup();
    const { groupId } = await seedClosedGroup(t);
    const dani = await asUser(t, "Dani");

    await expectError(
      dani.client.mutation(api.groups.createExpense, expense(groupId, dani.userId)),
      "NOT_FOUND",
      GROUP_NOT_FOUND_MESSAGE,
    );
  });

  it("does not affect open groups", async () => {
    const t = setup();
    await seedClosedGroup(t);
    const carla = await asUser(t, "Carla");
    const openGroupId = await carla.client.mutation(api.groups.create, { name: "Pis" });

    await carla.client.mutation(api.groups.createExpense, expense(openGroupId, carla.userId));
    expect(await count(t, "groupExpenses")).toBe(2);
  });
});
