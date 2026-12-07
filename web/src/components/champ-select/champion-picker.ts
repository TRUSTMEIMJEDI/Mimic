import { defineComponent, type PropType } from "vue";
import type { ChampSelectAction, ChampSelectApi, ChampSelectState } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";
import { championIconUrl } from "@/constants";

export default defineComponent({
    props: {
        state: { type: Object as PropType<ChampSelectState>, required: true },
        show: { type: Boolean, default: false }
    },

    emits: ["close"],

    data() {
        return {
            // List of champions that the current user can select. Includes banned champions.
            pickableChampions: [] as number[],

            // List of champions that the current user can ban. Includes already banned champions.
            bannableChampions: [] as number[],

            searchTerm: ""
        };
    },

    created() {
        // Observe the list of pickable and bannable champions. These are filtered and sorted by name in
        // `selectableChampions`, so that champions show up even if their static data finishes loading later.
        this.root.observe("/lol-champ-select/v1/pickable-champion-ids", result => {
            if (result.status === 200) this.pickableChampions = result.content;
        });

        this.root.observe("/lol-champ-select/v1/bannable-champion-ids", result => {
            if (result.status === 200) this.bannableChampions = result.content;
        });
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

    unmounted() {
        this.root.unobserve("/lol-champ-select/v1/pickable-champion-ids");
        this.root.unobserve("/lol-champ-select/v1/bannable-champion-ids");
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        champSelect(): ChampSelectApi {
            return champSelectOf(this);
        },

        /**
         * @returns the list of champion ids currently "selectable"
         */
        selectableChampions(): number[] {
            if (!this.state) return [];
            const details = this.champSelect.championDetails;
            const currentTurn = this.champSelect.currentTurn;
            const isCurrentlyBanning = !!currentTurn && currentTurn.filter(x => x.type === "ban" && x.actorCellId === this.state.localPlayerCellId && !x.completed).length > 0;

            const allActions = (<ChampSelectAction[]>[]).concat(...this.state.actions);
            const bannedChamps = allActions.filter(x => x.type === "ban" && x.completed).map(x => x.championId);
            const selectable = (isCurrentlyBanning ? this.bannableChampions : this.pickableChampions).filter(x => bannedChamps.indexOf(x) === -1);

            return selectable
                .filter(x => details[x] && details[x].name.toLowerCase().includes(this.searchTerm.toLowerCase()))
                .sort((a, b) => details[a].name.localeCompare(details[b].name));
        },

        /**
         * @returns the header shown at the top of the prompt
         */
        header(): string {
            const act = this.champSelect.getActions(this.state.localPlayer);
            if (!act && this.firstUncompletedPickAction) return "Declare Your Champion!";
            if (!act || act.type !== "ban") return "Pick a Champion";
            return "Ban a Champion";
        },

        /**
         * @returns the type of the finish button
         */
        buttonType(): string {
            const act = this.champSelect.getActions(this.state.localPlayer);
            if (!act || act.type !== "ban") return "confirm";
            return "deny";
        },

        /**
         * @returns the text of the finish button
         */
        buttonText(): string {
            const act = this.champSelect.getActions(this.state.localPlayer);
            if (!act || act.type !== "ban") return "Pick!";
            return "Ban!";
        },

        /**
         * @returns if we can complete the current action (e.g. lock in or ban)
         */
        canCompleteAction(): boolean {
            const act = this.champSelect.getActions(this.state.localPlayer);
            return !!(act && !act.completed && this.selectedChampion);
        },

        /**
         * @returns the id of the champion currently selected or hovered
         */
        selectedChampion(): number {
            const act = this.champSelect.getActions(this.state.localPlayer);
            if (act) return act.championId;

            const firstUncompletedPick = this.firstUncompletedPickAction;
            if (firstUncompletedPick) return firstUncompletedPick.championId;

            return 0;
        },

        /**
         * Gets the first uncompleted pick action for the current player,
         * or undefined if there is no such action.
         */
        firstUncompletedPickAction(): ChampSelectAction | undefined {
            const allActions = (<ChampSelectAction[]>[]).concat(...this.state.actions);
            return allActions.filter(x => x.type === "pick" && x.actorCellId === this.state.localPlayerCellId && !x.completed)[0];
        }
    },

    methods: {
        /**
         * Selects the specified champion for the current action.
         */
        selectChampion(championId: number) {
            const act = this.champSelect.getActions(this.state.localPlayer);
            if (!act) return this.hoverChampion(championId);
            this.root.request("/lol-champ-select/v1/session/actions/" + act.id, "PATCH", JSON.stringify({ championId }));
        },

        /**
         * Hovers the specified champion, by changing the champion of
         * the first uncompleted pick action for the current player.
         * Does nothing if there is no action to pick for.
         */
        hoverChampion(championId: number) {
            const firstUncompletedPick = this.firstUncompletedPickAction;
            if (!firstUncompletedPick) return;
            this.root.request("/lol-champ-select/v1/session/actions/" + firstUncompletedPick.id, "PATCH", JSON.stringify({ championId }));
        },

        /**
         * Completes the current action and dismisses the picker.
         */
        completeAction() {
            const act = this.champSelect.getActions(this.state.localPlayer)!;
            this.root.request("/lol-champ-select/v1/session/actions/" + act.id, "PATCH", JSON.stringify({
                championId: act.championId,
                completed: true
            }));
            this.$emit("close");
        },

        /**
         * @returns the path to the icon of the specified champion
         */
        getChampionImage(id: number) {
            const champ = this.champSelect.championDetails[id];
            if (!champ) return "";

            return championIconUrl(champ, this.root.ddragonVersion);
        },

        /**
         * @returns the name for the specified champion
         */
        championName(id: number) {
            const entry = this.champSelect.championDetails[id];
            return entry ? entry.name : "???";
        }
    }
});
