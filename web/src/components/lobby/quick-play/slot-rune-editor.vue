<template>
    <transition enter-active-class="fadeInUp" leave-active-class="fadeOutDown">
        <div class="rune-editor" v-if="show && runes">
            <i class="ion-minus close" @click="$emit('close')"></i>
            <div class="header">Edit Runes</div>

            <div class="view-tabs">
                <a :class="{ active: view === 'pages' }" @click="view = 'pages'">Rune pages</a>
                <a :class="{ active: view === 'edit' }" @click="view = 'edit'">Edit runes</a>
            </div>

            <!-- Pages to use for the pick: the client's suggestions, then the saved pages. -->
            <div class="content" v-if="view === 'pages'">
                <template v-if="suggestedPages.length">
                    <span class="section-header">Suggested</span>
                    <div class="page-row" v-for="(p, idx) in suggestedPages" :key="p.key" :class="{ selected: isCurrentPage(p) }" @click="applyPage(p)">
                        <div class="page-keystone" :style="keystoneStyle(p)"></div>
                        <div class="page-secondary" :style="secondaryStyle(p)"></div>
                        <span class="page-name">{{ pageName(p, idx) }}</span>
                        <i v-if="isCurrentPage(p)" class="ion-checkmark"></i>
                    </div>
                </template>

                <span class="section-header">Your pages</span>
                <div class="page-row" v-for="(p, idx) in savedPages" :key="p.key" :class="{ selected: isCurrentPage(p) }" @click="applyPage(p)">
                    <div class="page-keystone" :style="keystoneStyle(p)"></div>
                    <div class="page-secondary" :style="secondaryStyle(p)"></div>
                    <span class="page-name">{{ pageName(p, idx) }}</span>
                    <i v-if="isCurrentPage(p)" class="ion-checkmark"></i>
                </div>
                <p v-if="!savedPages.length" class="empty">No complete rune pages yet.</p>
            </div>

            <div class="content" v-else-if="page">
                <span class="section-header">PRIMARY TREE</span>
                <div class="tree-selector">
                    <div v-for="tree in runes" class="tree" @click="selectPrimaryTree(tree.id)" :class="page.perkStyle === tree.id && 'selected'" :style="getRuneIconStyle(tree)"></div>
                </div>

                <div class="tree-runes">
                    <div v-for="(slot, idx) in (getRuneTree(page.perkStyle) || { slots: [] }).slots" class="slot" :class="idx === 0 && 'keystone'">
                        <div v-for="rune in slot.runes" :class="page.perkIds[idx] === rune.id && 'selected'" @click="selectPrimaryRune(idx, rune.id)" class="rune" :style="getRuneIconStyle(rune)"></div>
                    </div>
                </div>

                <span class="section-header">SECONDARY TREE</span>
                <div class="tree-selector">
                    <div v-for="tree in runes" class="tree" @click="selectSecondaryTree(tree.id)" :class="page.perkSubStyle === tree.id && 'selected'" :style="getRuneIconStyle(tree)"></div>
                </div>

                <div class="tree-runes">
                    <div v-for="(slot, idx) in (getRuneTree(page.perkSubStyle) || { slots: [] }).slots.slice(1)" class="slot">
                        <div v-for="rune in slot.runes" :class="(page.perkIds[4] === rune.id || page.perkIds[5] === rune.id) && 'selected'" @click="selectSecondaryRune(rune.id)" class="rune" :style="getRuneIconStyle(rune)"></div>
                    </div>
                </div>

                <span class="section-header">STAT MODS</span>
                <div class="tree-runes">
                    <!-- For every row of stat shards. IDs are hardcoded since they are not in the json. -->
                    <div
                        v-for="(opts, idx) in statRows"
                        class="slot">
                        <div
                            v-for="option in opts"
                            class="rune stat"
                            :class="page.perkIds[6 + idx] === option && 'selected'"
                            @click="selectStatRune(idx, option)"
                            :style="getStatIconStyle(option)">
                            <span style="padding-top: 180px">{{ getStatDescription(option) }}</span>
                        </div>
                    </div>
                </div>
            </div>

        </div>
    </transition>
</template>

<script lang="ts" src="./slot-rune-editor.ts"></script>

