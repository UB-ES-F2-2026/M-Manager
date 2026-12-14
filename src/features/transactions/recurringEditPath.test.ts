import { describe, expect, it } from "vitest";
import { RECURRING_LIST_PATH, recurringEditPath } from "./recurringEditPath";

describe("recurringEditPath", () => {
  it("points a recurring payment to its edit screen", () => {
    expect(recurringEditPath("k17abc")).toBe("/recurring/k17abc/edit");
  });

  it("gives each recurring payment its own screen", () => {
    expect(recurringEditPath("k17abc")).not.toBe(recurringEditPath("k57xyz"));
  });

  it("puts the edit screens under the list of recurring payments", () => {
    expect(recurringEditPath("k17abc").startsWith(`${RECURRING_LIST_PATH}/`)).toBe(true);
  });
});
