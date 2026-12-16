import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { accuracySwitchChance, acquisitionFromProtocol, BattleController, BattleService, eventEntry, faintedPlayerIds, leaderboardStanding, playerTeamIds, recoveryMoveChoice, shuffledTeamOrder, trainerReplacementChoice } from "../battle-service.js";
import { BattleStore } from "../battle-store.js";
import { buildBrockTeam, buildPlayerTeam, PLAYER_IDS } from "../teams.js";

const defaultParty = ["flareon", "raichu", "vaporeon", "gengar", "venusaur", "pidgeot"];

async function serviceFixture() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "nuzzle-battles-"));
  const service = new BattleService(new BattleStore(directory));
  await service.initialize();
  return { directory, service };
}

test("all PC Pokémon build with the agreed IV and EV spread", () => {
  for (const id of PLAYER_IDS) {
    const [set] = buildPlayerTeam([id], id);
    assert.equal(set.level, 100);
    assert.deepEqual(Object.values(set.ivs), [15, 15, 15, 15, 15, 15]);
    assert.deepEqual(Object.values(set.evs), [85, 85, 85, 85, 85, 85]);
    assert.equal(set.moves.length, 4);
  }
});

test("Brock has six itemless Pokémon with four moves each", () => {
  const team = buildBrockTeam();
  assert.deepEqual(team.map((set) => set.species), ["Steelix", "Golem", "Rhyperior", "Aerodactyl", "Sudowoodo", "Magcargo"]);
  for (const set of team) {
    assert.equal(set.item, "");
    assert.equal(set.moves.length, 4);
    assert.deepEqual(Object.values(set.ivs), [15, 15, 15, 15, 15, 15]);
    assert.deepEqual(Object.values(set.evs), [85, 85, 85, 85, 85, 85]);
  }
});

test("Unown's Hidden Power is Normal in the request and in the battle engine", async () => {
  const { service } = await serviceFixture();
  const state = await service.create({
    classic: true, partyIds: ["unown"], leadId: "unown",
    playerTeam: [{ species: "Unown", moves: ["Hidden Power Ice", "Hidden Power"], hpType: "Dark" }],
    opponentTeam: [{ species: "Gengar", moves: ["Splash"] }],
  });
  assert.deepEqual(state.moves.map(({ name, type, category, power, accuracy }) => ({ name, type, category, power, accuracy })), [
    { name: "Hidden Power", type: "Normal", category: "Special", power: 60, accuracy: 100 },
  ]);
  const battle = service.get(state.id);
  const after = await battle.choose({ type: "move", slot: 1 }, state.rqid);
  assert.ok(after.log.some(({ text }) => /doesn.t affect.*Gengar/i.test(text)));
});

test("item-transfer protocol only records acquisitions by initially itemless player Pokémon", () => {
  const record = {
    partyIds: ["scizor", "delphox"],
    leadId: "delphox",
    playerTeam: [
      { name: "Delphox", species: "Delphox", item: "" },
      { name: "Scizor", species: "Scizor", item: "Leftovers" },
    ],
  };
  assert.deepEqual(
    acquisitionFromProtocol("|-item|p1a: Delphox|Choice Specs|[from] ability: Magician|[of] p2a: Alakazam", record),
    { pokemonId: "delphox", itemId: "choicespecs", source: "ability: magician" }
  );
  assert.deepEqual(
    acquisitionFromProtocol("|-item|p1a: Delphox|Sticky Barb|[from] move: Trick", record),
    { pokemonId: "delphox", itemId: "stickybarb", source: "move: trick" }
  );
  assert.equal(acquisitionFromProtocol("|-item|p1a: Scizor|Choice Band|[from] move: Trick", record), null);
  assert.equal(acquisitionFromProtocol("|-item|p1a: Delphox|Sitrus Berry|[from] ability: Frisk", record), null);
});

test("the battle log identifies delayed attacks when they are set and when they land", () => {
  const context = { logTurn: 11, health: new Map(), record: {} };
  assert.deepEqual(eventEntry("|-start|p2a: Kadabra|move: Future Sight", context), {
    turn: 11,
    side: "system",
    category: "delayed",
    text: "Kadabra set up Future Sight.",
  });
  assert.deepEqual(eventEntry("|-end|p1a: Great Tusk|move: Future Sight", context), {
    turn: 11,
    side: "system",
    category: "delayed",
    text: "Future Sight struck Great Tusk!",
  });
  assert.deepEqual(eventEntry("|-end|p2a: Manectric|move: Doom Desire", context), {
    turn: 11,
    side: "system",
    category: "delayed",
    text: "Doom Desire struck Manectric!",
  });
});

test("the battle log announces substitute creation and fading", () => {
  const context = { logTurn: 3, health: new Map(), record: {} };
  assert.deepEqual(eventEntry("|-start|p1a: Gengar|Substitute", context), {
    turn: 3,
    side: "player",
    category: "substitute",
    text: "Gengar made a substitute!",
    animation: { kind: "substitute", name: "Gengar", active: true },
  });
  assert.deepEqual(eventEntry("|-end|p1a: Gengar|Substitute", context), {
    turn: 3,
    side: "player",
    category: "substitute",
    text: "Gengar's substitute faded!",
    animation: { kind: "substitute", name: "Gengar", active: false },
  });
});

test("two-turn attacks show a wind-up only when the simulator actually charges", () => {
  const context = { logTurn: 1, health: new Map(), record: {} };
  for (const [move, charge] of [["Fly", "airborne"], ["Bounce", "airborne"], ["Dig", "burrowed"], ["Dive", "burrowed"], ["Phantom Force", "vanish"], ["Shadow Force", "vanish"]]) {
    const use = `|move|p1a: User|${move}`;
    const prepare = `|-prepare|p1a: User|${move}`;
    assert.equal(eventEntry(`${use}||[still]`, context).animation, undefined);
    assert.deepEqual(eventEntry(prepare, context).animation, { kind: "charge", name: "User", charge });
    assert.equal(eventEntry(`${use}|p2a: Target|[from] lockedmove`, context).animation.endsCharge, true);
    assert.equal(eventEntry(`${use}|p2a: Target`, context).animation.kind, "move");
    assert.equal(eventEntry(prepare, context), null);
  }
});

test("locked moves expose the current PP and only spend it on the first turn", async () => {
  const { service } = await serviceFixture();
  const initial = await service.create({
    partyIds: ["mew"],
    leadId: "mew",
    playerTeam: [{ species: "Mew", moves: ["Protect", "Dig"] }],
    opponentTeam: [{ species: "Pidgeot", moves: ["Splash"] }],
  });
  const battle = service.get(initial.id);
  const charged = await battle.choose({ type: "move", slot: 2 }, initial.rqid);
  assert.equal(charged.player.active.charge, "burrowed");
  assert.equal(charged.moves[0].pp, initial.moves[1].pp - 1);
  assert.equal(charged.moves[0].maxPp, initial.moves[1].maxPp);
  const finished = await battle.choose({ type: "move", slot: 1 }, charged.rqid);
  assert.equal(finished.player.active.charge, null);
  assert.equal(finished.moves[1].pp, charged.moves[0].pp);
});

test("Protect becomes visible when the simulator establishes protection", () => {
  const context = { logTurn: 3, health: new Map(), record: {} };
  const entry = eventEntry("|-singleturn|p2a: Raichu|Protect", context);
  assert.equal(entry.side, "opponent");
  assert.deepEqual(entry.animation, { kind: "field", scope: "side", effect: "protect", active: true });
  assert.equal(eventEntry("|-singleturn|p2a: Raichu|Roost", context), null);
});

