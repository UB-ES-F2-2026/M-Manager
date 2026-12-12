// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INVALID_CREDENTIALS_MESSAGE } from "../../../../convex/lib/validation";
import { ACCOUNT_DELETED_NOTICE } from "../accountDeletedNotice";
import { DELETE_ACCOUNT_ERROR_ALERT, PENDING_DEBTS_TITLE } from "../hooks/useDeleteAccount";
import { REQUIRED_FIELD_MESSAGE } from "../hooks/useRegisterForm";
import AccountPage from "../pages/AccountPage";
import LoginPage from "../pages/LoginPage";

// US1.3 · «Zona de perill»: delete the account from «El meu compte», clicked
// like a user, and land on the real login screen. Only Convex is replaced.

const deleteAccount = vi.fn();
const otherAction = vi.fn();
const signOut = vi.fn();
vi.mock("convex/react", () => ({
  useQuery: () => ({ _id: "ana", name: "Ana", email: "ana@example.com" }),
  useMutation: () => vi.fn(),
  useAction: (ref: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(ref) === "users:deleteAccount" ? deleteAccount : otherAction,
}));
vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signIn: vi.fn(), signOut }),
}));

const PASSWORD = "Secret123!";

function renderAccount() {
  render(
    <MemoryRouter initialEntries={["/account"]}>
      <Routes>
        <Route path="/account" element={<AccountPage />} />
        <Route path="/login" element={<LoginPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  const zone = screen.getByRole("heading", { name: "Zona de perill" }).parentElement!;
  await user.click(within(zone).getByRole("button", { name: "Eliminar el compte" }));
  return screen.getByRole("alertdialog", { name: "Eliminar el compte" });
}

async function confirmWith(user: ReturnType<typeof userEvent.setup>, password: string) {
  const dialog = await openDialog(user);
  if (password !== "") {
    await user.type(within(dialog).getByLabelText("Contrasenya"), password);
  }
  await user.click(within(dialog).getByRole("button", { name: "Eliminar el compte" }));
  return dialog;
}

beforeEach(() => {
  deleteAccount.mockReset().mockResolvedValue(null);
  signOut.mockReset().mockResolvedValue(undefined);
});

afterEach(cleanup);

describe("DangerZone", () => {
  it("is at the end of «El meu compte», after «Tancar sessió»", () => {
    renderAccount();

    const headings = screen.getAllByRole("heading").map((heading) => heading.textContent);
    expect(headings.at(-1)).toBe("Zona de perill");
    const signOutButton = screen.getByRole("button", { name: "Tancar sessió" });
    const zone = screen.getByRole("heading", { name: "Zona de perill" });
    expect(
      signOutButton.compareDocumentPosition(zone) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("asks to confirm with the password before deleting anything", async () => {
    const user = renderAccount();

    const dialog = await openDialog(user);

    expect(within(dialog).getByText(/no es pot desfer/)).toBeTruthy();
    expect((within(dialog).getByLabelText("Contrasenya") as HTMLInputElement).type).toBe(
      "password",
    );
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("cancelling closes the dialog and deletes nothing", async () => {
    const user = renderAccount();
    const dialog = await openDialog(user);

    await user.click(within(dialog).getByRole("button", { name: "Cancel·lar" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("the password is required", async () => {
    const user = renderAccount();

    const dialog = await confirmWith(user, "");

    expect(within(dialog).getByText(REQUIRED_FIELD_MESSAGE)).toBeTruthy();
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("deletes the account, signs out and shows «El teu compte s'ha eliminat.» on the login", async () => {
    const user = renderAccount();

    await confirmWith(user, PASSWORD);

    expect(deleteAccount).toHaveBeenCalledWith({ password: PASSWORD });
    expect(signOut).toHaveBeenCalled();
    expect(await screen.findByRole("heading", { name: "Hola de nou" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe(ACCOUNT_DELETED_NOTICE);
  });

  it("still reaches the login if signing out fails, because the sessions are gone", async () => {
    signOut.mockRejectedValue(new Error("no session"));
    const user = renderAccount();

    await confirmWith(user, PASSWORD);

    expect(await screen.findByText(ACCOUNT_DELETED_NOTICE)).toBeTruthy();
  });

  it("with a wrong password shows the login error and stays", async () => {
    deleteAccount.mockRejectedValue(
      new ConvexError({ code: "INVALID_CREDENTIALS", message: INVALID_CREDENTIALS_MESSAGE }),
    );
    const user = renderAccount();

    const dialog = await confirmWith(user, "wrong");

    expect(within(dialog).getByRole("alert").textContent).toContain(INVALID_CREDENTIALS_MESSAGE);
    expect(signOut).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "El meu compte" })).toBeTruthy();
  });

  it("with pending debts says in which groups", async () => {
    const message = "Abans d'eliminar el compte, salda els deutes de: Viatge a Roma";
    deleteAccount.mockRejectedValue(new ConvexError({ code: "PENDING_DEBTS", message }));
    const user = renderAccount();

    const dialog = await confirmWith(user, PASSWORD);

    const alert = within(dialog).getByRole("alert");
    expect(alert.textContent).toContain(PENDING_DEBTS_TITLE);
    expect(alert.textContent).toContain(message);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("shows a generic error for anything else", async () => {
    deleteAccount.mockRejectedValue(new Error("network"));
    const user = renderAccount();

    const dialog = await confirmWith(user, PASSWORD);

    expect(within(dialog).getByRole("alert").textContent).toContain(
      DELETE_ACCOUNT_ERROR_ALERT.title,
    );
  });

  it("typing again clears the error", async () => {
    deleteAccount.mockRejectedValue(
      new ConvexError({ code: "INVALID_CREDENTIALS", message: INVALID_CREDENTIALS_MESSAGE }),
    );
    const user = renderAccount();
    const dialog = await confirmWith(user, "wrong");

    await user.type(within(dialog).getByLabelText("Contrasenya"), "x");

    expect(within(dialog).queryByRole("alert")).toBeNull();
  });
});

describe("LoginPage", () => {
  it("does not show the notice on a normal visit", () => {
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.queryByText(ACCOUNT_DELETED_NOTICE)).toBeNull();
  });
});
