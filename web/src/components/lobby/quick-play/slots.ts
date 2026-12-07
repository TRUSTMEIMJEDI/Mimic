/**
 * Quick Play "player slots": the two picks (position, champion, skin, runes, spells) the client asks
 * for before queueing Quick Play. They live in `localMember.playerSlots` of /lol-lobby/v2/lobby and
 * are written as a whole with PUT /lol-lobby/v1/lobby/members/localMember/player-slots.
 *
 * Everything here is pure: each change returns a new array and never touches its input.
 * This file only uses type imports so that Node can run its tests directly.
 */

export type SlotPosition = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY";

export interface PlayerSlot {
    positionPreference: string;
    championId: number;
    skinId: number;
    perks: string; // JSON string, see SlotPerks
    spell1: number;
    spell2: number;
}

export interface SlotPerks {
    perkIds: number[]; // 9 ids: 4 primary, 2 secondary, 3 stat shards. 0 if not chosen.
    perkStyle: number;
    perkSubStyle: number;
}

export const SLOT_POSITIONS: SlotPosition[] = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

export const SLOT_COUNT = 2;
export const PERK_COUNT = 9;

// Flash and Ignite, the client's defaults for a new pick.
const DEFAULT_SPELLS = [4, 14];

/**
 * Parses the `perks` string of a slot. Anything missing or unreadable comes back empty (zeros).
 */
export function parsePerks(perks: string): SlotPerks {
    let parsed: any = null;
    try {
        parsed = perks ? JSON.parse(perks) : null;
    } catch {
        parsed = null;
    }

    const ids: number[] = parsed && Array.isArray(parsed.perkIds) ? parsed.perkIds.map((x: any) => +x || 0) : [];
    while (ids.length < PERK_COUNT) ids.push(0);

    return {
        perkIds: ids.slice(0, PERK_COUNT),
        perkStyle: parsed ? +parsed.perkStyle || 0 : 0,
        perkSubStyle: parsed ? +parsed.perkSubStyle || 0 : 0
    };
}

export function stringifyPerks(perks: SlotPerks): string {
    return JSON.stringify({ perkIds: perks.perkIds, perkStyle: perks.perkStyle, perkSubStyle: perks.perkSubStyle });
}

/**
 * @returns exactly two slots. Missing slots get the first position not in use and no champion yet.
 */
export function normalizeSlots(slots: PlayerSlot[] | undefined): PlayerSlot[] {
    const ret = (slots || []).slice(0, SLOT_COUNT);

    while (ret.length < SLOT_COUNT) {
        const used = ret.map(x => x.positionPreference);
        ret.push({
            positionPreference: SLOT_POSITIONS.find(x => !used.includes(x))!,
            championId: 0,
            skinId: 0,
            perks: "",
            spell1: DEFAULT_SPELLS[0],
            spell2: DEFAULT_SPELLS[1]
        });
    }

    return ret;
}

export function updateSlot(slots: PlayerSlot[], index: number, patch: Partial<PlayerSlot>): PlayerSlot[] {
    return slots.map((slot, i) => i === index ? { ...slot, ...patch } : slot);
}

/**
 * Moves the slot to the specified position. If the other slot has that position, the two swap.
 */
export function setPosition(slots: PlayerSlot[], index: number, position: SlotPosition): PlayerSlot[] {
    const old = slots[index].positionPreference;

    return slots.map((slot, i) => {
        if (i === index) return { ...slot, positionPreference: position };
        if (slot.positionPreference === position) return { ...slot, positionPreference: old };
        return slot;
    });
}

/**
 * Changes the champion of the slot. The skin goes back to the base skin; the runes are only
 * replaced if new ones are given.
 */
export function setChampion(slots: PlayerSlot[], index: number, championId: number, perks?: string): PlayerSlot[] {
    const patch: Partial<PlayerSlot> = { championId, skinId: championId * 1000 };
    if (perks !== undefined) patch.perks = perks;

    return updateSlot(slots, index, patch);
}

/**
 * Sets the first or second summoner spell, swapping them if the spell is already in the other spot.
 */
