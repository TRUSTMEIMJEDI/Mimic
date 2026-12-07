import { defineComponent, type PropType } from "vue";
import type { ChampSelectApi, ChampSelectMember, ChampSelectState } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";
import { POSITION_NAMES } from "@/constants";

export default defineComponent({
    props: {
        state: { type: Object as PropType<ChampSelectState>, required: true }
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        champSelect(): ChampSelectApi {
            return champSelectOf(this);
        }
    },

    methods: {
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
         * @returns the subtext for the specified member.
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

            if (!member.assignedPosition) return extra;
            return POSITION_NAMES[member.assignedPosition.toUpperCase()] + (extra ? " - " + extra : "");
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
