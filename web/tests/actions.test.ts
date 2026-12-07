import { test } from "node:test";
import assert from "node:assert/strict";
import { bannableChampionIds, benchChampionIds, findOwnAction } from "../src/components/champ-select/actions.ts";
import type { ChampSelectAction } from "../src/components/champ-select/champ-select.ts";

function action(id: number, actorCellId: number, completed: boolean, type: "ban" | "pick" = "ban", isInProgress?: boolean): ChampSelectAction {
    const a: ChampSelectAction = { id, actorCellId, championId: 0, completed, type };
    if (isInProgress !== undefined) a.isInProgress = isInProgress;
    return a;
}

test("findOwnAction skips our completed ban while a teammate still bans", () => {
    const turn = [action(1, 0, true, "ban", false), action(2, 1, false, "ban", true)];
    assert.equal(findOwnAction([turn], turn, 0, false), null);
});

test("findOwnAction returns our pick that is in progress", () => {
    const bans = [action(1, 0, true, "ban", false), action(2, 1, true, "ban", false)];
    const picks = [action(3, 0, false, "pick", true), action(4, 1, false, "pick", true)];
    assert.equal(findOwnAction([bans, picks], picks, 0, false), picks[0]);
});

test("findOwnAction ignores actions that are in progress but completed", () => {
    const turn = [action(1, 0, true, "ban", true)];
    assert.equal(findOwnAction([turn], turn, 0, false), null);
});

test("findOwnAction without isInProgress takes our open action from the turn", () => {
    const turn = [action(1, 0, true), action(2, 0, false, "pick")];
    assert.equal(findOwnAction([turn], turn, 0, false), turn[1]);
    assert.equal(findOwnAction([turn], turn, 5, false), null);
    assert.equal(findOwnAction([turn], null, 0, false), null);
});

test("findOwnAction for the future reads the turn and ignores isInProgress", () => {
    const now = [action(1, 1, false, "ban", true)];
    const next = [action(2, 0, false, "pick", false)];
    assert.equal(findOwnAction([now, next], next, 0, true), next[0]);
    assert.equal(findOwnAction([now, next], null, 0, true), null);
});

test("bannableChampionIds drops placeholders and falls back to all champions", () => {
    assert.deepEqual(bannableChampionIds([-1], [1, 2]), [1, 2]);
    assert.deepEqual(bannableChampionIds([], [1, 2]), [1, 2]);
    assert.deepEqual(bannableChampionIds([0, 5, -1], [1, 2]), [5]);
});

test("benchChampionIds reads the new and the old bench shape", () => {
    assert.deepEqual(benchChampionIds({ benchChampions: [{ championId: 7 }] }), [7]);
    assert.deepEqual(benchChampionIds({ benchChampionIds: [3] }), [3]);
    assert.deepEqual(benchChampionIds({ benchChampions: [{ championId: 7 }], benchChampionIds: [3] }), [7]);
    assert.deepEqual(benchChampionIds({}), []);
});
