import { defineComponent, type PropType } from "vue";
import { rootOf, type RootApi } from "../root/root-api";
import type { LobbyMember, LobbyState } from "./lobby";
import { arenaLayout, arenaSeats, type ArenaLayout } from "./arena";

interface Seat {
    team: number;     // subteamIndex, from 1
    position: number; // intraSubteamPosition, from 1
    member: LobbyMember | null;
}

/**
 * The teams of an Arena lobby. Each team has a few seats; tap an empty seat, or a team's Join
 * button, to move there. Team and seat numbers start at 1, as in the League client.
 */
export default defineComponent({
    props: {
        state: { type: Object as PropType<LobbyState>, required: true }
    },

    data() {
        return {
            // "team,position" of the seat being taken, while the request is on its way.
            moving: ""
        };
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        layout(): ArenaLayout {
            const known = arenaLayout(this.state.gameConfig.queueId);
            if (known) return known;

            // Unknown Arena queue: fit the teams players are already on, at least eight teams of two.
            const size = Math.max(2, ...this.state.members.map(m => m.intraSubteamPosition || 0));
            const teams = Math.max(Math.ceil((this.state.gameConfig.maxLobbySize || 16) / size), ...this.state.members.map(m => m.subteamIndex || 0));
            return { teams, size };
        },

        /**
         * @returns every team with its seats, filled with the members sitting there
         */
        teams(): Seat[][] {
            return arenaSeats(this.state.members, this.layout)
                .map((row, team) => row.map((member, position) => ({ team: team + 1, position: position + 1, member })));
        },

        /**
         * @returns members not on any team (yet)
         */
        unassigned(): LobbyMember[] {
            const seated = this.teams.flat().map(s => s.member);
            return this.state.members.filter(m => !seated.includes(m));
        },

        myTeam(): number {
            return this.state.localMember.subteamIndex || 0;
        }
    },

    methods: {
        filled(seats: Seat[]): number {
            return seats.filter(s => s.member).length;
        },

        isFull(seats: Seat[]): boolean {
            return seats.every(s => !!s.member);
        },

        /**
         * @returns whether the local player can move to the team
         */
        canJoin(seats: Seat[]): boolean {
            return !this.moving && seats[0].team !== this.myTeam && seats.some(s => !s.member);
        },

        /**
         * Takes the first empty seat on the team.
         */
        joinTeam(seats: Seat[]) {
            if (!this.canJoin(seats)) return;
            this.takeSeat(seats.filter(s => !s.member)[0]);
        },

        /**
         * Moves the local player to an empty seat, also within their own team. Taken seats
         * (including our own) do nothing.
         */
        takeSeat(seat: Seat) {
            if (seat.member || this.moving) return;
            this.moving = seat.team + "," + seat.position;
            this.root.request("/lol-lobby/v2/lobby/subteamData", "PUT", JSON.stringify({
                subteamIndex: seat.team,
                intraSubteamPosition: seat.position
            })).then(result => {
                this.moving = "";
                if (result.status >= 200 && result.status < 300) return;
                const reason = result.content && typeof result.content.message === "string" ? result.content.message : "error " + result.status;
                this.root.showNotification("Could not switch teams: " + reason);
            });
        },

        isMoving(seat: Seat): boolean {
            return this.moving === seat.team + "," + seat.position;
        },

        isMe(member: LobbyMember | null): boolean {
            return !!member && member.summonerId === this.state.localMember.summonerId;
        },

        memberIcon(member: LobbyMember): string {
            return `https://ddragon.leagueoflegends.com/cdn/${this.root.ddragonVersion}/img/profileicon/${member.summoner.profileIconId}.png`;
        }
    }
});
