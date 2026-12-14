import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { boardLines, matchLine, qualifyingBoardLines } from "../frontend/nuzzle-lines.js";
import { supplementalSpeciesFacts } from "./nuzzle-species-facts.js";
import { pokemonSetView } from "./pokemon-set-view.js";
import { itemCatalog } from "./content.js";
import { generateBoardDefaultMoves } from "./movesets.js";
import { boostsEvasion, canLearnHiddenPower, isHiddenPower, nuzzleMove } from "./move-rules.js";

const { Dex, toID } = createRequire(import.meta.url)("pokemon-showdown");
export const boardRulesVersion = 6;
const excludedTags = new Set(["Sub-Legendary", "Restricted Legendary", "Mythical", "Ultra Beast"]);
const excludedPlayerSpecies = new Set(["shedinja", "ragingbolt", "walkingwake", "gougingfire"]);
const specialPlayerPicks = new Set([
  "articuno", "zapdos", "moltres", "mew", "celebi", "jirachi", "uxie", "mesprit", "azelf",
  "phione", "manaphy", "shaymin", "victini", "meloetta", "diancie", "typenull", "silvally",
]);
const excludedPlayerMoves = new Set([
  "stockpile", "swordsdance", "nastyplot", "dragondance", "quiverdance", "shellsmash",
  "filletaway", "bulkup", "calmmind", "irondefense", "acidarmor", "barrier", "amnesia", "cosmicpower",
]);
const heldItems = itemCatalog.filter(({ group, id }) => group === "Held Items" && !Dex.items.get(id).forcedForme);
const types = Dex.types.names().filter((type) => type !== "Stellar");
const shapes = [null, "Head only", "Serpentine", "Head and legs", "Head and arms", "Blob", "Bipedal with tail", "Head and base", "Quadruped", "Single pair of wings", "Tentacles", "Multiple bodies", "Bipedal without tail", "Multiple wings", "Insectoid"];
const growthRates = [null, "Slow", "Medium Fast", "Fast", "Medium Slow", "Erratic", "Fluctuating"];
const fossils = new Set([138, 139, 140, 141, 142, 345, 346, 347, 348, 408, 409, 410, 411, 564, 565, 566, 567, 696, 697, 698, 699, 880, 881, 882, 883]);
const starterRoots = new Set([1, 4, 7, 152, 155, 158, 252, 255, 258, 387, 390, 393, 495, 498, 501, 650, 653, 656, 722, 725, 728, 810, 813, 816, 906, 909, 912]);
const pikaClones = new Set([183, 311, 312, 417, 587, 702, 777, 877, 921, 922, 923]);
const additionalPikaClones = new Set(["pichu", "pikachu", "raichu", "raichualola", "mimikyu", "makuhita"]);
const pseudos = new Set([149, 248, 373, 376, 445, 635, 706, 784, 887, 998]);
const abilityImmunities = {
  Ground: ["Levitate", "Earth Eater"],
  Electric: ["Volt Absorb", "Lightning Rod", "Motor Drive"],
  Fire: ["Flash Fire", "Well-Baked Body"],
  Water: ["Water Absorb", "Storm Drain", "Dry Skin"],
  Grass: ["Sap Sipper"],
};

export function nuzzleLearnset(speciesId) {
  const species = Dex.species.get(speciesId);
  if (canLearnHiddenPower(species)) return [nuzzleMove(Dex.moves.get("hiddenpower"))];
  return [...new Set(Dex.species.getFullLearnset(species.id).flatMap(({ learnset }) => Object.keys(learnset)))]
    .map((id) => Dex.moves.get(id))
    .filter((move) => move.exists && !move.isMax && !move.isZ && move.id !== "struggle"
      && !excludedPlayerMoves.has(move.id) && !boostsEvasion(move) && !isHiddenPower(move)
      && (move.id !== "tailglow" || species.id !== "manaphy")
      && (move.id !== "curse" || species.types.includes("Ghost")));
}

function evolutionChain(species) {
  const ancestors = [];
  for (let prevo = species.prevo; prevo; prevo = Dex.species.get(prevo).prevo) {
    ancestors.push(Dex.species.get(prevo));
  }
  return ancestors;
}

function evolutionMethod(species) {
  if (!species.prevo) return null;
  if (species.evoType === "useItem") return /stone$/i.test(species.evoItem) ? "stone" : "item";
  return ({ trade: "trade", levelFriendship: "friendship", levelHold: "held item",
    levelMove: "known move", levelExtra: "special condition", other: "special condition" })[species.evoType] || "level";
}

