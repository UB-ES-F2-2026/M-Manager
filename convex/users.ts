import {
  getAuthUserId,
  modifyAccountCredentials,
  retrieveAccount,
} from "@convex-dev/auth/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalQuery, mutation, query } from "./_generated/server";
import { isAuthCredentialFailure, PASSWORD_PROVIDER } from "./auth";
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

    const email = await ctx.runQuery(internal.users.getAccountEmail, { userId });
    if (email === null) {
      return throwInvalidCredentials();
    }

    try {
      const { user } = await retrieveAccount(ctx, {
        provider: PASSWORD_PROVIDER,
        account: { id: email, secret: args.currentPassword },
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

    await modifyAccountCredentials(ctx, {
      provider: PASSWORD_PROVIDER,
      account: { id: email, secret: args.newPassword },
    });
    return null;
  },
});
