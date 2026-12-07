<template>
    <div style="flex: 1; display: flex; height: 100%">
        <div v-if="state" class="lobby" :style="backgroundImage">
            <!-- This overlays the lobby if we are currently in queue. -->
            <div class="queue-overlay"></div>

            <lobby-invites :state="state" :show="showingInvites" @close="showingInvites = false"></lobby-invites>

            <!-- Role picker needs to be here because of z-index. -->
            <role-picker
                    :show="showingRolePicker"
                    :selecting-first="pickingFirstRole"
                    :first-role="state.localMember.firstPositionPreference"
                    :second-role="state.localMember.secondPositionPreference"
                    @selected="updateRoles($event)">
            </role-picker>

            <div class="top" :class="{ scroll: isArena || isCustom }">
                <div class="lobby-header">
                    <div class="info">
                        <span class="header">Lobby</span>
                        <span class="info">{{ lobbySubtitle }}</span>
                    </div>

                    <!-- Stays above the queue overlay, so the lobby can be left while searching. -->
                    <highlightable class="above-queue"><i @click="leaveLobby()" class="ion-android-close"></i></highlightable>
                </div>

                <!-- Custom games: two teams with spectators below, each with a join button. -->
                <custom-teams v-if="isCustom" :state="state" @roles="showRolePicker(true)"></custom-teams>

                <!-- Arena: small teams (three players each in Arena 3x6), each with seats to move to. -->
                <arena-teams v-else-if="isArena" :state="state"></arena-teams>

                <transition-group v-else tag="span" enter-active-class="slideInLeft" leave-active-class="slideOutRight">
                    <lobby-member
                            v-for="member in lobbyMembers"
                            :key="member.summonerId"
                            :member="member"
                            :show-positions="state.gameConfig.showPositionSelector"
                            :show-moderation="state.localMember.isLeader"
                            @promote="promoteMember(member)"
                            @invite="toggleInvite(member)"
                            @kick="kickMember(member)"
                            @roles="showRolePicker($event)">
                    </lobby-member>
                </transition-group>

                <!-- Show the invite overlay toggle if we can invite people. -->
                <a class="invite-prompt" v-if="showInvitePrompt" @click="showingInvites = true">
                    <i class="ion-plus"></i>  Invite Others
                </a>
            </div>

            <div class="bottom">
                <!-- Quick Play: the two picks (position, champion, skin, runes, spells) to queue with. -->
                <quick-play-slots
                        v-if="state.gameConfig.showQuickPlaySlotSelection"
                        :slots="state.localMember.playerSlots"
                        :map-id="state.gameConfig.mapId"
                        :game-mode="state.gameConfig.gameMode"
                        :summoner-id="state.localMember.summonerId">
                </quick-play-slots>

                <!-- Custom games start directly instead of searching for a match. -->
                <lcu-button v-if="isCustom" class="queue-button" @click="startCustomGame()"
                            :disabled="!state.localMember.isLeader || startingCustom">
                    <template v-if="state.localMember.isLeader">Start Game</template>
                    <template v-else>Waiting for the host</template>
                </lcu-button>

                <!-- While searching: stays above the queue overlay, so the search can be cancelled from here. -->
                <lcu-button v-else-if="isSearching" class="queue-button above-queue" @click="cancelMatchmaking()">Cancel Search</lcu-button>

                <!-- We can join matchmaking if we can start, and we are the owner -->
                <lcu-button v-else class="queue-button" @click="joinMatchmaking()" :disabled="!(state.canStartActivity && queueDodgeTime === -1 && state.localMember.isLeader)">
                    <template v-if="queueDodgeTime === -1">Find Match</template>
                    <template v-else>Blocked {{ formatSeconds(queueDodgeTime) }}</template>
                </lcu-button>
            </div>
        </div>

        <!-- No lobby -->
        <template v-else>
            <!-- This is a v-show so that queues can already be loaded in the background. -->
            <div v-show="creatingLobby">
                <create-lobby @close="creatingLobby = false" />
            </div>

            <div class="no-lobby" v-show="!creatingLobby">
                <span class="header">No Lobby</span>
                <span class="detail">
                    Wait for your friends to invite<br>you, or

                    <highlightable>
                        <span style="text-decoration: underline" @click="creatingLobby = true"> create a new lobby now.</span>
                    </highlightable>
                </span>

                <span v-if="!isStandalone" class="tip">
                    <b>PRO TIP: </b>

                    <template v-if="canTriggerHomescreenPrompt">
                        <highlightable><span style="text-decoration: underline" @click="triggerInstallPrompt">Add this site to your homescreen</span></highlightable>
                    </template>

                    <template v-else>
                        Add this site to your homescreen
                    </template>

                    <br>to use Mimic in fullscreen.
                </span>
            </div>
        </template>
    </div>
