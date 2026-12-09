import assert from "node:assert/strict";
import { test } from "node:test";
import { BattleService } from "../battle-service.js";
import { generateBoard, nuzzleBattleTeam, nuzzleCatalog, nuzzleLearnset, refreshPikaCloneTile } from "../nuzzle-board.js";
import { boardLines, matchLine, matchingLines } from "../../frontend/nuzzle-lines.js";
import { classicPokemonMatchups, pokemonMatchups } from "../pokemon-set-view.js";

test("line matching reassigns overlapping picks and requires six distinct Pokémon", () => {
  const candidates = Array.from({ length: 36 }, () => []);
  candidates.splice(0, 6, ["a", "b"], ["a"], ["c"], ["d"], ["e"], ["f"]);
  const party = ["a", "b", "c", "d", "e", "f"];
  assert.deepEqual(matchingLines(candidates, party), [{
    name: "Row 1",
    assignment: { 0: "b", 1: "a", 2: "c", 3: "d", 4: "e", 5: "f" },
  }]);
  assert.deepEqual(matchingLines(candidates, ["a", "a", "c", "d", "e", "f"]), []);
});

test("each daily line can be solved with six different species", () => {
  const catalog = nuzzleCatalog();
  const familyById = new Map(catalog.map(({ id, family }) => [id, family]));
  const board = generateBoard("2026-12-07");
  assert.equal(board.cells.length, 36);
  assert.deepEqual(board, generateBoard(board.id));
  const families = board.cells.map(({ candidates }) => [...new Set(candidates.map((id) => familyById.get(id)))]);
  assert.ok(families.every((ids) => !ids.includes(undefined)));
  for (const line of boardLines) {
    const assignment = matchLine(line.cells, families);
    assert.ok(assignment, line.name);
    const party = Object.entries(assignment).map(([cell, family]) =>
      board.cells[cell].candidates.find((id) => familyById.get(id) === family));
    const lead = party.at(-1);
    const moves = Object.fromEntries(party.map((id) => [id, [nuzzleLearnset(id)[0].id]]));
    const build = nuzzleBattleTeam(board, party, lead, moves);
    assert.equal(build.playerTeam[0].species, catalog.find(({ id }) => id === lead).name);
    assert.ok(build.nuzzleLines.some(({ name }) => name === line.name));
  }
});

test("an existing Pika clone tile keeps its position and includes the added species", () => {
  const board = { id: "2026-12-07", cells: [
    { label: "Fire type", candidates: ["charmander"] },
    { label: "Pika clone", candidates: ["marill", "plusle", "minun"] },
  ] };
  const updated = refreshPikaCloneTile(board);
  assert.equal(updated.id, board.id);
  assert.equal(updated.cells[0], board.cells[0]);
  assert.equal(updated.cells[1].label, "Pika clone");
  for (const id of ["pichu", "pikachu", "raichu", "raichualola", "mimikyu", "makuhita", "marill", "plusle", "minun"]) {
    assert.ok(updated.cells[1].candidates.includes(id), id);
  }
  assert.equal(refreshPikaCloneTile(updated), updated);
});

test("potential abilities and learnable moves count regardless of the selected build", () => {
  const party = ["wailord", "venusaur", "charizard", "pikachu", "eevee", "snorlax"];
  const cells = Array.from({ length: 36 }, () => ({ candidates: [] }));
  cells.splice(0, 6, ...party.map((id) => ({ candidates: [id] })));
  cells[0].label = "Pressure";
  cells[0].requiredAbilities = { wailord: ["pressure"] }; // Compatibility with saved boards from before this rule.
  cells[2].label = "Learns Earthquake";
  assert.ok(nuzzleCatalog().find(({ id }) => id === "wailord").abilityOptions.some(({ id }) => id === "pressure"));
  const moves = Object.fromEntries(party.map((id) => [id, [nuzzleLearnset(id)[0].id]]));
  moves.charizard = ["flamethrower"];
  const build = (ability, item) => nuzzleBattleTeam({ cells }, party, "wailord", moves, { wailord: { ability, item } });
  const result = build("waterveil", "leftovers");
  assert.equal(result.nuzzleLines[0].name, "Row 1");
  assert.equal(result.playerTeam[0].ability, "Water Veil");
  assert.equal(result.playerTeam[0].item, "Leftovers");
  assert.throws(() => build("wonderguard", ""), /allowed ability/);
  assert.throws(() => build("waterveil", "ghostmemory"), /allowed held item/);
});

