<template>
    <div class="player-settings">
        <a class="chevron expand-button" @click="$emit('expand')" v-if="!allowsReroll">
            <i class="ion-chevron-up"></i>
        </a>

        <div class="chevron" v-else>
            <a class="reroll-button bordered" @click="reroll()" :class="{ disabled: !canReroll }">
                <i class="ion-loop" style="margin-right: 15px"></i>
                <span>Reroll {{ rerollState }}</span>
            </a>

            <a class="bench-button bordered" @click="$emit('bench')">
                <i class="ion-chevron-up" style="margin-right: 15px"></i>
                Bench
            </a>
        </div>

        <div class="runes">
            <!-- Opens the list of suggested and saved pages. -->
            <a class="rune-page-button" @click="$emit('pages')">
                <span class="rune-page-name">{{ currentRunePageName }}</span>
                <i class="ion-chevron-down"></i>
            </a>

            <div class="circular-button" @click="$emit('runes')"><i class="ion-edit"></i></div>
        </div>

        <div class="skins" :class="!canPickSkins && 'disabled'">
            <div class="circular-button squared" @click="canPickSkins && $emit('skins')">
                <img :src="skinPickerIcon" style="height: 70px">
            </div>
        </div>

        <div class="summoners">
            <highlightable><img :src="getSummonerSpellImage(state.localPlayer.spell1Id)" @click="$emit('spell', true)"></highlightable>
            <highlightable><img :src="getSummonerSpellImage(state.localPlayer.spell2Id)" @click="$emit('spell', false)"></highlightable>
        </div>
    </div>
</template>

<script lang="ts" src="./player-settings.ts"></script>

<style lang="stylus">
    body.has-notch .player-settings
        padding-bottom calc(env(safe-area-inset-bottom) + 20px) // 10px by default
</style>

<style lang="stylus" scoped>
    @require "../../common.styl"

    .skins.disabled
        filter grayscale()

    .circular-button.squared
        border-radius 0

        &::after
            border-radius 0

    .reroll-button:active, .bench-button:active, .expand-button:active
        opacity 0.7

    .player-settings
        position relative
        box-sizing border-box
        border-top 1px solid rgba(240, 230, 210, 0.5)
        background-color rgba(0, 0, 0, 0.5)
        height player-settings-height
        display flex
        align-items center
        padding 10px

    .chevron
        position absolute
        top 0
        left 50%
        width 100%
        transform translate(-50%, -100%)
        font-size 50px
        border-top-left-radius 8px
        border-top-right-radius 8px
        display flex
        align-items center
        justify-content center
        text-transform uppercase

    .expand-button
        padding 4px 40px
        color white
        border 1px solid rgba(240, 230, 210, 0.7)
        border-bottom-width 0
        background-color rgba(0, 0, 0, 0.5)
        width 40px

    .bordered
        padding 6px 30px
        color #b6dbdb
        border 2px solid #0596aa
        border-bottom-width 0
        background-color rgba(0, 0, 0, 0.7)
        font-family LoL Display

        &.disabled
            color #657a7a

        &.reroll-button
            margin-right 20px

        &.bench-button
            margin-left 20px

    .runes
        flex 1
        display flex
        flex-direction row
        align-items center

        .rune-page-button
            flex 1
            min-width 0
            height 90px
            box-sizing border-box
            display flex
            align-items center
            padding 0 20px
            border 2px solid #785a28
            background-color rgba(1, 10, 19, 0.8)
            color #f0e6d2
            font-family LoL Body
            font-size 40px

            &:active
                opacity 0.7

            .rune-page-name
                flex 1
                overflow hidden
                text-overflow ellipsis
                white-space nowrap

            i
                margin-left 15px
                color #c8aa6e

        .circular-button
            flex 0 90px
            margin 0 0 0 6px

    .summoners
        display flex
        align-items center
        padding 10px 10px 10px 0

        img
            margin 10px
            border 1px solid #3c3c41
            height player-dropdown-height * 1.5
            width player-dropdown-height * 1.5
</style>