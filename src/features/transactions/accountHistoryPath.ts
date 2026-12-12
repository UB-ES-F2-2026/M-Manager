/** Search parameter of the history that sets the «Compte» filter (US3.5). */
export const HISTORY_ACCOUNT_PARAM = "account";

/**
 * URL of the history already filtered by one account (US3.5), for «Veure'n
 * els moviments». Must match the `/transactions` route in App.tsx.
 */
export function accountHistoryPath(accountId: string): string {
  return `/transactions?${HISTORY_ACCOUNT_PARAM}=${encodeURIComponent(accountId)}`;
}
