import { defineComponent, type PropType } from "vue";
import type { ChampSelectApi, ChampSelectState, RunePage } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";
import { runeIconUrl, type Rune, type RuneTree } from "../lobby/quick-play/static-data";
import { pageMatches, suggestionPageBody, suggestionPosition, temporaryPage, type SuggestedPage } from "./suggested-runes";

/**
 * Lists the rune pages to use in champ select: the client's suggestions for the champion and
 * position first, then the saved pages, each with its keystone and secondary tree icon.
 */
export default defineComponent({
    props: {
        state: { type: Object as PropType<ChampSelectState>, required: true },
        show: { type: Boolean, default: false }
    },

    emits: ["close", "edit"],

    data() {
        return {
            runes: [] as RuneTree[],
            suggestions: [] as SuggestedPage[],

            // The champion the suggestions were loaded for, so they reload when it changes.
            suggestionsFor: 0,
            loadingSuggestions: false,

            // A suggestion being applied, so it isn't sent twice.
            applying: -1
        };
    },

    async created() {
        this.runes = await this.champSelect.loadStatic("runesReforged.json");
    },

    watch: {
        show(show: boolean) {
            if (show) this.loadSuggestions();
        },

        championId() {
            if (this.show) this.loadSuggestions();
        }
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        champSelect(): ChampSelectApi {
            return champSelectOf(this);
        },

        /**
         * @returns the champion we picked or are hovering, or 0
         */
        championId(): number {
            const member = this.state.localPlayer;
            if (!member) return 0;

            const act = this.champSelect.getActions(member);
            return (act ? act.championId : 0) || member.championId || member.championPickIntent || 0;
        },

        championName(): string {
            const details = this.champSelect.championDetails[this.championId];
            return details ? details.name : "";
        },

        pages(): RunePage[] {
            return this.champSelect.runePages;
        }
    },

    methods: {
        /**
         * Asks the client for the suggested pages for our champion and position.
         */
        async loadSuggestions() {
            const championId = this.championId;
            this.suggestionsFor = championId;
            if (!championId) {
                this.suggestions = [];
                return;
            }

            this.loadingSuggestions = true;
            try {
                // Blind pick has no assigned position: use the champion's usual one, like the client.
                let position = suggestionPosition(this.state.localPlayer.assignedPosition);
                if (!position) {
                    const usual = await this.root.request("/lol-perks/v1/recommended-pages-position/champion/" + championId);
                    position = usual.status === 200 && typeof usual.content === "string" ? usual.content : "NONE";
                }

                const mapId = this.champSelect.gameflowState ? this.champSelect.gameflowState.map.id : 11;
                const result = await this.root.request(`/lol-perks/v1/recommended-pages/champion/${championId}/position/${position}/map/${mapId}`);

                // The champion changed while this loaded: a newer load is on its way.
                if (this.suggestionsFor !== championId) return;
                this.suggestions = result.status === 200 && Array.isArray(result.content) ? result.content : [];
            } finally {
                if (this.suggestionsFor === championId) this.loadingSuggestions = false;
            }
        },

        /**
         * Uses a suggestion the way the client does: as the temporary page, which doesn't take one
         * of the saved page slots. Overwrites the temporary page if there already is one.
         */
        async applySuggestion(suggestion: SuggestedPage, index: number) {
            if (this.applying !== -1) return;
            this.applying = index;

            try {
                const keystone = this.findRune(suggestion.perks[0] ? suggestion.perks[0].id : 0);
                const keystoneName = (suggestion.keystone && suggestion.keystone.name) || (keystone && keystone.name) || "Runes";
                const name = this.championName ? this.championName + " - " + keystoneName : keystoneName;
                const body = suggestionPageBody(suggestion, index, name);

                const temp = temporaryPage(this.pages);
                const result = temp
                    ? await this.root.request("/lol-perks/v1/pages/" + temp.id, "PUT", JSON.stringify({ ...body, id: temp.id }))
                    : await this.root.request("/lol-perks/v1/pages", "POST", JSON.stringify(body));

                if (result.status >= 400) {
                    const message = result.content && result.content.message;
                    this.root.showNotification("Could not use the suggested runes" + (message ? ": " + message : "."));
                    return;
                }

                const id = result.content && result.content.id ? result.content.id : temp ? temp.id : 0;
                if (id) this.champSelect.useRunePage(id);
            } finally {
                this.applying = -1;
            }
        },

        isCurrent(page: RunePage): boolean {
            return !!this.champSelect.currentRunePage && this.champSelect.currentRunePage.id === page.id;
        },

        isSuggestionInUse(suggestion: SuggestedPage): boolean {
            return pageMatches(this.champSelect.currentRunePage, suggestion);
        },

        /**
         * @returns the name of a suggestion: its keystone and secondary tree
         */
        suggestionName(suggestion: SuggestedPage, index: number): string {
            const keystone = this.findRune(suggestion.perks[0] ? suggestion.perks[0].id : 0);
            const secondary = this.findTree(suggestion.secondaryPerkStyleId);
            if (!keystone || !keystone.name) return "Suggested " + (index + 1);
            return secondary && secondary.name ? keystone.name + " + " + secondary.name : keystone.name;
        },

        findTree(id: number): RuneTree | undefined {
            return this.runes.find(x => x.id === id);
        },

        findRune(id: number): Rune | undefined {
            for (const tree of this.runes) {
                for (const slot of tree.slots) {
                    const rune = slot.runes.find(x => x.id === id);
                    if (rune) return rune;
                }
            }

            return undefined;
        },

        iconStyle(runeOrTree: { icon: string } | undefined): string {
            return runeOrTree ? `background-image: url(${runeIconUrl(runeOrTree)})` : "";
        }
    }
});
