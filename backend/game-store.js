import crypto from "node:crypto";
import { mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { gunzip, gzip } from "node:zlib";
import { promisify } from "node:util";
import {
  abilityCatalog,
  classicRetiredFinals,
  encounterPokemon,
  itemById,
  itemCatalog,
  learnableMoveIds,
  pokemonById,
  pokemonCatalog,
  starterPokemon,
} from "./content.js";
import { generateEncounterMoves } from "./movesets.js";
import { boostsEvasion } from "./move-rules.js";
import { gameDate, nextGameDate } from "./game-clock.js";
import { isClassicSpecies } from "./classic-rules.js";
import { availableLocationMethods, classicEncounterBuild, classicLocation, classicLocationChoices, classicLocationRegion, classicMaxEncounterRows, classicRosterLimit, classicStarterGroups, hasAvailableLocation, highestClassicEncounterChance, planClassicLocations, remainingClassicSpecies, rollClassicLocation } from "./classic-encounters.js";
import { nuzzleHeldItems, nuzzleLearnset } from "./nuzzle-board.js";
import { classicShinyRoll, shinyCharmMilestones } from "../frontend/classic-shiny-charms.js";

const require = createRequire(import.meta.url);
const { Dex, toID } = require("pokemon-showdown");
const stats = ["hp", "atk", "def", "spa", "spd", "spe"];
const statLabels = { hp: "HP", atk: "Atk", def: "Def", spa: "SpA", spd: "SpD", spe: "Spe" };
const startingMoney = 50000;
const victoryReward = 15000;
const directTrainingVersion = 1;
const simplifiedPlayerStatsVersion = 1;
const sharedDailyBoxVersion = 1;
const implicitPlayerIvs = Object.freeze(Object.fromEntries(stats.map((stat) => [stat, 31])));
const implicitPlayerEvs = Object.freeze(Object.fromEntries(stats.map((stat) => [stat, 0])));
const implicitPlayerNature = "Serious";
const retiredPlayerStatEffects = new Set(["ev", "iv", "nature"]);
const runArchiveRetentionDays = 30;
const sharedDailyEncounterCount = 12;
const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);
const sharedDailyBoxStartDate = process.env.NUZZLE_SHARED_DAILY_BOX_START_DATE || "2026-11-22";
const starterRotationStartDate = sharedDailyBoxStartDate;
const starterTrios = Object.freeze([
  Object.freeze(["venusaur", "charizard", "blastoise"]),
  Object.freeze(["meganium", "typhlosion", "feraligatr"]),
  Object.freeze(["sceptile", "blaziken", "swampert"]),
  Object.freeze(["torterra", "infernape", "empoleon"]),
  Object.freeze(["serperior", "emboar", "samurott"]),
  Object.freeze(["chesnaught", "delphox", "greninja"]),
  Object.freeze(["decidueye", "incineroar", "primarina"]),
  Object.freeze(["rillaboom", "cinderace", "inteleon"]),
  Object.freeze(["decidueyehisui", "typhlosionhisui", "samurotthisui"]),
  Object.freeze(["meowscarada", "skeledirge", "quaquaval"]),
]);
const classicHeldItemIds = new Set(nuzzleHeldItems().map(({ id }) => id));
const classicLearnsets = new Map();

function classicMoveIds(speciesId) {
  if (!classicLearnsets.has(speciesId)) classicLearnsets.set(speciesId, nuzzleLearnset(speciesId).map(({ id }) => id));
  return classicLearnsets.get(speciesId);
}

function shiftGameDate(date, days) {
  let shifted = date;
  for (let count = 0; count < Math.abs(days); count++) {
    if (days > 0) shifted = nextGameDate(shifted);
    else {
      const value = new Date(`${shifted}T12:00:00Z`);
      value.setUTCDate(value.getUTCDate() - 1);
      shifted = value.toISOString().slice(0, 10);
    }
  }
  return shifted;
}

function dateDistance(fromDate, toDate) {
  return Math.round((Date.parse(`${toDate}T12:00:00Z`) - Date.parse(`${fromDate}T12:00:00Z`)) / 86_400_000);
}

function gameError(message, statusCode = 400) {
  throw Object.assign(new Error(message), { statusCode });
}

function randomChoice(values) {
  return values[crypto.randomInt(values.length)];
}

function randomGender(species) {
  if (species.gender) return species.gender;
  return crypto.randomInt(1_000_000) < Math.round((species.genderRatio?.M ?? 0.5) * 1_000_000) ? "M" : "F";
}

function defaultMoves(speciesId) {
  if (speciesId === "ditto") return ["Transform", "Transform", "Transform", "Transform"];
  if (speciesId === "unown") return ["Hidden Power", "Hidden Power", "Hidden Power", "Hidden Power"];
  return generateEncounterMoves(speciesId);
}

function createPokemon(speciesData, { shinyDenominator = 4096, shinyNumerator = 1, build } = {}) {
  const ability = build ? build.ability : randomChoice(speciesData.ordinaryAbilities);
  return {
    id: speciesData.id,
    encounterFamilyId: speciesData.encounterFamilyId,
    speciesId: speciesData.id,
    name: speciesData.name,
    spriteId: speciesData.spriteId,
    types: [...speciesData.types],
    level: 100,
    ability,
    gender: randomGender(speciesData),
    shiny: crypto.randomInt(shinyDenominator) < shinyNumerator,
    heldItemId: speciesData.id === "snorlax" ? "leftovers" : null,
    moves: build ? [...build.moves] : defaultMoves(speciesData.id),
  };
}

function weightedPokemon(pool, blockedFamilies) {
  const eligible = pool.filter((pokemon) => !blockedFamilies.has(pokemon.encounterFamilyId));
  if (!eligible.length) gameError("No eligible Pokémon remain in the encounter pool.", 409);
  const total = eligible.reduce((sum, pokemon) => sum + pokemon.encounterWeight, 0);
  let roll = (crypto.randomInt(0x1000000) / 0x1000000) * total;
  for (const pokemon of eligible) {
    roll -= pokemon.encounterWeight;
    if (roll < 0) return pokemon;
  }
  return eligible.at(-1);
}

function generateBatch(count, pool, reservedFamilies) {
  const generated = [];
  for (let index = 0; index < count; index++) {
    const species = weightedPokemon(pool, reservedFamilies);
    generated.push(createPokemon(species));
    reservedFamilies.add(species.encounterFamilyId);
  }
  return generated;
}

function dailyStarterIds(date) {
  const rotationOffset = dateDistance(starterRotationStartDate, date);
  return starterTrios[((rotationOffset % starterTrios.length) + starterTrios.length) % starterTrios.length];
}

function generateSharedDailyEncounters(date) {
  const dailyStarterPokemon = dailyStarterIds(date).map((speciesId) => createPokemon(pokemonById.get(speciesId)));
  const reservedFamilies = new Set(dailyStarterPokemon.map((pokemon) => pokemon.encounterFamilyId));
  const encounters = [{
    kind: "starter",
    choiceVersion: 1,
    pokemon: dailyStarterPokemon,
  }];
  while (encounters.length < sharedDailyEncounterCount) {
    encounters.push({
      kind: "daily",
      choiceVersion: 1,
      pokemon: generateBatch(3, encounterPokemon, reservedFamilies),
    });
  }
  return { date, createdAt: new Date().toISOString(), encounters };
}

function encounterCount(date) {
  return new Date(`${date}T12:00:00Z`).getUTCDay() === 0 ? 4 : 3;
}

function ensureLegacyDaily(run, date) {
  if (run.daily?.date === date) return;
  if (run.daily?.encounters.some((encounter) => encounter.kind === "opening" && !encounter.claimed)) return;
  const reserved = new Set(run.roster.map((pokemon) => pokemon.encounterFamilyId));
  const opening = run.roster.length === 0 && !run.openingBatchClaimed;
  const total = opening ? 12 : encounterCount(date);
  const encounters = [];
  for (let slot = 0; slot < total; slot++) {
    const starterChoice = opening && slot === 0 && run.starterGuarantee;
    encounters.push({
      kind: opening ? "opening" : "single",
      choiceVersion: 1,
      revealed: false,
      claimed: false,
      selectedIndex: null,
      pokemon: generateBatch(3, starterChoice ? starterPokemon : encounterPokemon, reserved),
    });
  }
  run.daily = { date, encounters };
  if (opening) run.starterGuarantee = false;
}

