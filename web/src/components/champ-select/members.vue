<template>
    <div class="scrollable-content">
        <!-- Swap requests from teammates, answered here like the League client's prompt. -->
        <div class="swap-request" v-for="request in incomingSwaps" :key="request.kind + request.swap.id">
            <span class="swap-text">{{ request.text }}</span>
            <div class="swap-answers">
                <a class="swap-answer accept" @click="answerSwap(request.kind, request.swap, true)">Accept</a>
                <a class="swap-answer" @click="answerSwap(request.kind, request.swap, false)">Decline</a>
            </div>
        </div>

        <!-- One section per team: just your team in most modes, every Arena team (yours first) in Arena. -->
        <div class="team" v-for="section in teamSections" :key="section.key">
            <span class="team-name">{{ section.name }}</span>
            <template v-for="member in section.members" :key="member.cellId">
                <div class="team-member my">
                    <div class="member-background" :style="getBackgroundStyle(member)"></div>
                    <div class="active-background" :class="getActiveOverlayClass(member)"></div>
                    <div class="summoner-spells" v-if="member.playerType !== 'BOT'">
                        <img :src="getSummonerSpellImage(member.spell1Id)">
                        <img :src="getSummonerSpellImage(member.spell2Id)">
                    </div>
                    <div class="info" :class="member.playerType === 'BOT' && 'bot'">
                        <span class="name">{{ member.displayName }}</span>
                        <span class="state">{{ getMemberSubtext(member) }}</span>
                    </div>

                    <div class="right">
                        <img v-if="roleIcon(member)" class="role-icon" :src="roleIcon(member)" :title="roleTitle(member)">

                        <!-- Up/down arrows, like the League client's swap button. Gold while a request waits. -->
                        <a v-if="canSwapWith(member)" class="swap-button" :class="{ sent: hasSentSwap(member), open: swapMenuCell === member.cellId }"
                           title="Swap" @click="toggleSwapMenu(member)">
                            <svg viewBox="0 0 24 24"><path d="M7 3 2.5 8H6v9h2V8h3.5L7 3Zm10 18 4.5-5H18V7h-2v9h-3.5L17 21Z"/></svg>
                        </a>
                    </div>
                </div>

                <div class="swap-menu" v-if="swapMenuCell === member.cellId && canSwapWith(member)">
                    <a class="swap-option" v-if="positionSwap(member.cellId)"
                       :class="{ disabled: !canUseSwap(positionSwap(member.cellId)) }"
                       @click="toggleSwap('position-swaps', positionSwap(member.cellId))">
                        <span class="option-title">{{ positionSwap(member.cellId)?.state === 'SENT' ? 'Cancel role swap request' : 'Swap roles' }}</span>
                        <span class="option-detail">{{ roleSwapDetail(member) }}</span>
                    </a>
                    <a class="swap-option" v-if="pickOrderSwap(member.cellId)"
                       :class="{ disabled: !canUseSwap(pickOrderSwap(member.cellId)) }"
                       @click="toggleSwap('pick-order-swaps', pickOrderSwap(member.cellId))">
                        <span class="option-title">{{ pickOrderSwap(member.cellId)?.state === 'SENT' ? 'Cancel pick order swap request' : 'Swap pick order' }}</span>
                        <span class="option-detail">{{ pickSwapDetail(member) }}</span>
                    </a>
                </div>
            </template>
        </div>

        <div class="team enemy-team" v-if="state.theirTeam.length > 0">
            <span class="team-name">Enemy Team</span>
            <div class="team-member enemy" v-for="member in state.theirTeam">
                <div class="member-background" :style="getBackgroundStyle(member)"></div>
                <div class="active-background" :class="getActiveOverlayClass(member)"></div>
                <div class="info">
                    <span class="name">{{ member.displayName }}</span>
                    <span class="state">{{ getMemberSubtext(member) }}</span>
                </div>
                <div class="right">
                    <img v-if="roleIcon(member)" class="role-icon" :src="roleIcon(member)" :title="roleTitle(member)">
                </div>
            </div>
        </div>
    </div>
</template>

<script lang="ts" src="./members.ts"></script>

