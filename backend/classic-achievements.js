import { classicBattleTeam, playerTeamIds } from "./battle-service.js";
import { allTimeWinningStreak } from "./classic-cutover.js";
import { previousGameDate } from "./game-clock.js";
import { earnedBadgeGroups } from "../frontend/achievements-preview.js";

export const classicSecretAwardStartDate = "2026-12-14";

export function classicSecretAwards({ service, records, identityById, userByUsername, date }) {
  const awards = new Map();
  const grant = (userId, award) => {
    if (!userId) return;
    if (!awards.has(userId)) awards.set(userId, new Set());
    awards.get(userId).add(award);
  };
  const idsByUsername = new Map();
  for (const { userId } of records) {
    const username = identityById(userId)?.username;
    if (username) idsByUsername.set(username.toLowerCase(), userId);
  }
  const idForUsername = (username) => userByUsername(username)?.id || idsByUsername.get(String(username).toLowerCase());
  grant(idForUsername("mrb1"), "married");
  grant(idForUsername("mrb1"), "lucky-7s");
  grant(idForUsername("Obro"), "longest-streak");
  for (const username of ["emerl", "quickster", "quickster24", "mrb1", "Ryanline", "InfinightHype", "Den", "supershimadamadabro"]) {
    grant(idForUsername(username), "discord-friend");
  }

  const completedAttempts = records.filter((record) => record.classic && !record.dailyAttemptReset && record.itemsSettled
    && record.challengeDate <= date && record.result);
  for (const record of completedAttempts) {
    const trainer = String(record.trainerName || "").toLowerCase().replace(/^gym leader\s+/, "");
    if (trainer === "whitney") grant(record.userId, "udder-terror");
  }

  const eligibleWins = completedAttempts.filter((record) => record.challengeDate >= classicSecretAwardStartDate
    && record.result.winner === "Player");
  for (const record of eligibleWins) {
    const team = classicBattleTeam(record);
    const survivors = team.filter(({ fainted }) => !fainted).length;
    const teamBst = team.reduce((total, pokemon) => total + Object.values(pokemon.baseStats || {}).reduce((sum, stat) => sum + stat, 0), 0);
    if (team.some(({ moves }) => moves.includes("Splash"))) grant(record.userId, "splash");
    if (team.length && team.every(({ item }) => item === "None")) grant(record.userId, "open-hand");
    if (survivors === 1) grant(record.userId, "survivor");
    if (team.length && teamBst <= 2700) grant(record.userId, "shrimp");
    const identity = identityById(record.userId);
    const streakStartDate = identity?.streakStartDate <= record.challengeDate ? identity.streakStartDate : undefined;
    if (service.winningStreak(record.userId, record.challengeDate, null, streakStartDate) >= 10) {
      grant(record.userId, "streak");
    }
  }

  const eligibleDates = [...new Set(eligibleWins.map(({ challengeDate }) => challengeDate))].sort();
  for (const challengeDate of eligibleDates) {
    const historicalIdentity = (userId) => {
      const identity = identityById(userId);
      return identity?.streakStartDate > challengeDate ? { ...identity, streakStartDate: null } : identity;
    };
    for (const entry of service.classicLeaderboard(challengeDate, historicalIdentity, null)) {
      if (!entry.won || entry.rank < 1 || entry.rank > 3) continue;
      grant(idForUsername(entry.username), `${["first", "second", "third"][entry.rank - 1]}-place`);
    }
    const previousRecord = allTimeWinningStreak(records, previousGameDate(challengeDate), identityById);
    const currentRecord = allTimeWinningStreak(records, challengeDate, identityById);
    if ((currentRecord?.days || 0) > (previousRecord?.days || 0)) {
      const holders = new Set(currentRecord.usernames || []);
      const setter = eligibleWins.filter((record) => record.challengeDate === challengeDate
        && holders.has(identityById(record.userId)?.username))
        .sort((left, right) => String(left.completedAt || left.createdAt).localeCompare(String(right.completedAt || right.createdAt)))[0];
      if (setter) grant(setter.userId, "longest-streak");
    }
  }
  return new Map([...awards].map(([userId, earned]) => [userId, [...earned]]));
}

export function classicAchievements(records, collection, pokemonDetailsFor, secretAwards = []) {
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
    secretAwards,
    caught: Object.keys(collection.species),
    shinies: Object.values(collection.shinies).map((pokemon) => ({
      ...pokemon, battle: shinyHistory.get(pokemon.id) ?? null,
    })),
  };
}

export function classicCollectionRanks(records, collections, identityById, pokedex, typeCounts, secretAwardsByUser = new Map()) {
  const victories = new Map();
  for (const record of records) {
    if (!record.classic || record.dailyAttemptReset || !record.itemsSettled || !record.challengeDate || record.result?.winner !== "Player") continue;
    if (!victories.has(record.userId)) victories.set(record.userId, []);
    victories.get(record.userId).push(record);
  }
  const eligible = new Set(pokedex.map(({ id }) => id));
  const players = collections.flatMap(({ userId, caught, shinySpecies, shinyCatches, shinyCharmEarners }) => {
    const identity = identityById(userId);
    if (!identity) return [];
    const { defeatedLeaders, typeWins, secretAwards } = classicAchievements(victories.get(userId) || [], { species: {}, shinies: {} }, null, secretAwardsByUser.get(userId));
    const achievements = earnedBadgeGroups({ defeatedLeaders, typeWins, typeCounts, secretAwards }, shinyCatches);
    return [{
      username: identity.username, avatarSpriteId: identity.avatarSpriteId,
      defeatedLeaders, typeWins, secretAwards, shinyCatches, shinyCharmEarners,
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