function ensureClassicDaily(run, date, startingRosterSize = run.roster.length) {
  const sameDate = run.daily?.date === date;
  if (sameDate && (run.daily.locationVersion === 2
    || (run.daily.locationVersion === 1 && (run.daily.encounters.length || startingRosterSize < classicRosterLimit)))) {
    planClassicDailyLocations(run);
    return;
  }
  const oldEncounters = sameDate ? run.daily.encounters : [];
  const previousStarter = run.daily?.encounters[0];
  const opening = !run.daily || oldEncounters[0]?.kind === "opening"
    || (previousStarter?.kind === "classic-starter" && !previousStarter.claimed);
  const optional = !opening && startingRosterSize >= classicRosterLimit;
  const alreadyClaimed = oldEncounters.filter(({ claimed }) => claimed).length;
  const seen = classicSeen(run);
  const wildSpeciesRemaining = remainingClassicSpecies(seen);
  const visited = new Set(run.classicVisitedLocations);
  const locationsRemaining = classicLocationChoices({ shuffle: false }).filter((id) => !visited.has(id)
    && hasAvailableLocation(classicLocation(id, date), seen)).length;
  const starterPending = opening && !oldEncounters[0]?.claimed;
  const newCount = Math.min(
    Math.max(0, (opening ? 12 : 3) - alreadyClaimed),
    optional ? 3 : Math.max(0, classicRosterLimit - startingRosterSize),
    wildSpeciesRemaining + Number(starterPending),
    locationsRemaining + Number(starterPending),
  );
  const encounters = Array.from({ length: alreadyClaimed + newCount }, (_, slot) => {
    if (oldEncounters[slot]?.claimed) return oldEncounters[slot];
    if (opening && slot === 0) return { kind: "classic-starter", revealed: false, claimed: false, pokemon: [] };
    return { kind: "classic-location", revealed: false, claimed: false, pokemon: [], ...(optional ? { optional } : {}) };
  });
  run.daily = { date, locationVersion: 2, encounters };
  planClassicDailyLocations(run);
}

function classicStarterGroup(run) {
  return classicStarterGroups[run.classicStarterIndex ?? 0];
}

function nextClassicRun(run, date) {
  return {
    ...newRun(run.userId, date),
    classicStarterIndex: ((run.classicStarterIndex ?? 0) + 1) % classicStarterGroups.length,
    classicVisitedLocations: [],
  };
}

function classicSeen(run) {
  return new Set([...(run.classicCaughtSpecies || []), ...run.roster.map(({ speciesId }) => speciesId)]);
}

function availableClassicLocations(encounter, seen, date) {
  if (!encounter.locationId) return [];
  const location = classicLocation(encounter.locationId, date);
  const methods = availableLocationMethods(location, seen);
  return methods.length ? [{ id: location.id, name: location.name, region: location.region, game: location.game, image: methods[0].image || location.image, methods }] : [];
}

function planClassicDailyLocations(run) {
  const pending = run.daily.encounters.filter(({ kind, claimed }) => kind === "classic-location" && !claimed);
  if (!pending.length) return;
  const seen = classicSeen(run);
  const available = (id) => hasAvailableLocation(classicLocation(id, run.daily.date), seen);
  if (pending.every((encounter) => available(encounter.revealed ? encounter.locationId : encounter.plannedLocationId))) return;

  const fixed = pending.filter(({ revealed, locationId }) => revealed && available(locationId));
  const needsLocation = pending.filter((encounter) => !fixed.includes(encounter));
  const revealed = fixed.map(({ locationId }) => locationId);
  const unavailable = new Set([...(run.classicVisitedLocations || []), ...revealed]);
  const hasPendingStarter = run.daily.encounters.some(({ kind, claimed }) => kind === "classic-starter" && !claimed);
  const group = classicStarterGroup(run);
  const starter = hasPendingStarter ? [...group.species, ...(group.id === "gen1" ? ["pikachu"] : [])] : [];
  const planned = planClassicLocations({
    candidates: classicLocationChoices().filter((id) => !unavailable.has(id)),
    revealed, seen, starter, count: needsLocation.length, date: run.daily.date,
  });
  needsLocation.forEach((encounter, index) => {
    const id = planned[index];
    if (!id) {
      Object.assign(encounter, { claimed: true, skipped: true });
    } else if (encounter.revealed) {
      encounter.locationId = id;
      run.classicVisitedLocations.push(id);
    } else {
      encounter.plannedLocationId = id;
    }
  });
}

function catchClassicPokemon(run, data, encounter, speciesId, metChance) {
  const shinyCatches = data.classicShinyCatches;
  const pokemon = createPokemon(pokemonById.get(speciesId), {
    ...classicShinyRoll(shinyCatches[run.userId]),
    build: classicEncounterBuild(speciesId),
  });
  Object.assign(pokemon, { id: crypto.randomBytes(16).toString("hex"), heldItemId: null, ...classicMetLocation(encounter), metChance });
  Object.assign(encounter, { pokemon: [pokemon], selectedIndex: 0, claimed: true });
  run.roster.push(pokemon);
  run.classicCaughtSpecies.push(speciesId);
  planClassicDailyLocations(run);
  rememberClassicCatch(data.classicCollections[run.userId], pokemon, run.daily.date);
  if (pokemon.shiny) {
    const count = ++shinyCatches[run.userId];
    const tier = shinyCharmMilestones.findIndex(({ threshold }) => count === threshold) + 1;
    if (tier) {
      const earners = data.classicShinyCharmEarners[run.userId] ||= {};
      earners[tier] = { id: pokemon.id, name: pokemon.name, spriteId: pokemon.spriteId };
    }
  }
}

function rememberClassicCatch(collection, pokemon, date) {
  collection.species[pokemon.speciesId] = true;
  if (!pokemon.shiny) return;
  const existing = collection.shinies[pokemon.id];
  collection.shinies[pokemon.id] = {
    id: pokemon.id,
    name: pokemon.name,
    species: pokemon.speciesId,
    spriteId: pokemon.spriteId,
    shiny: true,
    ...pokemonEncounterOrigin(pokemon),
    customNickname: pokemon.nickname ?? existing?.customNickname ?? null,
    date: existing?.date ?? date ?? null,
  };
}

function classicMetLocation(encounter) {
  if (encounter.kind === "classic-starter") return { metLocation: "Starter" };
  const location = classicLocation(encounter.locationId);
  return location ? { metLocation: location.name, metRegion: location.region } : {};
}

function removeEvasionMoves(pokemon, classic) {
  const moves = pokemon.moves.filter((move) => !boostsEvasion(Dex.moves.get(move)));
  if (moves.length === pokemon.moves.length) return false;
  const defaults = classic ? classicEncounterBuild(pokemon.speciesId).moves : defaultMoves(pokemon.speciesId);
  pokemon.moves = [...new Set([...moves, ...defaults])].slice(0, pokemon.moves.length);
  return true;
}

function pokemonEncounterOrigin({ metLocation, metRegion, metChance }) {
  return metLocation ? { metLocation, metRegion: metRegion ?? classicLocationRegion(metLocation), metChance } : null;
}

function ensureSharedDailyEncounters(data, date) {
  data.sharedDailyEncounters ||= {};
  const shared = data.sharedDailyEncounters[date] ||= generateSharedDailyEncounters(date);
  const starter = shared.encounters[0];
  if (starter.kind === "starter" && starter.pokemon.length === 1) {
    const [originalStarter] = starter.pokemon;
    starter.pokemon = dailyStarterIds(date).map((id) =>
      id === originalStarter.speciesId ? originalStarter : createPokemon(pokemonById.get(id)));
    const reserved = new Set(shared.encounters.flatMap(({ pokemon }) => pokemon.map((mon) => mon.encounterFamilyId)));
    for (const encounter of shared.encounters.slice(1)) {
      if (encounter.pokemon.length === 1) encounter.pokemon.push(...generateBatch(2, encounterPokemon, reserved));
    }
  }
  const oldestRetainedDate = shiftGameDate(date, -runArchiveRetentionDays);
  for (const retainedDate of Object.keys(data.sharedDailyEncounters)) {
    if (retainedDate < oldestRetainedDate) delete data.sharedDailyEncounters[retainedDate];
  }
  return shared;
}

