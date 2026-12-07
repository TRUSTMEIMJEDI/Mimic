import { test } from "node:test";
import assert from "node:assert/strict";
import {
    normalizeSlots, parsePerks, PendingSlots, recommendedPerks, sameSlots, setChampion, setPosition, setSpell, stringifyPerks, updateSlot,
    type PlayerSlot
} from "../src/components/lobby/quick-play/slots.ts";

const LEONA_PERKS = "{\"perkIds\":[8112,8143,8140,8106,8451,8444,5008,5001,5001],\"perkStyle\":8100,\"perkSubStyle\":8400}";

function slot(position: string, championId = 0, spell1 = 14, spell2 = 4): PlayerSlot {
    return { positionPreference: position, championId, skinId: championId * 1000, perks: "", spell1, spell2 };
}

const midJungle = (): PlayerSlot[] => [slot("MIDDLE", 89), slot("JUNGLE", 11)];

test("parsePerks round-trips the client's perks string", () => {
    const perks = parsePerks(LEONA_PERKS);
    assert.deepEqual(perks, {
        perkIds: [8112, 8143, 8140, 8106, 8451, 8444, 5008, 5001, 5001],
        perkStyle: 8100,
        perkSubStyle: 8400
    });
    assert.deepEqual(JSON.parse(stringifyPerks(perks)), JSON.parse(LEONA_PERKS));
});

