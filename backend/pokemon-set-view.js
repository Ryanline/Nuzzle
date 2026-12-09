import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Dex, toID } = require("pokemon-showdown");
const defendingTypes = Dex.types.names().filter((type) => type !== "Stellar");
const immunityAbilities = {
  levitate: "Ground", eartheater: "Ground",
  flashfire: "Fire", wellbakedbody: "Fire",
  waterabsorb: "Water", stormdrain: "Water", dryskin: "Water",
  voltabsorb: "Electric", lightningrod: "Electric", motordrive: "Electric",
  sapsipper: "Grass",
};

export function pokemonMatchups({ types, moves }) {
  const isWeakTo = (attackType, target) => Dex.getImmunity(attackType, target) && Dex.getEffectiveness(attackType, target) > 0;
  const coverageMoves = moves.map((move) => Dex.moves.get(move))
    .filter((move) => move.exists && move.category !== "Status" && !types.includes(move.type));
  return {
    weakTo: defendingTypes.filter((type) => isWeakTo(type, types)),
    strongAgainst: defendingTypes.filter((target) => types.some((type) => isWeakTo(type, target))),
    coverage: defendingTypes.filter((target) => coverageMoves.some((move) => isWeakTo(move.type, target)
      || (move.id === "freezedry" && target === "Water"))),
  };
}

export function classicPokemonMatchups(mon) {
  const { types, ability, item } = mon;
  const grounded = toID(item) === "ironball";
  const isTypeImmune = (type) => !(grounded && type === "Ground") && !Dex.getImmunity(type, types);
  const effectiveness = (type) => grounded && type === "Ground"
    ? types.filter((target) => target !== "Flying").reduce((total, target) => total + Dex.getEffectiveness(type, target), 0)
    : Dex.getEffectiveness(type, types);
  const abilityType = immunityAbilities[toID(ability)];
  const immuneTo = defendingTypes.flatMap((type) => {
    if (isTypeImmune(type)) return [{ type }];
    if (abilityType === type && !(grounded && type === "Ground")) return [{ type, source: ability }];
    if (type === "Ground" && toID(item) === "airballoon") return [{ type, source: item }];
    return [];
  });
  const immuneTypes = new Set(immuneTo.map(({ type }) => type));
  return {
    ...pokemonMatchups(mon),
    weakTo: defendingTypes.filter((type) => !immuneTypes.has(type) && effectiveness(type) > 0)
      .map((type) => ({ type, multiplier: 2 ** effectiveness(type) })),
    resists: defendingTypes.filter((type) => !immuneTypes.has(type) && effectiveness(type) < 0),
    immuneTo,
  };
}

export function pokemonSetView(set) {
  const species = Dex.species.get(set.species || set.name);
  return {
    id: species.id || toID(set.species || set.name),
    name: species.name || set.species || set.name,
    spriteId: species.spriteid || species.id || toID(set.species || set.name),
    shiny: Boolean(set.shiny),
    types: [...species.types],
    baseStats: { ...species.baseStats },
    ability: Dex.abilities.get(set.ability || species.abilities[0]).name || "None",
    item: Dex.items.get(set.item).name || "None",
    moves: set.moves.map((move) => Dex.moves.get(move).name),
  };
}