export function setSpell(slots: PlayerSlot[], index: number, first: boolean, spellId: number): PlayerSlot[] {
    let { spell1, spell2 } = slots[index];

    if (first && spellId === spell2) {
        spell2 = spell1;
        spell1 = spellId;
    } else if (!first && spellId === spell1) {
        spell1 = spell2;
        spell2 = spellId;
    } else if (first) {
        spell1 = spellId;
    } else {
        spell2 = spellId;
    }

    return updateSlot(slots, index, { spell1, spell2 });
}

/**
 * A suggested rune page, from /lol-perks/v1/recommended-pages/champion/{id}/position/{pos}/map/{mapId}.
 */
export interface RecommendedPage {
    primaryPerkStyleId: number;
    secondaryPerkStyleId: number;
    perks: { id: number }[];
}

/**
 * Converts one of the client's suggested pages into slot perks.
 */
export function recommendedPerks(page: RecommendedPage): SlotPerks {
    return parsePerks(stringifyPerks({
        perkIds: (page.perks || []).map(x => x.id),
        perkStyle: page.primaryPerkStyleId,
        perkSubStyle: page.secondaryPerkStyleId
    }));
}

/**
 * @returns whether two sets of perks have the same trees and runes
 */
export function samePerks(a: SlotPerks, b: SlotPerks): boolean {
    return a.perkStyle === b.perkStyle && a.perkSubStyle === b.perkSubStyle
        && a.perkIds.length === b.perkIds.length && a.perkIds.every((id, i) => id === b.perkIds[i]);
}

/**
 * Converts one of the player's saved rune pages (from /lol-perks/v1/pages) into slot perks.
 * @returns null for a page without both trees and all nine runes, which a pick can't use
 */
export function savedPagePerks(page: { selectedPerkIds?: number[], primaryStyleId?: number, subStyleId?: number }): SlotPerks | null {
    const ids = page.selectedPerkIds;
    if (!Array.isArray(ids) || ids.length !== PERK_COUNT || !page.primaryStyleId || !page.subStyleId) return null;
    return { perkIds: ids.slice(), perkStyle: page.primaryStyleId, perkSubStyle: page.subStyleId };
}

/**
 * @returns whether two slot lists hold the same picks. Perks are compared by content, since the
 * client may spell the JSON differently than we sent it.
 */
export function sameSlots(a: PlayerSlot[], b: PlayerSlot[]): boolean {
    if (a.length !== b.length) return false;

    return a.every((x, i) => {
        const y = b[i];
        return x.positionPreference === y.positionPreference && x.championId === y.championId
            && x.skinId === y.skinId && x.spell1 === y.spell1 && x.spell2 === y.spell2
            && (x.perks === y.perks || stringifyPerks(parsePerks(x.perks)) === stringifyPerks(parsePerks(y.perks)));
    });
}

/**
 * Tracks the slots we sent but the client has not confirmed yet, so the newest edit stays on screen
 * (and is what the next edit builds on) while echoes of older sends or other lobby updates arrive.
 */
export class PendingSlots {
    // The newest slots we sent, or null when the client's slots are the truth.
    value: PlayerSlot[] | null = null;

    private inFlight = 0;
    private lastSeq = 0;

    // Whether any lobby update arrived since the newest send.
    private receivedSinceSend = false;

    /**
     * Call when sending slots. @returns the number to pass to done().
     */
    sent(slots: PlayerSlot[]): number {
        this.value = slots;
        this.inFlight++;
        this.receivedSinceSend = false;
        return ++this.lastSeq;
    }

    /**
     * Call when a send finished.
     */
    done(seq: number, ok: boolean) {
        this.inFlight = Math.max(0, this.inFlight - 1);

        // A failed send only matters if nothing newer replaced it.
        if (!ok && seq === this.lastSeq) {
            this.value = null;
            return;
        }

        // Everything is answered and the client already sent its slots back since: they are the truth.
        if (this.inFlight === 0 && this.receivedSinceSend) this.value = null;
    }

    /**
     * Call when the client sends the lobby's slots.
     */
    received(slots: PlayerSlot[]) {
        this.receivedSinceSend = true;
        if (this.inFlight === 0 || (this.value && sameSlots(this.value, slots))) this.value = null;
    }
}
