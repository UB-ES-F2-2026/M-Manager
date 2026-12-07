import type { GroupExitAction } from "./hooks/useGroupExit";

/** Why the button is disabled. Same texts as the backend errors (US4.4). */
export const EXIT_BLOCKED_REASONS = {
  close: "Encara hi ha deutes pendents. Salda'ls abans de tancar el grup.",
  leave: "Encara tens un saldo pendent en aquest grup. Salda'l abans de sortir-ne.",
} as const;

type MemberBalance = { userId: string; balanceCents: number };

/**
 * Whether «Tancar el grup» / «Sortir del grup» is enabled and, if not, why (US4.4).
 * Closing needs every member «En pau»; leaving only needs the user to be.
 * While the data loads the button is disabled without a reason.
 */
export function groupExitStatus(
  action: GroupExitAction,
  balances: MemberBalance[] | undefined,
  myUserId: string | undefined,
): { disabled: boolean; reason: string | null } {
  if (balances === undefined || myUserId === undefined) {
    return { disabled: true, reason: null };
  }
  const relevant =
    action === "close" ? balances : balances.filter((balance) => balance.userId === myUserId);
  const hasPending = relevant.some((balance) => balance.balanceCents !== 0);
  return { disabled: hasPending, reason: hasPending ? EXIT_BLOCKED_REASONS[action] : null };
}
