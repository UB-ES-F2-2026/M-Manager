/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { exportJWK, exportPKCS8, generateKeyPair } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { DELETED_ACCOUNT_NAME } from "./groups";
import { INVALID_CREDENTIALS_MESSAGE } from "./lib/validation";
import schema from "./schema";
import { pendingDebtsBeforeDeleteMessage } from "./users";

// US1.3 · «Eliminar el compte»: password check, cascade delete and leaving the groups.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

/** Hashing passwords with scrypt is slow, so these tests get more time. */
const SLOW = 30_000;

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;
type User = { userId: Id<"users">; client: ReturnType<TestConvex["withIdentity"]> };

beforeAll(async () => {
  // Convex Auth signs a JWT for every new session, so it needs these keys.
  const keys = await generateKeyPair("RS256", { extractable: true });
  const publicKey = await exportJWK(keys.publicKey);
  vi.stubEnv("JWT_PRIVATE_KEY", await exportPKCS8(keys.privateKey));
  vi.stubEnv("JWKS", JSON.stringify({ keys: [{ use: "sig", ...publicKey }] }));
  vi.stubEnv("CONVEX_SITE_URL", "https://m-manager.test");
});

const ANA = { name: "Ana", email: "ana@example.com", password: "Secret123!" };

/** Registers Ana with a password and returns a client signed in as her. */
async function signUpAna(t: TestConvex): Promise<User> {
  await t.action(api.auth.signIn, {
    provider: "password",
    params: { ...ANA, flow: "signUp" },
  });
  const [session] = await t.run((ctx) => ctx.db.query("authSessions").collect());
  return {
    userId: session.userId,
    client: t.withIdentity({ subject: `${session.userId}|${session._id}` }),
  };
}

