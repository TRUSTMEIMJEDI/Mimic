import { defineComponent, type PropType } from "vue";
import type { ChampSelectAction, ChampSelectApi, ChampSelectState, ChampSelectTimer } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";
import { championIconUrl } from "@/constants";

export default defineComponent({
    props: {
        state: { type: Object as PropType<ChampSelectState>, required: true }
    },

    data() {
        return {
            currentTime: 0,
            intervalId: -1
        };
    },

    /**
     * Called whenever we are unmounted.
     * This happens when state becomes null, since then the entire
     * champion select component will not render anymore.
     */
    unmounted() {
        if (this.intervalId !== -1) clearInterval(this.intervalId);
    },

    watch: {
        "state.timer": {
            immediate: true,
            handler(timer: ChampSelectTimer) {
                // Cancel the old timer, always.
                if (this.intervalId !== -1) clearInterval(this.intervalId);
                this.intervalId = -1;

                // Start timing again if needed. Count down to a fixed deadline instead of subtracting per tick:
                // browsers throttle (or pause) intervals in the background, which made the old countdown drift.
                if (!timer.isInfinite) {
                    const deadline = Date.now() + timer.adjustedTimeLeftInPhase;
                    const update = () => {
                        this.currentTime = Math.max(0, deadline - Date.now());
                    };

                    update();
                    this.intervalId = window.setInterval(update, 250);
                }
            }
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
         * @returns the current state as shown on the top of the timer
         */
        stateSubtitle(): string {
            if (!this.state) return "";

            if (this.state.timer.phase === "PLANNING") return "Declare your champion!";
            if (this.state.timer.phase === "FINALIZATION") return "Choose your loadout!";
            if (this.state.timer.phase === "GAME_STARTING") return "Game is starting!";

            const curTurn = this.champSelect.currentTurn;
            if (!curTurn || curTurn.length === 0) return "";

            // Only talk about the ones still busy.
            const stillBusy = curTurn.filter(x => !x.completed);

            // Only a single person is picking.
            if (stillBusy.length === 1) {
                if (stillBusy[0].type === "ten_bans_reveal") return "Bans are revealed!";

                const member = this.champSelect.getMember(stillBusy[0].actorCellId);
                return member.displayName + " is " + (stillBusy[0].type === "ban" ? "banning" : "picking");
            }

            // We generalize a bit here by assuming that all actions within a turn are of the same type.
            return stillBusy.length + " people are " + (stillBusy[0].type === "ban" ? "banning" : "picking");
        },

        /**
         * @returns all ban actions in this game, concatenated into a single list
         */
        allBans(): ChampSelectAction[] {
            return ([] as ChampSelectAction[]).concat(...this.state.actions.map(x => x.filter(y => y.type === "ban")));
        },

        /**
         * @returns the bans of our team, with uncompleted bans represented as an id of 0
         */
        ourBans(): number[] {
            return this.allBans
                .filter(x => this.champSelect.getMember(x.actorCellId).isFriendly)
                .map(x => x.completed ? x.championId : 0);
        },

        /**
         * @returns the bans of the enemy team, with uncompleted bans represented as an id of 0
         */
        enemyBans(): number[] {
            return this.allBans
                .filter(x => !this.champSelect.getMember(x.actorCellId).isFriendly)
                .map(x => x.completed ? x.championId : 0);
        }
    },

    methods: {
        /**
         * @returns the path to the icon for the specified champion id
         */
        getChampionIcon(id: number) {
            // -1 is the no-ban icon. It is not included in ddragon.
            if (id === -1) return "https://raw.communitydragon.org/8.1/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png";

            const champ = this.champSelect.championDetails[id];
            if (!champ) return "";
            return championIconUrl(champ, this.root.ddragonVersion);
        }
    }
});
