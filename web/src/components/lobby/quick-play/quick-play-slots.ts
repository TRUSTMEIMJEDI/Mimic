import { defineComponent, type PropType } from "vue";
import { rootOf, type RootApi } from "../../root/root-api";
import { type ChampionDetails, championIconUrl, type Role, roleImage } from "@/constants";
import type { SkinItem } from "../../champ-select/champ-select";
import {
    normalizeSlots, parsePerks, PendingSlots, recommendedPerks, setChampion, setPosition, setSpell, stringifyPerks, updateSlot,
    type PlayerSlot, type RecommendedPage, type SlotPosition
} from "./slots";
import { loadChampionDetails, loadSpellDetails, loadStatic, runeIconUrl, type RuneTree, type SpellDetails, spellIconUrl } from "./static-data";

import RolePicker from "../role-picker.vue";
import SlotChampionPicker from "./slot-champion-picker.vue";
import SlotSkinPicker from "./slot-skin-picker.vue";
import SlotSummonerPicker from "./slot-summoner-picker.vue";
import SlotRuneEditor from "./slot-rune-editor.vue";
import SkinPickerIcon from "../../../static/skin_picker_icon.png";

type Picker = "" | "position" | "champion" | "skin" | "runes" | "spell1" | "spell2";

/**
 * The two Quick Play picks of the local player, shown in the lobby like the client does.
 * Every change is written to the client right away; the lobby observer brings the result back.
 */
export default defineComponent({
    components: { RolePicker, SlotChampionPicker, SlotSkinPicker, SlotSummonerPicker, SlotRuneEditor },

    props: {
        // localMember.playerSlots, as the client sent them.
        slots: { type: Array as PropType<PlayerSlot[]>, default: () => [] },
        mapId: { type: Number, default: 11 },
        gameMode: { type: String, default: "CLASSIC" },
        summonerId: { type: Number, required: true }
    },

    data() {
        return {
            championDetails: {} as { [id: number]: ChampionDetails },
            spellDetails: {} as { [id: number]: SpellDetails },
            runeTrees: [] as RuneTree[],
            skins: [] as SkinItem[],
            skinPickerIcon: SkinPickerIcon,

            // The pick being edited and the picker that is open for it.
            editingIndex: 0,
            picker: "" as Picker,

            // What we sent but the client has not confirmed yet, shown meanwhile (so taps feel instant
            // and quick edits build on each other).
            pending: new PendingSlots()
        };
    },

    mounted() {
        loadChampionDetails(details => this.championDetails = details);
        loadSpellDetails().then(x => this.spellDetails = x).catch(() => { /* no spell icons */ });
        loadStatic("runesReforged.json").then(x => this.runeTrees = x).catch(() => { /* no rune icons */ });
        this.loadSkins();
    },

    watch: {
        slots(slots: PlayerSlot[]) {
            this.pending.received(normalizeSlots(slots));
        }
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        current(): PlayerSlot[] {
            return this.pending.value || normalizeSlots(this.slots);
        },

        editing(): PlayerSlot {
            return this.current[this.editingIndex];
        },

        // Champion of the other pick, which can't be picked twice.
        otherChampion(): number {
            return this.current[1 - this.editingIndex].championId;
        }
    },

    methods: {
        open(index: number, picker: Picker) {
            this.editingIndex = index;
            this.picker = picker;
        },

        close() {
            this.picker = "";
        },

        /**
         * Writes all slots to the client.
         */
        async save(next: PlayerSlot[]) {
            const seq = this.pending.sent(next);
            const result = await this.root.request("/lol-lobby/v1/lobby/members/localMember/player-slots", "PUT", JSON.stringify(next));
            this.pending.done(seq, result.status < 300);
        },

        /**
         * Loads the skins of the account. A one-shot request, because champ select observes this
         * path and only one observer per path is allowed.
         */
        async loadSkins() {
            const result = await this.root.request(`/lol-champions/v1/inventories/${this.summonerId}/skins-minimal`);
            if (result.status === 200 && Array.isArray(result.content)) this.skins = result.content;
        },

        pickPosition(position: SlotPosition | null) {
            this.close();
            if (position) this.save(setPosition(this.current, this.editingIndex, position));
        },

        /**
         * Changes the champion of the pick, with the client's top suggested runes for it.
         */
        async pickChampion(championId: number) {
            this.close();
            const index = this.editingIndex;
            const position = this.current[index].positionPreference;

            let perks: string | undefined;
            const rec = await this.root.request(`/lol-perks/v1/recommended-pages/champion/${championId}/position/${position}/map/${this.mapId}`);
            if (rec.status === 200 && Array.isArray(rec.content) && rec.content.length) {
                perks = stringifyPerks(recommendedPerks(rec.content[0] as RecommendedPage));
            }

            this.save(setChampion(this.current, index, championId, perks));
        },

        pickSkin(skinId: number) {
            this.close();
            this.save(updateSlot(this.current, this.editingIndex, { skinId }));
        },

        pickSpell(spellId: number) {
            const first = this.picker === "spell1";
            this.close();
            this.save(setSpell(this.current, this.editingIndex, first, spellId));
        },

        changeRunes(perks: string) {
            this.save(updateSlot(this.current, this.editingIndex, { perks }));
        },

        roleImage(position: string) {
            return roleImage(position as Role);
        },

        championImage(championId: number): string {
            const champ = this.championDetails[championId];
            return champ ? championIconUrl(champ, this.root.ddragonVersion) : "";
        },

        spellImage(spellId: number): string {
            return spellIconUrl(this.spellDetails[spellId], this.root.ddragonVersion);
        },

        /**
         * @returns the icons of the keystone and the secondary tree of the pick, if chosen
         */
        runeImages(slot: PlayerSlot): string[] {
            const perks = parsePerks(slot.perks);
            const primary = this.runeTrees.find(x => x.id === perks.perkStyle);
            const keystone = primary && primary.slots[0] ? primary.slots[0].runes.find(x => x.id === perks.perkIds[0]) : undefined;
            const secondary = this.runeTrees.find(x => x.id === perks.perkSubStyle);

            return [runeIconUrl(keystone || primary), runeIconUrl(secondary)];
        }
    }
});
