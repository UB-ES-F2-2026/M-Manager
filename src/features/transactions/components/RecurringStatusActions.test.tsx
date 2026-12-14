// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ACTION_MSG } from "../../../../convex/lib/recurringStatus";
import RecurringStatusActions from "./RecurringStatusActions";

// US2.6: pause, resume and finish a recurring payment, clicked like a user.
// Only the Convex mutations are replaced; the hook, the dialog and the texts are the real ones.

const mutations: Record<string, ReturnType<typeof vi.fn>> = {
  "recurring:pause": vi.fn(),
  "recurring:resume": vi.fn(),
  "recurring:finish": vi.fn(),
};
vi.mock("convex/react", () => ({
  useMutation: (reference: FunctionReference<"mutation">) => mutations[getFunctionName(reference)],
}));

const RECURRING_ID = "rule-1" as Id<"recurringTransactions">;

beforeEach(() => {
  for (const mutation of Object.values(mutations)) {
    mutation.mockReset().mockResolvedValue(null);
  }
});

afterEach(cleanup);

function renderActions(status: "active" | "paused") {
  render(<RecurringStatusActions recurringId={RECURRING_ID} concept="Netflix" status={status} />);
}

describe("RecurringStatusActions", () => {
  it("pauses an active recurring payment", async () => {
    const user = userEvent.setup();
    renderActions("active");

    await user.click(screen.getByRole("button", { name: "Pausar" }));

    expect(mutations["recurring:pause"]).toHaveBeenCalledWith({ recurringId: RECURRING_ID });
    expect(screen.queryByRole("button", { name: "Reprendre" })).toBeNull();
  });

  it("resumes a paused recurring payment", async () => {
    const user = userEvent.setup();
    renderActions("paused");

    await user.click(screen.getByRole("button", { name: "Reprendre" }));

    expect(mutations["recurring:resume"]).toHaveBeenCalledWith({ recurringId: RECURRING_ID });
  });

  it("asks for confirmation before finishing and does nothing if cancelled", async () => {
    const user = userEvent.setup();
    renderActions("active");

    await user.click(screen.getByRole("button", { name: "Finalitzar el recurrent" }));
    const dialog = screen.getByRole("alertdialog", { name: "Vols finalitzar aquest recurrent?" });
    expect(dialog.textContent).toContain("Netflix deixarà de generar moviments");
    expect(dialog.textContent).toContain("no es pot desfer");

    await user.click(within(dialog).getByRole("button", { name: "Cancel·lar" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mutations["recurring:finish"]).not.toHaveBeenCalled();
  });

  it("finishes the recurring payment once confirmed", async () => {
    const user = userEvent.setup();
    renderActions("paused");

    await user.click(screen.getByRole("button", { name: "Finalitzar el recurrent" }));
    const dialog = screen.getByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Finalitzar" }));

    expect(mutations["recurring:finish"]).toHaveBeenCalledWith({ recurringId: RECURRING_ID });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("keeps the dialog open with the error when finishing fails", async () => {
    const user = userEvent.setup();
    mutations["recurring:finish"].mockRejectedValue(
      new ConvexError({ code: "INVALID_ACTION", message: ACTION_MSG }),
    );
    renderActions("active");

    await user.click(screen.getByRole("button", { name: "Finalitzar el recurrent" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finalitzar" }),
    );

    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByRole("alert").textContent).toBe(ACTION_MSG);
  });
});
