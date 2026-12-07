/** Arena's game mode name in the client. */
export const ARENA_GAME_MODE = "CHERRY";

export interface ArenaLayout {
    teams: number; // teams in the lobby
    size: number;  // seats (players) per team
}

/**
 * Teams and seats per team for each Arena queue, from the League client's own lobby
 * (QUEUE_ID_TO_MULTITEAM_LOBBY_CONFIG). Queue 1750, Arena 3x6, is six teams of three.
 */
export const ARENA_LAYOUTS: { [queueId: number]: ArenaLayout } = {
    1700: { teams: 8, size: 2 }, 1704: { teams: 2, size: 2 }, 1710: { teams: 8, size: 2 },
    1720: { teams: 8, size: 2 }, 1740: { teams: 6, size: 3 }, 1741: { teams: 5, size: 2 },
    1742: { teams: 6, size: 2 }, 1744: { teams: 7, size: 2 }, 1750: { teams: 6, size: 3 },
    1756: { teams: 2, size: 3 }, 1759: { teams: 3, size: 3 }, 1762: { teams: 4, size: 3 },
    1765: { teams: 5, size: 3 }, 1767: { teams: 8, size: 2 }
};

// Arena queues with teams of three in the client's champion select; the others use pairs.
const ARENA_TRIO_QUEUES = [1740, 1750, 1751, 1753, 1756, 1759, 1762, 1765];

/**
 * @returns the teams and seats of the Arena queue, or null if it is not a known Arena queue
 */
export function arenaLayout(queueId: number): ArenaLayout | null {
    return Object.prototype.hasOwnProperty.call(ARENA_LAYOUTS, queueId) ? ARENA_LAYOUTS[queueId] : null;
}

/**
 * @returns players per team in the Arena queue's champion select: three in trio queues, else two
 */
export function arenaTeamSize(queueId: number): number {
    const layout = arenaLayout(queueId);
    if (layout) return layout.size;
    return ARENA_TRIO_QUEUES.includes(queueId) ? 3 : 2;
}

/**
 * @returns `layout.teams` rows of `layout.size` seats, each holding the member sitting there or null.
 * Team (`subteamIndex`) and seat (`intraSubteamPosition`) numbers start at 1, as in the League client.
 * Members without a seat, or with one outside the layout, are left out.
 */
export function arenaSeats<M extends { subteamIndex?: number | null, intraSubteamPosition?: number | null }>(members: M[], layout: ArenaLayout): (M | null)[][] {
    const rows: (M | null)[][] = [];
    for (let team = 0; team < layout.teams; team++) rows.push(new Array<M | null>(layout.size).fill(null));

    for (const member of members) {
        const team = member.subteamIndex || 0, seat = member.intraSubteamPosition || 0;
        if (team < 1 || seat < 1 || team > layout.teams || seat > layout.size) continue;
        rows[team - 1][seat - 1] = member;
    }

    return rows;
}

/**
 * Splits Arena's single champion select team into its small teams: cells 0-2, 3-5, ... for trios.
 * @returns the non-empty teams in order, each ordered by cell
 */
export function splitTeams<T extends { cellId: number }>(team: T[], size: number): T[][] {
    const groups = new Map<number, T[]>();
    for (const member of team) {
        const index = Math.floor(member.cellId / size);
        if (!groups.has(index)) groups.set(index, []);
        groups.get(index)!.push(member);
    }

    return [...groups.keys()].sort((a, b) => a - b)
        .map(index => groups.get(index)!.sort((a, b) => a.cellId - b.cellId));
}

// Arena's Bravery option: the client picks a random champion for you, for bonus gold.
export const BRAVERY_CHAMPION_ID = -3;

// "None": ban nothing. The client offers it first in Arena's ban list.
export const NO_BAN_CHAMPION_ID = -1;

/**
 * @returns the name of Bravery or None, which are not champions in ddragon, or "" for other ids
 */
export function specialChampionName(id: number): string {
    if (id === BRAVERY_CHAMPION_ID) return "Bravery";
    if (id === NO_BAN_CHAMPION_ID) return "None";
    return "";
}
