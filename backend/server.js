import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BattleService, classicBattleTeam, leaderboardStanding, playerTeamIds } from "./battle-service.js";
import { BattleStore } from "./battle-store.js";
import { DiscordRecapScheduler } from "./discord-recap.js";
import { AuthStore, SESSION_LIFETIME_MS } from "./auth-store.js";
import { GameStore, publicContent } from "./game-store.js";
import { SupportStore } from "./support-store.js";
import { avatarSprites, trainerSprites, TrainerStore } from "./trainer-store.js";
import { showdownTrainerSpriteIds } from "./trainer-sprite-ids.js";
import { applyInfinightHypeRollback } from "./one-time-rollback.js";
import { applyLiveTrainerAdjustments } from "./live-trainer-adjustments.js";
import { boardRulesVersion, generateBoard, nuzzleBattleTeam, nuzzleCatalog, nuzzleHeldItems, nuzzleMoveCatalog, refreshPikaCloneTile } from "./nuzzle-board.js";
import { classicPokemonMatchups, pokemonMatchups } from "./pokemon-set-view.js";
import { loadBoardCutover } from "./board-cutover.js";
import { allTimeWinningStreak, classicStartDate, classicStreakCarry } from "./classic-cutover.js";
import { gameDate } from "./game-clock.js";
import { classicCatchableSpecies, classicEncounterTypeCounts } from "./classic-encounters.js";
import { classicAchievements, classicCollectionRanks, classicSecretAwards } from "./classic-achievements.js";

const require = createRequire(import.meta.url);
const { Dex } = require("pokemon-showdown");
const classicPokedex = [...classicCatchableSpecies()].map((id) => Dex.species.get(id))
  .filter(({ id, evos }) => id === "scyther" || !evos.some((name) => Dex.species.get(name).gen <= 4))
  .map(({ id, name, num, spriteid, types, abilities, baseStats, tags }) => ({
    id, name, num, spriteId: spriteid || id, types, ability: abilities[0], baseStats,
    legendary: tags?.some((tag) => tag.includes("Legendary") || tag === "Mythical") ?? false,
  }))
  .sort((a, b) => a.num - b.num);
const classicTypeCounts = classicEncounterTypeCounts();
const backendDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.dirname(backendDirectory);
const frontendDirectory = path.join(projectDirectory, "frontend");
const boardPreview = process.argv.includes("--board-preview");
const classicPreview = process.argv.includes("--classic-preview");
const production = !classicPreview && process.env.NODE_ENV === "production";
const boardLive = !boardPreview && production;
const timeZone = process.env.NUZZLE_TIME_ZONE || "America/New_York";
const classicOn = (date) => classicPreview || (boardLive && date >= classicStartDate);
const previewDirectory = classicPreview ? ["classic-preview"] : boardPreview ? ["board-preview"] : [];
const dataDirectory = (classicPreview ? process.env.NUZZLE_CLASSIC_DATA_DIR : process.env.NUZZLE_DATA_DIR)
  || path.join(backendDirectory, "data", ...previewDirectory);
const showdownAssetsDirectory = path.join(frontendDirectory, "assets", "showdown");
const showdownCacheDirectory = path.join(dataDirectory, "showdown-sprites");
const port = Number(process.env.PORT || (classicPreview ? 3002 : boardPreview ? 3001 : 3000));
const host = classicPreview ? "127.0.0.1" : process.env.HOST || "127.0.0.1";
const discordWebhookUrl = classicPreview ? "" : String(process.env.NUZZLE_DISCORD_WEBHOOK_URL || await readFile(path.join(projectDirectory, ".discord-webhook-url"), "utf8").catch((error) => {
  if (error.code !== "ENOENT") console.error("Could not read the Discord webhook configuration:", error);
  return "";
})).trim();

