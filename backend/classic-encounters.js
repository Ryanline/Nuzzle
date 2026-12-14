import { createHash, randomInt } from "node:crypto";
import { createRequire } from "node:module";
import { pokemonById } from "./content.js";
// The expansion combines a pinned set of main-series wild encounter tables
// with PokéAPI's Johto Safari Zone and Pokéarth's map images.
// https://github.com/Scotts-Thoughts/pokemon-data/tree/96107bb60fc031b699602483ce67fe201443af1d/encounters/by_location
// https://github.com/PokeAPI/pokeapi/tree/5787c890a4d0650e4c624bf1d17e5e7286b4500c/data/v2/csv
import expandedLocations from "../other/data/classic-locations.json" with { type: "json" };
import { isClassicSpecies } from "./classic-rules.js";
import { generateBoardDefaultMoves } from "./movesets.js";
import { nuzzleLearnset } from "./nuzzle-board.js";
import { classicPokemonMatchups, pokemonSetView } from "./pokemon-set-view.js";

const { Dex } = createRequire(import.meta.url)("pokemon-showdown");

export const classicRosterLimit = 24;
export const classicStarterGroups = [
  { id: "gen1", label: "Gen 1", region: "Kanto", species: ["venusaur", "charizard", "blastoise"] },
  { id: "gen2", label: "Gen 2", region: "Johto", species: ["meganium", "typhlosion", "feraligatr"] },
  { id: "gen3", label: "Gen 3", region: "Hoenn", species: ["sceptile", "blaziken", "swampert"] },
  { id: "gen4", label: "Gen 4", region: "Sinnoh", species: ["torterra", "infernape", "empoleon"] },
];

