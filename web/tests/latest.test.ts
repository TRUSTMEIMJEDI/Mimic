import { test } from "node:test";
import assert from "node:assert/strict";
import { LatestOnly } from "../src/util/latest.ts";

test("a fresh LatestOnly's first token is current", () => {
    const latest = new LatestOnly();
    assert.equal(latest.isCurrent(latest.next()), true);
});

test("a newer token makes the older one stale", () => {
    const latest = new LatestOnly();
    const first = latest.next();
    const second = latest.next();
    assert.equal(latest.isCurrent(first), false);
    assert.equal(latest.isCurrent(second), true);
});

test("instances count separately", () => {
    const a = new LatestOnly();
    const b = new LatestOnly();
    const token = a.next();
    b.next();
    b.next();
    assert.equal(a.isCurrent(token), true);
});
