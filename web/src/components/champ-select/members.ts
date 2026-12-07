import { defineComponent, type PropType } from "vue";
import type { ChampSelectApi, ChampSelectMember, ChampSelectState } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";
import { POSITION_NAMES, roleImage, type Role } from "@/constants";
import { specialChampionName, splitTeams } from "../lobby/arena";
import { canUseSwap, incomingSwaps, ordinal, pickOrder, swapPath, swapWith, type SwapContract, type SwapKind, type SwapVerb } from "./swaps";

// Arena team names, in seat order, as the League client shows them in champion select.
const ARENA_TEAM_NAMES = ["Poro", "Minion", "Scuttle", "Krug", "Raptor", "Sentinel", "Wolf", "Gromp"];

interface TeamSection {
    key: string;
    name: string;
    members: ChampSelectMember[];
}

interface SwapRequestRow {
    kind: SwapKind;
    swap: SwapContract;
    text: string;
}

export default defineComponent({
    props: {
        state: { type: Object as PropType<ChampSelectState>, required: true }
    },

    data() {
        return {
            // The teammate whose swap menu is open, or -1.
            swapMenuCell: -1
        };
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        champSelect(): ChampSelectApi {
            return champSelectOf(this);
        },

        /**
         * @returns the teams to show. Arena puts every player in one list, so it is split into the
         * client's small teams (cells 0-2, 3-5, ... in Arena 3x6; pairs in duo Arena), with the local
         * player's team first and the others named like in the League client.
         */
        teamSections(): TeamSection[] {
            if (!this.champSelect.isArena) return [{ key: "mine", name: "Your Team", members: this.state.myTeam }];

            const size = this.champSelect.arenaTeamSize;
            const mine = Math.floor(this.state.localPlayerCellId / size);
            const sections = splitTeams(this.state.myTeam, size).map(members => {
                const index = Math.floor(members[0].cellId / size);
                return { index, key: "team" + index, name: index === mine ? "Your Team" : (ARENA_TEAM_NAMES[index] || "Team " + (index + 1)), members };
            });

            return [...sections.filter(x => x.index === mine), ...sections.filter(x => x.index !== mine)]
                .map(({ key, name, members }) => ({ key, name, members }));
        },

        /**
         * @returns swap requests from teammates that wait for our answer
         */
        incomingSwaps(): SwapRequestRow[] {
            return incomingSwaps(this.state).map(({ kind, swap }) => {
                const member = this.state.myTeam.find(x => x.cellId === swap.cellId);
                const name = member ? member.displayName : "A teammate";
                const detail = member ? (kind === "position-swaps" ? this.roleSwapDetail(member) : this.pickSwapDetail(member)) : "";
                const what = kind === "position-swaps" ? " wants to swap roles" : " wants to swap pick order";
                return { kind, swap, text: name + what + (detail ? " (" + detail + ")" : "") };
            });
        }
    },

    methods: {
        /**
         * @returns the role swap with the teammate in the cell, if the client offers one
         */
        positionSwap(cellId: number): SwapContract | undefined {
            return swapWith(this.state.positionSwaps, cellId);
        },

        /**
         * @returns the pick order swap with the teammate in the cell, if the client offers one
         */
        pickOrderSwap(cellId: number): SwapContract | undefined {
            return swapWith(this.state.pickOrderSwaps, cellId);
        },

        /**
         * @returns whether a swap with the teammate can be requested, or our request cancelled
         */
        canSwapWith(member: ChampSelectMember): boolean {
            if (member === this.state.localPlayer || member.playerType === "BOT") return false;
            return canUseSwap(this.positionSwap(member.cellId)) || canUseSwap(this.pickOrderSwap(member.cellId));
        },

        /**
         * @returns whether we asked the teammate for a swap and wait for their answer
         */
        hasSentSwap(member: ChampSelectMember): boolean {
            const sent = (swap?: SwapContract) => !!swap && swap.state === "SENT";
            return sent(this.positionSwap(member.cellId)) || sent(this.pickOrderSwap(member.cellId));
        },

        // For the template: whether a swap option can be tapped.
        canUseSwap,

        toggleSwapMenu(member: ChampSelectMember) {
            this.swapMenuCell = this.swapMenuCell === member.cellId ? -1 : member.cellId;
        },

        /**
         * @returns e.g. "You: Mid → Top" for a role swap with the member
         */
        roleSwapDetail(member: ChampSelectMember): string {
            const mine = this.roleTitle(this.state.localPlayer), theirs = this.roleTitle(member);
            return mine && theirs ? "You: " + mine + " → " + theirs : "";
        },

        /**
         * @returns e.g. "You: 2nd → 4th" for a pick order swap with the member
         */
        pickSwapDetail(member: ChampSelectMember): string {
            const team = this.state.myTeam.map(x => x.cellId);
            const mine = ordinal(pickOrder(this.state.actions, team, this.state.localPlayerCellId));
            const theirs = ordinal(pickOrder(this.state.actions, team, member.cellId));
            return mine && theirs ? "You: " + mine + " → " + theirs : "";
        },

        /**
         * Requests the swap, or cancels our request if it is still waiting.
         */
        toggleSwap(kind: SwapKind, swap: SwapContract | undefined) {
            if (swap && swap.state === "AVAILABLE") this.sendSwap(kind, swap, "request", "Could not request the swap");
            else if (swap && swap.state === "SENT") this.sendSwap(kind, swap, "cancel", "Could not cancel the swap");
            this.swapMenuCell = -1;
        },

        /**
         * Accepts or declines a swap request from a teammate.
         */
        answerSwap(kind: SwapKind, swap: SwapContract, accept: boolean) {
            this.sendSwap(kind, swap, accept ? "accept" : "decline", accept ? "Could not accept the swap" : "Could not decline the swap");
        },

        sendSwap(kind: SwapKind, swap: SwapContract, verb: SwapVerb, failure: string) {
            this.root.request(swapPath(kind, swap.id, verb), "POST").then(result => {
                if (result.status >= 200 && result.status < 300) return;
                const reason = result.content && typeof result.content.message === "string" ? result.content.message : "error " + result.status;
                this.root.showNotification(failure + ": " + reason);
            });
        },

        /**
         * @returns the icon for the member's assigned role, or "" in blind pick and for hidden enemy roles
         */
        roleIcon(member: ChampSelectMember): string {
            if (!member.assignedPosition) return "";
            return roleImage(member.assignedPosition.toUpperCase() as Role);
        },

        /**
         * @returns the name of the member's assigned role, or ""
         */
        roleTitle(member: ChampSelectMember | undefined): string {
            if (!member || !member.assignedPosition) return "";
            return POSITION_NAMES[member.assignedPosition.toUpperCase()] || "";
        },

        /**
         * @returns the name of the champion the member picked or is hovering, or ""
         */
        championName(member: ChampSelectMember): string {
            const act = this.champSelect.getActions(member);
            const champId = (act && act.type !== "ban" ? act.championId : 0) || member.championId || member.championPickIntent;
            const champ = champId ? this.champSelect.championDetails[champId] : null;
            return champ ? champ.name : specialChampionName(champId);
        },

        /**
         * @returns the background champion splash image for the specified member.
         */
        getBackgroundStyle(member: ChampSelectMember): string {
            const act = this.champSelect.getActions(member);
            const champId = (act ? act.championId : 0) || member.championId || member.championPickIntent;
            if (!champId) return "background-color: transparent;";

            const champ = this.champSelect.championDetails[champId];
            if (!champ) return "background-color: transparent;";

            const fade = champId === member.championPickIntent ? "opacity: 0.6;" : "";

            // Show skins if everyone has picked.
            if (this.champSelect.hasEveryonePicked) {
                return `background-image: url(https://cdn.communitydragon.org/latest/champion/${champ.key}/splash-art/centered/skin/${member.selectedSkinId % 1000}), url(https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champ.id}_${member.selectedSkinId % 1000}.jpg); ${fade}`;
            }

            // Else just show the champs.
            return `background-image: url(https://cdn.communitydragon.org/latest/champion/${champ.key}/splash-art/centered), url(https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champ.id}_0.jpg); ${fade}`;
        },

        /**
         * @returns the active overlay animation class for the specified member.
         */
        getActiveOverlayClass(member: ChampSelectMember): string {
            if (!this.state) return "";
            if (this.state.timer.phase !== "BAN_PICK") return "";
            const act = this.champSelect.getActions(member);
            if (!act || act.completed) return "";
            return act.type === "ban" ? "banning" : "picking";
        },

        /**
         * @returns the subtext for the specified member: the champion they picked or are hovering,
         * then what they are doing right now. Their role is shown as an icon instead.
         */
        getMemberSubtext(member: ChampSelectMember): string {
            if (!this.state) return "";
            let extra = this.state.timer.phase === "PLANNING" && member === this.state.localPlayer ? "Declaring Intent" : "";

            const cur = this.champSelect.getActions(member);
            if (cur && !cur.completed && !extra) {
                extra = cur.type === "ban" ? "Banning..." : "Picking...";
            }

            const next = this.champSelect.getActions(member, true);
            if (next && !extra) {
                extra = next.type === "ban" ? "Banning Next..." : "Picking Next...";
            }

            const champion = this.championName(member);
            return champion && extra ? champion + " - " + extra : champion || extra;
        },

        /**
         * @returns the url to the icon for the specified summoner spell id
         */
        getSummonerSpellImage(id: number): string {
            const spell = this.champSelect.summonerSpellDetails[id];
            if (!spell) return "";

            return `https://ddragon.leagueoflegends.com/cdn/${this.root.ddragonVersion}/img/spell/${spell.id}.png`;
        }
    }
});
