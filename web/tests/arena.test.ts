import { test } from "node:test";
import assert from "node:assert/strict";
import { ARENA_LAYOUTS, arenaLayout, arenaSeats, arenaTeamSize, specialChampionName, splitTeams } from "../src/components/lobby/arena.ts";

interface Member {
    name: string;
    subteamIndex?: number | null;
    intraSubteamPosition?: number | null;
}

const member = (name: string, team?: number | null, position?: number | null): Member => ({ name, subteamIndex: team, intraSubteamPosition: position });

test("arenaLayout knows the client's Arena queues", () => {
    assert.deepEqual(arenaLayout(1750), { teams: 6, size: 3 });
    assert.deepEqual(arenaLayout(1700), { teams: 8, size: 2 });
    assert.deepEqual(arenaLayout(1704), { teams: 2, size: 2 });
    assert.equal(Object.keys(ARENA_LAYOUTS).length, 14);
});

test("arenaLayout gives null for unknown or missing queues", () => {
    assert.equal(arenaLayout(420), null);
    assert.equal(arenaLayout(0), null);
    assert.equal(arenaLayout(undefined as unknown as number), null);
});

test("arenaSeats places members by 1-based team and seat (pairs)", () => {
    const a = member("a", 1, 1), b = member("b", 1, 2), c = member("c", 2, 2);
    const seats = arenaSeats([c, a, b], { teams: 2, size: 2 });
    assert.deepEqual(seats, [[a, b], [null, c]]);
});

test("arenaSeats places members by 1-based team and seat (trios)", () => {
    const a = member("a", 6, 3), b = member("b", 2, 1);
    const seats = arenaSeats([a, b], { teams: 6, size: 3 });
    assert.equal(seats.length, 6);
    assert.ok(seats.every(team => team.length === 3));
    assert.equal(seats[5][2], a);
    assert.equal(seats[1][0], b);
    assert.equal(seats.flat().filter(x => x).length, 2);
});

test("arenaSeats leaves out members without a seat or outside the layout", () => {
    const seats = arenaSeats([member("none"), member("zero", 0, 0), member("far", 7, 1), member("deep", 1, 4)], { teams: 6, size: 3 });
    assert.ok(seats.flat().every(x => x === null));
});

test("splitTeams groups champ select cells into teams of the given size", () => {
    const cell = (cellId: number) => ({ cellId });
    const teams = splitTeams([cell(4), cell(0), cell(5), cell(1), cell(3)], 2);
    assert.deepEqual(teams, [[cell(0), cell(1)], [cell(3)], [cell(4), cell(5)]]);
});

test("splitTeams with trios", () => {
    const cell = (cellId: number) => ({ cellId });
    const teams = splitTeams([cell(17), cell(2), cell(15), cell(0), cell(16)], 3);
    assert.deepEqual(teams, [[cell(0), cell(2)], [cell(15), cell(16), cell(17)]]);
    assert.deepEqual(splitTeams([], 3), []);
});

test("arenaTeamSize uses the layout, the client's trio queues, else pairs", () => {
    assert.equal(arenaTeamSize(1750), 3);
    assert.equal(arenaTeamSize(1700), 2);
    assert.equal(arenaTeamSize(1753), 3);
    assert.equal(arenaTeamSize(9999), 2);
});

test("specialChampionName names Bravery and None only", () => {
    assert.equal(specialChampionName(-3), "Bravery");
    assert.equal(specialChampionName(-1), "None");
    assert.equal(specialChampionName(0), "");
    assert.equal(specialChampionName(89), "");
});