test("moves aimed at a fainted slot retain their animation without gaining a target", () => {
  const context = { logTurn: 4, health: new Map(), record: {} };
  assert.deepEqual(eventEntry("|move|p1a: Shuckle|Tackle|p2: Gourgeist|[notarget]", context), {
    turn: 4,
    side: "player",
    category: "move",
    text: "Shuckle used Tackle!",
    animation: {
      kind: "move",
      name: "Shuckle",
      moveId: "tackle",
      type: "Normal",
      category: "Physical",
      noTarget: true,
    },
  });
  assert.deepEqual(eventEntry("|-fail|p1a: Shuckle", context), {
    turn: 4,
    side: "system",
    category: "fail",
    text: "But there was no target!",
  });
});

test("battle slots map back to roster IDs after the selected lead is reordered", () => {
  const legacyRecord = {
    partyIds: ["arcanine", "raichu", "vaporeon"],
    leadId: "vaporeon",
  };
  assert.deepEqual(playerTeamIds(legacyRecord), ["vaporeon", "arcanine", "raichu"]);
  assert.deepEqual(
    faintedPlayerIds(
      {
        ...legacyRecord,
        playerTeam: [
          { name: "Vaporeon", species: "Vaporeon" },
          { name: "Arcanine", species: "Arcanine" },
          { name: "Raichu", species: "Raichu" },
        ],
      },
      [
        { name: "Raichu", set: { species: "Raichu" }, fainted: false },
        { name: "Arcanine", set: { species: "Arcanine" }, fainted: true },
        { name: "Vaporeon", set: { species: "Vaporeon" }, fainted: false },
      ]
    ),
    ["arcanine"]
  );

  const currentRecord = {
    ...legacyRecord,
    playerTeamIds: ["vaporeon", "arcanine", "raichu"],
    playerTeam: [
      { name: "Vaporeon", species: "Vaporeon" },
      { name: "Arcanine", species: "Arcanine" },
      { name: "Raichu", species: "Raichu" },
    ],
  };
  assert.deepEqual(faintedPlayerIds(currentRecord, [
    { name: "Raichu", set: { species: "Raichu" }, fainted: true },
    { name: "Vaporeon", set: { species: "Vaporeon" }, fainted: true },
    { name: "Arcanine", set: { species: "Arcanine" }, fainted: false },
  ]), ["raichu", "vaporeon"]);
});

test("trainer team order and faint replacements use eligible random selections", () => {
  assert.deepEqual(shuffledTeamOrder(4, () => 0), [2, 3, 4, 1]);
  assert.equal(trainerReplacementChoice([
    { active: true, condition: "100/100" },
    { active: false, condition: "0 fnt" },
    { active: false, condition: "80/100" },
    { active: false, condition: "40/100" },
  ], (choices) => choices.at(-1)), "switch 4");
});

test("Showdown advances a real turn and rejects stale choices", async () => {
  const { service } = await serviceFixture();
  const initial = await service.create({ partyIds: defaultParty, leadId: "vaporeon" });
  const battle = service.get(initial.id);
  const order = battle.record.opponentTeamOrder;
  assert.equal(initial.player.active.id, "vaporeon");
  assert.deepEqual([...order].sort((left, right) => left - right), [1, 2, 3, 4, 5, 6]);
  assert.equal(initial.opponent.active.name, battle.record.opponentTeam[order[0] - 1].species);
  assert.equal(initial.moves.length, 4);
  assert.equal(initial.rqid, 1);

  const next = await service.get(initial.id).choose({ type: "move", slot: 4 }, initial.rqid);
  assert.ok(next.turn >= 2);
  assert.equal(next.moves[3].pp, initial.moves[3].pp - 1);
  assert.equal(next.rqid, 2);
  assert.match(next.events.join(" "), /used Wish/);
  assert.ok(next.log.some((entry) => entry.side === "opponent" && ["move", "switch"].includes(entry.category)), "Brock's action was missing from the completed turn response.");
  assert.deepEqual(next.log.map((entry) => entry.id), [...next.log.map((entry) => entry.id)].sort((left, right) => left - right));
  await assert.rejects(
    service.get(initial.id).choose({ type: "move", slot: 1 }, initial.rqid),
    /earlier turn/
  );
});

test("battle state exposes substitutes, screens, hazards, and weather for visual feedback", async () => {
  const { service } = await serviceFixture();
  let state = await service.create({
    partyIds: ["mew"],
    leadId: "mew",
    playerTeam: [{ name: "Mew", species: "Mew", level: 100, moves: ["Substitute", "Reflect", "Stealth Rock", "Rain Dance"] }],
    opponentTeam: [{ name: "Magikarp", species: "Magikarp", level: 1, moves: ["Splash"] }],
    trainerName: "Tester",
  });
  for (const slot of [1, 2, 3, 4]) state = await service.get(state.id).choose({ type: "move", slot }, state.rqid);
  assert.equal(state.player.active.substitute, true);
  assert.equal(state.effects.weather, "raindance");
  assert.ok(state.effects.player.reflect);
  assert.ok(state.effects.opponent.stealthrock);
  assert.ok(state.log.some((entry) => entry.text === "Mew made a substitute!"));
  assert.deepEqual(state.log.findLast((entry) => entry.category === "field-counters").counters, [
    { id: "raindance", side: null, turns: 4, text: "Rain (4 turns)" },
    { id: "reflect", side: "player", turns: 2, text: "Reflect (2 turns)" },
  ]);
});

test("completed turns log field timers and warn which side a delayed move will hit", async () => {
  const { service } = await serviceFixture();
  let state = await service.create({
    partyIds: ["mew"],
    leadId: "mew",
    playerTeam: [{ species: "Mew", moves: ["Sunny Day", "Future Sight", "Splash"] }],
    opponentTeam: [{ species: "Wobbuffet", moves: ["Future Sight"] }],
  });
  const battle = service.get(state.id);
  for (const slot of [1, 2, 3, 3]) state = await battle.choose({ type: "move", slot }, state.rqid);
  const summaries = state.log.filter((entry) => entry.category === "field-counters");
  assert.deepEqual(summaries.map(({ turn }) => turn), [1, 2, 3, 4]);
  for (const summary of summaries) {
    assert.equal(state.log.find((entry) => entry.id === summary.id + 1).text, `Turn ${summary.turn + 1}`);
  }
  assert.ok(summaries[1].counters.some(({ text }) => text === "Future Sight (hitting YOU next turn!)"));
  assert.ok(summaries[2].counters.some(({ text }) => text === "Future Sight (hitting OPPONENT next turn!)"));
  assert.equal(summaries[3].counters[0].text, "Sun (ending next turn!)");
});

test("Classic battle reference identifies exactly which opponent slot fainted", async () => {
  const { service } = await serviceFixture();
  const initial = await service.create({
    partyIds: ["mew"],
    leadId: "mew",
    playerTeam: [{ species: "Mew", level: 100, moves: ["Psychic"] }],
    opponentTeam: [
      { name: "First Magikarp", species: "Magikarp", level: 1, moves: ["Splash"] },
      { name: "Second Magikarp", species: "Magikarp", level: 1, moves: ["Splash"] },
    ],
    classic: true,
  });
  const faintedIndex = initial.opponent.active.startingName === "First Magikarp" ? 0 : 1;
  const after = await service.get(initial.id).choose({ type: "move", slot: 1 }, initial.rqid);
  assert.deepEqual(after.reference.opponent.map(({ fainted }) => fainted), [faintedIndex === 0, faintedIndex === 1]);
});

