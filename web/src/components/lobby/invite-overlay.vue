<template>
    <transition enter-active-class="fadeInUp" leave-active-class="fadeOutDown">
        <div class="invite-overlay" v-show="show">
            <highlightable><i class="ion-minus close" @click="$emit('close')"></i></highlightable>
            <div class="header">Invites</div>

            <div class="invite-summoner">
                <input ref="inviteField" v-model="inviteName" type="text" autocomplete="off" spellcheck="false" placeholder="Riot ID (Name#TAG)" maxlength="32" @keyup.enter="inviteManually" autocorrect="off" autocapitalize="off">
                <div class="circular-button" @click="inviteManually"><i class="ion-plus"></i></div>
            </div>

            <div class="content">
                <template v-if="state.invitations.length">
                    <span class="section-header">Invited</span>
                    <div class="invite" v-for="invite in state.invitations" :key="'i' + invite.toSummonerId">
                        <img class="icon" :src="profileIcon(invite.toSummoner.profileIconId)">
                        <div class="texts">
                            <span class="name">{{ invite.toSummoner.displayName }}</span>
                            <span class="status">{{ invite.state }}</span>
                        </div>
                        <i class="action" :class="getInvitationIcon(invite)"></i>
                    </div>
                </template>

                <span class="section-header">Friends</span>
                <div class="empty" v-if="!onlineFriends.length">No friends online in League</div>
                <div class="invite" v-for="friend in onlineFriends" :key="'f' + friend.summonerId" @click="invite(friend.summonerId)">
                    <highlightable class="row">
                        <img class="icon" :src="profileIcon(friend.iconId)">
                        <div class="texts">
                            <span class="name">{{ friend.name }}</span>
                            <span class="status"><span class="dot" :class="friend.status.toLowerCase()"></span>{{ friend.status }}</span>
                        </div>
                        <i class="action ion-plus"></i>
                    </highlightable>
                </div>

                <template v-if="suggestedRows.length">
                    <span class="section-header">Suggested</span>
                    <div class="invite" v-for="player in suggestedRows" :key="'s' + player.summonerId" @click="invite(player.summonerId)">
                        <highlightable class="row">
                            <img class="icon" :src="profileIcon(player.iconId)">
                            <div class="texts">
                                <span class="name">{{ player.name }}</span>
                            </div>
                            <i class="action ion-plus"></i>
                        </highlightable>
                    </div>
                </template>
            </div>
        </div>
    </transition>
</template>

<script lang="ts" src="./invite-overlay.ts"></script>

<style lang="stylus" scoped>
    @import "../../common.styl"

    search-border-width = 5px

    .fadeInUp, .fadeOutDown
        animation-duration 0.4s !important

    .invite-overlay
        position absolute
        top 165px
        left 0
        right 0
        bottom 0
        z-index 1
        display flex
        flex-direction column
        color #f0e6d3
        background-image url(../../static/magic-background.jpg)
        background-repeat no-repeat
        background-size cover

        .close
            position absolute
            top 22px
            right 40px
            font-size 70px

        & > .header
            width 100%
            text-align center
            border-bottom 1px solid lightgray
            margin-top 20px
            padding-bottom 20px
            font-family "LoL Body"
            font-size 60px

        .content
            flex 1
            overflow-y scroll
            -webkit-overflow-scrolling touch

    .invite-summoner
        display flex
        align-items center

    .section-header
        display block
        font-family "LoL Display"
        font-size 30px
        padding 20px
        text-transform uppercase
        color #f0e6d2
        font-weight 700
        letter-spacing 0.075em

    input
        box-sizing border-box
        flex 1
        height 110px
        padding 20px
        margin 20px 10px 20px 20px
        -webkit-appearance none
        outline none
        border-radius 0
        color #f0e6d2
        font-size 40px
        font-family "LoL Body"
        border 3px solid #785a28
        background-color black

    .invite
        margin 0 20px
        border-bottom 1px solid alpha(#cdbe93, 0.4)

        // The row layout applies to the invite itself (invited players) and to the
        // highlightable wrapper around clickable rows.
        &, .row
            display flex
            align-items center
            padding 20px 10px

        .row
            flex 1
            min-width 0
            padding 0

        .icon
            width 96px
            height 96px
            flex-shrink 0
            margin-right 30px
            border-radius 50%
            border 3px solid #785a28
            box-sizing border-box
            object-fit cover

        .texts
            flex 1
            min-width 0
            display flex
            flex-direction column

        .name
            font-size 45px
            white-space nowrap
            overflow hidden
            text-overflow ellipsis

        .status
            display flex
            align-items center
            margin-top 4px
            font-size 30px
            color alpha(#f0e6d2, 0.6)

        .dot
            width 20px
            height 20px
            margin-right 12px
            border-radius 50%

            &.online
                background-color #0acf83

            &.away
                background-color #e2b33c

            &.busy
                background-color #e84057

        .action
            margin-left 30px
            font-size 45px

    .empty
        margin 0 30px 20px
        font-size 32px
        color alpha(#f0e6d2, 0.6)
</style>