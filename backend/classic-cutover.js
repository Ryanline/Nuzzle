import { boardStreak } from "./board-cutover.js";
import { previousGameDate } from "./game-clock.js";

export const classicStartDate = "2026-12-09";

export function classicStreakCarry(records, boardCutover, identityById) {
  const lastBoardDate = previousGameDate(classicStartDate);
  const attempts = new Map();
  for (const record of records) {
    if (!record.challengeDate || record.challengeDate > lastBoardDate || !record.userId || record.dailyAttemptReset
      || !record.itemsSettled || !record.result || !Array.isArray(record.nuzzleLines)) continue;
    if (!attempts.has(record.userId)) attempts.set(record.userId, new Map());
    const days = attempts.get(record.userId);
    const existing = days.get(record.challengeDate);
    if (!existing || existing.createdAt < record.createdAt) days.set(record.challengeDate, record);
  }
  const streaks = new Map();
  for (const id of new Set([...attempts.keys(), ...Object.keys(boardCutover?.streaks || {})])) {
    if (!identityById(id)) continue;
    const carry = boardCutover?.streaks[id];
    const streak = boardStreak(attempts.get(id) || new Map(), lastBoardDate, carry && { date: boardCutover.date, ...carry });
    if (streak) streaks.set(id, streak);
  }
  return { date: lastBoardDate, streaks };
}
