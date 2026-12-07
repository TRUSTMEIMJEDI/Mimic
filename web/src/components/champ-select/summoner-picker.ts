import { defineComponent, type PropType } from "vue";
import type { ChampSelectApi, ChampSelectState } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";

interface SummonerSpellMetadata {
    id: number;
    name: string;
    description: string;
    gameModes: string[];
}

export default defineComponent({
    props: {
        state: { type: Object as PropType<ChampSelectState>, required: true },
        show: { type: Boolean, default: false },
        first: { type: Boolean, default: false }
    },

    emits: ["close"],

    data() {
        return {
            // Loaded from LCU assets, contains information about which spells are available in which queues.
            summonerSpellMetadata: [] as SummonerSpellMetadata[]
        };
    },

    mounted() {
        // Load information about the summoner spells.
        this.root.request("/lol-game-data/assets/v1/summoner-spells.json").then(x => {
            if (x.status === 200) this.summonerSpellMetadata = x.content;
        });
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        champSelect(): ChampSelectApi {
            return champSelectOf(this);
        },

        /**
         * @returns the summoner spells available in this queue
         */
        availableSummoners(): SummonerSpellMetadata[] {
            const gameflow = this.champSelect.gameflowState;
            const gm = gameflow ? gameflow.gameData.queue.gameMode : "CLASSIC";
            return this.summonerSpellMetadata.filter(x => x.gameModes.indexOf(gm) !== -1);
        }
    },

    methods: {
        /**
         * Selects the specified summoner, optionally swapping the spells.
         */
        selectSummoner(id: number) {
            let first = this.state.localPlayer.spell1Id;
            let second = this.state.localPlayer.spell2Id;
            if (this.first && id === second) {
                second = first;
                first = id;
            } else if (id === first) {
                first = second;
                second = id;
            } else {
                if (this.first) first = id;
                else second = id;
            }

            this.root.request("/lol-champ-select/v1/session/my-selection", "PATCH", JSON.stringify({ spell1Id: first, spell2Id: second }));
            this.$emit("close");
        },

        /**
         * @returns the url to the icon for the specified summoner spell id
         */
        getSummonerSpellImage(id: number): string {
            const spell = this.champSelect.summonerSpellDetails[id];
            if (!spell) return "";

            return `https://ddragon.leagueoflegends.com/cdn/${this.root.ddragonVersion}/img/spell/${spell.id}.png`;
        }
    }
});
