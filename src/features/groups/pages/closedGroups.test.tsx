// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GroupDetailPage from "./GroupDetailPage";
import GroupsPage from "./GroupsPage";

// US4.4: how the group list and the group detail show open and closed groups.

const CLOSED_AT = new Date(2026, 11, 6, 12).getTime();
let queryResults: Record<string, unknown> = {};
vi.mock("convex/react", () => ({
  useQuery: (query: FunctionReference<"query">) => queryResults[getFunctionName(query)],
  useMutation: () => () => Promise.resolve(null),
}));

function row(name: string, closedAt: number | null) {
  return { _id: name, name, description: "", role: "member", closedAt };
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/groups" element={<GroupsPage />} />
        <Route path="/groups/:groupId" element={<GroupDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderDetail(myRole: "owner" | "member", closedAt: number | null) {
  queryResults["groups:get"] = {
    _id: "group-1", name: "Roma", description: "", code: "K7M2QX", closedAt, myRole, members: [],
  };
  renderAt("/groups/group-1");
}

beforeEach(() => {
  queryResults = {
    "groups:listMine": [],
    "groups:listExpenses": [],
    "groups:getBalances": { balances: [], transfers: [] },
    "users:currentUser": { _id: "anna" },
  };
});

afterEach(cleanup);

describe("GroupsPage", () => {
  it("puts closed groups under «Grups tancats»", () => {
    queryResults["groups:listMine"] = [row("Pis", null), row("Roma", CLOSED_AT)];
    renderAt("/groups");

    const section = screen.getByRole("heading", { name: "Grups tancats" }).parentElement;
    expect(section?.textContent).toContain("Roma");
    expect(section?.textContent).not.toContain("Pis");
    expect(screen.getByText("Pis")).toBeTruthy();
  });

  it("does not say there are no groups when all of them are closed", () => {
    queryResults["groups:listMine"] = [row("Roma", CLOSED_AT)];
    renderAt("/groups");

    expect(screen.queryByText("Encara no tens grups.")).toBeNull();
  });

  it("shows the empty state and no closed section without groups", () => {
    renderAt("/groups");

    expect(screen.getByText("Encara no tens grups.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Grups tancats" })).toBeNull();
  });
});

describe("GroupDetailPage", () => {
  it.each([
    ["owner", "Tancar el grup", "Sortir del grup"],
    ["member", "Sortir del grup", "Tancar el grup"],
  ] as const)("an open group offers the %s «%s» only", (role, shown, hidden) => {
    renderDetail(role, null);

    expect(screen.getByRole("button", { name: shown })).toBeTruthy();
    expect(screen.queryByRole("button", { name: hidden })).toBeNull();
    expect(screen.getByRole("link", { name: "Afegir despesa" })).toBeTruthy();
    expect(screen.queryByText(/Grup tancat el/)).toBeNull();
  });

  it("disables «Tancar el grup» and says why while there are debts", () => {
    queryResults["groups:getBalances"] = {
      balances: [
        { userId: "anna", name: "Anna", balanceCents: 500 },
        { userId: "pau", name: "Pau", balanceCents: -500 },
      ],
      transfers: [],
    };
    renderDetail("owner", null);

    const button = screen.getByRole("button", { name: "Tancar el grup" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(
      screen.getByText("Encara hi ha deutes pendents. Salda'ls abans de tancar el grup."),
    ).toBeTruthy();
  });

  it("a closed group is read-only and shows when it was closed", () => {
    renderDetail("owner", CLOSED_AT);

    expect(screen.getByText("Grup tancat el 6 de desembre del 2026")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Convidar" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Afegir despesa" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Per saldar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tancar el grup" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Balanços" })).toBeTruthy();
  });

  it("a member can leave a closed group and goes back to the list", async () => {
    const user = userEvent.setup();
    renderDetail("member", CLOSED_AT);

    await user.click(screen.getByRole("button", { name: "Sortir del grup" }));
    await user.click(screen.getByRole("button", { name: "Sortir" }));

    // The router renders the new page in a transition, so wait for it.
    expect(await screen.findByRole("heading", { name: "Grups" })).toBeTruthy();
  });
});