test("parsePerks gives an empty page for empty or broken input", () => {
    const empty = { perkIds: [0, 0, 0, 0, 0, 0, 0, 0, 0], perkStyle: 0, perkSubStyle: 0 };
    assert.deepEqual(parsePerks(""), empty);
    assert.deepEqual(parsePerks("{"), empty);
    assert.deepEqual(parsePerks("{\"perkIds\":[8112],\"perkStyle\":8100}").perkIds, [8112, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("normalizeSlots always gives two slots with distinct positions", () => {
    assert.deepEqual(normalizeSlots([]).map(x => x.positionPreference), ["TOP", "JUNGLE"]);
    assert.deepEqual(normalizeSlots(undefined).map(x => x.positionPreference), ["TOP", "JUNGLE"]);

    const one = normalizeSlots([slot("MIDDLE", 89)]);
    assert.equal(one.length, 2);
    assert.equal(one[0].championId, 89);
    assert.equal(one[1].positionPreference, "TOP");
    assert.deepEqual([one[1].championId, one[1].spell1, one[1].spell2], [0, 4, 14]);
});

test("setPosition swaps with the other slot when the position is taken", () => {
    const input = midJungle();
    assert.deepEqual(setPosition(input, 0, "JUNGLE").map(x => x.positionPreference), ["JUNGLE", "MIDDLE"]);
    assert.deepEqual(setPosition(input, 1, "TOP").map(x => x.positionPreference), ["MIDDLE", "TOP"]);
    assert.deepEqual(input.map(x => x.positionPreference), ["MIDDLE", "JUNGLE"]);
});

test("setChampion resets the skin and only replaces perks when given", () => {
    const input = midJungle();
    input[0].perks = LEONA_PERKS;

    const kept = setChampion(input, 0, 11);
    assert.equal(kept[0].championId, 11);
    assert.equal(kept[0].skinId, 11000);
    assert.equal(kept[0].perks, LEONA_PERKS);

    const replaced = setChampion(input, 0, 11, "{}");
    assert.equal(replaced[0].perks, "{}");
    assert.equal(input[0].championId, 89);
});

test("setSpell swaps like the champ select summoner picker", () => {
    const input = [slot("MIDDLE", 89, 14, 4), slot("JUNGLE")];
    const swapped = setSpell(input, 0, true, 4);
    assert.deepEqual([swapped[0].spell1, swapped[0].spell2], [4, 14]);

    const second = setSpell(input, 0, false, 7);
    assert.deepEqual([second[0].spell1, second[0].spell2], [14, 7]);

    const secondSwap = setSpell(input, 0, false, 14);
    assert.deepEqual([secondSwap[0].spell1, secondSwap[0].spell2], [4, 14]);
});

test("updateSlot patches one slot without touching the input", () => {
    const input = midJungle();
    const next = updateSlot(input, 1, { skinId: 11009 });
    assert.equal(next[1].skinId, 11009);
    assert.equal(input[1].skinId, 11000);
    assert.equal(next[0], input[0]);
});

test("recommendedPerks converts a suggested page from the client", () => {
    const perks = recommendedPerks({
        primaryPerkStyleId: 8300,
        secondaryPerkStyleId: 8100,
        perks: [8369, 8304, 8321, 8347, 8143, 8135, 5007, 5008, 5001].map(id => ({ id }))
    });
    assert.deepEqual(perks, {
        perkIds: [8369, 8304, 8321, 8347, 8143, 8135, 5007, 5008, 5001],
        perkStyle: 8300,
        perkSubStyle: 8100
    });
    assert.deepEqual(recommendedPerks({ primaryPerkStyleId: 8300, secondaryPerkStyleId: 8100, perks: [] }).perkIds, [0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("sameSlots compares what the client keeps, not how perks are spelled", () => {
    const a = midJungle();
    a[0].perks = LEONA_PERKS;
    const b = midJungle();
    b[0].perks = JSON.stringify(JSON.parse(LEONA_PERKS), null, 1);
    assert.equal(sameSlots(a, b), true);
    assert.equal(sameSlots(a, updateSlot(a, 1, { skinId: 11009 })), false);
});

// Distinct, valid perks strings for the PendingSlots tests.
const P_A = "{\"perkIds\":[8112,0,0,0,0,0,0,0,0],\"perkStyle\":8100,\"perkSubStyle\":8400}";
const P_AB = "{\"perkIds\":[8112,8143,0,0,0,0,0,0,0],\"perkStyle\":8100,\"perkSubStyle\":8400}";
const P_OTHER = "{\"perkIds\":[8112,8143,8140,0,0,0,0,0,0],\"perkStyle\":8100,\"perkSubStyle\":8400}";

test("PendingSlots keeps the newest edit while older echoes arrive", () => {
    const base = midJungle();
    const withA = updateSlot(base, 0, { perks: P_A });
    const withAB = updateSlot(base, 0, { perks: P_AB });
    const pending = new PendingSlots();

    const first = pending.sent(withA);
    const second = pending.sent(withAB);
    pending.received(withA); // echo of the first send while the second is in flight
    assert.equal(pending.value, withAB);

    pending.done(first, true);
    assert.equal(pending.value, withAB);
    pending.received(withAB);
    assert.equal(pending.value, null);
    pending.done(second, true);
    assert.equal(pending.value, null);
});

test("PendingSlots clears when the client answers and nothing is in flight", () => {
    const pending = new PendingSlots();
    const next = updateSlot(midJungle(), 0, { perks: P_A });

    const seq = pending.sent(next);
    pending.done(seq, true);
    assert.equal(pending.value, next); // echo not here yet: keep showing the edit
    pending.received(midJungle()); // unrelated lobby update, nothing in flight anymore
    assert.equal(pending.value, null);
});

test("PendingSlots only drops a failed send if it is still the newest", () => {
    const base = midJungle();
    const pending = new PendingSlots();
    const first = pending.sent(updateSlot(base, 0, { perks: P_A }));
    const newer = updateSlot(base, 0, { perks: P_AB });
    const second = pending.sent(newer);

    pending.done(first, false);
    assert.equal(pending.value, newer);
    pending.done(second, false);
    assert.equal(pending.value, null);
});

test("PendingSlots clears after the last send if its echo already came", () => {
    const base = midJungle();
    const pending = new PendingSlots();
    const first = pending.sent(updateSlot(base, 0, { perks: P_A }));
    pending.received(updateSlot(base, 0, { perks: P_OTHER }));
    pending.done(first, true);
    assert.equal(pending.value, null);
});
