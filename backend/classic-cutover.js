import { boardStreak } from "./board-cutover.js";
import { defaultLaunchDate, nextGameDate, previousGameDate } from "./game-clock.js";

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

export function allTimeWinningStreak(records, date, identityById) {
  const players = new Map();
  for (const record of records) {
    const { userId, challengeDate, dailyAttemptReset, streakForgiven, result, nuzzleLines } = record;
    if (!userId || !challengeDate || challengeDate < defaultLaunchDate || challengeDate > date) continue;
    const board = Array.isArray(nuzzleLines);
    if (board && (!record.itemsSettled || !result || dailyAttemptReset)) continue;
    if (!players.has(userId)) players.set(userId, new Map());
    const days = players.get(userId);
    if (!days.has(challengeDate)) days.set(challengeDate, { attempt: null, forgiven: false });
    const day = days.get(challengeDate);
    if (dailyAttemptReset) {
      day.forgiven ||= Boolean(streakForgiven);
    } else if (!day.attempt || (board && !Array.isArray(day.attempt.nuzzleLines)) || (
      board === Array.isArray(day.attempt.nuzzleLines) && record.createdAt > day.attempt.createdAt
    )) {
      day.attempt = record;
    }
  }

  const events = [];
  for (const [id, days] of players) {
    const user = identityById(id);
    if (!user) continue;
    const resetDate = user.streakStartDate >= classicStartDate ? user.streakStartDate : null;
    let streak = 0;
    let lastWin = null;
    let lastWinningBattle = null;
    const endStreak = () => {
      const nextDay = nextGameDate(lastWin);
      const endingAttempt = days.get(nextDay)?.attempt;
      const reset = nextDay === resetDate;
      if (nextDay > date || (nextDay === date && !endingAttempt?.result && !reset)) return;
      const loss = !reset && endingAttempt?.result?.winner && endingAttempt.result.winner !== "Player" ? endingAttempt : null;
      const time = reset ? "" : endingAttempt?.result ? endingAttempt.completedAt || endingAttempt.createdAt || "" : "\uffff";
      const missedDay = !reset && !endingAttempt?.result;
      events.push({ id, day: nextDay, time, days: 0, username: user.username, loss,
        ...(missedDay ? { lastWin: lastWinningBattle } : {}), avatarSpriteId: user.avatarSpriteId ?? null });
    };
    for (const day of [...days.keys()].sort()) {
      const { attempt, forgiven } = days.get(day);
      const won = attempt ? attempt.result?.winner === "Player" && (attempt.nuzzleLines?.length ?? 1) > 0 : forgiven;
      if (!won) continue;
      if (lastWin && (day !== nextGameDate(lastWin) || day === resetDate)) {
        endStreak();
        streak = 0;
        lastWinningBattle = null;
      }
      streak++;
      lastWin = day;
      if (attempt) lastWinningBattle = attempt;
      events.push({ id, day, time: attempt?.completedAt || attempt?.createdAt || "", days: streak, username: user.username });
    }
    if (lastWin) endStreak();
  }

  events.sort((a, b) => a.day.localeCompare(b.day) || (a.time < b.time ? -1 : a.time > b.time ? 1 : 0)
    || Number(Boolean(a.days)) - Number(Boolean(b.days)) || a.username.localeCompare(b.username));
  const holders = new Map();
  let days = 0;
  let ended = null;
  for (const event of events) {
    if (event.days > days) {
      days = event.days;
      holders.clear();
      ended = null;
    }
    if (event.days && event.days === days && !ended) {
      holders.set(event.id, event.username);
    } else if (!event.days && holders.has(event.id)) {
      const username = holders.get(event.id);
      holders.delete(event.id);
      if (!holders.size) ended = { usernames: [username], endedOn: event.day, avatarSpriteId: event.avatarSpriteId,
        loss: event.loss, ...(Object.hasOwn(event, "lastWin") ? { lastWin: event.lastWin } : {}) };
    }
  }
  if (!days) return null;
  return ended ? { days, ...ended } : { days, usernames: [...holders.values()].sort((a, b) => a.localeCompare(b)), endedOn: null, loss: null };
}
