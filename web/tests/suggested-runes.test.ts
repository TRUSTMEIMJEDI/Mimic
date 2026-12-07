import { test } from "node:test";
import assert from "node:assert/strict";
import { pageMatches, suggestionPageBody, suggestionPosition, temporaryPage } from "../src/components/champ-select/suggested-runes.ts";

const SUGGESTION = {
    primaryPerkStyleId: 8100,
    secondaryPerkStyleId: 8400,
    perks: [8112, 8143, 8140, 8106, 8451, 8444, 5008, 5001, 5001].map(id => ({ id })),
    recommendationId: "2026-11-08.000652",
    recommendationChampionId: 131,
    isRecommendationOverride: false
};

function page(id: number, extra: object = {}) {
    return { id, name: "p" + id, isEditable: true, isActive: false, order: 0, primaryStyleId: 8100, subStyleId: 8400, selectedPerkIds: [8112, 8143, 8140, 8106, 8451, 8444, 5008, 5001, 5001], ...extra };
}

test("suggestionPosition uppercases the assigned position, blind pick has none", () => {
    assert.equal(suggestionPosition("middle"), "MIDDLE");
    assert.equal(suggestionPosition("utility"), "UTILITY");
    assert.equal(suggestionPosition(""), "");
    assert.equal(suggestionPosition(undefined), "");
});

test("temporaryPage finds the client's temporary page", () => {
    assert.equal(temporaryPage([page(1), page(2, { isTemporary: true })])?.id, 2);
    assert.equal(temporaryPage([page(1)]), undefined);
});

test("suggestionPageBody makes a temporary page like the client does", () => {
    assert.deepEqual(suggestionPageBody(SUGGESTION, 2, "Diana - Electrocute"), {
        name: "Diana - Electrocute",
        primaryStyleId: 8100,
        subStyleId: 8400,
        selectedPerkIds: [8112, 8143, 8140, 8106, 8451, 8444, 5008, 5001, 5001],
        current: true,
        isTemporary: true,
        runeRecommendationId: "2026-11-08.000652",
        recommendationChampionId: 131,
        recommendationIndex: 2,
        isRecommendationOverride: false
    });
});

test("pageMatches compares trees and runes", () => {
    assert.equal(pageMatches(page(1), SUGGESTION), true);
    assert.equal(pageMatches(page(1, { subStyleId: 8300 }), SUGGESTION), false);
    assert.equal(pageMatches(page(1, { selectedPerkIds: [8112] }), SUGGESTION), false);
    assert.equal(pageMatches(null, SUGGESTION), false);
});
