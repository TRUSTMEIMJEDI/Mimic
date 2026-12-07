import type { ChampSelectAction } from "./champ-select";

/**
 * Finds the action that the player in the specified cell can act on.
 *
 * Current clients flag the live actions with `isInProgress`. With simultaneous bans or blind pick,
 * the first unfinished turn still holds our own completed action while others are choosing, and
 * the client rejects a PATCH to a completed action. So when the flag is present we only take an
 * action of ours that is in progress and not completed. Older clients (and looking ahead to the
 * next turn) fall back to our first open action in the given turn.
 */
export function findOwnAction(actions: ChampSelectAction[][], turn: ChampSelectAction[] | null, cellId: number, future: boolean): ChampSelectAction | null {
    if (!future) {
        const all = actions.flat();
        if (all.some(x => typeof x.isInProgress === "boolean")) {
            return all.find(x => x.actorCellId === cellId && x.isInProgress && !x.completed) || null;
        }
    }

    if (!turn) return null;
    return turn.find(x => x.actorCellId === cellId && !x.completed) || null;
}

/**
 * The client's bannable list can hold placeholders: during our own ban turn it is just [-1] ("no
 * ban"). Ignore those, and without any real ids fall back to every champion; the client still
 * validates the ban.
 */
export function bannableChampionIds(fromClient: number[], all: number[]): number[] {
    const real = fromClient.filter(id => id > 0);
    return real.length ? real : all;
}

/**
 * @returns the champions on the reroll bench; current clients send `benchChampions`, older ones `benchChampionIds`
 */
export function benchChampionIds(state: { benchChampions?: { championId: number }[], benchChampionIds?: number[] }): number[] {
    if (Array.isArray(state.benchChampions)) return state.benchChampions.map(x => x.championId);
    return Array.isArray(state.benchChampionIds) ? state.benchChampionIds : [];
}

/**
 * Draft starts with planning, where the client asks everyone to declare (pre-pick) a champion.
 * @returns whether the picker should open for that: the phase just became PLANNING and our pick
 * has no champion declared yet
 */
export function shouldOpenDeclare(oldPhase: string, newPhase: string, actions: ChampSelectAction[][], localCellId: number): boolean {
    if (newPhase !== "PLANNING" || oldPhase === "PLANNING") return false;
    return actions.flat().some(x => x.type === "pick" && x.actorCellId === localCellId && !x.completed && !x.championId);
}
