import { defineComponent, markRaw } from "vue";
import { rootOf, type Result, type RootApi } from "../root/root-api";
import { mapBackground, type Role } from "../../constants";

import LobbyMemberComponent from "./lobby-member.vue";
import RolePicker from "./role-picker.vue";
import InviteOverlay from "./invite-overlay.vue";
import CreateLobby from "./create-lobby.vue";
import QuickPlaySlots from "./quick-play/quick-play-slots.vue";
import ArenaTeams from "./arena-teams.vue";
import CustomTeams from "./custom-teams.vue";
import type { CustomParticipant } from "./custom-teams";
import { ARENA_GAME_MODE } from "./arena";
import type { PlayerSlot } from "./quick-play/slots";
import type { QueueState } from "../queue/queue";
import { normalizeSummoner, type Summoner } from "@/util/summoner";
import { LatestOnly } from "@/util/latest";

/**
 * Represents a member of the lobby. The summoner
 * property is manually fetched by us, and not a part
 * of the original payload.
 */
export interface LobbyMember {
    summoner: Summoner; // loaded manually
    allowedInviteOthers: boolean;
    summonerId: number;
    isLeader: boolean;
    isLocalMember: boolean;
    firstPositionPreference: Role;
    secondPositionPreference: Role;
    playerSlots?: PlayerSlot[]; // Quick Play picks

    // Arena: the member's team and seat, both from 1; 0 or null when not on a team.
    subteamIndex?: number | null;
    intraSubteamPosition?: number | null;
}

/**
 * Represents a (pending) invitation to the current lobby.
 */
export interface InvitationMetadata {
    id: string;
    state: "Pending" | "Declined" | "Accepted" | "Kicked";
    toSummonerId: number;
    toSummoner: Summoner; // Loaded manually.
}

/**
 * Represents a lobby. Note that this is a non-exhaustive
 * list of properties that only contain the ones we are using.
 */
export interface LobbyState {
    gameConfig: {
        queueId: number;
        mapId: number;
        showPositionSelector: boolean;
        showQuickPlaySlotSelection?: boolean;
        gameMode: string;
        maxLobbySize: number;

        // Custom games: two teams and spectators instead of one party.
        isCustom?: boolean;
        maxTeamSize?: number;
        maxLobbySpectatorCount?: number;
        customLobbyName?: string;
        customTeam100?: CustomParticipant[];
        customTeam200?: CustomParticipant[];
        customSpectators?: CustomParticipant[];
    };
    canStartActivity: boolean;
    localMember: LobbyMember;
    members: LobbyMember[];
    invitations: InvitationMetadata[];
}

