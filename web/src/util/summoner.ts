/**
 * The name fields a summoner-like object from the League client may have. Since the switch to Riot IDs,
 * `displayName` is deprecated (often empty) and `gameName` + `tagLine` are the actual name.
 */
export interface SummonerNameFields {
    gameName?: string;
    tagLine?: string;
    displayName?: string;
    summonerName?: string;
}

/**
 * @returns the short name to show for the specified summoner, e.g. "Faker"
 */
export function summonerName(summoner: SummonerNameFields | null | undefined, fallback = "Unknown"): string {
    if (!summoner) return fallback;
    return summoner.gameName || summoner.displayName || summoner.summonerName || fallback;
}

/**
 * @returns the full Riot ID of the specified summoner, e.g. "Faker#KR1", or its plain name if it has no tag
 */
export function riotId(summoner: SummonerNameFields | null | undefined, fallback = "Unknown"): string {
    if (summoner && summoner.gameName && summoner.tagLine) return summoner.gameName + "#" + summoner.tagLine;
    return summonerName(summoner, fallback);
}

/**
 * A summoner as loaded from /lol-summoner/v1/summoners/{id}, with `displayName` filled in from the Riot ID.
 */
export interface Summoner extends SummonerNameFields {
    displayName: string;
    profileIconId: number;
}

/**
 * Normalizes a summoner response so that `displayName` holds the name to show, whether the client
 * reports a Riot ID or only a legacy summoner name. Accepts a missing response (e.g. a failed request).
 */
export function normalizeSummoner(content: any): Summoner {
    const summoner = content && typeof content === "object" ? content : {};
    return { ...summoner, displayName: summonerName(summoner), profileIconId: summoner.profileIconId || 0 };
}