// Each table uses one game's standard walking encounters. Odds are carried to
// the Gen 1–4 final forms, combined when multiple spawns evolve into the same
// Pokémon, and split evenly when a spawn can reach multiple final forms.
const originalLocations = [
  ["mt-moon", "Mt. Moon", "Kanto", "FireRed - 1F", "kanto-frlg/42-1f",
    { crobat: 69, golem: 25, parasect: 5, clefable: 1 }],
  ["route-102", "Route 102", "Hoenn", "Emerald - Grass", "hoenn-em/2",
    { beautifly: 15, dustox: 15, mightyena: 30, ludicolo: 20, linoone: 15, gardevoir: 2, gallade: 2, shiftry: 1 }],
  ["route-29", "Route 29", "Johto", "HeartGold - Day", "johto-hgss/1",
    { pidgeot: 55, furret: 40, raticate: 5 }],
  ["route-203", "Route 203", "Sinnoh", "Platinum - Day", "sinnoh-pt/3",
    { staraptor: 35, bibarel: 25, luxray: 25, alakazam: 15 }],
  ["viridian-forest", "Viridian Forest", "Kanto", "FireRed - Grass", "kanto-frlg/40",
    { butterfree: 45, beedrill: 50, raichu: 5 }],
  ["ilex-forest", "Ilex Forest", "Johto", "HeartGold - Day", "johto-hgss/32",
    { butterfree: 90, crobat: 5, parasect: 5 }],
  ["petalburg-woods", "Petalburg Woods", "Hoenn", "Emerald - Grass", "hoenn-em/51",
    { mightyena: 30, beautifly: 22.5, dustox: 22.5, breloom: 15, swellow: 5, slaking: 5 }],
  ["eterna-forest", "Eterna Forest", "Sinnoh", "Platinum - Day", "sinnoh-pt/42",
    { roserade: 40, lopunny: 24, bibarel: 10, beautifly: 11, dustox: 11, gengar: 4 }],
  ["union-cave", "Union Cave", "Johto", "HeartGold - 1F", "johto-hgss/31-1f",
    { golem: 30, sandslash: 30, crobat: 25, raticate: 10, steelix: 5 }],
  ["route-38", "Route 38", "Johto", "HeartGold - Day", "johto-hgss/10",
    { raticate: 60, magnezone: 20, farfetchd: 10, miltank: 5, tauros: 4, granbull: 1 }],
  ["granite-cave", "Granite Cave", "Hoenn", "Emerald - B1F", "hoenn-em/53-b1f",
    { aggron: 40, crobat: 30, alakazam: 10, hariyama: 10, sableye: 10 }],
  ["route-110", "Route 110", "Hoenn", "Emerald - Grass", "hoenn-em/10",
    { manectric: 30, mightyena: 20, minun: 15, swalot: 15, vileplume: 5, bellossom: 5, pelipper: 8, plusle: 2 }],
  ["oreburgh-mine", "Oreburgh Mine", "Sinnoh", "Platinum - 1F", "sinnoh-pt/37-1f",
    { golem: 65, crobat: 25, steelix: 10 }],
  ["route-206", "Route 206", "Sinnoh", "Platinum - Day", "sinnoh-pt/6",
    { golem: 30, rapidash: 30, machamp: 20, gliscor: 20 }],
  ["power-plant", "Power Plant", "Kanto", "FireRed - Walking", "kanto-frlg/52",
    { magnezone: 40, electrode: 30, raichu: 25, electivire: 5 }],
  ["pokemon-mansion", "Pokémon Mansion", "Kanto", "FireRed - 1F", "kanto-frlg/54-1f",
    { raticate: 45, weezing: 35, arcanine: 15, muk: 5 }],
  ["safari-zone", "Safari Zone", "Kanto", "FireRed - Area 1", "kanto-frlg/51-area1",
    { nidoking: 30, exeggutor: 20, rhyperior: 20, venomoth: 15, nidoqueen: 5, parasect: 5, scizor: 4, blissey: 1 }],
  ["route-8", "Route 8", "Kanto", "FireRed - Grass", "kanto-frlg/8",
    { pidgeot: 30, persian: 30, arbok: 20, arcanine: 20 }],
  ["route-12", "Route 12", "Kanto", "FireRed - Grass", "kanto-frlg/12",
    { vileplume: 20, bellossom: 20, pidgeot: 30, venomoth: 30 }],
  ["burned-tower", "Burned Tower", "Johto", "HeartGold - 1F", "johto-hgss/37-1f",
    { raticate: 55, weezing: 35, crobat: 10 }],
  ["ice-path", "Ice Path", "Johto", "HeartGold - 1F", "johto-hgss/43-1f",
    { crobat: 50, mamoswine: 40, jynx: 10 }],
  ["route-46", "Route 46", "Johto", "HeartGold - Day", "johto-hgss/18",
    { golem: 40, fearow: 35, raticate: 25 }],
  ["meteor-falls", "Meteor Falls", "Hoenn", "Emerald - 1F-1", "hoenn-em/64-1f-1",
    { crobat: 80, solrock: 20 }],
  ["fiery-path", "Fiery Path", "Hoenn", "Emerald - Walking", "hoenn-em/79",
    { camerupt: 30, weezing: 25, torkoal: 18, machamp: 15, magcargo: 10, muk: 2 }],
  ["shoal-cave", "Shoal Cave", "Hoenn", "Emerald - High tide", "hoenn-em/65-ht-r1",
    { walrein: 50, crobat: 50 }],
  ["wayward-cave", "Wayward Cave", "Sinnoh", "Platinum - 1F", "sinnoh-pt/45-1f",
    { golem: 40, bronzong: 30, crobat: 15, steelix: 15 }],
  ["fuego-ironworks", "Fuego Ironworks", "Sinnoh", "Platinum - Day", "sinnoh-pt/41",
    { magnezone: 30, magmortar: 30, floatzel: 25, gastrodon: 15 }],
  ["route-222", "Route 222", "Sinnoh", "Platinum - Day", "sinnoh-pt/22",
    { floatzel: 40, electivire: 20, magnezone: 15, pelipper: 15, luxray: 10 }],
].map(([id, name, region, conditions, map, odds]) => {
  const [game, method] = conditions.split(" - ");
  const label = method === "Day" ? "Grass" : method;
  return { id, name, region, game, image: mapImage(map), methods: [encounterMethod(label, odds, map)] };
});
const locationById = new Map(originalLocations.map((location) => [location.id, location]));