const support = new SupportStore(path.join(dataDirectory, "support"));
const auth = new AuthStore(path.join(dataDirectory, "auth.json"));
const game = new GameStore(path.join(dataDirectory, boardLive ? "classic-game.json" : "game.json"), {
  classic: classicPreview || boardLive,
  supportStore: support,
  usernameForUserId: (userId) => auth.identityById(userId)?.username || null,
});
const trainers = new TrainerStore(path.join(dataDirectory, "trainers.json"), { classic: classicOn });
const classicPokemonDetails = (userId, pokemonId) => game.classicPokemonDetails(userId, pokemonId);
const boardStore = new BattleStore(path.join(dataDirectory, "boards"));
const boards = new Map();
const boardService = (boardLive || boardPreview) ? new BattleService(new BattleStore(path.join(dataDirectory, boardLive ? "board-battles" : "battles"))) : null;
let carriedStreaks = null;
function getCarriedStreaks() {
  if (!boardLive || gameDate(new Date(), timeZone) < classicStartDate) return null;
  carriedStreaks ??= classicStreakCarry([...boardService.battles.values()].map(({ record }) => record), cutover, (id) => auth.identityById(id));
  return carriedStreaks;
}
const service = new BattleService(new BattleStore(path.join(dataDirectory, boardLive ? "classic-battles" : "battles")), {
  streakCarry: getCarriedStreaks,
  settle: async (record) => {
    if (!record.userId || (classicPreview && !record.challengeDate)) return;
    if (Array.isArray(record.nuzzleLines)) return;
    let state;
    if (record.result?.playerWiped && !record.classic) {
      state = await game.resetAfterWipe(record.userId, record.id);
    } else {
      state = await game.settleBattle(record.userId, record.id, {
        acquisitions: record.itemAcquisitions,
        faintedPokemonIds: record.result?.faintedPokemonIds,
        won: record.result?.winner === "Player",
        battleDate: record.challengeDate,
      });
    }
    const fainted = new Set(record.result?.faintedPokemonIds || []);
    const identity = auth.identityById(record.userId);
    await support.record({
      id: `battle:${record.id}`,
      type: "battle_completed",
      gameDate: record.challengeDate,
      battleId: record.id,
      userId: record.userId,
      username: identity?.username || null,
      result: record.result?.winner === "Player" ? "win" : "loss",
      forfeited: Boolean(record.forfeited),
      streakAfter: service.winningStreak(record.userId, record.challengeDate, record, identity?.streakStartDate || undefined),
      runIdAfter: state?.runId || null,
      team: (record.playerTeam || []).map((pokemon) => ({ id: pokemon.id, name: pokemon.name })),
      survivors: (record.playerTeam || []).filter((pokemon) => !fainted.has(pokemon.id)).map((pokemon) => ({ id: pokemon.id, name: pokemon.name })),
      fainted: (record.playerTeam || []).filter((pokemon) => fainted.has(pokemon.id)).map((pokemon) => ({ id: pokemon.id, name: pokemon.name })),
    });
  },
});
const discordRecaps = new DiscordRecapScheduler({
  service: {
    get battles() {
      return new Map([...(boardService?.battles || []), ...service.battles]);
    },
  },
  filename: path.join(dataDirectory, "discord-recaps.json"),
  webhookUrl: discordWebhookUrl,
  timeZone: process.env.NUZZLE_TIME_ZONE || "America/New_York",
  publicUrl: process.env.NUZZLE_PUBLIC_URL || "https://nuzzle-game.duckdns.org",
  userById: (userId) => auth.identityById(userId),
});
await support.initialize();
await auth.initialize();
if (!boardPreview) await game.initialize();
await trainers.initialize();
if (!classicPreview) await applyLiveTrainerAdjustments(trainers, { promoteQueued: production });
const startupGameDate = gameDate(new Date(), process.env.NUZZLE_TIME_ZONE);
const cutover = boardLive
  ? await loadBoardCutover(dataDirectory, startupGameDate, (id) => auth.identityById(id))
  : null;
await boardService?.initialize();
if (!boardPreview) await service.initialize();
const legacyBattleRecords = boardLive ? await new BattleStore(path.join(dataDirectory, "battles")).loadAll() : [];
const pastBattleRecords = [...legacyBattleRecords, ...Array.from(boardService?.battles.values() || [], ({ record }) => record)];
const classicAwardProgress = (date) => classicSecretAwards({
  service,
  records: [...pastBattleRecords, ...Array.from(service.battles.values(), ({ record }) => record)],
  identityById: (id) => auth.identityById(id),
  userByUsername: (username) => auth.userByUsername(username),
  date,
});
if (classicPreview || boardLive) {
  await auth.restartWinningStreak("ryanline", "2026-12-09", (id, date) => service.dailyOutcome(id, date) === "win");
}
if (classicPreview || boardLive) {
  await game.restoreClassicCatchHistory((battleId) => {
    const record = service.battles.get(battleId)?.record;
    if (!record?.classic || !record.result?.faintedPokemonIds?.length) return [];
    const ids = playerTeamIds(record);
    const fainted = new Set(record.result.faintedPokemonIds);
    return (record.playerTeam || []).flatMap(({ species }, index) => fainted.has(ids[index]) ? [Dex.species.get(species).id] : []);
  });
}
if (boardService) {
  for (const board of await boardStore.loadAll()) {
    if (board.version !== boardRulesVersion) continue;
    const current = board.id === startupGameDate ? refreshPikaCloneTile(board) : board;
    if (current !== board) await boardStore.save(current);
    boards.set(board.id, Promise.resolve(current));
  }
} else {
  game.setDailyOutcomeLookup((userId, date) => service.dailyOutcome(userId, date));
  if (!classicPreview) await applyInfinightHypeRollback({ auth, game, service });
}
if (!boardPreview && !classicPreview) await discordRecaps.initialize();

function dailyBoard(date) {
  if (!boards.has(date)) {
    const board = generateBoard(date);
    boards.set(date, boardStore.save(board).then(() => board).catch((error) => {
      boards.delete(date);
      throw error;
    }));
  }
  return boards.get(date);
}

const loginAttempts = new Map();
const sharedDailyBoxStartDate = process.env.NUZZLE_SHARED_DAILY_BOX_START_DATE || "2026-11-22";
const sessionCookie = classicPreview ? "nuzzle_classic_session" : "nuzzle_session";
const guestCookie = classicPreview ? "nuzzle_classic_guest" : "nuzzle_guest";
const showdownOrigin = "https://play.pokemonshowdown.com/sprites";
const showdownDownloads = new Map();
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function json(response, statusCode, body, extraHeaders = {}) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  response.end(JSON.stringify(body));
}