/** A user without a password account, enough to take part in groups. */
async function asUser(t: TestConvex, name: string): Promise<User> {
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

function deleteAccount(user: User, password = ANA.password) {
  return user.client.action(api.users.deleteAccount, { password });
}

/** One row of every personal table, owned by `userId`. */
async function seedPersonalData(t: TestConvex, userId: Id<"users">) {
  await t.run(async (ctx) => {
    const transactionId = await ctx.db.insert("transactions", {
      userId,
      type: "expense",
      amountCents: 1200,
      date: Date.UTC(2026, 11, 1),
      category: "groceries",
      concept: "Supermercat",
    });
    await ctx.db.insert("recurringTransactions", {
      userId,
      sourceTransactionId: transactionId,
      type: "expense",
      amountCents: 1200,
      category: "groceries",
      concept: "Supermercat",
      frequency: "monthly",
      dayOfMonth: 1,
      monthOfYear: 12,
    });
    const accountId = await ctx.db.insert("assets", {
      userId,
      name: "Compte",
      type: "bankAccount",
      amountCents: 50000,
    });
    const otherAccountId = await ctx.db.insert("assets", {
      userId,
      name: "Efectiu",
      type: "cash",
      amountCents: 10000,
    });
    await ctx.db.insert("transfers", {
      userId,
      fromAccountId: accountId,
      toAccountId: otherAccountId,
      amountCents: 500,
      date: Date.UTC(2026, 11, 2),
      concept: "Traspas",
    });
    const debtId = await ctx.db.insert("debts", {
      userId,
      concept: "Préstec",
      amountCents: 20000,
      dueDate: Date.UTC(2027, 0, 1),
    });
    await ctx.db.insert("debtPayments", {
      userId,
      debtId,
      accountId,
      amountCents: 1000,
      date: Date.UTC(2026, 11, 3),
    });
    await ctx.db.insert("budgets", { userId, category: "groceries", amountCents: 30000 });
  });
}

/** How many rows of each personal table belong to `userId`. */
function countPersonalData(t: TestConvex, userId: Id<"users">) {
  return t.run(async (ctx) => {
    const mine = <T extends { userId: Id<"users"> }>(rows: T[]) =>
      rows.filter((row) => row.userId === userId).length;
    return {
      transactions: mine(await ctx.db.query("transactions").collect()),
      transfers: mine(await ctx.db.query("transfers").collect()),
      debtPayments: mine(await ctx.db.query("debtPayments").collect()),
      recurringTransactions: mine(await ctx.db.query("recurringTransactions").collect()),
      assets: mine(await ctx.db.query("assets").collect()),
      debts: mine(await ctx.db.query("debts").collect()),
      budgets: mine(await ctx.db.query("budgets").collect()),
    };
  });
}

const ONE_OF_EACH = {
  transactions: 1,
  transfers: 1,
  debtPayments: 1,
  recurringTransactions: 1,
  assets: 2,
  debts: 1,
  budgets: 1,
};
const NONE = {
  transactions: 0,
  transfers: 0,
  debtPayments: 0,
  recurringTransactions: 0,
  assets: 0,
  debts: 0,
  budgets: 0,
};

function createGroup(owner: User, name: string) {
  return owner.client.mutation(api.groups.create, { name });
}

async function joinGroup(t: TestConvex, user: User, groupId: Id<"groups">) {
  const code = (await t.run((ctx) => ctx.db.get(groupId)))?.code ?? "";
  await user.client.mutation(api.groups.join, { code });
}

/** `payer` pays 600 split equally with `other`, so `other` owes 300. */
function addDebt(groupId: Id<"groups">, payer: User, other: User) {
  return payer.client.mutation(api.groups.createExpense, {
    groupId,
    concept: "Sopar",
    amountCents: 600,
    paidBy: payer.userId,
    split: { mode: "equal", participants: [payer.userId, other.userId] },
  });
}

function settle(groupId: Id<"groups">, from: User, to: User) {
  return from.client.mutation(api.groups.settleDebt, {
    groupId,
    fromUserId: from.userId,
    toUserId: to.userId,
    amountCents: 300,
  });
}

describe("US1.3 · users.deleteAccount", () => {
  it("deletes the user's data and account; the email can sign up again", async () => {
    const t = setup();
    const ana = await signUpAna(t);
    const bert = await asUser(t, "Bert");
    await seedPersonalData(t, ana.userId);
    await seedPersonalData(t, bert.userId);

    await deleteAccount(ana);

    expect(await countPersonalData(t, ana.userId)).toEqual(NONE);
    expect(await countPersonalData(t, bert.userId)).toEqual(ONE_OF_EACH);
    const leftovers = await t.run(async (ctx) => ({
      user: await ctx.db.get(ana.userId),
      accounts: await ctx.db.query("authAccounts").collect(),
      sessions: await ctx.db.query("authSessions").collect(),
      refreshTokens: await ctx.db.query("authRefreshTokens").collect(),
    }));
    expect(leftovers).toEqual({ user: null, accounts: [], sessions: [], refreshTokens: [] });

    await expectError(
      t.action(api.auth.signIn, {
        provider: "password",
        params: { email: ANA.email, password: ANA.password, flow: "signIn" },
      }),
      "INVALID_CREDENTIALS",
    );
    const again = await t.action(api.auth.signIn, {
      provider: "password",
      params: { ...ANA, flow: "signUp" },
    });
    expect(again.tokens).not.toBeNull();
  }, SLOW);

  it("with a wrong password shows the sign-in error and deletes nothing", async () => {
    const t = setup();
    const ana = await signUpAna(t);
    await seedPersonalData(t, ana.userId);

    await expectError(
      deleteAccount(ana, "Wrong123!"),
      "INVALID_CREDENTIALS",
      INVALID_CREDENTIALS_MESSAGE,
    );

    expect(await countPersonalData(t, ana.userId)).toEqual(ONE_OF_EACH);
    expect(await ana.client.query(api.users.currentUser, {})).toMatchObject({ name: "Ana" });
  }, SLOW);

  it("is blocked while there are pending debts in open groups, naming them", async () => {
    const t = setup();
    const ana = await signUpAna(t);
    const bert = await asUser(t, "Bert");
    await seedPersonalData(t, ana.userId);
    const roma = await createGroup(ana, "Viatge a Roma");
    const pis = await createGroup(bert, "Pis");
    const calm = await createGroup(ana, "Sense deutes");
    await joinGroup(t, bert, roma);
    await joinGroup(t, ana, pis);
    await joinGroup(t, bert, calm);
    await addDebt(roma, ana, bert); // Others owe Ana: it also counts.
    await addDebt(pis, bert, ana); // Ana owes Bert.

    await expectError(
      deleteAccount(ana),
      "PENDING_DEBTS",
      pendingDebtsBeforeDeleteMessage(["Pis", "Viatge a Roma"]),
    );
    expect(pendingDebtsBeforeDeleteMessage(["Viatge a Roma"])).toBe(
      "Abans d'eliminar el compte, salda els deutes de: Viatge a Roma",
    );

    expect(await countPersonalData(t, ana.userId)).toEqual(ONE_OF_EACH);
    const anaGroups = await ana.client.query(api.groups.listMine, {});
    expect(anaGroups).toHaveLength(3);
  }, SLOW);

  it("hands the Admin role to the oldest member and keeps the expenses", async () => {
    const t = setup();
    const ana = await signUpAna(t);
    // Carla is created first, but Bert joins the group first.
    const carla = await asUser(t, "Carla");
    const bert = await asUser(t, "Bert");
    const groupId = await createGroup(ana, "Pis");
    await joinGroup(t, bert, groupId);
    await joinGroup(t, carla, groupId);
    await addDebt(groupId, ana, bert);
    await settle(groupId, bert, ana);
    const before = await bert.client.query(api.groups.getBalances, { groupId });

    await deleteAccount(ana);

    const detail = await bert.client.query(api.groups.get, { groupId });
    expect(detail?.members).toEqual([
      expect.objectContaining({ userId: bert.userId, role: "owner" }),
      expect.objectContaining({ userId: carla.userId, role: "member" }),
    ]);
    const expenses = await bert.client.query(api.groups.listExpenses, { groupId });
    expect(expenses).toEqual([
      expect.objectContaining({
        concept: "Sopar",
        amountCents: 600,
        paidByName: DELETED_ACCOUNT_NAME,
      }),
    ]);
    const after = await bert.client.query(api.groups.getBalances, { groupId });
    expect(after?.balances).toEqual(
      before?.balances.filter((balance) => balance.userId !== ana.userId),
    );
    expect(after?.transfers).toEqual([]);
  }, SLOW);

  it("leaves closed groups and deletes the groups where it was the only member", async () => {
    const t = setup();
    const ana = await signUpAna(t);
    const bert = await asUser(t, "Bert");
    const alone = await createGroup(ana, "Només jo");
    await ana.client.mutation(api.groups.createExpense, {
      groupId: alone,
      concept: "Llibre",
      amountCents: 1500,
      paidBy: ana.userId,
      split: { mode: "equal", participants: [ana.userId] },
    });
    const closed = await createGroup(bert, "Tancat");
    await joinGroup(t, ana, closed);
    await bert.client.mutation(api.groups.close, { groupId: closed });

    await deleteAccount(ana);

    const rows = await t.run(async (ctx) => ({
      alone: await ctx.db.get(alone),
      aloneExpenses: (await ctx.db.query("groupExpenses").collect()).filter(
        (expense) => expense.groupId === alone,
      ),
      memberships: await ctx.db.query("groupMembers").collect(),
    }));
    expect(rows.alone).toBeNull();
    expect(rows.aloneExpenses).toEqual([]);
    expect(rows.memberships).toEqual([
      expect.objectContaining({ groupId: closed, userId: bert.userId, role: "owner" }),
    ]);
  }, SLOW);

  it("requires a signed-in user", async () => {
    const t = setup();

    await expectError(
      t.action(api.users.deleteAccount, { password: ANA.password }),
      "UNAUTHENTICATED",
    );
  });
});