export default defineComponent({
    components: {
        LobbyMember: LobbyMemberComponent,
        RolePicker,
        LobbyInvites: InviteOverlay,
        CreateLobby,
        QuickPlaySlots,
        ArenaTeams,
        CustomTeams
    },

    data() {
        return {
            state: null as LobbyState | null,
            matchmakingState: null as QueueState | null,

            queueName: "",
            mapName: "",

            showingRolePicker: false,
            pickingFirstRole: false,

            showingInvites: false,
            creatingLobby: false,

            // True while a custom game start request is on its way.
            startingCustom: false,

            // Lobby updates load names first, so a newer one can finish earlier. Only the newest is applied.
            lobbyUpdates: markRaw(new LatestOnly())
        };
    },

    mounted() {
        // Start observing the lobby.
        this.root.observe("/lol-lobby/v2/lobby", this.handleLobbyChange);

        // Observe matchmaking state for queue dodge timer.
        this.root.observe("/lol-matchmaking/v1/search", result => {
            this.matchmakingState = result.status === 200 ? result.content : null;
        });
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        /**
         * @returns subtitle shown in the lobby view, detailing queue and map
         */
        lobbySubtitle(): string {
            if (!this.state) return "";
            return (this.queueName || "Unknown Queue") + " - " + (this.mapName || "Unknown Map");
        },

        /**
         * @returns the background image for the current map
         */
        backgroundImage(): string {
            if (!this.state) return "";
            return mapBackground(this.state.gameConfig.mapId);
        },

        /**
         * @returns the lobby members, with the current user on top.
         */
        lobbyMembers(): LobbyMember[] {
            const state = this.state;
            if (!state) return [];
            return [state.localMember, ...state.members.filter(x => x !== state.localMember)];
        },

        /**
         * @returns if the invite prompt should be shown
         */
        showInvitePrompt(): boolean {
            if (!this.state) return false;
            return this.state.localMember.allowedInviteOthers;
        },

        /**
         * @returns the current queue dodge timer, or -1 if there is none
         */
        queueDodgeTime(): number {
            if (!this.matchmakingState) return -1;
            return this.matchmakingState.errors.reduce((p, c) => c.penaltyTimeRemaining > p ? c.penaltyTimeRemaining : p, -1);
        },

        /**
         * @returns if the website is currently running in "standalone" mode (e.g. added to homescreen)
         */
        isStandalone(): boolean {
            return !!((<any>navigator).standalone || window.matchMedia("(display-mode: standalone)").matches);
        },

        /**
         * @returns whether or not we can trigger a prompt for the user to add this application to their homescreen (android only)
         */
        /**
         * @returns whether the party is currently searching for a match
         */
        isSearching(): boolean {
            return !!(this.matchmakingState && this.matchmakingState.isCurrentlyInQueue);
        },

        /**
         * @returns whether this is a custom game lobby
         */
        isCustom(): boolean {
            return !!(this.state && this.state.gameConfig.isCustom);
        },

        /**
         * @returns whether this is an Arena matchmaking lobby, which splits players into small teams
         */
        isArena(): boolean {
            return !!(this.state && !this.state.gameConfig.isCustom && this.state.gameConfig.gameMode === ARENA_GAME_MODE);
        },

        canTriggerHomescreenPrompt(): boolean {
            return !!((<any>window).installPrompt);
        }
    },

    methods: {
        /**
         * Handles a change to the /lol-lobby/v1/lobby endpoint. Loads
         * summoner information, then delegates diff computing to Vue.
         */
        async handleLobbyChange(result: Result) {
            const token = this.lobbyUpdates.next();

            if (result.status !== 200) {
                this.state = null;
                this.creatingLobby = false;
                return;
            }

            // Load summoner info.
            const state: LobbyState = result.content;
            for (const member of state.members) {
                member.isLocalMember = false;
                member.summoner = normalizeSummoner((await this.root.request("/lol-summoner/v1/summoners/" + member.summonerId)).content);
            }

            for (const invite of state.invitations) {
                invite.toSummoner = normalizeSummoner((await this.root.request("/lol-summoner/v1/summoners/" + invite.toSummonerId)).content);
            }

            // Update localMember to also contain the summoner.
            state.localMember = state.members.filter(x => x.summonerId === state.localMember.summonerId)[0];
            state.localMember.isLocalMember = true;

            // Load queue/map info.
            const queueInfo = await this.root.request("/lol-game-queues/v1/queues/" + state.gameConfig.queueId);
            this.queueName = queueInfo.status === 200 ? queueInfo.content.description : "";

            const mapInfo = await this.root.request("/lol-maps/v1/map/" + state.gameConfig.mapId);

            // A newer update started while this one was loading: drop this one so it can't bring back an old lobby.
            if (!this.lobbyUpdates.isCurrent(token)) return;

            this.queueName = queueInfo.status === 200 ? queueInfo.content.description : "";
            this.mapName = mapInfo.status === 200 ? mapInfo.content.name : "";

            // Propagate changes.
            this.state = state;
        },

        /**
         * Triggers the Android install prompt for the user to add the current app to their homescreen.
         */
        triggerInstallPrompt() {
            if (!this.canTriggerHomescreenPrompt) return;

            (<any>window).installPrompt.prompt();
        },

        /**
         * Confirms if the user wants to leave the lobby, then leaves if neccessary.
         * If the underlying call fails, this will simply do nothing and leave the user in the lobby.
         */
        leaveLobby() {
            if (confirm("Leave the lobby? You cannot rejoin unless you are invited again.")) {
                this.root.request("/lol-lobby/v2/lobby", "DELETE");
            }
        },

        /**
         * Promotes the specified member to lobby owner, after prompting.
         */
        promoteMember(member: LobbyMember) {
            if (confirm("Promote " + member.summoner.displayName + " to lobby owner?")) {
                this.root.request("/lol-lobby/v2/lobby/members/" + member.summonerId + "/promote", "POST");
            }
        },

        /**
         * Toggles inviting for the specified member.
         */
        toggleInvite(member: LobbyMember) {
            this.root.request("/lol-lobby/v2/lobby/members/" + member.summonerId + (member.allowedInviteOthers ? "/revoke-invite" : "/grant-invite"), "POST");
        },

        /**
         * Kicks the specified member after confirming the users intent.
         */
        kickMember(member: LobbyMember) {
            if (confirm("Kick " + member.summoner.displayName + " from the lobby?")) {
                this.root.request("/lol-lobby/v2/lobby/members/" + member.summonerId + "/kick", "POST");
            }
        },

        /**
         * Shows the role picker.
         */
        showRolePicker(firstRole: boolean) {
            this.showingRolePicker = true;
            this.pickingFirstRole = firstRole;
        },

        /**
         * Invoked from the role picker, updates the user with the new roles.
         */
        updateRoles(newRoles: any) {
            // Custom games take one role; the client stores FILL as the second, as its own picker does.
            if (this.isCustom) {
                const first = newRoles.firstPreference;
                newRoles = { firstPreference: first, secondPreference: first === "FILL" ? "UNSELECTED" : "FILL" };
            }
            this.root.request("/lol-lobby/v2/lobby/members/localMember/position-preferences", "PUT", JSON.stringify(newRoles));
            this.showingRolePicker = false;
        },

        /**
         * Starts a custom game's champion select. Only the lobby owner can do this.
         */
        startCustomGame() {
            if (this.startingCustom) return;
            this.startingCustom = true;
            this.root.request("/lol-lobby/v1/lobby/custom/start-champ-select", "POST").then(result => {
                this.startingCustom = false;
                const content = result.content;
                const failed = result.status >= 300 || (content && content.success === false);
                if (!failed) return;
                const reason = content && typeof content.message === "string" ? content.message
                    : content && Array.isArray(content.failedPlayers) && content.failedPlayers.length ? "some players can't play yet"
                    : "error " + result.status;
                this.root.showNotification("Could not start the game: " + reason);
            });
        },

        /**
         * Joins the matchmaking queue with the current party.
         */
        joinMatchmaking() {
            this.root.request("/lol-lobby/v2/lobby/matchmaking/search", "POST");
        },

        /**
         * Stops searching for a match. The party stays together in the lobby.
         */
        cancelMatchmaking() {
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
