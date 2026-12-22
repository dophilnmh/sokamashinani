import test from "node:test";
import assert from "node:assert/strict";
import { assertSquadEditable, parseStandaloneSquad, publicStandaloneSquad } from "../src/app/lib/standalone-squad.mjs";
import StandaloneMatch from "../src/app/models/StandaloneMatch.js";

const id = (number) => number.toString(16).padStart(24, "0");
const team = {
  teamName: "Home",
  players: Array.from({ length: 14 }, (_, index) => ({
    _id: id(index + 1),
    firstName: `Player${index + 1}`,
    lastName: "Home",
  })),
};
const selection = {
  starters: team.players.slice(0, 11).map((player) => player._id),
  bench: team.players.slice(11, 13).map((player) => player._id),
};

test("saves only explicitly selected starters and bench players", () => {
  const squad = parseStandaloneSquad(selection, team);
  assert.equal(squad.starters.length, 11);
  assert.deepEqual(squad.starters[0], { playerId: id(1), name: "Player1 Home" });
  assert.deepEqual(squad.bench.map((player) => player.playerId), [id(12), id(13)]);
  assert.ok(!squad.bench.some((player) => player.playerId === id(14)));
});

test("rejects incomplete lineups, duplicate or foreign players, and malformed selections", () => {
  assert.throws(() => parseStandaloneSquad({ ...selection, starters: selection.starters.slice(0, 10) }, team), /exactly 11/);
  assert.throws(() => parseStandaloneSquad({ ...selection, bench: [id(1)] }, team), /different players/);
  assert.throws(() => parseStandaloneSquad({ ...selection, bench: [id(99)] }, team), /different players/);
  assert.throws(() => parseStandaloneSquad({ ...selection, bench: ["invalid"] }, team), /registered players/);
  assert.throws(() => parseStandaloneSquad({}, team), /lineup and bench/);
});

test("preserves previously selected players removed from the roster without admitting new foreign players", () => {
  const previous = parseStandaloneSquad(selection, team);
  const changedTeam = { ...team, players: team.players.filter((player) => player._id !== id(1)) };
  assert.equal(parseStandaloneSquad(selection, changedTeam, previous).starters[0].name, "Player1 Home");
  assert.throws(() => parseStandaloneSquad(selection, changedTeam), /different players/);
});

test("squads can only be changed before kickoff and cannot be changed after completion", () => {
  const match = { kickoffAt: "2026-12-23T12:00:00Z" };
  assert.doesNotThrow(() => assertSquadEditable(match, new Date("2026-12-23T11:59:59Z")));
  assert.throws(() => assertSquadEditable(match, new Date("2026-12-23T12:00:00Z")), /after kickoff/);
  assert.throws(() => assertSquadEditable({ ...match, completedAt: new Date() }, new Date("2026-12-23T11:00:00Z")), /after kickoff/);
});

test("public squads contain only selected names; missing squads are not filled automatically", () => {
  assert.equal(publicStandaloneSquad(null), null);
  const result = publicStandaloneSquad(parseStandaloneSquad(selection, team));
  assert.equal(result.starters.length, 11);
  assert.deepEqual(result.bench, ["Player12 Home", "Player13 Home"]);
  assert.ok(!result.starters.includes("Player14 Home"));
  assert.ok(!result.bench.includes("Player14 Home"));
});

test("match documents retain selected squad snapshots and default to no squads", () => {
  const match = new StandaloneMatch({
    homeTeamId: id(90),
    awayTeamId: id(91),
    county: "Nairobi",
    subCounty: "Westlands",
    venue: "Field",
    kickoffAt: new Date("2031-04-09T12:00:00Z"),
    createdBy: id(92),
  });
  assert.equal(match.homeSquad, null);
  assert.equal(match.awaySquad, null);
  match.homeSquad = parseStandaloneSquad(selection, team);
  assert.equal(match.validateSync(), undefined);
  const saved = match.toObject();
  assert.equal(saved.homeSquad.starters.length, 11);
  assert.equal(String(saved.homeSquad.bench[0].playerId), id(12));
  assert.equal(saved.homeSquad.bench[0].name, "Player12 Home");
});