function collectFacts(species, moves, abilities) {
  const facts = [];
  const add = (family, label) => facts.push({ id: `${family}:${label}`, family, label });
  const name = species.baseSpecies.normalize("NFD").replace(/[^a-z]/gi, "").toUpperCase();
  add("starts", `Starts with ${name[0]}`);
  add("ends", `Ends with ${name.at(-1)}`);
  add("length", `${name.length} letters`);
  add("gen", `Gen ${species.gen}`);
  for (const type of species.types) add("type", `${type} type`);
  for (const [field, family, unit, thresholds] of [
    ["heightm", "height", "m", [0.5, 1, 1.5, 2, 3]],
    ["weightkg", "weight", "kg", [5, 10, 25, 50, 100, 200]],
    ["bst", "bst", " BST", [300, 400, 450, 500, 550, 600]],
  ]) {
    for (const n of thresholds) {
      if (species[field] !== n) add(family, `${species[field] > n ? "Over" : "Under"} ${n}${unit}`);
    }
  }
  for (const move of moves) add("learns", `Learns ${move.name}`);
  for (const ability of abilities) add("ability", ability.name);
  for (const group of species.eggGroups) add("egg", `${group} egg group`);
  if (species.color) add("color", `${species.color} color`);
  const { shape, growth } = supplementalSpeciesFacts(species.num);
  if (shape && !species.forme) add("shape", `Shape: ${shapes[shape]}`);
  if (growth) add("growth", `${growthRates[growth]} growth`);
  const max = Math.max(...Object.values(species.baseStats));
  for (const [stat, label] of Object.entries({ hp: "HP", atk: "Attack", def: "Defense", spa: "Sp. Atk", spd: "Sp. Def", spe: "Speed" })) {
    if (species.baseStats[stat] === max) add("stat", `Top stat: ${label}`);
  }
  add("typeCount", species.types.length === 1 ? "Mono type" : "Dual type");
  for (const type of types) {
    const effect = Dex.getEffectiveness(type, species);
    const immune = !Dex.getImmunity(type, species);
    if (!immune && effect > 0) add("weak", `Weak to ${type}`);
    if (!immune && effect < 0) add("resist", `Resists ${type}`);
    if (immune || abilities.some(({ name }) => abilityImmunities[type]?.includes(name)
      || (name === "Wonder Guard" && effect <= 0))) add("immune", `Immune to ${type}`);
  }
  const ancestors = evolutionChain(species);
  const evolutions = species.evos;
  const stage = ["First stage", "Second stage", "Third stage"][ancestors.length];
  if (!ancestors.length && !evolutions.length) add("stage", "No evolution line");
  else if (stage) add("stage", stage);
  if (evolutions.length) add("stage", "Not fully evolved");
  if (evolutions.length > 1 || ancestors[0]?.evos.length > 1) add("branch", "Branch evolution");
  const method = evolutionMethod(species);
  if (method) add("evolution", `Evolved by ${method}`);
  if (species.tags.includes("Paradox")) add("paradox", "Paradox");
  if (fossils.has(species.num)) add("fossil", "Fossil");
  if (starterRoots.has(ancestors.at(-1)?.num ?? species.num)) add("starter", "Starter line");
  if (pseudos.has(species.num)) add("pseudo", "Pseudo-legendary");
  if (pikaClones.has(species.num) || additionalPikaClones.has(species.id)) add("pika", "Pika clone");
  if (ancestors[0]?.id === "eevee") add("eevee", "Eeveelution");
  const gender = { N: "Genderless", M: "Male-exclusive", F: "Female-exclusive" }[species.gender];
  if (gender) add("gender", gender);
  return facts;
}

let content;
function boardContent() {
  if (content) return content;
  const speciesList = Dex.species.all().filter((species) => species.num > 0 && species.gen <= 9
    && [null, "Past", "LGPE"].includes(species.isNonstandard) && !species.battleOnly
    && !species.isMega && !species.isPrimal && !species.isCosmeticForme && !species.requiredItem
    && !species.requiredItems?.length && !species.requiredMove && !species.changesFrom
    && !species.forme.split("-").includes("Totem") && !excludedPlayerSpecies.has(species.id)
    && (specialPlayerPicks.has(species.id)
      || ![...species.tags, ...Dex.species.get(species.baseSpecies).tags].some((tag) => excludedTags.has(tag))));
  const sets = new Map();
  const clues = new Map();
  const catalog = [];
  const moveCatalog = new Map();
  const items = heldItems;
  for (const species of speciesList.sort((a, b) => a.num - b.num || Number(Boolean(a.forme)) - Number(Boolean(b.forme)) || a.name.localeCompare(b.name))) {
    const moves = nuzzleLearnset(species.id);
    if (!moves.length) continue;
    const set = { species: species.name, ability: species.abilities[0], level: 100, moves: [] };
    const moveIds = moves.map(({ id }) => id);
    const abilities = [...new Set([species.abilities[0], species.abilities[1], species.unreleasedHidden ? null : species.abilities.H].filter(Boolean))]
      .map((name) => Dex.abilities.get(name));
    const abilityOptions = abilities.map(({ id, name, shortDesc, desc }) => ({ id, name, description: shortDesc || desc }));
    sets.set(species.id, { set, allowed: new Set(moveIds), abilities: new Map(abilityOptions.map(({ id, name }) => [id, name])) });
    catalog.push({
      ...pokemonSetView(set),
      moveIds,
      defaultMoves: generateBoardDefaultMoves(species, moves),
      abilityOptions,
      number: species.num,
      family: toID(species.baseSpecies),
    });
    for (const { id, name, type, category, basePower, accuracy, shortDesc, desc } of moves) {
      if (!moveCatalog.has(id)) {
        moveCatalog.set(id, { id, name, type, category, power: basePower, accuracy, description: shortDesc || desc });
      }
    }
    for (const { id, family, label } of collectFacts(species, moves, abilities)) {
      if (!clues.has(id)) clues.set(id, { family, label, candidates: [] });
      clues.get(id).candidates.push(species.id);
    }
  }
  const families = new Map();
  for (const clue of clues.values()) {
    if (clue.candidates.length < 6 || clue.candidates.length > catalog.length * 0.82) continue;
    if (!families.has(clue.family)) families.set(clue.family, []);
    families.get(clue.family).push(clue);
  }
  return content = {
    catalog, sets, families,
    moveCatalog: [...moveCatalog.values()].sort((a, b) => a.name.localeCompare(b.name)),
    items, itemsById: new Map(items.map((item) => [item.id, item])),
    familyById: new Map(catalog.map(({ id, family }) => [id, family])),
  };
}

