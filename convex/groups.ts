import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { LIQUID_ASSET_TYPES } from "./lib/assetTypes";
import { requireAuthUserId } from "./lib/auth";
import type { GroupRole } from "./lib/groupRoles";
import {
  generateGroupCode,
  INVALID_GROUP_CODE_MESSAGE,
  isValidGroupCode,
  normalizeGroupCode,
} from "./lib/groupCodes";
import { computeBalances, simplifyDebts } from "./lib/balances";
import { requireOwnedDocument } from "./lib/ownership";
import { splitByAmounts, splitByPercentages, splitEqually } from "./lib/splitExpense";
import { assertValidAmountCents, assertValidConcept } from "./lib/validation";

type GroupErrorCode =
  | "INVALID_NAME"
  | "INVALID_DESCRIPTION"
  | "INVALID_CODE"
  | "CODE_GENERATION_FAILED"
  | "NOT_FOUND"
  | "INVALID_PAYER"
  | "INVALID_PARTICIPANTS"
  | "TRANSFER_NOT_PENDING"
  | "NOT_ALLOWED"
  | "PENDING_DEBTS"
  | "GROUP_CLOSED"
  | "SETTLEMENT_NOT_PENDING"
  | "INVALID_ACCOUNT"
  | "INSUFFICIENT_BALANCE";

export const MAX_GROUP_NAME_LENGTH = 80;
export const MAX_GROUP_DESCRIPTION_LENGTH = 200;

/** With 32^6 possible codes a clash is very unlikely; this only bounds the loop. */
const MAX_CODE_ATTEMPTS = 10;

function throwGroupError(code: GroupErrorCode, message: string): never {
  throw new ConvexError({ code, message });
}

/** Trimmed name, 1–80 characters. */
function assertGroupName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length < 1) {
    throwGroupError("INVALID_NAME", "El nom del grup és obligatori.");
  }
  if (trimmed.length > MAX_GROUP_NAME_LENGTH) {
    throwGroupError("INVALID_NAME", "El nom del grup és massa llarg.");
  }
  return trimmed;
}

/** Trimmed description, at most 200 characters. A missing one is stored as "". */
function assertGroupDescription(description: string | undefined): string {
  const trimmed = (description ?? "").trim();
  if (trimmed.length > MAX_GROUP_DESCRIPTION_LENGTH) {
    throwGroupError("INVALID_DESCRIPTION", "La descripció és massa llarga.");
  }
  return trimmed;
}

/** Generates codes until one is not used by any group yet. */
async function generateUnusedCode(ctx: MutationCtx): Promise<string> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
    const code = generateGroupCode();
    const existing = await ctx.db
      .query("groups")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (existing === null) {
      return code;
    }
  }
  return throwGroupError(
    "CODE_GENERATION_FAILED",
    "No s'ha pogut crear el grup. Torna-ho a provar.",
  );
}

/**
 * Creates a group with a unique invite code (US4.1).
 * The signed-in user becomes its only member, with the "owner" role.
 * Returns the new group id so the UI can open its detail.
 */
export const create = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<Id<"groups">> => {
    const userId = await requireAuthUserId(ctx);
    const name = assertGroupName(args.name);
    const description = assertGroupDescription(args.description);
    const code = await generateUnusedCode(ctx);

    const groupId = await ctx.db.insert("groups", { name, description, code });
    await ctx.db.insert("groupMembers", { groupId, userId, role: "owner" });
    return groupId;
  },
});

/**
 * Adds the signed-in user to the group with this invite code (US4.1).
 * The code is trimmed and uppercased first, so "k7m2qx " also works.
 * A badly formed code and an unknown code fail the same way.
 * Joining a group twice is not an error: `alreadyMember` tells the UI to show
 * «Ja formes part d'aquest grup.» and open the group detail, also when the
 * group is closed (members can still read it). A closed group does not accept
 * new members: «Aquest grup està tancat.» (US4.4).
 */