test("a slower move animates into an empty slot after Explosion without dealing damage", async (t) => {
  const { service } = await serviceFixture();
  t.mock.method(BattleController.prototype, "legalSwitchSlots", () => []);
  const playerTeam = [{
    name: "Shuckle",
    species: "Shuckle",
    ability: "Sturdy",
    level: 100,
    moves: ["Tackle"],
    evs: { hp: 252, def: 252 },
  }];
  const opponentTeam = [1, 2].map((number) => ({
    name: `Gourgeist ${number}`,
    species: "Gourgeist-Super",
    ability: "Frisk",
    level: 100,
    moves: ["Explosion"],
    nature: "Jolly",
    evs: { atk: 252, spe: 252 },
  }));
  const initial = await service.create({
    partyIds: ["shuckle"],
    leadId: "shuckle",
    playerTeam,
    opponentTeam,
    trainerName: "Tester",
  });
  const next = await service.get(initial.id).choose({ type: "move", slot: 1 }, initial.rqid);
  const turn = next.log.filter((entry) => entry.turn === 1);
  const explosionIndex = turn.findIndex((entry) => entry.animation?.moveId === "explosion");
  const faintIndex = turn.findIndex((entry) => entry.animation?.kind === "faint" && entry.side === "opponent");
  const tackleIndex = turn.findIndex((entry) => entry.animation?.moveId === "tackle");
  const replacementIndex = turn.findIndex((entry) => entry.animation?.kind === "switch" && entry.side === "opponent");
  assert.ok([explosionIndex, faintIndex, tackleIndex, replacementIndex].every((index) => index >= 0));
  assert.ok(explosionIndex < faintIndex && faintIndex < tackleIndex && tackleIndex < replacementIndex);
  assert.equal(turn[tackleIndex].animation.noTarget, true);
  assert.equal(turn[tackleIndex + 1].text, "But there was no target!");
  assert.equal(turn.slice(tackleIndex + 1, replacementIndex).some((entry) => entry.animation?.kind === "damage"), false);
});

test("a player can switch to any configured party member", async () => {
  const { service } = await serviceFixture();
  const initial = await service.create({
    partyIds: ["flareon", "arcanine", "lapras", "alakazam", "machamp", "exeggutor"],
    leadId: "flareon",
  });
  const next = await service.get(initial.id).choose({ type: "switch", slot: 6 }, initial.rqid);
  assert.equal(next.player.active.id, "exeggutor");
  assert.ok(next.turn >= 2);
});

test("a daily trainer and team are snapshotted into the battle", async () => {
  const { service } = await serviceFixture();
  const opponentTeam = [{ name: "Starmie", species: "Starmie", ability: "Natural Cure", level: 100, moves: ["Surf"], shiny: true }];
  const state = await service.create({
    partyIds: ["vaporeon"],
    leadId: "vaporeon",
    opponentTeam,
    trainerName: "Misty",
    trainerSpriteId: "misty",
    challengeDate: "2026-10-23",
    challengeNumber: 9,
  });
  assert.equal(state.opponent.name, "Misty");
  assert.equal(state.opponent.spriteId, "misty");
  assert.equal(state.opponent.active.id, "starmie");
  assert.equal(state.opponent.active.shiny, true);
  assert.equal(state.opponent.team[0].shiny, true);
  assert.equal(state.challengeDate, "2026-10-23");
  assert.equal(state.challengeNumber, 9);
});

test("battle-only Digimon use their custom mechanics and sprite identities", async () => {
  const { service } = await serviceFixture();
  const state = await service.create({
    partyIds: ["vaporeon"],
    leadId: "vaporeon",
    opponentTeam: [{
      name: "Greymon",
      species: "Greymon",
      ability: "Strong Jaw",
      item: "Choice Band",
      nature: "Adamant",
      level: 100,
      evs: { hp: 4, atk: 252, spe: 252 },
      moves: ["Fire Fang", "Dragon Claw", "Crunch", "Megahorn"],
    }],
    trainerName: "Tai",
    trainerSpriteId: "tai",
  });
  const greymon = service.get(state.id).stream.battle.p2.pokemon[0];
  assert.equal(state.opponent.name, "Tai");
  assert.equal(state.opponent.spriteId, "tai");
  assert.equal(state.opponent.active.id, "greymon");
  assert.equal(state.opponent.active.spriteId, "digimon/greymon");
  assert.deepEqual(greymon.getTypes(), ["Fire", "Dragon"]);
  assert.deepEqual(greymon.species.baseStats, { hp: 90, atk: 115, def: 90, spa: 100, spd: 69, spe: 70 });
  assert.equal(greymon.species.weightkg, 450);
  assert.equal(greymon.getAbility().name, "Strong Jaw");
  assert.equal(greymon.getItem().name, "Choice Band");
});

test("Zero to Hero exposes Palafin's transformed stats and sprite after switching out", async () => {
  const { service } = await serviceFixture();
  const playerTeam = [
    { name: "Palafin", species: "Palafin", ability: "Zero to Hero", level: 100, moves: ["Splash"] },
    { name: "Blissey", species: "Blissey", ability: "Natural Cure", level: 100, moves: ["Splash"] },
  ];
  const initial = await service.create({ partyIds: ["palafin", "blissey"], leadId: "palafin", playerTeam });
  const battle = service.get(initial.id);
  const zeroAttack = battle.stream.battle.p1.active[0].storedStats.atk;

  const benched = await battle.choose({ type: "switch", slot: 2 }, initial.rqid);
  const heroSlot = benched.player.team.find((pokemon) => pokemon.id === "palafinhero")?.slot;
  assert.ok(heroSlot, "Palafin-Hero should be available to switch back in.");
  const hero = await battle.choose({ type: "switch", slot: heroSlot }, benched.rqid);
  const heroAttack = battle.stream.battle.p1.active[0].storedStats.atk;

  assert.equal(hero.player.active.id, "palafinhero");
  assert.equal(hero.player.active.name, "Palafin-Hero");
  assert.equal(hero.player.active.spriteId, "palafin-hero");
  assert.ok(heroAttack > zeroAttack, `Hero Form attack (${heroAttack}) should exceed Zero Form attack (${zeroAttack}).`);
});

test("a saved battle replays to the same decision point", async () => {
  const { directory, service } = await serviceFixture();
  const initial = await service.create({ partyIds: defaultParty, leadId: "vaporeon" });
  const afterMove = await service.get(initial.id).choose({ type: "move", slot: 1 }, initial.rqid);

  const restoredService = new BattleService(new BattleStore(directory));
  await restoredService.initialize();
  const restored = restoredService.get(initial.id).state();
  assert.equal(restored.turn, afterMove.turn);
  assert.equal(restored.rqid, afterMove.rqid);
  assert.deepEqual(restored.player.team.map((pokemon) => pokemon.hp), afterMove.player.team.map((pokemon) => pokemon.hp));
  assert.deepEqual(restored.opponent.team.map((pokemon) => pokemon.percent), afterMove.opponent.team.map((pokemon) => pokemon.percent));
  assert.equal(restored.opponent.active.id, afterMove.opponent.active.id);
  assert.deepEqual(restoredService.get(initial.id).record.opponentTeamOrder, service.get(initial.id).record.opponentTeamOrder);
});

test("a saved battle belongs only to the account that created it", async () => {
  const { service } = await serviceFixture();
  const initial = await service.create({ partyIds: defaultParty, leadId: "vaporeon" }, "user-one");
  assert.equal(service.get(initial.id, "user-one").state().id, initial.id);
  assert.throws(() => service.get(initial.id, "user-two"), /not found/i);
});

test("daily attempts are limited to one and a reset survives restart", async () => {
  const { directory, service } = await serviceFixture();
  const challenge = { partyIds: defaultParty, leadId: "vaporeon", challengeDate: "2026-10-23", challengeNumber: 2 };
  const initial = await service.create(challenge, "daily-player");
  assert.equal(service.hasDailyAttempt("daily-player", "2026-10-23"), true);
  assert.equal(service.dailyBattle("daily-player", "2026-10-23")?.record.challengeNumber, 2);
  await assert.rejects(
    service.create(challenge, "daily-player"),
    (error) => error.statusCode === 409 && /already used/i.test(error.message)
  );
  await service.resetDailyAttempt("daily-player", "2026-10-23");
  assert.equal(service.hasDailyAttempt("daily-player", "2026-10-23"), false);
  assert.equal(service.dailyBattle("daily-player", "2026-10-23"), null);
  await assert.rejects(service.get(initial.id).choose({ type: "move", slot: 1 }, initial.rqid), /has been reset/i);
  await assert.rejects(service.get(initial.id).forfeit(), /has been reset/i);

  const restoredService = new BattleService(new BattleStore(directory));
  await restoredService.initialize();
  assert.equal(restoredService.hasDailyAttempt("daily-player", "2026-10-23"), false);
  await restoredService.create(challenge, "daily-player");
  await assert.rejects(restoredService.create(challenge, "daily-player"), /already used/i);
  await restoredService.create({ ...challenge, challengeDate: "2026-10-24", challengeNumber: 3 }, "daily-player");
});