test("player picks allow only the named Legendary and Mythical exceptions", () => {
  const ids = new Set(nuzzleCatalog().map(({ id }) => id));
  for (const id of [
    "mimikyutotem", "raticatealolatotem", "articunogalar", "zapdosgalar", "moltresgalar", "shayminsky",
    "mewtwo", "ogerpon", "meltan", "nihilego", "kartana", "xurkitree", "shedinja",
    "ragingbolt", "walkingwake", "gougingfire",
  ]) {
    assert.ok(!ids.has(id), id);
  }
  for (const id of [
    "mimikyu", "raticatealola", "dragonite", "ironbundle",
    "articuno", "zapdos", "moltres", "mew", "celebi", "jirachi", "uxie", "mesprit", "azelf",
    "phione", "manaphy", "shaymin", "victini", "meloetta", "diancie", "typenull", "silvally",
  ]) {
    assert.ok(ids.has(id), id);
  }
});

test("the player move pool applies blanket and species-specific restrictions", () => {
  const banned = new Set([
    "stockpile", "swordsdance", "nastyplot", "dragondance", "quiverdance", "shellsmash", "filletaway",
    "bulkup", "calmmind", "irondefense", "acidarmor", "barrier", "amnesia", "cosmicpower",
  ]);
  for (const { id, name, types } of nuzzleCatalog()) {
    for (const move of nuzzleLearnset(id)) {
      assert.ok(!banned.has(move.id), `${name}: ${move.name}`);
      if (move.id === "curse") assert.ok(types.includes("Ghost"), name);
    }
  }
  const canLearn = (id, moveId) => nuzzleLearnset(id).some(({ id: move }) => move === moveId);
  assert.ok(!canLearn("manaphy", "tailglow"));
  assert.ok(canLearn("volbeat", "tailglow"));
  assert.ok(!canLearn("snorlax", "curse"));
  assert.ok(canLearn("gengar", "curse"));
});

test("default moves stay legal and favor accurate STAB and damaging coverage", () => {
  const catalog = nuzzleCatalog();
  for (const { defaultMoves, moveIds, name } of catalog) {
    assert.ok(defaultMoves.length >= 1 && defaultMoves.length <= 4, name);
    assert.equal(new Set(defaultMoves).size, defaultMoves.length, name);
    assert.ok(defaultMoves.every((move) => moveIds.includes(move)), name);
  }
  const { defaultMoves } = catalog.find(({ id }) => id === "charizard");
  const learnset = nuzzleLearnset("charizard");
  const selected = defaultMoves.map((id) => learnset.find((move) => move.id === id));
  assert.deepEqual(selected.slice(0, 2).map(({ type }) => type), ["Fire", "Flying"]);
  assert.ok(selected.slice(2).every(({ type, category }) => !["Fire", "Flying"].includes(type) && category !== "Status"));
  assert.ok(selected.every(({ accuracy }) => accuracy === true || accuracy >= 90));
  assert.deepEqual(catalog.find(({ id }) => id === "ditto").defaultMoves, ["transform"]);
});

test("opponent matchups use dual typing for defense and non-STAB attacks for coverage", () => {
  assert.deepEqual(pokemonMatchups({
    types: ["Steel", "Ground"], moves: ["Earthquake", "Heavy Slam", "Rock Slide", "Stealth Rock", "Thunder Wave"],
  }), {
    weakTo: ["Fighting", "Fire", "Ground", "Water"],
    strongAgainst: ["Electric", "Fairy", "Fire", "Ice", "Poison", "Rock", "Steel"],
    coverage: ["Bug", "Fire", "Flying", "Ice"],
  });
});