export const join = mutation({
  args: { code: v.string() },
  handler: async (
    ctx,
    args,
  ): Promise<{ groupId: Id<"groups">; alreadyMember: boolean }> => {
    const userId = await requireAuthUserId(ctx);
    const code = normalizeGroupCode(args.code);
    if (!isValidGroupCode(code)) {
      throwGroupError("INVALID_CODE", INVALID_GROUP_CODE_MESSAGE);
    }

    const group = await ctx.db
      .query("groups")
      .withIndex("by_code", (q) => q.eq("code", code))
      .unique();
    if (group === null) {
      return throwGroupError("INVALID_CODE", INVALID_GROUP_CODE_MESSAGE);
    }

    const membership = await ctx.db
      .query("groupMembers")
      .withIndex("by_group_and_user", (q) =>
        q.eq("groupId", group._id).eq("userId", userId),
      )
      .unique();
    if (membership !== null) {
      return { groupId: group._id, alreadyMember: true };
    }
    assertGroupOpen(group);

    await ctx.db.insert("groupMembers", {
      groupId: group._id,
      userId,
      role: "member",
    });
    return { groupId: group._id, alreadyMember: false };
  },
});

/**
 * The group and the user's membership, or null when the id is malformed, the
 * group does not exist or the user is not a member. Queries return that null
 * as is, so they never reveal whether a group exists (README §7).
 */
async function getMemberAccess(ctx: QueryCtx, rawGroupId: string, userId: Id<"users">) {
  const groupId = ctx.db.normalizeId("groups", rawGroupId);
  if (groupId === null) {
    return null;
  }
  const myMembership = await ctx.db
    .query("groupMembers")
    .withIndex("by_group_and_user", (q) => q.eq("groupId", groupId).eq("userId", userId))
    .unique();
  if (myMembership === null) {
    return null;
  }
  const group = await ctx.db.get(groupId);
  return group === null ? null : { group, myMembership };
}

/** Members with their display name and role: owner first, then by name. */
async function loadMembers(ctx: QueryCtx, groupId: Id<"groups">) {
  const memberships = await ctx.db
    .query("groupMembers")
    .withIndex("by_group_and_user", (q) => q.eq("groupId", groupId))
    .collect();
  const members = await Promise.all(
    memberships.map(async (membership) => {
      const user = await ctx.db.get(membership.userId);
      return { userId: membership.userId, name: user?.name ?? "", role: membership.role };
    }),
  );
  return members.sort(compareMembers);
}

/** Owner first, then by name, so the creator («Admin») heads the list. */
function compareMembers(
  a: { name: string; role: GroupRole },
  b: { name: string; role: GroupRole },
): number {
  if (a.role !== b.role) {
    return a.role === "owner" ? -1 : 1;
  }
  return a.name.localeCompare(b.name, "ca");
}

/**
 * Groups the signed-in user belongs to, for the /groups list (US4.1).
 * Open groups first and closed ones at the end, for «Grups tancats» (US4.4),
 * each part sorted by name. `role` lets the UI tell the groups the user
 * created; `closedAt` is null while the group is open.
 */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAuthUserId(ctx);

    const memberships = await ctx.db
      .query("groupMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const groups = await Promise.all(
      memberships.map(async (membership) => {
        const group = await ctx.db.get(membership.groupId);
        return group === null
          ? null
          : {
              _id: group._id,
              name: group.name,
              description: group.description,
              role: membership.role,
              closedAt: group.closedAt ?? null,
            };
      }),
    );

    return groups
      .filter((group) => group !== null)
      .sort(
        (a, b) =>
          Number(a.closedAt !== null) - Number(b.closedAt !== null) ||
          a.name.localeCompare(b.name, "ca"),
      );
  },
});

/**
 * Detail of a group for /groups/:groupId (US4.1): name, description, invite
 * code and members with their display name and role.
 * Only members can see it. A malformed id, a missing group and a group the
 * user does not belong to all return null, so the UI shows "not found" without
 * revealing whether the group exists (README §7).
 */
export const get = query({
  args: { groupId: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const access = await getMemberAccess(ctx, args.groupId, userId);
    if (access === null) {
      return null;
    }
    const { group, myMembership } = access;

    return {
      _id: group._id,
      name: group.name,
      description: group.description,
      code: group.code,
      closedAt: group.closedAt ?? null,
      myRole: myMembership.role,
      members: await loadMembers(ctx, group._id),
    };
  },
});

/** Same message for a missing group and a group the user is not in (README §7). */
export const GROUP_NOT_FOUND_MESSAGE = "No s'ha trobat el grup.";

