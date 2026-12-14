import crypto from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import "./custom-battle-species.js";
import { buildBrockTeam } from "./teams.js";
import { pokemonSetView } from "./pokemon-set-view.js";
import { datesAfter, gameDate, gameNumber, nextGameDate, nextRolloverAt } from "./game-clock.js";
import { avatarSpriteIds, trainerSpriteIds } from "./trainer-sprite-ids.js";
import { isClassicSpecies } from "./classic-rules.js";
import { boostsEvasion, canLearnHiddenPower, isHiddenPower } from "./move-rules.js";
import { generateEncounterMoves } from "./movesets.js";

const require = createRequire(import.meta.url);
const { Dex, Teams, toID } = require("pokemon-showdown");

const spriteNames = new Map([
  ["ltsurge", "Lt. Surge"],
]);
function trainerSpriteName(id) {
  if (spriteNames.has(id)) return spriteNames.get(id);
  return id.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}
export const avatarSprites = Object.freeze(avatarSpriteIds.map((id) => Object.freeze({ id, name: trainerSpriteName(id) })));
export const trainerSprites = Object.freeze(trainerSpriteIds.map((id) => Object.freeze({ id, name: trainerSpriteName(id) })));
const spriteIds = new Set(trainerSprites.map((sprite) => sprite.id));

function trainerError(message, statusCode = 400) {
  throw Object.assign(new Error(message), { statusCode });
}

function validateTeam(teamText) {
  const text = String(teamText || "").trim();
  if (!text) trainerError("Paste a Showdown team.");
  let team;
  try {
    team = Teams.import(text);
  } catch {
    trainerError("That Showdown team could not be parsed.");
  }
  if (!Array.isArray(team) || team.length < 1 || team.length > 6) trainerError("A trainer team must contain between one and six Pokémon.");
  for (const set of team) {
    const species = Dex.species.get(set.species || set.name);
    if (!species.exists) trainerError(`Unknown Pokémon: ${set.species || set.name || "unnamed set"}.`);
    if (!Array.isArray(set.moves) || set.moves.length < 1 || set.moves.length > 4) trainerError(`${species.name} needs between one and four moves.`);
    for (const moveName of set.moves) {
      const move = Dex.moves.get(moveName);
      if (!move.exists) trainerError(`${species.name} has an unknown move: ${moveName}.`);
      if (boostsEvasion(move)) trainerError(`${move.name} is unavailable because it can raise evasion.`);
      if (isHiddenPower(move) && !canLearnHiddenPower(species)) trainerError("Only Unown can learn Hidden Power.");
    }
    if (canLearnHiddenPower(species)) {
      if (!set.moves.every((name) => isHiddenPower(Dex.moves.get(name)))) trainerError("Unown can only learn Hidden Power.");
      set.moves = ["Hidden Power"];
      set.hpType = "Normal";
    }
    if (set.ability && !Dex.abilities.get(set.ability).exists) trainerError(`${species.name} has an unknown ability: ${set.ability}.`);
    if (set.item && !Dex.items.get(set.item).exists) trainerError(`${species.name} has an unknown item: ${set.item}.`);
    if (set.nature && !Dex.natures.get(set.nature).exists) trainerError(`${species.name} has an unknown nature: ${set.nature}.`);
    set.name ||= species.name;
    set.species = species.name;
    set.level ||= 100;
  }
  return { text, team };
}

function trainerDetails({ name, spriteId, teamText }) {
  const trainerName = String(name || "").trim();
  if (trainerName.length < 1 || trainerName.length > 40) trainerError("Trainer name must be between 1 and 40 characters.");
  if (!spriteIds.has(spriteId)) trainerError("Choose a valid trainer sprite.");
  const { text, team } = validateTeam(teamText);
  return { name: trainerName, spriteId, teamText: text, team };
}

function defaultTrainer() {
  return {
    id: "brock-default",
    name: "Brock",
    spriteId: "brock",
    teamText: Teams.export(buildBrockTeam()),
    team: buildBrockTeam(),
    fallback: true,
  };
}

function snapshot(trainer, date) {
  return {
    date,
    number: gameNumber(date),
    publishedAt: new Date().toISOString(),
    trainer: structuredClone(trainer),
  };
}

function publicTrainer(trainer, includeTeamText = false) {
  return {
    id: trainer.id,
    name: trainer.name,
    spriteId: trainer.spriteId,
    pokemon: trainer.team.map(pokemonSetView),
    ...(includeTeamText ? { teamText: trainer.teamText } : {}),
  };
}

export class TrainerStore {
  constructor(filename, { timeZone = process.env.NUZZLE_TIME_ZONE || "America/New_York", now = () => new Date(), classic = false } = {}) {
    this.filename = filename;
    this.timeZone = timeZone;
    this.now = now;
    this.classic = classic;
    this.data = { version: 1, queue: [], daily: {} };
    this.pending = Promise.resolve();
    this.writeSequence = 0;
  }

