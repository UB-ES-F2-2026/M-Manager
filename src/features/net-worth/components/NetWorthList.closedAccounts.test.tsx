// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import NetWorthList from "./NetWorthList";

// US3.5: a closed account no longer shows up in «Actius i deutes».

afterEach(cleanup);

function asset(name: string, closedAt?: number): Doc<"assets"> {
  return {
    _id: `asset-${name}` as Id<"assets">,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    name,
    type: "bankAccount",
    amountCents: 0,
    ...(closedAt === undefined ? {} : { closedAt }),
  };
}

function renderList(assets: Doc<"assets">[]) {
  render(
    <MemoryRouter>
      <NetWorthList assets={assets} debts={[]} />
    </MemoryRouter>,
  );
}

describe("NetWorthList · closed accounts", () => {
  it("leaves out closed accounts", () => {
    renderList([asset("Compte nòmina"), asset("Compte antic", 1)]);

    expect(screen.getByText("Compte nòmina")).toBeTruthy();
    expect(screen.queryByText("Compte antic")).toBeNull();
  });

  it("shows the empty state when every account is closed", () => {
    renderList([asset("Compte antic", 1)]);

    expect(screen.getByText("Encara no tens actius ni deutes.")).toBeTruthy();
  });
});
