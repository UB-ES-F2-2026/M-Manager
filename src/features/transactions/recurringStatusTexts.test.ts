import { describe, expect, it } from "vitest";
import { RECURRENCE_STATUS } from "../../../convex/lib/recurringStatus";
import {
  recurrenceSummary,
  STATUS_GROUP_TITLES,
  STATUS_LABELS,
  STATUS_NOTES,
} from "./recurringStatusTexts";

describe("STATUS_LABELS", () => {
  it("names the three states in Catalan", () => {
    expect(RECURRENCE_STATUS.map((status) => STATUS_LABELS[status])).toEqual([
      "Actiu",
      "Pausat",
      "Finalitzat",
    ]);
  });
});

describe("STATUS_GROUP_TITLES", () => {
  it("names the three sections of «Moviments recurrents» in Catalan", () => {
    expect(RECURRENCE_STATUS.map((status) => STATUS_GROUP_TITLES[status])).toEqual([
      "Actius",
      "Pausats",
      "Finalitzats",
    ]);
  });
});

describe("STATUS_NOTES", () => {
  it("explains that edits only affect future movements while active", () => {
    expect(STATUS_NOTES.active).toContain("a partir d'ara");
  });

  it("explains that paused days are not generated afterwards", () => {
    expect(STATUS_NOTES.paused).toContain("no es generen els dies que ha estat pausat");
  });
});

describe("recurrenceSummary", () => {
  it("shows the day of a monthly payment", () => {
    expect(recurrenceSummary({ frequency: "monthly", dayOfMonth: 24, monthOfYear: 11 })).toBe(
      "Mensual, dia 24",
    );
  });

  it("shows the day and month of a yearly payment", () => {
    expect(recurrenceSummary({ frequency: "yearly", dayOfMonth: 15, monthOfYear: 3 })).toBe(
      "Anual, 15 de març",
    );
  });
});
