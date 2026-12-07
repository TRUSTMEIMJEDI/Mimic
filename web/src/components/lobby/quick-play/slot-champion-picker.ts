import { defineComponent, type PropType } from "vue";
import { rootOf, type RootApi } from "../../root/root-api";
import { type ChampionDetails, championIconUrl } from "@/constants";

interface OwnedChampion {
    id: number;
    freeToPlay: boolean;
    ownership: { owned: boolean, rental?: { rented: boolean } };
}

/**
 * Lobby copy of the champ select champion picker, for a Quick Play pick. Lists the champions you can
 * play and emits the one you tap; the parent writes it to the slot.
 */
export default defineComponent({
    props: {
        show: { type: Boolean, default: false },
        championDetails: { type: Object as PropType<{ [id: number]: ChampionDetails }>, required: true },

        // Champion of the pick being edited.
        selected: { type: Number, default: 0 },

        // Champion of the other pick, which can't be chosen twice.
        taken: { type: Number, default: 0 }
    },

    emits: ["close", "select"],

    data() {
        return {
            // Champions the current user can play (owned, rented or free this week).
            playableChampions: [] as number[],
            searchTerm: ""
        };
    },

    watch: {
        // Reload when opened, since free champions and purchases can change while the lobby is open.
        show(show: boolean) {
            if (show) this.loadChampions();
        }
    },

    created() {
        this.loadChampions();
    },

    mounted() {
        const input = this.$refs.searchInput as HTMLInputElement;
        input.addEventListener("focus", () => {
            document.body.classList.add("in-input");
        });

        input.addEventListener("blur", () => {
            document.body.classList.remove("in-input");
        });
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        /**
         * @returns the champions that can be picked, filtered by the search term and sorted by name
         */
        selectableChampions(): number[] {
            const details = this.championDetails;

            return this.playableChampions
                .filter(x => x !== this.taken)
                .filter(x => details[x] && details[x].name.toLowerCase().includes(this.searchTerm.toLowerCase()))
                .sort((a, b) => details[a].name.localeCompare(details[b].name));
        }
    },

    methods: {
        /**
         * Loads the champions this account can play. A one-shot request, because champ select
         * may observe champion paths and only one observer per path is allowed.
         */
        async loadChampions() {
            const result = await this.root.request("/lol-champions/v1/owned-champions-minimal");
            if (result.status !== 200 || !Array.isArray(result.content)) return;

            this.playableChampions = (result.content as OwnedChampion[])
                // Ids from 10000 up are mode-specific variants (e.g. 60001 "Jade_Annie" for Classic), not Quick Play champions.
                .filter(x => x.id > 0 && x.id < 10000)
                .filter(x => (x.ownership.owned || x.freeToPlay || (x.ownership.rental && x.ownership.rental.rented)))
                .map(x => x.id);
        },

        selectChampion(championId: number) {
            if (championId === this.selected) return;
            this.$emit("select", championId);
        },

        /**
         * @returns the path to the icon of the specified champion
         */
        getChampionImage(id: number) {
            const champ = this.championDetails[id];
            if (!champ) return "";

            return championIconUrl(champ, this.root.ddragonVersion);
        },

        /**
         * @returns the name for the specified champion
         */
        championName(id: number) {
            const entry = this.championDetails[id];
            return entry ? entry.name : "???";
        }
    }
});
