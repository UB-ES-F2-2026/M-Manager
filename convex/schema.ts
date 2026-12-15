import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { assetTypeValidator } from "./lib/assetTypes";
import { budgetCategoryValidator } from "./lib/budgetCategories";
import { groupRoleValidator } from "./lib/groupRoles";
import { recurrenceFrequencyValidator } from "./lib/recurrenceFrequencies";
import { recurringStatusValidator } from "./lib/recurringStatus";
import { splitModeValidator } from "./lib/splitModes";
import { transactionCategoryValidator } from "./lib/transactionCategories";

/**
 * Database schema (source of truth).
 * Auth tables + user profile fields (name, email) + transactions (US2.1)
 * + assets and debts (US3.2) + recurring movement rules (US2.5) + budgets (US3.1)
 * + groups and their members (US4.1) + shared group expenses (US4.2)
 * + settlements between members (US4.3) + closed groups (US4.4)
 * + the account each movement uses (US3.5)
 * + transfers between the user's own accounts (US3.6).
 */
export default defineSchema({
  ...authTables,
  /**
   * Application users. Extends Convex Auth's users table with a display name.
   * Auth creates the row on sign-up; `name` comes from the Password profile().
   */
  users: defineTable({
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),
  }).index("email", ["email"]),

  /**
   * Money movements (income or expense) owned by a single user (US2.1).
   * Amounts are always positive cents; `type` says whether it is income or expense.
   * `date` is a Unix timestamp in milliseconds.
   * `by_account_and_date` lists an account's movements by date (the «Compte»
   * filter in the history) and tells whether an account has any movement (US3.5).
   */
  transactions: defineTable({
    userId: v.id("users"),
    type: v.union(v.literal("expense"), v.literal("income")),
    amountCents: v.number(),
    date: v.number(),
    category: transactionCategoryValidator,
    /** Short label shown in the history list (e.g. "Supermercat"). */
    concept: v.string(),
    /**
     * Bank account or cash the money goes out of or into (US3.5): an asset of
     * type `bankAccount` or `cash`. An expense lowers its balance and an income
     * raises it. Optional: «Sense compte» movements, including every movement
     * saved before US3.5, have none and change no balance.
     */
    accountId: v.optional(v.id("assets")),
    /**
     * Recurring payment this movement belongs to (US2.6): the rule that generated it,
     * or the rule created from it (the source movement). Optional: one-off movements
     * and those generated before US2.6 have none.
     */
    recurringId: v.optional(v.id("recurringTransactions")),
  })
    .index("by_user_and_date", ["userId", "date"])
    .index("by_account_and_date", ["accountId", "date"]),

  /**
   * Recurrence rule for a movement (US2.5).
   * Created from the transaction form; the daily cron materializes a row in
   * `transactions` linked to the rule through `recurringId` (US2.6).
   * Its payment data is edited from «Editar el recurrent» and only affects
   * future movements (US2.6).
   * `dayOfMonth` is 1–28; `monthOfYear` (1–12) is the anchor month for yearly rules.
   */
  recurringTransactions: defineTable({
    userId: v.id("users"),
    /** Transaction that owns this rule (the one edited in the form). */
    sourceTransactionId: v.id("transactions"),
    type: v.union(v.literal("expense"), v.literal("income")),
    amountCents: v.number(),
    category: transactionCategoryValidator,
    concept: v.string(),
    /**
     * Account of the source movement (US3.5); each generated movement uses it.
     * Missing means «Sense compte».
     */
    accountId: v.optional(v.id("assets")),
    frequency: recurrenceFrequencyValidator,
    /** Payment day of the month (1–28). */
    dayOfMonth: v.number(),
    /** Calendar month 1–12 from the form date (needed for yearly frequency). */
    monthOfYear: v.number(),
    /** Last cron materialization timestamp in ms (dedup for AC3). */
    lastMaterializedAt: v.optional(v.number()),
    /**
     * Active, paused or finished (US2.6). Only active rules generate movements.
     * Optional: rules saved before US2.6 have none and count as active.
     */
    status: v.optional(recurringStatusValidator),
  })
    .index("by_user", ["userId"])
    .index("by_source_transaction", ["sourceTransactionId"])
    .index("by_day_of_month", ["dayOfMonth"]),

  /**
   * User-owned assets that contribute to net worth (US3.2).
   * Value is always positive cents in `amountCents`.
   */
  assets: defineTable({
    userId: v.id("users"),
    name: v.string(),
    type: assetTypeValidator,
    amountCents: v.number(),
    /**
     * When a bank account or cash was closed (US3.5), in ms. Only an account
     * with balance 0 can be closed; it can no longer be used in movements.
     * Missing means open, including every asset saved before US3.5.
     */
    closedAt: v.optional(v.number()),
  }).index("by_user", ["userId"]),

  /**
   * Money moved between two of the user's own accounts (US3.6).
   * Both accounts are assets of type `bankAccount` or `cash`, and different.
   * The origin loses `amountCents` (positive integer) and the destination gains
   * it, in the same mutation. It is neither income nor expense: it does not
   * count in «Estalvi del mes» nor in budgets, and net worth does not change.
   * `date` is chosen by the user, in ms. `concept` is trimmed, 1–80 characters
   * («Transferència» when the user leaves it empty).
   * `by_user_and_date` lists the user's transfers in the history; the two
   * account indexes serve the «Compte» filter, where a transfer appears in
   * both accounts, and tell whether an account has any transfer.
   */
  transfers: defineTable({
    userId: v.id("users"),
    fromAccountId: v.id("assets"),
    toAccountId: v.id("assets"),
    amountCents: v.number(),
    date: v.number(),
    concept: v.string(),
  })
    .index("by_user_and_date", ["userId", "date"])
    .index("by_from_account_and_date", ["fromAccountId", "date"])
    .index("by_to_account_and_date", ["toAccountId", "date"]),

  /**
   * User-owned debts that reduce net worth (US3.2).
   * `amountCents` is what is still pending, in positive cents: each payment
   * (`debtPayments`, US3.4) lowers it, and when it reaches 0 the debt is paid off.
   * `dueDate` is a Unix timestamp in milliseconds.
   */
  debts: defineTable({
    userId: v.id("users"),
    concept: v.string(),
    amountCents: v.number(),
    dueDate: v.number(),
    /**
     * When the debt was paid off, in ms («Liquidat el {data}», US3.4). Paid-off
     * debts leave «Actius i deutes» and net worth. Optional: pending debts,
     * including every debt saved before US3.4, have none.
     */
    paidOffAt: v.optional(v.number()),
  })
    .index("by_user", ["userId"])
    .index("by_user_and_dueDate", ["userId", "dueDate"]),

  /**
   * A payment of a debt from one of the user's accounts or cash (US3.4).
   * It lowers the debt's pending amount and the account's balance at the same time.
   * It is not a movement: it does not count in «Estalvi del mes» nor in budgets.
   * `by_debt_and_date` lists a debt's payments by date (the debt's history) and
   * tells whether a debt has any payment.
   */
  debtPayments: defineTable({
    userId: v.id("users"),
    debtId: v.id("debts"),
    /** Asset the money comes from: a bank account or cash (`bankAccount` / `cash`). */
    accountId: v.id("assets"),
    amountCents: v.number(),
    /** Payment date chosen by the user (today by default), in ms; not `_creationTime`. */
    date: v.number(),
  })
    .index("by_debt_and_date", ["debtId", "date"])
    /** Whether an account was used in a debt payment (#255 / removeAsset). */
    .index("by_account", ["accountId"])
    /** Cascade delete when the user removes their account (#255). */
    .index("by_user", ["userId"]),

  /**
   * Monthly spending limit for one expense category, owned by a single user (US3.1).
   * At most one budget per (userId, category): enforced in the mutations using
   * the `by_user_and_category` index, which also serves "all budgets of a user".
   * The limit is always positive cents in `amountCents`.
   */
  budgets: defineTable({
    userId: v.id("users"),
    category: budgetCategoryValidator,
    amountCents: v.number(),
  }).index("by_user_and_category", ["userId", "category"]),

  /**
   * Shared-expense group (US4.1). Who belongs to it lives in `groupMembers`.
   * `name` is trimmed, 1–80 characters. `description` is trimmed, at most 200
   * characters, and is always stored: an empty description is "".
   * `code` is the unique invite code: 6 uppercase characters from A–Z and 2–9
   * without 0, O, 1 or I. Unique because the join mutation looks it up with
   * `by_code` and the create mutation retries until it is free.
   * `closedAt` (US4.4) is when the Admin closed the group, in ms; missing means
   * the group is open. A closed group is read-only: no expenses, settlements
   * or new members, but its history and balances can still be seen.
   */
  groups: defineTable({
    name: v.string(),
    description: v.string(),
    code: v.string(),
    closedAt: v.optional(v.number()),
  }).index("by_code", ["code"]),

  /**
   * Membership of a user in a group (US4.1): one row per (groupId, userId).
   * Only members can see a group. The creator is the "owner"; users who join
   * with the code are "member".
   * `by_group_and_user` checks membership and, by `groupId` alone, lists the
   * members of a group; `by_user` lists the groups of a user.
   */
  groupMembers: defineTable({
    groupId: v.id("groups"),
    userId: v.id("users"),
    role: groupRoleValidator,
  })
    .index("by_group_and_user", ["groupId", "userId"])
    .index("by_user", ["userId"]),

  /**
   * Shared expense of a group (US4.2). Always an expense, so there is no `type`.
   * `concept` is trimmed, 1–80 characters; `amountCents` is a positive integer.
   * `paidBy` is a member of the group, and may or may not be a participant.
   * `shares` holds one entry per participant (at least one) with the cents
   * that participant owes; they always add up to exactly `amountCents`,
   * whatever the `splitMode`. Stored inside the expense so it is written in a
   * single insert and the balances (US4.3) read it without extra queries.
   * The history date is the system field `_creationTime`.
   * `by_group` lists a group's expenses; ordered by `_creationTime`, so
   * `.order("desc")` gives the most recent first.
   */
  groupExpenses: defineTable({
    groupId: v.id("groups"),
    concept: v.string(),
    amountCents: v.number(),
    paidBy: v.id("users"),
    splitMode: splitModeValidator,
    shares: v.array(
      v.object({
        userId: v.id("users"),
        amountCents: v.number(),
      }),
    ),
  }).index("by_group", ["groupId"]),

  /**
   * Settlement (US4.3): a payment from one member to another that settles a
   * suggested transfer of «Per saldar». Expenses are never deleted; the
   * balances add the settlements received and subtract the ones made.
   * `fromUserId` pays `amountCents` (positive integer) to `toUserId`; both are
   * members and different. Any member can record it: `recordedBy` is who did.
   * Not shown in the expense history. The date is `_creationTime`.
   * Balances count a settlement from the moment it is recorded; the account
   * fields and `confirmation` (US4.5) only move account balances.
   * `by_group` reads a group's settlements to compute its balances and the
   * creditor's «Pagaments per confirmar».
   */
  groupSettlements: defineTable({
    groupId: v.id("groups"),
    fromUserId: v.id("users"),
    toUserId: v.id("users"),
    amountCents: v.number(),
    recordedBy: v.id("users"),
    /**
     * Debtor's account the money left (US4.5): an asset of type `bankAccount`
     * or `cash`, lowered by `amountCents` when the settlement is recorded.
     * Missing means «Sense compte», including every settlement recorded by
     * another member and every one saved before US4.5.
     */
    fromAccountId: v.optional(v.id("assets")),
    /**
     * Whether the creditor has confirmed the money arrived (US4.5): "pending"
     * shows in their «Pagaments per confirmar»; "confirmed" no longer does.
     * Missing means the settlement is from before US4.5 and has nothing to
     * confirm.
     */
    confirmation: v.optional(v.union(v.literal("pending"), v.literal("confirmed"))),
    /**
     * Creditor's account the money arrived at, chosen when confirming (US4.5),
     * raised by `amountCents` at that moment. Missing while pending and when
     * the creditor confirms with «Sense compte».
     */
    toAccountId: v.optional(v.id("assets")),
  })
    .index("by_group", ["groupId"])
    /** Whether an account was used as the debtor's «Pagat des de» (#255). */
    .index("by_from_account", ["fromAccountId"])
    /** Whether an account was used as the creditor's «Rebut a» (#255). */
    .index("by_to_account", ["toAccountId"]),
});
