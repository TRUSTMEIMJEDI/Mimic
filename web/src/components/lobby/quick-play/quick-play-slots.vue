<template>
    <div class="quick-play-slots">
        <div class="slots">
            <div class="slot" v-for="(slot, i) in current" :key="i">
                <highlightable>
                    <img class="position" :src="roleImage(slot.positionPreference)" @click="open(i, 'position')">
                </highlightable>

                <div class="champion" @click="open(i, 'champion')">
                    <img v-if="slot.championId" :src="championImage(slot.championId)">
                    <i v-else class="ion-plus"></i>
                </div>

                <div class="options" :class="!slot.championId && 'disabled'">
                    <div class="runes" @click="slot.championId && open(i, 'runes')">
                        <img v-for="(src, idx) in runeImages(slot)" :key="idx" v-show="src" :src="src" :class="idx === 0 ? 'keystone' : 'secondary'">
                    </div>

                    <div class="skin" @click="slot.championId && open(i, 'skin')">
                        <img :src="skinPickerIcon">
                    </div>
                </div>

                <div class="spells">
                    <highlightable><img :src="spellImage(slot.spell1)" @click="open(i, 'spell1')"></highlightable>
                    <highlightable><img :src="spellImage(slot.spell2)" @click="open(i, 'spell2')"></highlightable>
                </div>
            </div>
        </div>

        <role-picker
                single
                :show="picker === 'position'"
                :selecting-first="editingIndex === 0"
                :first-role="current[0].positionPreference"
                :second-role="current[1].positionPreference"
                @picked="pickPosition($event)">
        </role-picker>

        <slot-champion-picker
                :show="picker === 'champion'"
                :champion-details="championDetails"
                :selected="editing.championId"
                :taken="otherChampion"
                @select="pickChampion($event)"
                @close="close()">
        </slot-champion-picker>

        <slot-skin-picker
                :show="picker === 'skin'"
                :champion-id="editing.championId"
                :champion-details="championDetails"
                :skins="skins"
                @select="pickSkin($event)"
                @close="close()">
        </slot-skin-picker>

        <slot-summoner-picker
                :show="picker === 'spell1' || picker === 'spell2'"
                :first="picker === 'spell1'"
                :game-mode="gameMode"
                :spell-details="spellDetails"
                @select="pickSpell($event)"
                @close="close()">
        </slot-summoner-picker>

        <slot-rune-editor
                :show="picker === 'runes'"
                :perks="editing.perks"
                :champion-id="editing.championId"
                :position="editing.positionPreference"
                :map-id="mapId"
                @change="changeRunes($event)"
                @close="close()">
        </slot-rune-editor>
    </div>
</template>

<script lang="ts" src="./quick-play-slots.ts"></script>

<style lang="stylus" scoped>
    .slots
        display flex
        justify-content space-around
        padding 20px 0

    .slot
        display flex
        flex-direction column
        align-items center

        .position
            width 85px
            height 85px
            margin-bottom 15px

        .champion
            box-sizing border-box
            width 210px
            height 210px
            border 3px solid #c8aa6e
            background-color rgba(0, 0, 0, 0.6)
            display flex
            align-items center
            justify-content center
            color #c8aa6e
            font-size 80px

            &:active
                opacity 0.7

            img
                width 100%
                height 100%

        .options
            display flex
            align-items center
            margin-top 15px

            &.disabled
                filter grayscale()
                opacity 0.5

        .runes
            position relative
            width 100px
            height 100px
            border-radius 50%
            border 2px solid #785a28
            background-color rgba(0, 0, 0, 0.6)

            .keystone
                position absolute
                top 5px
                left 5px
                width 75px
                height 75px

            .secondary
                position absolute
                right 0
                bottom 0
                width 40px
                height 40px

        .skin
            box-sizing border-box
            margin-left 20px
            width 100px
            height 100px
            border 2px solid #785a28
            background-color rgba(0, 0, 0, 0.6)
            display flex
            align-items center
            justify-content center

            img
                height 70px

        .runes:active, .skin:active
            opacity 0.7

        .spells
            display flex
            margin-top 15px

            img
                box-sizing border-box
                width 90px
                height 90px
                margin 0 8px
                border 2px solid #785a28
</style>
