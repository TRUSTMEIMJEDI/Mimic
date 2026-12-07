import { defineComponent } from "vue";
import type { ChampSelectApi, RunePage } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";

interface Rune {
    id: number;
    icon: string;
}

interface RuneSlot {
    runes: Rune[];
}

interface RuneTree {
    id: number;
    icon: string;
    slots: RuneSlot[];
}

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

export default defineComponent({
    props: {
        show: { type: Boolean, default: false }
    },

    emits: ["close"],

    data() {
        return {
            runes: [] as RuneTree[],
            secondaryIndex: 0,
            statRows: STAT_ROWS,

            // Stat shard id -> icon url, loaded from the League client.
            statIcons: {} as { [key: number]: string }
        };
    },

    async created() {
        this.loadStatIcons();
        this.runes = await this.champSelect.loadStatic("runesReforged.json");
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        champSelect(): ChampSelectApi {
            return champSelectOf(this);
        },

        /**
         * @returns the rune pages that can be edited
         */
        editablePages(): RunePage[] {
            return this.champSelect.runePages.filter(x => x.isEditable);
        },

        /**
         * @returns the page currently selected, unless there are none
         */
        currentPage(): RunePage | undefined {
            const page = this.champSelect.currentRunePage;
            return page && page.isEditable ? page : undefined;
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
         * Sets the primary tree of the current rune page to the specified tree id.
         * This will clear any of the current selections the user has made so far.
         * This will select the first tree that is not the selected tree as the
         * secondary tree, which will be precision most of the time.
         */
        selectPrimaryTree(id: number) {
            if (!this.currentPage) return;
            this.currentPage.primaryStyleId = id;
            this.currentPage.subStyleId = this.runes.filter(x => x.id !== id)[0].id;

            // Reset all runes except the stat shards.
            this.currentPage.selectedPerkIds = [0, 0, 0, 0, 0, 0, this.currentPage.selectedPerkIds[6], this.currentPage.selectedPerkIds[7], this.currentPage.selectedPerkIds[8]];

            this.secondaryIndex = 0;
            this.savePage();
        },

        /**
         * Selects the specified primary rune in the specified slot.
         */
        selectPrimaryRune(slotIndex: number, id: number) {
            if (!this.currentPage) return;

            this.currentPage.selectedPerkIds[slotIndex] = id;
            this.savePage();
        },

        /**
         * Selects the specified secondary tree. This will clear all of the
         * currently selected secondary runes and check that the same tree is
         * not selected twice.
         */
        selectSecondaryTree(id: number) {
            if (!this.currentPage) return;
            if (this.currentPage.primaryStyleId === id) return;

            this.currentPage.subStyleId = id;
            this.currentPage.selectedPerkIds[4] = 0;
            this.currentPage.selectedPerkIds[5] = 0;

            this.savePage();
        },

        /**
         * Selects the specified secondary rune. This alternates so that the least
         * recently chosen secondary rune is replaced by the current choice.
         */
        selectSecondaryRune(id: number) {
            if (!this.currentPage) return;

            // Make sure that we are not selecting two runes from the same slot.
            const otherRune = this.currentPage.selectedPerkIds[4 + this.secondaryIndex];
            const tree = this.getRuneTree(this.currentPage.subStyleId);
            if (!tree) return;

            const slot = tree.slots.filter(x => x.runes.filter(x => x.id === id).length !== 0)[0];
            if (slot.runes.filter(x => x.id === otherRune).length) return;

            this.secondaryIndex = (this.secondaryIndex + 1) % 2;
            this.currentPage.selectedPerkIds[4 + this.secondaryIndex] = id;

            this.savePage();
        },

        /**
         * Selects the specified stat rune in the specified slot.
         */
        selectStatRune(slotIndex: number, id: number) {
            if (!this.currentPage) return;

            this.currentPage.selectedPerkIds[6 + slotIndex] = id;
            this.savePage();
        },

        /**
         * Creates a new rune page and makes it the current selected page.
         */
        async addPage() {
            const rsp: RunePage = (await this.root.request("/lol-perks/v1/pages", "POST", JSON.stringify({
                name: "Rune Page " + (this.champSelect.runePages.length + 1),
                primaryStyleId: this.runes[0].id,
                secondaryStyleId: this.runes[1].id,
                selectedPerkIds: [0, 0, 0, 0, 0, 0, 0, 0, 0]
            }))).content;

            this.champSelect.runePages.push(rsp);
            this.champSelect.runePages.forEach(x => x.isActive = x.id === rsp.id);
            this.root.request("/lol-perks/v1/currentpage", "PUT", "" + rsp.id);
        },

        /**
         * Saves the current page, overwriting the LCU version. This does not check if
         * there were any changes made before saving, so only call this when you are sure
         * that new changes need to be committed.
         */
        savePage() {
            if (!this.currentPage) return;

            this.root.request("/lol-perks/v1/pages/" + this.currentPage.id, "PUT", JSON.stringify(this.currentPage));
        },

        /**
         * Deletes the current page. The LCU will automatically select a different page for us.
         */
        removePage() {
            const page = this.currentPage;
            if (!page) return;
            if (!confirm("Delete the rune page \"" + page.name + "\"? This cannot be undone.")) return;

            this.root.request("/lol-perks/v1/pages/" + page.id, "DELETE");
            this.champSelect.runePages = this.champSelect.runePages.filter(x => x.id !== page.id);
        },

        /**
         * @returns the style url to the ddragon image of the specified rune or rune style
         */
        getRuneIconStyle(runeOrStyle: { icon: string }) {
            return `background-image: url(https://ddragon.leagueoflegends.com/cdn/img/${runeOrStyle.icon})`;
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
