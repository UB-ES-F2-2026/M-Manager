import { describe, expect, it } from "vitest";
import { recurringEditPath } from "./recurringEditPath";

describe("recurringEditPath", () => {
  it("points a recurring payment to its edit screen", () => {
    expect(recurringEditPath("k17abc")).toBe("/recurring/k17abc/edit");
  });

  it("gives each recurring payment its own screen", () => {
    expect(recurringEditPath("k17abc")).not.toBe(recurringEditPath("k57xyz"));
  });
});
