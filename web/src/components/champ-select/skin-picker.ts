import { defineComponent, type PropType } from "vue";
import type { ChampSelectApi, ChampSelectState, SkinItem } from "./champ-select";
import { champSelectOf } from "./champ-select-api";
import { rootOf, type RootApi } from "../root/root-api";
import { championSplashUrls } from "@/constants";

export default defineComponent({
    props: {
        state: { type: Object as PropType<ChampSelectState>, required: true },
        show: { type: Boolean, default: false }
    },

    emits: ["close"],

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        champSelect(): ChampSelectApi {
            return champSelectOf(this);
        },

        /**
         * @returns the owned skins for the selected champion
         */
        availableSkins(): SkinItem[] {
            // Find ID of selected champion.
            const member = this.state.localPlayer;
            const act = this.champSelect.getActions(member);
            const champId = (act ? act.championId : 0) || member.championId || member.championPickIntent;
            if (!champId) return [];

            return this.champSelect.skins.filter(x => x.championId === champId && x.ownership.owned);
        }
    },

    methods: {
        /**
         * Selects the specified skin.
         */
        selectSkin(skin: SkinItem) {
            if (!skin.ownership.owned) return;

            this.root.request("/lol-champ-select/v1/session/my-selection", "PATCH", JSON.stringify({
                selectedSkinId: skin.id
            }));

            this.$emit("close");
        },

        /**
         * @returns the url to the splashart for the specified skin id
         */
        getSkinImage(skin: SkinItem): string {
            const champ = this.champSelect.championDetails[skin.championId];
            if (!champ) return "";

            return `background-image: ${championSplashUrls(champ, skin.id % 1000)};`;
        }
    }
});
