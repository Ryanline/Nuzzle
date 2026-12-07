import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Dex, toID } = require("pokemon-showdown");
const defendingTypes = Dex.types.names().filter((type) => type !== "Stellar");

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