function mapImage(map) {
  return `/assets/encounter-maps/${map}.png`;
}

function importedMapImage(source) {
  return source.replace("/pokearth/maps/", "/assets/encounter-maps/");
}

function encounterMethod(label, odds, map) {
  const spawns = Object.entries(odds).map(([speciesId, chance]) => {
    if (!pokemonById.has(speciesId) || !isClassicSpecies(speciesId)) throw new Error(`Invalid encounter species: ${speciesId}`);
    return { speciesId, chance };
  });
  if (Math.abs(spawns.reduce((sum, spawn) => sum + spawn.chance, 0) - 100) > 1e-6) throw new Error(`Invalid encounter odds: ${label}`);
  return {
    id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    label: label === "Grass" ? "Tall grass" : label,
    spawns,
    ...(map ? { image: mapImage(map) } : {}),
  };
}

// Version, floor, and daytime tables are pinned to the corresponding Pokéarth page.
const extraMethods = {
  "wayward-cave": [
    ["B1F", { bronzong: 30, golem: 25, garchomp: 20, steelix: 15, crobat: 10 }, "sinnoh-pt/45-b1f"],
  ],
  "burned-tower": [
    ["B1F", { weezing: 50, raticate: 40, crobat: 5, magmortar: 5 }, "johto-hgss/37-b1f"],
  ],
  "mt-moon": [
    ["B1F", { parasect: 100 }, "kanto-frlg/42-b1f"],
    ["B2F", { crobat: 49, golem: 30, parasect: 15, clefable: 6 }, "kanto-frlg/42-b2f"],
  ],
  "union-cave": [
    ["B1F", { golem: 30, sandslash: 30, crobat: 25, steelix: 10, raticate: 5 }, "johto-hgss/31-b1f"],
    ["B2F", { crobat: 50, raticate: 35, golem: 10, steelix: 5 }, "johto-hgss/31-b2f"],
    ["1F - Surfing", { quagsire: 100 }],
    ["1F - Old Rod", { gyarados: 95, seaking: 5 }],
    ["1F - Good Rod", { gyarados: 60, seaking: 40 }],
    ["1F - Super Rod", { seaking: 93, gyarados: 7 }],
    ["B1F - Surfing", { quagsire: 100 }, "johto-hgss/31-b1f"],
    ["B1F - Old Rod", { gyarados: 95, seaking: 5 }, "johto-hgss/31-b1f"],
    ["B1F - Good Rod", { gyarados: 60, seaking: 40 }, "johto-hgss/31-b1f"],
    ["B1F - Super Rod", { seaking: 93, gyarados: 7 }, "johto-hgss/31-b1f"],
    ["B2F - Surfing", { tentacruel: 70, quagsire: 30 }, "johto-hgss/31-b2f"],
    ["B2F - Old Rod", { gyarados: 95, kingler: 5 }, "johto-hgss/31-b2f"],
    ["B2F - Good Rod", { gyarados: 60, kingler: 37, corsola: 3 }, "johto-hgss/31-b2f"],
    ["B2F - Super Rod", { kingler: 70, corsola: 30 }, "johto-hgss/31-b2f"],
  ],
  "route-102": [
    ["Surfing", { azumarill: 99, seaking: 1 }],
    ["Old Rod", { gyarados: 70, seaking: 30 }],
    ["Good Rod", { gyarados: 60, seaking: 20, crawdaunt: 20 }],
    ["Super Rod", { crawdaunt: 100 }],
  ],
  "route-110": [
    ["Surfing", { tentacruel: 60, pelipper: 40 }],
    ["Old Rod", { gyarados: 70, tentacruel: 30 }],
    ["Good Rod", { gyarados: 60, tentacruel: 20, wailord: 20 }],
    ["Super Rod", { wailord: 100 }],
  ],
  "route-203": [
    ["Surfing", { golduck: 100 }],
    ["Old Rod", { gyarados: 100 }],
    ["Good Rod", { gyarados: 65, seaking: 35 }],
    ["Super Rod", { gyarados: 65, seaking: 35 }],
  ],
  "ilex-forest": [
    ["Surfing", { golduck: 100 }],
    ["Old Rod", { gyarados: 95, poliwrath: 2.5, politoed: 2.5 }],
    ["Good Rod", { gyarados: 60, poliwrath: 20, politoed: 20 }],
    ["Super Rod", { gyarados: 7, poliwrath: 46.5, politoed: 46.5 }],
  ],
  "granite-cave": [
    ["1F", { hariyama: 50, crobat: 30, alakazam: 10, golem: 10 }, "hoenn-em/53-1f"],
    ["1F-2", { hariyama: 50, crobat: 30, alakazam: 10, aggron: 10 }, "hoenn-em/53-1f-2"],
    ["B2F", { aggron: 40, crobat: 30, sableye: 20, alakazam: 10 }, "hoenn-em/53-b2f"],
    ["B2F - Rock Smash", { golem: 70, probopass: 30 }, "hoenn-em/53-b2f"],
  ],
  "oreburgh-mine": [
    ["B1F", { golem: 65, crobat: 25, steelix: 10 }, "sinnoh-pt/37-b1f"],
  ],
};
for (const [id, methods] of Object.entries(extraMethods)) {
  locationById.get(id).methods.push(...methods.map(([label, odds, map]) => encounterMethod(label, odds, map)));
}
const graniteCave = locationById.get("granite-cave");
graniteCave.methods.sort((a, b) => ["1F", "1F-2", "B1F", "B2F", "B2F - Rock Smash"].indexOf(a.label)
  - ["1F", "1F-2", "B1F", "B2F", "B2F - Rock Smash"].indexOf(b.label));

