/** Notice on the login screen after deleting the account (US1.3). */
export const ACCOUNT_DELETED_NOTICE = "El teu compte s'ha eliminat.";

/** Router state that «Eliminar el compte» leaves when it sends the user to /login. */
export type AccountDeletedState = { accountDeleted: true };

export function isAccountDeletedState(state: unknown): state is AccountDeletedState {
  return (
    typeof state === "object" &&
    state !== null &&
    "accountDeleted" in state &&
    state.accountDeleted === true
  );
}
