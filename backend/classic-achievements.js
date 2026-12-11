import { classicBattleTeam, playerTeamIds } from "./battle-service.js";

export function classicAchievements(records, collection, pokemonDetailsFor) {
  const defeatedLeaders = new Set();
  const typeWins = new Set();
  const shinyHistory = new Map();
  const completed = records.filter(({ classic, dailyAttemptReset, itemsSettled, challengeDate, result }) =>
    classic && !dailyAttemptReset && itemsSettled && challengeDate && result);
  completed.sort((a, b) => String(a.completedAt || a.createdAt).localeCompare(String(b.completedAt || b.createdAt)));
  for (const record of completed) {
    const team = classicBattleTeam(record, null, pokemonDetailsFor);
    if (record.result.winner === "Player") {
      defeatedLeaders.add(record.trainerName);
      if (team.length === 6) {
        for (const type of team[0].types) {
          if (team.every((pokemon) => pokemon.types.includes(type))) typeWins.add(type);
        }
      }
    }
    const ids = record.partyIds || playerTeamIds(record);
    const faintedIds = new Set(record.result.faintedPokemonIds || []);
    for (const [index, id] of ids.entries()) {
      if (!Object.hasOwn(collection.shinies, id) || !team[index]) continue;
      const fainted = faintedIds.has(id);
      if (!fainted && shinyHistory.get(id)?.fainted) continue;
      shinyHistory.set(id, {
        trainer: record.trainerName, date: record.challengeDate, fainted,
        kind: fainted ? "Lost in battle" : "Last battle",
        team: [team[index], ...team.filter((_, slot) => slot !== index)],
      });
    }
  }
  return {
    defeatedLeaders: [...defeatedLeaders],
    typeWins: [...typeWins],
    caught: Object.keys(collection.species),
    shinies: Object.values(collection.shinies).map((pokemon) => ({
      ...pokemon, battle: shinyHistory.get(pokemon.id) ?? null,
    })),
  };
}
