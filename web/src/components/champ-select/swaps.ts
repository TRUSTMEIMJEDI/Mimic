import type { ChampSelectAction } from "./champ-select";

/**
 * A possible swap with one teammate, as listed in the session's `positionSwaps`, `pickOrderSwaps`
 * and `trades` (champion trades).
 */
export interface SwapContract {
    id: number;
    cellId: number;
    // AVAILABLE: can be requested. SENT: we asked, waiting. RECEIVED: they asked us.
    // BUSY / INVALID: not possible right now. ACCEPTED / DECLINED / CANCELLED: finished.
    state: "AVAILABLE" | "SENT" | "RECEIVED" | "BUSY" | "INVALID" | "ACCEPTED" | "DECLINED" | "CANCELLED";
}

// The session endpoints these swaps live under: /lol-champ-select/v1/session/{kind}/{id}/{verb}.
export type SwapKind = "position-swaps" | "pick-order-swaps";
export type SwapVerb = "request" | "cancel" | "accept" | "decline";

export interface IncomingSwap {
    kind: SwapKind;
    swap: SwapContract;
}

/**
 * @returns the swap with the teammate in the specified cell, if the client offers one
 */
export function swapWith(swaps: SwapContract[] | undefined, cellId: number): SwapContract | undefined {
    return (swaps || []).find(x => x.cellId === cellId);
}

/**
 * @returns whether the swap can be requested (AVAILABLE) or cancelled (SENT) by us
 */
export function canUseSwap(swap: SwapContract | undefined): boolean {
    return !!swap && (swap.state === "AVAILABLE" || swap.state === "SENT");
}

/**
 * @returns the swap requests from teammates that wait for our answer, role swaps first
 */
export function incomingSwaps(state: { positionSwaps?: SwapContract[], pickOrderSwaps?: SwapContract[] }): IncomingSwap[] {
    const received = (kind: SwapKind, swaps: SwapContract[] | undefined) =>
        (swaps || []).filter(x => x.state === "RECEIVED").map(swap => ({ kind, swap }));
    return received("position-swaps", state.positionSwaps).concat(received("pick-order-swaps", state.pickOrderSwaps));
}

/**
 * @returns the client endpoint to request, cancel, accept or decline the swap
 */
export function swapPath(kind: SwapKind, id: number, verb: SwapVerb): string {
    return "/lol-champ-select/v1/session/" + kind + "/" + id + "/" + verb;
}

/**
 * @returns when the player in the cell picks within their team (1 = first), or 0 if they have no pick
 */
export function pickOrder(actions: ChampSelectAction[][], teamCellIds: number[], cellId: number): number {
    const order: number[] = [];
    for (const action of actions.flat()) {
        if (action.type === "pick" && teamCellIds.includes(action.actorCellId) && !order.includes(action.actorCellId)) {
            order.push(action.actorCellId);
        }
    }
    return order.indexOf(cellId) + 1;
}

/**
 * @returns "1st", "2nd", ... for the specified position, or "" for 0
 */
export function ordinal(n: number): string {
    if (n <= 0) return "";
    return n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th");
}
