// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PENDING_BALANCE_MESSAGE, PENDING_DEBTS_MESSAGE } from "../../../../convex/groups";
import { GROUP_EXIT_ERROR_MESSAGES } from "../hooks/useGroupExit";
import GroupExitButton from "./GroupExitButton";

// US4.4: only the Convex mutations are replaced; the hook and the dialog are the real ones.

const closeGroup = vi.fn();
const leaveGroup = vi.fn();
vi.mock("convex/react", () => ({
  useMutation: (mutation: FunctionReference<"mutation">) =>
    getFunctionName(mutation) === "groups:close" ? closeGroup : leaveGroup,
}));

const CASES = [
  { action: "close", button: "Tancar el grup", confirm: "Tancar", run: closeGroup, other: leaveGroup, pending: PENDING_DEBTS_MESSAGE },
  { action: "leave", button: "Sortir del grup", confirm: "Sortir", run: leaveGroup, other: closeGroup, pending: PENDING_BALANCE_MESSAGE },
] as const;

beforeEach(() => {
  closeGroup.mockReset().mockResolvedValue(null);
  leaveGroup.mockReset().mockResolvedValue(null);
});

afterEach(cleanup);

describe.each(CASES)("GroupExitButton · $button", ({ action, button, confirm, run, other, pending }) => {
  async function openDialog() {
    const user = userEvent.setup();
    const onDone = vi.fn();
    render(
      <GroupExitButton groupId="group-1" action={action} disabled={false} reason={null} onDone={onDone} />,
    );
    await user.click(screen.getByRole("button", { name: button }));
    return { user, onDone, dialog: screen.getByRole("alertdialog") };
  }

  it("does nothing until the user confirms, and can be cancelled", async () => {
    const { user, onDone, dialog } = await openDialog();
    expect(run).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Cancel·lar" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(run).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("calls only its own mutation and then onDone", async () => {
    const { user, onDone, dialog } = await openDialog();
    await user.click(within(dialog).getByRole("button", { name: confirm }));

    expect(run).toHaveBeenCalledExactlyOnceWith({ groupId: "group-1" });
    expect(other).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("is disabled and shows the reason when there is money pending", () => {
    render(
      <GroupExitButton groupId="group-1" action={action} disabled reason={pending} onDone={vi.fn()} />,
    );

    expect((screen.getByRole("button", { name: button }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(pending)).toBeTruthy();
  });

  it("keeps the dialog open with the reason when a debt appears meanwhile", async () => {
    run.mockRejectedValue(new ConvexError({ code: "PENDING_DEBTS", message: pending }));
    const { user, onDone, dialog } = await openDialog();
    await user.click(within(dialog).getByRole("button", { name: confirm }));

    expect(within(dialog).getByRole("alert").textContent).toBe(pending);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("shows a generic message when the request fails for another reason", async () => {
    run.mockRejectedValue(new Error("Network error"));
    const { user, dialog } = await openDialog();
    await user.click(within(dialog).getByRole("button", { name: confirm }));

    expect(within(dialog).getByRole("alert").textContent).toBe(GROUP_EXIT_ERROR_MESSAGES[action]);
  });
});
