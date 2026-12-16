import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { mkdtemp, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { abilityCatalog, contentSummary, encounterPokemon, itemCatalog, pokemonById, pokemonCatalog } from "../content.js";
import { GameStore, publicContent } from "../game-store.js";
import { availableLocationMethods, classicEncounterBuild, classicLocation, classicLocationChoices, hasAvailableLocation, highestClassicEncounterChance, planClassicLocations, rollClassicLocation } from "../classic-encounters.js";
import { encounterSignatureMoves, generateEncounterMoves } from "../movesets.js";
import { classicShinyRoll } from "../../frontend/classic-shiny-charms.js";
import { classicAchievements, classicCollectionRanks, classicSecretAwards } from "../classic-achievements.js";

const require = createRequire(import.meta.url);
const { Dex } = require("pokemon-showdown");

test("Classic shiny charms stack and account catch counts survive a wipe", async (t) => {
  const odds = [0, 1, 4, 5, 14, 15, 40].map(classicShinyRoll);
  assert.deepEqual(odds.map(({ shinyNumerator }) => shinyNumerator), [4, 5, 5, 6, 6, 8, 8]);
  assert.ok(odds.every(({ shinyDenominator }) => shinyDenominator === 8192));
  const directory = await mkdtemp(path.join(os.tmpdir(), "nuzzle-shiny-charms-"));
  const filename = path.join(directory, "game.json");
  let now = new Date("2026-12-10T16:00:00Z");
  const options = { classic: true, now: () => now };
  const store = new GameStore(filename, options);
  await store.initialize();

  const shinyRolls = [];
  const randomInt = crypto.randomInt;
  t.mock.method(crypto, "randomInt", (...args) => {
    if (args.length === 1 && args[0] === 8192) {
      shinyRolls.push(args[0]);
      return shinyRolls.length === 1 ? 0 : 4;
    }
    return randomInt(...args);
  });
  const { date } = await store.get("player");
  await store.revealEncounter("player", 0, date);
  const choice = { date, starterGroupId: "gen1", starterSpeciesId: "blastoise" };
  const first = await store.claimClassicEncounter("player", 0, choice);
  assert.equal(first.shinyCatches, 1);
  assert.equal(first.shinyCharmEarners[1].id, first.roster[0].id);
  assert.equal(first.shinyCharmEarners[1].spriteId, "blastoise");
  await store.editClassicPokemon("player", first.roster[0].id, { kind: "nickname", value: "Blue" });
  assert.equal((await store.claimClassicEncounter("player", 0, choice)).shinyCatches, 1);
  await store.settleBattle("player", "loss", { won: false, battleDate: date });

  now = new Date("2026-12-11T16:00:00Z");
  const restored = new GameStore(filename, options);
  await restored.initialize();
  const next = await restored.get("player");
  assert.equal(next.roster.length, 0);
  assert.equal(next.shinyCatches, 1);
  assert.deepEqual(next.shinyCharmEarners, first.shinyCharmEarners);
  const collection = await restored.classicCollection("player");
  assert.equal(collection.shinies[first.roster[0].id].customNickname, "Blue");
  assert.equal(collection.shinies[first.roster[0].id].date, date);
  assert.equal(collection.species.blastoise, true);
  await restored.revealEncounter("player", 0, next.date);
  const caught = await restored.claimClassicEncounter("player", 0, {
    date: next.date, starterGroupId: "gen2", starterSpeciesId: "feraligatr",
  });
  assert.equal(caught.shinyCatches, 2);
  assert.deepEqual(shinyRolls, [8192, 8192]);
  assert.deepEqual(caught.shinyCharmEarners, first.shinyCharmEarners);

  for (const [threshold, tier, starterGroupId, starterSpeciesId] of [
    [5, 2, "gen3", "sceptile"],
    [15, 3, "gen4", "empoleon"],
  ]) {
    restored.data.classicShinyCatches.player = threshold - 1;
    const reset = await restored.resetForTesting("player");
    await restored.revealEncounter("player", 0, reset.date);
    const milestone = await restored.claimClassicEncounter("player", 0, {
      date: reset.date, starterGroupId, starterSpeciesId,
    });
    assert.equal(milestone.shinyCatches, threshold);
    assert.equal(milestone.shinyCharmEarners[tier].id, milestone.roster[0].id);
    assert.equal(milestone.shinyCharmEarners[tier].spriteId, starterSpeciesId);
  }
});

test("Classic achievements use completed daily wins and prioritize the battle a shiny fainted in", () => {
  const partyIds = ["shiny", "second", "third", "fourth", "fifth", "sixth"];
  const team = ["Blastoise", "Vaporeon", "Lapras", "Gyarados", "Starmie", "Kingdra"].map((species) => ({ species, moves: ["Surf"] }));
  const record = {
    classic: true, itemsSettled: true, challengeDate: "2026-12-10", createdAt: "2026-12-10T12:00:00Z",
    trainerName: "Brock", partyIds, leadId: "shiny", playerTeam: team, result: { winner: "Player", faintedPokemonIds: ["shiny"] },
  };
  const result = classicAchievements([
    record,
    { ...record, challengeDate: "2026-12-11", createdAt: "2026-12-11T12:00:00Z", trainerName: "Misty",
      result: { winner: "Misty", faintedPokemonIds: [] } },
    { ...record, dailyAttemptReset: true, trainerName: "Sabrina" },
    { ...record, partyIds: ["solo"], leadId: "solo", playerTeam: [{ species: "Charizard", moves: ["Flamethrower"] }], trainerName: "Blaine" },
  ], { species: { blastoise: true }, shinies: { shiny: { id: "shiny", species: "blastoise" } } });
  assert.deepEqual(result.defeatedLeaders, ["Brock", "Blaine"]);
  assert.deepEqual(result.typeWins, ["Water"]);
  assert.deepEqual(result.caught, ["blastoise"]);
  assert.equal(result.shinies[0].battle.kind, "Lost in battle");
  assert.equal(result.shinies[0].battle.trainer, "Brock");
  assert.equal(result.shinies[0].battle.team.length, 6);
});

test("Classic secret awards honor the launch cutoff, explicit grants, and winning battle rules", () => {
  const win = (userId, challengeDate, rank, { moves = ["Tackle"], item = "", fainted = [] } = {}) => ({
    id: `${userId}-${challengeDate}`, userId, classic: true, itemsSettled: true, challengeDate,
    createdAt: `${challengeDate}T12:00:00Z`, partyIds: [`${userId}-one`, `${userId}-two`],
    playerTeamIds: [`${userId}-one`, `${userId}-two`],
    playerTeam: [
      { species: "Magikarp", moves, item },
      { species: "Pikachu", moves: ["Thunderbolt"], item },
    ],
    result: { winner: "Player", faintedPokemonIds: fainted }, rank,
  });
  const records = [
    win("old", "2026-12-13", 1, { moves: ["Splash"], fainted: ["old-two"] }),
    win("first", "2026-12-13", 1),
    { ...win("second", "2026-12-13", 1), createdAt: "2026-12-13T13:00:00Z" },
    win("first", "2026-12-14", 1, { moves: ["Splash"], fainted: ["first-two"] }),
    { ...win("second", "2026-12-14", 2, { item: "Leftovers" }), createdAt: "2026-12-14T13:00:00Z" },
    win("third", "2026-12-14", 3),
    { ...win("whitney", "2026-12-10", 4), trainerName: "Gym Leader Whitney", result: { winner: "Whitney", faintedPokemonIds: [] } },
  ];
  const users = new Map([
    ["mrb1", { id: "married", username: "mrb1" }], ["obro", { id: "record", username: "Obro" }],
    ["old", { id: "old", username: "Old" }], ["first", { id: "first", username: "First" }],
    ["second", { id: "second", username: "Second" }], ["third", { id: "third", username: "Third" }],
    ["whitney", { id: "whitney", username: "WhitneyFan" }],
    ["infinighthype", { id: "discord", username: "InfinightHype" }],
    ["quickster24", { id: "quickster24", username: "quickster24" }],
  ]);
  const byId = new Map([...users.values()].map((user) => [user.id, user]));
  const service = {
    winningStreak: (userId) => userId === "first" ? 10 : 1,
    classicLeaderboard: () => [
      { username: "First", rank: 1, won: true },
      { username: "Second", rank: 2, won: true },
      { username: "Third", rank: 3, won: true },
      { username: "Old", rank: 4, won: true },
    ],
  };
  const result = classicSecretAwards({
    service, records, date: "2026-12-14",
    identityById: (id) => byId.get(id),
    userByUsername: (username) => users.get(username.toLowerCase()),
  });
  assert.deepEqual(new Set(result.get("married")), new Set(["married", "lucky-7s", "discord-friend"]));
  assert.deepEqual(result.get("record"), ["longest-streak"]);
  assert.deepEqual(new Set(result.get("first")), new Set(["splash", "open-hand", "survivor", "shrimp", "streak", "first-place", "longest-streak"]));
  assert.ok(result.get("second").includes("second-place"));
  assert.ok(!result.get("second").includes("longest-streak"), "Tying the record should not earn Longest streak.");
  assert.ok(result.get("third").includes("third-place"));
  assert.deepEqual(result.get("whitney"), ["udder-terror"]);
  assert.deepEqual(result.get("discord"), ["discord-friend"]);
  assert.deepEqual(result.get("quickster24"), ["discord-friend"]);
  assert.equal(result.has("old"), false);
});

test("older catches use the highest base odds at their saved location and region", () => {
  assert.equal(highestClassicEncounterChance("gyarados", "Route 203", "Sinnoh"), 100);
  assert.equal(highestClassicEncounterChance("politoed", "Ilex Forest", "Johto"), 46.5);
  assert.equal(highestClassicEncounterChance("politoed", "Ilex Forest", "Hoenn"), undefined);
  assert.equal(highestClassicEncounterChance("blastoise", "Starter"), undefined);
});

test("each legendary has an exact one-percent roll in every eligible method at its location", () => {
  const placements = {
    "power-plant": "zapdos", "mt-ember": "moltres", "seafoam-islands": "articuno",
    "vermilion-harbor": "mew", "ilex-forest": "celebi", "meteor-falls": "jirachi",
    "burned-tower": "entei", "bell-tower": "raikou", "route-25": "suicune",
    "lake-acuity": "uxie", "lake-verity": "mesprit", "lake-valor": "azelf",
  };
  for (const [id, legendary] of Object.entries(placements)) {
    const location = classicLocation(id);
    const methods = availableLocationMethods(location, new Set());
    assert.equal(methods.length, location.methods.length);
    for (const method of methods) {
      assert.equal(method.spawns.find(({ speciesId }) => speciesId === legendary)?.chance, 1);
      assert.ok(Math.abs(method.spawns.reduce((sum, { chance }) => sum + chance, 0) - 100) < 1e-9);
      assert.equal(rollClassicLocation(method, 0.9999), legendary);
      assert.notEqual(rollClassicLocation(method, 1), legendary);
      assert.notEqual(rollClassicLocation(method, 99.9999), legendary);
    }
    assert.equal(highestClassicEncounterChance(legendary, location.name, location.region), 1);
  }

  const seafoam = classicLocation("seafoam-islands");
  const oldRod = (seen) => availableLocationMethods(seafoam, new Set(seen)).find(({ label }) => label === "B4F - Old Rod");
  const odds = (method) => Object.fromEntries(method.spawns.map(({ speciesId, chance }) => [speciesId, chance]));
  assert.deepEqual(odds(oldRod([])), { gyarados: 99, articuno: 1 });
  assert.deepEqual(odds(oldRod(["articuno"])), { gyarados: 100 });
  assert.equal(oldRod(["gyarados"]), undefined);
  const regulars = new Set(seafoam.methods.flatMap(({ spawns }) => spawns.map(({ speciesId }) => speciesId)));
  assert.equal(hasAvailableLocation(seafoam, regulars), false);
  assert.deepEqual(availableLocationMethods(seafoam, regulars), []);
  const valor = availableLocationMethods(classicLocation("lake-valor"), new Set());
  assert.equal(odds(valor.find(({ label }) => label === "Tall grass")).bibarel, 34.5);
  assert.equal(odds(valor.find(({ label }) => label === "Tall grass")).staraptor, 34.5);
});

test("Classic lineups reject any set that can exhaust a location's regular pool", () => {
  const seenExcept = (...eligible) => new Set(pokemonCatalog.map(({ id }) => id).filter((id) => !eligible.includes(id)));
  const seen = seenExcept("gyarados", "tentacruel", "golduck", "seaking");
  const candidates = ["sootopolis-city", "vermilion-harbor", "lake-valor"];
  assert.equal(planClassicLocations({ candidates: candidates.slice(0, 2), seen, count: 2 }).length, 2);
  assert.equal(planClassicLocations({ candidates, seen, count: 3 }).length, 2);
  assert.equal(planClassicLocations({
    candidates: candidates.slice(0, 2), seen: seenExcept("gyarados", "golduck"), count: 2,
  }).length, 1);
  assert.deepEqual(planClassicLocations({
    candidates: ["power-plant"], seen: seenExcept("zapdos"), count: 1,
  }), []);
  assert.deepEqual(planClassicLocations({
    candidates: ["bell-tower", "burned-tower", "pokemon-tower"], seen: seenExcept("raticate", "gengar"), count: 2,
  }), ["burned-tower", "pokemon-tower"]);
});

test("classic encounters, six-member teams, and permanent losses survive rollover", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "nuzzle-classic-"));
  const filename = path.join(directory, "game.json");
  let now = new Date("2026-12-08T16:00:00Z");
  const store = new GameStore(filename, { classic: true, now: () => now });
  await store.initialize();
  store.identifyGuest("player");
  let state = await store.get("player");
  assert.equal(state.encounters.length, 12);
  assert.equal("money" in state || "inventory" in state, false);
  const date = state.date;
  await assert.rejects(store.revealEncounter("player", 1, date), /starter first/);
  state = await store.revealEncounter("player", 0, date);
  const groups = state.encounters[0].starterGroups;
  assert.deepEqual(groups.map(({ id, pokemon }) => [id, pokemon.length]), [["gen1", 3]]);
  assert.ok(groups[0].pokemon.every(({ shiny }) => shiny === false));
  await assert.rejects(store.claimClassicEncounter("player", 0, { date, starterGroupId: "gen5" }), /starter generation/);
  await assert.rejects(store.claimClassicEncounter("player", 0, { date, starterGroupId: "gen1", starterSpeciesId: "sceptile" }), /starter from this run/);
  state = await store.claimClassicEncounter("player", 0, { date, starterGroupId: "gen1", starterSpeciesId: "blastoise" });
  assert.equal(state.roster[0].speciesId, "blastoise");
  assert.equal(state.roster[0].metLocation, "Starter");
  await store.revealEncounter("player", 1, date);
  const twoRevealed = await store.revealEncounter("player", 2, date);
  assert.ok(twoRevealed.encounters.slice(1, 3).every(({ locations }) => locations.length === 1));
  assert.equal((await store.revealEncounter("player", 1, date)).encounters[1].locations[0].id, twoRevealed.encounters[1].locations[0].id);
  const catchFrom = async (slot, day = date) => {
    const revealed = await store.revealEncounter("player", slot, day);
    const { locations } = revealed.encounters[slot];
    assert.equal(locations.length, 1);
    const location = locations[0];
    const method = location.methods[0];
    assert.ok(method.spawns.every(({ shiny }) => shiny === false));
    assert.ok(Math.abs(method.spawns.reduce((sum, { chance }) => sum + chance, 0) - 100) < 1e-9);
    const choice = { date: day, locationId: location.id, methodId: method.id };
    const caught = await store.claimClassicEncounter("player", slot, choice);
    const mon = caught.encounters[slot].pokemon[0];
    assert.ok(method.spawns.some(({ speciesId }) => speciesId === mon.speciesId));
    assert.equal(mon.heldItemId, null);
    assert.equal(mon.metLocation, location.name);
    assert.equal(mon.metRegion, location.region);
    assert.equal(mon.metChance, method.spawns.find(({ speciesId }) => speciesId === mon.speciesId).chance);
    assert.deepEqual(mon.moves, classicEncounterBuild(mon.speciesId).moves);
    return caught;
  };
  for (let slot = 1; slot < 11; slot++) {
    state = await catchFrom(slot);
  }
  const party = state.roster.slice(0, 6).map(({ id }) => id);
  const bench = state.roster.slice(6).map(({ id }) => id);
  await store.setTeam("player", party.slice(0, 5));
  await assert.rejects(store.battleTeam("player", party.slice(0, 5), party[0]), /Finish today's encounters/);
  assert.equal((await store.setTeam("player", party)).battleUnlocked, false);
  await assert.rejects(store.battleTeam("player", party, party[0]), /Finish today's encounters/);
  state = await catchFrom(11);
  bench.push(state.roster.at(-1).id);
  assert.equal(state.battleUnlocked, true);
  assert.equal(new Set(state.roster.map(({ speciesId }) => speciesId)).size, 12);
  await assert.rejects(store.battleTeam("player", party.slice(0, 5), party[0]), /exactly six/);
  assert.equal((await store.battleTeam("player", party, party[2])).length, 6);
  const edited = await store.editClassicPokemon("player", party[0], { kind: "item", value: "eviolite" });
  assert.equal(edited.roster[0].heldItemId, "eviolite");
  assert.equal((await store.battleTeam("player", party, party[0]))[0].item, "Eviolite");
  await assert.rejects(store.editClassicPokemon("player", party[0], { kind: "move", value: "struggle", slot: 0 }), /can learn/);
  await assert.rejects(store.editClassicPokemon("player", party[0], { kind: "ability", value: "unknown" }), /unavailable/);

  now = new Date("2026-12-09T05:01:00Z");
  state = await store.settleBattle("player", "battle", { faintedPokemonIds: party, won: true });
  assert.deepEqual(state.roster.map(({ id }) => id), bench);
  assert.deepEqual(state.teamIds, []);
  assert.equal(state.encounters.length, 3);
  assert.equal(state.battleUnlocked, false);
  await assert.rejects(store.revealEncounter("player", 0, date), /day changed/);

  const restored = new GameStore(filename, { classic: true, now: () => now });
  await restored.initialize();
  assert.deepEqual(await restored.get("player"), state);
  const caught = new Set(store.data.runs.player.classicCaughtSpecies);
  const revealed = await restored.revealEncounter("player", 0, state.date);
  assert.ok(revealed.encounters[0].locations.every(({ methods }) =>
    methods.every(({ spawns }) => spawns.every(({ speciesId }) => !caught.has(speciesId)))));
  const run = store.data.runs.player;
  for (let i = run.roster.length; i < 23; i++) run.roster.push({ ...run.roster[0], id: `owned-${i}` });
  now = new Date("2026-12-10T16:00:00Z");
  state = await store.get("player");
  assert.equal(state.encounters.length, 3);
  state = await catchFrom(0, state.date);
  assert.equal(state.roster.length, 24);
  assert.equal(new Set(state.roster.map(({ id }) => id)).size, 24);
  const retried = await store.claimClassicEncounter("player", 0, { date: state.date });
  assert.deepEqual(retried.roster, state.roster);
  now = new Date("2026-12-11T16:00:00Z");
  state = await store.setTeam("player", state.roster.slice(0, 6).map(({ id }) => id));
  assert.equal(state.encounters.length, 3);
  assert.equal(state.battleUnlocked, false);
  const existing = state.roster.map(({ id }) => id);
  const full = await store.revealEncounter("player", 0, state.date);
  const [location] = full.encounters[0].locations;
  const choice = { date: full.date, locationId: location.id, methodId: location.methods[0].id };
  await assert.rejects(store.claimClassicEncounter("player", 0, { ...choice, methodId: "unknown" }), /no longer available/);
  assert.deepEqual((await store.get("player")).roster, full.roster);
  state = await store.claimClassicEncounter("player", 0, choice);
  assert.equal(state.roster.length, 25);
  assert.deepEqual(state.roster.slice(0, 24).map(({ id }) => id), existing);
  assert.equal(state.teamIds.length, 6);
  assert.deepEqual(await store.claimClassicEncounter("player", 0, choice), state);
  const pending = store.data.runs.player.daily.encounters[1];
  pending.revealed = true;
  pending.locationId = "sinjoh-ruins";
  const recovered = await store.get("player");
  assert.equal(recovered.encounters[1].revealed, true);
  assert.equal(recovered.encounters[1].locations.length, 1);
  assert.notEqual(recovered.encounters[1].locations[0].id, "sinjoh-ruins");
});

