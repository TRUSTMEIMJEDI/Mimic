import { defineComponent, markRaw } from "vue";
import { rootOf, type Result, type RootApi } from "../root/root-api";

import AudioPath from "../../static/queue-pop.mp3";
import { setWakeLock } from "@/util/wake-lock";
import { isNewReadyCheck, readyCheckDeadline, secondsLeft } from "./ready-check-logic";

// How long League gives everyone to accept a match.
const READY_CHECK_SECONDS = 12;

// Timers and the page title we replace while flashing, kept out of the reactive state.
let tickTimer = -1;
let titleTimer = -1;
let originalTitle = "";

interface ReadyCheckState {
    timer: number;
    state: "Invalid" | "InProgress";
    playerResponse: "Accepted" | "Declined";
}

export default defineComponent({
    data() {
        return {
            state: null as ReadyCheckState | null,
            audio: markRaw(new Audio(AudioPath)),

            // Countdown: the local time the ready check ends, and the current time, updated while it runs.
            deadline: 0,
            now: Date.now()
        };
    },

    mounted() {
        // Start observing the ready check.
        this.root.observe("/lol-matchmaking/v1/ready-check", this.handleReadyCheckChange);

        // Add a sneaky touch handler on document to make sure we can play a sound when queue pops.
        // iOS only allows you to play sounds "at random" once you've played at least once in response
        // to user interaction. You can play the sound muted and it will still count. Only caveat is that
        // if the user _never_ interacts with the screen until queue pop, the sound will not play. ¯\_(ツ)_/¯
        // Note: This does not seem to apply when the website was added to the home screen.
        // Android Chrome has the same rule, but counts taps (click) rather than touchstart.
        let hasPermission = false;
        const unlock = () => {
            if (hasPermission) return;
            hasPermission = true;

            this.audio.muted = true;
            this.audio.play().then(() => {
                this.audio.pause();
                this.audio.currentTime = 0;
                this.audio.muted = false;
            }, () => hasPermission = false);
        };
        document.body.addEventListener("touchstart", unlock);
        document.body.addEventListener("click", unlock);
        (this as unknown as { unlockSound?: () => void }).unlockSound = unlock;
    },

    unmounted() {
        const unlock = (this as unknown as { unlockSound?: () => void }).unlockSound;
        if (unlock) {
            document.body.removeEventListener("touchstart", unlock);
            document.body.removeEventListener("click", unlock);
        }
        this.stopAlert();
        this.stopCountdown();
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        /**
         * @returns if the ready check popup should show
         */
        shouldShow(): boolean {
            return !!(this.state && this.state.state === "InProgress");
        },

        /**
         * Computes the width of the countdown progress bar and returns it as a css property.
         */
        progressWidth(): string {
            if (!this.state) return "width: 0%;";
            return "width: " + (this.secondsLeft * (100 / READY_CHECK_SECONDS)) + "%;";
        },

        /**
         * @returns the whole seconds left to answer the ready check
         */
        secondsLeft(): number {
            return secondsLeft(this.deadline, this.now);
        },

        /**
         * Checks whether or not the user has already responded to the current ready check.
         */
        hasResponded(): boolean {
            return !!this.state && (this.state.playerResponse === "Accepted" || this.state.playerResponse === "Declined");
        }
    },

    methods: {
        /**
         * Handles a change to the ready check state. Plays sounds(/vibrates) if needed.
         */
        handleReadyCheckChange(result: Result) {
            if (result.status !== 200) {
                this.state = null;
                setWakeLock("ready-check", false);
                this.stopAlert();
                this.stopCountdown();
                return;
            }

            const newState: ReadyCheckState = result.content;
            const inProgress = newState.state === "InProgress";

            // Alert whenever a ready check starts, whatever came before.
            if (isNewReadyCheck(this.state && this.state.state, newState.state)) this.startAlert();

            if (inProgress) {
                this.deadline = readyCheckDeadline(Date.now(), typeof newState.timer === "number" ? newState.timer : 0, READY_CHECK_SECONDS);
                this.startCountdown();
            } else {
                this.stopCountdown();
            }

            // Stop buzzing once answered (here or on the computer) or once the check is over.
            if (!inProgress || newState.playerResponse === "Accepted" || newState.playerResponse === "Declined") {
                this.stopAlert();
            }

            this.state = newState;
            setWakeLock("ready-check", inProgress);
        },

        /**
         * Plays the queue pop sound, vibrates in bursts and flashes the page title.
         */
        startAlert() {
            this.audio.muted = false;
            this.audio.currentTime = 0;
            this.audio.play().catch(() => { /* the browser has not allowed sound yet */ });

            // Buzz for half a second, then wait a quarter second, for most of the ready check (on devices that support it).
            if (navigator.vibrate) {
                const pattern: number[] = [];
                for (let i = 0; i < 8; i++) pattern.push(500, 250);
                navigator.vibrate(pattern);
            }

            // Flash the title so a phone showing another tab, or the task switcher, shows it too.
            if (titleTimer === -1) {
                originalTitle = document.title;
                let on = false;
                titleTimer = window.setInterval(() => {
                    on = !on;
                    document.title = on ? "Match found!" : originalTitle;
                }, 800);
            }
        },

        /**
         * Stops vibrating and flashing the title.
         */
        stopAlert() {
            if (navigator.vibrate) navigator.vibrate(0);

            if (titleTimer !== -1) {
                clearInterval(titleTimer);
                titleTimer = -1;
                document.title = originalTitle;
            }
        },

        /**
         * Ticks the countdown from local time, so it keeps going between updates from the client.
         */
        startCountdown() {
            this.now = Date.now();
            if (tickTimer === -1) tickTimer = window.setInterval(() => this.now = Date.now(), 250);
        },

        stopCountdown() {
            clearInterval(tickTimer);
            tickTimer = -1;
        },

        /**
         * Accepts the ready check.
         */
        accept() {
            this.stopAlert();
            this.root.request("/lol-matchmaking/v1/ready-check/accept", "POST");
        },

        /**
         * Declines the ready check.
         */
        decline() {
            this.stopAlert();
            this.root.request("/lol-matchmaking/v1/ready-check/decline", "POST");
        }
    }
});
