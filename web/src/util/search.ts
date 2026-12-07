/**
 * Lower-cases a name or search text, strips accents and drops everything but letters and digits,
 * so "kaisa" finds "Kai'Sa", "chogath" finds "Cho'Gath" and "nunu" finds "Nunu & Willump".
 */
export function normalizeSearch(text: string): string {
    return (text || "").normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * @returns whether any of the candidates contains the search text (an empty search matches everything)
 */
export function matchesSearch(query: string, ...candidates: string[]): boolean {
    const needle = normalizeSearch(query);
    return !needle || candidates.some(candidate => normalizeSearch(candidate).includes(needle));
}
