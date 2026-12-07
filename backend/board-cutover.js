import path from "node:path";
import { readFile, rename, writeFile } from "node:fs/promises";
import { BattleStore } from "./battle-store.js";
import { defaultLaunchDate, previousGameDate } from "./game-clock.js";

export function legacyStreakCarry(records, date, identityById) {
  const players = new Map();
  for (const record of records) {
    if (!record.userId || !record.challengeDate || record.challengeDate > date) continue;
    if (!players.has(record.userId)) players.set(record.userId, new Map());
    const days = players.get(record.userId);
    if (!days.has(record.challengeDate)) days.set(record.challengeDate, {});
    const day = days.get(record.challengeDate);
    if (record.dailyAttemptReset) {
      day.forgiven ||= Boolean(record.streakForgiven);
    } else if (!day.attempt || record.createdAt > day.attempt.createdAt) {
      day.attempt = record;
    }
  }
  const streaks = {};
  for (const [id, days] of players) {
    const identity = identityById(id);
    if (!identity || identity.isGuest) continue;
    const boundary = identity.streakStartDate > defaultLaunchDate ? identity.streakStartDate : defaultLaunchDate;
    const won = (day) => day?.attempt ? day.attempt.result?.winner === "Player" : Boolean(day?.forgiven);
    const today = days.get(date);
    const creditedToday = won(today);
    if (today?.attempt?.result && !creditedToday) continue;
    let streak = 0;
    for (let day = creditedToday ? date : previousGameDate(date); day >= boundary && won(days.get(day)); day = previousGameDate(day)) streak++;
    if (streak) streaks[id] = { streak, creditedToday };
  }
  return { date, streaks };
}

export async function loadBoardCutover(directory, date, identityById) {
  const filename = path.join(directory, "board-cutover.json");
  try {
    return JSON.parse(await readFile(filename, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const records = await new BattleStore(path.join(directory, "battles")).loadAll();
  const cutover = legacyStreakCarry(records, date, identityById);
  const temporary = `${filename}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(cutover, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, filename);
  return cutover;
}

export function boardStreak(attempts, date, carry) {
  let streak = 0;
  for (let day = date; ; day = previousGameDate(day)) {
    const attempt = attempts.get(day);
    const won = attempt?.result.winner === "Player" && attempt.nuzzleLines.length > 0;
    if (day === carry?.date) {
      if (attempt && !won) break;
      return streak + carry.streak + Number(won && !carry.creditedToday);
    }
    if (!won) break;
    streak++;
  }
  return streak;
}
