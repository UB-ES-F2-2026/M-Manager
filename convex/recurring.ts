import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { requireOwnedAccount } from "./lib/accountBalance";
import { LIQUID_ASSET_TYPES } from "./lib/assetTypes";
import { requireAuthUserId } from "./lib/auth";
import { assertValidDateRange } from "./lib/dateRange";
import { requireOwnedDocument } from "./lib/ownership";
import {
  assertValidRecurrenceInput,
  recurrenceInputValidator,
} from "./lib/recurrenceFrequencies";
import {
  expandUpcomingPayments,
  ruleMatchesCivilDay,
  sameUtcCivilDay,
  utcCivilParts,
  utcMidnight,
} from "./lib/recurringOccurrences";
import { findRuleBySourceTransaction } from "./lib/recurringRules";
import {
  assertRecurringAction,
  ruleStatus,
  type RecurrenceAction,
} from "./lib/recurringStatus";
import { transactionCategoryValidator } from "./lib/transactionCategories";
import { assertValidAmountCents, assertValidConcept } from "./lib/validation";

const NOT_FOUND_MESSAGE = "No s'ha trobat aquest recurrent.";

/**
 * Loads one of the caller's rules and checks `action` is allowed in its state (US2.6).
 * Another user's rule fails as not found, like a missing one.
 */
async function requireRuleForAction(
  ctx: MutationCtx,
  recurringId: Id<"recurringTransactions">,
  action: RecurrenceAction,
): Promise<Doc<"recurringTransactions">> {
  const userId = await requireAuthUserId(ctx);
  const rule = await requireOwnedDocument(ctx, userId, recurringId, NOT_FOUND_MESSAGE);
  assertRecurringAction(ruleStatus(rule), action);
  return rule;
}

/**
 * Checks the account chosen for a recurring payment (US3.5): it must be one
 * of the user's accounts (`NOT_FOUND`), a bank account or cash
 * (`INVALID_ACCOUNT`) and open (`ACCOUNT_CLOSED`, like moving money in a
 * closed account in convex/lib/accountBalance.ts).
 */
async function requireOpenAccount(
  ctx: MutationCtx,
  userId: Id<"users">,
  accountId: Id<"assets">,
): Promise<void> {
  const account = await requireOwnedAccount(ctx, userId, accountId);
  if (account.closedAt !== undefined) {
    throw new ConvexError({
      code: "ACCOUNT_CLOSED",
      message: `El compte ${account.name} està tancat.`,
      accountName: account.name,
    });
  }
}

/**
 * What the screens get from a rule (US2.6): its payment data and its state,
 * already resolved (never undefined). Shared by `get` and `list`.
 * `accountId` is the account its movements use (US3.5); missing means
 * «Sense compte».
 */
function toRecurringView(rule: Doc<"recurringTransactions">) {
  return {
    _id: rule._id,
    sourceTransactionId: rule.sourceTransactionId,
    type: rule.type,
    amountCents: rule.amountCents,
    category: rule.category,
    concept: rule.concept,
    // Optional in the type too, like in the rule: «Sense compte» has no key.
    ...(rule.accountId === undefined ? {} : { accountId: rule.accountId }),
    frequency: rule.frequency,
    dayOfMonth: rule.dayOfMonth,
    monthOfYear: rule.monthOfYear,
    status: ruleStatus(rule),
  };
}

/**
 * Recurrence rule linked to a transaction, for the edit form (US2.5 AC1).
 * Returns null when there is no rule, the id is bad, or it is not the caller's.
 */
export const forTransaction = query({
  args: { transactionId: v.string() },
  handler: async (ctx, { transactionId }) => {
    const userId = await requireAuthUserId(ctx);
    const id = ctx.db.normalizeId("transactions", transactionId);
    if (id === null) {
      return null;
    }

    const transaction = await ctx.db.get(id);
    if (transaction === null || transaction.userId !== userId) {
      return null;
    }

    const rule = await findRuleBySourceTransaction(ctx, id);
    if (rule === null) {
      return null;
    }

    return {
      frequency: rule.frequency,
      dayOfMonth: rule.dayOfMonth,
      monthOfYear: rule.monthOfYear,
    };
  },
});