test("a one-time forfeit rollback permits a replay and forgives the date only when no replay exists", async () => {
  const { service } = await serviceFixture();
  const challenge = { partyIds: defaultParty, leadId: "gengar", challengeDate: "2026-11-14", challengeNumber: 19 };
  const initial = await service.create(challenge, "rollback-player");
  await service.get(initial.id).forfeit();

  assert.equal(await service.grantForfeitRollback("rollback-player", "2026-11-14", "rollback-gift"), initial.id);
  assert.equal(service.hasDailyAttempt("rollback-player", "2026-11-14"), false);
  assert.equal(service.dailyBattle("rollback-player", "2026-11-14"), null);
  assert.equal(service.dailyOutcome("rollback-player", "2026-11-14"), "win");
  assert.equal(service.winningStreak("rollback-player", "2026-11-14"), 1);

  service.battles.set("tomorrow-win", {
    record: {
      id: "tomorrow-win",
      userId: "rollback-player",
      challengeDate: "2026-11-15",
      createdAt: "2026-11-15T13:00:00.000Z",
      completedAt: "2026-11-15T13:05:00.000Z",
    },
    state: () => ({ ended: true, winner: "Player", player: { team: [] } }),
  });
  const identity = () => ({ username: "Rollback Player", streakStartDate: "2026-10-27", isGuest: false });
  assert.equal(service.winningStreak("rollback-player", "2026-11-15"), 2);
  assert.equal(service.combinedLeaderboard("2026-11-15", identity)[0].streak, 2);
  assert.equal(service.streakLeaderboard("2026-11-15", identity)[0].streak, 2);

  const replay = await service.create(challenge, "rollback-player");
  assert.equal(service.dailyOutcome("rollback-player", "2026-11-14"), "incomplete");
  await service.get(replay.id).forfeit();
  assert.equal(service.dailyOutcome("rollback-player", "2026-11-14"), "loss");
  assert.equal(service.winningStreak("rollback-player", "2026-11-14"), 0);
  assert.equal(service.winningStreak("rollback-player", "2026-11-15"), 1);
});

test("forfeit produces a Brock win", async () => {
  const { service } = await serviceFixture();
  const initial = await service.create({ partyIds: defaultParty, leadId: "gengar" });
  const result = await service.get(initial.id).forfeit();
  assert.equal(result.ended, true);
  assert.equal(result.winner, "Brock");
  assert.equal(result.forfeited, true);
  assert.deepEqual(new Set(service.get(initial.id).record.result.faintedPokemonIds), new Set(defaultParty));
  assert.equal(service.get(initial.id).record.result.playerWiped, true);
});

test("trainer AI prefers a guaranteed KO over a status move", async () => {
  const { service } = await serviceFixture();
  const state = await service.create({
    partyIds: ["magikarp"],
    leadId: "magikarp",
    playerTeam: [{ name: "Magikarp", species: "Magikarp", level: 1, moves: ["Splash"] }],
    opponentTeam: [{ name: "Mewtwo", species: "Mewtwo", level: 100, moves: ["Calm Mind", "Psychic"] }],
  });
  assert.equal(service.get(state.id).record.choices.p2[0], "move 2");
});

test("trainer AI uses its first useful status move before ordinary damage", async () => {
  const { service } = await serviceFixture();
  const state = await service.create({
    partyIds: ["blissey"],
    leadId: "blissey",
    playerTeam: [{ name: "Blissey", species: "Blissey", level: 100, moves: ["Splash"] }],
    opponentTeam: [{ name: "Shuckle", species: "Shuckle", level: 100, moves: ["Toxic", "Tackle"] }],
  });
  assert.equal(service.get(state.id).record.choices.p2[0], "move 1");
});

test("trainer AI prefers materially higher ordinary damage", async () => {
  const { service } = await serviceFixture();
  const state = await service.create({
    partyIds: ["blissey"],
    leadId: "blissey",
    playerTeam: [{ name: "Blissey", species: "Blissey", level: 100, moves: ["Splash"] }],
    opponentTeam: [{ name: "Snorlax", species: "Snorlax", level: 100, moves: ["Tackle", "Body Slam"] }],
  });
  assert.equal(service.get(state.id).record.choices.p2[0], "move 2");
});

test("lowered-accuracy misses escalate switching and the AI prefers an available sure hit", async () => {
  assert.deepEqual([0, 1, 2, 3].map(accuracySwitchChance), [0, 50, 100, 100]);
  const { service } = await serviceFixture();
  const state = await service.create({
    partyIds: ["blissey"],
    leadId: "blissey",
    playerTeam: [{ name: "Blissey", species: "Blissey", level: 100, moves: ["Mud-Slap"] }],
    opponentTeam: [{ name: "Mew", species: "Mew", level: 100, moves: ["Body Slam", "Shock Wave"] }],
  });
  const battle = service.get(state.id);
  const source = battle.stream.battle.p2.active[0];
  const request = { active: [{ moves: [{ id: "bodyslam" }, { id: "shockwave" }] }], side: { pokemon: [{ active: true }] } };
  battle.trackBattleResult("|move|p2a: Mew|Body Slam|p1a: Blissey");
  battle.trackBattleResult("|-miss|p2a: Mew|p1a: Blissey");
  assert.equal(battle.accuracyMisses, 0);
  source.boosts.accuracy = -1;
  for (let misses = 1; misses <= 2; misses++) {
    battle.trackBattleResult("|move|p2a: Mew|Body Slam|p1a: Blissey");
    battle.trackBattleResult("|-miss|p2a: Mew|p1a: Blissey");
    assert.equal(battle.accuracyMisses, misses);
  }
  request.side.pokemon.push({ active: false, condition: "100/100" });
  battle.bestSwitchSlot = () => 2;
  assert.equal(battle.chooseBrockAction(request), "move 2");
  request.active[0].moves[1].disabled = true;
  assert.equal(battle.chooseBrockAction(request), "switch 2");
  request.active[0].trapped = true;
  assert.equal(battle.chooseBrockAction(request), "move 1");
  battle.trackBattleResult("|switch|p2a: Mew|Mew|100/100");
  assert.equal(battle.accuracyMisses, 0);
});

test("trainer AI uses effective Fake Out on entry but not on the next turn", async () => {
  const { service } = await serviceFixture();
  let state = await service.create({
    partyIds: ["blissey"],
    leadId: "blissey",
    playerTeam: [{ name: "Blissey", species: "Blissey", level: 100, moves: ["Splash"] }],
    opponentTeam: [{ name: "Persian", species: "Persian", level: 100, moves: ["Fake Out", "Body Slam"] }],
  });
  const battle = service.get(state.id);
  assert.equal(battle.record.choices.p2[0], "move 1");
  state = await battle.choose({ type: "move", slot: 1 }, state.rqid);
  assert.equal(battle.record.choices.p2[1], "move 2");
});

test("Fake Out tier ignores an unobserved player ability", async () => {
  const { service } = await serviceFixture();
  let state = await service.create({
    partyIds: ["dragonite"],
    leadId: "dragonite",
    playerTeam: [{ name: "Dragonite", species: "Dragonite", ability: "Inner Focus", level: 100, moves: ["Splash"] }],
    opponentTeam: [{ name: "Persian", species: "Persian", level: 100, moves: ["Fake Out", "Body Slam"] }],
  });
  const battle = service.get(state.id);
  assert.equal(battle.record.choices.p2[0], "move 1");
  state = await battle.choose({ type: "move", slot: 1 }, state.rqid);
  assert.equal(battle.record.choices.p2[1], "move 2");
});

