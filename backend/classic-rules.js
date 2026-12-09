import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Dex } = require("pokemon-showdown");

export function isClassicSpecies(id) {
  const species = Dex.species.get(id);
  return species.exists && species.gen >= 1 && species.gen <= 4
    && (!species.isNonstandard || species.isNonstandard === "Past");
}