function cookies(request) {
  return Object.fromEntries(String(request.headers.cookie || "").split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
    const separator = part.indexOf("=");
    return separator < 0 ? [part, ""] : [part.slice(0, separator), decodeURIComponent(part.slice(separator + 1))];
  }));
}

function sessionToken(request) {
  return cookies(request)[sessionCookie] || "";
}

function guestToken(request) {
  return cookies(request)[guestCookie] || "";
}

function sessionHeader(token, maxAge = Math.floor(SESSION_LIFETIME_MS / 1000)) {
  const secure = production ? "; Secure" : "";
  return `${sessionCookie}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function guestHeader(token, maxAge = Math.floor(SESSION_LIFETIME_MS / 1000)) {
  const secure = production ? "; Secure" : "";
  return `${guestCookie}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function playerForRequest(request) {
  return auth.userForToken(sessionToken(request)) || auth.guestForToken(guestToken(request));
}

function requirePlayer(request) {
  const player = playerForRequest(request);
  if (!player) throw Object.assign(new Error("Please reload to start a guest session."), { statusCode: 401 });
  if (player.isGuest) game.identifyGuest(player.id);
  return player;
}

async function closePastClassicBattles(userId, date = gameDate(new Date(), process.env.NUZZLE_TIME_ZONE)) {
  if (!classicOn(date)) return;
  for (const battle of service.battles.values()) {
    const { record } = battle;
    if (record.userId === userId && record.challengeDate < date && !record.dailyAttemptReset && !record.itemsSettled) {
      await battle.forfeit();
    }
  }
}

function requireUser(request) {
  const user = auth.userForToken(sessionToken(request));
  if (!user) throw Object.assign(new Error("Please log in to continue."), { statusCode: 401 });
  return user;
}

function requireAdmin(request) {
  const user = requireUser(request);
  if (!user.isAdmin) throw Object.assign(new Error("Administrator access is required."), { statusCode: 403 });
  return user;
}

function clientAddress(request) {
  const directAddress = request.socket.remoteAddress || "unknown";
  const localProxy = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(directAddress);
  if (!localProxy) return directAddress;
  return String(request.headers["x-forwarded-for"] || "").split(",")[0].trim() || directAddress;
}

function rateLimitLogin(request) {
  const key = clientAddress(request);
  const now = Date.now();
  const recent = (loginAttempts.get(key) || []).filter((timestamp) => now - timestamp < 10 * 60 * 1000);
  if (recent.length >= 20) throw Object.assign(new Error("Too many login attempts. Please wait and try again."), { statusCode: 429 });
  recent.push(now);
  loginAttempts.set(key, recent);
}

async function requestBytes(request, maximumLength) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maximumLength) throw Object.assign(new Error("Request body is too large."), { statusCode: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function requestBody(request) {
  const bytes = await requestBytes(request, 64 * 1024);
  if (!bytes.length) return {};
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { statusCode: 400 });
  }
}

function validShowdownAsset(relative) {
  return relative === "itemicons-sheet.png"
    || /^(?:gen5|gen5-back|gen5-shiny|gen5-back-shiny|trainers|types|categories)\/[a-z0-9_.-]+\.png$/i.test(relative);
}

async function fileExists(filename) {
  return (await stat(filename).catch(() => null))?.isFile() || false;
}

