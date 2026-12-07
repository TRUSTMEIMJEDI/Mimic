/**
 * A custom game type, as listed in /lol-game-queues/v1/queues. Current clients create custom games
 * through these dedicated queues (e.g. 3110, Summoner's Rift Draft Pick); without a queue id the
 * client answers INVALID_LOBBY.
 */
export interface CustomQueue {
    id: number;
    mapId: number;
    gameMode: string;
    description: string;
    category: string;
    queueAvailability: string;
    isVisible?: boolean;
    numPlayersPerTeam?: number;
    gameTypeConfig?: { id: number };
}

// Values for POST /lol-lobby/v2/lobby/team/{team}; other spellings are rejected by the client.
export type CustomTeam = "TEAM1" | "TEAM2" | "SPECTATOR";

// Maps whose custom games we offer first, in this order: Summoner's Rift, Howling Abyss, Classic.
const MAP_ORDER = [11, 12, 453];

// Teamfight Tactics has its own lobby flow.
const HIDDEN_MAPS = [22];

/**
 * @returns the custom game types the client offers, Summoner's Rift first, then by queue id
 */
export function customQueues<Q extends CustomQueue>(queues: Q[]): Q[] {
    const rank = (mapId: number) => {
        const index = MAP_ORDER.indexOf(mapId);
        return index === -1 ? MAP_ORDER.length : index;
    };

    return queues
        .filter(q => q.category === "Custom" && q.queueAvailability === "Available" && q.isVisible !== false
            && !!q.description && !HIDDEN_MAPS.includes(q.mapId))
        .sort((a, b) => (rank(a.mapId) - rank(b.mapId)) || (a.id - b.id));
}

/**
 * @returns the maps that have custom games, in the order of `customQueues`
 */
export function customMaps(queues: CustomQueue[]): number[] {
    const maps: number[] = [];
    for (const queue of customQueues(queues)) {
        if (!maps.includes(queue.mapId)) maps.push(queue.mapId);
    }
    return maps;
}

/**
 * @returns the game type without the map and "Custom" the client puts in the queue name, e.g.
 * "SR Draft Pick Custom" becomes "Draft Pick" under the Summoner's Rift tab. In other languages
 * the type is in brackets ("SR (wybór draftowy) — niestandardowa"), which becomes "Wybór draftowy".
 */
export function gameTypeName(queue: CustomQueue): string {
    let name = queue.description
        .replace(/^(SR|Howling Abyss)\s+/i, "")
        .replace(/\s+Custom$/i, "")
        .replace(/\s+[—–]\s+\S+$/, "")
        .trim();

    const bracketed = /^\((.+)\)$/.exec(name);
    if (bracketed) name = bracketed[1].charAt(0).toUpperCase() + bracketed[1].slice(1);

    // Howling Abyss names say just "Blind" or "Draft"; match the Summoner's Rift wording.
    if (/^(Blind|Draft)$/i.test(name)) return name + " Pick";
    return name || queue.description;
}

/**
 * @returns the body for POST /lol-lobby/v2/lobby that creates a custom game of the given type
 */
export function customLobbyBody(queue: CustomQueue, name: string, password: string) {
    return {
        queueId: queue.id,
        isCustom: true,
        customGameLobby: {
            lobbyName: name.trim() || "Mimic custom game",
            lobbyPassword: password || null,
            configuration: {
                gameMode: queue.gameMode,
                mapId: queue.mapId,
                mutators: { id: queue.gameTypeConfig ? queue.gameTypeConfig.id : 1 },
                spectatorPolicy: "AllAllowed",
                teamSize: queue.numPlayersPerTeam || 5
            }
        }
    };
}

/**
 * @returns which part of the custom lobby the summoner is in, or "" if none
 */
export function customTeamOf(config: {
    customTeam100?: { summonerId: number }[],
    customTeam200?: { summonerId: number }[],
    customSpectators?: { summonerId: number }[]
}, summonerId: number): CustomTeam | "" {
    const has = (list?: { summonerId: number }[]) => !!list && list.some(x => x.summonerId === summonerId);
    if (has(config.customTeam100)) return "TEAM1";
    if (has(config.customTeam200)) return "TEAM2";
    if (has(config.customSpectators)) return "SPECTATOR";
    return "";
}