test("a short Classic team must finish its encounters and bring every remaining Pokémon", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "nuzzle-classic-short-team-"));
  let now = new Date("2026-12-09T16:00:00Z");
  const store = new GameStore(path.join(directory, "game.json"), { classic: true, now: () => now });
  await store.initialize();
  const { date } = await store.get("player");
  await store.revealEncounter("player", 0, date);
  await store.claimClassicEncounter("player", 0, { date, starterGroupId: "gen1", starterSpeciesId: "blastoise" });
  now = new Date("2026-12-10T16:00:00Z");
  const daily = await store.get("player");
  assert.equal(daily.encounters.length, 3);
  const starterId = daily.roster[0].id;
  await store.setTeam("player", [starterId]);
  await assert.rejects(store.battleTeam("player", [starterId], starterId), /Finish today's encounters/);
  let state = daily;
  for (let slot = 0; slot < daily.encounters.length; slot++) {
    const revealed = await store.revealEncounter("player", slot, daily.date);
    const [location] = revealed.encounters[slot].locations;
    state = await store.claimClassicEncounter("player", slot, {
      date: daily.date, locationId: location.id, methodId: location.methods[0].id,
    });
  }
  const party = state.roster.map(({ id }) => id);
  assert.equal(party.length, 4);
  assert.equal(state.battleTeamSize, party.length);
  assert.equal(state.battleUnlocked, false);
  await assert.rejects(store.battleTeam("player", [starterId], starterId), /Bring every Pokémon/);
  assert.equal((await store.setTeam("player", party)).battleUnlocked, true);
  assert.equal((await store.battleTeam("player", party, starterId)).length, 4);
  state = await store.settleBattle("player", "battle", { faintedPokemonIds: party.slice(1), won: true, battleDate: daily.date });
  assert.equal(state.roster.length, 1);
  assert.equal((await store.get("player")).encounters.length, 3);
});