test("knowledge rules infer Choice Scarf only from otherwise impossible move order", async () => {
  const { service } = await serviceFixture();
  let state = await service.create({
    partyIds: ["heracross"],
    leadId: "heracross",
    playerTeam: [{ name: "Heracross", species: "Heracross", item: "Choice Scarf", level: 100, moves: ["Splash"] }],
    opponentTeam: [{ name: "Mew", species: "Mew", level: 100, moves: ["Splash"] }],
  });
  const battle = service.get(state.id);
  state = await battle.choose({ type: "move", slot: 1 }, state.rqid);
  assert.equal(Object.values(battle.record.aiState.knownPlayerItems).includes("choicescarf"), true);
});

test("priority defense answers a faster possible KO", async () => {
  const { service } = await serviceFixture();
  const state = await service.create({
    partyIds: ["deoxys"],
    leadId: "deoxys",
    playerTeam: [{ name: "Deoxys", species: "Deoxys-Speed", level: 100, moves: ["Psychic"] }],
    opponentTeam: [{ name: "Rattata", species: "Rattata", level: 1, moves: ["Quick Attack", "Splash"] }],
  });
  assert.equal(service.get(state.id).record.choices.p2[0], "move 1");
});

test("setup tier includes defensive setup", async () => {
  const { service } = await serviceFixture();
  const state = await service.create({
    partyIds: ["blissey"],
    leadId: "blissey",
    playerTeam: [{ name: "Blissey", species: "Blissey", level: 100, moves: ["Splash"] }],
    opponentTeam: [{ name: "Shuckle", species: "Shuckle", level: 100, moves: ["Iron Defense", "Tackle"] }],
  });
  assert.equal(service.get(state.id).record.choices.p2[0], "move 1");
});

test("charge moves are a last resort when they cannot resolve in one turn", async () => {
  const { service } = await serviceFixture();
  const state = await service.create({
    partyIds: ["blissey"],
    leadId: "blissey",
    playerTeam: [{ name: "Blissey", species: "Blissey", level: 100, moves: ["Splash"] }],
    opponentTeam: [{ name: "Venusaur", species: "Venusaur", level: 100, moves: ["Solar Beam", "Sludge Bomb"] }],
  });
  assert.equal(service.get(state.id).record.choices.p2[0], "move 2");
});

test("Protect tier stalls passive damage but never on consecutive turns", async () => {
  const { service } = await serviceFixture();
  let state = await service.create({
    partyIds: ["blissey"],
    leadId: "blissey",
    playerTeam: [{ name: "Blissey", species: "Blissey", level: 100, moves: ["Splash"] }],
    opponentTeam: [{ name: "Toxapex", species: "Toxapex", level: 100, moves: ["Toxic", "Protect", "Tackle"] }],
  });
  const battle = service.get(state.id);
  assert.equal(battle.record.choices.p2[0], "move 1");
  state = await battle.choose({ type: "move", slot: 1 }, state.rqid);
  assert.equal(battle.record.choices.p2[1], "move 2");
  state = await battle.choose({ type: "move", slot: 1 }, state.rqid);
  assert.equal(battle.record.choices.p2[2], "move 3");
});

test("fast pivot escapes a slower player's possible KO", async () => {
  const { service } = await serviceFixture();
  const state = await service.create({
    partyIds: ["rhyperior"],
    leadId: "rhyperior",
    playerTeam: [{ name: "Rhyperior", species: "Rhyperior", level: 100, moves: ["Stone Edge"] }],
    opponentTeam: [
      { name: "Ninjask", species: "Ninjask", level: 100, moves: ["U-turn", "Tackle"] },
      { name: "Crobat", species: "Crobat", level: 100, moves: ["U-turn", "Tackle"] },
    ],
  });
  assert.equal(service.get(state.id).record.choices.p2[0], "move 1");
});

test("trainer recovery uses one 50 percent roll only at half HP or below", () => {
  const recover = { slot: 2, move: { id: "recover" } };
  assert.equal(recoveryMoveChoice([recover], { hp: 51, maxhp: 100 }, () => {
    throw new Error("Recovery rolled above half HP.");
  }), null);
  assert.equal(recoveryMoveChoice([recover], { hp: 50, maxhp: 100 }, () => 1), null);
  const rolls = [0, 0];
  assert.equal(recoveryMoveChoice([recover], { hp: 50, maxhp: 100 }, () => rolls.shift()), recover);
  assert.equal(recoveryMoveChoice([recover], { hp: 20, maxhp: 100 }, () => 0), recover);
});

test("Toxic Spikes KOs remain credited to a setter that is no longer active", () => {
  const controller = new BattleController({
    playerTeam: [{ name: "Roserade", species: "Roserade" }, { name: "Chansey", species: "Chansey" }],
    opponentTeam: [{ name: "Magikarp", species: "Magikarp" }, { name: "Blissey", species: "Blissey" }],
    trainerName: "Trainer",
  }, async () => {});
  controller.trackBattleResult("|switch|p1a: Roserade|Roserade, L100|261/261");
  controller.trackBattleResult("|switch|p2a: Magikarp|Magikarp, L100|181/181");
  controller.trackBattleResult("|move|p1a: Roserade|Toxic Spikes|p2: Trainer");
  controller.trackBattleResult("|-sidestart|p2: Trainer|move: Toxic Spikes");
  controller.trackBattleResult("|move|p1a: Roserade|Toxic Spikes|p2: Trainer");
  controller.trackBattleResult("|-sidestart|p2: Trainer|move: Toxic Spikes");
  controller.trackBattleResult("|-damage|p1a: Roserade|0 fnt|[from] recoil");
  controller.trackBattleResult("|faint|p1a: Roserade");
  controller.trackBattleResult("|switch|p1a: Chansey|Chansey, L100|641/641");
  controller.trackBattleResult("|switch|p2a: Blissey|Blissey, L100|651/651");
  controller.trackBattleResult("|-status|p2a: Blissey|tox");
  controller.trackBattleResult("|-damage|p2a: Blissey|0 fnt|[from] psn");
  controller.trackBattleResult("|faint|p2a: Blissey");
  const knockout = controller.knockouts.find((entry) => entry.defeated.name === "Blissey");
  assert.equal(knockout?.credited?.name, "Roserade");
  assert.equal(knockout?.credited?.side, "player");
});

async function scriptedKnockoutBattle(playerTeam, opponentTeam, opponentChoices = []) {
  const controller = new BattleController({
    playerTeam, opponentTeam, trainerName: "Trainer",
    partyIds: playerTeam.map((_, index) => `player-${index}`), leadId: "player-0",
    choices: { p1: [], p2: [...opponentChoices] },
  }, async () => {});
  await controller.start();
  return controller;
}

const chooseKnockoutMove = (battle, slot = 1) => battle.choose({ type: "move", slot }, battle.state().rqid);