test("a qualifying Showdown win records every line and enters the leaderboard", async () => {
  const service = new BattleService({ save: async () => {} });
  const partyIds = ["blastoise", "venusaur", "charizard", "pikachu", "eevee", "snorlax"];
  const board = { cells: Array.from({ length: 36 }, (_, i) => ({ label: `Clue ${i + 1}`, candidates: partyIds })) };
  const leadId = "blastoise";
  const moves = {
    blastoise: ["surf"], venusaur: ["gigadrain"], charizard: ["flamethrower"],
    pikachu: ["thunderbolt"], eevee: ["quickattack"], snorlax: ["bodyslam"],
  };
  assert.throws(() => nuzzleBattleTeam(board, partyIds, leadId, {}), /Choose one to four/);
  assert.throws(() => nuzzleBattleTeam(board, partyIds, leadId, { ...moves, blastoise: ["surf", "surf"] }), /Choose one to four/);
  assert.throws(() => nuzzleBattleTeam(board, partyIds, leadId, { ...moves, blastoise: ["amnesia"] }), /Choose one to four/);
  assert.throws(() => nuzzleBattleTeam(board, partyIds, leadId, { ...moves, blastoise: ["spore"] }), /Choose one to four/);
  const started = await service.create({
    partyIds, leadId, ...nuzzleBattleTeam(board, partyIds, leadId, moves),
    challengeDate: "2026-12-07",
    opponentTeam: [{ species: "Magikarp", level: 1, ability: "Swift Swim", moves: ["Splash"] }],
  }, "player");
  assert.deepEqual(started.moves.map(({ name }) => name), ["Surf"]);
  assert.equal(started.nuzzleBoard, undefined);
  const [move] = started.moves;
  const ended = await service.get(started.id, "player").choose({ type: "move", slot: move.slot }, started.rqid);
  assert.equal(ended.winner, "Player");
  assert.equal(ended.nuzzleLines.length, 14);
  assert.deepEqual(ended.nuzzleBoard, board.cells.map(({ label }) => label));
  const [entry] = service.nuzzleLeaderboard("2026-12-07", () => ({ username: "Player" }));
  assert.equal(entry.streak, 1);
  assert.equal(entry.lines.length, 14);
  assert.equal(entry.won, true);
  assert.equal(entry.battleId, started.id);
  assert.deepEqual(entry.team.map(({ id }) => id), partyIds);
  const publicResult = service.nuzzleLeaderboardResult(started.id, "2026-12-07", () => ({ username: "Player" }));
  assert.deepEqual(publicResult.player.team, entry.team);
  assert.deepEqual(publicResult.nuzzleBoard, ended.nuzzleBoard);
  assert.deepEqual(publicResult.nuzzleLines, ended.nuzzleLines);
  assert.equal(service.nuzzleLeaderboardResult(started.id, "2026-12-08", () => ({ username: "Player" })), null);
  assert.deepEqual(Object.keys(publicResult.player.team[0]).sort(), ["id", "name", "shiny", "spriteId"]);
});

test("equal streaks share ranks and sort by today's completion time", () => {
  const service = new BattleService({});
  const record = (userId, date, time, lines = [{ name: "Row 1" }], winner = "Player") => ({ record: {
    userId, challengeDate: date, completedAt: `${date}T${time}:00Z`, itemsSettled: true,
    result: { winner }, nuzzleLines: lines,
  } });
  const date = "2026-12-07";
  service.battles = new Map([
    record("later", date, "18:00"),
    record("earlier", date, "15:00"),
    record("streak", date, "19:00"),
    record("streak", "2026-12-06", "19:00"),
    record("no line", date, "12:00", []),
    record("lost", date, "13:00", [{ name: "Row 1" }], "Brock"),
  ].map((battle, index) => [index, battle]));
  assert.deepEqual(service.nuzzleLeaderboard(date, (username) => ({ username })).map(({ username, rank, streak, won }) => [username, rank, streak, won]), [
    ["streak", 1, 2, true], ["earlier", 2, 1, true], ["later", 2, 1, true], ["no line", 4, 0, true], ["lost", 4, 0, false],
  ]);
  assert.deepEqual(service.nuzzleLeaderboardResult(5, date, (username) => ({ username })).nuzzleLines, []);
});

test("classic matchups report 4x weaknesses, resistances, and the source of immunities", () => {
  const flygon = classicPokemonMatchups({ types: ["Ground", "Dragon"], ability: "Levitate", moves: ["Fire Punch"] });
  assert.deepEqual(flygon.weakTo.find(({ type }) => type === "Ice"), { type: "Ice", multiplier: 4 });
  assert.deepEqual(flygon.immuneTo, [{ type: "Electric" }, { type: "Ground", source: "Levitate" }]);
  assert.ok(flygon.resists.includes("Fire"));
  assert.ok(flygon.coverage.includes("Steel"));

  const balloon = classicPokemonMatchups({ types: ["Electric"], ability: "Static", item: "Air Balloon", moves: [] });
  assert.deepEqual(balloon.immuneTo, [{ type: "Ground", source: "Air Balloon" }]);
  assert.deepEqual(balloon.weakTo, []);
});
