// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_DELETED_NOTICE } from "./accountDeletedNotice";
import RedirectIfSignedIn from "./components/RedirectIfSignedIn";
import RequireSession from "./components/RequireSession";
import { SIGN_OUT_ERROR_MESSAGE } from "./hooks/useSignOut";
import AccountPage from "./pages/AccountPage";
import LoginPage from "./pages/LoginPage";

// US1.3: leaving «El meu compte» with the real route guards and browser router.
// When the session closes, RequireSession also sends the user to /login, and
// that must not lose «El teu compte s'ha eliminat.» nor remember /account.

const session = vi.hoisted(() => {
  let isOpen = true;
  const listeners = new Set<() => void>();
  return {
    isOpen: () => isOpen,
    set: (open: boolean) => {
      isOpen = open;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

const signOut = vi.fn();
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({
    isLoading: false,
    isAuthenticated: useSyncExternalStore(session.subscribe, session.isOpen),
  }),
  useQuery: () => ({ _id: "ana", name: "Ana", email: "ana@example.com" }),
  useMutation: () => vi.fn(),
  useAction: () => vi.fn().mockResolvedValue(null),
}));
vi.mock("@convex-dev/auth/react", () => ({
  useAuthToken: () => (useSyncExternalStore(session.subscribe, session.isOpen) ? "token" : null),
  useAuthActions: () => ({ signIn: vi.fn(), signOut }),
}));

/** Shows the page the login would go back to. */
function LoginState() {
  return <output>{JSON.stringify(useLocation().state)}</output>;
}

function renderAccount() {
  window.history.replaceState(null, "", "/account");
  render(
    <BrowserRouter>
      <Routes>
        <Route
          path="/account"
          element={
            <RequireSession>
              <AccountPage />
            </RequireSession>
          }
        />
        <Route
          path="/login"
          element={
            <RedirectIfSignedIn>
              <LoginPage />
              <LoginState />
            </RedirectIfSignedIn>
          }
        />
      </Routes>
    </BrowserRouter>,
  );
  return userEvent.setup();
}

/**
 * Same order as in the browser: signOut() resolves, the hook navigates, and only
 * then do the guards see the session closed, with /account still on screen.
 */
async function closeSessionSoon() {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
  session.set(false);
}

function loginState(): unknown {
  return JSON.parse(document.querySelector("output")?.textContent ?? "");
}

beforeEach(() => {
  session.set(true);
  signOut.mockReset().mockImplementation(async () => {
    // The real one calls the server before closing the session.
    await new Promise((resolve) => setTimeout(resolve, 20));
    void closeSessionSoon();
  });
});

afterEach(cleanup);

describe("leaving «El meu compte»", () => {
  it("shows «El teu compte s'ha eliminat.» after deleting the account", async () => {
    const user = renderAccount();

    await user.click(screen.getByRole("button", { name: "Eliminar el compte" }));
    await user.type(screen.getByLabelText("Contrasenya"), "Secret123!");
    await user.click(screen.getAllByRole("button", { name: "Eliminar el compte" })[1]);

    expect(await screen.findByRole("heading", { name: "Hola de nou" })).toBeTruthy();
    expect(screen.getByText(ACCOUNT_DELETED_NOTICE)).toBeTruthy();
    expect(loginState()).not.toHaveProperty("from");
  });

  it("does not come back to «El meu compte» after «Tancar sessió»", async () => {
    const user = renderAccount();

    await user.click(screen.getByRole("button", { name: "Tancar sessió" }));

    expect(await screen.findByRole("heading", { name: "Hola de nou" })).toBeTruthy();
    expect(screen.queryByText(ACCOUNT_DELETED_NOTICE)).toBeNull();
    expect(loginState()).toBeNull();
  });

  it("still remembers the page when the session ends by itself", async () => {
    renderAccount();

    act(() => session.set(false));

    expect(await screen.findByRole("heading", { name: "Hola de nou" })).toBeTruthy();
    expect(loginState()).toEqual({ from: "/account" });
  });

  it("remembers the page again if signing out failed", async () => {
    signOut.mockRejectedValue(new Error("network"));
    const user = renderAccount();

    await user.click(screen.getByRole("button", { name: "Tancar sessió" }));
    expect(await screen.findByText(SIGN_OUT_ERROR_MESSAGE)).toBeTruthy();
    act(() => session.set(false));

    expect(await screen.findByRole("heading", { name: "Hola de nou" })).toBeTruthy();
    expect(loginState()).toEqual({ from: "/account" });
  });
});
