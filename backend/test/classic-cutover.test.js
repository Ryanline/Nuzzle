import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AuthStore } from "../auth-store.js";
import { BattleService } from "../battle-service.js";
import { allTimeWinningStreak, classicStartDate, classicStreakCarry } from "../classic-cutover.js";

test("classic cutover carries the final board streak and displays its length on a loss", () => {
  const identity = (id) => ({ username: id, isGuest: id === "guest" });
  const record = (userId, date, lines = ["row"], winner = "Player") => ({
    userId, challengeDate: date, nuzzleLines: lines, itemsSettled: true, result: { winner },
  });
  const carry = classicStreakCarry([
    record("alice", "2026-12-07"),
    record("alice", "2026-12-08"),
    record("bob", "2026-12-08"),
    record("guest", "2026-12-08"),
    record("no-line", "2026-12-08", []),
    record("ended", "2026-12-08", ["row"], "Brock"),
  ], { date: "2026-12-07", streaks: { alice: { streak: 7, creditedToday: false }, ended: { streak: 8, creditedToday: true } } }, identity);
  assert.deepEqual(Object.fromEntries(carry.streaks), { alice: 9, bob: 1, guest: 1 });
  const service = new BattleService(null, { streakCarry: () => carry });
  assert.equal(service.currentStreak("alice", classicStartDate), 9);
  service.battles.set("alice", {
    record: { id: "alice", userId: "alice", challengeDate: classicStartDate },
    state: () => ({ ended: true, winner: "Brock" }),
  });
  service.battles.set("bob", {
    record: { id: "bob", userId: "bob", challengeDate: classicStartDate },
    state: () => ({ ended: true, winner: "Player" }),
  });
  const rows = service.classicLeaderboard(classicStartDate, identity, "alice");
  assert.deepEqual(rows.map(({ username, streak, streakLabel }) => [username, streak, streakLabel]), [
    ["bob", 2, undefined], ["alice", 0, "Lost 9-day streak"],
  ]);
  assert.equal(service.currentStreak("guest", classicStartDate), 1);
  assert.equal(service.currentStreak("alice", "2026-12-10"), 0);
  assert.equal(service.currentStreak("guest", "2026-12-10"), 0);
  assert.equal(service.currentStreak("bob", "2026-12-10"), 2);
  assert.equal(service.currentStreak("bob", "2026-12-11"), 0);
});

test("restarting a winning streak keeps the completed daily attempt", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "nuzzle-streak-restart-"));
  const auth = new AuthStore(path.join(dir, "auth.json"));
  const { user } = await auth.register("ryanline", "fixture-password");
  const date = classicStartDate;
  const service = new BattleService(null, { streakCarry: () => ({ date: "2026-12-08", streaks: new Map([[user.id, 7]]) }) });
  const record = { id: "completed-today", userId: user.id, challengeDate: date };
  service.battles.set(record.id, { record, state: () => ({ ended: true, winner: "Player" }) });
  const hasWin = (id, day) => service.dailyOutcome(id, day) === "win";
  assert.equal(service.currentStreak(user.id, date), 8);
  assert.equal(await auth.restartWinningStreak("ryanline", date, hasWin), true);
  assert.equal(await auth.restartWinningStreak("ryanline", date, hasWin), false);
  assert.equal(service.currentStreak(user.id, date, auth.userById(user.id).streakStartDate), 1);
  assert.strictEqual(service.dailyBattle(user.id, date).record, record);
});

test("the all-time record joins wins across modes and dates the day the streak broke", () => {
  const win = (challengeDate, extra = {}) => ({ userId: "player", challengeDate, result: { winner: "Player" }, ...extra });
  const board = { nuzzleLines: ["row"], itemsSettled: true };
  const wins = [win("2026-12-07", board), win("2026-12-08", board), win("2026-12-09")];
  const identity = () => ({ username: "Player" });
  const read = (records, date = "2026-12-10", player = identity) => allTimeWinningStreak(records, date, player);
  const holder = { usernames: ["Player"] };
  const loss = win("2026-12-10", { result: { winner: "Brock" } });
  assert.deepEqual(read(wins), { ...holder, days: 3, endedOn: null, loss: null });
  assert.deepEqual(read(wins, "2026-12-11"), { ...holder, days: 3, endedOn: "2026-12-10", loss: null, lastWin: wins[2], avatarSpriteId: null });
  assert.deepEqual(read([...wins, loss]), { ...holder, days: 3, endedOn: "2026-12-10", loss, avatarSpriteId: null });
  assert.equal(read([...wins, win("2026-12-11"), loss], "2026-12-11").loss, loss);
  assert.deepEqual(read(wins, "2026-12-10", () => ({ username: "Player", streakStartDate: "2026-12-09" })),
    { ...holder, days: 2, endedOn: "2026-12-09", loss: null, avatarSpriteId: null });
  assert.equal(read([win("2026-12-08", { ...board, nuzzleLines: [] })]), null);
});

test("ongoing ties share the record until all holders lose, then only a longer streak replaces it", () => {
  const record = (userId, day, winner = "Player", hour = 13) => ({
    userId, challengeDate: `2026-12-${day}`, completedAt: `2026-12-${day}T${hour}:00:00Z`, result: { winner },
  });
  const wins = [record("Emerl", "09"), record("rlin", "09"), record("Emerl", "10"), record("rlin", "10")];
  const firstLoss = record("Emerl", "11", "Barry", 12);
  const lastLoss = record("rlin", "11", "Barry", 14);
  const laterTie = [record("Challenger", "10"), record("Challenger", "11", "Player", 15)];
  const read = (day, records) => allTimeWinningStreak(records, `2026-12-${day}`, (username) => ({ username }));
  assert.deepEqual(read("10", wins), { days: 2, usernames: ["Emerl", "rlin"], endedOn: null, loss: null });
  assert.deepEqual(read("11", [...wins, firstLoss]), { days: 2, usernames: ["rlin"], endedOn: null, loss: null });
  const ended = { days: 2, usernames: ["rlin"], endedOn: "2026-12-11", loss: lastLoss, avatarSpriteId: null };
  assert.deepEqual(read("11", [...wins, firstLoss, lastLoss, ...laterTie]), ended);
  assert.deepEqual(read("12", [...wins, firstLoss, lastLoss, ...laterTie, record("Challenger", "12")]),
    { days: 3, usernames: ["Challenger"], endedOn: null, loss: null });
  const matchedBeforeLoss = [...wins, firstLoss, lastLoss, laterTie[0], record("Challenger", "11", "Player", 13)];
  assert.deepEqual(read("11", matchedBeforeLoss), { days: 2, usernames: ["Challenger"], endedOn: null, loss: null });
  assert.deepEqual(read("12", [...wins, firstLoss]), { ...ended, loss: null, lastWin: wins[3] });
});