for (const { id: slug, name, region, game, image, methods } of expandedLocations) {
  const original = locationById.get(slug);
  const additions = methods.map(([label, odds, floorImage]) => ({
    ...encounterMethod(label, odds),
    ...(floorImage ? { image: importedMapImage(floorImage) } : {}),
  }));
  if (original?.region === region) {
    const existingIds = new Set(original.methods.map(({ id }) => id));
    original.methods.push(...additions.filter(({ id }) => !existingIds.has(id)));
  } else {
    const id = original ? `${region.toLowerCase()}-${slug}` : slug;
    locationById.set(id, { id, name, region, game, image: importedMapImage(image), methods: additions });
  }
}

const eggSpecies = [
  "raichu", "clefable", "wigglytuff", "hitmonlee", "hitmonchan", "hitmontop", "jynx", "electivire",
  "magmortar", "wobbuffet", "togekiss", "altaria", "linoone", "blissey", "lucario", "ampharos", "quagsire", "magcargo",
];
locationById.set("egg", {
  id: "egg", name: "Egg encounter", region: null, game: null,
  image: "/assets/encounter-maps/egg.png",
  methods: [encounterMethod("Hatch egg", Object.fromEntries(eggSpecies.map((id) => [id, 100 / eggSpecies.length])))],
});
locationById.get("mossdeep-city").methods.push(encounterMethod("Steven’s gift", { metagross: 100 }));

function evenOdds(species) {
  return Object.fromEntries(species.map((id) => [id, 100 / species.length]));
}

function addEncounter(id, label, species) {
  locationById.get(id).methods.push(encounterMethod(label, evenOdds(species)));
}

addEncounter("cinnabar-island", "Fossil revival", ["omastar", "kabutops", "aerodactyl"]);
addEncounter("route-114", "Fossil Maniac", ["cradily", "armaldo"]);
locationById.set("oreburgh-city", {
  id: "oreburgh-city", name: "Oreburgh City", region: "Sinnoh", game: "Platinum",
  image: mapImage("sinnoh-pt/36"),
  methods: [encounterMethod("Fossil revival", { rampardos: 50, bastiodon: 50 })],
});
const eeveelutions = ["vaporeon", "jolteon", "flareon", "espeon", "umbreon", "leafeon", "glaceon"];
addEncounter("celadon-city", "Mansion", eeveelutions);
addEncounter("celadon-city", "Game Corner", [
  "alakazam", "clefable", "dragonite", "nidoking", "nidoqueen", "pinsir", "porygonz",
  "scyther", "scizor", "ninetales", "wigglytuff", "mrmime", "tyranitar", "raichu",
]);
addEncounter("goldenrod-city", "Gift", eeveelutions);
addEncounter("goldenrod-city", "Game Corner", ["alakazam", "arbok", "sandslash", "dragonite", "marowak", "wobbuffet"]);
addEncounter("goldenrod-city", "Trade", ["machamp"]);