test("existing Classic movesets replace retired Hidden Power and consolidate Unown's slots", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "nuzzle-hidden-power-"));
  const filename = path.join(directory, "game.json");
  const options = { classic: true, now: () => new Date("2026-12-14T16:00:00Z") };
  const store = new GameStore(filename, options);
  await store.initialize();
  const { date } = await store.get("player");
  await store.revealEncounter("player", 0, date);
  await store.claimClassicEncounter("player", 0, { date, starterGroupId: "gen1", starterSpeciesId: "blastoise" });
  const roster = store.data.runs.player.roster;
  roster[0].moves = ["Surf", "Ice Beam", "Flash Cannon", "Hidden Power Electric"];
  roster.push({ ...roster[0], id: "unown", speciesId: "unown", name: "Unown", moves: Array(4).fill("Hidden Power") });
  await store.save();

  const restored = new GameStore(filename, options);
  await restored.initialize();
  const { roster: updated } = await restored.get("player");
  assert.deepEqual(updated[0].moves.slice(0, 3), ["Surf", "Ice Beam", "Flash Cannon"]);
  assert.equal(updated[0].moves.length, 4);
  assert.ok(updated[0].moves.every((move) => !move.startsWith("Hidden Power")));
  assert.deepEqual(updated[1].moves, ["Hidden Power"]);
  assert.deepEqual(updated[1].moveIds, ["hiddenpower"]);
  assert.deepEqual(publicContent({ classic: true }).moves.filter(({ id }) => id === "hiddenpower").map(({ name, type }) => [name, type]),
    [["Hidden Power", "Normal"]]);
});

