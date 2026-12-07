import { defineComponent } from "vue";
import { loadDdragon } from "@/constants";
import { clearWakeLocks } from "@/util/wake-lock";

import SocketState from "./socket-state.vue";
import Lobby from "../lobby/lobby.vue";
import Queue from "../queue/queue.vue";
import ReadyCheck from "../ready-check/ready-check.vue";
import ChampSelect from "../champ-select/champ-select.vue";
import Invites from "../invites/invites.vue";
import Version from "../../util/version";
import RiftSocket, { MobileOpcode, RiftSocketState } from "./rift-socket";
import { AUTO_CONNECT_KEY, type Result } from "./root-api";

export type { Result, RootApi } from "./root-api";

// UPDATE: an observed path changed. Format: [9, path_that_changed, new_status, new_content]
// RESPONSE: a request was completed. Format: [8, request_id, status, response]
// VERSION_RESPONSE: a response to a version request. Format: [4, conduit_version, machine_name]
type WebsocketMessage =
    [MobileOpcode.UPDATE, string, number, any]
    | [MobileOpcode.RESPONSE, number, number, any]
    | [MobileOpcode.VERSION_RESPONSE, string, string];

// A request that gets no answer within this time resolves with status 0.
const REQUEST_TIMEOUT_MS = 15000;

// Reconnect attempts after an established connection drops. The first is immediate, later ones back off.
const MAX_RECONNECT_ATTEMPTS = 8;
const MAX_RECONNECT_DELAY_MS = 15000;

// A single reconnect attempt that hasn't completed the handshake within this time is abandoned.
const RECONNECT_ATTEMPT_TIMEOUT_MS = 10000;

// After the phone wakes, an open connection that doesn't answer a version request within this time is dropped.
const PROBE_TIMEOUT_MS = 4000;

// The result passed to requests that never got an answer (timed out or the connection was lost).
const NO_RESPONSE: Result = { status: 0, content: null };

interface Observer {
    matcher: RegExp;
    handler: (res: Result) => void;

    // For observers registered with a plain path: the path, so that it can be fetched again after a reconnect.
    path?: string;
}

interface PendingRequest {
    resolve: (res: Result) => void;
    timeout: number;
}

// Timers are kept out of the reactive state.
let reconnectTimer = -1;
let attemptTimer = -1;

// The connection probe in flight (see probeConnection): the socket it checks and its timeout.
let probeSocket: object | null = null;
let probeTimer = -1;

