import { defineComponent } from "vue";
import { rootOf, type RootApi } from "../root/root-api";
import { GAMEMODE_NAMES } from "@/constants";
import { customLobbyBody, customMaps, customQueues, gameTypeName, type CustomQueue } from "./custom";

/**
 * Represents a game queue, as returned by /lol-game-queues/v1/queues. The client's own
 * game select screen groups queues into tabs by `gameSelectModeGroup` and orders the
 * queues within a tab by `gameSelectPriority`; we do the same.
 */
interface GameQueue {
    id: number;
    mapId: number;
    gameMode: string;
    description: string;
    queueAvailability: string;
    isVisible: boolean;
    gameSelectCategory: string;
    gameSelectModeGroup: string;
    gameSelectPriority: number;
    category: string;
    numPlayersPerTeam?: number;
    gameTypeConfig?: { id: number };
}

type MappedQueueList = { [key: string]: GameQueue[] };

// Map icons, keyed by file name (e.g. "sr-default"). Bundled eagerly since they are tiny.
const ICON_PATHS: { [key: string]: string } = {};
const iconModules = import.meta.glob<string>("../../static/maps/*-{default,active}.png", { eager: true, import: "default" });
for (const [path, url] of Object.entries(iconModules)) {
    ICON_PATHS[path.split("/").pop()!.replace(".png", "")] = url;
}

// Mode groups (tabs) in the order the client shows them, with their icon and title.
// Groups not listed here come after these, with the rotating game mode icon.
const MODE_GROUPS: { [key: string]: { icon: string, title: string } } = {
    kSummonersRift: { icon: "sr", title: "Summoner’s Rift" },
    kJade: { icon: "jd", title: "Classic" },
    kARAM: { icon: "ha", title: "ARAM" },
    kAlternativeLeagueGameModes: { icon: "alt", title: "Alternative Modes" },
    kTeamfightTactics: { icon: "tft", title: "Teamfight Tactics" }
};
const MODE_GROUP_ORDER = Object.keys(MODE_GROUPS);

// Custom game maps with their tab icon and title. Other maps get the rotating game mode icon.
const CUSTOM_MAPS: { [mapId: number]: { icon: string, title: string } } = {
    11: { icon: "sr", title: "Summoner’s Rift" },
    12: { icon: "ha", title: "Howling Abyss" },
    453: { icon: "jd", title: "Classic" }
};

/**
 * Note that we only show PVP modes. Adding in a tabbing system for the few people that
 * do bots is a bit excessive, especially considering the slow queue time. Maybe if people
 * show interest.
 */