function dailyEncounterState(data, date, shared = ensureSharedDailyEncounters(data, date)) {
  return {
    date,
    encounters: shared.encounters.map((encounter) => ({
      ...structuredClone(encounter),
      revealed: false,
      claimed: false,
      selectedIndex: null,
    })),
  };
}

function migrateOpeningEncounters(run) {
  if (!run.daily?.encounters) return;
  run.daily.encounters = run.daily.encounters.flatMap((encounter) => !encounter.choiceVersion && encounter.kind === "opening" && encounter.pokemon.length > 1
    ? encounter.pokemon.map((pokemon) => ({ kind: "opening", claimed: encounter.claimed, pokemon: [pokemon] }))
    : [encounter]);
  for (const encounter of run.daily.encounters) {
    if (encounter.revealed === undefined) encounter.revealed = Boolean(encounter.claimed);
    if (encounter.selectedIndex === undefined) encounter.selectedIndex = encounter.claimed ? 0 : null;
  }
}

function calculatedStats(pokemon) {
  const species = pokemonById.get(pokemon.speciesId);
  return Object.fromEntries(stats.map((stat) => {
    const base = species.baseStats[stat];
    const core = Math.floor(((2 * base + implicitPlayerIvs[stat]) * pokemon.level) / 100);
    const value = stat === "hp" ? (base === 1 ? 1 : core + pokemon.level + 10) : core + 5;
    return [stat, value];
  }));
}

function trainingItem(effect, predicate = () => true) {
  return itemCatalog.find((item) => item.effect === effect && predicate(item));
}

function migrateDirectTraining(run) {
  if ((run.directTrainingVersion || 0) >= directTrainingVersion) return false;
  for (const [itemId, quantity] of Object.entries(run.inventory || {})) {
    const item = itemById.get(itemId);
    if (!item || !["Training Items", "TMs"].includes(item.group)) continue;
    run.money += item.price * quantity;
    delete run.inventory[itemId];
  }
  run.directTrainingVersion = directTrainingVersion;
  return true;
}

function stripPlayerStatFields(pokemon) {
  if (!pokemon || typeof pokemon !== "object") return false;
  let changed = false;
  for (const field of ["ivs", "evs", "nature"]) {
    if (!(field in pokemon)) continue;
    delete pokemon[field];
    changed = true;
  }
  return changed;
}

function migrateSimplifiedPlayerStats(run) {
  if ((run.simplifiedPlayerStatsVersion || 0) >= simplifiedPlayerStatsVersion) return false;
  for (const pokemon of run.roster || []) stripPlayerStatFields(pokemon);
  for (const encounter of run.daily?.encounters || []) {
    for (const pokemon of encounter.pokemon || []) stripPlayerStatFields(pokemon);
  }
  const money = Math.max(Number(run.money) || 0, startingMoney);
  run.money = money;
  run.simplifiedPlayerStatsVersion = simplifiedPlayerStatsVersion;
  return true;
}

function formChangeItem(pokemon, speciesId) {
  if (pokemon.speciesId === speciesId) return null;
  if (pokemon.speciesId.startsWith("rotom") && speciesId.startsWith("rotom")) return trainingItem("rotom");
  return trainingItem("form", (item) => item.target === speciesId);
}

function legalMoveIds(speciesId) {
  try {
    return new Set(Dex.species.getFullLearnset(speciesId).flatMap(({ learnset }) => Object.keys(learnset))
      .filter((id) => !boostsEvasion(Dex.moves.get(id))));
  } catch {
    return new Set();
  }
}

function buildTrainingQuote(pokemon, proposed = {}) {
  const speciesId = String(proposed.speciesId || pokemon.speciesId);
  const species = pokemonById.get(speciesId);
  if (!species || species.encounterFamilyId !== pokemon.encounterFamilyId) gameError("Choose a valid form for this Pokémon.");

  const ability = String(proposed.ability || pokemon.ability);
  const eligibleAbilities = [...species.ordinaryAbilities, species.hiddenAbility].filter(Boolean);
  if (!eligibleAbilities.includes(ability)) gameError(`${ability || "That ability"} is not available to ${species.name}.`);

  const moves = Array.isArray(proposed.moves) ? proposed.moves.map((move) => Dex.moves.get(String(move)).name) : [...pokemon.moves];
  if (moves.length !== pokemon.moves.length || moves.some((move) => !move)) gameError(`Choose exactly ${pokemon.moves.length} valid moves.`);
  if (!["ditto", "unown"].includes(speciesId) && new Set(moves.map(toID)).size !== moves.length) gameError("A Pokémon cannot know the same move twice.");
  const learnable = legalMoveIds(speciesId);
  for (const move of moves) {
    if (!learnable.has(toID(move))) gameError(`${species.name} cannot learn ${move}.`);
  }

  const lineItems = [];
  if (ability !== pokemon.ability) {
    const effect = ability === species.hiddenAbility ? "ability-patch" : "ability-capsule";
    const item = trainingItem(effect);
    lineItems.push({ key: "ability", label: `Ability ${pokemon.ability} → ${ability}`, quantity: 1, unitPrice: item.price, cost: item.price });
  }
  if (speciesId !== pokemon.speciesId) {
    const item = formChangeItem(pokemon, speciesId);
    if (!item) gameError(`That form change is not available for ${pokemon.name}.`);
    lineItems.push({ key: "form", label: `Form ${pokemon.name} → ${species.name}`, quantity: 1, unitPrice: item.price, cost: item.price });
  }
  const knownMoveIds = new Set(pokemon.moves.map(toID));
  for (const move of moves) {
    const moveId = toID(move);
    if (knownMoveIds.has(moveId)) continue;
    const item = itemById.get(`tm-${moveId}`);
    if (!item) gameError(`${move} is not available for training.`);
    lineItems.push({ key: `move-${moveId}`, label: `Learn ${move}`, quantity: 1, unitPrice: item.price, cost: item.price });
  }

  const normalized = { speciesId, ability, moves };
  const preview = { ...pokemon, ...normalized, name: species.name, level: pokemon.level };
  const changed = speciesId !== pokemon.speciesId
    || ability !== pokemon.ability
    || moves.some((move, slot) => move !== pokemon.moves[slot]);
  return {
    build: normalized,
    calculatedStats: calculatedStats(preview),
    lineItems,
    total: lineItems.reduce((sum, item) => sum + item.cost, 0),
    changed,
  };
}

function pokemonView(pokemon) {
  const species = pokemonById.get(pokemon.speciesId);
  const values = calculatedStats(pokemon);
  return {
    ...structuredClone(pokemon),
    ordinaryAbilities: [...species.ordinaryAbilities],
    hiddenAbility: species.hiddenAbility,
    baseStats: { ...species.baseStats },
    calculatedStats: values,
    hp: `100.0% (${values.hp}/${values.hp})`,
    stats: stats.filter((stat) => stat !== "hp").map((stat) => `${statLabels[stat]} ${values[stat]}`).join(" / "),
    moveDetails: pokemon.moves.map((name) => {
      const move = Dex.moves.get(name);
      return {
        name,
        type: move.exists ? move.type : "Normal",
        category: move.exists ? move.category : "Status",
        power: move.exists && move.category !== "Status" && move.basePower > 0 ? move.basePower : null,
      };
    }),
    learnableMoveIds: [...learnableMoveIds(pokemon.speciesId)],
    legalMoveIds: [...legalMoveIds(pokemon.speciesId)],
    trainingForms: pokemonCatalog
      .filter((candidate) => candidate.encounterFamilyId === pokemon.encounterFamilyId)
      .map((candidate) => ({
        id: candidate.id,
        name: candidate.name,
        baseStats: { ...candidate.baseStats },
        ordinaryAbilities: [...candidate.ordinaryAbilities],
        hiddenAbility: candidate.hiddenAbility,
        learnableMoveIds: [...learnableMoveIds(candidate.id)],
        legalMoveIds: [...legalMoveIds(candidate.id)],
      })),
    item: pokemon.heldItemId ? itemById.get(pokemon.heldItemId)?.name || "None" : "None",
  };
}