/**
 * How the expense is divided, as the «Com es divideix» toggle sends it:
 * the participants for «Igual», their cents for «Imports», or their
 * percentages for «Percentatges».
 */
const splitValidator = v.union(
  v.object({
    mode: v.literal("equal"),
    participants: v.array(v.id("users")),
  }),
  v.object({
    mode: v.literal("amounts"),
    shares: v.array(v.object({ userId: v.id("users"), amountCents: v.number() })),
  }),
  v.object({
    mode: v.literal("percentages"),
    shares: v.array(v.object({ userId: v.id("users"), percentage: v.number() })),
  }),
);

/**
 * Adds a shared expense to a group (US4.2).
 * Only members can add one: a malformed id, a missing group and a group the
 * user is not in all fail with the same NOT_FOUND. A closed group (US4.4)
 * does not accept new expenses.
 * The concept and amount follow the same rules as transactions. The payer and
 * every participant must be members; the payer does not need to participate.
 * The shares are computed here, in cents, and always add up to `amountCents`.
 * Nothing is saved when any check fails. Returns the new expense id.
 */
export const createExpense = mutation({
  args: {
    groupId: v.string(),
    concept: v.string(),
    amountCents: v.number(),
    paidBy: v.id("users"),
    split: splitValidator,
  },
  handler: async (ctx, args): Promise<Id<"groupExpenses">> => {
    const userId = await requireAuthUserId(ctx);
    const groupId = ctx.db.normalizeId("groups", args.groupId);
    const group = groupId === null ? null : await ctx.db.get(groupId);
    if (group === null) {
      return throwGroupError("NOT_FOUND", GROUP_NOT_FOUND_MESSAGE);
    }

    const memberships = await ctx.db
      .query("groupMembers")
      .withIndex("by_group_and_user", (q) => q.eq("groupId", group._id))
      .collect();
    const memberIds = new Set<string>(memberships.map((membership) => membership.userId));
    if (!memberIds.has(userId)) {
      throwGroupError("NOT_FOUND", GROUP_NOT_FOUND_MESSAGE);
    }
    assertGroupOpen(group);

    const concept = assertValidConcept(args.concept);
    assertValidAmountCents(args.amountCents);

    if (!memberIds.has(args.paidBy)) {
      throwGroupError("INVALID_PAYER", "Qui ha pagat ha de ser membre del grup.");
    }

    const { split } = args;
    const participants =
      split.mode === "equal" ? split.participants : split.shares.map((share) => share.userId);
    assertParticipants(participants, memberIds);

    const shares =
      split.mode === "equal"
        ? splitEqually(args.amountCents, split.participants)
        : split.mode === "amounts"
          ? splitByAmounts(args.amountCents, split.shares)
          : splitByPercentages(args.amountCents, split.shares);

    return await ctx.db.insert("groupExpenses", {
      groupId: group._id,
      concept,
      amountCents: args.amountCents,
      paidBy: args.paidBy,
      splitMode: split.mode,
      shares,
    });
  },
});

/** At least one participant, none repeated, and all of them members. */
function assertParticipants(participants: Id<"users">[], memberIds: Set<string>): void {
  if (participants.length === 0) {
    throwGroupError("INVALID_PARTICIPANTS", "Cal almenys un participant.");
  }
  if (new Set(participants).size !== participants.length) {
    throwGroupError("INVALID_PARTICIPANTS", "Hi ha participants repetits.");
  }
  if (participants.some((participant) => !memberIds.has(participant))) {
    throwGroupError(
      "INVALID_PARTICIPANTS",
      "Tots els participants han de ser membres del grup.",
    );
  }
}

/** Name shown for a payer whose account was deleted (US1.3). */
export const DELETED_ACCOUNT_NAME = "Compte eliminat";

/**
 * History of a group's expenses for /groups/:groupId (US4.2), most recent
 * first. Each row has what the list shows: concept, amount, who paid, how
 * many people take part and the date (`_creationTime`, in ms).
 * Only for members: otherwise null, like `get`.
 */
