<template>
    <transition enter-active-class="fadeInUp" leave-active-class="fadeOutDown">
        <div class="rune-pages" v-if="show">
            <i class="ion-minus close" @click="$emit('close')"></i>
            <div class="header">Rune Pages</div>

            <div class="content">
                <span class="section-header">Suggested{{ championName ? " for " + championName : "" }}</span>
                <div class="page-row" v-for="(s, idx) in suggestions" :key="'s' + idx"
                     :class="{ selected: isSuggestionInUse(s), busy: applying === idx }" @click="applySuggestion(s, idx)">
                    <div class="page-keystone" :style="iconStyle(findRune(s.perks[0] && s.perks[0].id))"></div>
                    <div class="page-secondary" :style="iconStyle(findTree(s.secondaryPerkStyleId))"></div>
                    <span class="page-name">{{ suggestionName(s, idx) }}</span>
                    <i v-if="isSuggestionInUse(s)" class="ion-checkmark"></i>
                </div>
                <p v-if="!championId" class="empty">Pick or hover a champion to see suggested runes.</p>
                <p v-else-if="!suggestions.length && !loadingSuggestions" class="empty">No suggestions for this champion.</p>

                <span class="section-header">Your pages</span>
                <div class="page-row" v-for="p in pages" :key="p.id" :class="{ selected: isCurrent(p) }" @click="champSelect.useRunePage(p.id)">
                    <div class="page-keystone" :style="iconStyle(findRune(p.selectedPerkIds[0]))"></div>
                    <div class="page-secondary" :style="iconStyle(findTree(p.subStyleId))"></div>
                    <span class="page-name">{{ p.name }}</span>
                    <i v-if="isCurrent(p)" class="ion-checkmark"></i>
                </div>
            </div>

            <lcu-button class="edit-button" @click="$emit('edit')">Edit runes</lcu-button>
        </div>
    </transition>
</template>

<script lang="ts" src="./rune-pages.ts"></script>

<style lang="stylus">
    body.has-notch .rune-pages
        margin-top calc(env(safe-area-inset-top) + 30px)
        padding-bottom calc(env(safe-area-inset-bottom) + 20px)
</style>

<style lang="stylus" scoped>
    @import "../../common.styl"

    .fadeInUp, .fadeOutDown
        animation-duration 0.4s !important

    .rune-pages
        position absolute
        top timer-status-height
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
        overflow-x hidden
        -webkit-overflow-scrolling touch
        padding-bottom 20px

    .section-header
        font-family "LoL Display"
        font-size 50px
        padding 30px 20px 30px 20px
        display block
        text-transform uppercase
        color #f0e6d2
        font-weight 700
        letter-spacing 0.075em

    .page-row
        display flex
        flex-direction row
        align-items center
        margin 0 30px 20px 30px
        padding 20px 30px
        border 2px solid alpha(#785a28, 0.8)
        background-color alpha(#010a13, 0.6)

        &.selected
            border-color #c8aa6e
            background-color alpha(#1e2328, 0.9)

        &.busy
            opacity 0.5

        .page-keystone
            flex 0 0 110px
            height 110px
            background-size cover

        .page-secondary
            flex 0 0 60px
            height 60px
            margin-left -20px
            align-self flex-end
            background-size cover

        .page-name
            flex 1
            margin-left 30px
            font-family "LoL Body"
            font-size 45px
            color #f0e6d2
            overflow hidden
            text-overflow ellipsis
            white-space nowrap

        i
            margin-left 20px
            font-size 60px
            color #c8aa6e

    .empty
        margin 0 30px 20px 30px
        font-family "LoL Body"
        font-size 40px
        color #a09b8c

    .edit-button
        margin 20px auto
</style>