export default defineComponent({
    components: {
        Lobby,
        Queue,
        ReadyCheck,
        ChampSelect,
        Invites,
        SocketState
    },

    data() {
        return {
            connected: false,
            socket: null as RiftSocket | null,
            peerVersion: null as Version | null,
            notifications: [] as string[],
            ddragonVersion: "",

            connecting: false,

            // Set while we are trying to restore a connection that dropped. The UI stays as it was meanwhile.
            reconnecting: false,
            reconnectAttempts: 0,
            code: "",

            idCounter: 0,
            observers: [] as Observer[],
            requests: {} as { [key: number]: PendingRequest }
        };
    },

    mounted() {
        setTimeout(() => {
            // Check if this device has a notch (currently only iPhone X+) and is running
            // standalone. If yes, add a class to the body for others to react on.
            const isStandalone = !!((<any>navigator).standalone || window.matchMedia("(display-mode: standalone)").matches);
            if (!isStandalone) return;

            const div = document.createElement("div");
            div.style.paddingBottom = "env(safe-area-inset-top)";
            document.body.appendChild(div);

            const calculatedPadding = parseInt(window.getComputedStyle(div).paddingBottom!, 10);
            document.body.removeChild(div);

            // No padding means that there's no notch (or no support)
            if (calculatedPadding <= 0) {
                return;
            }

            document.body.classList.add("has-notch");
        }, 500);

        loadDdragon().then(version => {
            console.log("Latest ddragon: " + version);
            this.ddragonVersion = version;
        });

        // Add a class to the body if we're on iOS. We use it to selectively turn off some things.
        const iOS = /(iPad|iPhone|iPod)/g.test(navigator.userAgent);
        if (iOS) {
            document.body.classList.add("is-ios");
        }

        // Phones suspend pages that are in the background, which drops the connection. Act right away when
        // the user comes back or the network returns, instead of waiting for the backoff.
        document.addEventListener("visibilitychange", this.handleResume);
        window.addEventListener("online", this.handleResume);
    },

    unmounted() {
        document.removeEventListener("visibilitychange", this.handleResume);
        window.removeEventListener("online", this.handleResume);
        this.stopProbe();
    },

    computed: {
        /**
         * @returns the most recent notification, if there is one
         */
        notification(): string | undefined {
            return this.notifications[0];
        }
    },

    methods: {
        /**
         * Starts observing the specified url. The handler will be called
         * whenever the endpoints contents or HTTP status change. Only a single
         * instance can observe the same path at a time.
         */
        observe(path: RegExp | string, handler: (result: Result) => void) {
            const observer: Observer = typeof path === "string"
                ? { matcher: new RegExp("^" + path + "$"), handler, path }
                : { matcher: path, handler };

            this.observers.push(observer);

            // While (re)connecting, the subscription is sent once the connection is restored.
            if (this.socket && this.socket.readyState === WebSocket.OPEN) {
                this.subscribe(observer);
            }
        },

        /**
         * Stop observing the specified path. Does nothing if the path
         * isn't currently being observed.
         */
        unobserve(path: RegExp | string) {
            const matcher = typeof path === "string" ? new RegExp("^" + path + "$") : path;

            this.observers = this.observers.filter(x => {
                if (x.matcher.toString() !== matcher.toString()) return true;

                // Ensure that the websocket is open, which might not be the case if the unmount
                // happened due to a disconnection.
                if (this.socket && this.socket.readyState === WebSocket.OPEN) {
                    // ask to stop observing
                    this.socket.send(JSON.stringify([MobileOpcode.UNSUBSCRIBE, matcher.source]));
                }

                return false;
            });
        },

        /**
         * Asks Conduit to send updates for the specified observer, and fetches the current
         * value of its path if it observes a plain path.
         */
        subscribe(observer: Observer) {
            if (observer.path) this.request(observer.path).then(observer.handler);
            this.socket!.send(JSON.stringify([MobileOpcode.SUBSCRIBE, observer.matcher.source]));
        },

        /**
         * Makes a request to the specified LCU endpoint with the specified
         * method and optional body. Returns a promise that resolves when the call
         * completes. Note that this promise will never be rejected, even for non-200
         * responses. If there is no connection, or no response arrives in time, it
         * resolves with status 0 and null content.
         */
        request(path: string, method: string = "GET", body?: string): Promise<Result> {
            const socket = this.socket;
            if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.resolve(NO_RESPONSE);

            return new Promise(resolve => {
                const id = this.idCounter++;

                const timeout = window.setTimeout(() => {
                    if (!this.requests[id]) return;
                    delete this.requests[id];

                    this.showNotification("Your computer did not respond in time. Try again?");
                    resolve(NO_RESPONSE);
                }, REQUEST_TIMEOUT_MS);

                this.requests[id] = { resolve, timeout };
                socket.send(JSON.stringify([MobileOpcode.REQUEST, id, path, method, body]));
            });
        },

        /**
         * Resolves all requests that are still waiting for an answer with status 0. Used when the
         * connection is lost, since those answers will never arrive.
         */
        failPendingRequests() {
            const pending = this.requests;
            this.requests = {};

            for (const id of Object.keys(pending)) {
                clearTimeout(pending[+id].timeout);
                pending[+id].resolve(NO_RESPONSE);
            }
        },

        /**
         * Handles any incoming messages from the websocket connection and notifies
         * listeners/resolves promises when applicable.
         */
        handleWebsocketMessage(msg: MessageEvent) {
            const data: WebsocketMessage = JSON.parse(msg.data);

            if (data[0] === MobileOpcode.UPDATE) {
                this.observers
                    .filter(x => !!x.matcher.exec(data[1] as string))
                    .forEach(x => x.handler({ status: +data[2], content: data[3] }));
            }

            if (data[0] === MobileOpcode.RESPONSE) {
                const pending = this.requests[data[1] as number];
                if (pending) {
                    delete this.requests[data[1] as number];
                    clearTimeout(pending.timeout);
                    pending.resolve({ status: data[2] as number, content: data[3] });
                }
            }

            if (data[0] === MobileOpcode.VERSION_RESPONSE) {
                // The answer to a connection probe: the connection is fine, nothing to tell the user.
                if (probeSocket && probeSocket === this.socket) this.stopProbe();
                else this.showNotification("Connected to " + data[2]);

                this.peerVersion = new Version(<string>data[1]);
            }
        },

        /**
         * Connects to the computer with the specified code. Called when the user presses connect.
         */
        connect(code: string) {
            this.stopReconnecting();
            this.code = code;
            this.connecting = true;
            this.openSocket(code);
        },

        /**
         * Opens a new socket to the specified code and hooks up its events.
         */
        openSocket(code: string) {
            this.stopProbe();
            if (this.socket) this.socket.close();

            let socket: RiftSocket;
            try {
                socket = new RiftSocket(code);
            } catch (e) {
                this.showNotification("Unexpected error.");
                this.connecting = false;
                return;
            }

            this.socket = socket;

            socket.onopen = () => {
                if (this.socket !== socket) return;

                clearTimeout(attemptTimer);
                if (window.localStorage) localStorage.setItem(AUTO_CONNECT_KEY, code);

                if (this.reconnecting) {
                    this.reconnecting = false;
                    this.reconnectAttempts = 0;

                    // Restore all subscriptions, and refetch the current values since we may have missed updates.
                    const subscribed = new Set<string>();
                    for (const observer of this.observers) {
                        if (observer.path) this.request(observer.path).then(observer.handler);
                        if (subscribed.has(observer.matcher.source)) continue;

                        subscribed.add(observer.matcher.source);
                        socket.send(JSON.stringify([MobileOpcode.SUBSCRIBE, observer.matcher.source]));
                    }
                } else {
                    // Components mount (and subscribe) once we're connected and know the Conduit version.
                    this.connected = true;
                    this.connecting = false;
                }

                socket.send("[" + MobileOpcode.VERSION + "]");
            };

            socket.onmessage = this.handleWebsocketMessage;

            socket.onfailed = state => {
                if (this.socket !== socket || !this.reconnecting) return;

                // The computer explicitly denied us. Retrying won't help.
                if (state === RiftSocketState.FAILED_DESKTOP_DENY) {
                    this.giveUpReconnecting("Your computer denied the connection.");
                    return;
                }

                // The computer is not reachable (yet). Try again later.
                socket.close();
                this.scheduleReconnect();
            };

            socket.onclose = () => {
                if (this.socket !== socket) return;
                this.failPendingRequests();

                // A connection that was working dropped (or a reconnect attempt failed). Try to restore it.
                if (this.connected) {
                    this.scheduleReconnect();
                    return;
                }

                if (this.connecting) {
                    this.showNotification("The connection closed unexpectedly. Check your connection?");
                    this.connecting = false;
                    this.socket = null;
                    return;
                }

                this.socket = null;
                this.showNotification("Connection to host closed.");
            };
        },

        /**
         * Queues the next reconnect attempt, or gives up if we tried too often.
         */
        scheduleReconnect() {
            this.stopProbe();
            clearTimeout(reconnectTimer);
            clearTimeout(attemptTimer);

            if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
                this.giveUpReconnecting("Lost the connection to your computer. Is League still running?");
                return;
            }

            this.reconnecting = true;
            const delay = this.reconnectAttempts === 0 ? 0 : Math.min(MAX_RECONNECT_DELAY_MS, 1000 * 2 ** (this.reconnectAttempts - 1));

            reconnectTimer = window.setTimeout(this.attemptReconnect, delay);
        },

        /**
         * Performs a single reconnect attempt.
         */
        attemptReconnect() {
            if (!this.reconnecting) return;

            // Attempts made while the page is hidden are likely to fail (and are frozen on iOS).
            // We retry as soon as the page becomes visible again.
            if (document.visibilityState === "hidden") return;

            this.reconnectAttempts++;
            this.openSocket(this.code);

            // Abandon attempts that hang somewhere in the handshake.
            const socket = this.socket;
            attemptTimer = window.setTimeout(() => {
                if (this.socket !== socket || !this.reconnecting || !socket) return;

                socket.close();
                this.scheduleReconnect();
            }, RECONNECT_ATTEMPT_TIMEOUT_MS);
        },

        /**
         * Called when the page becomes visible or the network comes back. Retries a pending reconnect
         * immediately, or checks that an open connection still answers.
         */
        handleResume() {
            if (document.visibilityState === "hidden") return;

            if (this.reconnecting) this.retryReconnectNow();
            else this.probeConnection();
        },

        /**
         * A connection can die silently while the phone sleeps: the socket still looks open but nothing
         * arrives. Asks Conduit for its version (answered right away, even without League) and reconnects
         * if no answer comes within PROBE_TIMEOUT_MS. Does nothing if a probe is already running.
         */
        probeConnection() {
            const socket = this.socket;
            if (!this.connected || !socket || socket.readyState !== WebSocket.OPEN || probeSocket) return;

            probeSocket = socket;
            probeTimer = window.setTimeout(() => {
                probeSocket = null;
                if (this.socket !== socket || this.reconnecting) return;

                // Same as a dropped connection (see onclose). close() doesn't call onclose, so reconnect here.
                socket.close();
                this.failPendingRequests();
                this.scheduleReconnect();
            }, PROBE_TIMEOUT_MS);

            socket.send("[" + MobileOpcode.VERSION + "]");
        },

        stopProbe() {
            clearTimeout(probeTimer);
            probeSocket = null;
        },

        /**
         * Retries a pending reconnect immediately.
         */
        retryReconnectNow() {
            if (!this.reconnecting || document.visibilityState === "hidden") return;

            // Coming back to the page is a fresh start, so don't count the attempts made before.
            this.reconnectAttempts = 0;
            clearTimeout(reconnectTimer);
            clearTimeout(attemptTimer);
            this.attemptReconnect();
        },

        /**
         * Stops reconnecting and returns to the connection screen.
         */
        giveUpReconnecting(message?: string) {
            this.disconnect();
            if (message) this.showNotification(message);
        },

        /**
         * Closes the connection (if any) and returns to the connection screen. Called when the user
         * cancels, and when reconnecting failed.
         */
        disconnect() {
            this.stopProbe();
            this.stopReconnecting();
            this.failPendingRequests();

            if (this.socket) this.socket.close();
            this.socket = null;
            this.connected = false;
            this.connecting = false;
            this.peerVersion = null;

            // The components that registered these unmount now. Don't keep their handlers around.
            this.observers = [];
            clearWakeLocks();

            // Don't automatically connect to this computer again on the next launch.
            if (window.localStorage) localStorage.removeItem(AUTO_CONNECT_KEY);
        },

        stopReconnecting() {
            clearTimeout(reconnectTimer);
            clearTimeout(attemptTimer);
            this.reconnecting = false;
            this.reconnectAttempts = 0;
        },

        /**
         * Shows a notification that hides after a few moments.
         */
        showNotification(content: string) {
            // Don't stack the same message (e.g. several requests timing out at once).
            if (this.notifications.includes(content)) return;

            this.notifications.push(content);
            setTimeout(() => {
                this.notifications.splice(this.notifications.indexOf(content), 1);
            }, 8000);
        }
    }
});
