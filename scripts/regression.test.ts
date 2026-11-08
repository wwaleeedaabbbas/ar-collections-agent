import assert from "node:assert/strict";
import test from "node:test";
import { computeDunningSchedule } from "../src/lib/reminders/schedule.ts";
import '../tests/collections.test';
import '../tests/live-access.test';

test("reject invalid invoice due dates before creating reminders", () => {
  assert.throws(() => computeDunningSchedule(new Date("invalid")), /valid due date/i);
});

test("reminders follow the due date through a month boundary", () => {
  assert.deepEqual(computeDunningSchedule(new Date("2026-01-30T00:00:00Z")).map(s => s.scheduledFor.toISOString().slice(0, 10)),
    ["2026-01-27", "2026-01-31", "2026-02-06", "2026-02-13", "2026-03-01"]);
});
