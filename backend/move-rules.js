export function boostsEvasion(move) {
  return move.id === "acupressure"
    || [move, ...(move.secondaries || [move.secondary]).filter(Boolean)]
      .some((effect) => effect.boosts?.evasion > 0 || effect.self?.boosts?.evasion > 0);
}

export function isHiddenPower(move) {
  return move.id.startsWith("hiddenpower");
}

export function canLearnHiddenPower(species) {
  return species.baseSpecies === "Unown";
}

export function nuzzleMove(move) {
  if (!isHiddenPower(move)) return move;
  const description = "A Normal-type special attack.";
  return { ...move, id: "hiddenpower", name: "Hidden Power", type: "Normal", shortDesc: description, desc: description };
}
