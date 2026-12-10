import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AuthStore } from "../auth-store.js";
import { BattleService } from "../battle-service.js";
import { classicStartDate, classicStreakCarry } from "../classic-cutover.js";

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
