// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConvexError } from "convex/values";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INVALID_CREDENTIALS_MESSAGE } from "../../../../convex/lib/validation";
import HomeHeader from "../components/HomeHeader";
import { CHANGE_PASSWORD_ERROR_ALERT } from "../hooks/useChangePasswordForm";
import { SAVE_NAME_ERROR_MESSAGE } from "../hooks/useNameForm";
import { REQUIRED_FIELD_MESSAGE } from "../hooks/useRegisterForm";
import { SIGN_OUT_ERROR_MESSAGE } from "../hooks/useSignOut";
import AccountPage from "./AccountPage";

// US1.3 · «El meu compte». Only Convex is replaced; the forms and hooks are the real ones.

const updateName = vi.fn();
const changePassword = vi.fn();
const signOut = vi.fn();
vi.mock("convex/react", () => ({
  useQuery: () => ({ _id: "ana", name: "Ana", email: "ana@example.com" }),
  useMutation: () => updateName,
  useAction: () => changePassword,
}));
vi.mock("@convex-dev/auth/react", () => ({ useAuthActions: () => ({ signOut }) }));

const CURRENT = "Secret123!";
const NEW = "Nova4567?";

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<HomeHeader name="Ana Puig" />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/login" element={<p>Login</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

function input(label: string) {
  return screen.getByLabelText(label) as HTMLInputElement;
}

beforeEach(() => {
  updateName.mockReset().mockResolvedValue(null);
  changePassword.mockReset().mockResolvedValue(null);
  signOut.mockReset().mockResolvedValue(undefined);
});

afterEach(cleanup);

describe("HomeHeader", () => {
  it("opens «El meu compte» from the initials and no longer signs out", async () => {
    const user = renderAt("/");
    expect(screen.queryByRole("button", { name: "Tancar sessió" })).toBeNull();

    await user.click(screen.getByRole("link", { name: "El meu compte" }));

    expect(await screen.findByRole("heading", { name: "El meu compte" })).toBeTruthy();
  });
});

describe("AccountPage · name (AC1)", () => {
  it("shows the name and the email, and only the name can change", () => {
    renderAt("/account");

    expect(input("Nom").value).toBe("Ana");
    expect(input("Correu electrònic").value).toBe("ana@example.com");
    expect(input("Correu electrònic").disabled).toBe(true);
  });

  it("saves the trimmed name and says so", async () => {
    const user = renderAt("/account");
    await user.clear(input("Nom"));
    await user.type(input("Nom"), " Anna ");
    await user.click(screen.getByRole("button", { name: "Desar el nom" }));

    expect(updateName).toHaveBeenCalledExactlyOnceWith({ name: "Anna" });
    expect(await screen.findByText("Nom actualitzat.")).toBeTruthy();
    expect(input("Nom").value).toBe("Anna");
  });

  it("does not send an empty name", async () => {
    const user = renderAt("/account");
    await user.clear(input("Nom"));
    await user.click(screen.getByRole("button", { name: "Desar el nom" }));

    expect(screen.getByText(REQUIRED_FIELD_MESSAGE)).toBeTruthy();
    expect(updateName).not.toHaveBeenCalled();
  });

  it("shows an error when the name could not be saved", async () => {
    updateName.mockRejectedValue(new Error("Network error"));
    const user = renderAt("/account");
    await user.click(screen.getByRole("button", { name: "Desar el nom" }));

    expect(await screen.findByText(SAVE_NAME_ERROR_MESSAGE)).toBeTruthy();
  });
});

describe("AccountPage · password (AC2)", () => {
  async function submit(current: string, next: string) {
    const user = renderAt("/account");
    if (current) await user.type(input("Contrasenya actual"), current);
    if (next) await user.type(input("Contrasenya nova"), next);
    await user.click(screen.getByRole("button", { name: "Canviar la contrasenya" }));
  }

  it("changes the password, says so and empties the fields", async () => {
    await submit(CURRENT, NEW);

    expect(changePassword).toHaveBeenCalledExactlyOnceWith({
      currentPassword: CURRENT,
      newPassword: NEW,
    });
    expect(await screen.findByText("Contrasenya actualitzada.")).toBeTruthy();
    expect(input("Contrasenya actual").value).toBe("");
    expect(input("Contrasenya nova").value).toBe("");
  });

  it("requires both fields", async () => {
    await submit("", "");

    expect(screen.getAllByText(REQUIRED_FIELD_MESSAGE)).toHaveLength(2);
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("does not send a new password that breaks the sign-up rules", async () => {
    await submit(CURRENT, "feble");

    expect(screen.getByText(/ha de tenir almenys 8 caràcters/)).toBeTruthy();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("shows the login error when the current password is wrong", async () => {
    changePassword.mockRejectedValue(
      new ConvexError({ code: "INVALID_CREDENTIALS", message: INVALID_CREDENTIALS_MESSAGE }),
    );
    await submit("Wrong123!", NEW);

    expect(await screen.findByText(INVALID_CREDENTIALS_MESSAGE)).toBeTruthy();
    expect(screen.queryByText("Contrasenya actualitzada.")).toBeNull();
  });

  it("shows a general error when the request fails", async () => {
    changePassword.mockRejectedValue(new Error("Network error"));
    await submit(CURRENT, NEW);

    expect(await screen.findByText(CHANGE_PASSWORD_ERROR_ALERT.title)).toBeTruthy();
  });
});

describe("AccountPage · sign out (AC3)", () => {
  it("signs out and goes to the login screen", async () => {
    const user = renderAt("/account");
    await user.click(screen.getByRole("button", { name: "Tancar sessió" }));

    expect(await screen.findByText("Login")).toBeTruthy();
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("stays on the page with an error when it fails", async () => {
    signOut.mockRejectedValue(new Error("Network error"));
    const user = renderAt("/account");
    await user.click(screen.getByRole("button", { name: "Tancar sessió" }));

    expect(await screen.findByText(SIGN_OUT_ERROR_MESSAGE)).toBeTruthy();
  });
});
