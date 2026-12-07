<template>
    <div class="create-lobby">
        <div class="header">
            <a class="close"><i @click="$emit('close')" class="ion-chevron-left"></i></a>
            <span>Create Lobby</span>
        </div>

        <!-- Matchmaking queues or custom games. -->
        <div class="mode-tabs">
            <a :class="{ active: mode === 'queue' }" @click="mode = 'queue'">Matchmaking</a>
            <a :class="{ active: mode === 'custom' }" @click="mode = 'custom'">Custom</a>
        </div>

        <!-- Custom games: a tab per map, like matchmaking, then the game type, then name and password. -->
        <template v-if="mode === 'custom'">
            <div class="sections">
                <div class="section" v-for="mapId in customMaps" :key="mapId">
                    <img @click="selectCustomMap(mapId)" :src="customMapIcon(mapId, 'default')">
                    <img :class="customMapId !== mapId && 'hide'" @click="selectCustomMap(mapId)" :src="customMapIcon(mapId, 'active')">
                </div>
            </div>

            <div class="section-title">
                {{ customMapTitle }}
            </div>

            <div class="queues custom-queues">
                <span class="list-label" v-if="customQueuesForMap.length">Game type</span>
                <a class="queue" v-for="queue in customQueuesForMap" :key="queue.id"
                   :class="customQueueId === queue.id && 'selected'" @click="customQueueId = queue.id">
                    <div class="diamond-outer">
                        <div class="diamond-inner"></div>
                    </div>
                    <span>{{ gameTypeName(queue) }}</span>
                </a>
                <p v-if="!customQueues.length" class="empty">No custom games are available right now.</p>
            </div>

            <div class="custom-fields">
                <input v-model="customName" placeholder="Lobby name (optional)" maxlength="40"
                       @focus="setTyping(true)" @blur="setTyping(false)">
                <input v-model="customPassword" placeholder="Password (optional)" maxlength="40"
                       @focus="setTyping(true)" @blur="setTyping(false)">
            </div>
        </template>

        <div class="sections" v-if="mode === 'queue'">
            <div class="section" v-for="section in sections">
                <img
                        @click="selectSection(section)"
                        :src="sectionIcon(section, 'default')">

                <img
                        :class="selectedSection !== section && 'hide'"
                        @click="selectSection(section)"
                        :src="sectionIcon(section, 'active')">
            </div>
        </div>

        <div class="section-title" v-if="mode === 'queue'">
            {{ sectionTitle }}
        </div>

        <div class="queues" v-if="mode === 'queue' && selectedSection">
            <a
                class="queue"
                v-for="queue in availableQueues[selectedSection]"
                :class="selectedQueueId === queue.id && 'selected'"
                @click="selectedQueueId = queue.id">
                <div class="diamond-outer">
                    <div class="diamond-inner"></div>
                </div>

                <span>{{ queue.description }}</span>
            </a>
        </div>

        <div class="create">
            <lcu-button @click="createLobby" :disabled="mode === 'custom' && !customQueueId">
                Confirm
            </lcu-button>
        </div>
    </div>
</template>

<script lang="ts" src="./create-lobby.ts"></script>

<style lang="stylus">
    body.has-notch .create-lobby
        height 100vh
        padding-bottom calc(env(safe-area-inset-bottom) + 14px)

        & .header
            padding-top calc(env(safe-area-inset-top) + 40px)
</style>

<style lang="stylus" scoped>
    .create-lobby
        box-sizing border-box
        background-image url(../../static/magic-background.jpg)
        background-size cover
        background-position center
        position absolute
        top 0
        left 0
        bottom 0
        right 0
        flex 1
        transition background-image 0.3s ease // Not a standard, but most mobile browsers (chrome) support it.
        display flex
        flex-direction column
        overflow hidden

    .header
        display flex
        align-items center
        padding 30px
        background-color rgba(0, 0, 0, 0.7)
        border-bottom 1px solid white

        .close:active i
            opacity 0.7

        & i
            font-size 70px
            color #efe5d1

        & span
            margin-left 30px
            font-size 65px
            font-family LoL Display Bold
            color #f0d9a3

    .sections
        display flex
        justify-content space-around
        margin-top 30px

        .section
            box-sizing border-box
            position relative
            padding 10px
            width 18vw
            height 18vw

        .section img
            position absolute
            transition opacity 0.2s ease
            width 100%
            height 100%

        .section img.hide
            opacity 0

    .section-title
        box-sizing border-box
        margin-top 20px
        width 100%
        padding 30px
        font-family "LoL Display Bold"
        font-size 65px
        color #f0d9a3
        text-align center
        border-bottom 1px solid alpha(white, 0.7)
        text-transform uppercase

    .queues
        display flex
        flex-direction column
        width 100%
        padding 30px
        flex 1

        .queue
            display flex
            align-items center
            height 75px
            padding 10px

        .queue span
            font-family "LoL Display Bold"
            font-size 50px
            margin-left 20px
            text-transform uppercase
            transition 0.2s ease
            color #bdb088

        .diamond-outer
            transform rotate(45deg)
            width 35px
            height 35px
            position relative
            background-color #87692c

        .diamond-inner
            position absolute
            top 6px
            left 6px
            width 23px
            height 23px
            transition background-color 0.2s ease
            background-color #08181f

        .queue.selected .diamond-inner
            box-sizing border-box
            border 5px solid #08181f
            background-color #f0e6d2

        .queue:active span
            color #d6c99f

        .queue.selected span
            color #efe5d1

    .create
        align-self center
        width 100%
        display flex
        justify-content center
        padding-bottom 20px

    .mode-tabs
        display flex
        margin 20px 40px 0 40px
        border-bottom 1px solid rgba(200, 170, 110, 0.4)

        a
            flex 1
            text-align center
            padding 24px 0
            font-family "LoL Display", serif
            font-size 44px
            letter-spacing 0.08em
            text-transform uppercase
            color #a09b8c
            border-bottom 4px solid transparent

            &.active
                color #f0e6d3
                border-bottom-color #c8aa6e

    // The game type list takes the free space and scrolls, keeping name and password at the bottom.
    .custom-queues
        box-sizing border-box
        min-height 0
        overflow-y auto

        .list-label
            display block
            margin-bottom 16px
            font-family "LoL Display", serif
            font-size 38px
            letter-spacing 0.1em
            text-transform uppercase
            color #a09b8c

        .empty
            text-align center
            font-size 40px
            color #a09b8c

    .custom-fields
        display flex
        flex-direction column
        margin 0 40px 10px 40px

        input
            box-sizing border-box
            height 100px
            margin-bottom 20px
            padding 0 28px
            font-size 44px
            color #f0e6d3
            background rgba(1, 10, 19, 0.7)
            border 2px solid rgba(200, 170, 110, 0.6)
</style>