test("the simulator credits recoil, Life Orb, Rough Skin, Rocky Helmet, sandstorm, Memento and Destiny Bond", async (t) => {
  const splash = { species: "Blissey", moves: ["Splash"] };
  for (const [name, player, opponent, expected] of [
    ["recoil", { species: "Flareon", moves: ["Flare Blitz"] }, splash, "flareon"],
    ["Life Orb", { species: "Flareon", item: "Life Orb", moves: ["Ember"] }, splash, "flareon"],
    ["Rough Skin", { species: "Flareon", moves: ["Tackle"] }, { species: "Garchomp", ability: "Rough Skin", moves: ["Splash"] }, "garchomp"],
    ["Rocky Helmet", { species: "Flareon", moves: ["Tackle"] }, { ...splash, item: "Rocky Helmet" }, "blissey"],
    ["sandstorm", { species: "Dragonite", moves: ["Sandstorm"] }, splash, "dragonite"],
    ["Memento", { species: "Mew", moves: ["Memento"] }, splash, "mew"],
    ["Destiny Bond", { species: "Mew", moves: ["Destiny Bond"] }, { species: "Magikarp", moves: ["Tackle"] }, "magikarp"],
  ]) {
    await t.test(name, async () => {
      const battle = await scriptedKnockoutBattle([player], [opponent], ["move 1"]);
      battle.stream.battle.p1.active[0].hp = 1;
      const state = await chooseKnockoutMove(battle);
      assert.equal(state.knockouts.find(({ defeated }) => defeated.side === "player")?.credited?.id, expected);
      if (name === "Destiny Bond") {
        assert.equal(state.knockouts.find(({ defeated }) => defeated.side === "opponent")?.credited?.id, "mew");
      }
    });
  }
});

test("duplicate opponents retain separate final-hit credits and hazard setters keep their credit after switching", async (t) => {
  for (const hazard of ["Stealth Rock", "Toxic Spikes"]) {
    await t.test(hazard, async () => {
      const duplicate = { species: "Magikarp", moves: ["Splash"] };
      const battle = await scriptedKnockoutBattle([
        { species: "Roserade", moves: [hazard] },
        { species: "Zapdos", moves: ["Thunderbolt"] },
      ], [duplicate, duplicate], ["move 1", "switch 2", "switch 2", "move 1"]);
      await chooseKnockoutMove(battle);
      battle.stream.battle.p2.pokemon[1].hp = 1;
      const switched = await battle.choose({ type: "switch", slot: 2 }, battle.state().rqid);
      assert.deepEqual(switched.knockouts.map(({ defeated, credited }) => [defeated.teamSlot, credited?.id]), [[1, "roserade"]]);
      const ended = await chooseKnockoutMove(battle);
      assert.deepEqual(ended.knockouts.map(({ defeated, credited }) => [defeated.teamSlot, credited?.id]), [[1, "roserade"], [0, "zapdos"]]);
    });
  }
});

test("a direct final hit takes precedence over the older Salt Cure effect", async () => {
  const battle = await scriptedKnockoutBattle([
    { species: "Garganacl", moves: ["Salt Cure"] },
    { species: "Mew", moves: ["Salt Cure"] },
  ], [{ species: "Blissey", moves: ["Splash"] }], ["move 1", "move 1", "move 1"]);
  await chooseKnockoutMove(battle);
  await battle.choose({ type: "switch", slot: 2 }, battle.state().rqid);
  battle.stream.battle.p2.active[0].hp = 1;
  const ended = await chooseKnockoutMove(battle);
  assert.equal(ended.knockouts[0].credited.id, "mew");
});

test("daily leaderboard ranks winners by casualties and then completion time", async () => {
  const { service } = await serviceFixture();
  const pokemon = (id, fainted) => ({ id, name: id, spriteId: id, fainted });
  const addBattle = ({ id, userId, winner, completedAt, fainted, forfeited = false }) => service.battles.set(id, {
    record: { id, userId, challengeDate: "2026-10-24", completedAt, createdAt: completedAt, forfeited },
    state: () => ({
      ended: true,
      winner,
      player: { team: Array.from({ length: 6 }, (_, index) => pokemon(`mon-${index}`, index < fainted)) },
    }),
  });
  addBattle({ id: "later-clean", userId: "clean", winner: "Player", completedAt: "2026-10-24T15:00:00.000Z", fainted: 0 });
  addBattle({ id: "early-clean", userId: "early", winner: "Player", completedAt: "2026-10-24T14:00:00.000Z", fainted: 0 });
  addBattle({ id: "one-loss", userId: "one", winner: "Player", completedAt: "2026-10-24T13:00:00.000Z", fainted: 1 });
  addBattle({ id: "defeat", userId: "lost", winner: "Brock", completedAt: "2026-10-24T12:00:00.000Z", fainted: 6 });
  addBattle({ id: "forfeit", userId: "quit", winner: "Brock", completedAt: "2026-10-24T13:00:00.000Z", fainted: 1, forfeited: true });
  const usernames = { clean: "Clean", early: "Early", one: "One", lost: "Lost", quit: "Quit" };
  const entries = service.dailyLeaderboard("2026-10-24", (id) => ({ username: usernames[id], avatarSpriteId: id === "early" ? "misty" : null }));
  assert.deepEqual(entries.map(({ rank, username, fainted }) => ({ rank, username, fainted })), [
    { rank: 1, username: "Early", fainted: 0 },
    { rank: 2, username: "Clean", fainted: 0 },
    { rank: 3, username: "One", fainted: 1 },
    { rank: 4, username: "Lost", fainted: 6 },
    { rank: 5, username: "Quit", fainted: 6 },
  ]);
  assert.equal(entries[0].team.length, 6);
  assert.equal(entries[0].avatarSpriteId, "misty");
  assert.equal(entries.find((entry) => entry.username === "Quit").team.every((pokemon) => pokemon.fainted), true);
});

test("streak leaderboard counts consecutive wins ending today", async () => {
  const { service } = await serviceFixture();
  const addBattle = ({ id, userId, date, winner = "Player", completedAt }) => service.battles.set(id, {
    record: { id, userId, challengeDate: date, completedAt, createdAt: completedAt },
    state: () => ({ ended: true, winner, player: { team: [] } }),
  });
  addBattle({ id: "alpha-22", userId: "alpha", date: "2026-10-22", completedAt: "2026-10-22T14:00:00.000Z" });
  addBattle({ id: "alpha-23", userId: "alpha", date: "2026-10-23", completedAt: "2026-10-23T14:00:00.000Z" });
  addBattle({ id: "alpha-24", userId: "alpha", date: "2026-10-24", completedAt: "2026-10-24T15:00:00.000Z" });
  addBattle({ id: "beta-23", userId: "beta", date: "2026-10-23", completedAt: "2026-10-23T13:00:00.000Z" });
  addBattle({ id: "beta-24", userId: "beta", date: "2026-10-24", completedAt: "2026-10-24T14:00:00.000Z" });
  addBattle({ id: "missed-22", userId: "missed", date: "2026-10-22", completedAt: "2026-10-22T12:00:00.000Z" });
  addBattle({ id: "missed-24", userId: "missed", date: "2026-10-24", completedAt: "2026-10-24T13:00:00.000Z" });
  addBattle({ id: "lost-23", userId: "lost", date: "2026-10-23", completedAt: "2026-10-23T12:00:00.000Z" });
  addBattle({ id: "lost-24", userId: "lost", date: "2026-10-24", winner: "Brock", completedAt: "2026-10-24T12:30:00.000Z" });
  const entries = service.streakLeaderboard("2026-10-24", (id) => ({ username: id, avatarSpriteId: id === "alpha" ? "red" : null }));
  assert.deepEqual(entries.map(({ rank, username, streak }) => ({ rank, username, streak })), [
    { rank: 1, username: "alpha", streak: 3 },
    { rank: 2, username: "beta", streak: 2 },
    { rank: 3, username: "missed", streak: 1 },
    { rank: 4, username: "lost", streak: 0 },
  ]);
  assert.equal(entries[0].avatarSpriteId, "red");
});

