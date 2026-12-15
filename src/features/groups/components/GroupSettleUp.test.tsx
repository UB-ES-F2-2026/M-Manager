// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { GROUP_NOT_FOUND_MESSAGE, TRANSFER_NOT_PENDING_MESSAGE } from "../../../../convex/groups";
import { formatMoney } from "../../../lib/money";
import { SETTLE_DEBT_ERROR_MESSAGE } from "../hooks/useSettleDebt";
import GroupSettleUp from "./GroupSettleUp";

// US4.3 · AC3: the «Per saldar» list and the «Saldar deute» dialog, clicked like a user.
// US4.5 · AC1, AC3 and AC4: the debtor also chooses «Pagat des de».
// Only Convex is replaced: the mutation, `users.currentUser` and `netWorth.list`.

const settleDebt = vi.fn();
let currentUser: { _id: Id<"users"> } | undefined;
let assets: Doc<"assets">[] | undefined;
vi.mock("convex/react", () => ({
  useMutation: () => settleDebt,
  useQuery: (query: FunctionReference<"query">) => {
    if (getFunctionName(query) === "users:currentUser") {
      return currentUser;
    }
    return assets && { assets, debts: [] };
  },
}));

const ANNA = "user-anna" as Id<"users">;
const PAU = "user-pau" as Id<"users">;
const MARC = "user-marc" as Id<"users">;

const SUMMARY = {
  balances: [],
  transfers: [
    { fromUserId: ANNA, toUserId: PAU, amountCents: 2550, fromName: "Anna", toName: "Pau" },
    { fromUserId: MARC, toUserId: PAU, amountCents: 1000, fromName: "Marc", toName: "Pau" },
  ],
};

const PAYROLL = "asset-payroll" as Id<"assets">;
const CASH = "asset-cash" as Id<"assets">;

function asset(id: Id<"assets">, name: string, type: Doc<"assets">["type"]): Doc<"assets"> {
  return { _id: id, _creationTime: 0, userId: ANNA, name, type, amountCents: 10000 };
}

/** Normalises the non-breaking spaces that `Intl` puts in currency amounts. */
function text(element: HTMLElement): string {
  return (element.textContent ?? "").replace(/\s/g, " ");
}

/** A promise the test resolves or rejects by hand, to see the «loading» state. */
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function openDialogFor(user: ReturnType<typeof userEvent.setup>, cardIndex: number) {
  const card = screen.getAllByRole("listitem")[cardIndex];
  await user.click(within(card).getByRole("button", { name: "Saldar deute" }));
  return screen.getByRole("alertdialog", { name: "Saldar deute" });
}

beforeEach(() => {
  settleDebt.mockReset();
  // Pau is the creditor of both payments, so by default nobody asks «Pagat des de».
  currentUser = { _id: PAU };
  assets = [
    asset(PAYROLL, "Compte nòmina", "bankAccount"),
    asset("asset-car" as Id<"assets">, "Cotxe", "vehicle"),
    asset(CASH, "Efectiu", "cash"),
  ];
});

afterEach(cleanup);

