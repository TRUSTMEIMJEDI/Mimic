import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesSearch, normalizeSearch } from "../src/util/search.ts";

test("normalizeSearch drops case, punctuation and accents", () => {
    assert.equal(normalizeSearch("Kog'Maw"), "kogmaw");
    assert.equal(normalizeSearch("Nunu & Willump"), "nunuwillump");
    assert.equal(normalizeSearch("Pantéon"), "panteon");
});

test("matchesSearch ignores case and punctuation", () => {
    assert.equal(matchesSearch("kaisa", "Kai'Sa"), true);
    assert.equal(matchesSearch("KAI SA", "Kai'Sa"), true);
    assert.equal(matchesSearch("nunu", "Nunu & Willump"), true);
});

test("matchesSearch matches everything on an empty search", () => {
    assert.equal(matchesSearch("", "Ahri"), true);
    assert.equal(matchesSearch(" '", "Ahri"), true);
});

test("matchesSearch tries every candidate", () => {
    assert.equal(matchesSearch("monkeyking", "Wukong", "MonkeyKing"), true);
    assert.equal(matchesSearch("xyz", "Ahri"), false);
});
