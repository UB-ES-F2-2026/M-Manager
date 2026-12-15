// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_HISTORY_FILTERS, type HistoryFilters } from "../hooks/useTransactionHistory";
import HistoryFilterBar from "./HistoryFilterBar";

// US2.6: «Tipus de moviment» filter of the history, combined with dates and category.

afterEach(cleanup);

function renderBar(filters: HistoryFilters) {
  const onChange = vi.fn();
  const onClear = vi.fn();
  render(
    <HistoryFilterBar filters={filters} accounts={[]} onChange={onChange} onClear={onClear} />,
  );
  return { onChange, onClear };
}

describe("HistoryFilterBar · Tipus de moviment", () => {
  it("starts on «Tots» and offers the three options", () => {
    renderBar(EMPTY_HISTORY_FILTERS);

    const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Tipus de moviment" });
    expect(select.value).toBe("all");
    expect(
      screen.getAllByRole("option", { name: /^(Tots|Només recurrents|Només puntuals)$/ }).map(
        (option) => option.textContent,
      ),
    ).toEqual(["Tots", "Només recurrents", "Només puntuals"]);
    expect(screen.queryByRole("button", { name: "Esborrar els filtres" })).toBeNull();
  });

  it("keeps the dates and the category when the kind changes", async () => {
    const user = userEvent.setup();
    const filters: HistoryFilters = {
      ...EMPTY_HISTORY_FILTERS,
      from: "2026-12-01",
      category: "leisure",
    };
    const { onChange } = renderBar(filters);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Tipus de moviment" }),
      "Només recurrents",
    );

    expect(onChange).toHaveBeenCalledWith({ ...filters, kind: "recurring" });
  });

  it("offers «Esborrar els filtres» when only the kind is set", async () => {
    const user = userEvent.setup();
    const { onClear } = renderBar({ ...EMPTY_HISTORY_FILTERS, kind: "oneOff" });

    await user.click(screen.getByRole("button", { name: "Esborrar els filtres" }));

    expect(onClear).toHaveBeenCalledOnce();
  });
});
