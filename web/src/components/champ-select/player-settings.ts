import { defineComponent, type PropType } from "vue";
import type { ChampSelectApi, ChampSelectState } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";

import SkinPickerIcon from "../../static/skin_picker_icon.png";

export default defineComponent({
    props: {
        state: { type: Object as PropType<ChampSelectState>, required: true }
    },

    emits: ["spell", "expand", "runes", "pages", "bench", "skins"],

    data() {
        return {
            skinPickerIcon: SkinPickerIcon
        };
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        champSelect(): ChampSelectApi {
            return champSelectOf(this);
        },

        /**
         * @returns the name of the rune page in use
         */
        currentRunePageName(): string {
            const current = this.champSelect.currentRunePage;
            return current ? current.name : "Rune pages";
        },

        /**
         * @returns if we are currently able to reroll (queue allows it)
         */
        allowsReroll(): boolean {
            if (!this.champSelect.state) return false;
            return this.champSelect.state.benchEnabled;
        },

        /**
         * @returns if we have enough points to reroll
         */
        canReroll(): boolean {
            return this.allowsReroll && this.champSelect.rerollState.numberOfRolls >= 1;
        },

        /**
         * @returns the current reroll state as '(<available>/<max>)'
         */
        rerollState(): string {
            if (!this.allowsReroll) return "";
            return `(${this.champSelect.rerollState.numberOfRolls}/${this.champSelect.rerollState.maxRolls})`;
        },

        /**
         * @returns whether or not the user can pick a skin
         */
        canPickSkins(): boolean {
            return this.champSelect.hasLockedChampion;
        }
    },

    methods: {
        /**
         * @returns the url to the icon for the specified summoner spell id
         */
        getSummonerSpellImage(id: number): string {
            const spell = this.champSelect.summonerSpellDetails[id];
            if (!spell) return "";

            return `https://ddragon.leagueoflegends.com/cdn/${this.root.ddragonVersion}/img/spell/${spell.id}.png`;
        },

        /**
         * Rerolls the current champion. Does nothing if we are not able to reroll.
         */
        reroll() {
            if (!this.canReroll) return;
            this.root.request("/lol-champ-select/v1/session/my-selection/reroll", "POST");
        }
    }
});