const route119 = locationById.get("route-119");
route119.methods = route119.methods.filter(({ id }) => id !== "feebas-tile-fishing");
addEncounter("route-119", "Weather Institute", ["castform"]);
for (const { label, spawns } of route119.methods.filter(({ label }) => label.endsWith("Rod"))) {
  const odds = Object.fromEntries(spawns.map(({ speciesId, chance }) => [speciesId, chance / 2]));
  route119.methods.push({
    ...encounterMethod(`Feebas Tile - ${label}`, { ...odds, milotic: 50 }),
    fixedChance: { speciesId: "milotic", chance: 50 },
  });
}

locationById.set("floaroma-meadow", {
  id: "floaroma-meadow", name: "Floaroma Meadow", region: "Sinnoh", game: "Platinum",
  image: mapImage("sinnoh-pt/92"), methods: [],
});
const honeyTrees = [
  ["Honey tree", 90, {
    vespiquen: 32, wormadam: 11, mothim: 11, beautifly: 7, dustox: 7, cherrim: 11, ambipom: 10, heracross: 1,
  }],
  ["Honey tree (Munchlax)", 91, {
    vespiquen: 22, wormadam: 16, mothim: 16, beautifly: 2, dustox: 2, cherrim: 16, ambipom: 12.5, heracross: 3.5, snorlax: 1,
  }],
];
for (const id of [
  "route-205", "route-206", "route-207", "route-208", "route-209", "route-210", "route-211", "route-212",
  "route-213", "route-214", "route-215", "route-218", "route-221", "route-222",
  "valley-windworks", "eterna-forest", "fuego-ironworks", "floaroma-meadow",
]) {
  for (const [label, total, weights] of honeyTrees) {
    const odds = Object.fromEntries(Object.entries(weights).map(([species, weight]) => [species, weight / total * 100]));
    locationById.get(id).methods.push(encounterMethod(label, odds));
  }
}

// Keep the original tables available for catches made before some spawns were removed.
const oddsByLocationName = new Map();
for (const { name, region, methods } of locationById.values()) {
  if (!oddsByLocationName.has(name)) oddsByLocationName.set(name, new Map());
  const regions = oddsByLocationName.get(name);
  if (!regions.has(region)) regions.set(region, new Map());
  const odds = regions.get(region);
  for (const { spawns } of methods) {
    for (const { speciesId, chance } of spawns) {
      odds.set(speciesId, Math.max(odds.get(speciesId) ?? 0, chance));
    }
  }
}

function splitEncounter(spawns, speciesId, alternatives) {
  const source = spawns.find((spawn) => spawn.speciesId === speciesId);
  if (!source) return;
  const share = source.chance / (alternatives.length + 1);
  source.chance = share;
  for (const id of alternatives) {
    const existing = spawns.find((spawn) => spawn.speciesId === id);
    if (existing) existing.chance += share;
    else spawns.push({ speciesId: id, chance: share });
  }
}

function reserveEncounter(spawns, added) {
  const reserved = added.reduce((total, { chance }) => total + chance, 0);
  return [...spawns.map(({ speciesId, chance }) => ({ speciesId, chance: chance * (100 - reserved) / 100 })), ...added];
}