test("a classic loss wipes the run and resets location history the next day", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "nuzzle-classic-wipe-"));
  const filename = path.join(directory, "game.json");
  let now = new Date("2026-12-08T16:00:00Z");
  const store = new GameStore(filename, { classic: true, now: () => now });
  await store.initialize();
  const { date, runId } = await store.get("player");
  await store.revealEncounter("player", 0, date);
  const preview = (action, starterGroupId = "gen1") => store.classicStarterPreview("player", 0, { date, action, starterGroupId });
  await preview("open");
  await preview("back");
  await assert.rejects(preview("open", "gen2"), /unavailable/);
  for (let attempt = 2; attempt <= 7; attempt++) {
    await preview("open");
    const result = await preview("back");
    assert.equal(result.roster.length, Number(attempt === 7));
  }
  assert.equal((await store.get("player")).roster[0].speciesId, "pikachu");
  const reveals = [];
  for (let slot = 1; slot < 12; slot++) reveals.push((await store.revealEncounter("player", slot, date)).encounters[slot].locations[0].id);
  assert.equal(new Set(reveals).size, 11);
  assert.equal((await store.revealEncounter("player", 1, date)).encounters[1].locations[0].id, reveals[0]);
  now = new Date("2026-12-09T16:00:00Z");
  const dayTwo = await store.get("player");
  const next = await store.revealEncounter("player", 0, dayTwo.date);
  assert.ok(!reveals.includes(next.encounters[0].locations[0].id));
  const wiped = await store.settleBattle("player", "lost", { battleDate: dayTwo.date, won: false });
  assert.equal(wiped.runId, runId);
  assert.equal(wiped.wiped, true);
  assert.equal(wiped.roster.length, 0);
  assert.equal(wiped.encounters.length, 0);
  assert.equal((await store.get("player")).wiped, true);
  now = new Date("2026-12-10T05:00:00Z");
  const fresh = await store.get("player");
  assert.notEqual(fresh.runId, runId);
  assert.equal(fresh.wiped, false);
  assert.equal(fresh.encounters.length, 12);
  assert.equal(fresh.encounters[0].kind, "classic-starter");
  assert.deepEqual(store.data.runs.player.classicVisitedLocations, []);
  assert.deepEqual(await store.settleBattle("player", "lost", { battleDate: dayTwo.date, won: false }), fresh);
  for (let generation = 2; generation <= 5; generation++) {
    const starterGroupId = `gen${generation === 5 ? 1 : generation}`;
    const run = await store.get("player");
    const revealed = await store.revealEncounter("player", 0, run.date);
    assert.deepEqual(revealed.encounters[0].starterGroups.map(({ id }) => id), [starterGroupId]);
    await store.claimClassicEncounter("player", 0, { date: run.date, starterGroupId });
    await store.settleBattle("player", `lost-${generation}`, { battleDate: run.date });
    now = new Date(now.getTime() + 86_400_000);
  }
});

test("Mt. Moon rolls reproduce the FireRed 1F encounter weights", () => {
  const location = classicLocation("mt-moon");
  const counts = {};
  for (let roll = 0; roll < 100; roll++) {
    const id = rollClassicLocation(location.methods[0], roll);
    counts[id] = (counts[id] || 0) + 1;
  }
  assert.deepEqual(counts, { crobat: 69, golem: 25, parasect: 5, clefable: 1 });
  const methods = availableLocationMethods(location, new Set(["crobat", "parasect"]));
  assert.deepEqual(methods.map(({ label }) => label), ["1F", "B2F"]);
  assert.deepEqual(methods[0].spawns.map(({ speciesId, chance }) => [speciesId, Math.round(chance * 100) / 100]),
    [["golem", 96.15], ["clefable", 3.85]]);
});

