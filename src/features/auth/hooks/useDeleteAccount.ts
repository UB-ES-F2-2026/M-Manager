import { useAuthActions } from "@convex-dev/auth/react";
import { useAction } from "convex/react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { AccountDeletedState } from "../accountDeletedNotice";
import { getCodedError } from "../accountErrors";
import { signingOutState } from "../redirectAfterAuth";
import { LOGIN_ERROR_ALERT } from "./useLoginForm";
import { REQUIRED_FIELD_MESSAGE, type FormAlertMessage } from "./useRegisterForm";

export const DELETE_ACCOUNT_ERROR_ALERT: FormAlertMessage = {
  title: "No s'ha pogut eliminar el compte",
  description: "Torna-ho a provar d'aquí a una estona.",
};

/** Title of the alert when the user still has debts in open groups. */
export const PENDING_DEBTS_TITLE = "Encara tens deutes pendents";

export type DeleteAccountErrors = { password?: string; alert?: FormAlertMessage };

export type DeleteAccountAction = (args: { password: string }) => Promise<unknown>;

/**
 * Calls `users.deleteAccount`. Returns null when the account was deleted, or
 * what the dialog shows:
 * - INVALID_CREDENTIALS: the same generic error as the login screen.
 * - PENDING_DEBTS: the backend message, which names the groups
 *   («Abans d'eliminar el compte, salda els deutes de: Viatge a Roma»).
 * - Anything else: a generic error.
 */
export async function attemptDeleteAccount(
  deleteAccount: DeleteAccountAction,
  password: string,
): Promise<DeleteAccountErrors | null> {
  if (password === "") {
    return { password: REQUIRED_FIELD_MESSAGE };
  }
  try {
    await deleteAccount({ password });
    return null;
  } catch (error) {
    const coded = getCodedError(error);
    if (coded?.code === "INVALID_CREDENTIALS") {
      return { alert: LOGIN_ERROR_ALERT };
    }
    if (coded?.code === "PENDING_DEBTS") {
      return { alert: { title: PENDING_DEBTS_TITLE, description: coded.message } };
    }
    return { alert: DELETE_ACCOUNT_ERROR_ALERT };
  }
}

/**
 * «Eliminar el compte» of the «Zona de perill» (US1.3): the confirmation
 * dialog with the password. Once deleted, it signs out and goes to /login with
 * «El teu compte s'ha eliminat.». The backend has already deleted the
 * sessions, so a failing sign-out does not matter: the local one is cleared.
 */
export function useDeleteAccount() {
  const deleteAccount = useAction(api.users.deleteAccount);
  const { signOut } = useAuthActions();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [password, setPasswordValue] = useState("");
  const [errors, setErrors] = useState<DeleteAccountErrors>({});
  const [isDeleting, setIsDeleting] = useState(false);

  function open() {
    setPasswordValue("");
    setErrors({});
    setIsOpen(true);
  }

  function cancel() {
    setIsOpen(false);
  }

  function setPassword(value: string) {
    setPasswordValue(value);
    setErrors({});
  }

  async function confirm() {
    setIsDeleting(true);
    setErrors({});
    const result = await attemptDeleteAccount(deleteAccount, password);
    if (result !== null) {
      setErrors(result);
      setIsDeleting(false);
      return;
    }
    const state: AccountDeletedState = { accountDeleted: true };
    // RequireSession also goes to /login when the session closes: it must keep the notice.
    navigate(".", { replace: true, state: signingOutState(state) });
    try {
      await signOut();
    } catch {
      // The sessions no longer exist on the server.
    }
    navigate("/login", { replace: true, state });
  }

  return { isOpen, password, errors, isDeleting, open, cancel, setPassword, confirm };
}
