import { defineComponent, type PropType } from "vue";
import { rootOf, type RootApi } from "../root/root-api";
import type { LobbyState } from "./lobby";
import { POSITION_NAMES, roleImage, type Role } from "@/constants";
import { customTeamOf, type CustomTeam } from "./custom";

/** A player or bot in a custom game team, as listed in gameConfig.customTeam100/200 and customSpectators. */
export interface CustomParticipant {
    summonerId: number;
    summonerIconId?: number;
    summonerName?: string;
    isLeader: boolean;
    isBot: boolean;
    botChampionId?: number;
    botDifficulty?: string;
    firstPositionPreference?: string; // custom games use one role; the second is FILL
}

interface TeamRow {
    key: string;
    name: string;
    icon: string;
    isLeader: boolean;
    isMe: boolean;
    role: string;
}

const BOT_DIFFICULTY: { [difficulty: string]: string } = {
    RSINTRO: "Intro", RSBEGINNER: "Beginner", RSINTERMEDIATE: "Intermediate",
    EASY: "Beginner", MEDIUM: "Intermediate", HARD: "Hard"
};

/**
 * The two teams of a custom game lobby with the spectators below, each with a button to join it.
 */
export default defineComponent({
    props: {
        state: { type: Object as PropType<LobbyState>, required: true }
    },

    emits: ["roles"],

    data() {
        return {
            // The team being joined, while the request is on its way.
            joining: "" as CustomTeam | ""
        };
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        /**
         * @returns whether this custom game lets players choose a role
         */
        showRoles(): boolean {
            return !!this.state.gameConfig.showPositionSelector;
        },

        teamSize(): number {
            return this.state.gameConfig.maxTeamSize || 5;
        },

        spectatorLimit(): number {
            return this.state.gameConfig.maxLobbySpectatorCount || 0;
        },

        teams(): { key: CustomTeam, name: string, rows: TeamRow[] }[] {
            return [
                { key: "TEAM1", name: "Team 1", rows: this.rows(this.state.gameConfig.customTeam100) },
                { key: "TEAM2", name: "Team 2", rows: this.rows(this.state.gameConfig.customTeam200) }
            ];
        },

        spectators(): TeamRow[] {
            return this.rows(this.state.gameConfig.customSpectators);
        },

        /**
         * @returns which team the local player is on
         */
        myTeam(): CustomTeam | "" {
            return customTeamOf(this.state.gameConfig, this.state.localMember.summonerId);
        }
    },

    methods: {
        /**
         * @returns whether the local player can move to the team. Their own team cannot be joined again.
         */
        canJoin(team: CustomTeam): boolean {
            if (this.myTeam === team || this.joining) return false;
            if (team === "SPECTATOR") return this.spectators.length < this.spectatorLimit;
            const rows = team === "TEAM1" ? this.teams[0].rows : this.teams[1].rows;
            return rows.length < this.teamSize;
        },

        /**
         * @returns the empty places left on a team, shown as empty rows
         */
        emptySlots(rows: TeamRow[]): number {
            return Math.max(0, this.teamSize - rows.length);
        },

        /**
         * Moves the local player to the team.
         */
        join(team: CustomTeam) {
            if (!this.canJoin(team)) return;
            this.joining = team;
            this.root.request("/lol-lobby/v2/lobby/team/" + team, "POST").then(result => {
                this.joining = "";
                if (result.status >= 200 && result.status < 300) return;
                const reason = result.content && typeof result.content.message === "string" ? result.content.message : "error " + result.status;
                this.root.showNotification("Could not switch teams: " + reason);
            });
        },

        /**
         * @returns the role icon, or "" when there is none
         */
        roleIcon(role: string): string {
            if (role === "UNSELECTED" || POSITION_NAMES[role]) return roleImage(role as Role);
            return "";
        },

        roleName(role: string): string {
            return POSITION_NAMES[role] || "No role";
        },

        rows(participants: CustomParticipant[] | undefined): TeamRow[] {
            return (participants || []).map((p, index) => {
                if (p.isBot) {
                    const difficulty = p.botDifficulty ? BOT_DIFFICULTY[p.botDifficulty] || "" : "";
                    return {
                        key: "bot" + index + "-" + (p.botChampionId || 0),
                        name: "Bot" + (difficulty ? " (" + difficulty + ")" : ""),
                        icon: `https://cdn.communitydragon.org/latest/champion/${p.botChampionId || -1}/square`,
                        isLeader: false,
                        isMe: false,
                        role: ""
                    };
                }

                // Names were loaded for lobby members; custom participants only carry the summoner id.
                const member = this.state.members.find(m => m.summonerId === p.summonerId);
                const iconId = member ? member.summoner.profileIconId : p.summonerIconId || 0;
                return {
                    key: "p" + p.summonerId,
                    name: member ? member.summoner.displayName : (p.summonerName || "Player"),
                    icon: `https://ddragon.leagueoflegends.com/cdn/${this.root.ddragonVersion}/img/profileicon/${iconId}.png`,
                    isLeader: p.isLeader,
                    isMe: p.summonerId === this.state.localMember.summonerId,
                    role: p.firstPositionPreference || "UNSELECTED"
                };
            });
        }
    }
});