async function cacheShowdownAsset(relative, timeoutMs = 15_000) {
  if (!validShowdownAsset(relative)) throw Object.assign(new Error("Not found."), { statusCode: 404 });
  const bundled = path.join(showdownAssetsDirectory, ...relative.split("/"));
  if (await fileExists(bundled)) return { filename: bundled, downloaded: false };
  const cached = path.join(showdownCacheDirectory, ...relative.split("/"));
  if (await fileExists(cached)) return { filename: cached, downloaded: false };
  if (process.env.NUZZLE_DISABLE_SPRITE_FETCH === "1") {
    return { filename: path.join(frontendDirectory, "assets", "trainers", "mystery.png"), downloaded: false };
  }
  if (showdownDownloads.has(relative)) return showdownDownloads.get(relative);

  const pending = (async () => {
    const url = `${showdownOrigin}/${relative.split("/").map(encodeURIComponent).join("/")}`;
    let response;
    try {
      response = await fetch(url, { headers: { Connection: "close" }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      throw Object.assign(new Error(`Sprite source request failed: ${error.message}`), { statusCode: 502 });
    }
    if (response.status === 404) throw Object.assign(new Error("Sprite not found."), { statusCode: 404 });
    if (!response.ok) throw Object.assign(new Error(`Sprite source returned ${response.status}.`), { statusCode: 502 });
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length < pngSignature.length || !bytes.subarray(0, pngSignature.length).equals(pngSignature)) {
      throw Object.assign(new Error("Sprite source returned an invalid image."), { statusCode: 502 });
    }
    await mkdir(path.dirname(cached), { recursive: true });
    const temporary = `${cached}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, bytes);
    await rename(temporary, cached);
    return { filename: cached, downloaded: true };
  })().finally(() => showdownDownloads.delete(relative));
  showdownDownloads.set(relative, pending);
  return pending;
}

function showdownAssetCatalog() {
  const species = [...new Set(Dex.species.all().filter((entry) => entry.exists && entry.spriteid && !entry.spriteid.includes("/")).map((entry) => entry.spriteid))].sort();
  const types = Dex.types.all().filter((entry) => entry.exists).map((entry) => entry.name).sort();
  return [
    "itemicons-sheet.png",
    ...types.map((name) => `types/${name}.png`),
    ...["Physical", "Special", "Status"].map((name) => `categories/${name}.png`),
    ...showdownTrainerSpriteIds.map((id) => `trainers/${id}.png`),
    ...["gen5", "gen5-back", "gen5-shiny", "gen5-back-shiny"].flatMap((directory) => species.map((id) => `${directory}/${id}.png`)),
  ];
}

async function warmShowdownCache() {
  let pending = showdownAssetCatalog();
  let downloaded = 0;
  let notFound = 0;
  while (pending.length) {
    const retry = [];
    for (const relative of pending) {
      try {
        const result = await cacheShowdownAsset(relative, 5_000);
        if (result.downloaded) {
          downloaded++;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      } catch (error) {
        if (error.statusCode === 404) notFound++;
        else retry.push(relative);
      }
    }
    if (!retry.length) break;
    console.log(`Showdown sprite warmup will retry ${retry.length} temporary failures.`);
    pending = retry;
    await new Promise((resolve) => setTimeout(resolve, 60_000));
  }
  console.log(`Showdown sprite warmup finished: ${downloaded} cached, ${notFound} unavailable.`);
}

async function api(request, response, pathname) {
  const date = gameDate(new Date(), timeZone);
  const classic = classicOn(date);
  const boardMode = !classic && Boolean(boardService);
  const battles = boardMode ? boardService : service;
  if (request.method === "GET" && pathname === "/api/recap/previous") {
    json(response, 200, discordRecaps.previousRecap());
    return true;
  }
  if (request.method === "GET" && pathname === "/api/health") {
    json(response, 200, { ok: true, engine: "pokemon-showdown", format: "gen9customgame", mode: classic ? "classic" : boardMode ? "board" : "legacy", cutoverDate: classic && boardLive ? classicStartDate : cutover?.date ?? null, discordRecap: discordRecaps.status() });
    return true;
  }
  if (request.method === "GET" && pathname === "/api/auth/me") {
    const user = auth.userForToken(sessionToken(request));
    if (user) {
      json(response, 200, { user });
      return true;
    }
    const guest = auth.guestForToken(guestToken(request));
    if (guest) {
      json(response, 200, { user: guest });
      return true;
    }
    const created = await auth.createGuest();
    json(response, 200, { user: created.user }, { "Set-Cookie": guestHeader(created.token) });
    return true;
  }
  if (request.method === "POST" && pathname === "/api/auth/register") {
    rateLimitLogin(request);
    const body = await requestBody(request);
    const guest = auth.guestForToken(guestToken(request));
    const today = await trainers.current();
    const result = await auth.register(body.username, body.password, { guestId: guest?.id || null, streakStartDate: today.date });
    if (!boardMode && guest?.id === result.user.id) await game.promoteGuest(result.user.id);
    json(response, 201, { user: result.user }, { "Set-Cookie": [sessionHeader(result.token), guestHeader("", 0)] });
    return true;
  }
  if (request.method === "POST" && pathname === "/api/auth/login") {
    rateLimitLogin(request);
    const body = await requestBody(request);
    const result = await auth.login(body.username, body.password);
    json(response, 200, { user: result.user }, { "Set-Cookie": [sessionHeader(result.token), guestHeader("", 0)] });
    return true;
  }
  if (request.method === "POST" && pathname === "/api/auth/logout") {
    await auth.logout(sessionToken(request));
    json(response, 200, { ok: true }, { "Set-Cookie": sessionHeader("", 0) });
    return true;
  }
  if (request.method === "GET" && pathname === "/api/account/avatars") {
    requireUser(request);
    json(response, 200, { sprites: avatarSprites });
    return true;
  }
  if (request.method === "PUT" && pathname === "/api/account/avatar") {
    const user = requireUser(request);
    const body = await requestBody(request);
    json(response, 200, { user: await auth.updateAvatar(user.id, body.spriteId) });
    return true;
  }
  if (request.method === "PUT" && pathname === "/api/account/welcome") {
    const user = requireUser(request);
    json(response, 200, { user: await auth.acknowledgeWelcome(user.id) });
    return true;
  }
  if (request.method === "GET" && pathname === "/api/roster") {
    json(response, 200, { roster: publicContent({ classic }).pokemon });
    return true;
  }
  if (request.method === "GET" && pathname === "/api/content") {
    json(response, 200, publicContent({ classic }));
    return true;
  }
  if (request.method === "GET" && pathname === "/api/today") {
    const { opponentTeam, ...today } = await trainers.current();
    const classicToday = classicOn(today.date);
    if (boardService || classicToday) {
      const matchups = classicToday ? classicPokemonMatchups : pokemonMatchups;
      const trainer = { ...today.trainer, pokemon: today.trainer.pokemon.map((mon) => ({ ...mon, matchups: matchups(mon) })) };
      json(response, 200, { ...today, trainer, ...(classicToday ? { classic: true } : { board: await dailyBoard(today.date) }) });
    } else {
      json(response, 200, today);
    }
    return true;
  }
  if (boardMode && request.method === "GET" && pathname === "/api/nuzzle/catalog") {
    json(response, 200, { pokemon: nuzzleCatalog(), moves: nuzzleMoveCatalog(), items: nuzzleHeldItems() });
    return true;
  }
  if (classic && request.method === "GET" && ["/api/leaderboard", "/api/leaderboard/streak"].includes(pathname)) {
    const player = requirePlayer(request);
    const { date } = await trainers.current();
    const identity = (id) => auth.identityById(id);
    const history = [...pastBattleRecords, ...Array.from(battles.battles.values(), ({ record }) => record)];
    const best = allTimeWinningStreak(history, date, identity);
    let longestStreak = null;
    if (best) {
      const { loss, lastWin, ...record } = best;
      const team = loss ? classicBattleTeam(loss, null, classicPokemonDetails) : [];
      longestStreak = {
        ...record,
        loss: loss ? { trainer: loss.trainerName, team } : null,
        missedDay: Object.hasOwn(best, "lastWin"),
        lastWin: lastWin ? {
          date: lastWin.challengeDate,
          trainer: lastWin.trainerName,
          team: classicBattleTeam(lastWin, null, classicPokemonDetails),
        } : null,
      };
    }
    json(response, 200, { date, longestStreak, entries: battles.classicLeaderboard(date, identity, player.id, classicPokemonDetails) });
    return true;
  }
  if (classic && request.method === "GET" && pathname === "/api/leaderboard/collections") {
    requirePlayer(request);
    const { date } = await trainers.current();
    const records = [...battles.battles.values()].map(({ record }) => record);
    const registeredIdentity = (id) => auth.userById(id);
    const collections = await game.classicRankingCollections(registeredIdentity);
    json(response, 200, {
      ...classicCollectionRanks(records, collections, registeredIdentity, classicPokedex, classicTypeCounts, classicAwardProgress(date)),
      pokedexCatalog: classicPokedex.map(({ id, name, spriteId }) => ({ id, name, spriteId })),
      typeCounts: classicTypeCounts,
    });
    return true;
  }
  if (boardMode && request.method === "GET" && ["/api/leaderboard", "/api/leaderboard/daily", "/api/leaderboard/streak"].includes(pathname)) {
    const player = requirePlayer(request);
    const today = await trainers.current();
    if (!battles.dailyBattle(player.id, today.date)?.record.itemsSettled) {
      throw Object.assign(new Error("Complete today's battle before viewing the leaderboard."), { statusCode: 403 });
    }
    json(response, 200, { date: today.date, entries: battles.nuzzleLeaderboard(today.date, (id) => auth.identityById(id), cutover) });
    return true;
  }
  if (!classic && request.method === "GET" && pathname === "/api/leaderboard/daily") {
    const player = requirePlayer(request);
    const today = await trainers.current();
    if (today.date >= sharedDailyBoxStartDate && !player.isAdmin && !["win", "loss"].includes(service.dailyOutcome(player.id, today.date))) {
      throw Object.assign(new Error("Complete today's battle before viewing the leaderboard."), { statusCode: 403 });
    }
    json(response, 200, {
      date: today.date,
      entries: service.dailyLeaderboard(today.date, (userId) => auth.identityById(userId)),
    });
    return true;
  }
  if (request.method === "GET" && pathname === "/api/leaderboard/streak") {
    const player = requirePlayer(request);
    const today = await trainers.current();
    if (today.date >= sharedDailyBoxStartDate && !player.isAdmin && !["win", "loss"].includes(service.dailyOutcome(player.id, today.date))) {
      throw Object.assign(new Error("Complete today's battle before viewing the leaderboard."), { statusCode: 403 });
    }
    json(response, 200, {
      date: today.date,
      entries: service.streakLeaderboard(today.date, (userId) => auth.identityById(userId)),
    });
    return true;
  }
  if (request.method === "GET" && pathname === "/api/leaderboard") {
    const player = requirePlayer(request);
    const today = await trainers.current();
    if (today.date >= sharedDailyBoxStartDate && !player.isAdmin && !["win", "loss"].includes(service.dailyOutcome(player.id, today.date))) {
      throw Object.assign(new Error("Complete today's battle before viewing the leaderboard."), { statusCode: 403 });
    }
    const entries = service.combinedLeaderboard(today.date, (playerId) => auth.identityById(playerId), player.id);
    json(response, 200, {
      date: today.date,
      entries,
      standing: leaderboardStanding(entries),
    });
    return true;
  }
  const leaderboardResultMatch = pathname.match(/^\/api\/leaderboard\/results\/([0-9a-f-]+)$/i);
  if (request.method === "GET" && leaderboardResultMatch) {
    const player = requirePlayer(request);
    const today = await trainers.current();
    const unlocked = classic || (boardMode
      ? battles.dailyBattle(player.id, today.date)?.record.itemsSettled
      : today.date < sharedDailyBoxStartDate || player.isAdmin || ["win", "loss"].includes(service.dailyOutcome(player.id, today.date)));
    if (!unlocked) {
      throw Object.assign(new Error("Complete today's battle before viewing the leaderboard."), { statusCode: 403 });
    }
    const identityById = (playerId) => auth.identityById(playerId);
    const result = boardMode
      ? battles.nuzzleLeaderboardResult(leaderboardResultMatch[1], today.date, identityById)
      : service.leaderboardResult(leaderboardResultMatch[1], today.date, identityById, classicPokemonDetails);
    if (!result) throw Object.assign(new Error("Leaderboard result not found."), { statusCode: 404 });
    json(response, 200, result);
    return true;
  }
  if (pathname === "/api/admin/trainers") {
    requireAdmin(request);
    if (request.method === "GET") {
      json(response, 200, await trainers.adminState());
      return true;
    }
    if (request.method === "POST") {
      await trainers.add(await requestBody(request));
      json(response, 201, await trainers.adminState());
      return true;
    }
    throw Object.assign(new Error("Method not allowed."), { statusCode: 405 });
  }
  if (request.method === "PUT" && pathname === "/api/admin/trainers/order") {
    requireAdmin(request);
    const body = await requestBody(request);
    await trainers.reorder(body.ids);
    json(response, 200, await trainers.adminState());
    return true;
  }
  const trainerMatch = pathname.match(/^\/api\/admin\/trainers\/([0-9a-f-]+)$/i);
  if (request.method === "PUT" && trainerMatch) {
    requireAdmin(request);
    await trainers.update(trainerMatch[1], await requestBody(request));
    json(response, 200, await trainers.adminState());
    return true;
  }
  if (request.method === "DELETE" && trainerMatch) {
    requireAdmin(request);
    await trainers.remove(trainerMatch[1]);
    json(response, 200, await trainers.adminState());
    return true;
  }
  if (request.method === "GET" && pathname === "/api/game") {
    const user = requirePlayer(request);
    await closePastClassicBattles(user.id);
    const state = boardMode ? { date: (await trainers.current()).date } : await game.get(user.id);
    const dailyBattle = battles.dailyBattle(user.id, state.date);
    json(response, 200, {
      ...state,
      ...(classic ? { streak: battles.currentStreak(user.id, state.date, user.streakStartDate || undefined) } : {}),
      dailyBattleAttempted: battles.hasDailyAttempt(user.id, state.date),
      dailyBattleId: dailyBattle?.record.id || null,
      dailyBattleEnded: Boolean(dailyBattle?.stream.battle?.ended),
      canExpireRunForTesting: Boolean(user.isAdmin && process.env.NUZZLE_ENABLE_RUN_TEST_CONTROLS === "1"),
    });
    return true;
  }
  if (!boardMode && request.method === "PUT" && pathname === "/api/game/run-reset/acknowledge") {
    const user = requirePlayer(request);
    json(response, 200, await game.acknowledgeRunReset(user.id));
    return true;
  }
  if (request.method === "POST" && pathname === "/api/admin/battle/reset") {
    const user = requireAdmin(request);
    const state = boardMode ? await trainers.current() : await game.get(user.id);
    await battles.resetDailyAttempt(user.id, state.date);
    json(response, 200, { date: state.date, reset: true });
    return true;
  }
  if (!boardMode && request.method === "POST" && pathname === "/api/admin/wipe-me") {
    const user = requireAdmin(request);
    const state = await game.get(user.id);
    await service.resetDailyAttempt(user.id, state.date);
    const wiped = await game.resetForTesting(user.id);
    json(response, 200, {
      ...wiped,
      dailyBattleAttempted: false,
      dailyBattleId: null,
      dailyBattleEnded: false,
    });
    return true;
  }
  if (!boardMode && request.method === "POST" && pathname === "/api/admin/run/expire") {
    if (process.env.NUZZLE_ENABLE_RUN_TEST_CONTROLS !== "1") throw Object.assign(new Error("Run test controls are disabled."), { statusCode: 404 });
    const user = requireAdmin(request);
    const state = await game.get(user.id);
    await service.resetDailyAttempt(user.id, state.date);
    const expired = await game.expireForTesting(user.id);
    json(response, 200, {
      ...expired,
      dailyBattleAttempted: false,
      dailyBattleId: null,
      dailyBattleEnded: false,
      canExpireRunForTesting: true,
    });
    return true;
  }
  const encounterMatch = pathname.match(/^\/api\/game\/encounters\/(\d+)(?:\/(choose|starter-preview))?$/);
  if (!boardMode && request.method === "POST" && encounterMatch) {
    const user = requirePlayer(request);
    await closePastClassicBattles(user.id);
    if (classic) {
      const body = await requestBody(request);
      const slot = Number(encounterMatch[1]);
      const action = encounterMatch[2];
      const state = action === "choose" ? await game.claimClassicEncounter(user.id, slot, body)
        : action === "starter-preview" ? await game.classicStarterPreview(user.id, slot, body)
          : await game.revealEncounter(user.id, slot, body.date);
      json(response, 200, state);
      return true;
    }
    if (encounterMatch[2] === "starter-preview") return false;
    if (encounterMatch[2] === "choose") {
      const body = await requestBody(request);
      if (!Number.isInteger(body.candidateIndex)) throw Object.assign(new Error("Choose one of the revealed Pokémon."), { statusCode: 400 });
      json(response, 200, await game.claimEncounter(user.id, Number(encounterMatch[1]), body.candidateIndex));
    } else {
      json(response, 200, await game.revealEncounter(user.id, Number(encounterMatch[1])));
    }
    return true;
  }
  if (!boardMode && request.method === "PUT" && pathname === "/api/game/team") {
    const user = requirePlayer(request);
    await closePastClassicBattles(user.id);
    const body = await requestBody(request);
    json(response, 200, await game.setTeam(user.id, body.teamIds));
    return true;
  }
  const classicBuildMatch = pathname.match(/^\/api\/game\/pokemon\/([a-z0-9]+)\/build$/);
  if (classic && request.method === "PATCH" && classicBuildMatch) {
    const user = requirePlayer(request);
    await closePastClassicBattles(user.id);
    json(response, 200, await game.editClassicPokemon(user.id, classicBuildMatch[1], await requestBody(request)));
    return true;
  }
  const shopMatch = pathname.match(/^\/api\/game\/shop\/([a-z0-9-]+)$/);
  if (!boardMode && !classic && request.method === "POST" && shopMatch) {
    const user = requirePlayer(request);
    const body = await requestBody(request);
    json(response, 200, await game.buy(user.id, shopMatch[1], body.quantity));
    return true;
  }
  const pokemonItemMatch = pathname.match(/^\/api\/game\/pokemon\/([a-z0-9]+)\/(equip|unequip|train)$/);
  if (!boardMode && !classic && request.method === "POST" && pokemonItemMatch) {
    const user = requirePlayer(request);
    const body = await requestBody(request);
    const result = pokemonItemMatch[2] === "equip"
      ? await game.equip(user.id, pokemonItemMatch[1], body.itemId, body.sourcePokemonId)
      : pokemonItemMatch[2] === "unequip"
        ? await game.unequip(user.id, pokemonItemMatch[1])
        : await game.useTrainingItem(user.id, pokemonItemMatch[1], body.itemId, body.options);
    json(response, 200, result);
    return true;
  }
  const pokemonTrainingMatch = pathname.match(/^\/api\/game\/pokemon\/([a-z0-9]+)\/training\/(quote|apply)$/);
  if (!boardMode && !classic && request.method === "POST" && pokemonTrainingMatch) {
    const user = requirePlayer(request);
    const body = await requestBody(request);
    const result = pokemonTrainingMatch[2] === "quote"
      ? await game.quoteTrainingBuild(user.id, pokemonTrainingMatch[1], body.build)
      : await game.applyTrainingBuild(user.id, pokemonTrainingMatch[1], body.build, body.expectedCost, body.idempotencyKey);
    json(response, 200, result);
    return true;
  }
  if (classic && request.method === "GET" && pathname === "/api/achievements") {
    const player = requirePlayer(request);
    const { date } = await trainers.current();
    const collection = await game.classicCollection(player.id);
    const history = [...battles.battles.values()].map(({ record }) => record).filter(({ userId }) => userId === player.id);
    const secretAwards = classicAwardProgress(date).get(player.id) || [];
    json(response, 200, { pokedex: classicPokedex, typeCounts: classicTypeCounts, ...classicAchievements(history, collection, classicPokemonDetails, secretAwards) });
    return true;
  }
  if (classicPreview && request.method === "POST" && pathname === "/api/preview/hazards") {
    const user = requirePlayer(request);
    const hazardMoves = ["Stealth Rock", "Spikes", "Toxic Spikes", "Sticky Web"];
    json(response, 201, await battles.create({
      partyIds: ["smeargle", "corviknight"],
      leadId: "smeargle",
      playerTeam: [
        { species: "Smeargle", moves: hazardMoves },
        { species: "Corviknight", moves: ["Defog", "Roost", "Iron Head", "Protect"] },
      ],
      opponentTeam: [{ species: "Shuckle", moves: hazardMoves }],
      trainerName: "Hazard Practice",
      classic: true,
    }, user.id));
    return true;
  }
  if (classicPreview && request.method === "POST" && pathname === "/api/preview/barriers") {
    const user = requirePlayer(request);
    json(response, 201, await battles.create({
      partyIds: ["raichu", "pidgeot", "gyarados", "ninetalesalola", "slowking", "smeargle"],
      leadId: "raichu",
      playerTeam: [
        { species: "Raichu", item: "Light Clay", moves: ["Light Screen", "Reflect", "Protect", "Thunderbolt"] },
        { species: "Pidgeot", moves: ["Fly", "Dig", "Roost", "Protect"] },
        { species: "Gyarados", moves: ["Bounce", "Dive", "Waterfall", "Protect"] },
        { species: "Ninetales-Alola", ability: "Snow Cloak", item: "Light Clay", moves: ["Snowscape", "Aurora Veil", "Rain Dance", "Sunny Day"] },
        { species: "Slowking", item: "Smooth Rock", moves: ["Trick Room", "Future Sight", "Sandstorm", "Slack Off"] },
        { species: "Smeargle", item: "Terrain Extender", moves: ["Grassy Terrain", "Misty Terrain", "Electric Terrain", "Psychic Terrain"] },
      ],
      opponentTeam: [
        { species: "Latios", level: 45, moves: ["Luster Purge", "Psyshock"] },
        { species: "Metagross", level: 50, moves: ["Bullet Punch", "Confusion"] },
      ],
      opponentTeamOrder: [1, 2],
      opponentCanSwitch: false,
      trainerName: "Barrier and Flight Practice",
      classic: true,
    }, user.id));
    return true;
  }
  if (classicPreview && request.method === "POST" && pathname === "/api/preview/battle") {
    const user = requirePlayer(request);
    json(response, 201, await battles.create({
      partyIds: ["dragapult", "banette", "magikarp"],
      leadId: "dragapult",
      playerTeam: [
        { species: "Dragapult", moves: ["Phantom Force", "Shadow Ball", "Dragon Darts", "Protect"] },
        { species: "Banette", moves: ["Shadow Force", "Shadow Sneak", "Protect"] },
        { species: "Magikarp", level: 5, moves: ["Splash", "Tackle"] },
      ],
      opponentTeam: [
        { species: "Gastly", level: 8, moves: ["Shadow Ball"] },
        { species: "Typhlosion", level: 45, moves: ["Flamethrower"] },
      ],
      opponentTeamOrder: [1, 2],
      opponentCanSwitch: false,
      trainerName: "Battle Practice",
      classic: true,
    }, user.id));
    return true;
  }
  if (request.method === "POST" && pathname === "/api/battles") {
    const user = requirePlayer(request);
    const body = await requestBody(request);
    const today = await trainers.current();
    if (date !== today.date) throw Object.assign(new Error("The daily trainer changed. Reload before starting a battle."), { statusCode: 409 });
    await closePastClassicBattles(user.id, today.date);
    if (boardMode && (body.boardId !== today.date || body.boardVersion !== boardRulesVersion)) {
      throw Object.assign(new Error("The daily board changed. Reload before starting a battle."), { statusCode: 409 });
    }
    const build = boardMode
      ? nuzzleBattleTeam(await dailyBoard(today.date), body.partyIds, body.leadId, body.movesBySpecies, body.optionsBySpecies)
      : { playerTeam: await game.battleTeam(user.id, body.partyIds, body.leadId) };
    json(response, 201, await battles.create({
      partyIds: body.partyIds,
      leadId: body.leadId,
      ...build,
      opponentTeam: today.opponentTeam,
      trainerName: today.trainer.name,
      trainerSpriteId: today.trainer.spriteId,
      challengeDate: today.date,
      challengeNumber: today.number,
      classic: classic || undefined,
    }, user.id));
    return true;
  }
  const match = pathname.match(/^\/api\/battles\/([0-9a-f-]+)(?:\/(choices|forfeit))?$/i);
  if (!match) return false;
  const user = requirePlayer(request);
  await closePastClassicBattles(user.id);
  const battle = battles.get(match[1], user.id);
  if (request.method === "GET" && !match[2]) {
    json(response, 200, battle.state());
    return true;
  }
  if (request.method === "POST" && match[2] === "choices") {
    const body = await requestBody(request);
    json(response, 200, await battle.choose(body.action || {}, body.rqid));
    return true;
  }
  if (request.method === "POST" && match[2] === "forfeit") {
    json(response, 200, await battle.forfeit());
    return true;
  }
  throw Object.assign(new Error("Method not allowed."), { statusCode: 405 });
}

async function staticFile(response, pathname) {
  const relative = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
  let filename = path.resolve(frontendDirectory, relative);
  if (filename !== frontendDirectory && !filename.startsWith(`${frontendDirectory}${path.sep}`)) {
    throw Object.assign(new Error("Not found."), { statusCode: 404 });
  }
  let metadata = await stat(filename).catch(() => null);
  if (!metadata?.isFile() && relative.startsWith("assets/showdown/")) {
    filename = (await cacheShowdownAsset(relative.slice("assets/showdown/".length))).filename;
    metadata = await stat(filename);
  }
  if (!metadata?.isFile()) throw Object.assign(new Error("Not found."), { statusCode: 404 });
  response.writeHead(200, {
    "Content-Type": contentTypes[path.extname(filename)] || "application/octet-stream",
    "Cache-Control": relative.startsWith("assets/showdown/") ? "public, max-age=31536000, immutable"
      : relative.startsWith("assets/encounter-maps/") ? "public, max-age=86400" : "no-cache",
    "Content-Length": metadata.size,
    "X-Content-Type-Options": "nosniff",
  });
  createReadStream(filename).pipe(response);
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      if (!await api(request, response, url.pathname)) json(response, 404, { error: "API route not found." });
      return;
    }
    await staticFile(response, url.pathname);
  } catch (error) {
    const statusCode = Number(error.statusCode) || (error.code === "ENOENT" ? 404 : 500);
    if (statusCode >= 500) console.error(error);
    json(response, statusCode, { error: error.message || "Request failed." });
  }
});

server.listen(port, host, () => {
  console.log(`Nuzzle is running at http://${host}:${port}`);
  if (!boardPreview && !classicPreview) discordRecaps.start();
  if (production && process.env.NUZZLE_DISABLE_SPRITE_WARMUP !== "1") {
    void warmShowdownCache().catch((error) => console.error("Showdown sprite warmup failed:", error));
  }
});

export { server };