test("combined leaderboard ranks by outcome, casualties, streak, small teams, and completion time", async () => {
  const { service } = await serviceFixture();
  const addBattle = ({ id, userId, date, completedAt, fainted = 0, teamSize = 6, winner = "Player" }) => service.battles.set(id, {
    record: { id, userId, challengeDate: date, completedAt, createdAt: completedAt },
    state: () => ({
      ended: true,
      winner,
      player: { team: Array.from({ length: teamSize }, (_, index) => ({ id: `${id}-${index}`, name: `Mon ${index}`, spriteId: `mon-${index}`, fainted: index < fainted })) },
    }),
  });
  addBattle({ id: "a-prev", userId: "a", date: "2026-10-23", completedAt: "2026-10-23T12:00:00.000Z" });
  addBattle({ id: "b-prev", userId: "b", date: "2026-10-23", completedAt: "2026-10-23T12:00:00.000Z" });
  addBattle({ id: "d-prev", userId: "d", date: "2026-10-23", completedAt: "2026-10-23T12:00:00.000Z" });
  addBattle({ id: "loss-prev-2", userId: "loss", date: "2026-10-22", completedAt: "2026-10-22T12:00:00.000Z" });
  addBattle({ id: "loss-prev-1", userId: "loss", date: "2026-10-23", completedAt: "2026-10-23T12:00:00.000Z" });
  addBattle({ id: "b-today", userId: "b", date: "2026-10-24", completedAt: "2026-10-24T13:00:00.000Z", fainted: 1, teamSize: 5 });
  addBattle({ id: "a-today", userId: "a", date: "2026-10-24", completedAt: "2026-10-24T14:00:00.000Z", fainted: 1, teamSize: 5 });
  addBattle({ id: "c-today", userId: "c", date: "2026-10-24", completedAt: "2026-10-24T12:00:00.000Z", fainted: 1, teamSize: 1 });
  addBattle({ id: "guest-today", userId: "guest", date: "2026-10-24", completedAt: "2026-10-24T11:00:00.000Z", fainted: 0 });
  addBattle({ id: "d-today", userId: "d", date: "2026-10-24", completedAt: "2026-10-24T10:00:00.000Z", fainted: 1, teamSize: 2 });
  addBattle({ id: "loss-today", userId: "loss", date: "2026-10-24", completedAt: "2026-10-24T09:00:00.000Z", fainted: 1, teamSize: 1, winner: "Trainer" });
  const entries = service.combinedLeaderboard("2026-10-24", (id) => ({ username: id === "guest" ? "Guest 7" : id.toUpperCase(), isGuest: id === "guest" }), "a");
  assert.deepEqual(entries.map(({ rank, username, teamSize, fainted, streak }) => ({ rank, username, teamSize, fainted, streak })), [
    { rank: 1, username: "Guest 7", teamSize: 6, fainted: 0, streak: 0 },
    { rank: 2, username: "D", teamSize: 2, fainted: 1, streak: 2 },
    { rank: 3, username: "B", teamSize: 5, fainted: 1, streak: 2 },
    { rank: 4, username: "A", teamSize: 5, fainted: 1, streak: 2 },
    { rank: 5, username: "C", teamSize: 1, fainted: 1, streak: 1 },
    { rank: 6, username: "LOSS", teamSize: 1, fainted: 1, streak: 0 },
  ]);
  assert.deepEqual(entries.map(({ battleId }) => battleId), ["guest-today", "d-today", "b-today", "a-today", "c-today", "loss-today"]);
  assert.equal(entries[5].lostStreak, 2);
  assert.equal(entries[5].streakLabel, "Lost 2-day streak");
  service.battles.get("guest-today").record.playerTeam = Array.from({ length: 6 }, () => ({ species: "Charizard" }));
  service.battles.get("a-today").record.playerTeam = Array.from({ length: 5 }, () => ({ species: "Venusaur" }));
  service.battles.get("b-today").record.playerTeam = Array.from({ length: 5 }, () => ({ species: "Venusaur" }));
  service.battles.get("loss-today").record.playerTeam = [{ species: "Magikarp" }];
  const bstEntries = service.combinedLeaderboard("2026-10-24", (id) => ({ username: id }));
  assert.deepEqual(bstEntries.slice(0, 3).map(({ battleId, teamBst }) => [battleId, teamBst]), [
    ["b-today", 2625],
    ["a-today", 2625],
    ["guest-today", 3204],
  ]);
  assert.equal(bstEntries.at(-1).battleId, "loss-today");
  assert.deepEqual(leaderboardStanding(entries), {
    rank: 4,
    total: 6,
    tied: false,
    firstFinisher: false,
    betterThanPercent: 33,
  });
  assert.equal(leaderboardStanding(entries.map((entry) => ({ ...entry, isCurrentPlayer: entry.username === "D", won: entry.username === "D" ? false : entry.won }))), null);
  assert.deepEqual(leaderboardStanding([{ rank: 1, won: true, isCurrentPlayer: true }]), {
    rank: 1,
    total: 1,
    tied: false,
    firstFinisher: true,
    betterThanPercent: 0,
  });
});

test("Emerl receives the November 23 leaderboard spotlight only", async () => {
  const { service } = await serviceFixture();
  const addBattle = ({ id, userId, winner, completedAt }) => service.battles.set(id, {
    record: { id, userId, challengeDate: "2026-11-23", completedAt, createdAt: completedAt },
    state: () => ({
      ended: true,
      winner,
      player: { team: [{ id: `${id}-mon`, name: "Mon", spriteId: "mon", fainted: winner !== "Player" }] },
    }),
  });
  addBattle({ id: "winner", userId: "winner", winner: "Player", completedAt: "2026-11-23T12:00:00.000Z" });
  addBattle({ id: "emerl", userId: "emerl", winner: "Trainer", completedAt: "2026-11-23T13:00:00.000Z" });

  const entries = service.combinedLeaderboard("2026-11-23", (id) => ({ username: id === "emerl" ? "Emerl" : "Winner" }));
  assert.deepEqual(entries.map(({ rank, username }) => ({ rank, username })), [
    { rank: 1, username: "Emerl" },
    { rank: 2, username: "Winner" },
  ]);
  assert.equal(entries[0].streakLabel, "7-year streak");
  assert.equal(entries[1].streakLabel, null);
});

test("leaderboard battle results expose KO credits without private battle state", async () => {
  const { service } = await serviceFixture();
  service.battles.set("public-result", {
    record: {
      id: "public-result",
      userId: "player-one",
      challengeDate: "2026-10-24",
      challengeNumber: 3,
      forfeited: false,
      choices: { p1: ["private move"], p2: [] },
      playerTeam: [{ id: "pikachu", moves: ["Thunderbolt"] }],
    },
    state: () => ({
      ended: true,
      winner: "Player",
      opponent: {
        name: "Brock",
        spriteId: "brock",
        team: [{ id: "geodude", name: "Geodude", spriteId: "geodude", shiny: false, fainted: true, moves: ["Tackle"] }],
      },
      knockouts: [{
        turn: 4,
        defeated: { side: "opponent", id: "geodude", name: "Geodude", nickname: "Geodude", spriteId: "geodude", shiny: false },
        credited: { side: "player", id: "pikachu", name: "Pikachu", nickname: "Sparky", spriteId: "pikachu", shiny: true },
      }],
    }),
  });
  const result = service.leaderboardResult("public-result", "2026-10-24", () => ({ username: "Alice" }));
  assert.deepEqual(result.knockouts[0], {
    turn: 4,
    defeated: { side: "opponent", id: "geodude", name: "Geodude", nickname: "Geodude", spriteId: "geodude", shiny: false, fainted: false },
    credited: { side: "player", id: "pikachu", name: "Pikachu", nickname: "Sparky", spriteId: "pikachu", shiny: true, fainted: false },
  });
  assert.equal(result.username, "Alice");
  assert.equal(result.opponent.team[0].fainted, true);
  assert.equal("choices" in result, false);
  assert.equal("playerTeam" in result, false);
  assert.equal("moves" in result.opponent.team[0], false);
  assert.equal(service.leaderboardResult("public-result", "2026-10-23", () => ({ username: "Alice" })), null);
});

