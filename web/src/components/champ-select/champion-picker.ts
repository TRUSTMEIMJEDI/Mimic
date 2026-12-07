import { defineComponent, type PropType } from "vue";
import type { ChampSelectAction, ChampSelectApi, ChampSelectState } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type Result, type RootApi } from "../root/root-api";
import { championIconUrl } from "@/constants";
import { matchesSearch } from "@/util/search";
import { bannableChampionIds } from "./actions";
import { BRAVERY_CHAMPION_ID, NO_BAN_CHAMPION_ID, specialChampionName } from "../lobby/arena";
import BraveryIcon from "../../static/bravery.png";

// The no-ban icon. It is not included in ddragon.
const NO_BAN_ICON = "https://raw.communitydragon.org/8.1/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png";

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

            // ARAM: Mayhem offers a small subset of champions instead of the full pool. Empty otherwise.
            subsetChampions: [] as number[],

            searchTerm: "",

            // Champion we tapped that the client has not confirmed yet, shown as selected right away.
            // Cleared by the next session update or when the client rejects the request.
            pendingChampion: null as number | null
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

        this.root.observe("/lol-lobby-team-builder/champ-select/v1/subset-champion-list", result => {
            this.subsetChampions = result.status === 200 && Array.isArray(result.content)
                ? result.content.filter((id: unknown) => typeof id === "number")
                : [];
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
        this.root.unobserve("/lol-lobby-team-builder/champ-select/v1/subset-champion-list");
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
            // Ignores case and punctuation, so "kaisa" finds Kai'Sa.
            const matches = (id: number) => !!details[id] && matchesSearch(this.searchTerm, details[id].name, details[id].id);
            const byName = (a: number, b: number) => details[a].name.localeCompare(details[b].name);

            const currentTurn = this.champSelect.currentTurn;
            const isCurrentlyBanning = !!currentTurn && currentTurn.filter(x => x.type === "ban" && x.actorCellId === this.state.localPlayerCellId && !x.completed).length > 0;

            // Arena pins Bravery (a random champion for bonus gold) first when picking, and None first when banning.
            const special = isCurrentlyBanning ? NO_BAN_CHAMPION_ID : BRAVERY_CHAMPION_ID;
            const pinned = this.champSelect.isArena && matchesSearch(this.searchTerm, specialChampionName(special)) ? [special] : [];

            // ARAM: Mayhem offers a subset directly; bans do not filter that subset.
            if (this.subsetChampions.length > 0) {
                return [...pinned, ...this.subsetChampions.filter(matches).sort(byName)];
            }

            const allActions = (<ChampSelectAction[]>[]).concat(...this.state.actions);
            const bannedChamps = allActions.filter(x => x.type === "ban" && x.completed).map(x => x.championId);
            // While we ban, the client's list can be just [-1] ("no ban"); then any champion can be banned.
            const clientSelectable = isCurrentlyBanning
                ? bannableChampionIds(this.bannableChampions, Object.keys(details).map(Number))
                : this.pickableChampions;
            const selectable = clientSelectable.filter(x => bannedChamps.indexOf(x) === -1);

            return [...pinned, ...selectable.filter(matches).sort(byName)];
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
            return !!(act && !act.completed && (this.pendingChampion || act.championId));
        },

        /**
         * @returns the id of the champion currently selected or hovered
         */
        selectedChampion(): number {
            if (this.pendingChampion !== null) return this.pendingChampion;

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

    watch: {
        // Every session update replaces the state; the client has answered our tap by then.
        state() {
            this.pendingChampion = null;
        },

        // Start each step (declare, ban, pick) with an empty search, so old text does not hide champions.
        header() {
            this.searchTerm = "";
            this.pendingChampion = null;
        }
    },

    methods: {
        /**
         * Selects the specified champion for the current action, or hovers it
         * for our next pick if we have nothing to do right now.
         */
        selectChampion(championId: number) {
            const act = this.champSelect.getActions(this.state.localPlayer) || this.firstUncompletedPickAction;
            if (!act) return;

            this.pendingChampion = championId;
            this.root.request("/lol-champ-select/v1/session/actions/" + act.id, "PATCH", JSON.stringify({ championId })).then(result => {
                if (this.reportFailure(result, "Could not select that champion") && this.pendingChampion === championId) {
                    this.pendingChampion = null;
                }
            });
        },

        /**
         * Completes the current action and dismisses the picker.
         */
        completeAction() {
            const act = this.champSelect.getActions(this.state.localPlayer);
            if (!act) return;

            this.root.request("/lol-champ-select/v1/session/actions/" + act.id, "PATCH", JSON.stringify({
                championId: this.pendingChampion || act.championId,
                completed: true
            })).then(result => this.reportFailure(result, "Could not lock in"));
            this.$emit("close");
        },

        /**
         * Shows the client's error message if it rejected a champion select request.
         * @returns whether the request failed
         */
        reportFailure(result: Result, prefix: string): boolean {
            if (result.status < 400) return false;
            const reason = result.content && typeof result.content.message === "string" ? result.content.message : "error " + result.status;
            this.root.showNotification(prefix + ": " + reason);
            return true;
        },

        /**
         * @returns the path to the icon of the specified champion
         */
        getChampionImage(id: number) {
            if (id === BRAVERY_CHAMPION_ID) return BraveryIcon;
            if (id === NO_BAN_CHAMPION_ID) return NO_BAN_ICON;

            const champ = this.champSelect.championDetails[id];
            if (!champ) return "";

            return championIconUrl(champ, this.root.ddragonVersion);
        },

        /**
         * @returns the name for the specified champion
         */
        championName(id: number) {
            const special = specialChampionName(id);
            if (special) return special;

            const entry = this.champSelect.championDetails[id];
            return entry ? entry.name : "???";
        }
    }
});
