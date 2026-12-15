import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { isAccountDeletedState } from "../accountDeletedNotice";
import {
  attemptDeleteAccount,
  DELETE_ACCOUNT_ERROR_ALERT,
  PENDING_DEBTS_TITLE,
} from "./useDeleteAccount";
import { LOGIN_ERROR_ALERT } from "./useLoginForm";
import { REQUIRED_FIELD_MESSAGE } from "./useRegisterForm";

const PENDING_MESSAGE = "Abans d'eliminar el compte, salda els deutes de: Pis, Viatge a Roma";

describe("attemptDeleteAccount", () => {
  it("sends the password and returns null when the account is deleted", async () => {
    const deleteAccount = vi.fn().mockResolvedValue(null);

    await expect(attemptDeleteAccount(deleteAccount, "Secret123!")).resolves.toBeNull();
    expect(deleteAccount).toHaveBeenCalledWith({ password: "Secret123!" });
  });

  it("asks for the password without calling the backend", async () => {
    const deleteAccount = vi.fn();

    await expect(attemptDeleteAccount(deleteAccount, "")).resolves.toEqual({
      password: REQUIRED_FIELD_MESSAGE,
    });
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("shows the same generic error as the login with a wrong password", async () => {
    const deleteAccount = vi
      .fn()
      .mockRejectedValue(new ConvexError({ code: "INVALID_CREDENTIALS", message: "x" }));

    await expect(attemptDeleteAccount(deleteAccount, "wrong")).resolves.toEqual({
      alert: LOGIN_ERROR_ALERT,
    });
  });

  it("shows the backend message naming the groups with pending debts", async () => {
    const deleteAccount = vi
      .fn()
      .mockRejectedValue(new ConvexError({ code: "PENDING_DEBTS", message: PENDING_MESSAGE }));

    await expect(attemptDeleteAccount(deleteAccount, "Secret123!")).resolves.toEqual({
      alert: { title: PENDING_DEBTS_TITLE, description: PENDING_MESSAGE },
    });
  });

  it("shows a generic error for anything else", async () => {
    const deleteAccount = vi.fn().mockRejectedValue(new Error("network"));

    await expect(attemptDeleteAccount(deleteAccount, "Secret123!")).resolves.toEqual({
      alert: DELETE_ACCOUNT_ERROR_ALERT,
    });
  });
});

describe("isAccountDeletedState", () => {
  it("is true only for the state left after deleting the account", () => {
    expect(isAccountDeletedState({ accountDeleted: true })).toBe(true);
    expect(isAccountDeletedState({ from: "/account" })).toBe(false);
    expect(isAccountDeletedState(null)).toBe(false);
  });
});
