import { test } from "node:test";
import assert from "node:assert/strict";
import { samePerks, savedPagePerks } from "../src/components/lobby/quick-play/slots.ts";

const PERKS = { perkIds: [8112, 8143, 8140, 8106, 8451, 8444, 5008, 5001, 5001], perkStyle: 8100, perkSubStyle: 8400 };

test("samePerks compares trees and every rune", () => {
    assert.equal(samePerks(PERKS, { ...PERKS, perkIds: PERKS.perkIds.slice() }), true);
    assert.equal(samePerks(PERKS, { ...PERKS, perkSubStyle: 8300 }), false);
    assert.equal(samePerks(PERKS, { ...PERKS, perkIds: [8112, 8143, 8140, 8106, 8451, 8444, 5008, 5001, 5011] }), false);
});

test("savedPagePerks converts a complete saved page", () => {
    const page = { selectedPerkIds: PERKS.perkIds, primaryStyleId: 8100, subStyleId: 8400 };
    assert.deepEqual(savedPagePerks(page), PERKS);
});

test("savedPagePerks skips incomplete pages", () => {
    assert.equal(savedPagePerks({ selectedPerkIds: [8112], primaryStyleId: 8100, subStyleId: 8400 }), null);
    assert.equal(savedPagePerks({ selectedPerkIds: PERKS.perkIds, primaryStyleId: 0, subStyleId: 8400 }), null);
    assert.equal(savedPagePerks({ selectedPerkIds: PERKS.perkIds, primaryStyleId: 8100, subStyleId: 0 }), null);
    assert.equal(savedPagePerks({}), null);
});
