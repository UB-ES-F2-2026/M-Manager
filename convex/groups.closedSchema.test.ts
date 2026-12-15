/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";

// US4.4 · Closed state of a group: `closedAt` is missing while the group is
// open and holds the closing time once the Admin closes it.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

function setup() {
  return convexTest(schema, modules);
}

const TRIP = { name: "Viatge a Roma", description: "", code: "K7M2QX" };
const CLOSED_AT = Date.parse("2026-12-04T10:00:00.000Z");

describe("US4.4 · groups.closedAt schema", () => {
  it("keeps the groups created before this story valid and open", async () => {
    const t = setup();
    const group = await t.run(async (ctx) => ctx.db.get(await ctx.db.insert("groups", TRIP)));

    expect(group?.closedAt).toBeUndefined();
  });

  it("stores when a group was closed", async () => {
    const t = setup();
    const group = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert("groups", TRIP);
      await ctx.db.patch(groupId, { closedAt: CLOSED_AT });
      return ctx.db.get(groupId);
    });

    expect(group).toMatchObject({ ...TRIP, closedAt: CLOSED_AT });
  });

  it("rejects a closing date that is not a timestamp", async () => {
    const t = setup();

    await expect(
      t.run(async (ctx) => {
        await ctx.db.insert("groups", {
          ...TRIP,
          // @ts-expect-error: closedAt is a timestamp in ms, not a flag.
          closedAt: true,
        });
      }),
    ).rejects.toThrow();
  });
});