function newRun(userId, startDate, resetNotice = null) {
  return {
    id: crypto.randomUUID(),
    userId,
    createdAt: new Date().toISOString(),
    month: startDate?.slice(0, 7) || null,
    startDate,
    money: startingMoney,
    roster: [],
    teamIds: [],
    inventory: {},
    purchasedUnique: [],
    openingBatchClaimed: false,
    starterGuarantee: true,
    daily: null,
    directTrainingVersion,
    simplifiedPlayerStatsVersion,
    sharedDailyBoxVersion,
    trainingTransactions: [],
    resetNotice,
  };
}

function availableItemCount(run, itemId, excludingPokemonId = null) {
  const equipped = run.roster.filter((pokemon) => pokemon.id !== excludingPokemonId && pokemon.heldItemId === itemId).length;
  return (run.inventory[itemId] || 0) - equipped;
}

export class GameStore {
  constructor(filename, {
    timeZone = process.env.NUZZLE_TIME_ZONE || "America/New_York",
    now = () => new Date(),
    supportStore = null,
    usernameForUserId = () => null,
    dailyOutcome = null,
    classic = false,
    missedDayWipeStartDate = process.env.NUZZLE_MISSED_DAY_WIPE_START_DATE || "2026-11-09",
  } = {}) {
    this.filename = filename;
    this.archiveDirectory = path.join(path.dirname(filename), "run-archive");
    this.timeZone = timeZone;
    this.now = now;
    this.supportStore = supportStore;
    this.usernameForUserId = usernameForUserId;
    this.dailyOutcome = dailyOutcome;
    this.classic = classic;
    this.missedDayWipeStartDate = missedDayWipeStartDate;
    this.data = { version: 3, runs: {}, sharedDailyEncounters: {} };
    this.guestIds = new Set();
    this.pending = Promise.resolve();
    this.writeSequence = 0;
  }