test("classic encounters cover the four regions and have local artwork", async () => {
  const locations = classicLocationChoices({ shuffle: false }).map(classicLocation);
  assert.deepEqual(Object.fromEntries(Object.entries(Object.groupBy(locations.filter(({ region }) => region), ({ region }) => region))
    .map(([region, entries]) => [region, entries.length])), { Kanto: 82, Johto: 50, Hoenn: 63, Sinnoh: 65 });
  assert.deepEqual(locations.filter(({ region }) => !region).map(({ id }) => id), ["egg"]);
  assert.equal(classicLocation("route-1").game, "FireRed");
  assert.equal(classicLocation("route-48").game, "HeartGold");
  assert.equal(classicLocation("route-101").game, "Emerald");
  assert.equal(classicLocation("route-230").game, "Platinum");
  assert.ok(classicLocation("johto-safari-zone").methods.some(({ label }) => label.startsWith("Plains")));
  assert.ok(classicLocation("hoenn-safari-zone").methods.some(({ label }) => label.startsWith("North")));
  assert.ok(locations.every(({ methods }) => new Set(methods.map(({ id }) => id)).size === methods.length));
  assert.ok(classicLocation("sky-pillar").methods.length);
  assert.ok(!classicLocation("sky-pillar").methods.some(({ label }) => label.startsWith("Apex")));
  for (const id of ["embedded-tower", "sinjoh-ruins", "hall-of-origin"]) {
    assert.ok(!locations.some((location) => location.id === id));
  }
  const artwork = new Set(locations.flatMap(({ image, methods }) => [image, ...methods.map((method) => method.image).filter(Boolean)]));
  for (const image of artwork) {
    assert.match(image, /^\/assets\/encounter-maps\//);
    assert.ok((await stat(new URL(`../../frontend${image}`, import.meta.url))).size > 0, image);
  }
});

test("Classic Egg and Mossdeep gift encounters respect run duplicates", () => {
  const egg = classicLocation("egg");
  const [hatch] = availableLocationMethods(egg, new Set());
  assert.equal(hatch.spawns.length, 18);
  assert.ok(hatch.spawns.every(({ chance }) => Math.abs(chance - 100 / 18) < 1e-9));
  const alreadyCaught = new Set(hatch.spawns.slice(1).map(({ speciesId }) => speciesId));
  assert.equal(availableLocationMethods(egg, alreadyCaught)[0].spawns[0].chance, 100);
  alreadyCaught.add(hatch.spawns[0].speciesId);
  assert.deepEqual(availableLocationMethods(egg, alreadyCaught), []);
  const mossdeep = classicLocation("mossdeep-city");
  const methods = availableLocationMethods(mossdeep, new Set());
  assert.equal(methods.length, 5);
  const gift = methods.find(({ id }) => id === "steven-s-gift");
  assert.deepEqual(gift.spawns.map(({ speciesId, chance }) => [speciesId, chance]), [["metagross", 100]]);
  assert.equal(availableLocationMethods(mossdeep, new Set(["metagross"])).length, 4);
});

test("Scyther is available anywhere Scizor is, and Psychic defaults skip Dream Eater", () => {
  const scizorMethods = classicLocationChoices({ shuffle: false }).flatMap((id) => classicLocation(id).methods)
    .filter(({ spawns }) => spawns.some(({ speciesId }) => speciesId === "scizor"));
  assert.ok(scizorMethods.length);
  assert.ok(scizorMethods.every(({ spawns }) => spawns.some(({ speciesId }) => speciesId === "scyther")));
  assert.ok(pokemonById.has("scyther"));
  assert.ok(!classicEncounterBuild("alakazam").moves.includes("Dream Eater"));
});

test("fossil, prize, honey, and Rotom methods retain their distinct odds", () => {
  const odds = (id, label) => classicLocation(id).methods.find((method) => method.label === label).spawns;
  assert.deepEqual(odds("oreburgh-city", "Fossil revival"), [
    { speciesId: "rampardos", chance: 50 }, { speciesId: "bastiodon", chance: 50 },
  ]);
  assert.ok(odds("celadon-city", "Game Corner").every(({ chance }) => chance === 100 / 14));
  assert.equal(odds("celadon-city", "Mansion").length, 7);
  assert.deepEqual(odds("goldenrod-city", "Trade"), [{ speciesId: "machamp", chance: 100 }]);
  assert.ok(!odds("floaroma-meadow", "Honey tree").some(({ speciesId }) => speciesId === "snorlax"));
  assert.equal(odds("floaroma-meadow", "Honey tree (Munchlax)").find(({ speciesId }) => speciesId === "snorlax").chance, 100 / 91);
  const rotom = odds("old-chateau", "2F left room - Stationary");
  assert.equal(rotom.length, 6);
  assert.ok(rotom.every(({ speciesId, chance }) => speciesId.startsWith("rotom") && chance === 100 / 6));
});

test("Route 119 Feebas tiles reserve half for Milotic only when the rod has an eligible fallback", () => {
  const route = classicLocation("route-119");
  const goodRod = (caught) => availableLocationMethods(route, new Set(caught)).find(({ id }) => id === "feebas-tile-good-rod");
  assert.deepEqual(goodRod([]).spawns.map(({ speciesId, chance }) => [speciesId, chance]), [
    ["milotic", 50], ["gyarados", 30], ["sharpedo", 10], ["tentacruel", 10],
  ]);
  assert.deepEqual(goodRod(["gyarados", "sharpedo"]).spawns.map(({ chance }) => chance), [50, 50]);
  assert.equal(goodRod(["gyarados", "sharpedo", "tentacruel"]), undefined);
  assert.equal(goodRod(["milotic"]), undefined);
  assert.ok(availableLocationMethods(route, new Set(["milotic"])).some(({ id }) => id === "old-rod"));
});

test("Great Marsh daily grass bonuses share day/night odds and never affect water encounters", () => {
  const days = Array.from({ length: 14 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
  const bonuses = new Set();
  for (const date of days) {
    const { methods } = classicLocation("great-marsh", date);
    assert.deepEqual(methods, classicLocation("great-marsh", date).methods);
    const dayByArea = new Map();
    for (const { label, spawns } of methods) {
      assert.equal(spawns.reduce((sum, { chance }) => sum + chance, 0), 100);
      const bonus = spawns.find(({ speciesId }) => ["carnivine", "drapion"].includes(speciesId));
      if (bonus) {
        bonuses.add(bonus.speciesId);
        assert.equal(bonus.chance, 10);
      }
      if (label.endsWith(" (Day)")) dayByArea.set(label.replace(/ \(Day\)$/, ""), bonus);
      else if (label.endsWith(" (Night)")) assert.deepEqual(bonus, dayByArea.get(label.replace(/ \(Night\)$/, "")));
      else assert.equal(bonus, undefined);
    }
  }
  assert.deepEqual([...bonuses].sort(), ["carnivine", "drapion"]);
});

test("collection rankings count unlocked badges and distinct eligible species", () => {
  const collection = (userId, caught, shinyCatches = 0) => ({ userId, caught, shinyCatches, shinySpecies: ["gyarados"] });
  const collections = [
    collection("a", ["pikachu", "gyarados", "gyarados"], 5),
    collection("b", ["gyarados", "chikorita", "crobat"]),
    collection("c", ["crobat"]),
  ];
  const settled = { classic: true, itemsSettled: true, challengeDate: "2026-12-09", partyIds: [], result: { winner: "Player" } };
  const victories = [
    { ...settled, userId: "a", trainerName: "Brock" },
    { ...settled, userId: "a", trainerName: "Brock" },
    { ...settled, userId: "b", trainerName: "Misty", dailyAttemptReset: true },
    { ...settled, userId: "c", trainerName: "Brock" },
  ];
  const ranks = classicCollectionRanks(victories, collections, (id) => ({ username: id }), [{ id: "crobat" }, { id: "gyarados" }], {});
  assert.deepEqual(ranks.achievement.map(({ username, score, rank }) => [username, score, rank]), [["a", 3, 1], ["c", 1, 2]]);
  assert.deepEqual(ranks.pokedex.map(({ username, score, rank }) => [username, score, rank]), [["b", 2, 1], ["a", 1, 2], ["c", 1, 2]]);
});

test("the first wild encounter is randomized on a fresh run and an older save", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "nuzzle-classic-location-rolls-"));
  const store = new GameStore(path.join(directory, "game.json"), { classic: true });
  const firstWildLocations = new Set();
  for (let index = 0; index < 5; index++) {
    const player = `player-${index}`;
    const { date } = await store.get(player);
    await store.revealEncounter(player, 0, date);
    await store.claimClassicEncounter(player, 0, { date, starterGroupId: "gen1" });
    const slot = store.data.runs[player].daily.encounters[1];
    if (index) {
      delete slot.plannedLocationId;
      slot.locationIds = ["mt-moon"];
    }
    const plan = (await store.get(player)).encounters[1];
    assert.equal(plan.locationName, undefined);
    const planned = slot.plannedLocationId;
    const state = await store.revealEncounter(player, 1, date);
    assert.equal(state.encounters[1].locations[0].id, planned);
    firstWildLocations.add(state.encounters[1].locations[0].id);
  }
  assert.ok(firstWildLocations.size > 1);
});

async function fixture(now = new Date("2026-11-22T16:00:00Z")) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "nuzzle-game-"));
  const filename = path.join(directory, "game.json");
  const store = new GameStore(filename, { timeZone: "America/New_York", now: typeof now === "function" ? now : () => now });
  await store.initialize();
  return { filename, store };
}

