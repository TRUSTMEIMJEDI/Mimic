import { defineComponent, markRaw } from "vue";
import { rootOf, type Result, type RootApi } from "../root/root-api";
import { type ChampionDetails, loadCDragonChampions, loadDdragon, mapBackground, type Role } from "@/constants";

import Timer from "./timer.vue";
import Members from "./members.vue";
import PlayerSettings from "./player-settings.vue";
import SummonerPicker from "./summoner-picker.vue";
import ChampionPicker from "./champion-picker.vue";
import RuneEditor from "./rune-editor.vue";
import RunePages from "./rune-pages.vue";
import Bench from "./bench.vue";
import SkinPicker from "./skin-picker.vue";

import MagicBackground from "../../static/magic-background.jpg";
import { setWakeLock } from "@/util/wake-lock";
import { summonerName } from "@/util/summoner";
import { findOwnAction, shouldOpenDeclare } from "./actions";
import type { SwapContract } from "./swaps";
import { LatestOnly } from "@/util/latest";
import { ARENA_GAME_MODE, arenaTeamSize } from "../lobby/arena";

export interface ChampSelectMember {
    assignedPosition: Role | ""; // blind pick has no role
    playerType: string; // either PLAYER or BOT
    cellId: number;
    championId: number;
    championPickIntent: number;
    selectedSkinId: number;
    displayName: string; // set by us from the Riot ID, see handleChampSelectChange
    gameName?: string; // Riot ID, included by recent clients
    tagLine?: string;
    summonerId: number;
    spell1Id: number;
    spell2Id: number;
    team: number;

    // added manually
    isFriendly: boolean;
}

export interface ChampSelectAction {
    id: number;
    actorCellId: number;
    championId: number;
    completed: boolean;
    isInProgress?: boolean; // present in current clients
    type: "ban" | "pick" | "ten_bans_reveal"; // might be more types, only these two are used in conventional queues
}

// A 'turn' is simply an array of actions that happen at the same time.
// In blind pick, this is all the players picking. In draft pick, every
// turn only contains a single action (since no players pick at the same time).
export type ChampSelectTurn = ChampSelectAction[];

export interface ChampSelectTimer {
    phase: "PLANNING" | "BAN_PICK" | "FINALIZATION" | "GAME_STARTING"; // might be more
    isInfinite: boolean;
    adjustedTimeLeftInPhase: number; // time left in ms
}

export interface ChampSelectState {
    actions: ChampSelectTurn[];

    localPlayerCellId: number;
    localPlayer: ChampSelectMember; // added manually, not actually in the payload

    myTeam: ChampSelectMember[];
    theirTeam: ChampSelectMember[];

    timer: ChampSelectTimer;
    // Champion trades, and requests to swap roles or pick order, one entry per teammate (cellId).
    trades?: SwapContract[];
    positionSwaps?: SwapContract[];
    pickOrderSwaps?: SwapContract[];

    benchEnabled: boolean;
    benchChampions?: { championId: number }[]; // current clients
    benchChampionIds?: number[]; // older clients
}

export interface GameflowState {
    map: { id: number };
    gameData: {
        queue: {
            id?: number;
            gameMode: string;
            gameTypeConfig: {
                reroll: boolean;
            };
        };
    }
}

export interface RerollState {
    numberOfRolls: number;
    maxRolls: number;
}

export interface RunePage {
    id: number;
    name: string;
    isEditable: boolean;
    isActive: boolean;
    order: number;
    primaryStyleId: number; // -1 if not selected
    subStyleId: number; // -1 if not selected
    selectedPerkIds: number[]; // 0 or not included if not selected
    isTemporary?: boolean; // a page the client made from a suggestion; doesn't use a saved page slot
}

export interface SkinItem {
    championId: number;
    id: number;
    name: string;
    isBase: boolean;
    disabled: boolean;
    ownership: {
        owned: boolean
    };
}

