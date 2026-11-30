import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { defaultTimeZone, gameDate, previousGameDate } from "./game-clock.js";

function completedBattles(service, date) {
  return [...service.battles.values()]
    .filter((battle) => battle.record.challengeDate === date && !battle.record.dailyAttemptReset)
    .map((battle) => ({ battle, state: battle.state() }))
    .filter(({ state }) => state.ended);
}

export function dailyDiscordRecap(service, date, userById = () => null) {
  const attempts = completedBattles(service, date);
  const first = attempts[0];
  const trainerName = first?.battle.record.trainerName || first?.state.opponent.name || "Today's trainer";
  const trainerSpriteId = first?.battle.record.trainerSpriteId || first?.state.opponent.spriteId || null;
  const challengeNumber = first?.battle.record.challengeNumber || first?.state.challengeNumber || null;
  const playerWins = attempts.filter(({ state }) => state.winner === "Player");
  const trainerWins = attempts.length - playerWins.length;
  const opponentKos = attempts.flatMap(({ state }) => state.knockouts)
    .filter((knockout) => knockout.defeated?.side === "player" && knockout.credited?.side === "opponent")
    .map((knockout) => knockout.credited);
  const koCounts = new Map();
  for (const pokemon of opponentKos) {
    const id = pokemon.id || pokemon.name;
    const current = koCounts.get(id) || { id, name: pokemon.name || pokemon.nickname || id, spriteId: pokemon.spriteId || id, kos: 0 };
    current.kos += 1;
    koCounts.set(id, current);
  }
  const deadliestPokemon = [...koCounts.values()].sort((left, right) => right.kos - left.kos || left.name.localeCompare(right.name))[0] || null;
  const survivorCounts = playerWins.map(({ state }) => state.player.team.filter((pokemon) => !pokemon.fainted).length);
  const flawlessAttempts = playerWins.filter(({ state }) => state.player.team.length > 0 && state.player.team.every((pokemon) => !pokemon.fainted));
  const flawlessWinners = flawlessAttempts.map(({ battle }) => userById(battle.record.userId)?.username).filter(Boolean);
  return {
    date,
    challengeNumber,
    trainerName,
    trainerSpriteId,
    challengers: attempts.length,
    playerWins: playerWins.length,
    trainerWins,
    trainerWinPercent: attempts.length ? Math.round(trainerWins / attempts.length * 100) : 0,
    deadliestPokemon,
    averageSurvivors: survivorCounts.length ? survivorCounts.reduce((sum, value) => sum + value, 0) / survivorCounts.length : null,
    flawlessWins: flawlessAttempts.length,
    flawlessWinners,
  };
}

function plural(value, singular, pluralValue = `${singular}s`) {
  return value === 1 ? singular : pluralValue;
}

function publicAssetUrl(publicUrl, relative) {
  return `${String(publicUrl || "").replace(/\/+$/, "")}/${relative.split("/").map(encodeURIComponent).join("/")}`;
}

function trainerSpritePath(spriteId) {
  if (spriteId === "brock") return "assets/trainers/brock.png";
  if (spriteId === "ratchet") return "assets/trainers/ratchet.png";
  if (spriteId === "tai") return "assets/sprites/digimon/tai.svg";
  if (spriteId === "wes") return "assets/sprites/wes.webp";
  if (spriteId === "ramsay" || spriteId === "diya") return `assets/trainers/${spriteId}.svg`;
  return `assets/showdown/trainers/${spriteId}.png`;
}

function pokemonSpritePath(spriteId) {
  const customMatch = String(spriteId || "").match(/^digimon\/([a-z0-9-]+)$/);
  return customMatch
    ? `assets/sprites/digimon/${customMatch[1]}.svg`
    : `assets/showdown/gen5/${spriteId}.png`;
}

function localMinutes(now, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return Number(values.hour) * 60 + Number(values.minute);
}

