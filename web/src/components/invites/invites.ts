import { defineComponent } from "vue";
import { rootOf, type RootApi } from "../root/root-api";
import { normalizeSummoner, type Summoner } from "@/util/summoner";
import { LatestOnly } from "@/util/latest";

interface Invite {
    invitationId: string;
    canAcceptInvitation: boolean;
    fromSummonerId: number;
    fromSummoner: Summoner; // added by us
    queueName: string; // added by us
    mapName: string; // added by us
    gameConfig: { mapId: number, queueId: number };
    state: "Pending" | "Declined";
}

export default defineComponent({
    data() {
        return {
            invites: [] as Invite[]
        };
    },

    mounted() {
        // Lookups below take a while, so a newer update can finish first. Only the newest one is applied.
        const latest = new LatestOnly();
        const handleInvitationUpdate = async () => {
            const token = latest.next();
            const result = await this.root.request("/lol-lobby/v2/received-invitations");
            if (!latest.isCurrent(token)) return;

            if (result.status !== 200) {
                this.invites = [];
                return;
            }

            // Load and queue summoner info.
            const newInvites: Invite[] = result.content;
            for (const invite of newInvites) {
                invite.fromSummoner = normalizeSummoner((await this.root.request("/lol-summoner/v1/summoners/" + invite.fromSummonerId)).content);

                const queueInfo = await this.root.request("/lol-game-queues/v1/queues/" + invite.gameConfig.queueId);
                invite.queueName = queueInfo.status === 200 ? queueInfo.content.description : "";

                const mapInfo = await this.root.request("/lol-maps/v1/map/" + invite.gameConfig.mapId);
                invite.mapName = mapInfo.status === 200 ? mapInfo.content.name : "";
            }

            // A newer update started while this one was loading: drop this one so old invites don't come back.
            if (!latest.isCurrent(token)) return;

            this.invites = newInvites;
        };

        // Start observing invitation changes.
        this.root.observe("/lol-lobby/v2/received-invitations", handleInvitationUpdate);

        // Check for initial pending invites.
        handleInvitationUpdate();
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        /**
         * @returns only the pending invites (the ones that can be accepted)
         */
        pendingInvites(): Invite[] {
            return this.invites.filter(x => x.state === "Pending");
        }
    },

    methods: {
        /**
         * Accepts the specified invite.
         */
        acceptInvite(invite: Invite) {
            this.root.request("/lol-lobby/v2/received-invitations/" + invite.invitationId + "/accept", "POST");
        },

        /**
         * Declines the specified invite.
         */
        declineInvite(invite: Invite) {
            this.root.request("/lol-lobby/v2/received-invitations/" + invite.invitationId + "/decline", "POST");
        },

        /**
         * @returns details of the invite, showing the gamemode and map.
         */
        getInviteDetails(invite: Invite): string {
            return (invite.queueName || "Unknown Queue") + " - " + (invite.mapName || "Unknown Map");
        },

        /**
         * @returns the path to the icon for the inviter
         */
        getSummonerIcon(invite: Invite): string {
            return `https://ddragon.leagueoflegends.com/cdn/${this.root.ddragonVersion}/img/profileicon/${invite.fromSummoner.profileIconId}.png`;
        }
    }
});
