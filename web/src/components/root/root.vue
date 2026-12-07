<template>
    <!-- Vue 3 mounts inside #root (Vue 2 replaced it), whose flex centering would shrink this to its content: fill it. -->
    <div style="height: 100%; width: 100%">
        <div v-if="!connected || !peerVersion" class="intro">
            <!-- TODO -->
            <socket-state
                    :socket="socket"
                    @connect="connect"
                    @reset="disconnect"
            ></socket-state>
        </div>

        <div v-else="" class="body">
            <champ-select></champ-select>
            <ready-check></ready-check>
            <invites></invites>
            <queue></queue>
            <lobby></lobby>
        </div>

        <!-- Shown on top of the current screen while we restore a dropped connection. -->
        <div v-if="connected && reconnecting" class="reconnecting" role="alertdialog" aria-live="assertive">
            <h2>Reconnecting</h2>
            <p>The connection to your computer was lost. Trying to restore it<span class="dots"></span></p>
            <lcu-button class="button" type="deny" @click="disconnect">Cancel</lcu-button>
        </div>

        <transition enter-active-class="slideInUp" leave-active-class="slideOutDown">
            <div v-if="notification" class="notification">
                {{ notification }}
            </div>
        </transition>
    </div>
</template>

<script lang="ts" src="./root.ts"></script>

<style lang="stylus" scoped>
    // Position the message in the center.
    .intro
        position absolute
        background-image url(../../static/magic-background.jpg)
        left 0
        top 0
        right 0
        bottom 0
        display flex
        flex-direction column
        justify-content center
        align-items center

    // Make sure the body has the full size.
    .body
        display flex
        flex-direction column
        height 100%

    .reconnecting
        z-index 20000 // above champ select and the ready check
        position fixed
        left 0
        top 0
        right 0
        bottom 0
        display flex
        flex-direction column
        justify-content center
        align-items center
        text-align center
        background-color rgba(1, 10, 19, 0.85)

        h2
            font-family "LoL Display Bold", serif
            font-size 90px
            color #f0e6d3
            margin 0 0 30px 0

        p
            font-family "LoL Body", sans-serif
            font-size 45px
            color #dcd2bf
            margin 0 60px 60px 60px

        .dots:after
            content ""
            animation reconnecting-dots 1.5s steps(4, end) infinite

        .button
            width 70%

    @keyframes reconnecting-dots
        0%
            content ""
        25%
            content "."
        50%
            content ".."
        75%
            content "..."

    .notification
        z-index 30000 // stays visible above the reconnect overlay
        position absolute
        background-color black
        padding 10px
        text-transform uppercase
        border-top 2px solid #785a28
        bottom 0
        left 0
        right 0
        color #d5d9c9
        font-family "LoL Body"
        font-size 40px
        text-align center
</style>