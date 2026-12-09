import assert from "node:assert/strict";
import test from "node:test";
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