/**
 * One of the caller's recurring payments, for «Editar el recurrent» (US2.6).
 * Takes the id as a string because it comes from the URL; returns null when it is
 * malformed, missing or another user's. `status` is already resolved (never undefined).
 */
export const get = query({
  args: { recurringId: v.string() },
  handler: async (ctx, { recurringId }) => {
    const userId = await requireAuthUserId(ctx);
    const id = ctx.db.normalizeId("recurringTransactions", recurringId);
    if (id === null) {
      return null;
    }

    const rule = await ctx.db.get(id);
    if (rule === null || rule.userId !== userId) {
      return null;
    }

    return toRecurringView(rule);
  },
});

/**
 * All the caller's recurring payments, for «Moviments recurrents» (US2.6):
 * active, paused and finished, each with its `status` already resolved, so
 * the screen can group them by state. Sorted by concept (Catalan order).
 * Same shape as `get`.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAuthUserId(ctx);

    const rules = await ctx.db
      .query("recurringTransactions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    return rules
      .map(toRecurringView)
      .sort((a, b) => a.concept.localeCompare(b.concept, "ca"));
  },
});

/**
 * Edits a recurring payment: amount, category, concept, account, frequency and
 * day (US2.6). Only the rule changes, so only movements generated from now on
 * use the new data; the source movement and the ones already generated stay as
 * they are, and no balance changes now.
 * The account (US3.5) must be one of the user's open bank accounts or cash;
 * without `accountId` the payment becomes «Sense compte».
 * Not allowed once the rule is finished.
 */
export const update = mutation({
  args: {
    recurringId: v.id("recurringTransactions"),
    amountCents: v.number(),
    category: transactionCategoryValidator,
    concept: v.string(),
    /** Account its movements will use (US3.5). Missing means «Sense compte». */
    accountId: v.optional(v.id("assets")),
    recurrence: recurrenceInputValidator,
  },
  handler: async (
    ctx,
    { recurringId, amountCents, category, concept, accountId, recurrence },
  ) => {
    const rule = await requireRuleForAction(ctx, recurringId, "edit");
    assertValidAmountCents(amountCents);
    const validRecurrence = assertValidRecurrenceInput(recurrence);
    if (accountId !== undefined) {
      await requireOpenAccount(ctx, rule.userId, accountId);
    }

    await ctx.db.patch(recurringId, {
      amountCents,
      category,
      concept: assertValidConcept(concept),
      // `undefined` removes the field: that is how the payment becomes «Sense compte».
      accountId,
      frequency: validRecurrence.frequency,
      dayOfMonth: validRecurrence.dayOfMonth,
      monthOfYear: validRecurrence.monthOfYear,
    });
  },
});

/** Pauses an active recurring payment: it generates nothing until resumed (US2.6). */
export const pause = mutation({
  args: { recurringId: v.id("recurringTransactions") },
  handler: async (ctx, { recurringId }) => {
    await requireRuleForAction(ctx, recurringId, "pause");
    await ctx.db.patch(recurringId, { status: "paused" });
  },
});

/**
 * Resumes a paused recurring payment (US2.6). The days that passed while paused
 * are not generated afterwards: the daily job only looks at today.
 */
export const resume = mutation({
  args: { recurringId: v.id("recurringTransactions") },
  handler: async (ctx, { recurringId }) => {
    await requireRuleForAction(ctx, recurringId, "resume");
    await ctx.db.patch(recurringId, { status: "active" });
  },
});

/**
 * Finishes an active or paused recurring payment for good (US2.6): it generates
 * nothing else and cannot be undone. Movements already generated are kept.
 */
export const finish = mutation({
  args: { recurringId: v.id("recurringTransactions") },
  handler: async (ctx, { recurringId }) => {
    await requireRuleForAction(ctx, recurringId, "finish");
    await ctx.db.patch(recurringId, { status: "finished" });
  },
});