  async initialize() {
    await mkdir(path.dirname(this.filename), { recursive: true });
    try {
      const stored = JSON.parse(await readFile(this.filename, "utf8"));
      this.data = {
        version: 1,
        queue: Array.isArray(stored.queue) ? stored.queue : [],
        daily: stored.daily && typeof stored.daily === "object" ? stored.daily : {},
      };
      let changed = false;
      const today = this.data.daily[gameDate(this.now(), this.timeZone)]?.trainer;
      for (const trainer of today ? [...this.data.queue, today] : this.data.queue) {
        let edited = false;
        for (const set of trainer.team) {
          const species = Dex.species.get(set.species);
          if (canLearnHiddenPower(species)) {
            if (set.moves.length === 1 && set.moves[0] === "Hidden Power" && set.hpType === "Normal") continue;
            set.moves = ["Hidden Power"];
            set.hpType = "Normal";
            edited = true;
            continue;
          }
          const moves = set.moves.filter((name) => {
            const move = Dex.moves.get(name);
            return !boostsEvasion(move) && !isHiddenPower(move);
          });
          if (moves.length === set.moves.length) continue;
          const defaults = species.num < 0 ? ["Tackle"] : generateEncounterMoves(set.species);
          set.moves = [...new Set([...moves, ...defaults])].slice(0, set.moves.length);
          edited = true;
        }
        if (edited) {
          trainer.teamText = Teams.export(trainer.team);
          changed = true;
        }
      }
      if (changed) await this.save();
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.save();
    }
  }