test("a new numbered season caps today's winning streaks at one without removing battles", async () => {
  const { service } = await serviceFixture();
  for (const date of ["2026-10-25", "2026-10-26", "2026-10-27"]) {
    service.battles.set(`winner-${date}`, {
      record: { id: `winner-${date}`, userId: "winner", challengeDate: date, completedAt: `${date}T14:00:00.000Z`, createdAt: `${date}T14:00:00.000Z` },
      state: () => ({ ended: true, winner: "Player", player: { team: [] } }),
    });
  }
  const entries = service.streakLeaderboard("2026-10-27", (id) => ({ username: id }));
  assert.equal(service.battles.size, 3);
  assert.deepEqual(entries.map(({ username, streak }) => ({ username, streak })), [{ username: "winner", streak: 1 }]);
});

test("a six-on-six battle can be played through to a real result", async () => {
  const { directory, service } = await serviceFixture();
  let state = await service.create({
    partyIds: ["vaporeon", "machamp", "venusaur", "lapras", "nidoking", "alakazam"],
    leadId: "vaporeon",
  });
  const battle = service.get(state.id);
  for (let decisions = 0; !state.ended && decisions < 200; decisions++) {
    if (state.forcedSwitch) {
      const replacement = state.player.team.find((pokemon) => pokemon.canSwitch);
      assert.ok(replacement, "A forced switch did not offer a living replacement.");
      state = await battle.choose({ type: "switch", slot: replacement.slot }, state.rqid);
    } else {
      const move = [...state.moves].filter((candidate) => !candidate.disabled).sort((left, right) => (right.power || 0) - (left.power || 0))[0];
      assert.ok(move, "A normal turn did not offer a legal move.");
      state = await battle.choose({ type: "move", slot: move.slot }, state.rqid);
    }
  }
  assert.equal(state.ended, true, "The battle did not finish within 200 player decisions.");
  assert.ok(["Player", "Brock"].includes(state.winner));
  assert.ok(state.knockouts.length >= 6, "The result did not record the battle's knockouts.");
  assert.ok(state.knockouts.some((knockout) => knockout.credited), "No knockout was attributed to the Pokémon that caused it.");
  assert.ok(state.knockouts.every((knockout) => ["player", "opponent"].includes(knockout.defeated.side)));
  assert.ok(battle.record.choices.p2.every((choice) => choice.startsWith("move ") || choice.startsWith("switch ")));
  assert.equal(battle.record.result.faintedPokemonIds.length, state.player.team.filter((pokemon) => pokemon.fainted).length);

  const restoredService = new BattleService(new BattleStore(directory));
  await restoredService.initialize();
  assert.deepEqual(restoredService.get(state.id).state().knockouts, state.knockouts);
});

test("classic streaks rank by consecutive wins and remain active until today's result", async () => {
  const { service } = await serviceFixture();
  for (const [userId, challengeDate, winner] of [
    ["alice", "2026-12-06", "Player"],
    ["alice", "2026-12-07", "Player"],
    ["bob", "2026-12-07", "Player"],
    ["bob", "2026-12-08", "Player"],
    ["carol", "2026-12-07", "Player"],
    ["carol", "2026-12-08", "Brock"],
  ]) {
    service.battles.set(`${userId}-${challengeDate}`, {
      record: { userId, challengeDate },
      state: () => ({ ended: true, winner }),
    });
  }
  const leaderboard = (date) => service.classicLeaderboard(date, (id) => ({ username: id }), "carol")
    .map(({ username, streak, rank }) => [username, streak, rank]);
  assert.deepEqual(leaderboard("2026-12-08"), [["bob", 2, 1], ["carol", 0, 2]]);
  assert.deepEqual(leaderboard("2026-12-09"), []);
  assert.equal(service.currentStreak("alice", "2026-12-08"), 2);
});

test("mrb1's anniversary streak labels do not change the technical streak", () => {
  const service = new BattleService(null);
  const addWin = (date) => {
    service.battles.set(date, {
      record: { id: date, userId: "wife", challengeDate: date, playerTeam: [] },
      state: () => ({ ended: true, winner: "Player", player: { team: [] } }),
    });
  };
  const identity = () => ({ username: "mrb1" });
  addWin("2026-12-15");
  const first = service.classicLeaderboard("2026-12-15", identity, "wife")[0];
  assert.deepEqual(service.classicLeaderboard("2026-12-16", identity, "wife"), []);
  addWin("2026-12-16");
  const second = service.classicLeaderboard("2026-12-16", identity, "wife")[0];
  assert.deepEqual([first.streak, first.streakLabel], [1, "7 years"]);
  assert.deepEqual([second.streak, second.streakLabel], [2, "7 years and 1 day"]);
});

test("a classic forfeit keeps surviving Pokémon and stays complete after restart", async () => {
  const { directory, service } = await serviceFixture();
  const partyIds = ["vaporeon", "machamp", "venusaur", "lapras", "nidoking", "alakazam"];
  const start = await service.create({
    partyIds, leadId: partyIds[0], classic: true, challengeDate: "2026-12-08",
  }, "player");
  const battle = service.get(start.id);
  await battle.forfeit();
  assert.deepEqual(battle.record.result.faintedPokemonIds, []);

  const restored = new BattleService(new BattleStore(directory));
  await restored.initialize();
  assert.equal(restored.dailyOutcome("player", "2026-12-08"), "loss");
  assert.deepEqual(restored.get(start.id).record.result.faintedPokemonIds, []);
});

test("a fainted duplicate species removes its own roster entry", () => {
  const record = {
    playerTeamIds: ["first", "second"],
    playerTeam: [{ name: "Crobat", species: "Crobat" }, { name: "Crobat 2", species: "Crobat" }],
  };
  assert.deepEqual(faintedPlayerIds(record, [{ fainted: true, set: record.playerTeam[1] }]), ["second"]);
});

test("classic leaderboard shows starting builds, recorded odds, and only the Pokémon that fainted", () => {
  const service = new BattleService(null);
  const date = "2026-12-09";
  const record = {
    id: "classic-details", userId: "player", challengeDate: date, classic: true,
    partyIds: ["first", "second"], playerTeamIds: ["second", "first"],
    playerTeam: [
      { species: "Crobat", name: "Crobat 2", ability: "Infiltrator", moves: ["Brave Bird"],
        nuzzleOrigin: { metLocation: "Mt. Moon" } },
      { species: "Crobat", ability: "Inner Focus", item: "Leftovers", moves: ["Air Slash"],
        nuzzleOrigin: { metLocation: "Union Cave", metChance: 25 }, nuzzleNickname: "Echo" },
    ],
    result: { faintedPokemonIds: ["second"] },
  };
  service.battles.set(record.id, { record, state: () => ({ ended: true, winner: "Player", player: { team: [] } }) });
  const [entry] = service.classicLeaderboard(date, () => ({ username: "Player" }), "player");
  assert.deepEqual(entry.team.map(({ nickname, fainted, metLocation, metChance }) => [nickname, fainted, metLocation, metChance]), [
    ["Crobat", false, "Union Cave", 25], ["Crobat 2", true, "Mt. Moon", undefined],
  ]);
  assert.equal(entry.team[0].metRegion, "Johto");
  assert.equal(entry.team[0].item, "Leftovers");
  assert.deepEqual(entry.team[0].moves, ["Air Slash"]);
  assert.equal(entry.team[0].customNickname, "Echo");
  assert.equal(entry.team[0].metBaseChance, undefined);
  assert.equal(entry.team[1].metBaseChance, 69);
  assert.equal(entry.team[1].customNickname, undefined);
  const nicknameFor = (nickname) => (_userId, pokemonId) => pokemonId === "first" ? { customNickname: nickname } : null;
  for (const nickname of ["Ariel", null]) {
    const [updated] = service.classicLeaderboard(date, () => ({ username: "Player" }), "viewer", nicknameFor(nickname));
    assert.equal(updated.team[0].customNickname, nickname);
    assert.equal(updated.team[0].metChance, 25);
  }
});