/**
 * The part of the champ select component that its child components use.
 * Children reach it through `this.$parent`; this interface gives that access a proper type.
 */
export interface ChampSelectApi {
    state: ChampSelectState | null;
    gameflowState: GameflowState | null;
    rerollState: RerollState;
    runePages: RunePage[];
    currentRunePage: RunePage | null;
    skins: SkinItem[];
    championDetails: { [id: number]: ChampionDetails };
    summonerSpellDetails: { [id: number]: { id: string, key: string, name: string } };

    currentTurn: ChampSelectTurn | null;
    hasLockedChampion: boolean;
    hasEveryonePicked: boolean;
    isArena: boolean;
    arenaTeamSize: number;

    getActions(member: ChampSelectMember, future?: boolean): ChampSelectAction | null;
    getMember(cellId: number): ChampSelectMember;
    selectRunePage(event: Event): void;
    useRunePage(id: number): void;
    loadStatic(filename: string): Promise<any>;
}


export default defineComponent({
    components: {
        Timer,
        Members,
        PlayerSettings,
        SummonerPicker,
        ChampionPicker,
        RuneEditor,
        RunePages,
        Bench,
        SkinPicker
    },

    data() {
        return {
            state: null as ChampSelectState | null,
            gameflowState: null as GameflowState | null,
            rerollState: { numberOfRolls: 0, maxRolls: 2 } as RerollState,

            runePages: [] as RunePage[],
            currentRunePage: null as RunePage | null,

            skins: [] as SkinItem[],
            skinsUrl: "", // the skin inventory path we are observing
            pickingSkin: false,

            // These two are used to map summoner/champion id -> data.
            championDetails: {} as { [id: number]: ChampionDetails },
            summonerSpellDetails: {} as { [id: number]: { id: string, key: string, name: string } },

            // Information for the summoner spell overlay.
            pickingSummonerSpell: false,
            pickingFirstSummonerSpell: false,

            // Information for the champion picker.
            pickingChampion: false,

            // Information for the rune editor.
            showingRuneOverlay: false,
            showingRunePages: false,

            // Information for the reroll bench.
            showingBench: false,

            // Updates look up names first, so a newer one can finish earlier. Only the newest is applied.
            champSelectUpdates: markRaw(new LatestOnly())
        };
    },

    mounted() {
        this.loadStatic("champion.json").then(map => {
            // map to { id: data }
            const details: any = {};
            Object.keys(map.data).forEach(x => details[+map.data[x].key] = map.data[x]);
            this.championDetails = details;

            // ddragon often lags behind new champion releases. Fill in any champions
            // that the client knows about but ddragon doesn't from CommunityDragon.
            loadCDragonChampions().then(summary => {
                const merged: any = Object.assign({}, this.championDetails);
                let added = false;
                for (const champ of summary) {
                    if (champ.id <= 0 || merged[champ.id]) continue;
                    merged[champ.id] = { id: champ.alias, key: "" + champ.id, name: champ.name, fromCDragon: true };
                    added = true;
                }
                if (added) this.championDetails = merged;
            }).catch(() => { /* ddragon data is still usable */ });
        });

        this.loadStatic("summoner.json").then(map => {
            // map to { id: data }
            const details: any = {};
            Object.keys(map.data).forEach(x => details[+map.data[x].key] = map.data[x]);
            this.summonerSpellDetails = details;
        });

        // Start observing champion select.
        this.root.observe("/lol-champ-select/v1/session", this.handleChampSelectChange);

        // Keep track of reroll points for if we play ARAM.
        this.root.observe("/lol-summoner/v1/current-summoner/rerollPoints", result => {
            this.rerollState = result.status === 200 ? result.content : { numberOfRolls: 0, maxRolls: 2 };
        });

        // Observe runes
        this.root.observe("/lol-perks/v1/pages", response => {
            if (response.status !== 200) return;

            const pages: RunePage[] = response.content;
            pages.sort((a, b) => a.order - b.order);
            this.runePages = pages;
        });

        this.root.observe("/lol-perks/v1/currentpage", response => {
            const current: RunePage | null = response.status === 200 ? response.content : null;
            this.currentRunePage = current;

            // Update the isActive param if needed.
            if (current) {
                this.runePages.forEach(x => x.isActive = x.id === current.id);
            }
        });
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        /**
         * @returns the map background for the current queue
         */
        background(): string {
            if (!this.gameflowState) return "background-image: url(" + MagicBackground + ")";
            return mapBackground(this.gameflowState.map.id);
        },

        // TODO: Maybe unify the following two functions?
        /**
         * @returns the current turn happening, or null if no single turn is currently happening (pre and post picks)
         */
        currentTurn(): ChampSelectTurn | null {
            if (!this.state || this.state.timer.phase !== "BAN_PICK") return null;
            // Find the first set of actions that has at least one not completed.
            return this.state.actions.filter(x => x.filter(y => !y.completed).length > 0)[0] || null;
        },

        /**
         * @returns the next turn happening, or null if there is no next turn.
         */
        nextTurn(): ChampSelectTurn | null {
            if (!this.state || this.state.timer.phase !== "BAN_PICK") return null;
            return this.state.actions.filter(x => x.filter(y => !y.completed).length > 0)[1] || null;
        },

        /**
         * @returns whether the local summoner still needs to pick a champion or not
         */
        hasLockedChampion(): boolean {
            const state = this.state;
            return !!state // A state exists.
                && state.actions.filter(x => // and we cannot find a pick turn in which
                    x.filter(y => // there exists an action...
                        y.actorCellId === state.localPlayerCellId // by the current player
                        && y.type === "pick" // that has to pick a champion
                        && !y.completed // and hasn't been completed yet
                    ).length > 0).length === 0;
        },

        /**
         * @returns whether this champion select is for Arena, the only mode with Bravery and small teams
         */
        isArena(): boolean {
            return !!this.gameflowState && this.gameflowState.gameData.queue.gameMode === ARENA_GAME_MODE;
        },

        /**
         * @returns players per Arena team: three in trio queues like Arena 3x6, two otherwise
         */
        arenaTeamSize(): number {
            return arenaTeamSize(this.gameflowState?.gameData.queue.id || 0);
        },

        /**
         * @returns whether everyone has picked their champion already
         */
        hasEveryonePicked(): boolean {
            return !!this.state // A state exists.
                && this.state.actions.filter(x => // and we cannot find a pick turn in which
                    x.filter(y => // there exists an action...
                        y.type === "pick" // that has to pick a champion
                        && !y.completed // and hasn't been completed yet
                    ).length > 0).length === 0;
        }
    },

    methods: {
        /**
         * Handles a change to the champion select and updates the state appropriately.
         */
        async handleChampSelectChange(result: Result) {
            const token = this.champSelectUpdates.next();

            if (result.status !== 200) {
                this.state = null;
                setWakeLock("champ-select", false);
                return;
            }

            // Keep the screen on during champ select, so the phone doesn't lock (and disconnect) mid-pick.
            setWakeLock("champ-select", true);

            const newState: ChampSelectState = result.content;
            newState.localPlayer = newState.myTeam.filter(x => x.cellId === newState.localPlayerCellId)[0];

            // If we aren't observing our skins yet, do so now. Observing a path also loads its current value.
            const skinsUrl = `/lol-champions/v1/inventories/${newState.localPlayer.summonerId}/skins-minimal`;
            if (this.skinsUrl !== skinsUrl) {
                if (this.skinsUrl) this.root.unobserve(this.skinsUrl);
                this.skinsUrl = skinsUrl;

                this.root.observe(skinsUrl, data => {
                    this.skins = data.status === 200 && Array.isArray(data.content) ? data.content : [];
                });
            }

            // For everyone on our team, find their name. Recent clients include the Riot ID in the session.
            await Promise.all(newState.myTeam.map(async mem => {
                if (mem.playerType === "BOT") {
                    mem.displayName = (this.championDetails[mem.championId] || { name: "Unknown" }).name + " Bot";
                } else if (mem.gameName) {
                    mem.displayName = summonerName(mem);
                } else {
                    const summ = (await this.root.request("/lol-summoner/v1/summoners/" + mem.summonerId)).content;
                    mem.displayName = summonerName(summ, "Summoner");
                }
                mem.isFriendly = true;
            }));

            // A newer update started while this one was loading: drop this one so it can't show an old state.
            if (!this.champSelectUpdates.isCurrent(token)) return;

            // Give enemy summoners obfuscated names, if we don't know their names
            newState.theirTeam.forEach((mem, idx) => {
                mem.displayName = "Summoner " + (idx + 1);
                mem.isFriendly = false;
            });

            // If we weren't in champ select before, fetch some data.
            if (!this.state) {
                // Gameflow, which contains information about the map and gamemode we are queued up for.
                this.root.request("/lol-gameflow/v1/session").then(x => {
                    if (x.status === 200) this.gameflowState = <GameflowState>x.content;
                });
            }

            const oldAction = this.state ? this.getActions(this.state.localPlayer) : undefined;
            const oldPhase = this.state ? this.state.timer.phase : "";
            this.state = newState;

            const newAction = this.getActions(newState.localPlayer);
            // If we didn't have an action and have one now, or if the actions differ in id, present the champion picker.
            if ((!oldAction && newAction) || (newAction && oldAction && oldAction.id !== newAction.id)) {
                this.pickingChampion = true;
            }

            // Draft starts with planning: open the picker once to declare a champion, like the client.
            if (shouldOpenDeclare(oldPhase, newState.timer.phase, newState.actions, newState.localPlayerCellId)) {
                this.pickingChampion = true;
            }
        },

        /**
         * @returns the action in the current turn for the specified member, or null if the member can't do anything
         */
        getActions(member: ChampSelectMember, future = false): ChampSelectAction | null {
            // Bans and picks only happen in BAN_PICK. During PLANNING the client already flags the
            // first ban turn as in progress, which would make the picker ban instead of declare.
            if (!this.state || this.state.timer.phase !== "BAN_PICK") return null;

            const turn = future ? this.nextTurn : this.currentTurn;
            return findOwnAction(this.state.actions, turn, member.cellId, future);
        },

        /**
         * @returns the member associated with the specified cellId
         */
        getMember(cellId: number): ChampSelectMember {
            if (!this.state) throw new Error("Shouldn't happen");
            return this.state.myTeam.filter(x => x.cellId === cellId)[0] || this.state.theirTeam.filter(x => x.cellId === cellId)[0];
        },

        /**
         * Selects the specified rune page, by setting its `current` property to true and calling the collections backend.
         */
        selectRunePage(event: Event) {
            this.useRunePage(+(event.target as HTMLSelectElement).value);
        },

        /**
         * Makes the rune page with the specified id the current one.
         */
        useRunePage(id: number) {
            this.runePages.forEach(r => r.isActive = r.id === id);
            this.root.request("/lol-perks/v1/currentpage", "PUT", "" + id);
        },

        /**
         * Helper method to load the specified json name from the ddragon static data.
         */
        async loadStatic(filename: string): Promise<any> {
            const ddragonVersion = await loadDdragon();
            return new Promise(resolve => {
                const req = new XMLHttpRequest();
                req.onreadystatechange = () => {
                    if (req.status !== 200 || !req.responseText || req.readyState !== 4) return;
                    const map = JSON.parse(req.responseText);
                    resolve(map);
                };
                req.open("GET", `https://ddragon.leagueoflegends.com/cdn/${ddragonVersion}/data/en_US/${filename}`, true);
                req.send();
            });
        }
    }
});
