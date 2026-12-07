import { defineComponent, type PropType } from "vue";
import type { ChampSelectApi, ChampSelectState } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";
import { championSplashUrls } from "@/constants";
import { benchChampionIds } from "./actions";

export default defineComponent({
    props: {
        state: { type: Object as PropType<ChampSelectState>, required: true },
        show: { type: Boolean, default: false }
    },

    emits: ["close"],

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        champSelect(): ChampSelectApi {
            return champSelectOf(this);
        },

        /**
         * @returns the champions on the reroll bench
         */
        benchChampions(): number[] {
            return benchChampionIds(this.state);
        }
    },

    methods: {
        /**
         * Swaps the currently selected champion with the specified champion,
         * closing the drawer.
         */
        swapWithChampion(id: number) {
            this.root.request("/lol-champ-select/v1/session/bench/swap/" + id, "POST");
            this.$emit("close");
        },

        /**
         * @returns the background image for the specified champion
         */
        getChampionBackground(id: number) {
            const champ = this.champSelect.championDetails[id];
            if (!champ) return "background-color: transparent;";

            return "background-image: " + championSplashUrls(champ, 0) + ";";
        },

        /**
         * @returns the name of the champion with the specified id
         */
        getChampionName(id: number) {
            const champ = this.champSelect.championDetails[id];
            return champ ? champ.name : "Unknown";
        }
    }
});