const easternGastrodon = new Set(["route-212", "route-213", "route-224", "pastoria-city"]);
const sinnohCounterpartShares = new Map([["route-221", 17.5], ["route-222", 17.5], ["route-225", 5], ["route-229", 5]]);
const rotomForms = ["rotomheat", "rotomwash", "rotomfrost", "rotomfan", "rotommow"];
for (const { id, methods } of locationById.values()) {
  for (const method of methods) {
    const { spawns, label } = method;
    if (!spawns.some(({ speciesId }) => speciesId === "scyther")) splitEncounter(spawns, "scizor", ["scyther"]);
    splitEncounter(spawns, "rotom", rotomForms);
    if (id === "meteor-falls" && label !== "Steven's Cave") splitEncounter(spawns, "solrock", ["lunatone"]);
    if (id === "route-114") splitEncounter(spawns, "seviper", ["zangoose"]);
    if (easternGastrodon.has(id)) {
      for (const spawn of spawns) {
        if (spawn.speciesId === "gastrodon") spawn.speciesId = "gastrodoneast";
      }
    }
    if (sinnohCounterpartShares.has(id) && label.startsWith("Tall grass")) {
      const chance = sinnohCounterpartShares.get(id);
      method.spawns = reserveEncounter(spawns, ["skuntank", "purugly"].map((speciesId) => ({ speciesId, chance })));
    }
    if (id === "johto-safari-zone" && /^(Desert|Marshland|Wasteland) - Tall grass/.test(label)) {
      const speciesId = label.startsWith("Wasteland") ? "drapion" : "carnivine";
      method.spawns = reserveEncounter(spawns, [{ speciesId, chance: 10 }]);
    }
  }
}
for (const id of ["ilex-forest", "viridian-forest"]) {
  const { methods } = locationById.get(id);
  const grass = methods.find(({ label }) => label === "Tall grass");
  const spawns = reserveEncounter(grass.spawns, [{ speciesId: "carnivine", chance: 20 }]);
  methods.push(encounterMethod("Sinnoh Sound", Object.fromEntries(spawns.map(({ speciesId, chance }) => [speciesId, chance]))));
}

const marshRotation = ["carnivine", "drapion"];
function marshMethods(methods, date) {
  const rolls = createHash("sha256").update(`great-marsh:${date}`).digest();
  return methods.map((method) => {
    const area = method.label.match(/^Area ([1-6]) \((Day|Night)\)$/);
    if (!area) return method;
    const ticket = rolls[Number(area[1]) - 1] % 32;
    // Platinum selects Carnivine in 3 slots and Drapion or Skorupi in 7 combined slots.
    const bonus = ticket < 3 ? marshRotation[0] : ticket < 10 ? marshRotation[1] : null;
    if (!bonus) return method;
    const spawns = method.spawns.map((spawn) => spawn.speciesId === "quagsire"
      ? { ...spawn, chance: spawn.chance - 10 } : spawn);
    return { ...method, spawns: [...spawns, { speciesId: bonus, chance: 10 }] };
  });
}

const legendaryByLocation = new Map(Object.entries({
  "power-plant": "zapdos",
  "mt-ember": "moltres",
  "seafoam-islands": "articuno",
  "vermilion-harbor": "mew",
  "ilex-forest": "celebi",
  "meteor-falls": "jirachi",
  "burned-tower": "entei",
  "bell-tower": "raikou",
  "route-25": "suicune",
  "lake-acuity": "uxie",
  "lake-verity": "mesprit",
  "lake-valor": "azelf",
}));
const legendaryEncounterExceptions = new Set(["shaymin", "phione"]);
const locations = [...locationById.values()].filter((location) => {
  location.methods = location.methods.filter((method) => {
    method.spawns = method.spawns.filter(({ speciesId }) => legendaryEncounterExceptions.has(speciesId)
      || !Dex.species.get(speciesId).tags?.some((tag) => tag.includes("Legendary") || tag === "Mythical"));
    return method.spawns.length > 0;
  });
  return location.methods.length > 0;
});
export function classicLocationRegion(name) {
  const regions = oddsByLocationName.get(name);
  return regions?.size === 1 ? regions.keys().next().value : undefined;
}