export default defineComponent({
    emits: ["close"],

    data() {
        return {
            queues: [] as GameQueue[],

            selectedSection: "",
            selectedQueueId: 0,

            // "queue" for matchmaking lobbies, "custom" for custom games.
            mode: "queue" as "queue" | "custom",
            customMapId: 0,
            customQueueId: 0,
            customName: "",
            customPassword: ""
        };
    },

    unmounted() {
        // Confirm swaps this view out while a field may still have focus, so blur never fires.
        this.setTyping(false);
    },

    mounted() {
        this.root.observe("/lol-game-queues/v1/queues", data => {
            this.queues = data.status === 200 ? data.content : [];

            // Keep the custom game choice valid too.
            if (!this.customQueues.some(q => q.id === this.customQueueId)) this.selectCustomMap(this.customMaps[0] || 0);

            // Keep the current choice if it is still offered, else go to the
            // first queue of the first tab.
            const current = this.availableQueues[this.selectedSection];
            if (current && current.some(q => q.id === this.selectedQueueId)) return;

            if (!this.sections.length) {
                this.selectedSection = "";
                this.selectedQueueId = 0;
                return;
            }

            this.selectSection(this.sections[0]);
        });
    },

    computed: {
        root(): RootApi {
            return rootOf(this);
        },

        /**
         * The queues the client offers on its PvP game select screen, grouped by
         * mode group (one tab each) and sorted in the order the client lists them.
         */
        availableQueues(): MappedQueueList {
            const ret: MappedQueueList = {};

            for (const queue of this.queues) {
                if (queue.gameSelectCategory !== "kPvP" || !queue.isVisible) continue;
                if (queue.queueAvailability !== "Available" || !queue.gameSelectModeGroup) continue;

                (ret[queue.gameSelectModeGroup] ||= []).push(queue);
            }

            // Higher priority first. Ties go by id, which puts ARAM before ARAM: Chaos like the client.
            for (const queues of Object.values(ret)) {
                queues.sort((a, b) => (b.gameSelectPriority - a.gameSelectPriority) || (a.id - b.id));
            }

            return ret;
        },

        /**
         * The mode groups that have queues, in the order the client shows them.
         */
        sections(): string[] {
            const rank = (group: string) => {
                const index = MODE_GROUP_ORDER.indexOf(group);
                return index === -1 ? MODE_GROUP_ORDER.length : index;
            };

            return Object.keys(this.availableQueues).sort((a, b) => rank(a) - rank(b));
        },

        /**
         * @returns the title for the currently selected section
         */
        sectionTitle(): string {
            // The alternative modes tab is named after its mode when it holds only one (e.g. Arena).
            const queues = this.availableQueues[this.selectedSection] || [];
            if (this.selectedSection === "kAlternativeLeagueGameModes" && queues.length && queues.every(q => q.gameMode === queues[0].gameMode)) {
                const name = GAMEMODE_NAMES[(queues[0].mapId + "-" + queues[0].gameMode).toLowerCase()];
                if (name) return name;
            }

            return MODE_GROUPS[this.selectedSection]?.title || "Rotating Game Mode";
        },

        /**
         * Custom game types the client offers, Summoner's Rift first.
         */
        customQueues(): GameQueue[] {
            return customQueues(this.queues);
        },

        /**
         * @returns the maps that have custom games, as tabs
         */
        customMaps(): number[] {
            return customMaps(this.queues);
        },

        /**
         * @returns the custom game types on the selected map
         */
        customQueuesForMap(): GameQueue[] {
            return this.customQueues.filter(q => q.mapId === this.customMapId);
        },

        customMapTitle(): string {
            if (!this.customMapId) return "";
            return CUSTOM_MAPS[this.customMapId]?.title || "Rotating Game Mode";
        }
    },

    methods: {
        /**
         * Selects the specified section, setting the current queue to
         * the first option within the specified section.
         */
        selectSection(section: string) {
            this.selectedSection = section;
            this.selectedQueueId = this.availableQueues[section][0].id;
        },

        /**
         * @returns the url to the icon for the specified section
         */
        sectionIcon(section: string, extra: string) {
            return ICON_PATHS[(MODE_GROUPS[section]?.icon || "rgm") + "-" + extra];
        },

        /**
         * Selects a custom game map tab and its first game type.
         */
        selectCustomMap(mapId: number) {
            this.customMapId = mapId;
            const first = this.customQueuesForMap[0];
            this.customQueueId = first ? first.id : 0;
        },

        /**
         * @returns the tab icon for a custom game map, matching the matchmaking tabs
         */
        customMapIcon(mapId: number, extra: string) {
            return ICON_PATHS[(CUSTOM_MAPS[mapId]?.icon || "rgm") + "-" + extra];
        },

        /**
         * @returns the game type of a custom queue without its map, e.g. "Draft Pick"
         */
        gameTypeName(queue: CustomQueue): string {
            return gameTypeName(queue);
        },

        /**
         * Lets the name and password fields select text; the app blocks text selection elsewhere.
         */
        setTyping(typing: boolean) {
            document.body.classList.toggle("in-input", typing);
        },

        /**
         * Creates a lobby with the currently chosen queue, or a custom game lobby.
         */
        createLobby() {
            if (this.mode === "custom") return this.createCustomLobby();

            this.root.request("/lol-lobby/v2/lobby", "POST", JSON.stringify({
                queueId: this.selectedQueueId
            }));
        },

        /**
         * Creates a custom game of the chosen type, with the optional name and password.
         */
        createCustomLobby() {
            const queue = this.customQueues.find(q => q.id === this.customQueueId);
            if (!queue) return;

            this.root.request("/lol-lobby/v2/lobby", "POST", JSON.stringify(customLobbyBody(queue, this.customName, this.customPassword))).then(result => {
                if (result.status >= 200 && result.status < 300) return;
                const reason = result.content && typeof result.content.message === "string" ? result.content.message : "error " + result.status;
                this.root.showNotification("Could not create the custom game: " + reason);
            });
        }
    }
});
