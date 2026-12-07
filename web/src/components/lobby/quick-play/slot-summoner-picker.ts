import { defineComponent, type PropType } from "vue";
import { rootOf, type RootApi } from "../../root/root-api";
import { type SpellDetails, spellIconUrl } from "./static-data";

interface SummonerSpellMetadata {
    id: number;
    name: string;
    description: string;
    gameModes: string[];
}

/**
 * Lobby copy of the champ select summoner spell picker, for a Quick Play pick. Emits the spell you
 * tap; the parent puts it in the first or second spot (swapping like champ select).
 */
export default defineComponent({
    props: {
        show: { type: Boolean, default: false },
        first: { type: Boolean, default: false },

        // Game mode of the lobby (SWIFTPLAY for Quick Play), used to filter the spells.
        gameMode: { type: String, default: "CLASSIC" },
        spellDetails: { type: Object as PropType<{ [id: number]: SpellDetails }>, required: true }
    },

    emits: ["close", "select"],

    data() {
        return {
            // Loaded from LCU assets, contains information about which spells are available in which queues.
            summonerSpellMetadata: [] as SummonerSpellMetadata[]
        };
    },

    mounted() {
        this.root.request("/lol-game-data/assets/v1/summoner-spells.json").then(x => {
            if (x.status === 200) this.summonerSpellMetadata = x.content;
        });
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        /**
         * @returns the summoner spells available in this game mode (or in Classic if the mode has none listed)
         */
        availableSummoners(): SummonerSpellMetadata[] {
            const forMode = (gm: string) => this.summonerSpellMetadata.filter(x => x.gameModes.indexOf(gm) !== -1);
            const spells = forMode(this.gameMode);
            return spells.length ? spells : forMode("CLASSIC");
        }
    },

    methods: {
        selectSummoner(id: number) {
            this.$emit("select", id);
        },

        /**
         * @returns the url to the icon for the specified summoner spell id
         */
        getSummonerSpellImage(id: number): string {
            return spellIconUrl(this.spellDetails[id], this.root.ddragonVersion);
        }
    }
});
