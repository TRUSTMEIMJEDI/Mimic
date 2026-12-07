import type { RunePage } from "./champ-select";

/**
 * A rune page the client suggests for a champion and position, from
 * /lol-perks/v1/recommended-pages/champion/{id}/position/{pos}/map/{mapId}.
 */
export interface SuggestedPage {
    primaryPerkStyleId: number;
    secondaryPerkStyleId: number;
    perks: { id: number }[];
    keystone?: { id: number, name?: string };
    recommendationId?: string;
    recommendationChampionId?: number;
    isRecommendationOverride?: boolean;
}

/**
 * @returns the position to ask suggestions for: the assigned position in upper case, or "" in blind pick
 */
export function suggestionPosition(assigned: string | undefined): string {
    return (assigned || "").toUpperCase();
}

/**
 * The client applies a suggestion as a temporary page, which doesn't use one of the saved page slots.
 * @returns that page, if there is one
 */
export function temporaryPage(pages: RunePage[]): RunePage | undefined {
    return pages.find(x => x.isTemporary);
}

/**
 * @returns the page to create (or to overwrite the temporary page with) for a suggestion, like the client
 */
export function suggestionPageBody(suggestion: SuggestedPage, index: number, name: string) {
    return {
        name,
        primaryStyleId: suggestion.primaryPerkStyleId,
        subStyleId: suggestion.secondaryPerkStyleId,
        selectedPerkIds: suggestion.perks.map(x => x.id),
        current: true,
        isTemporary: true,
        runeRecommendationId: suggestion.recommendationId || "",
        recommendationChampionId: suggestion.recommendationChampionId || 0,
        recommendationIndex: index,
        isRecommendationOverride: !!suggestion.isRecommendationOverride
    };
}

/**
 * @returns whether the page has exactly the trees and runes of the suggestion
 */
export function pageMatches(page: { primaryStyleId: number, subStyleId: number, selectedPerkIds: number[] } | null, suggestion: SuggestedPage): boolean {
    if (!page || page.primaryStyleId !== suggestion.primaryPerkStyleId || page.subStyleId !== suggestion.secondaryPerkStyleId) return false;
    const ids = suggestion.perks.map(x => x.id);
    return page.selectedPerkIds.length === ids.length && page.selectedPerkIds.every((id, i) => id === ids[i]);
}
