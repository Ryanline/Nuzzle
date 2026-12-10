export function boostsEvasion(move) {
  return move.id === "acupressure"
    || [move, ...(move.secondaries || [move.secondary]).filter(Boolean)]
      .some((effect) => effect.boosts?.evasion > 0 || effect.self?.boosts?.evasion > 0);
}
