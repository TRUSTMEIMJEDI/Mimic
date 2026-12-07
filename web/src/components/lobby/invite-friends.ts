import type { InvitationMetadata, LobbyMember } from "./lobby";

/**
 * A friend from /lol-chat/v1/friends (only the fields we use).
 */
export interface ChatFriend {
    summonerId: number;
    gameName: string;
    name: string;
    icon: number;
    availability: string; // chat, away, dnd, mobile, offline
    product: string; // e.g. league_of_legends
}

/**
 * One invitable row in the invite overlay.
 */
export interface InviteRow {
    summonerId: number;
    name: string;
    iconId: number | null;
    status: string; // "Online", "Away", "Busy", or "" for suggestions
}

const AVAILABILITY_ORDER: { [availability: string]: number } = { chat: 0, away: 1, dnd: 2 };
const AVAILABILITY_LABEL: { [availability: string]: string } = { chat: "Online", away: "Away", dnd: "Busy" };

/**
 * @returns the summoner ids that should not be offered for an invite: lobby members and players
 * with a pending or accepted invite
 */
export function excludedInviteIds(state: {
    members: Pick<LobbyMember, "summonerId">[];
    invitations: Pick<InvitationMetadata, "toSummonerId" | "state">[];
}): number[] {
    return state.members.map(x => x.summonerId)
        .concat(state.invitations.filter(x => x.state === "Pending" || x.state === "Accepted").map(x => x.toSummonerId));
}

/**
 * @returns the friends that are in League and online, away or busy, minus the excluded ids,
 * sorted Online, Away, Busy and then by name
 */
export function invitableFriends(friends: ChatFriend[] | null | undefined, excluded: number[]): InviteRow[] {
    if (!Array.isArray(friends)) return [];

    return friends
        .filter(x => x.summonerId && x.product === "league_of_legends" && AVAILABILITY_ORDER[x.availability] !== undefined
            && !excluded.includes(x.summonerId))
        .map(x => ({
            row: {
                summonerId: x.summonerId,
                name: x.gameName || x.name || "Friend",
                iconId: typeof x.icon === "number" && x.icon >= 0 ? x.icon : null,
                status: AVAILABILITY_LABEL[x.availability]
            },
            order: AVAILABILITY_ORDER[x.availability]
        }))
        .sort((a, b) => a.order - b.order || a.row.name.localeCompare(b.row.name, undefined, { sensitivity: "base" }))
        .map(x => x.row);
}