export const listExpenses = query({
  args: { groupId: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const access = await getMemberAccess(ctx, args.groupId, userId);
    if (access === null) {
      return null;
    }

    const expenses = await ctx.db
      .query("groupExpenses")
      .withIndex("by_group", (q) => q.eq("groupId", access.group._id))
      .order("desc")
      .collect();

    const payerNames = new Map<Id<"users">, string>();
    for (const payerId of new Set(expenses.map((expense) => expense.paidBy))) {
      const payer = await ctx.db.get(payerId);
      payerNames.set(payerId, payer === null ? DELETED_ACCOUNT_NAME : (payer.name ?? ""));
    }

    return expenses.map((expense) => ({
      _id: expense._id,
      _creationTime: expense._creationTime,
      concept: expense.concept,
      amountCents: expense.amountCents,
      paidBy: expense.paidBy,
      paidByName: payerNames.get(expense.paidBy) ?? "",
      participantCount: expense.shares.length,
    }));
  },
});

/** The members of a group and their balances, from its expenses and settlements. */
async function loadBalances(ctx: QueryCtx, groupId: Id<"groups">) {
  const members = await loadMembers(ctx, groupId);
  const expenses = await ctx.db
    .query("groupExpenses")
    .withIndex("by_group", (q) => q.eq("groupId", groupId))
    .collect();
  const settlements = await ctx.db
    .query("groupSettlements")
    .withIndex("by_group", (q) => q.eq("groupId", groupId))
    .collect();
  const balances = computeBalances(
    members.map((member) => member.userId),
    expenses,
    settlements,
  );
  return { members, balances };
}

/**
 * «Balanços» and «Per saldar» of /groups/:groupId (US4.3), computed here and
 * not in the frontend (README §6).
 * - `balances`: one row per member, in the order of the members list, with
 *   balanceCents = paid as payer − shares as participant + settlements
 *   received − settlements made (> 0 «Li deuen», < 0 «Deu», 0 «En pau»).
 * - `transfers`: the suggested payments of the deterministic greedy algorithm,
 *   with the names the cards show.
 * Reactive: a new expense or settlement recomputes both.
 * Only for members: otherwise null, like `get`.
 */
export const getBalances = query({
  args: { groupId: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const access = await getMemberAccess(ctx, args.groupId, userId);
    if (access === null) {
      return null;
    }
    const { members, balances } = await loadBalances(ctx, access.group._id);
    const names = new Map(members.map((member) => [member.userId, member.name]));
    const nameOf = (memberId: Id<"users">) => names.get(memberId) ?? "";

    return {
      balances: balances.map((balance) => ({ ...balance, name: nameOf(balance.userId) })),
      transfers: simplifyDebts(balances).map((transfer) => ({
        ...transfer,
        fromName: nameOf(transfer.fromUserId),
        toName: nameOf(transfer.toUserId),
      })),
    };
  },
});

/** Message when the transfer to settle is no longer one of «Per saldar». */
export const TRANSFER_NOT_PENDING_MESSAGE = "Aquest deute ja no està pendent.";

export const ONLY_DEBTOR_CHOOSES_ACCOUNT_MESSAGE =
  "Només qui paga pot triar el compte des del qual paga.";
export const ACCOUNT_NOT_FOUND_MESSAGE = "No s'ha trobat aquest compte.";
export const INVALID_ACCOUNT_MESSAGE = "Només es pot fer servir un compte bancari o l'efectiu.";
export const INSUFFICIENT_BALANCE_MESSAGE = "No hi ha prou saldo al compte.";

/**
 * One of the user's accounts (US3.5): an asset of type `bankAccount` or
 * `cash`; another user's or a missing one is NOT_FOUND.
 * Same codes and messages as `requireOwnedAccount` of US3.6
 * (`convex/lib/accountBalance.ts`), which is not in this branch yet: #255
 * will replace this copy with the common helper.
 */
async function requireOwnedAccount(
  ctx: MutationCtx,
  userId: Id<"users">,
  accountId: Id<"assets">,
): Promise<Doc<"assets">> {
  const account = await requireOwnedDocument(ctx, userId, accountId, ACCOUNT_NOT_FOUND_MESSAGE);
  if (!LIQUID_ASSET_TYPES.includes(account.type)) {
    throwGroupError("INVALID_ACCOUNT", INVALID_ACCOUNT_MESSAGE);
  }
  return account;
}

/**
 * Adds each delta to its account's balance (the asset's `amountCents`).
 * Every account is checked before any balance is written. A balance may end
 * at exactly 0, never below: INSUFFICIENT_BALANCE carries `balanceCents` and
 * `accountName` for «No hi ha prou saldo a {compte} (X €).».
 * Same rules as `applyAccountDeltas` of US3.6 (`convex/lib/accountBalance.ts`);
 * #255 will replace this copy with the common helper.
 */