  async initialize() {
    await mkdir(path.dirname(this.filename), { recursive: true });
    try {
      this.data = JSON.parse(await readFile(this.filename, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.save();
    }
    this.data.version = 3;
    this.data.runs ||= {};
    this.data.sharedDailyEncounters ||= {};
    let changed = false;
    for (const daily of Object.values(this.data.sharedDailyEncounters)) {
      for (const { pokemon } of daily.encounters) {
        for (const candidate of pokemon) changed = removeEvasionMoves(candidate, false) || changed;
      }
    }
    for (const run of Object.values(this.data.runs || {})) {
      changed = migrateDirectTraining(run) || changed;
      changed = migrateSimplifiedPlayerStats(run) || changed;
      const builds = new Set([...run.roster, ...(run.daily?.encounters || []).flatMap(({ pokemon }) => pokemon)]);
      for (const pokemon of builds) changed = removeEvasionMoves(pokemon, this.classic) || changed;
      if (this.classic) {
        const roster = new Map(run.roster.map((pokemon) => [pokemon.id, pokemon]));
        for (const encounter of run.daily?.encounters || []) {
          if (!encounter.claimed) continue;
          const caught = encounter.pokemon[encounter.selectedIndex ?? 0];
          const owned = roster.get(caught?.id);
          const origin = classicMetLocation(encounter);
          for (const pokemon of new Set([owned, caught])) {
            if (!pokemon) continue;
            for (const [key, value] of Object.entries(origin)) {
              if (pokemon[key]) continue;
              pokemon[key] = value;
              changed = true;
            }
          }
        }
      }
    }
    if (changed) await this.save();
    await this.supportStore?.snapshot(gameDate(this.now(), this.timeZone), { game: this.data });
  }

  setDailyOutcomeLookup(dailyOutcome) {
    this.dailyOutcome = dailyOutcome;
  }

  async restoreClassicCatchHistory(speciesLostInBattle) {
    let changed = false;
    for (const run of Object.values(this.data.runs)) {
      const caught = classicSeen(run);
      for (const battleId of run.settledBattleIds || []) {
        for (const speciesId of speciesLostInBattle(battleId)) caught.add(speciesId);
      }
      if (caught.size === run.classicCaughtSpecies?.length) continue;
      run.classicCaughtSpecies = [...caught];
      changed = true;
    }
    if (changed) await this.save();
  }

  async save() {
    const sequence = ++this.writeSequence;
    const temporary = `${this.filename}.${process.pid}.${sequence}.tmp`;
    await writeFile(temporary, `${JSON.stringify(this.data, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    await rename(temporary, this.filename);
  }

  async archiveRun(run, reason, resetDate, context = {}) {
    if (!run?.id) return null;
    await mkdir(this.archiveDirectory, { recursive: true });
    const archiveId = crypto.randomUUID();
    const safeUserId = String(run.userId || "unknown").replace(/[^a-z0-9-]/gi, "_");
    const destination = path.join(this.archiveDirectory, `${resetDate}--${safeUserId}--${run.id}--${archiveId}.json.gz`);
    const temporary = `${destination}.${process.pid}.tmp`;
    const archiveUntil = shiftGameDate(resetDate, runArchiveRetentionDays);
    const record = {
      archiveVersion: 1,
      archiveId,
      reason,
      resetDate,
      archiveUntil,
      ...context,
      run: structuredClone(run),
    };
    await writeFile(temporary, await gzipAsync(`${JSON.stringify(record, null, 2)}\n`, { level: 9 }), { mode: 0o600 });
    await rename(temporary, destination);
    await this.supportStore?.record({
      id: `run-archive:${archiveId}`,
      type: "run_archived",
      gameDate: resetDate,
      archiveId,
      reason,
      userId: run.userId,
      username: this.usernameForUserId(run.userId),
      runId: run.id,
      startDate: run.startDate || null,
      pokemon: (run.roster || []).map((pokemon) => ({ id: pokemon.id, name: pokemon.name })),
      money: run.money,
      ...context,
    });
    const oldestRetainedDate = shiftGameDate(resetDate, -runArchiveRetentionDays);
    for (const name of await readdir(this.archiveDirectory)) {
      if (!name.endsWith(".json.gz") || name.slice(0, 10) >= oldestRetainedDate) continue;
      await unlink(path.join(this.archiveDirectory, name)).catch((error) => {
        if (error.code !== "ENOENT") console.error(`Could not remove expired run archive ${name}:`, error);
      });
    }
    return {
      archiveId,
      reason,
      resetDate,
      archiveUntil,
      previousRunId: run.id,
      previousStartDate: run.startDate || null,
      pokemonCount: run.roster?.length || 0,
      ...context,
    };
  }

  async classicCollectionArchives() {
    return readdir(this.archiveDirectory).catch((error) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
  }

  async ensureClassicCollection(run, archives) {
    const { userId } = run;
    this.data.classicShinyCatches ||= {};
    this.data.classicCollections ||= {};
    if (this.data.classicCollections[userId]) return;
    const collection = { species: {}, shinies: {} };
    const collectRun = (saved) => {
      for (const species of saved.classicCaughtSpecies || []) collection.species[species] = true;
      for (const pokemon of saved.roster || []) rememberClassicCatch(collection, pokemon);
      for (const encounter of saved.daily?.encounters || []) {
        if (!encounter.claimed) continue;
        for (const pokemon of encounter.pokemon) rememberClassicCatch(collection, pokemon, saved.daily.date);
      }
    };
    const archiveKey = `--${String(userId).replace(/[^a-z0-9-]/gi, "_")}--`;
    for (const name of (archives ?? await this.classicCollectionArchives())
      .filter((name) => name.includes(archiveKey) && name.endsWith(".json.gz")).sort()) {
      try {
        const archive = JSON.parse((await gunzipAsync(await readFile(path.join(this.archiveDirectory, name)))).toString("utf8"));
        if (archive.run?.userId === userId && archive.run.classicCaughtSpecies) collectRun(archive.run);
      } catch (error) {
        console.error("Could not recover Classic catch history from archive:", error);
      }
    }
    collectRun(run);
    this.data.classicCollections[userId] = collection;
    this.data.classicShinyCatches[userId] = Math.max(this.data.classicShinyCatches[userId] ?? 0, Object.keys(collection.shinies).length);
  }

  async mutate(userId, operation, { priorDayFaints = [] } = {}) {
    let result;
    this.pending = this.pending.catch(() => {}).then(async () => {
      const date = gameDate(this.now(), this.timeZone);
      await this.supportStore?.snapshot(date, { game: this.data });
      const guest = this.guestIds.has(userId);
      let run = this.data.runs[userId];
      if (this.classic) {
        run ||= this.data.runs[userId] = newRun(userId, date);
        this.data.classicShinyCharmEarners ||= {};
        await this.ensureClassicCollection(run);
        if (run.classicWipedOn && run.classicWipedOn < date) run = this.data.runs[userId] = nextClassicRun(run, date);
        run.classicCaughtSpecies = [...classicSeen(run)];
        run.classicVisitedLocations ||= [...new Set(run.daily?.encounters.flatMap(({ locationId }) => locationId ? [locationId] : []))];
        const fainted = new Set(priorDayFaints);
        const startingRosterSize = run.roster.filter(({ id }) => !fainted.has(id)).length;
        if (!run.classicWipedOn) {
          ensureClassicDaily(run, date, startingRosterSize);
        }
        result = await operation(run, date);
        await this.save();
        return;
      }
      const sharedDailyBoxesActive = date >= sharedDailyBoxStartDate;
      if (sharedDailyBoxesActive) {
        if (!run || run.startDate !== date || run.sharedDailyBoxVersion !== sharedDailyBoxVersion) {
          run = this.data.runs[userId] = newRun(userId, date);
          if (guest) run.guestDate = date;
        }
      } else {
        if (!run || (guest && run.guestDate !== date)) {
          run = this.data.runs[userId] = newRun(userId, date);
          if (guest) run.guestDate = date;
        }
        migrateOpeningEncounters(run);
        if (!run.startDate) run.startDate = date;
        run.month = run.startDate.slice(0, 7);
      }
      migrateDirectTraining(run);
      migrateSimplifiedPlayerStats(run);
      if (sharedDailyBoxesActive) {
        const shared = ensureSharedDailyEncounters(this.data, date);
        run.daily ||= dailyEncounterState(this.data, date, shared);
        for (const [slot, encounter] of run.daily.encounters.entries()) {
          if (!encounter.claimed && encounter.pokemon.length === 1 && shared.encounters[slot]?.pokemon.length === 3) {
            encounter.pokemon = structuredClone(shared.encounters[slot].pokemon);
          }
        }
      } else ensureLegacyDaily(run, date);
      result = await operation(run, date);
      await this.save();
    });
    await this.pending;
    return result;
  }

  publicState(run) {
    const seen = this.classic ? classicSeen(run) : null;
    const encounters = run.daily.encounters.map((encounter, slot) => {
      const selected = encounter.pokemon[encounter.selectedIndex ?? 0];
      const visiblePokemon = encounter.claimed
        ? selected ? [pokemonView(selected)] : []
        : encounter.revealed ? encounter.pokemon.map(pokemonView) : null;
      const starterRegion = encounter.kind === "classic-starter" && selected
        ? selected.speciesId === "pikachu" ? "Kanto"
          : classicStarterGroups.find(({ species }) => species.includes(selected.speciesId))?.region
        : null;
      return {
        slot,
        kind: encounter.kind,
        count: encounter.claimed ? visiblePokemon.length : encounter.pokemon.length,
        revealed: Boolean(encounter.revealed),
        claimed: encounter.claimed,
        ...(encounter.optional ? { optional: true } : {}),
        ...(encounter.skipped ? { skipped: true } : {}),
        pokemon: visiblePokemon,
        ...(encounter.revealed && !encounter.claimed && encounter.kind === "classic-starter"
          ? { starterGroups: [classicStarterGroup(run)].map(({ id, label, region, species }) => ({
              id, label, region, pokemon: species.map(classicEncounterBuild),
            })) } : {}),
        ...(encounter.revealed && !encounter.claimed && encounter.kind === "classic-location"
          ? { locations: availableClassicLocations(encounter, seen, run.daily.date) } : {}),
        ...(encounter.locationId ? { locationName: classicLocation(encounter.locationId)?.name } : {}),
        ...(starterRegion ? { locationName: "Starter", methodLabel: starterRegion } : {}),
        ...(encounter.methodLabel ? { methodLabel: encounter.methodLabel } : {}),
      };
    });
    return {
      runId: run.id,
      date: run.daily.date,
      ...(this.classic ? {
        wiped: Boolean(run.classicWipedOn),
        maxEncounterRows: classicMaxEncounterRows,
        shinyCatches: this.data.classicShinyCatches?.[run.userId] ?? 0,
        shinyCharmEarners: this.data.classicShinyCharmEarners?.[run.userId] ?? {},
      } : {}),
      ...(!this.classic ? { money: run.money, inventory: { ...run.inventory }, purchasedUnique: [...run.purchasedUnique] } : {}),
      roster: run.roster.map((pokemon) => ({
        ...pokemonView(pokemon),
        ...(this.classic ? {
          ...pokemonEncounterOrigin(pokemon),
          metBaseChance: Number.isFinite(pokemon.metChance) ? undefined : highestClassicEncounterChance(pokemon.speciesId, pokemon.metLocation, pokemon.metRegion),
          moveIds: [...new Set([...classicMoveIds(pokemon.speciesId), ...pokemon.moves.map(toID)])],
        } : {}),
      })),
      teamIds: [...run.teamIds],
      encounters,
      ...(this.classic ? { battleTeamSize: Math.min(run.roster.length, 6) } : {}),
      battleUnlocked: this.classic
        ? run.teamIds.length > 0 && run.teamIds.length === Math.min(run.roster.length, 6)
          && run.daily.encounters.every(({ claimed, optional }) => claimed || optional)
        : run.teamIds.length > 0,
      sharedDailyBoxesActive: !this.classic && run.daily.date >= sharedDailyBoxStartDate,
      runLifecycle: null,
    };
  }

  async get(userId) {
    return this.mutate(userId, (run) => this.publicState(run));
  }

  async classicCollection(userId) {
    return this.mutate(userId, () => structuredClone(this.data.classicCollections[userId]));
  }

  classicRankingCollections(isRanked) {
    const pending = this.pending.catch(() => {}).then(async () => {
      const runs = Object.values(this.data.runs).filter(({ userId }) => isRanked(userId));
      const olderRuns = runs.filter(({ userId }) => !this.data.classicCollections?.[userId]);
      if (olderRuns.length) {
        const archives = await this.classicCollectionArchives();
        for (const run of olderRuns) await this.ensureClassicCollection(run, archives);
        await this.save();
      }
      return runs.map(({ userId }) => {
        const collection = this.data.classicCollections[userId];
        return {
          userId,
          caught: Object.keys(collection.species),
          shinySpecies: [...new Set(Object.values(collection.shinies).map(({ species }) => species))],
          shinyCatches: this.data.classicShinyCatches[userId] ?? 0,
        };
      });
    });
    this.pending = pending;
    return pending;
  }

  classicPokemonDetails(userId, pokemonId) {
    const run = this.data.runs[userId];
    const owned = run?.roster.find(({ id }) => id === pokemonId);
    if (owned) return { ...pokemonEncounterOrigin(owned), customNickname: owned.nickname ?? null };
    const encounter = run?.daily?.encounters.find(({ claimed, pokemon }) => claimed && pokemon.some(({ id }) => id === pokemonId));
    const caught = encounter?.pokemon.find(({ id }) => id === pokemonId);
    return caught ? pokemonEncounterOrigin(caught) : null;
  }

  identifyGuest(userId) {
    this.guestIds.add(userId);
  }

  async promoteGuest(userId) {
    this.guestIds.delete(userId);
    return this.mutate(userId, (run) => {
      delete run.guestDate;
      return this.publicState(run);
    });
  }

  async revealEncounter(userId, slot, expectedDate) {
    return this.mutate(userId, (run, date) => {
      if (this.classic && expectedDate !== date) gameError("The encounter day changed. Reload to see today's encounters.", 409);
      const encounter = run.daily.encounters[slot];
      if (!encounter) gameError("Encounter not found.", 404);
      if (encounter.claimed || encounter.revealed) return this.publicState(run);
      if (encounter.kind === "classic-location" && run.daily.encounters.some(({ kind, claimed }) => kind === "classic-starter" && !claimed)) {
        gameError("Choose your starter first.", 409);
      }
      const pendingSlot = this.classic ? -1 : run.daily.encounters.findIndex((candidate) => candidate.revealed && !candidate.claimed);
      if (pendingSlot !== -1 && pendingSlot !== slot) gameError("Choose a Pokémon from the revealed encounter first.", 409);
      if (encounter.kind === "classic-location") {
        encounter.locationId = encounter.plannedLocationId;
        delete encounter.plannedLocationId;
        run.classicVisitedLocations.push(encounter.locationId);
      }
      encounter.revealed = true;
      return this.publicState(run);
    });
  }

  async classicStarterPreview(userId, slot, { date: expectedDate, action, starterGroupId }) {
    return this.mutate(userId, (run, date) => {
      const encounter = run.daily.encounters[slot];
      if (expectedDate !== date || encounter?.kind !== "classic-starter" || !encounter.revealed || encounter.claimed) {
        gameError("This starter encounter is no longer available.", 409);
      }
      if (starterGroupId !== classicStarterGroup(run).id) gameError("That starter generation is unavailable on this run.", 409);
      if (action === "open") {
        if (starterGroupId !== "gen1" || encounter.starterPreview) encounter.kantoBacks = 0;
        encounter.starterPreview = starterGroupId;
      } else if (action === "back" && starterGroupId === "gen1" && encounter.starterPreview === "gen1") {
        encounter.starterPreview = null;
        encounter.kantoBacks = (encounter.kantoBacks || 0) + 1;
        if (encounter.kantoBacks === 7) catchClassicPokemon(run, this.data, encounter, "pikachu");
      } else {
        encounter.starterPreview = null;
        encounter.kantoBacks = 0;
      }
      return this.publicState(run);
    });
  }

  async claimEncounter(userId, slot, candidateIndex = null) {
    return this.mutate(userId, (run) => {
      const encounter = run.daily.encounters[slot];
      if (!encounter) gameError("Encounter not found.", 404);
      if (encounter.claimed) return this.publicState(run);
      if (this.classic) gameError("Choose a starter or location for this encounter.");
      const legacySelection = candidateIndex === null;
      if (legacySelection) encounter.revealed = true;
      if (!encounter.revealed) gameError("Reveal this encounter before choosing a Pokémon.", 409);
      const selectedIndex = legacySelection ? 0 : Number(candidateIndex);
      if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= encounter.pokemon.length) gameError("Choose one of the revealed Pokémon.");
      const pokemon = encounter.pokemon[selectedIndex];
      if (run.roster.some((owned) => owned.encounterFamilyId === pokemon.encounterFamilyId)) gameError("That encounter conflicts with an owned Pokémon.", 409);
      encounter.claimed = true;
      encounter.selectedIndex = selectedIndex;
      run.roster.push(pokemon);
      if (pokemon.heldItemId === "leftovers") run.inventory.leftovers = (run.inventory.leftovers || 0) + 1;
      if (!this.classic && encounter.kind === "opening") {
        run.openingBatchClaimed = run.daily.encounters.every((candidate) => candidate.claimed);
      }
      return this.publicState(run);
    });
  }

  async claimClassicEncounter(userId, slot, { date: expectedDate, locationId, methodId, starterGroupId, starterSpeciesId, farewellPokemonId }) {
    return this.mutate(userId, (run, date) => {
      if (expectedDate !== date) gameError("The encounter day changed. Reload to see today's encounters.", 409);
      const encounter = run.daily.encounters[slot];
      if (!encounter) gameError("Encounter not found.", 404);
      if (encounter.claimed) return this.publicState(run);
      if (!encounter.revealed) gameError("Reveal this encounter first.", 409);
      const full = run.roster.length >= classicRosterLimit;
      if (full && !run.roster.some(({ id }) => id === farewellPokemonId)) gameError("Choose a Pokémon to say farewell to first.", 409);
      if (!full && farewellPokemonId != null) gameError("There is room in your roster now. Confirm the encounter again.", 409);
      let selected;
      let metChance;
      if (encounter.kind === "classic-starter") {
        const group = classicStarterGroup(run);
        if (group.id !== starterGroupId) gameError("Choose this run's starter generation.");
        if (starterSpeciesId !== undefined && !group.species.includes(starterSpeciesId)) gameError("Choose a starter from this run's generation.");
        selected = starterSpeciesId ?? randomChoice(group.species);
        if (starterSpeciesId === undefined) metChance = 100 / group.species.length;
      } else {
        const offered = availableClassicLocations(encounter, classicSeen(run), date);
        const method = offered.find(({ id }) => id === locationId)?.methods.find(({ id }) => id === methodId);
        if (!method) gameError("That encounter option is no longer available. Check the current odds.", 409);
        selected = rollClassicLocation(method);
        metChance = method.spawns.find(({ speciesId }) => speciesId === selected).chance;
        encounter.locationId = locationId;
        encounter.methodLabel = method.label;
      }
      if (full) {
        run.roster = run.roster.filter(({ id }) => id !== farewellPokemonId);
        run.teamIds = run.teamIds.filter((id) => id !== farewellPokemonId);
      }
      catchClassicPokemon(run, this.data, encounter, selected, metChance);
      return this.publicState(run);
    });
  }

  async setTeam(userId, teamIds) {
    return this.mutate(userId, (run) => {
      if (!Array.isArray(teamIds) || teamIds.length > 6 || new Set(teamIds).size !== teamIds.length) gameError("Choose up to six different Pokémon.");
      if (teamIds.some((id) => !run.roster.some((pokemon) => pokemon.id === id))) gameError("The team contains a Pokémon you do not own.");
      run.teamIds = [...teamIds];
      return this.publicState(run);
    });
  }

  async editClassicPokemon(userId, pokemonId, { kind, value, slot } = {}) {
    return this.mutate(userId, (run) => {
      const pokemon = run.roster.find(({ id }) => id === pokemonId);
      if (!pokemon) gameError("Pokémon not found.", 404);
      if (typeof value !== "string") gameError("Choose a valid option.");
      const species = pokemonById.get(pokemon.speciesId);
      if (kind === "nickname") {
        const nickname = value.trim();
        if (nickname.length > 24 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(nickname)) {
          gameError("Use up to 24 characters for the nickname.");
        }
        if (nickname) pokemon.nickname = nickname;
        else delete pokemon.nickname;
        const shiny = this.data.classicCollections[userId].shinies[pokemon.id];
        if (shiny) shiny.customNickname = nickname || null;
      } else if (kind === "ability") {
        const ability = [...species.ordinaryAbilities, species.hiddenAbility].find((name) => name && toID(name) === value);
        if (!ability) gameError(`That ability is unavailable to ${species.name}.`);
        pokemon.ability = ability;
      } else if (kind === "item") {
        if (value && !classicHeldItemIds.has(value)) gameError("Choose an available held item.");
        pokemon.heldItemId = value || null;
      } else if (kind === "move") {
        if (!Number.isInteger(slot) || slot < 0 || slot >= pokemon.moves.length) gameError("Choose a valid move slot.");
        const moves = pokemon.moves.map(toID);
        if (moves[slot] === value) return this.publicState(run);
        if (!classicMoveIds(species.id).includes(value) || moves.includes(value)) gameError(`Choose a move ${species.name} can learn that it doesn't already know.`);
        pokemon.moves[slot] = Dex.moves.get(value).name;
      } else {
        gameError("Choose a nickname, ability, held item, or move to change.");
      }
      return this.publicState(run);
    });
  }

