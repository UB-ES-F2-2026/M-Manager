import {
  getAuthUserId,
  modifyAccountCredentials,
  retrieveAccount,
} from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id, TableNames } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
} from "./_generated/server";
import { isAuthCredentialFailure, PASSWORD_PROVIDER } from "./auth";
import { openGroupsWithPendingBalance, removeUserFromAllGroups } from "./groups";
import { requireAuthUserId } from "./lib/auth";
import {
  assertValidName,
  assertValidPassword,
  throwInvalidCredentials,
} from "./lib/validation";

/** Returns the signed-in user's public profile, or null if logged out. */
export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return null;
    }

    const user = await ctx.db.get(userId);
    if (user === null) {
      return null;
    }

    return {
      _id: user._id,
      name: user.name ?? "",
      email: user.email ?? "",
    };
  },
});

/**
 * Changes the signed-in user's name (US1.3), with the same rules as sign-up:
 * trimmed, 1–20 characters. The greeting on the home screen and the name in
 * every group read `users.name`, so they update without reloading.
 * The email cannot change: it identifies the account when signing in.
 */
export const updateName = mutation({
  args: { name: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const userId = await requireAuthUserId(ctx);
    const name = assertValidName(args.name);
    await ctx.db.patch(userId, { name });
    return null;
  },
});

/** Email of a user, which is the id of their password account. */
export const getAccountEmail = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<string | null> => {
    const user = await ctx.db.get(args.userId);
    return user?.email ?? null;
  },
});

/**
 * Checks the user's password and returns their email (the password account
 * id). A wrong password gives the same generic error as signing in.
 */
async function verifyPassword(
  ctx: ActionCtx,
  userId: Id<"users">,
  password: string,
): Promise<string> {
  const email = await ctx.runQuery(internal.users.getAccountEmail, { userId });
  if (email === null) {
    return throwInvalidCredentials();
  }
  try {
    const { user } = await retrieveAccount(ctx, {
      provider: PASSWORD_PROVIDER,
      account: { id: email, secret: password },
    });
    if (user._id !== userId) {
      throwInvalidCredentials();
    }
  } catch (error) {
    if (isAuthCredentialFailure(error)) {
      throwInvalidCredentials();
    }
    throw error;
  }
  return email;
}

/**
 * Changes the signed-in user's password (US1.3). An action, because Convex
 * Auth checks and stores the password hash only from actions.
 * - The new password follows the sign-up rules (INVALID_PASSWORD).
 * - A wrong current password gives the same generic error as signing in
 *   (INVALID_CREDENTIALS), and nothing changes.
 * The current session stays open; from now on only the new password works.
 */
export const changePassword = action({
  args: { currentPassword: v.string(), newPassword: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const userId = await requireAuthUserId(ctx);
    assertValidPassword(args.newPassword);
    const email = await verifyPassword(ctx, userId, args.currentPassword);

    await modifyAccountCredentials(ctx, {
      provider: PASSWORD_PROVIDER,
      account: { id: email, secret: args.newPassword },
    });
    return null;
  },
});

/** «Abans d'eliminar el compte, salda els deutes de: Viatge a Roma» (US1.3). */
export function pendingDebtsBeforeDeleteMessage(groupNames: string[]): string {
  return `Abans d'eliminar el compte, salda els deutes de: ${groupNames.join(", ")}`;
}

/**
 * «Eliminar el compte» (US1.3). An action, because the password is checked
 * like when signing in (INVALID_CREDENTIALS if it is wrong, and nothing is
 * deleted). Then `deleteAccountData` deletes everything in one transaction.
 * The sessions are deleted too, so the client must sign out afterwards.
 */
export const deleteAccount = action({
  args: { password: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const userId = await requireAuthUserId(ctx);
    await verifyPassword(ctx, userId, args.password);
    const { pendingGroups } = await ctx.runMutation(internal.users.deleteAccountData, {
      userId,
    });
    if (pendingGroups.length > 0) {
      throw new ConvexError({
        code: "PENDING_DEBTS",
        message: pendingDebtsBeforeDeleteMessage(pendingGroups),
      });
    }
    return null;
  },
});

/**
 * Deletes a user and all their data (US1.3), all or nothing:
 * - Deletes nothing while their balance is not 0 in any open group, and
 *   returns those groups' names for the PENDING_DEBTS error. It returns them
 *   instead of throwing so the action can throw a plain ConvexError.
 * - Deletes their movements, recurring payments, assets and accounts, debts
 *   and budgets.
 * - Leaves every group (see `removeUserFromAllGroups`); group expenses are
 *   kept and show «Compte eliminat».
 * - Deletes the user, their password account and their sessions, so the
 *   email can sign up again.
 */
export const deleteAccountData = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<{ pendingGroups: string[] }> => {
    const { userId } = args;
    const pendingGroups = await openGroupsWithPendingBalance(ctx, userId);
    if (pendingGroups.length > 0) {
      return { pendingGroups };
    }

    await deleteAll(
      ctx,
      await ctx.db
        .query("transactions")
        .withIndex("by_user_and_date", (q) => q.eq("userId", userId))
        .collect(),
    );
    await deleteAll(
      ctx,
      await ctx.db
        .query("transfers")
        .withIndex("by_user_and_date", (q) => q.eq("userId", userId))
        .collect(),
    );
    await deleteAll(
      ctx,
      await ctx.db
        .query("debtPayments")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect(),
    );
    await deleteAll(
      ctx,
      await ctx.db
        .query("recurringTransactions")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect(),
    );
    await deleteAll(
      ctx,
      await ctx.db
        .query("assets")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect(),
    );
    await deleteAll(
      ctx,
      await ctx.db
        .query("debts")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect(),
    );
    await deleteAll(
      ctx,
      await ctx.db
        .query("budgets")
        .withIndex("by_user_and_category", (q) => q.eq("userId", userId))
        .collect(),
    );

    await removeUserFromAllGroups(ctx, userId);
    await deleteAuthData(ctx, userId);
    await ctx.db.delete(userId);
    return { pendingGroups: [] };
  },
});

async function deleteAll(
  ctx: MutationCtx,
  rows: { _id: Id<TableNames> }[],
): Promise<void> {
  for (const row of rows) {
    await ctx.db.delete(row._id);
  }
}

/** Password accounts (with their codes and rate limits) and sessions (with their tokens). */
async function deleteAuthData(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const accounts = await ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
    .collect();
  for (const account of accounts) {
    await deleteAll(
      ctx,
      await ctx.db
        .query("authVerificationCodes")
        .withIndex("accountId", (q) => q.eq("accountId", account._id))
        .collect(),
    );
    await deleteAll(
      ctx,
      await ctx.db
        .query("authRateLimits")
        .withIndex("identifier", (q) => q.eq("identifier", account._id))
        .collect(),
    );
    await ctx.db.delete(account._id);
  }

  const sessions = await ctx.db
    .query("authSessions")
    .withIndex("userId", (q) => q.eq("userId", userId))
    .collect();
  for (const session of sessions) {
    await deleteAll(
      ctx,
      await ctx.db
        .query("authRefreshTokens")
        .withIndex("sessionId", (q) => q.eq("sessionId", session._id))
        .collect(),
    );
    await ctx.db.delete(session._id);
  }
}
