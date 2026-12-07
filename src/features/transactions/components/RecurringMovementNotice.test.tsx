// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import RecurringMovementNotice from "./RecurringMovementNotice";

// US2.6: from a recurring movement of the history, «Editar el recurrent».

afterEach(cleanup);

describe("RecurringMovementNotice", () => {
  it("explains that edits here only change this movement", () => {
    render(
      <MemoryRouter>
        <RecurringMovementNotice recurringId="rule-1" />
      </MemoryRouter>,
    );

    expect(screen.getByText(/només canvia aquest moviment/)).toBeTruthy();
  });

  it("links to the edit screen of its recurring payment", () => {
    render(
      <MemoryRouter>
        <RecurringMovementNotice recurringId="rule-1" />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("link", { name: "Editar el recurrent →" }).getAttribute("href"),
    ).toBe("/recurring/rule-1/edit");
  });
});