async function applyAccountDeltas(
  ctx: MutationCtx,
  userId: Id<"users">,
  deltas: ReadonlyMap<Id<"assets">, number>,
): Promise<void> {
  const changes: { account: Doc<"assets">; deltaCents: number }[] = [];
  for (const [accountId, deltaCents] of deltas) {
    if (deltaCents === 0) {
      continue;
    }
    const account = await requireOwnedAccount(ctx, userId, accountId);
    if (account.amountCents + deltaCents < 0) {
      throw new ConvexError({
        code: "INSUFFICIENT_BALANCE" satisfies GroupErrorCode,
        message: INSUFFICIENT_BALANCE_MESSAGE,
        balanceCents: account.amountCents,
        accountName: account.name,
      });
    }
    changes.push({ account, deltaCents });
  }

  for (const { account, deltaCents } of changes) {
    await ctx.db.patch(account._id, { amountCents: account.amountCents + deltaCents });
  }
}

/**
 * «Saldar deute» (US4.3): records that `fromUserId` paid `amountCents` to
 * `toUserId`. Any member can do it, not only the debtor. Expenses are not
 * touched; the balances and «Per saldar» recompute on their own.
 * Only a transfer that is currently suggested can be settled, with exactly its
 * amount: partial amounts are out of scope, and if two members settle the same
 * transfer at once the second one fails instead of paying twice.
 * Non-members get NOT_FOUND without revealing the group, and a closed group
 * (US4.4) does not accept settlements. Returns the new id.
 *
 * «Pagat des de» (US4.5): only the debtor can pass `fromAccountId`, one of
 * their accounts (NOT_ALLOWED for anyone else, so nobody changes someone
 * else's account). Its balance goes down by the amount in the same
 * transaction, and may end at 0 but never below (INSUFFICIENT_BALANCE).
 * Without it («Sense compte») no account changes. Every new settlement starts
 * as "pending" until the creditor confirms where the money arrived.
 */
export const settleDebt = mutation({
  args: {
    groupId: v.string(),
    fromUserId: v.id("users"),
    toUserId: v.id("users"),
    amountCents: v.number(),
    fromAccountId: v.optional(v.id("assets")),
  },
  handler: async (ctx, args): Promise<Id<"groupSettlements">> => {
    const userId = await requireAuthUserId(ctx);
    const access = await getMemberAccess(ctx, args.groupId, userId);
    if (access === null) {
      return throwGroupError("NOT_FOUND", GROUP_NOT_FOUND_MESSAGE);
    }
    assertGroupOpen(access.group);
    const groupId = access.group._id;
    assertValidAmountCents(args.amountCents);

    const { balances } = await loadBalances(ctx, groupId);
    const isPending = simplifyDebts(balances).some(
      (transfer) =>
        transfer.fromUserId === args.fromUserId &&
        transfer.toUserId === args.toUserId &&
        transfer.amountCents === args.amountCents,
    );
    if (!isPending) {
      throwGroupError("TRANSFER_NOT_PENDING", TRANSFER_NOT_PENDING_MESSAGE);
    }

    if (args.fromAccountId !== undefined) {
      if (userId !== args.fromUserId) {
        throwGroupError("NOT_ALLOWED", ONLY_DEBTOR_CHOOSES_ACCOUNT_MESSAGE);
      }
      await applyAccountDeltas(ctx, userId, new Map([[args.fromAccountId, -args.amountCents]]));
    }

    return await ctx.db.insert("groupSettlements", {
      groupId,
      fromUserId: args.fromUserId,
      toUserId: args.toUserId,
      amountCents: args.amountCents,
      recordedBy: userId,
      fromAccountId: args.fromAccountId,
      confirmation: "pending",
    });
  },
});

/**
 * «Pagaments per confirmar» of /groups/:groupId (US4.5): the settlements paid
 * to the signed-in user that are still waiting for them to confirm, oldest
 * first, with the debtor's name for «{deutor} t'ha pagat {import}».
 * Only the creditor sees each one: nobody else can confirm it. Closed groups
 * still list them, because a pending payment does not stop closing (US4.4).
 * Only for members: otherwise null, like `get`.
 */