/**
 * Pending occurrences of the caller's active recurring rules in the next window
 * (US2.5 AC2). Sorted ascending by date. Paused and finished rules are left out:
 * «Pròxims pagaments» only shows active ones (US2.6).
 *
 * `rangeStart` / `rangeEnd` are inclusive UTC midnights for the civil days of
 * the user's local calendar (client builds them, like month bounds in US2.4).
 */
export const upcomingPayments = query({
  args: {
    rangeStart: v.number(),
    rangeEnd: v.number(),
  },
  handler: async (ctx, { rangeStart, rangeEnd }) => {
    const userId = await requireAuthUserId(ctx);
    assertValidDateRange(rangeStart, rangeEnd);

    const rules = await ctx.db
      .query("recurringTransactions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const activeRules = rules.filter((rule) => ruleStatus(rule) === "active");

    return expandUpcomingPayments(activeRules, rangeStart, rangeEnd);
  },
});

/**
 * Moves a generated movement's money in the rule's account (US3.5) and
 * returns that account, or returns undefined and changes nothing when the
 * account was deleted, is not a bank account or cash any more, is closed, or
 * would end below 0. The movement is then saved «Sense compte»: this job runs
 * for every user at once, so throwing would stop everyone's movements.
 */
async function chargeRuleAccount(
  ctx: MutationCtx,
  rule: Doc<"recurringTransactions">,
): Promise<Id<"assets"> | undefined> {
  if (rule.accountId === undefined) {
    return undefined;
  }
  const account = await ctx.db.get(rule.accountId);
  if (
    account === null ||
    account.userId !== rule.userId ||
    !LIQUID_ASSET_TYPES.includes(account.type) ||
    account.closedAt !== undefined
  ) {
    return undefined;
  }
  const deltaCents = rule.type === "income" ? rule.amountCents : -rule.amountCents;
  if (account.amountCents + deltaCents < 0) {
    return undefined;
  }
  await ctx.db.patch(account._id, { amountCents: account.amountCents + deltaCents });
  return account._id;
}

/**
 * Daily job (US2.5 AC3): for each active rule that matches today's UTC civil day,
 * inserts a transaction linked to the rule (`recurringId`, US2.6) and records
 * lastMaterializedAt so it is not duplicated if the cron runs again the same day.
 * Paused and finished rules are skipped (US2.6). Resuming does not backfill the
 * days that passed while paused, because the job only looks at today.
 * The movement uses the rule's account when it can (US3.5), see `chargeRuleAccount`.
 */
export const materializeDue = internalMutation({
  args: {
    /** Optional override for tests; defaults to Date.now(). */
    nowMs: v.optional(v.number()),
  },
  handler: async (ctx, { nowMs }) => {
    const now = nowMs ?? Date.now();
    const { year, month, day } = utcCivilParts(now);
    const todayMidnight = utcMidnight(year, month, day);

    const candidates = await ctx.db
      .query("recurringTransactions")
      .withIndex("by_day_of_month", (q) => q.eq("dayOfMonth", day))
      .collect();

    let created = 0;
    for (const rule of candidates) {
      if (ruleStatus(rule) !== "active") {
        continue;
      }
      if (!ruleMatchesCivilDay(rule, month, day)) {
        continue;
      }
      if (
        rule.lastMaterializedAt !== undefined &&
        sameUtcCivilDay(rule.lastMaterializedAt, todayMidnight)
      ) {
        continue;
      }

      await ctx.db.insert("transactions", {
        userId: rule.userId,
        type: rule.type,
        amountCents: rule.amountCents,
        category: rule.category,
        concept: rule.concept,
        date: todayMidnight,
        accountId: await chargeRuleAccount(ctx, rule),
        recurringId: rule._id,
      });
      await ctx.db.patch(rule._id, { lastMaterializedAt: todayMidnight });
      created += 1;
    }

    return { created };
  },
});
