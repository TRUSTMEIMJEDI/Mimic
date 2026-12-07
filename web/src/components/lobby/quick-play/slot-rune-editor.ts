import { defineComponent } from "vue";
import { rootOf, type RootApi } from "../../root/root-api";
import type { RunePage } from "../../champ-select/champ-select";
import { parsePerks, recommendedPerks, samePerks, savedPagePerks, stringifyPerks, type RecommendedPage, type SlotPerks } from "./slots";
import { loadStatic, runeIconUrl, type Rune, type RuneTree } from "./static-data";

// The stat shard rows (offense, flex, defense) since the 2024 rework. They are not in ddragon's runesReforged.json.
const STAT_ROWS: number[][] = [
    [5008, 5005, 5007],
    [5008, 5010, 5001],
    [5011, 5013, 5001]
];

const STAT_DESCRIPTIONS: { [key: number]: string } = {
    5008: "ADAPTIVE",
    5005: "ATK SPD",
    5007: "HASTE",
    5010: "MOVE SPD",
    5001: "SCALING HP",
    5011: "HEALTH",
    5013: "TENACITY",

    // Pre-2024 shards, still present on pages that were not edited since.
    5002: "ARMOR",
    5003: "MR"
};

const CDRAGON_GAME_DATA = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/";

// Fallback icon paths, used if the League client doesn't tell us (see loadStatIcons).
const STAT_ICON_FALLBACKS: { [key: number]: string } = {
    5008: "v1/perk-images/statmods/statmodsadaptiveforceicon.png",
    5005: "v1/perk-images/statmods/statmodsattackspeedicon.png",
    5007: "v1/perk-images/statmods/statmodscdrscalingicon.png",
    5010: "v1/perk-images/statmods/statmodsmovementspeedicon.png",
    5001: "v1/perk-images/statmods/statmodshealthscalingicon.png",
    5011: "v1/perk-images/statmods/statmodshealthplusicon.png",
    5013: "v1/perk-images/statmods/statmodstenacityicon.png"
};

// A page that can be loaded into the pick: a suggestion from the client or one of the saved pages.
interface LoadablePage {
    key: string;
    name: string;
    suggested: boolean;
    perks: SlotPerks;
}

/**
 * Lobby copy of the champ select rune editor, for a Quick Play pick. It edits the pick's own runes
 * (not a saved rune page) and emits every change as the slot's `perks` string.
 */
