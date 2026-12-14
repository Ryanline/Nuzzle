import { classicBattleTeam, playerTeamIds } from "./battle-service.js";
import { earnedBadgeGroups } from "../frontend/achievements-preview.js";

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

export function classicCollectionRanks(records, collections, identityById, pokedex, typeCounts) {
  const victories = new Map();
  for (const record of records) {
    if (!record.classic || record.dailyAttemptReset || !record.itemsSettled || !record.challengeDate || record.result?.winner !== "Player") continue;
    if (!victories.has(record.userId)) victories.set(record.userId, []);
    victories.get(record.userId).push(record);
  }
  const eligible = new Set(pokedex.map(({ id }) => id));
  const players = collections.flatMap(({ userId, caught, shinySpecies, shinyCatches }) => {
    const identity = identityById(userId);
    if (!identity) return [];
    const { defeatedLeaders, typeWins } = classicAchievements(victories.get(userId) || [], { species: {}, shinies: {} });
    const achievements = earnedBadgeGroups({ defeatedLeaders, typeWins, typeCounts }, shinyCatches);
    return [{
      username: identity.username, avatarSpriteId: identity.avatarSpriteId,
      defeatedLeaders, typeWins, shinyCatches,
      score: achievements.reduce((sum, { badges }) => sum + badges.length, 0),
      caught: [...new Set(caught.filter((id) => eligible.has(id)))],
      shinySpecies: shinySpecies.filter((id) => eligible.has(id)),
    }];
  });
  const rank = (entries) => {
    entries.sort((a, b) => b.score - a.score || a.username.localeCompare(b.username));
    let place = 0;
    return entries.map((entry, index) => {
      if (!index || entry.score !== entries[index - 1].score) place = index + 1;
      return { ...entry, rank: place };
    });
  };
  return {
    achievement: rank(players.filter(({ score }) => score > 0).map(({ caught, shinySpecies, ...entry }) => entry)),
    pokedex: rank(players.filter(({ caught }) => caught.length).map(({ username, avatarSpriteId, caught, shinySpecies }) => (
      { username, avatarSpriteId, caught, shinySpecies, score: caught.length }
    ))),
  };
}
