import { defineComponent } from "vue";
import { rootOf, type Result, type RootApi } from "../root/root-api";
import { setWakeLock } from "@/util/wake-lock";

// Note: this is not a complete definition of the queue state.
// It only contains properties we access in this component.
export interface QueueState {
    isCurrentlyInQueue: boolean;
    estimatedQueueTime: number;
    timeInQueue: number;
    searchState: string;
    errors: {
        errorType: string;
        penaltyTimeRemaining: number;
    }[];
}

export default defineComponent({
    data() {
        return {
            state: null as QueueState | null
        };
    },

    mounted() {
        // Start observing the queue.
        this.root.observe("/lol-matchmaking/v1/search", this.handleMatchmakingChange);
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        /**
         * @returns if the queue component should currently show
         */
        shouldShow(): boolean {
            return !!(this.state && this.state.isCurrentlyInQueue);
        }
    },

    methods: {
        /**
         * Handles a change to the matchmaking search. Adds the appropriate class to the body element.
         */
        handleMatchmakingChange(result: Result) {
            if (result.status !== 200 || !result.content.isCurrentlyInQueue) {
                this.state = null;
                document.body.classList.remove("in-queue");
                setWakeLock("queue", false);
                return;
            }

            this.state = result.content;
            document.body.classList.add("in-queue");

            // Keep the screen on so the phone doesn't lock (and drop the connection) before the queue pops.
            setWakeLock("queue", true);
        },

        /**
         * Leaves the current matchmaking queue.
         */
        leaveQueue() {
            this.root.request("/lol-lobby/v2/lobby/matchmaking/search", "DELETE");
        },

        /**
         * Formats the provided number of seconds into a XX:YY format.
         */
        formatSeconds(secs: number) {
            return (Math.floor(secs / 60)) + ":" + ("00" + (Math.round(secs) % 60).toFixed(0)).slice(-2);
        }
    }
});