<style lang="stylus" scoped>
    @require "../../common.styl"

    .scrollable-content
        // String interpolation is needed because variables are ignored in calc.
        flex 1
        overflow-y scroll
        -webkit-overflow-scrolling touch // smooth scrolling on ios

    .team
        display flex
        flex-direction column
        padding-top 20px

    .team-name
        padding 5px 20px
        height 50px
        font-size 40px
        color #f0e6d2
        letter-spacing 0.05em
        font-family "LoL Display Bold"
        text-transform uppercase

    .team-member
        height team-member-height
        box-sizing border-box
        border-bottom 1px solid #cdbe93
        position relative
        display flex
        align-items center
        color white

        &:first-of-type
            border-top 1px solid #cdbe93

    .summoner-spells
        margin 10px 20px
        display flex
        flex-direction column
        align-items center
        justify-content space-around

        img
            width 60px
            height 60px

    .info
        display flex
        flex-direction column
        min-width 0
        font-family "LoL Body"

        .name, .state
            white-space nowrap
            overflow hidden
            text-overflow ellipsis

        .name
            font-size 45px
            text-shadow 4px 4px 5px #111

        .state
            display inline-block
            height 30px
            transition 0.3s ease
            font-size 30px
            color #fffaef
            text-shadow 4px 4px 5px #111

        .state:empty
            height 0

    .enemy .info, .info.bot
        margin-left 20px

    // Role icon and swap button, at the right end of the row like the lobby's role icons.
    .right
        margin-left auto
        margin-right 24px
        padding-left 20px
        display flex
        align-items center
        flex-shrink 0

    .role-icon
        width 80px
        height 80px
        filter drop-shadow(2px 2px 4px #111)

    .swap-button
        margin-left 20px
        width 84px
        height 84px
        display flex
        align-items center
        justify-content center
        border 2px solid alpha(#c8aa6e, 0.7)
        border-radius 50%
        background-color rgba(1, 10, 19, 0.75)
        color #f0e6d2

        svg
            width 50px
            height 50px
            fill currentColor

        &.sent, &.open
            border-color #c8aa6e
            color #c8aa6e

        &:active
            opacity 0.7

    .swap-menu
        border-bottom 1px solid #cdbe93
        background-color rgba(1, 10, 19, 0.85)

    .swap-option
        display flex
        flex-direction column
        padding 20px 32px
        font-family "LoL Body"
        color #f0e6d2

        & + .swap-option
            border-top 1px solid alpha(#c8aa6e, 0.3)

        .option-title
            font-size 40px

        .option-detail
            margin-top 4px
            font-size 32px
            color #a09b8c

        .option-detail:empty
            display none

        &.disabled
            opacity 0.4
            pointer-events none

        &:active
            background-color alpha(#c8aa6e, 0.15)

    .swap-request
        display flex
        align-items center
        margin 20px 20px 0 20px
        padding 20px 24px
        border 2px solid #c8aa6e
        background-color rgba(1, 10, 19, 0.85)
        font-family "LoL Body"

        .swap-text
            flex 1
            font-size 36px
            color #f0e6d2

        .swap-answers
            display flex
            flex-shrink 0
            margin-left 20px

        .swap-answer
            padding 16px 28px
            margin-left 12px
            border 2px solid alpha(#c8aa6e, 0.6)
            font-family "LoL Display Bold"
            font-size 34px
            text-transform uppercase
            color #f0e6d2

            &.accept
                border-color #0acbe6
                color #0acbe6

            &:active
                opacity 0.7

    .member-background
        position absolute
        z-index -1
        left 0
        top 0
        bottom 0
        right 0
        background-repeat no-repeat
        background-position 0 -80px
        background-size cover
        transition 0.3s ease

        &:after
            content ""
            position absolute
            left 0
            top 0
            bottom 0
            right 0
            background-image linear-gradient(to left, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.4) 100%)

    @keyframes champ-select-active-background
        0% { background-position: 100% 0; }
        50% { background-position: 0 100%; }
        100% { background-position: 100% 0; }

    .active-background
        transition 0.3s ease
        position absolute
        z-index -1
        left 0
        top 0
        bottom 0
        right 0
        opacity 0
        animation champ-select-active-background 5s ease infinite

        &.picking
            opacity 1
            background linear-gradient(186deg, alpha(#197e99, 0.5), alpha(#134b6d, 0.3), alpha(#197e99, 0.6), alpha(#1e465d, 0.4))
            background-size 400% 400%

        &.banning
            opacity 1
            background linear-gradient(186deg, alpha(#c6403b, 0.4), alpha(#f9413f, 0.2), alpha(#ec3930, 0.5), alpha(#ee241d, 0.3))
            background-size 400% 400%
</style>