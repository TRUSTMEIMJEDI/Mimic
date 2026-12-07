import { defineComponent, type PropType } from "vue";
import { rootOf, type RootApi } from "../root/root-api";
import type { InvitationMetadata, LobbyState } from "./lobby";
import { riotId, type SummonerNameFields } from "@/util/summoner";

interface InvitationSuggestion extends SummonerNameFields {
    summonerId: number;
}

/**
 * Overlay that shows the pending invites for the lobby and allows inviting more people.
 */
export default defineComponent({
    props: {
        show: { type: Boolean, default: false },
        state: { type: Object as PropType<LobbyState>, required: true }
    },

    emits: ["close"],

    data() {
        return {
            inviteName: "",
            suggestions: [] as InvitationSuggestion[]
        };
    },

    mounted() {
        this.root.observe("/lol-suggested-players/v1/suggested-players", result => {
            this.suggestions = result.status === 200 ? result.content : [];
        });

        const field = this.$refs.inviteField as HTMLInputElement;
        field.addEventListener("focus", () => {
            document.body.classList.add("in-input");
        });

        field.addEventListener("blur", () => {
            document.body.classList.remove("in-input");
        });
    },

    unmounted() {
        this.root.unobserve("/lol-suggested-players/v1/suggested-players");
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        }
    },

    methods: {
        /**
         * Invites the summoner with the specified id.
         */
        invite(toSummonerId: number) {
            this.root.request("/lol-lobby/v2/lobby/invitations", "POST", JSON.stringify([{ toSummonerId }]));
        },

        /**
         * Searches for the summoner the user entered, inviting them if they exist.
         */
        async inviteManually() {
            const name = this.inviteName.trim();
            if (!name) return;

            const summonerId = await this.lookupSummonerId(name);
            if (!summonerId) {
                alert("Could not find " + name + ". Enter their full Riot ID, including the tag (e.g. Name#EUW).");
                return;
            }

            this.invite(summonerId);
            this.inviteName = ""; // clear field
        },

        /**
         * Finds the summoner id for a Riot ID ("Name#TAG") or a legacy summoner name. Returns 0 if not found.
         */
        async lookupSummonerId(name: string): Promise<number> {
            const hash = name.lastIndexOf("#");
            if (hash > 0) {
                const gameName = encodeURIComponent(name.slice(0, hash).trim());
                const tagLine = encodeURIComponent(name.slice(hash + 1).trim());

                const alias = await this.root.request(`/lol-summoner/v1/alias/lookup?gameName=${gameName}&tagLine=${tagLine}`);
                if (alias.status === 200 && alias.content) {
                    if (alias.content.summonerId) return alias.content.summonerId;

                    if (alias.content.puuid) {
                        const summoner = await this.root.request("/lol-summoner/v2/summoners/puuid/" + encodeURIComponent(alias.content.puuid));
                        if (summoner.status === 200 && summoner.content && summoner.content.summonerId) return summoner.content.summonerId;
                    }
                }
            }

            // Legacy summoner names (and clients that resolve a full Riot ID by name).
            const result = await this.root.request("/lol-summoner/v1/summoners?name=" + encodeURIComponent(name));
            return result.status === 200 && result.content && result.content.summonerId ? result.content.summonerId : 0;
        },

        /**
         * @returns the name to show for the specified suggested player
         */
        suggestionName(suggestion: InvitationSuggestion): string {
            return riotId(suggestion);
        },

        /**
         * Returns an icon name that shows the state of the specified invite.
         */
        getInvitationIcon(invite: InvitationMetadata): string {
            if (invite.state === "Declined") return "ion-close";
            if (invite.state === "Accepted") return "ion-checkmark";
            if (invite.state === "Kicked") return "ion-close"; // maybe find a better icon for this?
            return "ion-ios-more";
        }
    }
});
