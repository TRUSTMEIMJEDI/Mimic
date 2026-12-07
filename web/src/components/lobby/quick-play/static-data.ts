import { type ChampionDetails, loadCDragonChampions, loadDdragon } from "@/constants";

export interface SpellDetails {
    id: string; // ddragon key, e.g. "SummonerFlash"
    key: string;
    name: string;
}

export interface Rune {
    id: number;
    icon: string;
    name?: string;
}

export interface RuneTree {
    id: number;
    icon: string;
    name?: string;
    slots: { runes: Rune[] }[];
}

/**
 * Loads the specified json file from the ddragon static data (same as champ select's loadStatic).
 */
export async function loadStatic(filename: string): Promise<any> {
    const ddragonVersion = await loadDdragon();
    return new Promise((resolve, reject) => {
        const req = new XMLHttpRequest();
        req.onreadystatechange = () => {
            if (req.readyState !== 4) return;
            if (req.status !== 200 || !req.responseText) return reject();
            resolve(JSON.parse(req.responseText));
        };
        req.open("GET", `https://ddragon.leagueoflegends.com/cdn/${ddragonVersion}/data/en_US/${filename}`, true);
        req.send();
    });
}

/**
 * Loads id -> details of every champion: ddragon, completed with CommunityDragon for champions
 * ddragon does not have yet. Calls `update` once with ddragon data and again if CommunityDragon adds any.
 */
export function loadChampionDetails(update: (details: { [id: number]: ChampionDetails }) => void) {
    loadStatic("champion.json").then(map => {
        const details: { [id: number]: ChampionDetails } = {};
        Object.keys(map.data).forEach(x => details[+map.data[x].key] = map.data[x]);
        update(details);

        loadCDragonChampions().then(summary => {
            const merged = Object.assign({}, details);
            let added = false;
            for (const champ of summary) {
                if (champ.id <= 0 || merged[champ.id]) continue;
                merged[champ.id] = { id: champ.alias, key: "" + champ.id, name: champ.name, fromCDragon: true };
                added = true;
            }
            if (added) update(merged);
        }).catch(() => { /* ddragon data is still usable */ });
    }).catch(() => { /* no icons or names, but slots still work */ });
}

/**
 * Loads id -> details of every summoner spell from ddragon.
 */
export async function loadSpellDetails(): Promise<{ [id: number]: SpellDetails }> {
    const map = await loadStatic("summoner.json");
    const details: { [id: number]: SpellDetails } = {};
    Object.keys(map.data).forEach(x => details[+map.data[x].key] = map.data[x]);
    return details;
}

/**
 * @returns the url of the specified summoner spell icon
 */
export function spellIconUrl(spell: SpellDetails | undefined, ddragonVersion: string): string {
    if (!spell) return "";
    return `https://ddragon.leagueoflegends.com/cdn/${ddragonVersion}/img/spell/${spell.id}.png`;
}

/**
 * @returns the url of a rune or rune tree icon
 */
export function runeIconUrl(runeOrTree: { icon: string } | undefined): string {
    if (!runeOrTree) return "";
    return `https://ddragon.leagueoflegends.com/cdn/img/${runeOrTree.icon}`;
}
