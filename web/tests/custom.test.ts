import { test } from "node:test";
import assert from "node:assert/strict";
import { customLobbyBody, customMaps, customQueues, customTeamOf, gameTypeName, type CustomQueue } from "../src/components/lobby/custom.ts";

function queue(id: number, mapId: number, description: string, extra: Partial<CustomQueue> = {}): CustomQueue {
    return {
        id, mapId, description, gameMode: mapId === 12 ? "ARAM" : "CLASSIC", category: "Custom", queueAvailability: "Available",
        isVisible: true, numPlayersPerTeam: 5, gameTypeConfig: { id: 18 }, ...extra
    };
}

test("customLobbyBody creates the custom game through its queue", () => {
    const body = customLobbyBody(queue(3110, 11, "SR Draft Pick Custom"), "  Friday games ", "secret");
    assert.deepEqual(body, {
        queueId: 3110,
        isCustom: true,
        customGameLobby: {
            lobbyName: "Friday games",
            lobbyPassword: "secret",
            configuration: {
                gameMode: "CLASSIC",
                mapId: 11,
                mutators: { id: 18 },
                spectatorPolicy: "AllAllowed",
                teamSize: 5
            }
        }
    });
});

test("customLobbyBody fills in a name, no password and the defaults", () => {
    const body = customLobbyBody(queue(3200, 12, "Howling Abyss Blind Custom", { numPlayersPerTeam: undefined, gameTypeConfig: undefined }), " ", "");
    assert.equal(body.customGameLobby.lobbyName, "Mimic custom game");
    assert.equal(body.customGameLobby.lobbyPassword, null);
    assert.deepEqual(body.customGameLobby.configuration.mutators, { id: 1 });
    assert.equal(body.customGameLobby.configuration.teamSize, 5);
    assert.equal(body.customGameLobby.configuration.gameMode, "ARAM");
});

test("customQueues keeps available custom queues, Summoner's Rift first", () => {
    const queues = [
        queue(3270, 12, "ARAM: Chaos"),
        queue(3262, 453, "Classic Draft"),
        queue(3110, 11, "SR Draft Pick Custom"),
        queue(3100, 11, "SR Blind Pick Custom"),
        queue(3000, 22, "TFT Custom"),
        queue(3150, 11, "", { queueAvailability: "PlatformDisabled" }),
        queue(3161, 11, "Hidden", { isVisible: false }),
        queue(420, 11, "Ranked Solo", { category: "PvP" }),
        queue(3999, 99, "Odd map")
    ];
    assert.deepEqual(customQueues(queues).map(q => q.id), [3100, 3110, 3270, 3262, 3999]);
    assert.deepEqual(customMaps(queues), [11, 12, 453, 99]);
    assert.deepEqual(customQueues([]), []);
});

test("gameTypeName drops the map and Custom from the queue name", () => {
    assert.equal(gameTypeName(queue(3110, 11, "SR Draft Pick Custom")), "Draft Pick");
    assert.equal(gameTypeName(queue(3200, 12, "Howling Abyss Blind Custom")), "Blind Pick");
    assert.equal(gameTypeName(queue(3270, 12, "ARAM: Chaos")), "ARAM: Chaos");
    // Other languages: "SR (wybór draftowy) — niestandardowa"
    assert.equal(gameTypeName(queue(3110, 11, "SR (wybór draftowy) — niestandardowa")), "Wybór draftowy");
    assert.equal(gameTypeName(queue(3120, 11, "SR (wszyscy losowo)")), "Wszyscy losowo");
});

test("customTeamOf finds the local player's team", () => {
    const config = { customTeam100: [{ summonerId: 1 }], customTeam200: [{ summonerId: 2 }], customSpectators: [{ summonerId: 3 }] };
    assert.equal(customTeamOf(config, 1), "TEAM1");
    assert.equal(customTeamOf(config, 2), "TEAM2");
    assert.equal(customTeamOf(config, 3), "SPECTATOR");
    assert.equal(customTeamOf(config, 4), "");
    assert.equal(customTeamOf({}, 1), "");
});
