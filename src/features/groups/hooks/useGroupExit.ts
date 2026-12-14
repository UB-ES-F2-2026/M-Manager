import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";

/** The Admin closes the group; any other member leaves it (US4.4). */
export type GroupExitAction = "close" | "leave";

export const GROUP_EXIT_ERROR_MESSAGES = {
  close: "No s'ha pogut tancar el grup. Torna-ho a provar.",
  leave: "No s'ha pogut sortir del grup. Torna-ho a provar.",
} as const;

/** Backend errors whose message is already meant for the user. */
const USER_FACING_CODES = ["NOT_FOUND", "NOT_ALLOWED", "PENDING_DEBTS", "GROUP_CLOSED"];

export type GroupExitMutation = (args: { groupId: string }) => Promise<unknown>;

function isUserFacingError(
  error: unknown,
): error is ConvexError<{ code: string; message: string }> {
  return (
    error instanceof ConvexError &&
    typeof error.data === "object" &&
    error.data !== null &&
    USER_FACING_CODES.includes(error.data.code) &&
    typeof error.data.message === "string"
  );
}

/** Closes or leaves the group. Returns null on success or the message to show. */
export async function attemptGroupExit(
  exitGroup: GroupExitMutation,
  action: GroupExitAction,
  groupId: string,
): Promise<string | null> {
  try {
    await exitGroup({ groupId });
    return null;
  } catch (error) {
    if (isUserFacingError(error)) {
      return error.data.message;
    }
    return GROUP_EXIT_ERROR_MESSAGES[action];
  }
}

/** Confirmation state and action of «Tancar el grup» / «Sortir del grup» (US4.4). */
export function useGroupExit(groupId: string, action: GroupExitAction, onDone: () => void) {
  const closeGroup = useMutation(api.groups.close);
  const leaveGroup = useMutation(api.groups.leave);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function requestExit() {
    setError(null);
    setIsConfirming(true);
  }

  function cancelExit() {
    setIsConfirming(false);
  }

  async function confirmExit() {
    setIsExiting(true);
    setError(null);
    const exitGroup = action === "close" ? closeGroup : leaveGroup;
    const message = await attemptGroupExit(exitGroup, action, groupId);
    setIsExiting(false);
    if (message === null) {
      setIsConfirming(false);
      onDone();
      return;
    }
    setError(message);
  }

  return { isConfirming, isExiting, error, requestExit, cancelExit, confirmExit };
}
