<template>
    <div class="lobby-member">
        <div class="left">
            <img :src="summonerIcon">
            <span class="name">
                <i v-if="member.isLeader" class="ion-ribbon-b"></i>
                {{ member.summoner.displayName }}
            </span>
        </div>

        <div class="right">
            <!-- Your own roles open the role picker. -->
            <template v-if="showPositions && member.isLocalMember">
                <highlightable>
                    <img
                        class="role"
                        @click="$emit('roles', true)"
                        :src="roleImage(member.firstPositionPreference)">
                </highlightable>

                <highlightable>
                    <img
                        class="role"
                        v-if="member.firstPositionPreference !== 'FILL'"
                        @click="$emit('roles', false)"
                        :src="roleImage(member.secondPositionPreference)">
                </highlightable>
            </template>

            <!-- Teammates' roles are shown the same way, but read only. -->
            <template v-if="showPositions && !member.isLocalMember">
                <img class="role" :src="roleImage(member.firstPositionPreference)" :title="positionName(member.firstPositionPreference)">
                <img
                    class="role"
                    v-if="member.firstPositionPreference !== 'FILL'"
                    :src="roleImage(member.secondPositionPreference)"
                    :title="positionName(member.secondPositionPreference)">
            </template>

            <template v-if="showModeration && !member.isLocalMember">
                <!-- Gray crown: make this player the party owner. -->
                <i class="ion-ribbon-a promote" title="Make party owner" @click="$emit('promote')"></i>
                <!-- Whether this player may invite others; gold while they may. -->
                <i
                    :class="[member.allowedInviteOthers ? 'ion-person-add' : 'ion-person', 'invite-permission', { allowed: member.allowedInviteOthers }]"
                    :title="member.allowedInviteOthers ? 'Can invite others (tap to stop)' : 'Allow inviting others'"
                    @click="$emit('invite')"></i>
                <i class="ion-close-circled" title="Kick from the lobby" @click="$emit('kick')"></i>
            </template>
        </div>
    </div>
</template>

<script lang="ts">
    import { defineComponent, type PropType } from "vue";
    import type { LobbyMember } from "./lobby";
    import { POSITION_NAMES, roleImage } from "../../constants";
    import { rootOf } from "../root/root-api";

    export default defineComponent({
        props: {
            member: { type: Object as PropType<LobbyMember>, required: true },
            showPositions: { type: Boolean, default: false },
            showModeration: { type: Boolean, default: false }
        },

        emits: ["promote", "invite", "kick", "roles"],

        computed: {
            summonerIcon(): string {
                return `https://ddragon.leagueoflegends.com/cdn/${rootOf(this).ddragonVersion}/img/profileicon/${this.member.summoner.profileIconId}.png`;
            }
        },

        methods: {
            positionName(role: string): string {
                return POSITION_NAMES[role] || "No role";
            },

            // Import the roleImage helper from constants.
            roleImage
        }
    });
</script>

<style lang="stylus" scoped>
    .lobby-member
        display flex
        flex-direction row
        align-items center
        justify-content space-between
        margin 0 20px
        padding 20px 0
        border-bottom 1px solid rgba(255, 255, 255, 0.3)

        .left
            display flex
            flex-direction row
            align-items center
            flex 1
            min-width 0

        .left img
            flex-shrink 0
            box-sizing border-box
            width 110px
            height 110px
            border-radius 50%
            border 3px solid #ae8939

        .name
            margin-left 20px
            color white
            font-size 56px
            white-space nowrap
            overflow hidden
            text-overflow ellipsis

        .name i
            color #f0e6d3
            margin-right 4px

        .right
            display flex
            flex-direction row
            align-items center
            flex-shrink 0
            margin-left 12px
            color white
            font-size 70px

        .right i
            margin 20px 14px

            &.promote
                color #a09b8c // gray, so it reads apart from the leader's gold crown

            &.invite-permission
                color #a09b8c

                &.allowed
                    color #c8aa6e

        .right img.role
            width 85px
            height 85px
            margin 0 10px
</style>