export const listPendingConfirmations = query({
  args: { groupId: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const access = await getMemberAccess(ctx, args.groupId, userId);
    if (access === null) {
      return null;
    }
    const settlements = await ctx.db
      .query("groupSettlements")
      .withIndex("by_group", (q) => q.eq("groupId", access.group._id))
      .collect();
    const pending = settlements.filter(
      (settlement) => settlement.toUserId === userId && settlement.confirmation === "pending",
    );
    return await Promise.all(
      pending.map(async (settlement) => {
        const debtor = await ctx.db.get(settlement.fromUserId);
        return {
          _id: settlement._id,
          fromName: debtor?.name ?? "",
          amountCents: settlement.amountCents,
        };
      }),
    );
  },
});

export const SETTLEMENT_NOT_FOUND_MESSAGE = "No s'ha trobat aquest pagament.";
export const SETTLEMENT_NOT_PENDING_MESSAGE = "Aquest pagament ja està confirmat.";

/**
 * «Confirmar recepció» (US4.5): the creditor confirms that a pending
 * settlement arrived and says where. With `accountId` that account goes up by
 * the amount; without it («Sense compte») no balance changes. Either way the
 * settlement becomes "confirmed" and leaves «Pagaments per confirmar».
 * Group balances do not change: they already counted it when it was recorded.
 * Only the creditor can confirm, so nobody changes someone else's account;
 * for anyone else the settlement does not exist (NOT_FOUND, README §7).
 * Works in a closed group too, because it only touches the creditor's account.
 */
export const confirmSettlement = mutation({
  args: {
    settlementId: v.id("groupSettlements"),
    accountId: v.optional(v.id("assets")),
  },
  handler: async (ctx, args): Promise<null> => {
    const userId = await requireAuthUserId(ctx);
    const settlement = await ctx.db.get(args.settlementId);
    if (settlement === null || settlement.toUserId !== userId) {
      return throwGroupError("NOT_FOUND", SETTLEMENT_NOT_FOUND_MESSAGE);
    }
    if (settlement.confirmation !== "pending") {
      throwGroupError("SETTLEMENT_NOT_PENDING", SETTLEMENT_NOT_PENDING_MESSAGE);
    }

    if (args.accountId !== undefined) {
      await applyAccountDeltas(ctx, userId, new Map([[args.accountId, settlement.amountCents]]));
    }
    await ctx.db.patch(settlement._id, {
      confirmation: "confirmed",
      toAccountId: args.accountId,
    });
    return null;
  },
});

export const ONLY_ADMIN_CAN_CLOSE_MESSAGE = "Només l'Admin pot tancar el grup.";
export const GROUP_CLOSED_MESSAGE = "Aquest grup està tancat.";
export const PENDING_DEBTS_MESSAGE =
  "Encara hi ha deutes pendents. Salda'ls abans de tancar el grup.";
export const ADMIN_CANNOT_LEAVE_MESSAGE = "L'Admin no pot sortir del grup: l'ha de tancar.";
export const PENDING_BALANCE_MESSAGE =
  "Encara tens un saldo pendent en aquest grup. Salda'l abans de sortir-ne.";

/**
 * A closed group is read-only (US4.4): no new expenses, settlements or members.
 * Checked after the membership, so non-members still get NOT_FOUND.
 */
function assertGroupOpen(group: Doc<"groups">): void {
  if (group.closedAt !== undefined) {
    throwGroupError("GROUP_CLOSED", GROUP_CLOSED_MESSAGE);
  }
}

/** Loads the group for a mutation, or fails with NOT_FOUND for non-members. */
async function requireMemberAccess(ctx: MutationCtx, rawGroupId: string, userId: Id<"users">) {
  const access = await getMemberAccess(ctx, rawGroupId, userId);
  return access ?? throwGroupError("NOT_FOUND", GROUP_NOT_FOUND_MESSAGE);
}

/**
 * «Tancar el grup» (US4.4). Only the Admin (owner) can close it, and only when
 * every member is «En pau». Payments still waiting to be confirmed (US4.5) do
 * not stop it, because balances already count them.
 * The group becomes read-only: history and balances can still be seen.
 */