export function nuzzleCatalog() {
  return boardContent().catalog;
}

export function nuzzleMoveCatalog() {
  return boardContent().moveCatalog;
}

export function nuzzleHeldItems() {
  return heldItems;
}

export function refreshPikaCloneTile(board) {
  const tile = board.cells.find(({ label }) => label === "Pika clone");
  if (!tile) return board;
  const [{ candidates }] = boardContent().families.get("pika");
  if (tile.candidates.length === candidates.length && tile.candidates.every((id, i) => id === candidates[i])) return board;
  return { ...board, cells: board.cells.map((cell) => cell === tile ? { ...cell, candidates } : cell) };
}

export function generateBoard(date) {
  const { families, familyById } = boardContent();
  const entries = [...families.values()];
  let counter = 0;
  const pick = (options) => options[createHash("sha256").update(`${date}:${counter++}`).digest().readUInt32LE() % options.length];
  for (let attempt = 0; attempt < 1000; attempt++) {
    const cells = [];
    for (let i = 0; i < 36; i++) {
      const touching = boardLines.filter((line) => line.cells.includes(i));
      const groups = entries.map((group) => group.filter((clue) => !cells.includes(clue)
        && touching.every(({ cells: indexes }) => indexes.filter((j) => cells[j]?.family === clue.family).length === 0)
        && (clue.candidates.length >= 18 || touching.every(({ cells: indexes }) =>
          indexes.filter((j) => cells[j]?.candidates.length < 18).length < 2)))).filter((group) => group.length);
      if (!groups.length) break;
      cells.push(pick(pick(groups)));
    }
    if (cells.length !== 36) continue;
    const candidateFamilies = cells.map((cell) => [...new Set(cell.candidates.map((id) => familyById.get(id)))]);
    if (boardLines.every(({ cells: indexes }) => matchLine(indexes, candidateFamilies))) {
      return { id: date, version: boardRulesVersion, cells: cells.map(({ label, candidates }) => ({ label, candidates })) };
    }
  }
  throw new Error("Could not generate a playable board.");
}

export function nuzzleBattleTeam(board, partyIds, leadId, movesBySpecies, optionsBySpecies = {}) {
  const { sets, familyById, itemsById } = boardContent();
  if (!Array.isArray(partyIds) || partyIds.length !== 6 || partyIds.some((id) => !sets.has(id))
    || new Set(partyIds.map((id) => familyById.get(id))).size !== 6 || !partyIds.includes(leadId)) {
    throw Object.assign(new Error("Choose six distinct Pokémon and select a lead."), { statusCode: 400 });
  }
  const playerTeam = [leadId, ...partyIds.filter((id) => id !== leadId)].map((id) => {
    const { set, allowed, abilities } = sets.get(id);
    const moves = movesBySpecies?.[id];
    if (!Array.isArray(moves) || moves.length < 1 || moves.length > 4
      || new Set(moves).size !== moves.length || moves.some((move) => !allowed.has(move))) {
      throw Object.assign(new Error(`Choose one to four different allowed moves for ${set.species}.`), { statusCode: 400 });
    }
    const abilityId = optionsBySpecies?.[id]?.ability ?? toID(set.ability);
    const itemId = optionsBySpecies?.[id]?.item ?? "";
    if (!abilities.has(abilityId)) {
      throw Object.assign(new Error(`Choose an allowed ability for ${set.species}.`), { statusCode: 400 });
    }
    if (itemId !== "" && !itemsById.has(itemId)) {
      throw Object.assign(new Error(`Choose an allowed held item for ${set.species}.`), { statusCode: 400 });
    }
    return { ...set, ability: abilities.get(abilityId), item: itemsById.get(itemId)?.name || "", moves: [...moves] };
  });
  return {
    playerTeam,
    nuzzleBoard: board.cells.map(({ label }) => label),
    nuzzleLines: qualifyingBoardLines(board.cells, partyIds),
  };
}