  async buy(userId, itemId, quantity = 1) {
    return this.mutate(userId, (run) => {
      const item = itemById.get(itemId);
      quantity = Number(quantity);
      if (!item) gameError("Item not found.", 404);
      if (item.group !== "Held Items") gameError("Training changes are purchased directly from the PC.", 409);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) gameError("Choose a quantity from 1 to 999.");
      if (item.purchaseLimit === 1 && (run.purchasedUnique.includes(item.id) || quantity !== 1)) gameError(`${item.name} may only be purchased once per run.`, 409);
      const cost = item.price * quantity;
      if (run.money < cost) gameError("You do not have enough coins.", 409);
      run.money -= cost;
      run.inventory[item.id] = (run.inventory[item.id] || 0) + quantity;
      if (item.purchaseLimit === 1) run.purchasedUnique.push(item.id);
      return this.publicState(run);
    });
  }

  async equip(userId, pokemonId, itemId, sourcePokemonId = null) {
    return this.mutate(userId, (run) => {
      const pokemon = run.roster.find((candidate) => candidate.id === pokemonId);
      const item = itemById.get(itemId);
      if (!pokemon) gameError("Pokémon not found.", 404);
      if (!item || item.group !== "Held Items") gameError("That is not a held item.");
      if (pokemon.heldItemId === itemId) gameError(`${pokemon.name} is already holding ${item.name}.`, 409);
      if (sourcePokemonId) {
        const source = run.roster.find((candidate) => candidate.id === sourcePokemonId);
        if (!source || source.id === pokemon.id || source.heldItemId !== itemId) gameError(`The selected Pokémon is no longer holding ${item.name}.`, 409);
        source.heldItemId = null;
      } else if (availableItemCount(run, itemId, pokemon.id) < 1) {
        gameError(`No unequipped ${item.name} is available.`, 409);
      }
      pokemon.heldItemId = itemId;
      return this.publicState(run);
    });
  }

  async unequip(userId, pokemonId) {
    return this.mutate(userId, (run) => {
      const pokemon = run.roster.find((candidate) => candidate.id === pokemonId);
      if (!pokemon) gameError("Pokémon not found.", 404);
      if (!pokemon.heldItemId) gameError(`${pokemon.name} is not holding an item.`, 409);
      pokemon.heldItemId = null;
      return this.publicState(run);
    });
  }

  async applyBattleItemAcquisitions(userId, battleId, acquisitions = []) {
    return this.mutate(userId, (run) => {
      run.settledItemBattleIds ||= [];
      if (run.settledItemBattleIds.includes(battleId)) return this.publicState(run);
      for (const acquisition of acquisitions) {
        const pokemon = run.roster.find((candidate) => candidate.id === acquisition.pokemonId);
        const item = itemById.get(acquisition.itemId);
        if (!pokemon || pokemon.heldItemId || !item || item.group !== "Held Items") continue;
        run.inventory[item.id] = (run.inventory[item.id] || 0) + 1;
        pokemon.heldItemId = item.id;
      }
      run.settledItemBattleIds.push(battleId);
      return this.publicState(run);
    });
  }

  async settleBattle(userId, battleId, { acquisitions = [], faintedPokemonIds = [], won = false, battleDate } = {}) {
    return this.mutate(userId, async (run, date) => {
      if (this.classic && battleDate && run.startDate > battleDate) return this.publicState(run);
      run.settledBattleIds ||= [];
      if (run.settledBattleIds.includes(battleId)) return this.publicState(run);
      for (const acquisition of this.classic ? [] : acquisitions) {
        const pokemon = run.roster.find((candidate) => candidate.id === acquisition.pokemonId);
        const item = itemById.get(acquisition.itemId);
        if (!pokemon || pokemon.heldItemId || !item || item.group !== "Held Items") continue;
        run.inventory[item.id] = (run.inventory[item.id] || 0) + 1;
        pokemon.heldItemId = item.id;
      }
      if (this.classic || date < sharedDailyBoxStartDate) {
        const fainted = new Set(faintedPokemonIds);
        run.roster = run.roster.filter((pokemon) => !fainted.has(pokemon.id));
        run.teamIds = run.teamIds.filter((id) => !fainted.has(id));
        if (won && !this.classic) run.money += victoryReward;
      }
      run.settledBattleIds.push(battleId);
      if (this.classic && !won) {
        const wipedOn = battleDate || date;
        run.classicWipedOn = wipedOn;
        await this.archiveRun(run, "loss", wipedOn, { battleId });
        if (wipedOn < date) {
          const fresh = nextClassicRun(run, date);
          ensureClassicDaily(fresh, date);
          this.data.runs[userId] = fresh;
          return this.publicState(fresh);
        }
        run.roster = [];
        run.teamIds = [];
        run.daily = { date, locationVersion: 2, encounters: [] };
      }
      return this.publicState(run);
    }, { priorDayFaints: this.classic ? faintedPokemonIds : [] });
  }

  async resetAfterWipe(userId, battleId) {
    return this.mutate(userId, async (run, date) => {
      if (run.resetFromBattleId === battleId) return this.publicState(run);
      if (date < sharedDailyBoxStartDate) {
        await this.archiveRun(run, "loss", date);
        const replacement = newRun(userId, nextGameDate(date));
        if (run.guestDate) replacement.guestDate = run.guestDate;
        replacement.resetFromBattleId = battleId;
        replacement.daily = { date: run.daily.date, encounters: [] };
        this.data.runs[userId] = replacement;
        return this.publicState(replacement);
      }
      run.resetFromBattleId = battleId;
      return this.publicState(run);
    });
  }

  async restoreArchivedLoss(userId, date, rollbackKey) {
    return this.mutate(userId, async (run) => {
      this.data.oneTimeRollbacks ||= {};
      if (this.data.oneTimeRollbacks[rollbackKey]) {
        return { applied: false, state: this.publicState(run) };
      }
      let archivedRun = null;
      for (const name of await readdir(this.archiveDirectory).catch((error) => {
        if (error.code === "ENOENT") return [];
        throw error;
      })) {
        if (!name.endsWith(".json.gz")) continue;
        try {
          const archive = JSON.parse((await gunzipAsync(await readFile(path.join(this.archiveDirectory, name)))).toString("utf8"));
          if (archive.reason !== "loss" || archive.resetDate !== date || archive.run?.userId !== userId) continue;
          if (!archivedRun || String(archive.createdAt || archive.run?.createdAt || "").localeCompare(String(archivedRun.createdAt || archivedRun.run?.createdAt || "")) > 0) {
            archivedRun = archive;
          }
        } catch (error) {
          console.error(`Could not inspect archived run ${name} for rollback:`, error);
        }
      }
      if (!archivedRun?.run) throw new Error(`No archived loss was found for ${userId} on ${date}.`);
      const restored = structuredClone(archivedRun.run);
      this.data.runs[userId] = restored;
      this.data.oneTimeRollbacks[rollbackKey] = {
        userId,
        date,
        restoredRunId: restored.id,
        archiveId: archivedRun.archiveId || null,
        appliedAt: new Date().toISOString(),
      };
      return { applied: true, state: this.publicState(restored) };
    });
  }

  async resetForTesting(userId) {
    return this.mutate(userId, async (run, date) => {
      if (this.classic) {
        const replacement = nextClassicRun(run, date);
        ensureClassicDaily(replacement, date);
        this.data.runs[userId] = replacement;
        return this.publicState(replacement);
      }
      if (date < sharedDailyBoxStartDate) await this.archiveRun(run, "developer", date);
      const replacement = newRun(userId, date);
      if (date >= sharedDailyBoxStartDate) replacement.daily = dailyEncounterState(this.data, date);
      else ensureLegacyDaily(replacement, date);
      if (run.guestDate) replacement.guestDate = date;
      this.data.runs[userId] = replacement;
      return this.publicState(replacement);
    });
  }

  async expireForTesting(userId) {
    return this.mutate(userId, (run, date) => {
      const replacement = newRun(userId, date);
      if (date >= sharedDailyBoxStartDate) replacement.daily = dailyEncounterState(this.data, date);
      else ensureLegacyDaily(replacement, date);
      this.data.runs[userId] = replacement;
      return this.publicState(replacement);
    });
  }

  async acknowledgeRunReset(userId) {
    return this.mutate(userId, (run) => {
      run.resetNotice = null;
      return this.publicState(run);
    });
  }

  async useTrainingItem(userId, pokemonId, itemId, options = {}) {
    return this.mutate(userId, (run) => {
      let pokemon = run.roster.find((candidate) => candidate.id === pokemonId);
      const item = itemById.get(itemId);
      if (!pokemon) gameError("Pokémon not found.", 404);
      if (!item || !["Training Items", "TMs"].includes(item.group)) gameError("That item cannot be used for training.");
      if (retiredPlayerStatEffects.has(item.effect)) gameError("IVs, EVs, and natures are no longer part of player Pokémon.", 409);
      if ((run.inventory[item.id] || 0) < 1) gameError(`You do not own ${item.name}.`, 409);
      let used = 1;
      if (item.effect === "ability-capsule") {
        const species = pokemonById.get(pokemon.speciesId);
        const choices = species.ordinaryAbilities.filter((ability) => ability !== pokemon.ability);
        if (!choices.length) gameError(`Ability Capsule cannot change ${pokemon.name}'s ability.`, 409);
        const requested = options.ability && choices.includes(options.ability) ? options.ability : choices.length === 1 ? choices[0] : null;
        if (!requested) gameError("Choose an ordinary ability.");
        pokemon.ability = requested;
      } else if (item.effect === "ability-patch") {
        const hidden = pokemonById.get(pokemon.speciesId).hiddenAbility;
        if (!hidden || pokemon.ability === hidden) gameError(`Ability Patch cannot change ${pokemon.name}'s ability.`, 409);
        pokemon.ability = hidden;
      } else if (item.effect === "rotom") {
        const forms = ["rotom", "rotomheat", "rotomwash", "rotomfrost", "rotomfan", "rotommow"];
        const target = String(options.form || "");
        if (!pokemon.speciesId.startsWith("rotom") || !forms.includes(target)) gameError("Choose a valid Rotom form.");
        if (pokemon.speciesId === target) gameError("Rotom already has that form.", 409);
        pokemon = this.changeForm(run, pokemon, target);
      } else if (item.effect === "form") {
        const target = pokemonById.get(item.target);
        if (!target || target.encounterFamilyId !== pokemon.encounterFamilyId) gameError(`${item.name} cannot be used on ${pokemon.name}.`, 409);
        if (pokemon.speciesId === target.id) gameError(`${pokemon.name} already has that form.`, 409);
        pokemon = this.changeForm(run, pokemon, target.id);
      } else if (item.effect === "tm") {
        const slot = Number(options.slot);
        if (!learnableMoveIds(pokemon.speciesId).includes(item.moveId)) gameError(`${pokemon.name} cannot learn ${item.move}.`, 409);
        if (pokemon.moves.some((move) => toID(move) === item.moveId)) gameError(`${pokemon.name} already knows ${item.move}.`, 409);
        if (!Number.isInteger(slot) || slot < 0 || slot >= pokemon.moves.length) gameError("Choose a move to replace.");
        pokemon.moves[slot] = item.move;
      }
      run.inventory[item.id] -= used;
      if (run.inventory[item.id] <= 0) delete run.inventory[item.id];
      return this.publicState(run);
    });
  }

  async quoteTrainingBuild(userId, pokemonId, proposed) {
    return this.mutate(userId, (run) => {
      const pokemon = run.roster.find((candidate) => candidate.id === pokemonId);
      if (!pokemon) gameError("Pokémon not found.", 404);
      return buildTrainingQuote(pokemon, proposed);
    });
  }

  async applyTrainingBuild(userId, pokemonId, proposed, expectedCost, idempotencyKey) {
    return this.mutate(userId, (run) => {
      if (!idempotencyKey || typeof idempotencyKey !== "string" || idempotencyKey.length > 100) gameError("A valid training transaction key is required.");
      run.trainingTransactions ||= [];
      if (run.trainingTransactions.includes(idempotencyKey)) return { state: this.publicState(run), applied: false };
      const pokemon = run.roster.find((candidate) => candidate.id === pokemonId);
      if (!pokemon) gameError("Pokémon not found.", 404);
      const quote = buildTrainingQuote(pokemon, proposed);
      if (Number(expectedCost) !== quote.total) gameError("The training price changed. Review the updated total and try again.", 409);
      if (!quote.changed) gameError("Make at least one training change.", 409);
      if (run.money < quote.total) gameError("You do not have enough coins.", 409);
      run.money -= quote.total;
      const previousId = pokemon.id;
      const species = pokemonById.get(quote.build.speciesId);
      Object.assign(pokemon, quote.build, {
        id: species.id,
        name: species.name,
        spriteId: species.spriteId,
        types: [...species.types],
        encounterFamilyId: species.encounterFamilyId,
      });
      run.teamIds = run.teamIds.map((id) => id === previousId ? pokemon.id : id);
      run.trainingTransactions.push(idempotencyKey);
      if (run.trainingTransactions.length > 100) run.trainingTransactions.splice(0, run.trainingTransactions.length - 100);
      return { state: this.publicState(run), quote, applied: true };
    });
  }

  changeForm(run, pokemon, speciesId) {
    const species = pokemonById.get(speciesId);
    const previousId = pokemon.id;
    Object.assign(pokemon, {
      id: species.id,
      speciesId: species.id,
      name: species.name,
      spriteId: species.spriteId,
      types: [...species.types],
      encounterFamilyId: species.encounterFamilyId,
      moves: defaultMoves(species.id),
    });
    run.teamIds = run.teamIds.map((id) => id === previousId ? pokemon.id : id);
    return pokemon;
  }

  async battleTeam(userId, partyIds, leadId) {
    return this.mutate(userId, (run) => {
      if (this.classic && !run.daily.encounters.every(({ claimed, optional }) => claimed || optional)) {
        gameError("Finish today's encounters before battling.", 409);
      }
      if (!Array.isArray(partyIds) || partyIds.length < 1 || partyIds.length > 6 || new Set(partyIds).size !== partyIds.length) gameError("Choose between one and six different Pokémon.");
      if (this.classic && partyIds.length !== Math.min(run.roster.length, 6)) {
        gameError(run.roster.length >= 6 ? "Choose exactly six different Pokémon." : "Bring every Pokémon you have left.");
      }
      if (partyIds.some((id) => !run.teamIds.includes(id))) gameError("The battle party must use your current team.");
      if (!partyIds.includes(leadId)) gameError("The selected lead must be in the party.");
      const ordered = [leadId, ...partyIds.filter((id) => id !== leadId)];
      const speciesCounts = new Map();
      return ordered.map((id) => {
        const pokemon = run.roster.find((candidate) => candidate.id === id);
        const duplicateNumber = (speciesCounts.get(pokemon.speciesId) || 0) + 1;
        speciesCounts.set(pokemon.speciesId, duplicateNumber);
        return {
          name: this.classic && duplicateNumber > 1 ? `${pokemon.name} ${duplicateNumber}` : pokemon.name,
          species: pokemonById.get(pokemon.speciesId).showdownName,
          ability: pokemon.ability,
          item: pokemon.heldItemId ? itemById.get(pokemon.heldItemId)?.name || "" : "",
          nature: implicitPlayerNature,
          gender: pokemon.gender,
          shiny: pokemon.shiny,
          ...(this.classic && pokemon.metLocation ? { nuzzleOrigin: pokemonEncounterOrigin(pokemon) } : {}),
          ...(this.classic && pokemon.nickname ? { nuzzleNickname: pokemon.nickname } : {}),
          level: pokemon.level,
          ivs: { ...implicitPlayerIvs },
          evs: { ...implicitPlayerEvs },
          moves: [...pokemon.moves],
        };
      });
    });
  }
}

export function publicContent({ classic = false } = {}) {
  if (classic) return {
    pokemon: [...pokemonCatalog.filter(({ id }) => isClassicSpecies(id)), ...classicRetiredFinals],
    abilities: abilityCatalog,
    items: nuzzleHeldItems(),
    moves: Dex.moves.all().filter((move) => move.exists && !move.isMax && !move.isZ && !boostsEvasion(move))
      .map(({ id, name, type, category, basePower, accuracy, shortDesc, desc }) => ({
        id, name, type, category, power: basePower, accuracy, description: shortDesc || desc,
      })),
  };
  return {
    pokemon: pokemonCatalog,
    abilities: abilityCatalog,
    items: itemCatalog.filter((item) => !retiredPlayerStatEffects.has(item.effect)),
    startingMoney,
  };
}
