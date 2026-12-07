import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { BattleStore } from "../battle-store.js";
import { boardStreak, legacyStreakCarry, loadBoardCutover } from "../board-cutover.js";

const date = "2026-12-07";
const yesterday = "2026-12-06";
const prior = "2026-12-05";
const tomorrow = "2026-12-08";

function legacyAttempt(userId, challengeDate, winner, flags = {}) {
  return {
    id: `${userId}-${challengeDate}`, userId, challengeDate,
    createdAt: `${challengeDate}T14:00:00Z`,
    ...(winner ? { result: { winner } } : {}),
    ...flags,
  };
}

test("cutover carries existing streaks and respects legacy losses, gaps and identity boundaries", () => {
  const records = [
    ...["skipped", "old-win", "old-loss", "incomplete", "guest", "forgiven", "new-user"].flatMap((id) =>
      [legacyAttempt(id, prior, "Player"), legacyAttempt(id, yesterday, "Player")]),
    legacyAttempt("old-win", date, "Player"),
    legacyAttempt("old-loss", date, "Trainer"),
    legacyAttempt("incomplete", date, null),
    legacyAttempt("lapsed", prior, "Player"),
    legacyAttempt("forgiven", date, "Trainer", { dailyAttemptReset: true, streakForgiven: true }),
  ];
  const carry = legacyStreakCarry(records, date, (id) => ({
    isGuest: id === "guest", streakStartDate: id === "new-user" ? yesterday : null,
  }));
  assert.deepEqual(carry, { date, streaks: {
    skipped: { streak: 2, creditedToday: false },
    "old-win": { streak: 3, creditedToday: true },
    incomplete: { streak: 2, creditedToday: false },
    forgiven: { streak: 3, creditedToday: true },
    "new-user": { streak: 1, creditedToday: false },
  } });
});

test("skipping cutover day preserves a streak without adding a win", () => {
  const carry = { date, streak: 3, creditedToday: false };
  const win = { result: { winner: "Player" }, nuzzleLines: [{ name: "Row 1" }] };
  const loss = { result: { winner: "Trainer" }, nuzzleLines: [] };
  assert.equal(boardStreak(new Map([[tomorrow, win]]), tomorrow, carry), 4);
  assert.equal(boardStreak(new Map([[date, win], [tomorrow, win]]), tomorrow, carry), 5);
  assert.equal(boardStreak(new Map([[date, win], [tomorrow, win]]), tomorrow, { ...carry, creditedToday: true }), 4);
  assert.equal(boardStreak(new Map([[date, loss], [tomorrow, win]]), tomorrow, carry), 1);
  assert.equal(boardStreak(new Map([[tomorrow, win]]), tomorrow, null), 1);
  assert.equal(boardStreak(new Map([["2026-12-09", win]]), "2026-12-09", carry), 1);
});

test("the cutover date and streaks persist without editing legacy attempts", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "nuzzle-board-cutover-"));
  const store = new BattleStore(path.join(directory, "battles"));
  const old = legacyAttempt("existing", date, "Player");
  await store.save(old);
  const identity = () => ({ isGuest: false });
  const first = await loadBoardCutover(directory, date, identity);
  assert.deepEqual(first.streaks.existing, { streak: 1, creditedToday: true });
  assert.deepEqual(await loadBoardCutover(directory, tomorrow, identity), first);
  assert.deepEqual(await store.loadAll(), [old]);
  assert.deepEqual(JSON.parse(await readFile(path.join(directory, "board-cutover.json"))), first);
});