export function highestClassicEncounterChance(speciesId, name, region) {
  for (const [id, legendary] of legendaryByLocation) {
    const location = locationById.get(id);
    if (legendary === speciesId && location.name === name && (!region || location.region === region)) return 1;
  }
  const regions = oddsByLocationName.get(name);
  if (!regions) return undefined;
  if (region) return regions.get(region)?.get(speciesId);
  const chances = [...regions.values()].flatMap((odds) => odds.has(speciesId) ? [odds.get(speciesId)] : []);
  return chances.length ? Math.max(...chances) : undefined;
}
function regularSpecies(methods) {
  return new Set(methods.flatMap(({ spawns, fixedChance }) =>
    spawns.filter(({ speciesId }) => speciesId !== fixedChance?.speciesId).map(({ speciesId }) => speciesId)));
}

const locationPools = new Map(locations.map(({ id, methods }) => [id, regularSpecies(methods)]));
const locationSpecies = new Set([
  ...locations.flatMap(({ methods }) => methods.flatMap(({ spawns }) => spawns.map(({ speciesId }) => speciesId))),
  ...marshRotation,
]);
export function classicCatchableSpecies() {
  return new Set([
    ...locationSpecies,
    ...legendaryByLocation.values(),
    ...classicStarterGroups.flatMap(({ species }) => species),
    "pikachu", // The Kanto starter preview can award Pikachu.
  ]);
}

export function classicEncounterTypeCounts() {
  const counts = {};
  for (const id of classicCatchableSpecies()) {
    for (const type of Dex.species.get(id).types) counts[type] = (counts[type] || 0) + 1;
  }
  return counts;
}

export const classicMaxEncounterRows = Math.max(...locations.flatMap(({ id, methods }) =>
  methods.map(({ spawns }) => spawns.length + Number(legendaryByLocation.has(id)))));
const encounterBuilds = new Map();

export function remainingClassicSpecies(seen) {
  return [...locationSpecies].filter((speciesId) => !seen.has(speciesId)).length;
}

export function classicEncounterBuild(speciesId) {
  if (!encounterBuilds.has(speciesId)) {
    const species = Dex.species.get(speciesId);
    const moves = generateBoardDefaultMoves(species, nuzzleLearnset(speciesId));
    const view = pokemonSetView({ species: species.name, moves });
    encounterBuilds.set(speciesId, { ...view, speciesId, matchups: classicPokemonMatchups(view) });
  }
  return encounterBuilds.get(speciesId);
}

export function classicLocation(id, date) {
  const location = locationById.get(id);
  if (id !== "great-marsh" || !date) return location;
  return { ...location, methods: marshMethods(location.methods, date) };
}

export function classicLocationChoices({ shuffle = true } = {}) {
  const remaining = locations.map(({ id }) => id);
  if (shuffle) {
    for (let index = remaining.length - 1; index > 0; index--) {
      const other = randomInt(index + 1);
      [remaining[index], remaining[other]] = [remaining[other], remaining[index]];
    }
  }
  return remaining;
}

export function hasAvailableLocation(location, seen) {
  const pool = location?.id === "great-marsh" ? regularSpecies(location.methods) : locationPools.get(location?.id);
  return Boolean(pool?.values().some((species) => !seen.has(species)));
}

function canExhaustPool(pool, otherPools) {
  if (pool.size > otherPools.length) return false;
  // Match each target species to a different location that could yield it.
  const matches = new Map();
  const assign = (species, visited) => {
    for (const other of otherPools) {
      if (visited.has(other) || !other.has(species)) continue;
      visited.add(other);
      if (!matches.has(other) || assign(matches.get(other), visited)) {
        matches.set(other, species);
        return true;
      }
    }
    return false;
  };
  return [...pool].every((species) => assign(species, new Set()));
}

