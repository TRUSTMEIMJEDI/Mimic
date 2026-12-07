<template>
    <div class="custom-teams">
        <div class="teams">
            <div class="team" v-for="team in teams" :key="team.key" :class="{ mine: myTeam === team.key }">
                <div class="team-header">
                    <span class="team-name">{{ team.name }}</span>
                    <span class="count">{{ team.rows.length }}/{{ teamSize }}</span>
                </div>

                <div class="player" v-for="row in team.rows" :key="row.key" :class="{ me: row.isMe }">
                    <img :src="row.icon">
                    <span class="name"><i v-if="row.isLeader" class="ion-ribbon-b"></i>{{ row.name }}</span>
                    <!-- Role on the right; tap your own to pick it (one role in custom games). -->
                    <template v-if="showRoles && roleIcon(row.role)">
                        <highlightable v-if="row.isMe">
                            <img class="role mine" :src="roleIcon(row.role)" :title="roleName(row.role)" @click="$emit('roles')">
                        </highlightable>
                        <img v-else class="role" :src="roleIcon(row.role)" :title="roleName(row.role)">
                    </template>
                </div>
                <div class="player empty" v-for="n in emptySlots(team.rows)" :key="team.key + '-empty-' + n">
                    <div class="empty-icon"></div>
                    <span class="name">Empty</span>
                </div>

                <a class="join" :class="{ disabled: !canJoin(team.key) }" @click="join(team.key)">
                    <template v-if="myTeam === team.key">Your team</template>
                    <template v-else-if="joining === team.key">Joining…</template>
                    <template v-else>Join {{ team.name }}</template>
                </a>
            </div>
        </div>

        <div class="spectators" v-if="spectatorLimit > 0" :class="{ mine: myTeam === 'SPECTATOR' }">
            <div class="team-header">
                <span class="team-name">Spectators</span>
                <span class="count">{{ spectators.length }}/{{ spectatorLimit }}</span>
                <a class="join small" :class="{ disabled: !canJoin('SPECTATOR') }" @click="join('SPECTATOR')">
                    <template v-if="myTeam === 'SPECTATOR'">Spectating</template>
                    <template v-else-if="joining === 'SPECTATOR'">Joining…</template>
                    <template v-else>Spectate</template>
                </a>
            </div>
            <div class="spectator-list">
                <div class="player" v-for="row in spectators" :key="row.key" :class="{ me: row.isMe }">
                    <img :src="row.icon">
                    <span class="name"><i v-if="row.isLeader" class="ion-ribbon-b"></i>{{ row.name }}</span>
                </div>
                <span v-if="!spectators.length" class="none">No spectators</span>
            </div>
        </div>
    </div>
</template>

<script lang="ts" src="./custom-teams.ts"></script>

<style lang="stylus" scoped>
    $gold = #c8aa6e
    $text = #f0e6d3
    $muted = #a09b8c

    .custom-teams
        padding 20px 20px 0 20px

    .teams
        display flex

    .team
        flex 1
        min-width 0
        display flex
        flex-direction column
        padding 16px
        border 1px solid rgba(200, 170, 110, 0.35)
        background-color rgba(1, 10, 19, 0.55)

        & + .team
            margin-left 20px

        &.mine
            border-color $gold

    .team-header
        display flex
        align-items baseline
        margin-bottom 12px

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

        img.role
            width 64px
            height 64px
            margin-left 8px
            border none
            border-radius 0

            &.mine
                width 72px
                height 72px

        &.me .name
            color $gold

        &.empty .name
            color rgba(160, 155, 140, 0.6)

    .join
        margin-top 16px
        padding 18px 0
        text-align center
        border 2px solid $gold
        font-family "LoL Display Bold", serif
        font-size 34px
        letter-spacing 0.06em
        text-transform uppercase
        color $text

        &.small
            margin 0 0 0 auto
            padding 12px 28px

        &.disabled
            opacity 0.4
            pointer-events none

        &:active
            opacity 0.7

    .spectators
        margin-top 20px
        padding 16px
        border 1px solid rgba(200, 170, 110, 0.35)
        background-color rgba(1, 10, 19, 0.55)

        &.mine
            border-color $gold

        .team-header
            align-items center

        .spectator-list
            display flex
            flex-wrap wrap

            .player
                width 50%
                box-sizing border-box
                padding-right 12px

        .none
            font-size 36px
            color $muted
</style>
