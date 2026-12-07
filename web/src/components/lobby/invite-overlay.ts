import { defineComponent, type PropType } from "vue";
import { rootOf, type RootApi } from "../root/root-api";
import type { InvitationMetadata, LobbyState } from "./lobby";
import { riotId, type SummonerNameFields } from "@/util/summoner";
import { excludedInviteIds, invitableFriends, type ChatFriend, type InviteRow } from "./invite-friends";

interface InvitationSuggestion extends SummonerNameFields {
    summonerId: number;
}

/**
 * Overlay that shows the pending invites for the lobby and allows inviting online friends,
 * players the client suggests, and anyone by Riot ID.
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
            friends: [] as ChatFriend[],
            suggestions: [] as InvitationSuggestion[],

            // Names and icons of suggested players, which the suggestions endpoint only gives an id for.
            suggestionDetails: {} as { [summonerId: number]: { name: string, iconId: number | null } }
        };
    },

    watch: {
        show: {
            // Friends are loaded each time the overlay opens, so their status is current.
            handler(show: boolean) {
                if (show) this.loadFriends();
            },
            immediate: true
        }
    },

    mounted() {
        this.root.observe("/lol-suggested-players/v1/suggested-players", result => {
            this.suggestions = result.status === 200 && Array.isArray(result.content) ? result.content : [];
            this.loadSuggestionDetails();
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
        },

        /**
         * @returns ids of players already in the lobby or invited, which are not offered again
         */
        excludedIds(): number[] {
            return excludedInviteIds(this.state);
        },

        /**
         * @returns friends that are online in League and can be invited, most available first
         */
        onlineFriends(): InviteRow[] {
            return invitableFriends(this.friends, this.excludedIds);
        },

        /**
         * @returns suggested players that are not already listed as friends, in the lobby or invited
         */
        suggestedRows(): InviteRow[] {
            const excluded = this.excludedIds.concat(this.onlineFriends.map(x => x.summonerId));
            return this.suggestions
                .filter(x => x.summonerId && !excluded.includes(x.summonerId))
                .map(x => {
                    const details = this.suggestionDetails[x.summonerId];
                    return {
                        summonerId: x.summonerId,
                        name: details ? details.name : riotId(x, "Loading…"),
                        iconId: details ? details.iconId : null,
                        status: ""
                    };
                });
        }
    },

    methods: {
        /**
         * Loads the friend list once. Friends that come online while the overlay is open show up the next time it opens.
         */
        async loadFriends() {
            const result = await this.root.request("/lol-chat/v1/friends");
            this.friends = result.status === 200 && Array.isArray(result.content) ? result.content : [];
        },

        /**
         * Looks up names and profile icons for suggested players we have not resolved yet.
         */
        async loadSuggestionDetails() {
            for (const suggestion of this.suggestions) {
                const id = suggestion.summonerId;
                if (!id || this.suggestionDetails[id]) continue;

                const result = await this.root.request("/lol-summoner/v1/summoners/" + id);
                const summoner = result.status === 200 && result.content ? result.content : null;
                this.suggestionDetails[id] = {
                    name: riotId(summoner, riotId(suggestion, "Unknown player")),
                    iconId: summoner && typeof summoner.profileIconId === "number" ? summoner.profileIconId : null
                };
            }
        },

        /**
         * @returns the profile icon URL for the specified icon id, or the default icon while it is unknown
         */
        profileIcon(iconId: number | null | undefined): string {
            return `https://ddragon.leagueoflegends.com/cdn/${this.root.ddragonVersion}/img/profileicon/${typeof iconId === "number" ? iconId : 29}.png`;
        },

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
