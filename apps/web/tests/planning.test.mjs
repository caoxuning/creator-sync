import test from "node:test";
import assert from "node:assert/strict";
import * as planning from '../src/lib/planning.ts';
import {
  calendarDays,
  shiftMonth,
  workspaceDestination,
} from "../src/lib/planning-domain.ts";

test('linked execution labels are independent of planned/cancelled state', () => {
  assert.equal(planning.executionLabels?.in_production, '制作中');
  assert.equal(planning.executionLabels?.awaiting_project, '待立项');
  assert.equal(planning.executionLabels?.archived, '合作已归档');
  assert.equal(planning.executionLabels?.brief_draft, '需求整理中');
});

test("month calendar is Monday-first, six weeks, and includes leap day without timezone shifts", () => {
  const original = process.env.TZ;
  try {
    for (const zone of [
      "Asia/Shanghai",
      "America/Los_Angeles",
      "Pacific/Kiritimati",
    ]) {
      process.env.TZ = zone;
      const days = calendarDays("2028-02");
      assert.equal(days.length, 42);
      assert.equal(days[0], "2028-01-31");
      assert.equal(days[41], "2028-03-12");
      assert.ok(days.includes("2028-02-29"));
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
test("month changes cross years and invalid months are rejected", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
  assert.throws(() => calendarDays("2026-13"));
  assert.throws(() => calendarDays("invalid"));
});
test("brand plan workspace switching never sends creator workspaces to brand-only routes", () => {
  assert.equal(
    workspaceDestination({ id: "a", kind: "client" }, "/app/b/plans"),
    "/app/a/plans",
  );
  assert.equal(
    workspaceDestination({ id: "c", kind: "creator" }, "/app/b/plans"),
    "/app/c/members",
  );
  assert.equal(
    workspaceDestination({ id: "c", kind: "creator" }, "/app/b/catalog"),
    "/app/c/catalog",
  );
});

test("brand pages preserve client destinations and shared overview uses the creator home", () => {
  for (const leaf of ["overview", "briefs", "projects", "assets", "partners"]) {
    assert.equal(
      workspaceDestination({ id: "a", kind: "client" }, `/app/b/${leaf}`),
      `/app/a/${leaf}`,
    );
    assert.equal(
      workspaceDestination({ id: "c", kind: "creator" }, `/app/b/${leaf}`),
      leaf === 'overview' ? "/app/c/overview" : "/app/c/members",
    );
  }
});

test("switching from nested detail routes drops resource ids and never leaks the old workspace context", () => {
  for (const section of ["briefs", "projects"]) {
    assert.equal(
      workspaceDestination(
        { id: "a", kind: "client" },
        `/app/b/${section}/old-resource`,
      ),
      `/app/a/${section}`,
    );
    assert.equal(
      workspaceDestination(
        { id: "c", kind: "creator" },
        `/app/b/${section}/old-resource`,
      ),
      "/app/c/members",
    );
  }
});