describe("GroupSettleUp · list", () => {
  it("shows «Carregant…» while the balances load", () => {
    render(<GroupSettleUp groupId="group-1" summary={undefined} />);

    expect(screen.getByText("Carregant…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Saldar deute" })).toBeNull();
  });

  it("says there is nothing to settle when every member is even", () => {
    render(<GroupSettleUp groupId="group-1" summary={{ balances: [], transfers: [] }} />);

    expect(screen.getByText("No hi ha deutes pendents.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Saldar deute" })).toBeNull();
  });

  it("shows one card per suggested payment with «X paga a Y», the amount and a button", () => {
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const cards = screen.getAllByRole("listitem");
    expect(cards.map(text)).toEqual([
      "Anna paga a Pau25,50 €Saldar deute",
      "Marc paga a Pau10,00 €Saldar deute",
    ]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("GroupSettleUp · «Saldar deute» dialog", () => {
  it("asks for confirmation before recording anything", async () => {
    const user = userEvent.setup();
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);

    expect(text(dialog)).toContain(
      "Es registrarà que Anna ha pagat 25,50 € a Pau. Aquesta acció no es pot desfer.",
    );
    expect(within(dialog).getByRole("button", { name: "Cancel·lar" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Confirmar pagament" })).toBeTruthy();
    expect(settleDebt).not.toHaveBeenCalled();
  });

  it("closes without recording when the user cancels", async () => {
    const user = userEvent.setup();
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);
    await user.click(within(dialog).getByRole("button", { name: "Cancel·lar" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(settleDebt).not.toHaveBeenCalled();
  });

  it("records the payment of the chosen card and closes the dialog", async () => {
    const user = userEvent.setup();
    settleDebt.mockResolvedValue("settlement-1");
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 1);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar pagament" }));

    expect(settleDebt).toHaveBeenCalledTimes(1);
    expect(settleDebt).toHaveBeenCalledWith({
      groupId: "group-1",
      fromUserId: MARC,
      toUserId: PAU,
      amountCents: 1000,
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("disables both buttons while recording, so the payment cannot be sent twice", async () => {
    const user = userEvent.setup();
    const pending = deferred();
    settleDebt.mockReturnValue(pending.promise);
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);
    const confirm = within(dialog).getByRole("button", { name: "Confirmar pagament" });
    await user.click(confirm);

    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(confirm.getAttribute("aria-busy")).toBe("true");
    expect((within(dialog).getByRole("button", { name: "Cancel·lar" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(confirm);
    expect(settleDebt).toHaveBeenCalledTimes(1);

    pending.resolve("settlement-1");
    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it.each([
    ["the debt was already settled by someone else", "TRANSFER_NOT_PENDING", TRANSFER_NOT_PENDING_MESSAGE],
    ["the user left the group", "NOT_FOUND", GROUP_NOT_FOUND_MESSAGE],
  ])("keeps the dialog open with the backend message when %s", async (_case, code, message) => {
    const user = userEvent.setup();
    settleDebt.mockRejectedValue(new ConvexError({ code, message }));
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar pagament" }));

    expect(within(dialog).getByRole("alert").textContent).toBe(message);
    expect(
      (within(dialog).getByRole("button", { name: "Confirmar pagament" }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("shows a generic message when the request fails for another reason", async () => {
    const user = userEvent.setup();
    settleDebt.mockRejectedValue(new Error("Network error"));
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar pagament" }));

    expect(within(dialog).getByRole("alert").textContent).toBe(SETTLE_DEBT_ERROR_MESSAGE);
  });

  it("forgets the previous error when another card is opened", async () => {
    const user = userEvent.setup();
    settleDebt.mockRejectedValueOnce(new Error("Network error"));
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    let dialog = await openDialogFor(user, 0);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar pagament" }));
    await user.click(within(dialog).getByRole("button", { name: "Cancel·lar" }));
    dialog = await openDialogFor(user, 1);

    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(text(dialog)).toContain("Es registrarà que Marc ha pagat 10,00 € a Pau.");
  });

  it("links the dialog title and description for screen readers", async () => {
    const user = userEvent.setup();
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);

    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const description = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    expect(description?.textContent).toContain("Aquesta acció no es pot desfer.");
  });
});

describe("GroupSettleUp · «Pagat des de» (US4.5)", () => {
  const paidFrom = (dialog: HTMLElement) =>
    within(dialog).queryByRole("combobox", { name: "Pagat des de" }) as HTMLSelectElement | null;
  const confirm = (dialog: HTMLElement) =>
    within(dialog).getByRole("button", { name: "Confirmar pagament" });

  it("AC1: the debtor sees their bank accounts and cash, then «Sense compte»", async () => {
    const user = userEvent.setup();
    currentUser = { _id: ANNA };
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const select = paidFrom(await openDialogFor(user, 0));

    expect([...(select?.options ?? [])].map((option) => option.text)).toEqual([
      `Compte nòmina · ${formatMoney(10000)}`,
      `Efectiu · ${formatMoney(10000)}`,
      "Sense compte",
    ]);
    expect(select?.value).toBe(PAYROLL);
  });

  it("AC1: pays from the chosen account", async () => {
    const user = userEvent.setup();
    currentUser = { _id: ANNA };
    settleDebt.mockResolvedValue("settlement-1");
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);
    await user.selectOptions(paidFrom(dialog)!, CASH);
    await user.click(confirm(dialog));

    expect(settleDebt).toHaveBeenCalledWith({
      groupId: "group-1",
      fromUserId: ANNA,
      toUserId: PAU,
      amountCents: 2550,
      fromAccountId: CASH,
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("AC4: «Sense compte» records the payment without an account", async () => {
    const user = userEvent.setup();
    currentUser = { _id: ANNA };
    settleDebt.mockResolvedValue("settlement-1");
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);
    await user.selectOptions(paidFrom(dialog)!, "Sense compte");
    await user.click(confirm(dialog));

    expect(settleDebt.mock.calls[0][0]).not.toHaveProperty("fromAccountId");
  });

  it("starts at «Sense compte» when the debtor has no accounts", async () => {
    const user = userEvent.setup();
    currentUser = { _id: ANNA };
    assets = [];
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const select = paidFrom(await openDialogFor(user, 0));

    expect(select?.selectedOptions[0].text).toBe("Sense compte");
  });

  it.each([
    ["the creditor", PAU],
    ["the debtor of another payment", MARC],
  ])("AC3: %s does not see the field and sends no account", async (_who, userId) => {
    const user = userEvent.setup();
    currentUser = { _id: userId };
    settleDebt.mockResolvedValue("settlement-1");
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);
    expect(paidFrom(dialog)).toBeNull();
    await user.click(confirm(dialog));

    expect(settleDebt.mock.calls[0][0]).not.toHaveProperty("fromAccountId");
  });

  it("AC1: shows the balance error and clears it when another account is chosen", async () => {
    const user = userEvent.setup();
    currentUser = { _id: ANNA };
    settleDebt.mockRejectedValue(
      new ConvexError({
        code: "INSUFFICIENT_BALANCE",
        message: "No hi ha prou saldo al compte.",
        accountName: "Compte nòmina",
        balanceCents: 2000,
      }),
    );
    render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);

    const dialog = await openDialogFor(user, 0);
    await user.click(confirm(dialog));
    expect(text(within(dialog).getByRole("alert"))).toBe(
      "No hi ha prou saldo a Compte nòmina (20,00 €).",
    );

    await user.selectOptions(paidFrom(dialog)!, CASH);
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });

  it("waits for the user and their accounts before letting anyone settle", () => {
    const button = () =>
      screen.getAllByRole("button", { name: "Saldar deute" })[0] as HTMLButtonElement;
    currentUser = undefined;
    const { rerender } = render(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);
    expect(button().disabled).toBe(true);

    currentUser = { _id: ANNA };
    assets = undefined;
    rerender(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);
    expect(button().disabled).toBe(true);

    assets = [];
    rerender(<GroupSettleUp groupId="group-1" summary={SUMMARY} />);
    expect(button().disabled).toBe(false);
  });
});
