import test from "node:test";
import assert from "node:assert/strict";
import {
  upcomingItems,
  reminderStorageKey,
  claimDailyReminder,
} from "../src/lib/home-reminders.ts";

test("deadline window includes today through day three, excludes overdue and later dates across month/year boundaries", () => {
  const items = [
    { id: "late", due_date: "2027-01-03" },
    { id: "edge", due_date: "2027-01-02" },
    { id: "old", due_date: "2026-12-29" },
    { id: "now", due_date: "2026-12-30" },
  ];
  for (const tz of [
    "Asia/Shanghai",
    "America/Los_Angeles",
    "Pacific/Kiritimati",
  ]) {
    const old = process.env.TZ;
    try {
      process.env.TZ = tz;
      assert.deepEqual(
        upcomingItems(items, "2026-12-30").map((i) => i.id),
        ["now", "edge"],
      );
    } finally {
      if (old === undefined) delete process.env.TZ;
      else process.env.TZ = old;
    }
  }
  assert.equal(items[0].id, "late");
  assert.deepEqual(upcomingItems([], "2026-12-30"), []);
});

test("daily reminder suppression is scoped to the account/workspace, and resets next day", () => {
  const entries = new Map();
  const storage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  };
  const key = reminderStorageKey("account-a", "workspace-a");
  assert.equal(claimDailyReminder(storage, key, "2026-10-27"), true);
  assert.equal(claimDailyReminder(storage, key, "2026-10-27"), false);
  assert.equal(
    claimDailyReminder(
      storage,
      reminderStorageKey("account-a", "workspace-b"),
      "2026-10-27",
    ),
    true,
  );
  assert.equal(
    claimDailyReminder(
      storage,
      reminderStorageKey("account-b", "workspace-a"),
      "2026-10-27",
    ),
    true,
  );
  assert.equal(claimDailyReminder(storage, key, "2026-10-28"), true);
  assert.equal(
    claimDailyReminder(
      {
        getItem() {
          throw Error("blocked");
        },
        setItem() {},
      },
      key,
      "2026-10-28",
    ),
    true,
  );
});