export const close = mutation({
  args: { groupId: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const userId = await requireAuthUserId(ctx);
    const { group, myMembership } = await requireMemberAccess(ctx, args.groupId, userId);
    if (myMembership.role !== "owner") {
      throwGroupError("NOT_ALLOWED", ONLY_ADMIN_CAN_CLOSE_MESSAGE);
    }
    assertGroupOpen(group);

    const { balances } = await loadBalances(ctx, group._id);
    if (balances.some((balance) => balance.balanceCents !== 0)) {
      throwGroupError("PENDING_DEBTS", PENDING_DEBTS_MESSAGE);
    }

    await ctx.db.patch(group._id, { closedAt: Date.now() });
    return null;
  },
});

/**
 * «Sortir del grup» (US4.4). Any member except the Admin can leave, only when
 * their own balance is 0. Their past expenses and settlements are kept, so the
 * group's accounts still add up; the group leaves their list and they leave
 * «Membres». The Admin cannot leave: they close the group instead.
 */
export const leave = mutation({
  args: { groupId: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const userId = await requireAuthUserId(ctx);
    const { group, myMembership } = await requireMemberAccess(ctx, args.groupId, userId);
    if (myMembership.role === "owner") {
      throwGroupError("NOT_ALLOWED", ADMIN_CANNOT_LEAVE_MESSAGE);
    }

    const { balances } = await loadBalances(ctx, group._id);
    const myBalance = balances.find((balance) => balance.userId === userId)?.balanceCents ?? 0;
    if (myBalance !== 0) {
      throwGroupError("PENDING_DEBTS", PENDING_BALANCE_MESSAGE);
    }

    await ctx.db.delete(myMembership._id);
    return null;
  },
});

/**
 * Names of the open groups where the user's balance is not 0, sorted by name.
 * Deleting the account (US1.3) is blocked while there is any, like leaving a
 * group (US4.4). Closed groups never count: everyone was «En pau» to close them.
 */
export async function openGroupsWithPendingBalance(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<string[]> {
  const memberships = await ctx.db
    .query("groupMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  const names: string[] = [];
  for (const membership of memberships) {
    const group = await ctx.db.get(membership.groupId);
    if (group === null || group.closedAt !== undefined) {
      continue;
    }
    const { balances } = await loadBalances(ctx, group._id);
    const myBalance = balances.find((balance) => balance.userId === userId)?.balanceCents ?? 0;
    if (myBalance !== 0) {
      names.push(group.name);
    }
  }
  return names.sort((a, b) => a.localeCompare(b, "ca"));
}

/**
 * Takes a user out of every group when they delete the account (US1.3).
 * - If they were the only member, the group is deleted with its expenses and
 *   settlements.
 * - Otherwise their membership goes away and, if they were the Admin, the
 *   oldest remaining member becomes the Admin.
 * The group's expenses and settlements are kept, so the others' balances do
 * not change; the history shows the payer as «Compte eliminat».
 * The caller checks first that the user has no pending balance in open groups.
 */
export async function removeUserFromAllGroups(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  const memberships = await ctx.db
    .query("groupMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const membership of memberships) {
    const groupId = membership.groupId;
    await ctx.db.delete(membership._id);

    const others = await ctx.db
      .query("groupMembers")
      .withIndex("by_group_and_user", (q) => q.eq("groupId", groupId))
      .collect();
    if (others.length === 0) {
      await deleteGroupWithHistory(ctx, groupId);
      continue;
    }
    if (membership.role === "owner") {
      const oldest = others.reduce((a, b) => (b._creationTime < a._creationTime ? b : a));
      await ctx.db.patch(oldest._id, { role: "owner" });
    }
  }
}

/** Deletes a group that has no members left, with its expenses and settlements. */
async function deleteGroupWithHistory(ctx: MutationCtx, groupId: Id<"groups">): Promise<void> {
  const expenses = await ctx.db
    .query("groupExpenses")
    .withIndex("by_group", (q) => q.eq("groupId", groupId))
    .collect();
  for (const expense of expenses) {
    await ctx.db.delete(expense._id);
  }
  const settlements = await ctx.db
    .query("groupSettlements")
    .withIndex("by_group", (q) => q.eq("groupId", groupId))
    .collect();
  for (const settlement of settlements) {
    await ctx.db.delete(settlement._id);
  }
  await ctx.db.delete(groupId);
}