</template>

<script lang="ts" src="./lobby.ts"></script>

<style lang="stylus">
    body.has-notch .lobby
        height 100vh

        padding-top calc(env(safe-area-inset-top) + 25px)
        padding-bottom calc(env(safe-area-inset-bottom) + 14px)
</style>

<style lang="stylus" scoped>
    .lobby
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
        justify-content space-between

    // Arena's and custom games' teams scroll between the header and the bottom buttons.
    .top.scroll
        flex 1
        min-height 0
        overflow-y auto

    .lobby-header
        box-sizing border-box
        height 165px
        padding 20px
        display flex
        flex-direction row
        color white
        align-items center
        justify-content space-between
        border-bottom 1px solid rgba(240, 230, 210, 0.5)

        // Takes the space left of Leave; long queue and map names end in "…" instead of
        // pushing Leave off screen.
        & > .info
            flex 1
            min-width 0
            display flex
            flex-direction column
            white-space nowrap

            span
                overflow hidden
                text-overflow ellipsis

        & > .highlightable
            flex-shrink 0
            margin-left 20px

        .header
            color #f0e6d3
            margin 0 0 4px 0
            font-weight bold
            font-size 55px

        .info
            color #aaaea0
            font-size 50px

        .close:active
            opacity 0.7

        i
            margin-right 20px
            font-size 80px

    .invite-prompt
        margin-left 40px
        display flex
        align-items center
        justify-content center
        height 100px
        font-size 50px
        text-transform uppercase
        color rgba(246, 236, 216, 0.6)
        font-family "LoL Display"
        font-weight 700
        letter-spacing 0.075em

        &:active
            color rgba(246, 236, 216, 0.3)

        i
            padding-top 2px
            font-size 40px
            margin-right 10px

    .above-queue
        position relative
        z-index 101 // above .queue-overlay

    .queue-button
        margin 10px
        margin-left 14px
        margin-bottom 20px

    .no-lobby
        background-image url(../../static/magic-background.jpg)
        background-size cover
        background-position center
        position absolute
        top 0
        left 0
        bottom 0
        right 0
        display flex
        flex-direction column
        justify-content center
        align-items center

        .header
            color #f0e6d3
            font-family "LoL Display"
            letter-spacing 0.075em
            text-transform uppercase
            font-weight bold
            font-size 70px

        .detail
            margin-top 10px
            color #aaaea0
            font-family "LoL Body"
            font-size 50px
            text-align center

        .tip
            position absolute
            bottom 0
            left 0
            margin 20px
            width 100%
            color #aaaea0
            font-family "LoL Body"
            font-size 40px
            text-align center
</style>

<!-- Note that this style tag is _not_ scoped. -->
<!-- This is needed because of the body class. -->
<style lang="stylus">
    body:not(.in-queue) .queue-overlay
        display none

    body.in-queue .queue-overlay
        position absolute
        left 0
        top 0
        width 100%
        height 100%
        z-index 100
        background-color rgba(0, 0, 0, 0.5)
</style>