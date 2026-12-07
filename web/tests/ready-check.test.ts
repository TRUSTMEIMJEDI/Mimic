import { test } from "node:test";
import assert from "node:assert/strict";
import { isNewReadyCheck, readyCheckDeadline, secondsLeft } from "../src/components/ready-check/ready-check-logic.ts";

test("isNewReadyCheck fires on every transition into InProgress", () => {
    assert.equal(isNewReadyCheck(undefined, "InProgress"), true);
    assert.equal(isNewReadyCheck(null, "InProgress"), true);
    assert.equal(isNewReadyCheck("Invalid", "InProgress"), true);
    assert.equal(isNewReadyCheck("InProgress", "InProgress"), false);
    assert.equal(isNewReadyCheck("InProgress", "Invalid"), false);
    assert.equal(isNewReadyCheck(null, null), false);
});

test("readyCheckDeadline counts the remaining seconds from when the update arrived", () => {
    assert.equal(readyCheckDeadline(1000, 2, 12), 11000);
    assert.equal(readyCheckDeadline(1000, 0, 12), 13000);
});

test("secondsLeft rounds up and stops at zero", () => {
    assert.equal(secondsLeft(11000, 10001), 1);
    assert.equal(secondsLeft(11000, 10000), 1);
    assert.equal(secondsLeft(11000, 9999), 2);
    assert.equal(secondsLeft(11000, 12000), 0);
});