test("the approvals snapshot resolves to canonical Pokémon, item, and complete TM catalogs", () => {
  assert.deepEqual(contentSummary(), { pokemon: 522, starters: 30, heldItems: 140, trainingItems: 24, tms: 687 });
  assert.equal(pokemonCatalog.every((pokemon) => pokemonById.has(pokemon.id)), true);
  assert.equal(itemCatalog.filter((item) => item.group === "TMs").length, 687);
  assert.ok(!itemCatalog.some(({ id }) => id.startsWith("tm-hiddenpower")));
  assert.equal(publicContent().items.length, 837);
  assert.equal(publicContent().items.some((item) => ["ev", "iv", "nature"].includes(item.effect)), false);
  assert.equal("natures" in publicContent(), false);
  assert.equal(publicContent().abilities, abilityCatalog);
  assert.equal(abilityCatalog.length > 200, true);
  assert.equal(abilityCatalog.every((ability) => ability.id && ability.name && ability.description), true);
  assert.equal(pokemonById.has("smeargle"), false);
  assert.equal(publicContent().startingMoney, 50000);
  assert.equal(itemCatalog.filter((item) => item.group === "Held Items").every((item) => item.purchaseLimit === 1), true);
  assert.equal(itemCatalog.filter((item) => item.group === "Held Items").every((item) => Number.isInteger(item.spriteNumber)), true);
  const formChangers = itemCatalog.filter((item) => ["form", "rotom"].includes(item.effect));
  assert.equal(formChangers.length, 8);
  assert.equal(formChangers.every((item) => item.consumable && item.purchaseLimit === null), true);
  assert.equal(itemCatalog.find((item) => item.id === "leftovers").price, 2500);
  assert.equal(itemCatalog.find((item) => item.id === "bottlecap").price, 900);
  assert.equal(itemCatalog.find((item) => item.id === "naturemint").price, 1500);
  assert.equal(itemCatalog.find((item) => item.id === "abilitycapsule").price, 2000);
  assert.equal(itemCatalog.find((item) => item.id === "abilitypatch").price, 3000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-thunderbolt").price, 1500);
  assert.equal(itemCatalog.find((item) => item.id === "tm-aerialace").price, 1100);
  assert.equal(itemCatalog.find((item) => item.id === "tm-thunder").price, 1650);
  assert.equal(itemCatalog.find((item) => item.id === "tm-recover").price, 2000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-reflect").price, 1350);
  assert.equal(itemCatalog.find((item) => item.id === "tm-thunderwave").price, 1000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-sleeppowder").price, 750);
  assert.equal(itemCatalog.find((item) => item.id === "tm-crunch").pp, 24);
  assert.equal(itemCatalog.filter((item) => item.group === "TMs").every((item) => Number.isInteger(item.pp) && item.pp > 0), true);
  assert.equal(itemCatalog.find((item) => item.id === "tm-growl").price, 24000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-splash").price, 100);
  assert.equal(itemCatalog.find((item) => item.id === "tm-aurasphere").price, 1400);
  assert.equal(itemCatalog.find((item) => item.id === "tm-aurorabeam").price, 1050);
  assert.equal(itemCatalog.find((item) => item.id === "tm-acidspray").price, 850);
  assert.equal(itemCatalog.find((item) => item.id === "tm-protect").price, 27500);
  assert.equal(itemCatalog.find((item) => item.id === "tm-detect").price, 27500);
  assert.equal(itemCatalog.find((item) => item.id === "tm-kingsshield").price, 32500);
  assert.equal(itemCatalog.find((item) => item.id === "tm-spikyshield").price, 32500);
  assert.equal(itemCatalog.find((item) => item.id === "tm-endure").price, 32500);
  assert.equal(itemCatalog.find((item) => item.id === "tm-substitute").price, 30000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-snarl").price, 24000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-charm").price, 30000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-partingshot").price, 30000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-moonblast").price, 1550);
  assert.equal(itemCatalog.find((item) => item.id === "tm-toxicspikes").price, 32500);
  assert.equal(itemCatalog.find((item) => item.id === "tm-suckerpunch").price, 1650);
  assert.equal(itemCatalog.find((item) => item.id === "tm-extremespeed").price, 1800);
  assert.equal(itemCatalog.find((item) => item.id === "tm-fierydance").price, 1800);
  assert.equal(itemCatalog.find((item) => item.id === "tm-drainpunch").price, 1700);
  assert.equal(itemCatalog.find((item) => item.id === "tm-dualchop").price, 1200);
  assert.equal(itemCatalog.find((item) => item.id === "tm-bulletseed").price, 1400);
  assert.equal(itemCatalog.find((item) => item.id === "tm-electroball").price, 1000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-raindance").price, 1200);
  assert.equal(itemCatalog.find((item) => item.id === "tm-synthesis").price, 1750);
  assert.equal(itemCatalog.find((item) => item.id === "tm-perishsong").price, 2000);
  assert.equal(itemCatalog.find((item) => item.id === "tm-populationbomb").price, 2400);
  assert.equal(itemCatalog.find((item) => item.id === "tm-aurawheel").price, 1800);
  assert.equal(itemCatalog.find((item) => item.id === "tm-focuspunch").price, 1800);
  assert.equal(itemCatalog.find((item) => item.id === "tm-lastresort").price, 1800);
  assert.equal(itemCatalog.find((item) => item.id === "tm-rapidspin").price, 1300);
  assert.equal(itemCatalog.find((item) => item.id === "tm-dreameater").price, 1100);
  assert.equal(itemCatalog.some((item) => ["tm-aeroblast", "tm-spore", "tm-swordsdance", "tm-batonpass", "tm-doubleteam", "tm-poweruppunch"].includes(item.id)), false);
  assert.equal(itemCatalog.filter((item) => item.group === "TMs").every((item) => item.price % 50 === 0), true);
});

test("encounter movesets guarantee damaging STAB and approved signature moves", () => {
  const noConventionalStab = new Set(["ditto", "pyukumuku", "unown", "wobbuffet"]);
  for (const pokemon of pokemonCatalog) {
    const moves = generateEncounterMoves(pokemon.id).map((name) => Dex.moves.get(name));
    if (pokemon.id === "unown") {
      assert.deepEqual(moves.map(({ id }) => id), ["hiddenpower"]);
      continue;
    }
    assert.equal(moves.length, 4, `${pokemon.name} should receive four moves`);
    assert.ok(moves.every(({ id }) => !id.startsWith("hiddenpower")));
    for (const type of pokemon.types) {
      if (noConventionalStab.has(pokemon.id)) continue;
      const hasStab = moves.some((move) => move.category !== "Status" && (move.type === type || (move.id === "revelationdance" && pokemon.id.startsWith("oricorio") && type !== "Flying")));
      assert.equal(hasStab, true, `${pokemon.name} should receive damaging ${type} STAB: ${moves.map((move) => move.name).join(", ")}`);
    }
    for (const signature of encounterSignatureMoves[pokemon.id] || []) {
      assert.equal(moves.some((move) => move.id === signature), true, `${pokemon.name} should receive ${Dex.moves.get(signature).name}`);
    }
    for (const move of moves.filter((candidate) => candidate.category !== "Status")) {
      assert.equal(move.accuracy === true || move.accuracy >= 70, true, `${pokemon.name} should not receive ${move.name} below the accuracy floor`);
    }
  }
  assert.equal(pokemonCatalog.some((pokemon) => pokemon.id === "smeargle"), false);
  assert.equal(encounterPokemon.some((pokemon) => pokemon.id === "shedinja"), false);
  assert.equal(encounterSignatureMoves.aegislash, undefined);
  assert.deepEqual(encounterSignatureMoves.palafin, ["jetpunch"]);
  assert.deepEqual(encounterSignatureMoves.wugtrio, ["tripledive"]);
  assert.deepEqual(encounterSignatureMoves.revavroom, ["spinout"]);
  assert.deepEqual(encounterSignatureMoves.veluza, ["filletaway"]);
});

test("every player receives the same twelve persisted daily trios with an approved starter trio first", async () => {
  const { filename, store } = await fixture();
  const before = await store.get("user-one");
  assert.equal(before.roster.length, 0);
  assert.equal(before.teamIds.length, 0);
  assert.equal(before.battleUnlocked, false);
  assert.equal(before.encounters.length, 12);
  assert.equal(before.encounters[0].kind, "starter");
  assert.equal(before.encounters[0].count, 3);
  assert.equal(before.encounters[0].pokemon, null);

  const revealed = await store.revealEncounter("user-one", 0);
  assert.equal(revealed.roster.length, 0);
  assert.equal(revealed.encounters[0].revealed, true);
  assert.equal(revealed.encounters[0].pokemon.length, 3);
  const revealedSpecies = revealed.encounters[0].pokemon.map((pokemon) => pokemon.speciesId);

  const otherPlayer = await store.revealEncounter("user-two", 0);
  assert.deepEqual(otherPlayer.encounters[0].pokemon, revealed.encounters[0].pokemon);
  assert.equal(otherPlayer.roster.length, 0);

  const restored = new GameStore(filename, { timeZone: "America/New_York", now: () => new Date("2026-11-22T16:00:00Z") });
  await restored.initialize();
  const restoredState = await restored.get("user-one");
  assert.equal(restoredState.encounters[0].revealed, true);
  assert.deepEqual(restoredState.encounters[0].pokemon.map((pokemon) => pokemon.speciesId), revealedSpecies);
  await assert.rejects(restored.revealEncounter("user-one", 1), /revealed encounter first/);

  const first = await restored.claimEncounter("user-one", 0, 1);
  assert.equal(first.roster.length, 1);
  assert.equal(first.teamIds.length, 0);
  assert.equal(first.battleUnlocked, false);
  assert.equal(revealedSpecies.includes(first.roster[0].speciesId), true);
  assert.equal(first.encounters[0].pokemon.length, 1);
  assert.equal(first.encounters[0].pokemon[0].id, first.roster[0].id);

  let after = first;
  for (let slot = 1; slot < 12; slot++) after = await restored.claimEncounter("user-one", slot);
  assert.equal(after.roster.length, 12);
  assert.equal(after.teamIds.length, 0);
  assert.equal(after.battleUnlocked, false);
  assert.equal(after.roster.filter((pokemon) => pokemonCatalog.find((entry) => entry.id === pokemon.speciesId)?.starterEligible).length, 1);
  assert.equal(new Set(after.roster.map((pokemon) => pokemon.encounterFamilyId)).size, 12);
  for (const pokemon of after.roster) {
    assert.equal("evs" in pokemon, false);
    assert.equal("ivs" in pokemon, false);
    assert.equal("nature" in pokemon, false);
    assert.equal(pokemon.ordinaryAbilities.includes(pokemon.ability), true);
    assert.equal(pokemon.moves.length >= 1 && pokemon.moves.length <= 4, true);
  }
  const selected = await restored.setTeam("user-one", after.roster.slice(0, 6).map((pokemon) => pokemon.id));
  assert.equal(selected.teamIds.length, 6);
  assert.equal(selected.battleUnlocked, true);
});

test("the November 22 rollout preserves existing November 21 preparation until midnight", async () => {
  let now = new Date("2026-11-21T16:00:00Z");
  const { store } = await fixture(() => now);
  let state = await store.claimEncounter("rollout-user", 0);
  state = await store.buy("rollout-user", "leftovers", 1);
  const existingRunId = state.runId;
  const existingPokemonId = state.roster[0].id;
  const existingMoney = state.money;
  assert.equal(state.sharedDailyBoxesActive, false);

  state = await store.get("rollout-user");
  assert.equal(state.runId, existingRunId);
  assert.equal(state.roster[0].id, existingPokemonId);
  assert.equal(state.money, existingMoney);

  now = new Date("2026-11-22T16:00:00Z");
  state = await store.revealEncounter("rollout-user", 0);
  assert.equal(state.sharedDailyBoxesActive, true);
  assert.notEqual(state.runId, existingRunId);
  assert.equal(state.roster.length, 0);
  assert.equal(state.money, 50000);
  assert.deepEqual(state.encounters[0].pokemon.map((pokemon) => pokemon.speciesId), ["venusaur", "charizard", "blastoise"]);
});

test("daily rollover clears every box and budget while advancing the starter rotation", async () => {
  let now = new Date("2026-11-22T16:00:00Z");
  const { store } = await fixture(() => now);
  let state = await store.revealEncounter("daily-user", 0);
  assert.deepEqual(state.encounters[0].pokemon.map((pokemon) => pokemon.speciesId), ["venusaur", "charizard", "blastoise"]);
  state = await store.claimEncounter("daily-user", 0, 1);
  state = await store.setTeam("daily-user", [state.roster[0].id]);
  state = await store.buy("daily-user", "leftovers", 1);
  assert.equal(state.money < 50000, true);
  const firstRunId = state.runId;

  now = new Date("2026-11-23T16:00:00Z");
  state = await store.revealEncounter("daily-user", 0);
  assert.notEqual(state.runId, firstRunId);
  assert.equal(state.money, 50000);
  assert.equal(state.roster.length, 0);
  assert.deepEqual(state.teamIds, []);
  assert.deepEqual(state.inventory, {});
  assert.deepEqual(state.encounters[0].pokemon.map((pokemon) => pokemon.speciesId), ["meganium", "typhlosion", "feraligatr"]);

  const remainingTrios = [
    ["sceptile", "blaziken", "swampert"],
    ["torterra", "infernape", "empoleon"],
    ["serperior", "emboar", "samurott"],
    ["chesnaught", "delphox", "greninja"],
    ["decidueye", "incineroar", "primarina"],
    ["rillaboom", "cinderace", "inteleon"],
    ["decidueyehisui", "typhlosionhisui", "samurotthisui"],
    ["meowscarada", "skeledirge", "quaquaval"],
    ["venusaur", "charizard", "blastoise"],
  ];
  for (const trio of remainingTrios) {
    now = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    state = await store.revealEncounter("daily-user", 0);
    assert.deepEqual(state.encounters[0].pokemon.map((pokemon) => pokemon.speciesId), trio);
  }
});

test("new daily boxes offer the same twelve choose-one-of-three encounters to every player", async () => {
  const { store } = await fixture(new Date("2026-11-27T16:00:00Z"));
  const alpha = await store.get("shared-alpha");
  const beta = await store.get("shared-beta");
  assert.equal(alpha.encounters.length, 12);
  assert.deepEqual(alpha.encounters, beta.encounters);
  assert.equal(alpha.encounters.every((encounter) => encounter.count === 3 && encounter.pokemon === null), true);

  const encounteredFamilies = new Set();
  for (const { slot } of alpha.encounters) {
    const revealedAlpha = await store.revealEncounter("shared-alpha", slot);
    const revealedBeta = await store.revealEncounter("shared-beta", slot);
    const choices = revealedAlpha.encounters[slot].pokemon;
    assert.equal(choices.length, 3);
    assert.deepEqual(choices, revealedBeta.encounters[slot].pokemon);
    for (const pokemon of choices) encounteredFamilies.add(pokemon.encounterFamilyId);
    const claimedAlpha = await store.claimEncounter("shared-alpha", slot, 1);
    const claimedBeta = await store.claimEncounter("shared-beta", slot, 2);
    assert.equal(claimedAlpha.roster.length, slot + 1);
    assert.equal(claimedAlpha.roster[slot].id, choices[1].id);
    assert.equal(claimedBeta.roster[slot].id, choices[2].id);
  }
  assert.equal(encounteredFamilies.size, 36);
});

test("a saved single-choice box upgrades for new and returning players without undoing claims", async () => {
  const date = new Date("2026-11-27T16:00:00Z");
  const { filename, store } = await fixture(date);
  const before = await store.claimEncounter("returning", 1);
  await store.revealEncounter("returning", 0);
  const shared = store.data.sharedDailyEncounters["2026-11-27"];
  for (const encounters of [shared.encounters, store.data.runs.returning.daily.encounters]) {
    for (const encounter of encounters) encounter.pokemon = encounter.pokemon.slice(0, 1);
  }
  await store.save();

  const restored = new GameStore(filename, { timeZone: "America/New_York", now: () => date });
  await restored.initialize();
  const newcomer = await restored.revealEncounter("newcomer", 0);
  assert.deepEqual(newcomer.encounters[0].pokemon.map(({ speciesId }) => speciesId), ["chesnaught", "delphox", "greninja"]);
  assert.equal(newcomer.encounters.every(({ count }) => count === 3), true);

  const returning = await restored.get("returning");
  assert.deepEqual(returning.encounters[0].pokemon, newcomer.encounters[0].pokemon);
  assert.equal(returning.encounters[1].claimed, true);
  assert.equal(returning.roster[0].id, before.roster[0].id);
  assert.equal(returning.encounters[2].count, 3);
  await assert.rejects(restored.revealEncounter("returning", 2), /revealed encounter first/);
});

test("developer reset clears personal choices without rerolling the shared daily encounters", async () => {
  const { store } = await fixture(new Date("2026-11-22T16:00:00Z"));
  const before = await store.revealEncounter("developer-reset-user", 0);
  const sharedTrio = before.encounters[0].pokemon;
  await store.claimEncounter("developer-reset-user", 0, 2);
  const reset = await store.resetForTesting("developer-reset-user");
  assert.equal(reset.roster.length, 0);
  assert.equal(reset.money, 50000);
  assert.equal(reset.encounters.length, 12);
  assert.equal(reset.encounters.every((encounter) => !encounter.revealed && !encounter.claimed), true);
  const revealedAgain = await store.revealEncounter("developer-reset-user", 0);
  assert.deepEqual(revealedAgain.encounters[0].pokemon, sharedTrio);
});

test("guest promotion preserves today's choices but all accounts reset on the next date", async () => {
  let now = new Date("2026-11-22T16:00:00Z");
  const { store } = await fixture(() => now);
  store.identifyGuest("converted-player");
  let state = await store.claimEncounter("converted-player", 0);
  const runId = state.runId;
  state = await store.promoteGuest("converted-player");
  assert.equal(state.runId, runId);
  assert.equal(state.roster.length, 1);
  now = new Date("2026-11-23T16:00:00Z");
  state = await store.get("converted-player");
  assert.notEqual(state.runId, runId);
  assert.equal(state.roster.length, 0);
});

test("held-item purchases, atomic training builds, and battle snapshots are server-authoritative", async () => {
  const { store } = await fixture();
  let state = await store.get("shop-user");
  for (let slot = 0; slot < 12; slot++) state = await store.claimEncounter("shop-user", slot);
  state = await store.setTeam("shop-user", state.roster.slice(0, 6).map((pokemon) => pokemon.id));
  state = await store.buy("shop-user", "leftovers", 1);
  const ownedLeftovers = state.inventory.leftovers;
  await assert.rejects(store.buy("shop-user", "leftovers", 1), /once per run/i);
  const [firstHolder, secondHolder, wrongSource] = state.roster.filter((pokemon) => !pokemon.heldItemId);
  state = await store.equip("shop-user", firstHolder.id, "leftovers");
  assert.equal(state.roster.find((pokemon) => pokemon.id === firstHolder.id).heldItemId, "leftovers");
  await assert.rejects(store.equip("shop-user", secondHolder.id, "leftovers"), /no unequipped/i);
  await assert.rejects(store.equip("shop-user", secondHolder.id, "leftovers", wrongSource.id), /no longer holding/i);
  state = await store.equip("shop-user", secondHolder.id, "leftovers", firstHolder.id);
  assert.equal(state.roster.find((pokemon) => pokemon.id === firstHolder.id).heldItemId, null);
  assert.equal(state.inventory.leftovers, ownedLeftovers, "transferring an item must not change how many are owned");
  assert.equal(state.roster.find((pokemon) => pokemon.id === secondHolder.id).heldItemId, "leftovers");
  await assert.rejects(store.equip("shop-user", firstHolder.id, "leftovers", firstHolder.id), /no longer holding/i);
  state = await store.unequip("shop-user", secondHolder.id);
  assert.equal(state.roster.find((pokemon) => pokemon.id === secondHolder.id).heldItemId, null);
  await assert.rejects(store.unequip("shop-user", firstHolder.id), /not holding/i);
  const target = state.roster[0];
  await assert.rejects(store.buy("shop-user", "hpup", 5), /directly from the PC/i);

  const tm = itemCatalog.find((item) => item.group === "TMs" && target.learnableMoveIds.includes(item.moveId) && !target.moves.some((move) => move.toLowerCase().replace(/[^a-z0-9]+/g, "") === item.moveId));
  assert.ok(tm, "the generated Pokémon should have at least one teachable TM");
  const previousMove = target.moves[0];
  const build = {
    speciesId: target.speciesId,
    ivs: { hp: 0 },
    evs: { hp: 252 },
    nature: "Adamant",
    ability: target.ability,
    moves: [tm.move, ...target.moves.slice(1)],
  };
  const quote = await store.quoteTrainingBuild("shop-user", target.id, build);
  assert.equal(quote.total, tm.price);
  assert.equal("ivs" in quote.build, false);
  assert.equal("evs" in quote.build, false);
  assert.equal("nature" in quote.build, false);
  const moneyBeforeTraining = state.money;
  await assert.rejects(store.applyTrainingBuild("shop-user", target.id, build, quote.total - 1, "wrong-price"), /price changed/i);
  const applied = await store.applyTrainingBuild("shop-user", target.id, build, quote.total, "training-one");
  state = applied.state;
  assert.equal(state.money, moneyBeforeTraining - quote.total);
  assert.equal("evs" in state.roster.find((pokemon) => pokemon.id === target.id), false);
  assert.equal(state.roster.find((pokemon) => pokemon.id === target.id).moves[0], tm.move);
  assert.notEqual(previousMove, tm.move);
  const retried = await store.applyTrainingBuild("shop-user", target.id, build, quote.total, "training-one");
  assert.equal(retried.applied, false);
  assert.equal(retried.state.money, state.money);

  const trained = state.roster.find((pokemon) => pokemon.id === target.id);
  const ignoredStatBuild = { ...trained, ivs: { hp: 0 }, evs: { hp: 252 }, nature: "Adamant" };
  const ignoredStatQuote = await store.quoteTrainingBuild("shop-user", target.id, ignoredStatBuild);
  assert.equal(ignoredStatQuote.changed, false);
  assert.equal(ignoredStatQuote.total, 0);
  await assert.rejects(store.applyTrainingBuild("shop-user", target.id, ignoredStatBuild, 0, "ignored-stats"), /at least one training change/i);

  const team = await store.battleTeam("shop-user", state.teamIds, state.teamIds[2]);
  assert.equal(team[0].species, pokemonById.get(state.teamIds[2]).showdownName);
  assert.deepEqual(team[0].ivs, { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 });
  assert.deepEqual(team[0].evs, { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 });
  assert.equal(team[0].nature, "Serious");
});

test("legacy training and TM inventory is refunded once", async () => {
  const { store } = await fixture();
  await store.get("migration-user");
  const run = store.data.runs["migration-user"];
  run.directTrainingVersion = 0;
  run.inventory.hpup = 12;
  run.inventory["tm-thunderbolt"] = 2;
  const before = run.money;
  const state = await store.get("migration-user");
  assert.equal(state.money, before + 12 * 10 + 2 * 1500);
  assert.equal(state.inventory.hpup, undefined);
  assert.equal(state.inventory["tm-thunderbolt"], undefined);
  const again = await store.get("migration-user");
  assert.equal(again.money, state.money);
});

test("legacy player stats are removed and balances below ₽50,000 are restored once", async () => {
  const { filename, store } = await fixture();
  let state = await store.claimEncounter("stats-migration-user", 0);
  const run = store.data.runs["stats-migration-user"];
  run.simplifiedPlayerStatsVersion = 0;
  run.money = 1234;
  run.roster[0].ivs = { hp: 1, atk: 2, def: 3, spa: 4, spd: 5, spe: 6 };
  run.roster[0].evs = { hp: 252, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  run.roster[0].nature = "Adamant";
  run.daily.encounters[1].pokemon[0].ivs = { hp: 0 };
  run.daily.encounters[1].pokemon[0].evs = { hp: 252 };
  run.daily.encounters[1].pokemon[0].nature = "Modest";
  await store.save();

  const restored = new GameStore(filename, { timeZone: "America/New_York", now: () => new Date("2026-10-20T16:00:00Z") });
  await restored.initialize();
  state = await restored.get("stats-migration-user");
  assert.equal(state.money, 50000);
  assert.equal([state.roster[0], restored.data.runs["stats-migration-user"].daily.encounters[1].pokemon[0]].every((pokemon) => !("ivs" in pokemon) && !("evs" in pokemon) && !("nature" in pokemon)), true);
  restored.data.runs["stats-migration-user"].money = 42000;
  state = await restored.get("stats-migration-user");
  assert.equal(state.money, 42000, "ordinary spending after the one-time migration must not trigger another top-up");
});

test("stolen battle items persist once and equip only to an empty-handed owner", async () => {
  const { store } = await fixture();
  let state = await store.claimEncounter("item-thief", 0);
  const pokemon = state.roster[0];
  state = await store.applyBattleItemAcquisitions("item-thief", "battle-one", [{ pokemonId: pokemon.id, itemId: "leftovers" }]);
  assert.equal(state.inventory.leftovers, 1);
  assert.equal(state.roster.find((candidate) => candidate.id === pokemon.id).heldItemId, "leftovers");
  state = await store.applyBattleItemAcquisitions("item-thief", "battle-one", [{ pokemonId: pokemon.id, itemId: "leftovers" }]);
  assert.equal(state.inventory.leftovers, 1);
  state = await store.applyBattleItemAcquisitions("item-thief", "battle-two", [{ pokemonId: pokemon.id, itemId: "choiceband" }]);
  assert.equal(state.inventory.choiceband, undefined);
  assert.equal(state.roster.find((candidate) => candidate.id === pokemon.id).heldItemId, "leftovers");
});

test("battle settlement records completion without changing the daily preparation state", async () => {
  const { store } = await fixture();
  let state = await store.claimEncounter("faint-user", 0);
  state = await store.claimEncounter("faint-user", 1);
  const [fainted, survivor] = state.roster;
  state = await store.setTeam("faint-user", [fainted.id, survivor.id]);
  state = await store.buy("faint-user", "leftovers", 1);
  state = await store.equip("faint-user", fainted.id, "leftovers");

  const moneyBeforeVictory = state.money;
  state = await store.settleBattle("faint-user", "partial-loss", { faintedPokemonIds: [fainted.id], won: true });
  assert.deepEqual(state.roster.map((pokemon) => pokemon.id), [fainted.id, survivor.id]);
  assert.deepEqual(state.teamIds, [fainted.id, survivor.id]);
  assert.equal(state.inventory.leftovers, 1);
  assert.equal(state.money, moneyBeforeVictory);

  const repeated = await store.settleBattle("faint-user", "partial-loss", { faintedPokemonIds: [survivor.id], won: true });
  assert.deepEqual(repeated.roster.map((pokemon) => pokemon.id), [fainted.id, survivor.id]);
  assert.equal(repeated.money, state.money, "a retried settlement must not change the daily budget");
});