  async save() {
    const sequence = ++this.writeSequence;
    const temporary = `${this.filename}.${process.pid}.${sequence}.tmp`;
    await writeFile(temporary, `${JSON.stringify(this.data, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    await rename(temporary, this.filename);
  }

  async mutate(operation) {
    let result;
    this.pending = this.pending.catch(() => {}).then(async () => {
      result = await operation();
      await this.save();
    });
    await this.pending;
    return result;
  }

  ensureThrough(date) {
    const knownDates = Object.keys(this.data.daily).sort();
    if (!knownDates.length) {
      this.data.daily[date] = snapshot(defaultTrainer(), date);
      return;
    }
    const latest = knownDates.at(-1);
    for (const missingDate of datesAfter(latest, date)) {
      const trainer = this.data.queue.shift() || defaultTrainer();
      this.data.daily[missingDate] = snapshot(trainer, missingDate);
    }
    if (!this.data.daily[date]) this.data.daily[date] = snapshot(this.data.queue.shift() || defaultTrainer(), date);
    // Challenge numbering can be rebased independently of the immutable daily
    // trainer selection. Refreshing this field preserves today's opponent and
    // every player's run while allowing a new numbered season to begin.
    this.data.daily[date].number = gameNumber(date);
  }

  classicOn(date) {
    return typeof this.classic === "function" ? this.classic(date) : this.classic;
  }

  eligibleTrainer(trainer, date) {
    return this.classicOn(date) && !trainer.team.every((set) => isClassicSpecies(set.species))
      ? defaultTrainer() : trainer;
  }

  async current() {
    return this.mutate(() => {
      const now = this.now();
      const date = gameDate(now, this.timeZone);
      this.ensureThrough(date);
      const challenge = this.data.daily[date];
      const trainer = this.eligibleTrainer(challenge.trainer, date);
      return {
        date,
        number: challenge.number,
        nextRolloverAt: nextRolloverAt(now, this.timeZone),
        trainer: publicTrainer(trainer),
        opponentTeam: structuredClone(trainer.team),
      };
    });
  }

  async adminState() {
    return this.mutate(() => {
      const now = this.now();
      const date = gameDate(now, this.timeZone);
      this.ensureThrough(date);
      return {
        current: {
          date,
          number: this.data.daily[date].number,
          trainer: publicTrainer(this.eligibleTrainer(this.data.daily[date].trainer, date)),
        },
        queue: this.data.queue.map((trainer, index) => ({
          ...publicTrainer(trainer, true),
          scheduledDate: Array.from({ length: index + 1 }).reduce((value) => nextGameDate(value), date),
        })),
        sprites: trainerSprites,
      };
    });
  }

  async add(details) {
    return this.mutate(() => {
      const trainer = trainerDetails(details);
      const date = gameDate(this.now(), this.timeZone);
      this.ensureThrough(date);
      this.validateScheduledTeam(trainer, date, this.data.queue.length);
      this.data.queue.push({
        id: crypto.randomUUID(),
        ...trainer,
        createdAt: new Date().toISOString(),
      });
      return true;
    });
  }

  validateScheduledTeam(trainer, date, index) {
    let scheduledDate = date;
    for (let offset = 0; offset <= index; offset++) scheduledDate = nextGameDate(scheduledDate);
    if (this.classicOn(scheduledDate) && !trainer.team.every(({ species }) => isClassicSpecies(species))) {
      trainerError("Choose only Pokémon from generations 1–4.");
    }
  }

  async update(id, details) {
    return this.mutate(() => {
      const date = gameDate(this.now(), this.timeZone);
      this.ensureThrough(date);
      const index = this.data.queue.findIndex((trainer) => trainer.id === id);
      if (index < 0) trainerError("Queued trainer not found.", 404);
      const current = this.data.queue[index];
      const trainer = trainerDetails(details);
      if (current.teamText !== trainer.teamText) this.validateScheduledTeam(trainer, date, index);
      this.data.queue[index] = { ...current, ...trainer };
      return true;
    });
  }

  async replaceDailyPokemon(date, fromSpecies, replacementTeamText) {
    return this.mutate(() => {
      const challenge = this.data.daily[date];
      if (!challenge) trainerError(`No trainer has been published for ${date}.`, 404);

      const parsed = validateTeam(replacementTeamText);
      if (parsed.team.length !== 1) trainerError("A live Pokémon replacement must contain exactly one set.");

      const fromId = Dex.species.get(fromSpecies).id;
      const replacement = parsed.team[0];
      const index = challenge.trainer.team.findIndex((set) => Dex.species.get(set.species || set.name).id === fromId);
      if (index < 0) return false;

      challenge.trainer.team[index] = replacement;
      challenge.trainer.teamText = Teams.export(challenge.trainer.team);
      return true;
    });
  }

  async replaceDailyTrainer(date, { id, name, spriteId, teamText }) {
    return this.mutate(() => {
      const challenge = this.data.daily[date];
      if (!challenge) trainerError(`No trainer has been published for ${date}.`, 404);
      if (challenge.trainer.id === id) return false;

      const trainerName = String(name || "").trim();
      if (trainerName.length < 1 || trainerName.length > 40) trainerError("Trainer name must be between 1 and 40 characters.");
      if (!spriteIds.has(spriteId)) trainerError("Choose a valid trainer sprite.");
      const parsed = validateTeam(teamText);
      challenge.trainer = {
        id,
        name: trainerName,
        spriteId,
        teamText: parsed.text,
        team: parsed.team,
        createdAt: new Date().toISOString(),
      };
      return true;
    });
  }

  async promoteQueuedTrainer(date, name) {
    return this.mutate(() => {
      this.ensureThrough(date);
      const challenge = this.data.daily[date];
      const matches = (trainer) => toID(trainer.name) === toID(name);
      if (matches(challenge.trainer)) return false;
      const index = this.data.queue.findIndex(matches);
      if (index === -1) trainerError(`${name} was not found in the trainer queue.`, 404);
      const trainer = this.data.queue[index];
      const ineligible = this.classicOn(date) ? trainer.team.filter(({ species }) => !isClassicSpecies(species)) : [];
      if (ineligible.length) trainerError(`${name}'s queued team includes Pokémon outside generations 1–4: ${ineligible.map(({ species }) => species).join(", ")}.`);
      const displaced = challenge.trainer;
      this.data.queue.splice(index, 1, ...(displaced.fallback ? [] : [displaced]));
      challenge.trainer = structuredClone(trainer);
      return true;
    });
  }

  async simplifyDailyStats(date) {
    return this.mutate(() => {
      const challenge = this.data.daily[date];
      if (!challenge) trainerError(`No trainer has been published for ${date}.`, 404);

      let changed = false;
      for (const set of challenge.trainer.team) {
        for (const field of ["ivs", "evs", "nature"]) {
          if (!(field in set)) continue;
          delete set[field];
          changed = true;
        }
      }
      if (changed) challenge.trainer.teamText = Teams.export(challenge.trainer.team);
      return changed;
    });
  }

  async reorder(ids) {
    return this.mutate(() => {
      if (!Array.isArray(ids) || ids.length !== this.data.queue.length || new Set(ids).size !== ids.length) trainerError("The trainer order is invalid.");
      const trainers = new Map(this.data.queue.map((trainer) => [trainer.id, trainer]));
      if (ids.some((id) => !trainers.has(id))) trainerError("The trainer order is out of date.", 409);
      this.data.queue = ids.map((id) => trainers.get(id));
      return true;
    });
  }

  async remove(id) {
    return this.mutate(() => {
      const index = this.data.queue.findIndex((trainer) => trainer.id === id);
      if (index < 0) trainerError("Queued trainer not found.", 404);
      this.data.queue.splice(index, 1);
      return true;
    });
  }
}

export { validateTeam };
