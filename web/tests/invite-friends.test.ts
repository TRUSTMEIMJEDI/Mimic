import { test } from "node:test";
import assert from "node:assert/strict";
import { excludedInviteIds, invitableFriends, type ChatFriend } from "../src/components/lobby/invite-friends.ts";

function friend(summonerId: number, gameName: string, availability: string, product = "league_of_legends", icon = 1): ChatFriend {
    return { summonerId, gameName, name: "", icon, availability, product };
}

test("invitableFriends keeps League friends that are online, away or busy", () => {
    const rows = invitableFriends([
        friend(1, "Online", "chat"),
        friend(2, "Away", "away"),
        friend(3, "Busy", "dnd"),
        friend(4, "Mobile", "mobile"),
        friend(5, "Offline", "offline"),
        friend(6, "Valorant", "chat", "valorant"),
        friend(7, "NoProduct", "chat", "")
    ], []);

    assert.deepEqual(rows.map(x => x.summonerId), [1, 2, 3]);
});

test("invitableFriends sorts Online, Away, Busy, then by name ignoring case", () => {
    const rows = invitableFriends([
        friend(1, "zed", "dnd"),
        friend(2, "Bard", "away"),
        friend(3, "yasuo", "chat"),
        friend(4, "Ahri", "dnd"),
        friend(5, "akali", "chat")
    ], []);

    assert.deepEqual(rows.map(x => x.name), ["akali", "yasuo", "Bard", "Ahri", "zed"]);
    assert.deepEqual(rows.map(x => x.status), ["Online", "Online", "Away", "Busy", "Busy"]);
});

test("invitableFriends hides excluded ids and friends without a summoner id", () => {
    const rows = invitableFriends([friend(1, "A", "chat"), friend(2, "B", "chat"), friend(0, "C", "chat")], [2]);
    assert.deepEqual(rows.map(x => x.summonerId), [1]);
});

test("invitableFriends maps name and icon, with fallbacks", () => {
    const rows = invitableFriends([
        { summonerId: 1, gameName: "", name: "Legacy", icon: 29, availability: "chat", product: "league_of_legends" },
        { summonerId: 2, gameName: "", name: "", icon: -1, availability: "chat", product: "league_of_legends" }
    ], []);

    assert.deepEqual(rows, [
        { summonerId: 2, name: "Friend", iconId: null, status: "Online" },
        { summonerId: 1, name: "Legacy", iconId: 29, status: "Online" }
    ]);
});

test("invitableFriends tolerates a missing or broken list", () => {
    assert.deepEqual(invitableFriends(null, []), []);
    assert.deepEqual(invitableFriends({} as any, []), []);
});

test("excludedInviteIds lists lobby members and pending or accepted invites", () => {
    const ids = excludedInviteIds({
        members: [{ summonerId: 1 }, { summonerId: 2 }],
        invitations: [
            { toSummonerId: 3, state: "Pending" },
            { toSummonerId: 4, state: "Accepted" },
            { toSummonerId: 5, state: "Declined" },
            { toSummonerId: 6, state: "Kicked" }
        ]
    });

    assert.deepEqual(ids, [1, 2, 3, 4]);
});
