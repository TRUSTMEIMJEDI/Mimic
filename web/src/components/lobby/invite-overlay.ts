import { defineComponent, type PropType } from "vue";
import { rootOf, type RootApi } from "../root/root-api";
import type { InvitationMetadata, LobbyState } from "./lobby";

interface InvitationSuggestion {
    summonerId: number;
    summonerName: string;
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
        inviteManually() {
            this.root.request("/lol-summoner/v1/summoners?name=" + encodeURIComponent(this.inviteName)).then(result => {
                if (result.status !== 200) {
                    alert("Summoner " + this.inviteName + " was not found. Did you spell the name properly?");
                    return;
                }

                this.invite(result.content.summonerId);
                this.inviteName = ""; // clear field
            });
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
