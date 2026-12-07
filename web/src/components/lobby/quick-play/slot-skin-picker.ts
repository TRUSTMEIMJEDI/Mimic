import { defineComponent, type PropType } from "vue";
import { type ChampionDetails, championSplashUrls } from "@/constants";
import type { SkinItem } from "../../champ-select/champ-select";

/**
 * Lobby copy of the champ select skin picker, for a Quick Play pick. Shows the owned skins of the
 * pick's champion and emits the one you tap.
 */
export default defineComponent({
    props: {
        show: { type: Boolean, default: false },
        championId: { type: Number, default: 0 },
        championDetails: { type: Object as PropType<{ [id: number]: ChampionDetails }>, required: true },

        // All skins of the account, from /lol-champions/v1/inventories/{summonerId}/skins-minimal.
        skins: { type: Array as PropType<SkinItem[]>, required: true }
    },

    emits: ["close", "select"],

    computed: {
        /**
         * @returns the owned skins for the pick's champion
         */
        availableSkins(): SkinItem[] {
            if (!this.championId) return [];
            return this.skins.filter(x => x.championId === this.championId && x.ownership.owned);
        }
    },

    methods: {
        /**
         * Selects the specified skin.
         */
        selectSkin(skin: SkinItem) {
            if (!skin.ownership.owned) return;
            this.$emit("select", skin.id);
        },

        /**
         * @returns the url to the splashart for the specified skin id
         */
        getSkinImage(skin: SkinItem): string {
            const champ = this.championDetails[skin.championId];
            if (!champ) return "";

            return `background-image: ${championSplashUrls(champ, skin.id % 1000)};`;
        }
    }
});
