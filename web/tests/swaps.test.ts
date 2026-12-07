import { test } from "node:test";
import assert from "node:assert/strict";
import { canUseSwap, incomingSwaps, ordinal, pickOrder, swapPath, swapWith, type SwapContract } from "../src/components/champ-select/swaps.ts";
import { shouldOpenDeclare } from "../src/components/champ-select/actions.ts";
import type { ChampSelectAction } from "../src/components/champ-select/champ-select.ts";

function swap(id: number, cellId: number, state: SwapContract["state"]): SwapContract {
    return { id, cellId, state };
}

function pick(id: number, actorCellId: number, completed = false, championId = 0): ChampSelectAction {
    return { id, actorCellId, championId, completed, type: "pick" };
}

function ban(id: number, actorCellId: number): ChampSelectAction {
    return { id, actorCellId, championId: 0, completed: false, type: "ban" };
}

test("swapWith finds the contract for a teammate's cell, tolerating a missing list", () => {
    const swaps = [swap(1, 0, "AVAILABLE"), swap(2, 3, "SENT")];
    assert.equal(swapWith(swaps, 3)?.id, 2);
    assert.equal(swapWith(swaps, 4), undefined);
    assert.equal(swapWith(undefined, 3), undefined);
});

test("canUseSwap allows requesting an available swap and cancelling a sent one only", () => {
    assert.equal(canUseSwap(swap(1, 0, "AVAILABLE")), true);
    assert.equal(canUseSwap(swap(1, 0, "SENT")), true);
    for (const state of ["RECEIVED", "BUSY", "INVALID", "ACCEPTED", "DECLINED", "CANCELLED"] as const) {
        assert.equal(canUseSwap(swap(1, 0, state)), false, state);
    }
    assert.equal(canUseSwap(undefined), false);
});

test("incomingSwaps lists received role and pick order requests", () => {
    const requests = incomingSwaps({
        positionSwaps: [swap(1, 1, "RECEIVED"), swap(2, 2, "AVAILABLE")],
        pickOrderSwaps: [swap(3, 4, "RECEIVED"), swap(4, 1, "SENT")]
    });

    assert.deepEqual(requests, [
        { kind: "position-swaps", swap: swap(1, 1, "RECEIVED") },
        { kind: "pick-order-swaps", swap: swap(3, 4, "RECEIVED") }
    ]);
    assert.deepEqual(incomingSwaps({}), []);
});

test("swapPath builds the fork's champ select swap endpoints", () => {
    assert.equal(swapPath("position-swaps", 12, "request"), "/lol-champ-select/v1/session/position-swaps/12/request");
    assert.equal(swapPath("pick-order-swaps", 7, "cancel"), "/lol-champ-select/v1/session/pick-order-swaps/7/cancel");
    assert.equal(swapPath("position-swaps", 3, "accept"), "/lol-champ-select/v1/session/position-swaps/3/accept");
    assert.equal(swapPath("pick-order-swaps", 3, "decline"), "/lol-champ-select/v1/session/pick-order-swaps/3/decline");
});

test("pickOrder counts only our team's picks in action order", () => {
    const actions = [[ban(1, 0), ban(2, 5)], [pick(3, 2)], [pick(4, 6), pick(5, 7)], [pick(6, 0), pick(7, 1)]];
    const myTeam = [0, 1, 2];
    assert.equal(pickOrder(actions, myTeam, 2), 1);
    assert.equal(pickOrder(actions, myTeam, 0), 2);
    assert.equal(pickOrder(actions, myTeam, 1), 3);
    assert.equal(pickOrder(actions, myTeam, 6), 0);
});

test("ordinal names pick positions", () => {
    assert.deepEqual([1, 2, 3, 4, 5].map(ordinal), ["1st", "2nd", "3rd", "4th", "5th"]);
    assert.equal(ordinal(0), "");
});

test("shouldOpenDeclare opens once when planning starts and our pick is undeclared", () => {
    const actions = [[ban(1, 0)], [pick(2, 0)]];
    assert.equal(shouldOpenDeclare("", "PLANNING", actions, 0), true);
    assert.equal(shouldOpenDeclare("PLANNING", "PLANNING", actions, 0), false, "only when the phase starts");
    assert.equal(shouldOpenDeclare("", "BAN_PICK", actions, 0), false);
    assert.equal(shouldOpenDeclare("", "PLANNING", [[pick(2, 0, false, 103)]], 0), false, "already declared");
    assert.equal(shouldOpenDeclare("", "PLANNING", [[pick(2, 0, true, 103)]], 0), false, "already picked");
    assert.equal(shouldOpenDeclare("", "PLANNING", [[pick(2, 1)]], 0), false, "someone else's pick");
});