export function discordRecapPayload(recap, { publicUrl = "https://nuzzle-game.duckdns.org" } = {}) {
  const title = recap.challengeNumber ? `Nuzzle #${recap.challengeNumber} Daily Report` : "Daily Nuzzle Report";
  const trainerSprite = recap.trainerSpriteId
    ? publicAssetUrl(publicUrl, trainerSpritePath(recap.trainerSpriteId))
    : null;
  const deadliestSprite = recap.deadliestPokemon?.spriteId
    ? publicAssetUrl(publicUrl, pokemonSpritePath(recap.deadliestPokemon.spriteId))
    : null;
  if (!recap.challengers) {
    return {
      username: "Nuzzle",
      allowed_mentions: { parse: [] },
      embeds: [{
        title,
        description: `No challengers completed the battle against **${recap.trainerName}**.`,
        color: 0xc28e4a,
        ...(trainerSprite ? { thumbnail: { url: trainerSprite } } : {}),
        footer: { text: recap.date },
      }],
    };
  }
  const resultLine = `**${recap.trainerName}** defeated **${recap.trainerWinPercent}%** of **${recap.challengers} ${plural(recap.challengers, "challenger")}**! ${recap.playerWins} ${plural(recap.playerWins, "player")} won and ${recap.trainerWins} lost.`;
  const deadliestLine = recap.deadliestPokemon
    ? `Their **deadliest Pokémon** was **${recap.deadliestPokemon.name}** who knocked out **${recap.deadliestPokemon.kos}** player ${plural(recap.deadliestPokemon.kos, "Pokémon", "Pokémon")}.`
    : "No knockouts were attributed to the trainer's Pokémon.";
  const survivorLine = recap.playerWins
    ? `Winning teams escaped with an average of **${recap.averageSurvivors.toFixed(1)} survivors**.`
    : `No challenger defeated **${recap.trainerName}**.`;
  const flawlessNames = recap.flawlessWinners.length ? ` including those of: ${recap.flawlessWinners.join(", ")}.` : ".";
  const flawlessLine = `**${recap.flawlessWins}** ${plural(recap.flawlessWins, "victory", "victories")} ${recap.flawlessWins === 1 ? "was" : "were"} flawless${flawlessNames} 🏆`;
  const reportDate = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${recap.date}T12:00:00Z`));
  return {
    username: "Nuzzle",
    allowed_mentions: { parse: [] },
    embeds: [{
      title,
      description: `${resultLine}\n\n${deadliestLine}\n\n${survivorLine}\n\n${flawlessLine}`,
      color: 0xc28e4a,
      ...(trainerSprite ? { thumbnail: { url: trainerSprite } } : {}),
      ...(deadliestSprite ? { image: { url: deadliestSprite } } : {}),
      footer: { text: reportDate },
    }],
  };
}

export class DiscordRecapScheduler {
  constructor({
    service,
    filename,
    webhookUrl = "",
    timeZone = defaultTimeZone,
    now = () => new Date(),
    fetchImpl = globalThis.fetch,
    publicUrl = "https://nuzzle-game.duckdns.org",
    intervalMs = 60_000,
    postHour = 7,
    postMinute = 30,
    logger = console,
    userById = () => null,
  }) {
    this.service = service;
    this.filename = filename;
    this.webhookUrl = String(webhookUrl || "").trim();
    this.timeZone = timeZone;
    this.now = now;
    this.fetchImpl = fetchImpl;
    this.publicUrl = publicUrl;
    this.intervalMs = intervalMs;
    this.postHour = postHour;
    this.postMinute = postMinute;
    this.logger = logger;
    this.userById = userById;
    this.data = { version: 1, posted: {} };
    this.timer = null;
    this.running = null;
    this.writeSequence = 0;
  }

  async initialize() {
    await mkdir(path.dirname(this.filename), { recursive: true });
    try {
      const stored = JSON.parse(await readFile(this.filename, "utf8"));
      if (stored?.posted && typeof stored.posted === "object") this.data = { version: 1, posted: { ...stored.posted } };
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  async save() {
    const temporary = `${this.filename}.${process.pid}.${++this.writeSequence}.tmp`;
    await writeFile(temporary, `${JSON.stringify(this.data, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    await rename(temporary, this.filename);
  }

  async postPreviousDay() {
    if (!this.webhookUrl) return false;
    if (localMinutes(this.now(), this.timeZone) < this.postHour * 60 + this.postMinute) return false;
    if (this.running) return this.running;
    this.running = (async () => {
      const date = previousGameDate(gameDate(this.now(), this.timeZone));
      if (this.data.posted[date]) return false;
      const recap = dailyDiscordRecap(this.service, date, this.userById);
      const response = await this.fetchImpl(this.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(discordRecapPayload(recap, { publicUrl: this.publicUrl })),
      });
      if (!response.ok) throw new Error(`Discord recap webhook returned ${response.status}.`);
      this.data.posted[date] = this.now().toISOString();
      await this.save();
      return true;
    })();
    try {
      return await this.running;
    } finally {
      this.running = null;
    }
  }

  start() {
    if (!this.webhookUrl || this.timer) return;
    const post = () => this.postPreviousDay().catch((error) => this.logger.error("Discord daily recap failed:", error));
    void post();
    this.timer = setInterval(post, this.intervalMs);
    this.timer.unref?.();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  status() {
    return {
      enabled: Boolean(this.webhookUrl),
      lastPostedDate: Object.keys(this.data.posted).sort().at(-1) || null,
      schedule: `${String(this.postHour).padStart(2, "0")}:${String(this.postMinute).padStart(2, "0")}`,
      timeZone: this.timeZone,
    };
  }

  previousRecap() {
    const date = previousGameDate(gameDate(this.now(), this.timeZone));
    const recap = dailyDiscordRecap(this.service, date, this.userById);
    return { recap, payload: discordRecapPayload(recap, { publicUrl: this.publicUrl }) };
  }
}
