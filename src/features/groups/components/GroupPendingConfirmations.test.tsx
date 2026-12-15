// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { SETTLEMENT_NOT_PENDING_MESSAGE } from "../../../../convex/groups";
import { formatMoney } from "../../../lib/money";
import { CONFIRM_RECEIPT_ERROR_MESSAGE } from "../hooks/useConfirmReceipt";
import GroupPendingConfirmations from "./GroupPendingConfirmations";

// US4.5 · AC2: «Pagaments per confirmar» and the «Confirmar recepció» dialog,
// clicked like a user. Only Convex is replaced: the mutation and `netWorth.list`.

const confirmSettlement = vi.fn();
let assets: Doc<"assets">[] = [];
vi.mock("convex/react", () => ({
  useMutation: () => confirmSettlement,
  useQuery: () => ({ assets, debts: [] }),
}));

const FROM_BERT = "settlement-bert" as Id<"groupSettlements">;
const FROM_CARLA = "settlement-carla" as Id<"groupSettlements">;
const PAYMENTS = [
  { _id: FROM_BERT, fromName: "Bert", amountCents: 3000 },
  { _id: FROM_CARLA, fromName: "Carla", amountCents: 1250 },
];

function asset(
  id: string,
  name: string,
  type: Doc<"assets">["type"],
): Doc<"assets"> {
  return {
    _id: id as Id<"assets">,
    _creationTime: 0,
    userId: "user-ana" as Id<"users">,
    name,
    type,
    amountCents: 10000,
  };
}

/** Normalises the non-breaking spaces that `Intl` puts in currency amounts. */
function text(element: HTMLElement): string {
  return (element.textContent ?? "").replace(/\s/g, " ");
}

async function openDialogFor(
  user: ReturnType<typeof userEvent.setup>,
  cardIndex: number,
) {
  const card = screen.getAllByRole("listitem")[cardIndex];
  await user.click(
    within(card).getByRole("button", { name: "Confirmar recepció" }),
  );
  return screen.getByRole("alertdialog", { name: "Confirmar recepció" });
}

beforeEach(() => {
  confirmSettlement.mockReset();
  assets = [
    asset("asset-payroll", "Compte nòmina", "bankAccount"),
    asset("asset-car", "Cotxe", "vehicle"),
    asset("asset-cash", "Efectiu", "cash"),
  ];
});

afterEach(cleanup);

describe("GroupPendingConfirmations · list", () => {
  it("is hidden while loading, outside the group and with nothing to confirm", () => {
    for (const payments of [undefined, null, []]) {
      const { container } = render(
        <GroupPendingConfirmations payments={payments} />,
      );
      expect(container.innerHTML).toBe("");
      cleanup();
    }
  });

  it("AC2: shows «{deutor} t'ha pagat {import}» with «Confirmar recepció»", () => {
    render(<GroupPendingConfirmations payments={PAYMENTS} />);

    screen.getByRole("heading", { name: "Pagaments per confirmar" });
    const cards = screen.getAllByRole("listitem");
    expect(cards.map(text)).toEqual([
      expect.stringContaining("Bert t'ha pagat 30,00 €"),
      expect.stringContaining("Carla t'ha pagat 12,50 €"),
    ]);
    for (const card of cards) {
      expect(
        (
          within(card).getByRole("button", {
            name: "Confirmar recepció",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    }
  });
});

describe("GroupPendingConfirmations · «Confirmar recepció»", () => {
  it("offers only the user's accounts plus «Sense compte», starting at the first one", async () => {
    const user = userEvent.setup();
    render(<GroupPendingConfirmations payments={PAYMENTS} />);

    const dialog = await openDialogFor(user, 0);

    expect(text(dialog)).toContain(
      "t'han arribat els 30,00 € que t'ha pagat Bert",
    );
    const select = within(dialog).getByRole("combobox", { name: "Rebut a" });
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      `Compte nòmina · ${formatMoney(10000)}`,
      `Efectiu · ${formatMoney(10000)}`,
      "Sense compte",
    ]);
    expect((select as HTMLSelectElement).value).toBe("asset-payroll");
  });

  it("AC2: confirms into the chosen account and closes the dialog", async () => {
    const user = userEvent.setup();
    confirmSettlement.mockResolvedValue(null);
    render(<GroupPendingConfirmations payments={PAYMENTS} />);

    const dialog = await openDialogFor(user, 1);
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Rebut a" }),
      "asset-cash",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar recepció" }),
    );

    expect(confirmSettlement).toHaveBeenCalledWith({
      settlementId: FROM_CARLA,
      accountId: "asset-cash",
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("confirms with «Sense compte» without sending an account", async () => {
    const user = userEvent.setup();
    confirmSettlement.mockResolvedValue(null);
    render(<GroupPendingConfirmations payments={PAYMENTS} />);

    const dialog = await openDialogFor(user, 0);
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Rebut a" }),
      "Sense compte",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar recepció" }),
    );

    expect(confirmSettlement).toHaveBeenCalledWith({ settlementId: FROM_BERT });
  });

  it("a user with no accounts gets «Sense compte» already chosen", async () => {
    const user = userEvent.setup();
    assets = [asset("asset-car", "Cotxe", "vehicle")];
    render(<GroupPendingConfirmations payments={PAYMENTS} />);

    const dialog = await openDialogFor(user, 0);

    const select = within(dialog).getByRole("combobox", { name: "Rebut a" });
    expect((select as HTMLSelectElement).value).toBe("");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Sense compte"]);
  });

  it("keeps the dialog open with the backend message when it fails", async () => {
    const user = userEvent.setup();
    confirmSettlement.mockRejectedValue(
      new ConvexError({
        code: "SETTLEMENT_NOT_PENDING",
        message: SETTLEMENT_NOT_PENDING_MESSAGE,
      }),
    );
    render(<GroupPendingConfirmations payments={PAYMENTS} />);

    const dialog = await openDialogFor(user, 0);
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar recepció" }),
    );

    expect(within(dialog).getByRole("alert").textContent).toBe(
      SETTLEMENT_NOT_PENDING_MESSAGE,
    );
  });

  it("shows a generic message for an unexpected error, and cancelling closes it", async () => {
    const user = userEvent.setup();
    confirmSettlement.mockRejectedValue(new Error("network"));
    render(<GroupPendingConfirmations payments={PAYMENTS} />);

    const dialog = await openDialogFor(user, 0);
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar recepció" }),
    );
    expect(within(dialog).getByRole("alert").textContent).toBe(
      CONFIRM_RECEIPT_ERROR_MESSAGE,
    );

    await user.click(
      within(dialog).getByRole("button", { name: "Cancel·lar" }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
