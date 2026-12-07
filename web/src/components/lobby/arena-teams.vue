<template>
    <div class="arena-teams">
        <div class="teams">
            <div class="team" v-for="(seats, index) in teams" :key="index" :class="{ mine: myTeam === index + 1 }">
                <div class="team-header">
                    <span class="team-name">Team {{ index + 1 }}</span>
                    <span class="count">{{ filled(seats) }}/{{ seats.length }}</span>
                </div>

                <div class="seats">
                    <template v-for="seat in seats" :key="seat.position">
                        <div v-if="seat.member" class="player" :class="{ me: isMe(seat.member) }">
                            <img :src="memberIcon(seat.member)">
                            <span class="name"><i v-if="seat.member.isLeader" class="ion-ribbon-b"></i>{{ seat.member.summoner.displayName }}</span>
                        </div>
                        <!-- Tap an empty seat to move there. -->
                        <a v-else class="player empty" :class="{ disabled: !!moving }" @click="takeSeat(seat)">
                            <div class="empty-icon"></div>
                            <span class="name">{{ isMoving(seat) ? "Moving…" : "Empty" }}</span>
                        </a>
                    </template>
                </div>

                <a class="join" :class="{ disabled: !canJoin(seats) }" @click="joinTeam(seats)">
                    <template v-if="myTeam === index + 1">Your team</template>
                    <template v-else-if="isFull(seats)">Full</template>
                    <template v-else>Join</template>
                </a>
            </div>
        </div>

        <div class="unassigned" v-if="unassigned.length">
            <div class="team-header">
                <span class="team-name">No team</span>
            </div>
            <div class="player" v-for="member in unassigned" :key="member.summonerId" :class="{ me: isMe(member) }">
                <img :src="memberIcon(member)">
                <span class="name"><i v-if="member.isLeader" class="ion-ribbon-b"></i>{{ member.summoner.displayName }}</span>
            </div>
        </div>
    </div>
</template>

<script lang="ts" src="./arena-teams.ts"></script>

<style lang="stylus" scoped>
    $gold = #c8aa6e
    $text = #f0e6d3
    $muted = #a09b8c

    .arena-teams
        padding 20px 20px 0 20px

    // Two teams per row.
    .teams
        display flex
        flex-wrap wrap
        justify-content space-between

    .team, .unassigned
        box-sizing border-box
        display flex
        flex-direction column
        padding 16px
        margin-bottom 20px
        border 1px solid rgba(200, 170, 110, 0.35)
        background-color rgba(1, 10, 19, 0.55)

        &.mine
            border-color $gold

    .team
        width calc(50% - 10px)
        min-width 0

    .team-header
        display flex
        align-items baseline
        margin-bottom 8px

        .team-name
            font-family "LoL Display", serif
            font-size 42px
            letter-spacing 0.08em
            text-transform uppercase
            color $text

        .count
            margin-left 12px
            font-size 34px
            color $muted

    .player
        display flex
        align-items center
        min-width 0
        padding 10px 0

        img, .empty-icon
            flex-shrink 0
            box-sizing border-box
            width 80px
            height 80px
            border-radius 50%
            border 2px solid #785a28

        .empty-icon
            border-style dashed
            border-color rgba(160, 155, 140, 0.5)

        .name
            flex 1
            margin-left 16px
            min-width 0
            font-size 38px
            color $text
            white-space nowrap
            overflow hidden
            text-overflow ellipsis

            i
                margin-right 8px
                color $gold

        &.me .name
            color $gold

        &.empty .name
            color rgba(160, 155, 140, 0.6)

        &.empty:active
            opacity 0.7

        &.disabled
            pointer-events none

    // Fills the card, so Join buttons line up across a row.
    .seats
        flex 1
        margin-bottom 16px

    .join
        padding 18px 0
        text-align center
        border 2px solid $gold
        font-family "LoL Display Bold", serif
        font-size 34px
        letter-spacing 0.06em
        text-transform uppercase
        color $text

        &.disabled
            opacity 0.4
            pointer-events none

        &:active
            opacity 0.7
</style>