export function planClassicLocations({ candidates, revealed = [], seen, starter = [], count, date }) {
  if (!count) return [];
  const poolFor = (id) => {
    const pool = id === "great-marsh" && date ? regularSpecies(classicLocation(id, date).methods) : locationPools.get(id);
    return new Set([...(pool || [])].filter((species) => !seen.has(species)));
  };
  const fixed = revealed.map((id) => ({ id, pool: poolFor(id) }));
  const starterPool = new Set(starter);
  const otherPools = (entries, target) => [
    ...entries.filter((entry) => entry !== target).map(({ pool }) => pool),
    ...(starterPool.size ? [starterPool] : []),
  ];
  // Older saves can already have an unsafe group of revealed locations. Keep
  // those offers, but don't let them make any new or previously safe offer unsafe.
  const legacyUnsafe = new Set(fixed.filter(({ pool }, index) => canExhaustPool(pool, otherPools(fixed, fixed[index]))));
  const safe = (entries) => entries.every((entry) =>
    legacyUnsafe.has(entry) || !canExhaustPool(entry.pool, otherPools(entries, entry)));
  const remaining = candidates.map((id) => ({ id, pool: poolFor(id) })).filter(({ pool }) => pool.size);
  const selected = [];
  for (const entry of remaining) {
    if (!safe([...fixed, ...selected, entry])) continue;
    selected.push(entry);
    if (selected.length === count) return selected.map(({ id }) => id);
  }

  // A greedy choice can block a larger lineup. Try alternatives, collapsing
  // equivalent pools to the maximum number that could safely coexist.
  const copiesByPool = new Map();
  const alternatives = remaining.filter(({ pool }) => {
    const key = [...pool].sort().join(",");
    const copies = copiesByPool.get(key) || 0;
    copiesByPool.set(key, copies + 1);
    return copies < Math.min(pool.size, count);
  }).sort((a, b) => b.pool.size - a.pool.size);
  let best = selected;
  const search = (chosen, options) => {
    if (chosen.length > best.length) best = chosen;
    if (best.length === count) return;
    for (let index = 0; index < options.length && chosen.length + options.length - index > best.length; index++) {
      const next = [...chosen, options[index]];
      const lineup = [...fixed, ...next];
      if (!safe(lineup)) continue;
      search(next, options.slice(index + 1).filter((candidate) => safe([...lineup, candidate])));
      if (best.length === count) return;
    }
  };
  search([], alternatives);
  return best.map(({ id }) => id);
}

export function availableLocationMethods(location, seen) {
  const legendary = legendaryByLocation.get(location.id);
  const hasLegendary = Boolean(legendary && !seen.has(legendary));
  return location.methods.flatMap(({ spawns, fixedChance, ...method }) => {
    if (fixedChance && seen.has(fixedChance.speciesId)) return [];
    const available = spawns.filter(({ speciesId }) => speciesId !== fixedChance?.speciesId && !seen.has(speciesId));
    if (!available.length) return [];
    if (hasLegendary) {
      const highest = Math.max(...spawns.map(({ chance }) => chance));
      const deduction = 1 / spawns.filter(({ chance }) => chance === highest).length;
      for (let index = 0; index < available.length; index++) {
        const spawn = available[index];
        if (spawn.chance === highest) available[index] = { ...spawn, chance: spawn.chance - deduction };
      }
    }
    const total = available.reduce((sum, { chance }) => sum + chance, 0);
    const odds = available.map(({ speciesId, chance }) => ({
      ...classicEncounterBuild(speciesId), chance: chance / total * (100 - (hasLegendary ? 1 : fixedChance?.chance ?? 0)),
    }));
    if (hasLegendary) odds.push({ ...classicEncounterBuild(legendary), chance: 1 });
    if (fixedChance) odds.push({ ...classicEncounterBuild(fixedChance.speciesId), chance: fixedChance.chance });
    odds.sort((a, b) => b.chance - a.chance);
    return [{ ...method, spawns: odds, ...(hasLegendary ? { legendary } : {}) }];
  });
}

export function rollClassicLocation({ spawns, legendary }, roll = randomInt(1_000_000) / 10_000) {
  // Reserve exactly the first 1% of rolls for the legendary, independent of
  // floating-point rounding and the number of remaining regular species.
  if (legendary && roll >= 0 && roll < 1) return legendary;
  if (legendary) roll -= 1;
  for (const { speciesId, chance } of spawns) {
    if (speciesId === legendary) continue;
    if (roll < chance) return speciesId;
    roll -= chance;
  }
  const lastRegular = spawns.findLast(({ speciesId }) => speciesId !== legendary);
  if (lastRegular && roll < 1e-9) return lastRegular.speciesId;
  throw new RangeError("Encounter roll is outside the location's odds.");
}