<style lang="stylus">
    body.has-notch .rune-editor
        margin-top calc(env(safe-area-inset-top) + 30px)
        padding-bottom calc(env(safe-area-inset-bottom) + 20px)

    // Mobile safari crashes if we add circles for some dumb reason.
    // Thus, only add them if we aren't on safari.
    body:not(.is-ios) .tree-selector .tree::after
        transition 0.3s ease
        position absolute
        content ""
        width 130px
        height 130px
        top -25px
        left -25px
        border-radius 50%
        z-index -1
        background radial-gradient(transparent 62%, #785b28 65%, #c89c3c 76%, #c8a355 88%, #c8aa6e 100%)
        opacity 0

    body:not(.is-ios) .tree-runes .rune::after
        transition 0.3s ease
        position absolute
        content ""
        width 160px
        height 160px
        top -((160px - 128px) / 2)
        left -((160px - 128px) / 2)
        border-radius 50%
        z-index -1
        background radial-gradient(transparent 62%, #785b28 65%, #c89c3c 76%, #c8a355 88%, #c8aa6e 100%)
        opacity 0
</style>

<style lang="stylus" scoped>
    @import "../../../common.styl"

    .fadeInUp, .fadeOutDown
        animation-duration 0.4s !important

    .rune-editor
        position absolute
        top 165px
        left 0
        right 0
        bottom 0
        z-index 3
        display flex
        flex-direction column
        color #f0e6d3
        background-image url(../../../static/magic-background.jpg)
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

        .view-tabs
            display flex
            flex-direction row
            border-bottom 3px solid alpha(#c89c3c, 0.7)

            a
                flex 1
                padding 30px 0
                text-align center
                font-family "LoL Display"
                font-size 45px
                font-weight 700
                letter-spacing 0.05em
                text-transform uppercase
                color #a09b8c

                &.active
                    color #f0e6d2
                    box-shadow inset 0 -6px 0 #c89c3c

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
        margin 0 30px
        font-family "LoL Body"
        font-size 40px
        color #a09b8c

    .content
        overflow-y scroll
        overflow-x hidden
        -webkit-overflow-scrolling touch
        padding-bottom 20px

        .section-header
            font-family "LoL Display"
            font-size 50px
            padding 20px 20px 40px 20px
            display block
            text-transform uppercase
            color #f0e6d2
            font-weight 700
            letter-spacing 0.075em

        .tree-selector
            padding 20px 10px
            width 100%
            display flex
            justify-content space-around
            padding-bottom 40px
            border-bottom 3px solid alpha(#c89c3c, 0.7)

            .tree
                position relative
                width 80px
                height 80px
                background-size cover
                transition 0.3s ease
                filter grayscale(100%)

            .tree.selected::after
                opacity 1

            .tree.selected
                filter none

        .tree-runes
            width 100%
            display flex
            flex-direction column
            position relative
            margin-left 40px

            &:before
                content ''
                width 6px
                left 40px
                height calc(100% - 90px)
                position absolute
                opacity 0.7
                background linear-gradient(to top, #785b28 0%, #c89c3c 55%, #c8a355 71%, #c8aa6e 100%)

            .slot
                position relative
                padding 40px
                display flex
                justify-content space-around

            .slot.keystone:before
                color #c89c3c

            .slot:before
                content '◆'
                font-size 50px
                color #c8aa6e
                position absolute
                left 22px
                top 50%
                transform translate(0, -50%)

            .rune
                width 128px
                height 128px
                background-size cover
                position relative
                filter grayscale(100%)
                transition 0.3s ease

                &.stat
                    width 100px
                    height 100px
                    display flex
                    align-items center
                    justify-content center
                    margin-bottom 30px

                    color #c8aa6e
                    font-size 40px
                    font-family LoL Display

            .rune.selected
                filter none

            .rune.stat::after
                width 120px
                height 120px
                top -((120px - 100px) / 2)
                left -((120px - 100px) / 2)

            .rune.selected::after
                opacity 0.8

            .keystone .rune::after
                width 200px
                height 200px
                top -((200px - 180px) / 2)
                left -((200px - 180px) / 2)

            .keystone .rune
                width 180px
                height 180px
</style>