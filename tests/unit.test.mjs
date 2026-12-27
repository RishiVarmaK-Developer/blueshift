import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../js/codes.js";
import { phaseAt, formatCountdown } from "../js/schedule.js";
import { nextViewerCount } from "../js/viewers.js";

test("access codes", () => {
  for (const code of ["KALIDINDI", "R7M4Q9K2", "B5X8T3N6", "W2L9P4V8", " kalidindi "]) assert.equal(classify(code), "main");
  assert.equal(classify("asdfgh"), "test");
  for (const code of ["", "NOPE", "KALIDIND", null]) assert.equal(classify(code), null);
});

test("time boundaries", () => {
  const start = Date.parse("2027-01-03T07:30:00Z");
  assert.equal(phaseAt(start - 1, start, 300), "waiting");
  assert.equal(phaseAt(start, start, 300), "playing");
  assert.equal(phaseAt(start + 299999, start, 300), "playing");
  assert.equal(phaseAt(start + 300000, start, 300), "ended");
});

test("countdown format", () => {
  assert.equal(formatCountdown(0), "00:00:00");
  assert.equal(formatCountdown(9500), "00:00:10");
  assert.equal(formatCountdown(3661000), "01:01:01");
  assert.equal(formatCountdown(164 * 3600000), "164:00:00");
});

test("viewer count stays within 1..9", () => {
  assert.equal(nextViewerCount(1), 2);
  assert.equal(nextViewerCount(9), 8);
  assert.equal(nextViewerCount(5, () => 0.1), 4);
  assert.equal(nextViewerCount(5, () => 0.9), 6);
  let n = 1;
  for (let i = 0; i < 10000; i++) { n = nextViewerCount(n); assert.ok(n >= 1 && n <= 9); }
});