export default defineComponent({
    props: {
        show: { type: Boolean, default: false },

        // The pick's current runes, as the slot's perks string.
        perks: { type: String, default: "" },

        // Used to ask the client for suggested pages.
        championId: { type: Number, default: 0 },
        position: { type: String, default: "" },
        mapId: { type: Number, default: 11 }
    },

    emits: ["close", "change"],

    data() {
        return {
            runes: [] as RuneTree[],
            secondaryIndex: 0,
            statRows: STAT_ROWS,

            // The runes being edited.
            page: parsePerks("") as SlotPerks,

            // The last perks string we emitted, so the echo of our own edit doesn't reset the page.
            lastEmitted: "",

            // "pages": the list of suggested and saved pages to use. "edit": the rune by rune editor.
            view: "pages" as "pages" | "edit",

            // Pages that can be loaded into the pick, suggestions first.
            loadablePages: [] as LoadablePage[],

            // Stat shard id -> icon url, loaded from the League client.
            statIcons: {} as { [key: number]: string }
        };
    },

    watch: {
        show(show: boolean) {
            if (!show) return;
            this.page = parsePerks(this.perks);
            this.secondaryIndex = 0;
            this.view = "pages";
            this.loadPages();
        },

        perks(perks: string) {
            if (perks === this.lastEmitted) return;
            this.page = parsePerks(perks);
        }
    },

    async created() {
        this.page = parsePerks(this.perks);
        this.loadStatIcons();
        this.runes = await loadStatic("runesReforged.json");
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        suggestedPages(): LoadablePage[] {
            return this.loadablePages.filter(x => x.suggested);
        },

        savedPages(): LoadablePage[] {
            return this.loadablePages.filter(x => !x.suggested);
        }
    },

    methods: {
        /**
         * @returns the rune tree for the specified id
         */
        getRuneTree(id: number): RuneTree | undefined {
            return this.runes.filter(x => x.id === id)[0];
        },

        /**
         * Loads the pages the list offers: the client's suggestions for this champion and
         * position first, then the saved rune pages that have all their runes.
         */
        async loadPages() {
            const pages: LoadablePage[] = [];

            if (this.championId && this.position) {
                const rec = await this.root.request(`/lol-perks/v1/recommended-pages/champion/${this.championId}/position/${this.position}/map/${this.mapId}`);
                if (rec.status === 200 && Array.isArray(rec.content)) {
                    (rec.content as RecommendedPage[]).forEach((x, i) => pages.push({
                        key: "rec-" + i,
                        name: "",
                        suggested: true,
                        perks: recommendedPerks(x)
                    }));
                }
            }

            const saved = await this.root.request("/lol-perks/v1/pages");
            if (saved.status === 200 && Array.isArray(saved.content)) {
                for (const x of saved.content as RunePage[]) {
                    const perks = savedPagePerks(x);
                    if (perks) pages.push({ key: "page-" + x.id, name: x.name, suggested: false, perks });
                }
            }

            this.loadablePages = pages;
        },

        /**
         * Uses the runes of the specified page for the pick.
         */
        applyPage(page: LoadablePage) {
            this.page = parsePerks(stringifyPerks(page.perks));
            this.secondaryIndex = 0;
            this.savePage();
        },

        /**
         * @returns whether the pick currently uses exactly the runes of the specified page
         */
        isCurrentPage(page: LoadablePage): boolean {
            return samePerks(this.page, page.perks);
        },

        /**
         * @returns the name shown for a page: suggestions are named after their keystone and secondary tree
         */
        pageName(page: LoadablePage, index: number): string {
            if (!page.suggested) return page.name;

            const keystone = this.findRune(page.perks.perkIds[0]);
            const secondary = this.getRuneTree(page.perks.perkSubStyle);
            if (!keystone || !keystone.name) return "Suggested " + (index + 1);
            return secondary && secondary.name ? keystone.name + " + " + secondary.name : keystone.name;
        },

        /**
         * @returns the rune with the specified id, from any tree
         */
        findRune(id: number): Rune | undefined {
            for (const tree of this.runes) {
                for (const slot of tree.slots) {
                    const rune = slot.runes.find(x => x.id === id);
                    if (rune) return rune;
                }
            }

            return undefined;
        },

        /**
         * @returns the style showing the keystone icon of the specified page
         */
        keystoneStyle(page: LoadablePage): string {
            const rune = this.findRune(page.perks.perkIds[0]);
            return rune ? this.getRuneIconStyle(rune) : "";
        },

        /**
         * @returns the style showing the secondary tree icon of the specified page
         */
        secondaryStyle(page: LoadablePage): string {
            const tree = this.getRuneTree(page.perks.perkSubStyle);
            return tree ? this.getRuneIconStyle(tree) : "";
        },

        /**
         * Sets the primary tree to the specified tree id. This clears the current choices
         * (except the stat shards) and picks the first other tree as the secondary tree.
         */
        selectPrimaryTree(id: number) {
            this.page.perkStyle = id;
            if (this.page.perkSubStyle === id || !this.page.perkSubStyle) {
                this.page.perkSubStyle = this.runes.filter(x => x.id !== id)[0].id;
            }

            this.page.perkIds = [0, 0, 0, 0, 0, 0, this.page.perkIds[6], this.page.perkIds[7], this.page.perkIds[8]];

            this.secondaryIndex = 0;
            this.savePage();
        },

        /**
         * Selects the specified primary rune in the specified slot.
         */
        selectPrimaryRune(slotIndex: number, id: number) {
            this.page.perkIds[slotIndex] = id;
            this.savePage();
        },

        /**
         * Selects the specified secondary tree. This clears the secondary runes and makes
         * sure that the same tree is not selected twice.
         */
        selectSecondaryTree(id: number) {
            if (this.page.perkStyle === id) return;

            this.page.perkSubStyle = id;
            this.page.perkIds[4] = 0;
            this.page.perkIds[5] = 0;

            this.savePage();
        },

        /**
         * Selects the specified secondary rune. This alternates so that the least
         * recently chosen secondary rune is replaced by the current choice.
         */
        selectSecondaryRune(id: number) {
            // Make sure that we are not selecting two runes from the same slot.
            const otherRune = this.page.perkIds[4 + this.secondaryIndex];
            const tree = this.getRuneTree(this.page.perkSubStyle);
            if (!tree) return;

            const slot = tree.slots.filter(x => x.runes.filter(x => x.id === id).length !== 0)[0];
            if (!slot || slot.runes.filter(x => x.id === otherRune).length) return;

            this.secondaryIndex = (this.secondaryIndex + 1) % 2;
            this.page.perkIds[4 + this.secondaryIndex] = id;

            this.savePage();
        },

        /**
         * Selects the specified stat rune in the specified slot.
         */
        selectStatRune(slotIndex: number, id: number) {
            this.page.perkIds[6 + slotIndex] = id;
            this.savePage();
        },

        /**
         * Hands the edited runes to the parent, which writes them to the slot.
         */
        savePage() {
            this.lastEmitted = stringifyPerks(this.page);
            this.$emit("change", this.lastEmitted);
        },

        /**
         * @returns the style url to the ddragon image of the specified rune or rune style
         */
        getRuneIconStyle(runeOrStyle: { icon: string }) {
            return `background-image: url(${runeIconUrl(runeOrStyle)})`;
        },

        /**
         * Loads the icon paths of the stat shards from the League client, so that they stay correct when
         * Riot changes them. Icons are served from CommunityDragon, which mirrors the client's game data.
         */
        async loadStatIcons() {
            const result = await this.root.request("/lol-game-data/assets/v1/perks.json");
            if (result.status !== 200 || !Array.isArray(result.content)) return;

            const icons: { [key: number]: string } = {};
            for (const perk of result.content as { id: number, iconPath?: string }[]) {
                if (!perk.iconPath) continue;
                icons[perk.id] = CDRAGON_GAME_DATA + perk.iconPath.replace(/^\/lol-game-data\/assets\//, "").toLowerCase();
            }

            this.statIcons = icons;
        },

        /**
         * @returns the style that shows the icon of the specified stat shard
         */
        getStatIconStyle(id: number): string {
            const url = this.statIcons[id] || (STAT_ICON_FALLBACKS[id] ? CDRAGON_GAME_DATA + STAT_ICON_FALLBACKS[id] : "");
            return url ? `background-image: url(${url})` : "";
        },

        /**
         * @return short description of what a stat is
         */
        getStatDescription(id: number) {
            return STAT_DESCRIPTIONS[id];
        }
    }
});

