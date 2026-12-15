import { boardLineLabel, boardTileLabel, columns, qualifyingBoardLines } from "./nuzzle-lines.js";
import { achievementBadgeDetail, achievementsPreview, bindAchievementsPreview, bindSlidingPanels, compactAchievements, sampleCollectionRanks, sampleShinyCharmEarners, slidingPanels } from "./achievements-preview.js";

(function () {
  "use strict";

  const toId = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const sprite = (id, back = false, currentSpriteId = null, shiny = null) => {
    const speciesId = mons[id]?.speciesId || id;
    const isShiny = shiny ?? Boolean(mons[id]?.shiny);
    const spriteId = currentSpriteId || mons[id]?.spriteId || pokemonContent.get(speciesId)?.spriteId || speciesId;
    const customMatch = String(spriteId).match(/^digimon\/([a-z0-9-]+)$/);
    if (customMatch) return `assets/sprites/digimon/${encodeURIComponent(customMatch[1])}.svg`;
    const directory = isShiny ? (back ? "gen5-back-shiny" : "gen5-shiny") : (back ? "gen5-back" : "gen5");
    return `assets/showdown/${directory}/${encodeURIComponent(spriteId)}.png`;
  };
  let spriteBounds = {};
  const spriteBoundsReady = fetch("assets/showdown/sprite-bounds.json", { cache: "force-cache" })
    .then((response) => response.ok ? response.json() : {})
    .catch(() => ({}))
    .then((bounds) => {
      spriteBounds = bounds;
      requestAnimationFrame(alignBattleSprites);
      return bounds;
    });
  const healthTone = (percent) => percent <= 20 ? "critical" : percent <= 50 ? "warning" : "healthy";
  const trainerSprite = (id = "brock") => {
    if (id === "brock") return "assets/trainers/brock.png";
    if (id === "ratchet") return "assets/trainers/ratchet.png";
    if (id === "tai") return "assets/sprites/digimon/tai.svg";
    if (id === "wes") return "assets/sprites/wes.webp";
    if (id === "ramsay" || id === "diya") return `assets/trainers/${id}.svg`;
    return `assets/showdown/trainers/${encodeURIComponent(id)}.png`;
  };
  const defaultAccountAvatarId = "unknownf";
  const leaderboardTrophies = ["", "gold", "silver", "bronze"];
  const streakHolderNames = new Intl.ListFormat("en-US");
  const app = document.querySelector("#app");
  const tooltip = document.querySelector("#tooltip");
  const tappedTooltips = new WeakMap();
  const localPreview = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const previewParams = new URLSearchParams(location.search);
  const placeTrainer = localPreview && previewParams.has("place-trainer");
  const previewStreak = localPreview && previewParams.has("preview-streak");
  const previewAchievements = localPreview && previewParams.has("preview-achievements");
  const previewBadgeSample = previewParams.get("preview-badges");
  const previewShinyCatchCount = previewParams.get("preview-shiny-catches");
  let achievementData = null;
  let achievementError = false;
  const previewBattlePath = localPreview && (previewParams.has("preview-battle") ? "/api/preview/battle"
    : previewParams.has("preview-barriers") ? "/api/preview/barriers"
      : previewParams.has("preview-hazards") ? "/api/preview/hazards" : null);
  const trainerPlacementKey = "nuzzleTrainerPlacement";
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("[data-trainer-pokemon], [data-battler-tip], [data-leaderboard-mon], [data-result-mon], [data-reference-mon]")) hideTooltip();
  }, true);
  const savedTheme = localStorage.getItem("nuzzleTheme");
  const battleConfirmations = Object.fromEntries(["move", "switch"].map((type) =>
    [type, localStorage.getItem(`nuzzle-confirm-${type}`) !== "off"]));
  const showdownEffectPreloads = Object.values(window.BattleEffects || {}).flatMap((effect) => {
    if (!effect.url) return [];
    const image = new Image();
    image.src = effect.url;
    return [image];
  });

  let mons = {
    flareon: { name: "Flareon", types: ["Fire"], ability: "Flash Fire", item: "Charcoal", nature: "Adamant", natureUp: "Atk", natureDown: "SpA", hp: "100.0% (263/263)", stats: "Atk 296 / Def 156 / SpA 226 / SpD 256 / Spe 166", moves: ["Flamethrower", "Quick Attack", "Bite", "Will-O-Wisp"] },
    raichu: { name: "Raichu", types: ["Electric"], ability: "Static", item: "Magnet", nature: "Timid", natureUp: "Spe", natureDown: "Atk", hp: "100.0% (261/261)", stats: "Atk 216 / Def 146 / SpA 216 / SpD 196 / Spe 256", moves: ["Thunderbolt", "Thunder Punch", "Surf", "Nasty Plot"] },
    vaporeon: { name: "Vaporeon", types: ["Water"], ability: "Water Absorb", item: "Leftovers", nature: "Bold", natureUp: "Def", natureDown: "Atk", hp: "100.0% (401/401)", stats: "Atk 166 / Def 156 / SpA 256 / SpD 226 / Spe 166", moves: ["Surf", "Ice Beam", "Shadow Ball", "Wish"] },
    gengar: { name: "Gengar", types: ["Ghost", "Poison"], ability: "Cursed Body", item: "Spell Tag", nature: "Modest", natureUp: "SpA", natureDown: "Atk", hp: "100.0% (261/261)", stats: "Atk 166 / Def 156 / SpA 296 / SpD 186 / Spe 256", moves: ["Shadow Ball", "Sludge Bomb", "Thunderbolt", "Hypnosis"] },
    venusaur: { name: "Venusaur", types: ["Grass", "Poison"], ability: "Overgrow", item: "Miracle Seed", nature: "Calm", natureUp: "SpD", natureDown: "Atk", hp: "100.0% (301/301)", stats: "Atk 200 / Def 202 / SpA 236 / SpD 236 / Spe 196", moves: ["Giga Drain", "Sludge Bomb", "Earth Power", "Synthesis"] },
    pidgeot: { name: "Pidgeot", types: ["Normal", "Flying"], ability: "Keen Eye", item: "Sharp Beak", nature: "Jolly", natureUp: "Spe", natureDown: "SpA", hp: "100.0% (307/307)", stats: "Atk 196 / Def 186 / SpA 176 / SpD 176 / Spe 218", moves: ["Air Slash", "U-turn", "Quick Attack", "Roost"] },
    arcanine: { name: "Arcanine", types: ["Fire"], ability: "Intimidate", item: "Sitrus Berry", nature: "Adamant", natureUp: "Atk", natureDown: "SpA", hp: "100.0% (321/321)", stats: "Atk 256 / Def 196 / SpA 236 / SpD 196 / Spe 226", moves: ["Flamethrower", "Crunch", "Extreme Speed", "Will-O-Wisp"] },
    lapras: { name: "Lapras", types: ["Water", "Ice"], ability: "Water Absorb", item: "Leftovers", nature: "Modest", natureUp: "SpA", natureDown: "Atk", hp: "100.0% (401/401)", stats: "Atk 206 / Def 196 / SpA 206 / SpD 226 / Spe 156", moves: ["Surf", "Ice Beam", "Thunderbolt", "Sing"] },
    alakazam: { name: "Alakazam", types: ["Psychic"], ability: "Synchronize", item: "Twisted Spoon", nature: "Timid", natureUp: "Spe", natureDown: "Atk", hp: "100.0% (251/251)", stats: "Atk 136 / Def 126 / SpA 306 / SpD 226 / Spe 276", moves: ["Psychic", "Shadow Ball", "Energy Ball", "Calm Mind"] },
    machamp: { name: "Machamp", types: ["Fighting"], ability: "No Guard", item: "Black Belt", nature: "Adamant", natureUp: "Atk", natureDown: "SpA", hp: "100.0% (321/321)", stats: "Atk 296 / Def 196 / SpA 166 / SpD 206 / Spe 146", moves: ["Dynamic Punch", "Knock Off", "Stone Edge", "Bullet Punch"] },
    nidoking: { name: "Nidoking", types: ["Poison", "Ground"], ability: "Sheer Force", item: "Life Orb", nature: "Timid", natureUp: "Spe", natureDown: "Atk", hp: "100.0% (303/303)", stats: "Atk 220 / Def 190 / SpA 206 / SpD 186 / Spe 206", moves: ["Earth Power", "Sludge Bomb", "Ice Beam", "Thunderbolt"] },
    exeggutor: { name: "Exeggutor", types: ["Grass", "Psychic"], ability: "Chlorophyll", item: "Sitrus Berry", nature: "Quiet", natureUp: "SpA", natureDown: "Spe", hp: "100.0% (331/331)", stats: "Atk 226 / Def 206 / SpA 286 / SpD 166 / Spe 146", moves: ["Psychic", "Giga Drain", "Sludge Bomb", "Sleep Powder"] },
  };

  const fallbackToday = {
    date: "2026-10-22",
    number: 1,
    trainer: {
      name: "Brock",
      spriteId: "brock",
      pokemon: ["steelix", "golem", "rhyperior", "aerodactyl", "sudowoodo", "magcargo"].map((id) => ({ id, name: id, spriteId: id })),
    },
  };
  const partyIds = ["flareon", "raichu", "vaporeon", "gengar", "venusaur", "pidgeot"];
  const pcIds = [...partyIds, "arcanine", "lapras", "alakazam", "machamp", "nidoking", "exeggutor"];
  const moves = {
    flamethrower: { name: "Flamethrower", type: "Fire", pp: "24/24", power: 90, accuracy: "100%", description: "Has a 10% chance to burn the target.", effectiveness: "Super effective vs. Steelix (2×)" },
    bite: { name: "Bite", type: "Dark", pp: "40/40", power: 60, accuracy: "100%", description: "Has a 30% chance to make the target flinch.", effectiveness: "Neutral damage vs. Steelix (1×)" },
    quickattack: { name: "Quick Attack", type: "Normal", pp: "48/48", power: 40, accuracy: "100%", description: "Usually moves first.", effectiveness: "Not very effective vs. Steelix (½×)" },
    willowisp: { name: "Will-O-Wisp", type: "Fire", pp: "24/24", power: "-", accuracy: "85%", description: "Burns the target.", effectiveness: "Status move" },
  };

  let route = "home";
  let currentUser = null;
  let boardSlots = Array(6).fill(null);
  let boardPickedTiles = Array(6).fill(null);
  let boardCatalog = new Map();
  let boardMoveCatalog = new Map();
  let boardItemCatalog = new Map();
  let boardMoves = {};
  let boardOptions = {};
  let activeBoardSlot = 0;
  let boardFilter = null;
  let boardQuery = "";
  let boardPickingReplacement = false;
  let authOpen = false;
  let authMode = "login";
  let authLoading = false;
  let authError = "";
  let welcomeOpen = false;
  let welcomeLoading = false;
  let welcomeError = "";
  let avatarPickerOpen = false;
  let avatarSprites = [];
  let avatarLoading = false;
  let avatarSaving = false;
  let avatarError = "";
  let avatarQuery = "";
  let pendingRoute = null;
  let theme = savedTheme === "dark" ? "dark" : "light";
  let gameState = null;
  let contentLoaded = false;
  let pokemonContent = new Map();
  let abilityContent = new Map();
  let team = new Set(partyIds);
  let pcOrder = [...pcIds];
  let encounters = [];
  let pcBoxScrollTop = 0;
  let encountersRevealedThisVisit = new Set();
  let encounterPreview = null;
  let encounterListScrollTop = 0;
  let battleState = null;
  let battleLoading = false;
  let battleError = "";
  let battleLogExpanded = false;
  let battleReferenceOpen = false;
  let battleSelection = null;
  let battleLogFollow = true;
  let battleLogScrollTop = 0;
  let battleLogHasNew = false;
  let battleLogThrough = null;
  let animatingBattleControls = null;
  let battleAnimating = false;
  let pendingBattleAnimation = null;
  let battleAnimationRun = 0;
  let lastShowdownAnimation = "";
  let lastShowdownEngine = "";
  let lastShowdownHandoffError = "";
  const battleSpriteCalibration = Object.freeze({
    player: Object.freeze({ x: -40, y: 56, scale: 1.26 }),
    opponent: Object.freeze({ x: 41, y: -3, scale: 2.04 }),
  });
  let resultOverlayOpen = false;
  let victoryStanding = null;
  let victoryStandingLoading = false;
  let victoryStandingError = "";
  let victoryStandingRequest = 0;
  let balance = 50000;
  let selectedPcId = null;
  let pcDetailView = "summary";
  let pcSummaryMoveId = null;
  let pcSummaryAbilityId = null;
  let pcSwapMode = false;
  let pcItemMode = false;
  let pendingPcItemId = null;
  let pendingPcItemTransfer = null;
  let selectedNature = null;
  let pcItemMessage = "";
  let trainingDraft = null;
  let trainingMoveSlot = null;
  let trainingMoveSearch = "";
  let trainingMessage = "";
  let trainingTransactionKey = null;
  let selectedLeadId = null;
  let gameBusy = false;
  let purchaseMessage = "";
  let activeShopGroup = "Held Items";
  let martSearch = "";
  let martSheetItemId = null;
  let martSheetMode = null;
  let martListScrollTop = 0;
  let activeBagGroup = "Held Items";
  let bagSearch = "";
  let inventory = {};
  let todayState = fallbackToday;
  let rolloverTimer = null;
  let countdownTimer = null;
  let adminConfig = null;
  let configBusy = false;
  let configError = "";
  let battleResetBusy = false;
  let battleResetMessage = "";
  let wipeMeBusy = false;
  let wipeMeMessage = "";
  let moreCardOpen = null;
  let leaderboardData = null;
  let leaderboardLoading = false;
  let leaderboardError = "";
  let streakRecordOpen = false;
  let leaderboardScrollTop = 0;
  let classicLeaderboardTab = 0;
  let collectionRanks = null;
  let collectionRankError = false;
  let leaderboardScrollCaptureLocked = false;
  let leaderboardResultId = null;
  let leaderboardResultUsername = "";
  let leaderboardResult = null;
  let leaderboardResultLoading = false;
  let leaderboardResultError = "";
  let leaderboardResultRequest = 0;
  let trainerFormOpen = false;
  let trainerQueueScrollTop = 0;
  let trainerEditingId = null;
  const emptyTrainerDraft = () => ({ name: "", spriteId: defaultAccountAvatarId, teamText: "" });
  let trainerDraft = emptyTrainerDraft();

  function trainerDraftStorageKey() {
    return currentUser?.id ? `nuzzleTrainerDraft:${currentUser.id}` : null;
  }

  function loadTrainerDraft() {
    trainerDraft = emptyTrainerDraft();
    const key = trainerDraftStorageKey();
    if (!key) return;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (!saved || typeof saved !== "object") return;
      trainerDraft = {
        name: String(saved.name || "").slice(0, 40),
        spriteId: String(saved.spriteId || defaultAccountAvatarId),
        teamText: String(saved.teamText || ""),
      };
    } catch {}
  }

  function saveTrainerDraft() {
    if (trainerEditingId) return;
    const key = trainerDraftStorageKey();
    if (key) localStorage.setItem(key, JSON.stringify(trainerDraft));
  }

  function clearTrainerDraft() {
    const key = trainerDraftStorageKey();
    if (key) localStorage.removeItem(key);
    trainerDraft = emptyTrainerDraft();
  }

  function applyGameState(nextState) {
    if (nextState.canExpireRunForTesting == null && gameState?.canExpireRunForTesting) nextState.canExpireRunForTesting = true;
    if (todayState.classic && gameState?.date === nextState.date) {
      nextState = { ...gameState, ...nextState };
    } else if (todayState.classic) {
      encounterPreview = null;
      encountersRevealedThisVisit.clear();
    }
    gameState = nextState;
    balance = nextState.money;
    inventory = { ...nextState.inventory };
    encounters = nextState.encounters || [];
    team = new Set(nextState.teamIds || []);
    pcOrder = nextState.roster.map((pokemon) => pokemon.id);
    mons = Object.fromEntries(nextState.roster.map((pokemon) => [pokemon.id, pokemon]));
  }

  async function loadContent() {
    if (contentLoaded) return;
    const result = await apiRequest("/api/content");
    shopItems = result.items;
    if (todayState.classic) boardMoveCatalog = new Map(result.moves.map((move) => [move.id, move]));
    pokemonContent = new Map(result.pokemon.map((pokemon) => [pokemon.id, pokemon]));
    abilityContent = new Map(result.abilities.map((ability) => [ability.id, ability]));
    contentLoaded = true;
  }

  async function loadGame() {
    if (todayState.board) {
      const state = await apiRequest("/api/game");
      if (battleState?.ended && battleState.challengeDate !== state.date) {
        battleState = null;
        resultOverlayOpen = false;
        if (route === "battle") route = "home";
      }
      gameState = state;
      return;
    }
    await loadContent();
    applyGameState(await apiRequest("/api/game"));
    if (todayState.classic && battleState && battleState.challengeDate !== gameState.date) {
      battleState = null;
      resultOverlayOpen = false;
      if (route === "battle" || route === "lead") route = "home";
    }
  }

  function battleSpriteSource(pokemon, side) {
    return sprite(pokemon.id, side === "player", pokemon.spriteId, pokemon.shiny);
  }

  async function loadToday() {
    const next = await apiRequest("/api/today");
    if (next.classic && todayState.board) {
      route = "home";
      selectedLeadId = null;
      battleState = null;
      resultOverlayOpen = false;
      leaderboardData = null;
      contentLoaded = false;
    }
    const boardRulesChanged = next.board?.version !== todayState.board?.version;
    if (next.board && (!boardCatalog.size || boardRulesChanged)) {
      const { pokemon, moves, items } = await apiRequest("/api/nuzzle/catalog");
      boardCatalog = new Map(pokemon.map((mon) => [mon.id, mon]));
      boardMoveCatalog = new Map(moves.map((move) => [move.id, move]));
      boardItemCatalog = new Map(items.map((item) => [item.id, item]));
      for (const mon of pokemon) {
        mon.calculatedStats = Object.fromEntries(Object.entries(mon.baseStats).map(([stat, value]) =>
          [stat, stat === "hp" && value === 1 ? 1 : 2 * value + 31 + (stat === "hp" ? 110 : 5)]));
      }
    }
    if (next.board && (next.date !== todayState.board?.id || boardRulesChanged)) {
      let saved;
      try { saved = JSON.parse(localStorage.getItem("nuzzleBoardTeam")); } catch {}
      boardSlots = Array.from({ length: 6 }, (_, i) => saved?.date === next.date && boardCatalog.has(saved.slots?.[i]) ? saved.slots[i] : null);
      boardPickedTiles = boardSlots.map((id, i) => {
        const tile = saved?.version === next.board.version ? saved.pickedTiles?.[i] : null;
        return id && Number.isInteger(tile) && next.board.cells[tile]?.candidates.includes(id) ? tile : null;
      });
      boardMoves = Object.fromEntries(boardSlots.filter(Boolean).map((id) => {
        const mon = boardCatalog.get(id);
        const savedMoves = saved?.moves?.[id] ?? mon.defaultMoves;
        const allowed = new Set(mon.moveIds);
        const seen = new Set();
        return [id, Array.from({ length: 4 }, (_, index) => {
          const move = savedMoves?.[index];
          if (!allowed.has(move) || seen.has(move)) return null;
          seen.add(move);
          return move;
        })];
      }));
      boardOptions = Object.fromEntries(boardSlots.filter(Boolean).map((id) => {
        const options = saved?.options?.[id];
        const mon = boardCatalog.get(id);
        return [id, {
          ability: mon.abilityOptions.find(({ id }) => id === options?.ability)?.id ?? toId(mon.ability),
          item: boardItemCatalog.has(options?.item) ? options.item : "",
        }];
      }));
      activeBoardSlot = Math.max(0, boardSlots.indexOf(null));
      boardFilter = null;
      boardQuery = "";
      boardPickingReplacement = false;
      selectedLeadId = null;
      if (route === "lead" || route === "leaderboard") route = "home";
    }
    todayState = next;
    clearTimeout(rolloverTimer);
    const delay = Math.max(1000, Date.parse(todayState.nextRolloverAt) - Date.now() + 500);
    rolloverTimer = setTimeout(async () => {
      try {
        await loadToday();
        if (currentUser) await loadGame();
        render();
      } catch {}
    }, Math.min(delay, 2_147_000_000));
  }

  function countdownText() {
    const remaining = Math.max(0, Math.ceil((Date.parse(todayState.nextRolloverAt) - Date.now()) / 1000));
    if (!Number.isFinite(remaining)) return "--:--:--";
    const hours = Math.floor(remaining / 3600);
    const minutes = Math.floor((remaining % 3600) / 60);
    const seconds = remaining % 60;
    return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
  }

  function updateCountdown() {
    clearTimeout(countdownTimer);
    const output = document.querySelector("[data-rollover-countdown]");
    if (!output) return;
    output.textContent = countdownText();
    countdownTimer = setTimeout(updateCountdown, 1000 - (Date.now() % 1000) + 20);
  }

  async function loadLeaderboard() {
    if (!currentUser || leaderboardLoading) return;
    leaderboardLoading = true;
    leaderboardError = "";
    collectionRanks = null;
    collectionRankError = false;
    render();
    const userId = currentUser.id;
    const [streak, collections] = await Promise.allSettled([
      apiRequest("/api/leaderboard"),
      todayState.classic ? apiRequest("/api/leaderboard/collections") : null,
    ]);
    leaderboardLoading = false;
    if (currentUser?.id !== userId) return;
    if (streak.status === "fulfilled") leaderboardData = streak.value;
    else leaderboardError = streak.reason.message;
    if (collections.status === "rejected") collectionRankError = true;
    else if (collections.value) {
      collectionRanks = previewAchievements ? sampleCollectionRanks(collections.value) : collections.value;
    }
    if (route === "leaderboard") render();
  }

  async function openLeaderboardResult(entry) {
    const scrollRegion = document.querySelector(".leaderboard-content");
    if (scrollRegion) leaderboardScrollTop = scrollRegion.scrollTop;
    const request = ++leaderboardResultRequest;
    leaderboardResultId = entry.battleId;
    leaderboardResultUsername = entry.username;
    leaderboardResult = null;
    leaderboardResultLoading = true;
    leaderboardResultError = "";
    render();
    try {
      const result = await apiRequest(`/api/leaderboard/results/${encodeURIComponent(entry.battleId)}`);
      if (request !== leaderboardResultRequest) return;
      leaderboardResult = result;
    } catch (error) {
      if (request !== leaderboardResultRequest) return;
      leaderboardResultError = error.message;
    } finally {
      if (request === leaderboardResultRequest) {
        leaderboardResultLoading = false;
        render();
        requestAnimationFrame(() => document.querySelector("[data-close-leaderboard-result].result-close")?.focus({ preventScroll: true }));
      }
    }
  }

  function closeLeaderboardResult() {
    const trigger = leaderboardResultId;
    leaderboardResultRequest++;
    leaderboardResultId = null;
    leaderboardResultUsername = "";
    leaderboardResult = null;
    leaderboardResultLoading = false;
    leaderboardResultError = "";
    leaderboardScrollCaptureLocked = true;
    render();
    requestAnimationFrame(() => {
      const row = document.querySelector(`[data-leaderboard-result="${CSS.escape(trigger || "")}"]`);
      (row?.querySelector(".leaderboard-total") || row)?.focus({ preventScroll: true });
    });
  }

  function closeStreakRecord() {
    streakRecordOpen = false;
    render();
    document.querySelector("[data-open-streak-record]")?.focus({ preventScroll: true });
  }

  async function refreshVictoryStanding() {
    if (todayState.board || todayState.classic) return;
    const request = ++victoryStandingRequest;
    victoryStanding = null;
    victoryStandingError = "";
    if (battleState?.winner !== "Player") {
      victoryStandingLoading = false;
      return;
    }
    victoryStandingLoading = true;
    render();
    try {
      const result = await apiRequest("/api/leaderboard");
      if (request !== victoryStandingRequest) return;
      victoryStanding = result.standing || null;
    } catch (error) {
      if (request !== victoryStandingRequest) return;
      victoryStandingError = error.message;
    } finally {
      if (request === victoryStandingRequest) {
        victoryStandingLoading = false;
        render();
      }
    }
  }

  async function loadAvatarSprites() {
    if (avatarSprites.length || avatarLoading) return;
    avatarLoading = true;
    avatarError = "";
    render();
    try {
      const result = await apiRequest("/api/account/avatars");
      avatarSprites = result.sprites || [];
    } catch (error) {
      avatarError = error.message;
    } finally {
      avatarLoading = false;
      render();
    }
  }

  async function selectAvatar(spriteId) {
    if (avatarSaving) return;
    avatarSaving = true;
    avatarError = "";
    render();
    try {
      const result = await apiRequest("/api/account/avatar", {
        method: "PUT",
        body: JSON.stringify({ spriteId: spriteId || null }),
      });
      currentUser = result.user;
      avatarPickerOpen = false;
      avatarQuery = "";
      if (leaderboardData) {
        const withAvatar = (entry) => entry.username.toLowerCase() === currentUser.username.toLowerCase()
          ? { ...entry, avatarSpriteId: currentUser.avatarSpriteId }
          : entry;
        leaderboardData = {
          ...leaderboardData,
          entries: (leaderboardData.entries || []).map(withAvatar),
        };
      }
    } catch (error) {
      avatarError = error.message;
    } finally {
      avatarSaving = false;
      render();
    }
  }

  async function loadAdminConfig() {
    if (!currentUser?.isAdmin) return;
    configBusy = true;
    configError = "";
    render();
    try {
      adminConfig = await apiRequest("/api/admin/trainers");
    } catch (error) {
      configError = error.message;
    } finally {
      configBusy = false;
      render();
    }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  }

  function avatarContent(user) {
    const source = trainerSprite(user?.avatarSpriteId || defaultAccountAvatarId);
    return `<img class="sprite" src="${source}" alt="">`;
  }

  function avatarChoices(query = avatarQuery) {
    const search = String(query).trim().toLowerCase();
    const selectableSprites = avatarSprites.filter((trainer) => trainer.id !== defaultAccountAvatarId);
    const matches = search
      ? selectableSprites.filter((trainer) => trainer.id.includes(search) || trainer.name.toLowerCase().includes(search))
      : selectableSprites;
    const defaultSelected = !currentUser?.avatarSpriteId || currentUser.avatarSpriteId === defaultAccountAvatarId;
    const defaultChoice = `<button class="avatar-choice${defaultSelected ? " selected" : ""}" type="button" data-avatar-sprite="" aria-label="Unknown trainer" aria-pressed="${defaultSelected}" title="Unknown trainer (default)"><img class="sprite" src="${trainerSprite(defaultAccountAvatarId)}" alt=""></button>`;
    const choices = matches.map((trainer) => {
      const selected = currentUser?.avatarSpriteId === trainer.id;
      return `<button class="avatar-choice${selected ? " selected" : ""}" type="button" data-avatar-sprite="${trainer.id}" aria-label="${escapeHtml(trainer.name)}" aria-pressed="${selected}" title="${escapeHtml(trainer.name)}"><img class="sprite" src="${trainerSprite(trainer.id)}" alt="" loading="lazy"></button>`;
    }).join("");
    return defaultChoice + choices + (matches.length ? "" : '<p class="avatar-empty">No matching avatars.</p>');
  }

  function resetAuthDialog() {
    authError = "";
  }

  async function apiRequest(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: options.body ? { "Content-Type": "application/json", ...options.headers } : options.headers,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && !path.startsWith("/api/auth/")) {
        currentUser = null;
        authOpen = true;
        pendingRoute = route === "home" ? null : route;
      }
      const error = new Error(body.error || `Request failed (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return body;
  }

  function applyTheme() {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#121212" : "#ffffff");
  }

  function openAuth(destination = null) {
    resetAuthDialog();
    authOpen = true;
    authMode = "login";
    authError = "";
    pendingRoute = destination;
    render();
    requestAnimationFrame(() => document.querySelector("#auth-username")?.focus({ preventScroll: true }));
  }

  async function submitAuth(form) {
    if (authLoading) return;
    const fields = new FormData(form);
    const username = String(fields.get("username") || "");
    const password = String(fields.get("password") || "");
    const confirmation = String(fields.get("passwordConfirmation") || "");
    if (authMode === "register" && password !== confirmation) {
      authError = "Passwords do not match.";
      render();
      return;
    }
    authLoading = true;
    authError = "";
    render();
    try {
      const result = await apiRequest(`/api/auth/${authMode}`, {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      currentUser = result.user;
      welcomeOpen = !currentUser.welcomeSeen;
      welcomeError = "";
      loadTrainerDraft();
      authOpen = false;
      const destination = pendingRoute;
      pendingRoute = null;
      if (destination) {
        route = destination === "lead" && battleState && !battleState.ended ? "battle" : destination;
        if (route === "lead") selectedLeadId = null;
      }
      await loadGame();
      await resumeBattle(false);
    } catch (error) {
      authError = error.message;
    } finally {
      authLoading = false;
      render();
    }
  }

  async function logout() {
    if (authLoading) return;
    authLoading = true;
    render();
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } finally {
      currentUser = null;
      welcomeOpen = false;
      welcomeLoading = false;
      welcomeError = "";
      avatarPickerOpen = false;
      avatarSprites = [];
      avatarQuery = "";
      avatarError = "";
      trainerDraft = emptyTrainerDraft();
      trainerFormOpen = false;
      resetAuthDialog();
      battleState = null;
      resultOverlayOpen = false;
      gameState = null;
      encounters = [];
      encountersRevealedThisVisit = new Set();
      encounterListScrollTop = 0;
      mons = {};
      team = new Set();
      pcOrder = [];
      inventory = {};
      authOpen = false;
      route = "home";
      localStorage.removeItem("nuzzleBattleId");
      try {
        const result = await apiRequest("/api/auth/me");
        currentUser = result.user;
        await loadGame();
      } catch {}
      authLoading = false;
      render();
    }
  }

  function acceptBattleState(nextState) {
    const previousState = battleState;
    if (previousState?.id !== nextState.id || previousState.rqid !== nextState.rqid || nextState.ended) battleSelection = null;
    if (nextState.ended) battleReferenceOpen = false;
    if (battleState?.id && battleState.id !== nextState?.id) {
      battleLogFollow = true;
      battleLogHasNew = false;
      lastShowdownAnimation = "";
      lastShowdownEngine = "";
      lastShowdownHandoffError = "";
    }
    const previousId = battleState?.log?.at(-1)?.id || 0;
    const justEnded = Boolean(battleState && battleState.id === nextState?.id && !battleState.ended && nextState?.ended);
    const sameBattle = previousState?.id && previousState.id === nextState?.id;
    const replayIntro = !sameBattle && nextState.turn === 1 && !nextState.ended;
    const newLog = (nextState.log || []).filter((entry) => entry.id > (sameBattle ? previousId : 0));
    const animate = (sameBattle || replayIntro) && newLog.some((entry) => entry.animation);
    battleLogThrough = animate ? (sameBattle ? previousId : 0) : null;
    if (!animate && sameBattle && !battleLogFollow && newLog.some((entry) => entry.category !== "turn")) battleLogHasNew = true;
    pendingBattleAnimation = animate ? {
      battleId: nextState.id,
      entries: newLog,
      visualState: {
        player: structuredClone(sameBattle ? previousState.player?.active : null),
        opponent: structuredClone(sameBattle ? previousState.opponent?.active : null),
        effects: structuredClone(sameBattle ? previousState.effects : {}),
      },
      rosters: {
        player: structuredClone(nextState.player?.team || []),
        opponent: structuredClone(nextState.opponent?.team || []),
      },
      previousPercents: {
        player: previousState?.player?.active?.percent ?? nextState.player?.active?.percent ?? 100,
        opponent: previousState?.opponent?.active?.percent ?? nextState.opponent?.active?.percent ?? 100,
      },
    } : null;
    battleAnimating = Boolean(pendingBattleAnimation);
    animatingBattleControls = battleAnimating ? (sameBattle ? previousState : { ...nextState, moves: [] }) : null;
    battleState = nextState;
    if (justEnded) {
      resultOverlayOpen = !pendingBattleAnimation;
      if (gameState?.dailyBattleId === nextState.id) gameState.dailyBattleEnded = true;
      void refreshVictoryStanding();
    }
  }

  async function startBattle() {
    if (!selectedLeadId || battleLoading || (todayState.classic && !gameState?.battleUnlocked)) return;
    battleLoading = true;
    battleError = "";
    render();
    try {
      acceptBattleState(await apiRequest("/api/battles", {
        method: "POST",
        body: JSON.stringify(todayState.board
          ? { partyIds: boardSlots, leadId: selectedLeadId, boardId: todayState.board.id, boardVersion: todayState.board.version,
              movesBySpecies: Object.fromEntries(boardSlots.map((id) => [id, (boardMoves[id] || []).filter(Boolean)])),
              optionsBySpecies: boardOptions }
          : { partyIds: [...team].slice(0, 6), leadId: selectedLeadId }),
      }));
      if (gameState) gameState.dailyBattleAttempted = true;
      if (gameState) {
        gameState.dailyBattleId = battleState.id;
        gameState.dailyBattleEnded = false;
      }
      resultOverlayOpen = false;
      localStorage.setItem("nuzzleBattleId", battleState.id);
      route = "battle";
    } catch (error) {
      battleError = error.message;
      route = "lead";
    } finally {
      battleLoading = false;
      render();
      scrollTo(0, 0);
    }
  }

  async function submitBattleChoice(action) {
    if (!battleState || battleLoading || battleAnimating || battleState.ended) return;
    battleLoading = true;
    battleError = "";
    render();
    try {
      acceptBattleState(await apiRequest(`/api/battles/${battleState.id}/choices`, {
        method: "POST",
        body: JSON.stringify({ rqid: battleState.rqid, action }),
      }));
      if (battleState.ended && !previewBattlePath) await loadGame();
    } catch (error) {
      battleError = error.message;
    } finally {
      battleLoading = false;
      render();
    }
  }

  async function forfeitBattle() {
    if (!battleState || battleLoading || battleState.ended) return;
    if (battleAnimating) {
      battleAnimationRun++;
      pendingBattleAnimation = null;
      battleAnimating = false;
      battleLogThrough = null;
    }
    battleLoading = true;
    battleError = "";
    render();
    try {
      acceptBattleState(await apiRequest(`/api/battles/${battleState.id}/forfeit`, { method: "POST" }));
      if (battleState.ended && !previewBattlePath) await loadGame();
    } catch (error) {
      battleError = error.message;
    } finally {
      battleLoading = false;
      render();
    }
  }

  function title(includeDate = true) {
    const [year, month, day] = String(todayState.date).split("-");
    const name = `Nuzzle #${todayState.number}: ${todayState.trainer.name}`;
    return includeDate ? `${name} (${Number(month)}/${Number(day)}/${year})` : name;
  }

  function header() {
    const homeHeader = route === "home";
    const screenTitle = route === "battle" && previewBattlePath ? battleState?.opponent.name || "Battle practice" : title();
    const [year, month, day] = String(todayState.date).split("-");
    const accountLabel = currentUser ? `Account for ${currentUser.username}` : "Log in or create an account";
    const accountContent = currentUser ? avatarContent(currentUser) : '<span class="account-head"></span><span class="account-shoulders"></span>';
    const themeIcons = '<svg class="theme-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"></path></svg><svg class="theme-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.4 15.3A8.5 8.5 0 0 1 8.7 3.6 8.5 8.5 0 1 0 20.4 15.3Z"></path></svg>';
    const titleBlock = homeHeader
      ? `<div class="header-title-group"><h1 class="screen-title">Daily ${title(false)}</h1><p class="screen-meta"><time datetime="${todayState.date}">${Number(month)}/${Number(day)}/${year}</time><span aria-hidden="true"> - </span>next trainer in <b data-rollover-countdown>${countdownText()}</b></p></div>`
      : `<h1 class="screen-title">${escapeHtml(screenTitle)}</h1>`;
    return `<header class="screen-header${homeHeader ? " home-header" : ""}">${titleBlock}<div class="header-tools"><button class="theme-toggle" type="button" role="switch" aria-checked="${theme === "dark"}" aria-label="Use ${theme === "dark" ? "light" : "dark"} mode" data-toggle-theme><i>${themeIcons}</i></button><button class="account-button${currentUser ? " signed-in" : ""}" type="button" aria-label="${accountLabel}" data-open-account><span class="account-glyph">${accountContent}</span></button></div></header>${authOpen ? authCard() : ""}`;
  }

  function navigation(current = "", className = "home-actions") {
    const currentClass = (name) => current === name ? " is-current" : "";
    const currentPage = (name) => current === name ? ' aria-current="page"' : "";
    const dailyBattleUsed = Boolean(currentUser && gameState?.dailyBattleAttempted && gameState?.dailyBattleId);
    if (todayState.classic) {
      const remaining = encounters.some(({ claimed, optional }) => !claimed && !optional);
      const canBattle = dailyBattleUsed || gameState?.battleUnlocked;
      const required = gameState?.battleTeamSize;
      const battleHint = remaining ? "Finish today's encounters first" : required && required < 6
        ? "Add all your remaining Pokémon to your team"
        : "Build a team of six in Pokémon";
      return `<nav class="${className} classic-home-actions" aria-label="Game sections">
        <button class="gloss-button red" data-route="${dailyBattleUsed && !placeTrainer ? "battle" : "lead"}" ${canBattle || placeTrainer ? "" : `disabled title="${battleHint}"`}>Battle</button>
        <button class="gloss-button yellow" data-route="pc">Pokémon</button>
        <button class="gloss-button green" data-route="encounters">Encounters</button>
        <button class="gloss-button blue" data-route="leaderboard">Leaderboard</button>
        <button class="gloss-button purple" data-route="achievements">Achievements</button>
        <button class="gloss-button slate" data-route="settings">More</button>
      </nav>`;
    }
    if (todayState.board) return `<nav class="${className}" aria-label="Game sections">
      <button class="gloss-button orange" data-route="builder">Build team</button>
      <button class="gloss-button red" data-route="${dailyBattleUsed ? "battle" : boardTeamReady() ? "lead" : "builder"}">${dailyBattleUsed ? gameState.dailyBattleEnded ? "View result" : "Resume battle" : "Battle"}</button>
      <button class="gloss-button purple" data-route="leaderboard" ${gameState?.dailyBattleEnded ? "" : 'disabled title="Complete today’s battle to unlock the leaderboard"'}>Leaderboard</button>
      <button class="gloss-button blue" data-route="settings">More</button>
    </nav>`;
    const leaderboardUnlocked = Boolean(!gameState?.sharedDailyBoxesActive || currentUser?.isAdmin || gameState?.dailyBattleEnded);
    const unclaimedEncounters = encounters.filter((item) => !item.claimed).length;
    const battleRoute = dailyBattleUsed ? "battle" : currentUser && gameState && !gameState.battleUnlocked ? (unclaimedEncounters || !gameState.roster?.length ? "encounters" : "pc") : "lead";
    return `<nav class="${className}" aria-label="Game sections">
      <button class="gloss-button red${currentClass("battle")}"${currentPage("battle")} data-route="${battleRoute}">${dailyBattleUsed ? gameState.dailyBattleEnded ? "View result" : "Resume battle" : "Battle"}</button>
      <button class="gloss-button orange${currentClass("pc")}"${currentPage("pc")} data-route="pc">PC box</button>
      <button class="gloss-button gold${currentClass("bag")}"${currentPage("bag")} data-route="bag">Bag</button>
      <button class="gloss-button green${currentClass("encounters")}"${currentPage("encounters")} data-route="encounters">Encounter (${unclaimedEncounters})</button>
      <button class="gloss-button blue${currentClass("mart")}"${currentPage("mart")} data-route="mart">Mart</button>
      <button class="gloss-button purple${currentClass("leaderboard")}"${currentPage("leaderboard")} data-route="leaderboard" ${leaderboardUnlocked ? "" : 'disabled title="Complete today’s battle to unlock the leaderboard"'}>Leaderboard</button>
      <button class="gloss-button slate${currentClass("settings")}"${currentPage("settings")} data-route="settings">More</button>
    </nav>`;
  }

  function authCard() {
    const streak = todayState.classic && Number.isInteger(gameState?.streak) ? `<span class="profile-streak">${gameState.streak}-day streak</span>` : "";
    if (currentUser && avatarPickerOpen) return `<div class="auth-backdrop" data-close-auth><section class="auth-card account-card avatar-picker-card" role="dialog" aria-modal="true" aria-labelledby="account-title"><button class="auth-close" type="button" aria-label="Close account" data-close-auth>×</button><div class="avatar-picker-head"><h2 id="account-title">Choose an avatar</h2><button type="button" data-cancel-avatar>Cancel</button></div><label class="avatar-search"><span>Find a trainer</span><input type="search" value="${escapeHtml(avatarQuery)}" placeholder="Type to narrow the list" autocomplete="off" data-avatar-search></label>${avatarError ? `<p class="auth-error" role="alert">${escapeHtml(avatarError)}</p>` : ""}<div class="avatar-grid" data-avatar-grid>${avatarLoading ? '<p class="avatar-empty">Loading avatars…</p>' : avatarChoices()}</div></section></div>`;
    if (currentUser?.isGuest && authMode === "guest") return `<div class="auth-backdrop" data-close-auth><section class="auth-card account-card guest-account-card" role="dialog" aria-modal="true" aria-labelledby="account-title"><button class="auth-close" type="button" aria-label="Close guest account" data-close-auth>×</button><h2 id="account-title">${escapeHtml(currentUser.username)}</h2>${streak}<p>Log in or create an account to keep your identity, avatar, and win streak across days.</p><div class="guest-account-actions"><button class="auth-primary" type="button" data-guest-login>Log in</button><button class="auth-primary" type="button" data-guest-register>Create account</button></div></section></div>`;
    if (currentUser && !currentUser.isGuest) return `<div class="auth-backdrop" data-close-auth><section class="auth-card account-card" role="dialog" aria-modal="true" aria-labelledby="account-title"><button class="auth-close" type="button" aria-label="Close account" data-close-auth>×</button><h2 id="account-title">Account</h2><div class="account-profile"><span class="account-avatar">${avatarContent(currentUser)}</span><strong class="account-name">${escapeHtml(currentUser.username)}</strong>${streak}<button class="profile-link" type="button" data-edit-avatar>Choose avatar</button></div>${avatarError ? `<p class="auth-error" role="alert">${escapeHtml(avatarError)}</p>` : ""}<button class="auth-primary logout-button" type="button" data-logout ${authLoading ? "disabled" : ""}>${authLoading ? "Logging out…" : "Log out"}</button></section></div>`;
    const registering = authMode === "register";
    return `<div class="auth-backdrop" data-close-auth><section class="auth-card" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button class="auth-close" type="button" aria-label="Close login" data-close-auth>×</button><h2 id="auth-title">${registering ? "Create account" : "Log in"}</h2><form data-auth-form><label for="auth-username">Username</label><input id="auth-username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="20" pattern="[A-Za-z0-9_]+" required><label for="auth-password">Password</label><input id="auth-password" name="password" type="password" autocomplete="${registering ? "new-password" : "current-password"}" minlength="7" maxlength="128" required>${registering ? '<label for="auth-password-confirmation">Confirm password</label><input id="auth-password-confirmation" name="passwordConfirmation" type="password" autocomplete="new-password" minlength="7" maxlength="128" required><small class="password-help">Use at least 7 characters.</small>' : ""}${authError ? `<p class="auth-error" role="alert">${escapeHtml(authError)}</p>` : ""}<button class="auth-primary" type="submit" ${authLoading ? "disabled" : ""}>${authLoading ? "Please wait…" : registering ? "Register" : "Log in"}</button></form><button class="auth-mode-link" type="button" data-auth-mode="${registering ? "login" : "register"}">${registering ? "Already have an account? Log in" : "Don't have an account? Register"}</button></section></div>`;
  }

  function welcomeCard() {
    if (!welcomeOpen || !currentUser) return "";
    if (todayState.classic) return `<div class="auth-backdrop welcome-backdrop"><section class="auth-card welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcome-title"><h2 id="welcome-title">Welcome to Nuzzle!</h2><p>Finish your daily encounters and bring six Pokémon to battle. If you have fewer than six, bring everyone you have left.</p><p>Beat the trainer each day to keep your streak going. Your Pokémon carry over, but anyone who faints in battle is permanently lost.</p><button class="auth-primary" type="button" data-dismiss-welcome ${welcomeLoading ? "disabled" : ""}>Let’s go</button>${welcomeError ? `<p role="alert">${escapeHtml(welcomeError)}</p>` : ""}</section></div>`;
    if (todayState.board) return `<div class="auth-backdrop welcome-backdrop"><section class="auth-card welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcome-title"><h2 id="welcome-title">Welcome to Nuzzle!</h2><p>Build a team of six Pokémon and beat the daily trainer. Each Pokémon can fill one tile of a row, column, or diagonal. A winning team earns credit for every line it fills.</p><button class="auth-primary" type="button" data-dismiss-welcome ${welcomeLoading ? "disabled" : ""}>Let's go</button>${welcomeError ? `<p role="alert">${escapeHtml(welcomeError)}</p>` : ""}</section></div>`;
    return `<div class="auth-backdrop welcome-backdrop"><section class="auth-card welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcome-title"><h2 id="welcome-title">Welcome to Nuzzle!</h2><p>Nuzzle is a daily puzzle game built around simulated Nuzlocke battles. Everyone receives the same twelve encounters, chooses one Pokémon from each trio, and prepares a team for the daily Trainer.</p><p>Your box and ₽50,000 preparation budget reset at midnight Eastern. Complete your battle to unlock the leaderboard and compare solutions.</p>${welcomeError ? `<p class="auth-error" role="alert">${escapeHtml(welcomeError)}</p>` : ""}<button class="auth-primary" type="button" data-dismiss-welcome ${welcomeLoading ? "disabled" : ""}>${welcomeLoading ? "Please wait…" : "Let’s go"}</button></section></div>`;
  }

  async function dismissWelcome() {
    if (welcomeLoading) return;
    welcomeLoading = true;
    welcomeError = "";
    render();
    try {
      const result = await apiRequest("/api/account/welcome", { method: "PUT" });
      currentUser = result.user;
      welcomeOpen = false;
    } catch (error) {
      welcomeError = error.message;
    } finally {
      welcomeLoading = false;
      render();
    }
  }

  function home() {
    if (todayState.board) return boardHome();
    const trainer = todayState.trainer;
    return `<section class="screen home-screen">${header()}<div class="landing">
      <div class="trainer-wrap"><img class="sprite trainer" src="${trainerSprite(trainer.spriteId)}" alt="${escapeHtml(trainer.name)}" /></div>
      <div class="opponent-team" aria-label="${escapeHtml(trainer.name)}'s team">${trainer.pokemon.map((pokemon, index) => `<button type="button" data-trainer-pokemon="${index}" aria-label="${escapeHtml(pokemon.name)}${pokemon.shiny ? ", shiny" : ""}"><img class="sprite" src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt="${escapeHtml(pokemon.name)}" /></button>`).join("")}</div>
      ${navigation()}
    </div></section>`;
  }

  function boardColumnHeaders() {
    return [...columns].map((letter) => `<b class="nuzzle-column">${letter}</b>`).join("");
  }

  function boardTileText(label) {
    return escapeHtml(boardTileLabel(label)).replace(/\b(\d+(?:\.\d+)?(?:kg|m))\b/g, '<span class="nuzzle-measurement">$1</span>');
  }

  function boardGrid(mode) {
    return `<div class="nuzzle-grid${mode === "builder" ? " nuzzle-filter-grid" : ""}" role="group" aria-label="Daily NUZZLE board">
      ${boardColumnHeaders()}
      ${todayState.board.cells.map(({ label }, i) => {
        const slot = mode === "builder" ? boardPickedTiles.indexOf(i) : -1;
        const mon = boardCatalog.get(boardSlots[slot]);
        return `<button type="button" data-board-cell="${i}"${mon ? ' class="satisfied"' : ""}
          aria-label="Row ${Math.floor(i / 6) + 1}, column ${i % 6 + 1}: ${escapeHtml(boardTileLabel(label))}${mon ? `, matched by ${escapeHtml(mon.name)}` : ""}"
          ${mode === "builder" ? `aria-pressed="${boardFilter === i}"` : ""}>
          ${mon ? `<img src="${sprite(mon.id, false, mon.spriteId)}" alt="">` : ""}<span>${boardTileText(label)}</span>
        </button>`;
      }).join("")}
    </div>`;
  }

  function opponentPreview(trainer) {
    return `<div class="nuzzle-opponent">
        <img class="nuzzle-opponent-trainer" src="${trainerSprite(trainer.spriteId)}" alt="${escapeHtml(trainer.name)}">
        <div class="nuzzle-opponent-team" role="group" aria-label="${escapeHtml(trainer.name)}'s team">
          ${trainer.pokemon.map((pokemon, index) => `<button type="button" data-trainer-pokemon="${index}" aria-label="${escapeHtml(pokemon.name)}${pokemon.shiny ? ", shiny" : ""}"><img src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt=""></button>`).join("")}
        </div>
      </div>`;
  }

  function boardHome() {
    return `<section class="screen nuzzle-screen nuzzle-home">${header()}
      ${opponentPreview(todayState.trainer)}
      ${boardGrid("home")}
      ${navigation("", "nuzzle-actions nuzzle-home-actions")}
    </section>`;
  }

  function boardLineStatus() {
    if (boardSlots.some((id) => !id)) return "";
    const lines = qualifyingBoardLines(todayState.board.cells, boardSlots);
    if (!lines.length) return '<p class="nuzzle-status" role="status">No line matches this team.</p>';
    return `<div class="nuzzle-status qualified"><strong>On a win</strong>
      ${lines.map(({ name, assignment }) => `<details><summary>${escapeHtml(boardLineLabel(name))}</summary><ul>${Object.entries(assignment).map(([cell, id]) =>
        `<li>${boardTileText(todayState.board.cells[cell].label)} <span>- ${escapeHtml(boardCatalog.get(id).name)}</span></li>`).join("")}</ul></details>`).join("")}
    </div>`;
  }

  function boardSearchRows() {
    const search = toId(boardQuery);
    const eligible = boardFilter === null ? null : new Set(todayState.board.cells[boardFilter].candidates);
    const picked = new Set(boardSlots.flatMap((id, i) => i !== activeBoardSlot && id ? [boardCatalog.get(id).family] : []));
    const results = [...boardCatalog.values()].filter((mon) => (!eligible || eligible.has(mon.id)) && !picked.has(mon.family)
      && (orderedSearchMatch(toId(mon.name), search) || (/^\d+$/.test(search) && mon.number === Number(search))));
    return results.map((mon) => `<button type="button" class="nuzzle-search-row" data-board-pokemon="${mon.id}">
      <small>#${String(mon.number).padStart(3, "0")}</small><img loading="lazy" src="${sprite(mon.id, false, mon.spriteId)}" alt="">
      <strong>${escapeHtml(mon.name)}</strong><span class="nuzzle-types">${mon.types.map(showdownTypeIcon).join("")}</span>
      </button>`).join("") || '<p class="nuzzle-note">No Pokémon match this search.</p>';
  }

  function orderedSearchMatch(name, query) {
    let end = -1;
    for (const letter of query) {
      end = name.indexOf(letter, end + 1);
      if (end === -1) return false;
    }
    return true;
  }

  function boardTeamReady() {
    return boardSlots.every((id) => id && boardMoves[id]?.some(Boolean));
  }

  function boardEditedPokemon() {
    return boardPickingReplacement ? null : boardCatalog.get(boardSlots[activeBoardSlot]);
  }

  function boardAbilityId(mon) {
    return boardOptions[mon.id]?.ability ?? toId(mon.ability);
  }

  function boardAbilityName(mon) {
    return mon.abilityOptions.find(({ id }) => id === boardAbilityId(mon))?.name ?? mon.ability;
  }

  function boardHeldItem(mon) {
    return boardItemCatalog.get(boardOptions[mon.id]?.item);
  }

  function boardMoveRows(mon, slot, selected, search, category) {
    const query = toId(search);
    const elsewhere = new Set(selected.filter((_, index) => index !== slot));
    const moves = mon.moveIds.map((id) => boardMoveCatalog.get(id))
      .filter((move) => move && (!elsewhere.has(move.id) || selected[slot] === move.id) && (!category || move.category === category)
        && orderedSearchMatch(move.id, query))
      .sort((a, b) => Number(b.id.includes(query)) - Number(a.id.includes(query)) || a.name.localeCompare(b.name));
    return moves.map((move) => `<button class="showdown-move-row" type="button" data-board-add-move="${move.id}" aria-pressed="${selected[slot] === move.id}">${showdownMoveRow(move)}</button>`).join("")
      || '<p class="nuzzle-note">No matching moves.</p>';
  }

  function boardPokemonSummary(mon) {
    const selected = boardMoves[mon.id] || [];
    const item = boardHeldItem(mon);
    return `<div class="nuzzle-move-heading"><h3>${escapeHtml(mon.name)} summary</h3><button type="button" class="plain-button" data-board-remove>Clear slot</button></div>
      <h4 class="nuzzle-summary-label">Base stats</h4>
      <dl class="nuzzle-base-stats">${trainingStats.map(([stat, label]) => `<div><dt>${label}</dt><dd>${mon.baseStats[stat]}</dd></div>`).join("")}</dl>
      <div class="nuzzle-summary-facts">
        <button type="button" class="plain-button" data-board-option-open="ability" aria-haspopup="dialog"><span>Ability</span><strong>${escapeHtml(boardAbilityName(mon))}</strong><span aria-hidden="true">›</span></button>
        <button type="button" class="plain-button" data-board-option-open="item" aria-haspopup="dialog"><span>Held item</span><strong>${item ? heldItemSprite(item) : ""}${escapeHtml(item?.name || "None")}</strong><span aria-hidden="true">›</span></button>
      </div>
      <h4 class="nuzzle-summary-label">Moves</h4>
      <div class="nuzzle-picked-moves" role="group" aria-label="Move slots">${Array.from({ length: 4 }, (_, index) => {
        const move = boardMoveCatalog.get(selected[index]);
        return move ? `<div class="nuzzle-filled-move"><button class="showdown-move-row" type="button" data-board-edit-move="${index}" aria-label="Change ${escapeHtml(move.name)}" aria-haspopup="dialog">${showdownMoveRow(move)}</button><button type="button" class="nuzzle-remove-move" data-board-remove-move="${index}" aria-label="Remove ${escapeHtml(move.name)}">×</button></div>`
          : `<button type="button" class="nuzzle-empty-move" data-board-edit-move="${index}" aria-label="Choose move ${index + 1}" aria-haspopup="dialog">Move</button>`;
      }).join("")}</div>${buildPickers()}`;
  }

  function buildPickers() {
    const actionsClass = todayState.classic ? "home-actions classic-sheet-actions" : "nuzzle-actions";
    const backColor = todayState.classic ? "slate" : "purple";
    return `<dialog id="nuzzle-move-picker" class="nuzzle-board-picker nuzzle-move-picker" aria-labelledby="nuzzle-move-picker-title">
        <section class="nuzzle-board-picker-panel">
          <header><h2 id="nuzzle-move-picker-title">Choose a move</h2><button type="button" class="nuzzle-picker-close" data-board-move-back aria-label="Close move picker" autofocus>×</button></header>
          <label class="nuzzle-search-label"><span>Search moves</span><input type="search" data-board-move-query placeholder="Search" autocomplete="off"></label>
          <div class="nuzzle-search-tools" role="group" aria-label="Move category">${["", "Physical", "Special", "Status"].map((category) =>
            `<button type="button" class="plain-button" data-board-move-category="${category}">${category || "All"}</button>`).join("")}</div>
          <div class="nuzzle-search-results nuzzle-move-results" data-board-move-results></div>
          <div class="${actionsClass}"><button type="button" class="gloss-button ${backColor}" data-board-move-back>Back</button></div>
        </section>
      </dialog>
      <dialog id="nuzzle-option-picker" class="nuzzle-board-picker nuzzle-option-picker" aria-labelledby="nuzzle-option-picker-title">
        <section class="nuzzle-board-picker-panel">
          <header><h2 id="nuzzle-option-picker-title"></h2><button type="button" class="nuzzle-picker-close" data-board-option-back aria-label="Close picker" autofocus>×</button></header>
          <label class="nuzzle-search-label"><span data-board-option-label></span><input type="search" data-board-option-search placeholder="Search" autocomplete="off"></label>
          <div class="nuzzle-option-results" data-board-option-results></div>
          <div class="${actionsClass}"><button type="button" class="gloss-button ${backColor}" data-board-option-back>Back</button></div>
        </section>
      </dialog>`;
  }

  function boardPokemonPicker() {
    return `<label class="nuzzle-search-label"><span>${boardPickingReplacement ? "Replace Pokémon in" : "Pokémon for"} slot ${activeBoardSlot + 1}</span><input type="search" data-board-query value="${escapeHtml(boardQuery)}" placeholder="Search" autocomplete="off"></label>
      <div class="nuzzle-search-tools">
        <button type="button" class="plain-button" data-board-toggle aria-haspopup="dialog" aria-controls="nuzzle-board-picker">Filter by board tile</button>
        ${boardFilter === null ? "" : `<button type="button" class="plain-button" data-board-clear aria-label="Clear tile filter: ${escapeHtml(boardTileLabel(todayState.board.cells[boardFilter].label))}">${boardTileText(todayState.board.cells[boardFilter].label)} ×</button>`}
      </div>
      <div class="nuzzle-search-results" data-board-results>${boardSearchRows()}</div>`;
  }

  function boardBuilder() {
    const mon = boardEditedPokemon();
    const ready = boardTeamReady();
    const trainer = todayState.trainer;
    return `<section class="screen nuzzle-screen nuzzle-builder${mon ? " nuzzle-builder-summary" : ""}">${header()}
      <h2 class="nuzzle-heading">Team builder</h2>
      <h3 class="nuzzle-team-label">${escapeHtml(trainer.name)}’s team</h3>
      <div class="nuzzle-team nuzzle-scout-team" role="group" aria-label="${escapeHtml(trainer.name)}’s team">
        ${trainer.pokemon.map((pokemon, index) => `<button class="party-slot trainer-party-slot" type="button" data-trainer-pokemon="${index}" aria-label="View ${escapeHtml(pokemon.name)}"><img src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt=""><span>${escapeHtml(pokemon.name)}</span></button>`).join("")}
      </div>
      <h3 class="nuzzle-team-label">Your team</h3>
      <div class="nuzzle-team" role="group" aria-label="Team slots">
        ${boardSlots.map((id, i) => {
          const mon = boardCatalog.get(id);
          return `<button type="button" class="party-slot" data-board-slot="${i}" aria-pressed="${i === activeBoardSlot}" aria-label="Slot ${i + 1}, ${mon ? escapeHtml(mon.name) : "empty"}">${mon ? `<img src="${sprite(id, false, mon.spriteId)}" alt=""><span>${escapeHtml(mon.name)}</span>` : '<b>+</b><span>Empty</span>'}</button>`;
        }).join("")}
      </div>
      ${mon ? boardPokemonSummary(mon) : boardPokemonPicker()}
      ${!ready && boardSlots.every(Boolean) ? '<p class="nuzzle-note nuzzle-move-needed">Add at least one move to each Pokémon to battle.</p>' : ""}
      <div class="nuzzle-actions nuzzle-builder-actions">
        <button class="gloss-button purple" data-route="home">Back</button>
        <button class="gloss-button red" data-route="lead" ${ready && !gameState?.dailyBattleAttempted ? "" : "disabled"}>Battle preview</button>
      </div>
      <dialog id="nuzzle-board-picker" class="nuzzle-board-picker" aria-labelledby="nuzzle-board-picker-title">
        <section class="nuzzle-board-picker-panel">
          <header><h2 id="nuzzle-board-picker-title">Filter by board tile</h2><button type="button" class="plain-button" data-board-close autofocus>Close</button></header>
          ${boardGrid("builder")}
        </section>
      </dialog>
    </section>`;
  }

  function leaderboardStreakRecord() {
    if (!previewStreak) return leaderboardData?.longestStreak;
    const sample = leaderboardData?.entries.find((entry) => entry.won === false && entry.team?.length);
    return {
      days: 14, usernames: ["Emerl"], endedOn: "2026-12-01", avatarSpriteId: sample?.avatarSpriteId || null,
      loss: { trainer: todayState.trainer.name, team: (sample?.team || todayState.trainer.pokemon).map((mon, index) => ({ ...mon, fainted: index < 4 })) },
    };
  }

  function boardLeaderboardRow(entry, classic) {
    const current = classic ? entry.isCurrentPlayer : entry.battleId === gameState?.dailyBattleId;
    const tag = entry.battleId && !classic ? "button" : "div";
    const winLabel = entry.won == null ? "" : `<small class="leaderboard-outcome">${entry.won ? "WIN" : "LOSE"}</small>`;
    const trophy = leaderboardTrophies[entry.rank];
    return `<li><${tag} class="leaderboard-row nuzzle-rank${entry.won === false ? " leaderboard-loss" : ""}${current ? " leaderboard-current" : ""}"${entry.battleId ? ` ${tag === "button" ? 'type="button" aria-haspopup="dialog"' : ""} data-leaderboard-result="${escapeHtml(entry.battleId)}"` : ""}${current ? ' aria-current="true"' : ""}>
        <span class="leaderboard-rank"${entry.rank ? ` aria-label="Rank ${entry.rank}"` : ' aria-hidden="true"'}>${trophy ? `<img class="leaderboard-trophy" src="assets/leaderboard/trophy-${trophy}.png" alt="">` : entry.rank ?? ""}</span>
        <span class="leaderboard-entry">
          <span class="leaderboard-player-line"><strong class="leaderboard-player-name">${classic && entry.battleId ? `<button class="leaderboard-result-name" type="button" aria-haspopup="dialog" aria-label="View ${escapeHtml(entry.username)}'s result">${escapeHtml(entry.username)}</button>` : `<span>${escapeHtml(entry.username)}</span>`}${winLabel}</strong><strong class="streak-count">${escapeHtml(entry.streakLabel || `${entry.streak}-day streak`)}</strong></span>
          <span class="leaderboard-roster"><span class="leaderboard-avatar" aria-hidden="true">${avatarContent(entry)}</span>${entry.team?.length ? `<span class="leaderboard-team nuzzle-rank-team">${entry.team.map((mon, index) => classic
            ? `<button type="button" class="leaderboard-mon${mon.fainted ? " leaderboard-fainted" : ""}" data-leaderboard-mon="${index}" aria-label="Inspect ${escapeHtml(mon.name)}${mon.fainted ? ", fainted" : ""}"><img class="sprite" src="${sprite(mon.id, false, mon.spriteId, mon.shiny)}" alt=""></button>`
            : `<span class="leaderboard-mon"><img class="sprite" src="${sprite(mon.id, false, mon.spriteId, mon.shiny)}" alt="${escapeHtml(mon.name)}" title="${escapeHtml(mon.name)}"></span>`).join("")}</span>` : ""}</span>
          ${!classic && entry.lines?.length ? `<small class="nuzzle-rank-lines">${escapeHtml(entry.lines.map(boardLineLabel).join(" - "))}</small>` : ""}
        </span>
      </${tag}></li>`;
  }

  function streakRecordOverlay(record) {
    if (!streakRecordOpen || !record?.endedOn) return "";
    const date = `<time datetime="${escapeHtml(record.endedOn)}">${formatGameDate(record.endedOn, true)}</time>`;
    const battle = record.loss || record.lastWin;
    const lastWin = record.lastWin;
    const trainer = battle?.trainer ? ` vs. ${escapeHtml(battle.trainer)}` : "";
    const lastWinDate = lastWin ? `<time datetime="${escapeHtml(lastWin.date)}">${formatGameDate(lastWin.date, true)}</time>` : "";
    const reason = record.missedDay ? `Missed battle on ${date}` : `${date}${record.loss ? trainer : ""}`;
    const detail = battle?.team?.length
      ? `${lastWin ? `<p class="streak-record-status">Last win on ${lastWinDate}${trainer}</p>` : ""}<ol class="nuzzle-ranks">${boardLeaderboardRow({
        ...record, username: record.usernames[0], won: Boolean(lastWin), team: battle.team,
        streakLabel: lastWin ? `${record.days}-day streak` : `Lost ${record.days}-day streak`,
      }, true)}</ol>`
      : '<p class="streak-record-status">No battle team is available for this streak.</p>';
    return `<div class="result-backdrop" data-close-streak-record><section class="result-modal streak-record-modal" role="dialog" aria-modal="true" aria-labelledby="streak-record-title"><button class="result-close" type="button" aria-label="Close streak record" data-close-streak-record>×</button><header><h2 id="streak-record-title">Record streak ended</h2><p>${reason}</p></header>${detail}</section></div>`;
  }

  function streakRecordLine(record) {
    if (!record) return "";
    const status = record.endedOn ? `ended <time datetime="${escapeHtml(record.endedOn)}">${formatGameDate(record.endedOn, true)}</time>` : "ongoing";
    const content = `<img src="assets/leaderboard/trophy-gold.png" alt=""><span>Longest streak ever: <strong class="streak-count">${record.days} ${record.days === 1 ? "day" : "days"}</strong> by <strong>${escapeHtml(streakHolderNames.format(record.usernames))}</strong>, ${status}</span>`;
    return record.endedOn ? `<button type="button" class="leaderboard-record" aria-haspopup="dialog" data-open-streak-record>${content}</button>`
      : `<p class="leaderboard-record">${content}</p>`;
  }

  function boardLeaderboard() {
    const classic = todayState.classic;
    const record = classic && leaderboardStreakRecord();
    const rows = (leaderboardData?.entries || []).map((entry) => boardLeaderboardRow(entry, classic)).join("");
    const streakList = `<div class="leaderboard-content nuzzle-leaderboard-results">${leaderboardLoading ? "<p>Loading leaderboard…</p>" : leaderboardError ? `<p role="alert">${escapeHtml(leaderboardError)}</p>` : rows ? `<ol class="nuzzle-ranks">${rows}</ol>` : "<p>No completed battles yet today.</p>"}</div>`;
    if (!classic) return `<section class="screen nuzzle-leaderboard nuzzle-screen">${header()}<h2 class="nuzzle-heading">Leaderboard</h2>
      ${streakList}<div class="nuzzle-actions">${backButton()}</div></section>${leaderboardResultOverlay()}`;
    const sections = [
      ["streak", "Streak", streakRecordLine(record) + streakList],
      ["achievement", "Badge", collectionRankRows("achievement")],
      ["pokedex", "Pokédex", collectionRankRows("pokedex")],
    ];
    return `<section class="screen achievements-screen classic-leaderboard" data-classic-ranking>${header()}
      <div class="achievements-content">
        <h2 class="achievements-title">Leaderboard</h2>
        ${slidingPanels(sections, "leaderboard", "Leaderboard categories", classicLeaderboardTab)}${backButton()}
      </div>
      <dialog class="achievement-dialog collection-ranking-dialog" aria-labelledby="collection-ranking-title">
        <header class="collection-ranking-header">
          <h3 id="collection-ranking-title"></h3>
          <form method="dialog"><button class="result-close" aria-label="Close collection" autofocus>×</button></form>
        </header>
        <div data-collection-ranking-content></div>
      </dialog>
      <dialog class="achievement-dialog collection-badge-dialog" aria-labelledby="achievement-dialog-title">
        <form method="dialog"><button class="result-close" aria-label="Close badge details">×</button></form>
        <div data-collection-badge-content></div>
      </dialog></section>${leaderboardResultOverlay()}${streakRecordOverlay(record)}`;
  }

  function collectionRankRows(kind) {
    if (collectionRankError) return '<p role="alert">Could not load this leaderboard.</p>';
    if (!collectionRanks) return "<p>Loading leaderboard…</p>";
    const entries = collectionRanks[kind];
    if (!entries.length) return `<p>${kind === "achievement" ? "No badges earned yet." : "No Pokémon caught yet."}</p>`;
    return `<ol class="nuzzle-ranks">${entries.map((entry, index) =>
      `<li><button type="button" class="collection-rank" data-collection-rank="${kind}:${index}" aria-haspopup="dialog">
        <span aria-label="Rank ${entry.rank}">${entry.rank}</span><span class="leaderboard-avatar" aria-hidden="true">${avatarContent(entry)}</span>
        <strong>${escapeHtml(entry.username)}</strong><span class="collection-score">${entry.score} ${kind === "achievement" ? entry.score === 1 ? "badge" : "badges" : "caught"}</span>
      </button></li>`).join("")}</ol>`;
  }

  function bindClassicRanking(screen) {
    const dialog = screen.querySelector(".collection-ranking-dialog");
    const content = dialog.querySelector("[data-collection-ranking-content]");
    const badgeDialog = screen.querySelector(".collection-badge-dialog");
    const badgeContent = badgeDialog.querySelector("[data-collection-badge-content]");
    let selectedEntry = null;
    const open = (target) => {
      const key = target.closest("[data-collection-rank]")?.dataset.collectionRank;
      if (!key || dialog.open) return;
      const [kind, index] = key.split(":");
      const entry = collectionRanks?.[kind]?.[Number(index)];
      if (!entry) return;
      selectedEntry = entry;
      dialog.querySelector("h3").textContent = entry.username;
      content.innerHTML = compactAchievements(entry, kind, {
        pokedex: collectionRanks.pokedexCatalog, typeCounts: collectionRanks.typeCounts, itemSprite: achievementItemSprite, escapeHtml,
      });
      dialog.showModal();
      content.scrollTop = 0;
    };
    bindSlidingPanels(screen, { initial: classicLeaderboardTab, onChange: (index) => { classicLeaderboardTab = index; }, onTap: open });
    screen.querySelector(".achievement-pager").addEventListener("click", (event) => open(event.target));
    content.addEventListener("click", (event) => {
      const tile = event.target.closest("[data-achievement-badge]");
      if (!tile || !selectedEntry) return;
      badgeContent.innerHTML = achievementBadgeDetail(tile.dataset.achievementBadge, achievementItemSprite, selectedEntry.shinyCharmEarners, escapeHtml);
      badgeDialog.showModal();
    });
    let backdropPressed = false;
    dialog.addEventListener("pointerdown", (event) => { backdropPressed = event.target === dialog; });
    dialog.addEventListener("click", (event) => {
      // WebKit can retarget the opening tap's click to the new modal backdrop.
      const pressed = backdropPressed;
      backdropPressed = false;
      if (!pressed || event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    badgeDialog.addEventListener("click", (event) => {
      if (event.target !== badgeDialog) return;
      const bounds = badgeDialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) badgeDialog.close();
    });
  }

  function saveBoardTeam() {
    localStorage.setItem("nuzzleBoardTeam", JSON.stringify({
      date: todayState.date, version: todayState.board.version, slots: boardSlots,
      pickedTiles: boardPickedTiles, moves: boardMoves, options: boardOptions,
    }));
  }

  function setBoardSlot(id) {
    const previous = boardSlots[activeBoardSlot];
    if (previous && previous !== id) {
      delete boardMoves[previous];
      delete boardOptions[previous];
    }
    if (id && previous !== id) boardMoves[id] = [...boardCatalog.get(id).defaultMoves];
    boardSlots[activeBoardSlot] = id;
    boardPickedTiles[activeBoardSlot] = id ? boardFilter : null;
    boardPickingReplacement = false;
    boardQuery = "";
    saveBoardTeam();
    render();
  }

  function bindBoard() {
    document.querySelectorAll("[data-board-cell]").forEach((tile) => tile.addEventListener("click", () => {
      const index = Number(tile.dataset.boardCell);
      if (route === "home") {
        const emptySlot = boardSlots.indexOf(null);
        if (emptySlot >= 0) activeBoardSlot = emptySlot;
        boardPickingReplacement = emptySlot === -1;
      }
      boardFilter = index === boardFilter && route === "builder" ? null : index;
      boardQuery = "";
      route = "builder";
      render();
      document.querySelector("[data-board-toggle]")?.focus({ preventScroll: true });
    }));
    document.querySelectorAll("[data-board-slot]").forEach((slot) => slot.addEventListener("click", () => {
      activeBoardSlot = Number(slot.dataset.boardSlot);
      boardPickingReplacement = false;
      boardQuery = "";
      render();
      document.querySelector("[data-board-query]")?.focus({ preventScroll: true });
    }));
    const picker = document.querySelector("#nuzzle-board-picker");
    document.querySelector("[data-board-toggle]")?.addEventListener("click", () => picker.showModal());
    picker?.querySelector("[data-board-close]").addEventListener("click", () => picker.close());
    picker?.addEventListener("click", (event) => {
      if (event.target === picker) picker.close();
    });
    document.querySelector("[data-board-clear]")?.addEventListener("click", () => {
      boardFilter = null;
      render();
      document.querySelector("[data-board-query]")?.focus({ preventScroll: true });
    });
    document.querySelector("[data-board-remove]")?.addEventListener("click", () => setBoardSlot(null));
    const results = document.querySelector("[data-board-results]");
    document.querySelector("[data-board-query]")?.addEventListener("input", (event) => {
      boardQuery = event.target.value;
      results.innerHTML = boardSearchRows();
      results.scrollTop = 0;
    });
    results?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-board-pokemon]");
      if (button) setBoardSlot(button.dataset.boardPokemon);
    });
    bindBuildPickers(boardEditedPokemon());
  }

  function bindBuildPickers(mon) {
    const movePicker = document.querySelector("#nuzzle-move-picker");
    if (movePicker) bindBoardMovePicker(movePicker, mon);
    const optionPicker = document.querySelector("#nuzzle-option-picker");
    if (optionPicker) bindBoardOptionPicker(optionPicker, mon);
  }

  async function saveClassicBuild(mon, change, picker, focusSelector, inlineError = null) {
    if (gameBusy) return;
    gameBusy = true;
    trainingMessage = "";
    const scrollTop = document.querySelector(".classic-sheet-backdrop").scrollTop;
    try {
      applyGameState(await apiRequest(`/api/game/pokemon/${mon.id}/build`, {
        method: "PATCH",
        body: JSON.stringify(change),
      }));
    } catch (error) {
      if (inlineError && picker.isConnected) inlineError.textContent = error.message;
      else trainingMessage = error.message;
    } finally {
      gameBusy = false;
      if (!picker.isConnected || selectedPcId !== mon.id || inlineError?.textContent) return;
      picker.close();
      render();
      document.querySelector(".classic-sheet-backdrop").scrollTop = scrollTop;
      document.querySelector(focusSelector)?.focus({ preventScroll: true });
    }
  }

  function bindPokemonNickname(mon) {
    const trigger = document.querySelector("[data-edit-pokemon-nickname]");
    if (!trigger) return;
    const picker = document.querySelector("#pokemon-nickname-picker");
    const form = picker.querySelector("form");
    const input = form.elements.nickname;
    const error = form.querySelector("[role=alert]");
    trigger.addEventListener("click", () => {
      input.value = mon.nickname || "";
      error.textContent = "";
      picker.showModal();
      input.select();
    });
    picker.addEventListener("click", (event) => {
      if (!gameBusy && (event.target === picker || event.target.closest("[data-close-pokemon-nickname]"))) picker.close();
    });
    picker.addEventListener("cancel", (event) => { if (gameBusy) event.preventDefault(); });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (gameBusy) return;
      error.textContent = "";
      const submit = form.querySelector("[type=submit]");
      submit.disabled = true;
      await saveClassicBuild(mon, { kind: "nickname", value: input.value }, picker, "[data-edit-pokemon-nickname]", error);
      submit.disabled = false;
    });
  }

  function bindBoardOptionPicker(picker, mon) {
    const search = picker.querySelector("[data-board-option-search]");
    const results = picker.querySelector("[data-board-option-results]");
    let kind;
    const updateResults = () => {
      const classic = todayState.classic;
      const selected = kind === "ability" ? classic ? toId(mon.ability) : boardAbilityId(mon)
        : (classic ? mon.heldItemId : boardOptions[mon.id]?.item) ?? "";
      const abilities = classic ? [...mon.ordinaryAbilities, mon.hiddenAbility].filter(Boolean)
        .map((name) => abilityContent.get(toId(name)) ?? { id: toId(name), name }) : mon.abilityOptions;
      const options = kind === "ability" ? abilities
        : [{ id: "", name: "None" }, ...(classic ? shopItems : boardItemCatalog.values())];
      const query = toId(search.value);
      results.innerHTML = options.filter(({ name }) => orderedSearchMatch(toId(name), query)).map((option) =>
        `<button type="button" class="ability-picker-option${selected === option.id ? " selected" : ""}" data-board-option-id="${option.id}" aria-pressed="${selected === option.id}">${Number.isInteger(option.spriteNumber) ? heldItemSprite(option) : ""}<span><strong>${escapeHtml(option.name)}</strong>${option.description || option.detail ? `<small>${escapeHtml(option.description || option.detail)}</small>` : ""}</span></button>`).join("")
        || '<p class="nuzzle-note">No matches.</p>';
      results.scrollTop = 0;
    };
    document.querySelectorAll("[data-board-option-open]").forEach((button) => button.addEventListener("click", () => {
      kind = button.dataset.boardOptionOpen;
      results.dataset.optionKind = kind;
      picker.querySelector("h2").textContent = kind === "ability" ? "Choose an ability" : "Choose a held item";
      picker.querySelector("[data-board-option-label]").textContent = kind === "ability" ? "Search abilities" : "Search held items";
      search.value = "";
      updateResults();
      picker.showModal();
    }));
    search.addEventListener("input", updateResults);
    results.addEventListener("click", (event) => {
      const option = event.target.closest("[data-board-option-id]");
      if (!option) return;
      if (todayState.classic) {
        void saveClassicBuild(mon, { kind, value: option.dataset.boardOptionId }, picker, `[data-board-option-open="${kind}"]`);
        return;
      }
      boardOptions[mon.id] = { ...boardOptions[mon.id], [kind]: option.dataset.boardOptionId };
      saveBoardTeam();
      const scrollTop = document.querySelector(".nuzzle-builder").scrollTop;
      picker.close();
      render();
      document.querySelector(".nuzzle-builder").scrollTop = scrollTop;
      document.querySelector(`[data-board-option-open="${kind}"]`).focus({ preventScroll: true });
    });
    picker.querySelectorAll("[data-board-option-back]").forEach((button) => button.addEventListener("click", () => picker.close()));
    picker.addEventListener("click", (event) => {
      if (event.target === picker) picker.close();
    });
  }

  function bindBoardMovePicker(picker, mon) {
    const search = picker.querySelector("[data-board-move-query]");
    const results = picker.querySelector("[data-board-move-results]");
    const categoryButtons = picker.querySelectorAll("[data-board-move-category]");
    let activeMoveSlot = 0;
    let category = "";

    const updateResults = () => {
      const selected = todayState.classic ? mon.moves.map(toId) : boardMoves[mon.id] || [];
      results.innerHTML = boardMoveRows(mon, activeMoveSlot, selected, search.value, category);
      results.scrollTop = 0;
      categoryButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.boardMoveCategory === category)));
    };
    const setMove = (index, id) => {
      if (todayState.classic) {
        void saveClassicBuild(mon, { kind: "move", slot: index, value: id }, picker, `[data-board-edit-move="${index}"]`);
        return;
      }
      const selected = boardMoves[mon.id] || [];
      boardMoves[mon.id] = Array.from({ length: 4 }, (_, slot) => slot === index ? id : selected[slot] || null);
      saveBoardTeam();
      const builder = document.querySelector(".nuzzle-builder");
      const scrollTop = builder.scrollTop;
      if (picker.open) picker.close();
      render();
      document.querySelector(".nuzzle-builder").scrollTop = scrollTop;
      document.querySelector(`[data-board-edit-move="${index}"]`)?.focus({ preventScroll: true });
    };

    document.querySelectorAll("[data-board-edit-move]").forEach((button) => button.addEventListener("click", () => {
      activeMoveSlot = Number(button.dataset.boardEditMove);
      category = "";
      search.value = "";
      updateResults();
      picker.showModal();
    }));
    picker.querySelectorAll("[data-board-move-back]").forEach((button) => {
      button.addEventListener("click", () => picker.close());
    });
    picker.addEventListener("click", (event) => {
      if (event.target === picker) picker.close();
    });
    search.addEventListener("input", updateResults);
    categoryButtons.forEach((button) => button.addEventListener("click", () => {
      category = button.dataset.boardMoveCategory;
      updateResults();
    }));
    document.querySelectorAll("[data-board-remove-move]").forEach((button) => button.addEventListener("click", () => {
      setMove(Number(button.dataset.boardRemoveMove), null);
    }));
    results.addEventListener("click", (event) => {
      const addMove = event.target.closest("[data-board-add-move]");
      if (addMove) setMove(activeMoveSlot, addMove.dataset.boardAddMove);
    });
  }

  function lead() {
    const chosen = todayState.board ? boardSlots.filter(Boolean) : [...team].slice(0, 6);
    const trainer = todayState.trainer;
    return `<section class="screen lead-screen">${header()}<div class="arena battle-arena lead-arena${todayState.classic ? " classic-lead-arena" : ""}"><div class="battle-platform enemy" aria-hidden="true"></div><div class="battle-platform player" aria-hidden="true"></div><img class="sprite trainer trainer-${escapeHtml(trainer.spriteId)}" src="${trainerSprite(trainer.spriteId)}" alt="${escapeHtml(trainer.name)}" /></div>
      <div class="lead-prompt"><p class="prompt">How will you start the battle?</p><h2 class="section-label">Choose Lead</h2>
      <div class="lead-grid">${chosen.map(monButton).join("")}</div><div class="lead-details-slot" data-lead-details aria-live="polite">${leadDetails(selectedLeadId)}</div>
      ${todayState.board ? boardLineStatus() : ""}</div>
      ${battleError ? `<p class="battle-error" role="alert">${escapeHtml(battleError)}</p>` : ""}
      ${placeTrainer ? '<p class="trainer-placement-help">WASD moves. ↑/↓ resize. Home resets. <output data-trainer-placement></output></p>' : ""}
      <div class="lead-actions${todayState.classic ? " classic-battle-actions" : ""}"><button class="gloss-button red${todayState.classic ? " classic-battle-button" : ""}" type="button" data-start-battle ${selectedLeadId && !battleLoading && (!todayState.classic || gameState?.battleUnlocked) ? "" : "disabled"}>${battleLoading ? "Starting…" : "Start battle"}</button>${todayState.classic ? "" : `<button class="gloss-button purple" type="button" data-route="${todayState.board ? "builder" : "home"}">Back</button>`}</div>
      ${todayState.classic ? backButton() : ""}
    </section>`;
  }

  function monButton(id) {
    const mon = todayState.board ? boardCatalog.get(id) : mons[id];
    const selected = id === selectedLeadId;
    return `<button class="lead-choice${selected ? " selected" : ""}" type="button" data-select-lead="${id}" aria-label="Choose ${escapeHtml(mon.name)} as lead" aria-pressed="${selected}"><img class="sprite" src="${sprite(id, false, mon.spriteId)}" alt=""/><span>${escapeHtml(mon.name)}</span></button>`;
  }

  function leadDetails(id) {
    const mon = todayState.board ? boardCatalog.get(id) : mons[id];
    if (!mon) return "";
    const statLabels = { hp: "HP", atk: "Atk", def: "Def", spa: "SpA", spd: "SpD", spe: "Spe" };
    const statOrder = ["hp", "atk", "def", "spa", "spd", "spe"];
    const statValues = mon.calculatedStats || {};
    const statLine = statOrder.map((stat) => {
      const label = statLabels[stat];
      return `<span class="lead-stat" aria-label="${label}, ${statValues[stat] ?? "-"}"><small>${label}</small> <strong>${statValues[stat] ?? "-"}</strong></span>`;
    }).join("");
    const moveDetails = todayState.board
      ? (boardMoves[id] || []).filter(Boolean).map((move) => boardMoveCatalog.get(move))
      : mon.moveDetails || mon.moves.map((name) => ({ name, type: "Normal" }));
    return `<article class="lead-details-card" aria-label="${escapeHtml(mon.name)} battle details">
      <header><strong>${escapeHtml(mon.name)}</strong><span class="lead-detail-types">${mon.types.map(showdownTypeIcon).join("")}</span></header>
      <p class="lead-fact-line"><span><b>Ability:</b> ${escapeHtml(todayState.board ? boardAbilityName(mon) : mon.ability)}</span><span><b>Item:</b> ${escapeHtml((todayState.board ? boardHeldItem(mon)?.name : mon.item) || "None")}</span></p>
      <div class="lead-stat-line" aria-label="Battle stats">${statLine}</div>
      <div class="lead-move-grid">${moveDetails.map((move) => `<span><strong>${escapeHtml(move.name)}</strong>${showdownTypeIcon(move.type)}</span>`).join("")}</div>
    </article>`;
  }

  function battleSubstitute(side, active) {
    if (!active) return "";
    const directory = side === "player" ? "gen5-back" : "gen5";
    return `<img class="battle-substitute ${side}" data-battle-substitute="${side}" src="https://play.pokemonshowdown.com/sprites/${directory}/substitute.png" alt="" aria-hidden="true">`;
  }

  const battleHazardSprites = {
    stealthrock: ["rock1", "rock2", "rock1", "rock2"],
    spikes: ["caltrop", "caltrop", "caltrop"],
    toxicspikes: ["poisoncaltrop", "poisoncaltrop"],
    stickyweb: ["web"],
  };
  const battleBarriers = new Set(["lightscreen", "reflect", "protect", "auroraveil"]);
  const battleBackdropMoves = new Set(["raindance", "sunnyday", "sandstorm", "hail", "snowscape", "trickroom", "electricterrain", "grassyterrain", "mistyterrain", "psychicterrain"]);
  const battleChargeClasses = { vanish: "is-vanished", airborne: "is-airborne", burrowed: "is-burrowed" };
  const chargedBattleSprite = ".is-vanished, .is-airborne, .is-burrowed";

  function battleHazard(side, id, layers) {
    const sprites = battleHazardSprites[id];
    const visibleSprites = id === "spikes" || id === "toxicspikes" ? sprites.slice(0, layers) : sprites;
    return `<i class="battle-hazard ${side} ${id}" data-field-effect="${side}-${id}" data-layers="${layers}" aria-hidden="true">${visibleSprites.map((sprite) => `<img src="assets/showdown/fx/${sprite}.png" alt="">`).join("")}</i>`;
  }

  function battleScreen(side, id) {
    return `<i class="battle-screen-effect ${side} ${id}" data-field-effect="${side}-${id}" aria-hidden="true"></i>`;
  }

  function battleSideEffects(side, conditions = {}) {
    const screens = ["reflect", "lightscreen", "auroraveil", "safeguard"].filter((id) => conditions[id]);
    const hazards = Object.keys(battleHazardSprites).filter((id) => conditions[id]);
    return `${screens.map((id) => battleScreen(side, id)).join("")}
      ${hazards.map((id) => battleHazard(side, id, conditions[id].layers || 1)).join("")}
      ${conditions.tailwind ? `<i class="battle-tailwind ${side}" data-field-effect="${side}-tailwind" aria-hidden="true"></i>` : ""}`;
  }

  function battleBackdrop(scope, id) {
    if (scope === "pseudoWeather") return '<i class="battle-trick-room" data-field-effect="pseudoWeather-trickroom"></i>';
    return `<i class="battle-${scope} ${scope}-${id}" data-field-effect="${scope}-${id}"></i>`;
  }

  function battleFieldEffects(effects = {}) {
    return `<div class="battle-field-state" aria-hidden="true">
      ${effects.weather ? battleBackdrop("weather", effects.weather) : ""}
      ${effects.terrain ? battleBackdrop("terrain", effects.terrain) : ""}
      ${effects.pseudoWeather?.includes("trickroom") ? battleBackdrop("pseudoWeather", "trickroom") : ""}
      ${battleSideEffects("opponent", effects.opponent)}${battleSideEffects("player", effects.player)}
    </div>`;
  }

  function battleDialog(title, content, kind) {
    return `<dialog class="nuzzle-board-picker battle-dialog ${kind}" aria-labelledby="battle-dialog-title" data-battle-dialog><section class="nuzzle-board-picker-panel">
      <header><h2 id="battle-dialog-title">${title}</h2><button class="nuzzle-picker-close" type="button" data-close-battle-dialog aria-label="Close ${title}" autofocus>×</button></header>
      ${content}</section></dialog>`;
  }

  function battleReference(state) {
    const reference = state.reference;
    const rows = [[state.opponent.name, "opponent"], ["My team", "player"]].map(([title, side]) => {
      const pokemon = reference[side];
      const count = side === "opponent" ? `${pokemon.filter((mon) => !mon.fainted).length}/${pokemon.length} left` : `${pokemon.length}/6`;
      return `<section class="pc-section trainer-reference-section"><div class="pc-section-head"><h2>${escapeHtml(title)}</h2><span>${count}</span></div><div class="party-strip">${Array.from({ length: 6 }, (_, index) => {
        const mon = pokemon[index];
        return mon ? `<button class="party-slot${mon.fainted ? " reference-fainted" : ""}" type="button" data-reference-mon="${side}:${index}" aria-label="Inspect ${escapeHtml(mon.name)}${mon.fainted ? ", fainted" : ""}"><img class="sprite" src="${sprite(mon.id, false, mon.spriteId, mon.shiny)}" alt=""><span>${escapeHtml(mon.name)}</span></button>`
          : '<div class="party-slot empty"></div>';
      }).join("")}</div></section>`;
    }).join("");
    return battleDialog("Reference", `${rows}<div id="battle-reference-tip" class="info-tooltip" role="tooltip" hidden></div>`, "battle-reference-dialog");
  }

  function battleConfirmation(state) {
    if (!battleSelection || battleSelection.rqid !== state.rqid) return "";
    const { type, slot } = battleSelection;
    if (type === "move") {
      const move = state.moves.find((move) => move.slot === slot && !move.disabled);
      if (!move) return "";
      return battleDialog("Move details", `<div class="showdown-move-row battle-move-preview">${showdownMoveRow({ ...move, accuracy: move.accuracy ?? true })}</div><div class="home-actions"><button class="gloss-button green" type="button" data-confirm-battle-action>Use move</button></div>`, "battle-move-dialog");
    }
    const pokemon = state.player.team.find((mon) => mon.slot === slot && mon.canSwitch);
    if (!pokemon) return "";
    return battleDialog("Switch Pokémon", `<div class="switch-preview"><img class="sprite" src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt=""><div>${monTip(pokemon)}</div></div><div class="home-actions"><button class="gloss-button green" type="button" data-confirm-battle-action>Confirm switch</button></div>`, "battle-switch-dialog");
  }

  function battleLogRow(entry) {
    const content = entry.category === "field-counters"
      ? `<ul class="battle-log-counters" aria-label="Field effects after turn ${entry.turn}">${entry.counters.map((counter) => `<li${counter.turns === 1 ? ' class="next-turn"' : ""} data-battle-counter="${escapeHtml(counter.id)}">${escapeHtml(counter.text)}</li>`).join("")}</ul>`
      : entry.category === "turn"
      ? `<div class="battle-log-turn" role="separator">${escapeHtml(entry.text)}</div>`
      : `<p class="battle-log-entry ${entry.side} category-${entry.category}">${escapeHtml(entry.text)}</p>`;
    return `<div class="battle-log-row" data-log-entry-id="${entry.id}"><div>${content}</div></div>`;
  }

  function appendBattleLogEntry(entry) {
    battleLogThrough = entry.id;
    if (entry.category === "turn" && entry.id === battleState.log.at(-1)?.id) return;
    for (const log of app.querySelectorAll(".battle-log-body")) {
      const stack = log.querySelector(".battle-log-stack");
      if (!stack.querySelector(`[data-log-entry-id="${entry.id}"]`)) {
        stack.querySelector(".battle-log-empty")?.remove();
        stack.insertAdjacentHTML("beforeend", battleLogRow(entry));
      }
      if (battleLogFollow) log.scrollTop = log.scrollHeight;
    }
    if (!battleLogFollow) {
      battleLogHasNew = true;
      app.querySelector("[data-battle-log-new]").hidden = false;
    }
  }

  function battleSpriteClasses(pokemon) {
    const charge = battleChargeClasses[pokemon.charge];
    return `sprite active-sprite${charge ? ` ${charge}` : ""}${pokemon.fainted || pokemon.percent === 0 ? " is-fainted" : ""}`;
  }

  function battleAttackControls(controls) {
    if (controls.forcedSwitch || controls.ended || !controls.moves.length) return "";
    const classic = todayState.classic;
    const buttons = controls.moves.map((move) => `<button class="move-button type-${move.type.toLowerCase()}" type="button" data-battle-move="${move.slot}" ${classic ? 'aria-haspopup="dialog"' : `data-battle-move-tip="${move.slot}"`} ${move.disabled || battleLoading || battleAnimating ? "disabled" : ""}><strong>${escapeHtml(move.name)}</strong><span>${escapeHtml(move.type)}</span>${Number.isInteger(move.pp) && Number.isInteger(move.maxPp) ? `<small>${move.pp}/${move.maxPp}</small>` : ""}</button>`).join("");
    return `<h2 class="section-label attack">Attack</h2><div class="move-grid">${buttons}</div>`;
  }

  function showIncomingBattleMoves(pokemon) {
    const controls = animatingBattleControls;
    if (!controls) return;
    const isFinalActive = battleState.player.active?.teamSlot === pokemon.teamSlot && battleState.moves.length;
    animatingBattleControls = { ...controls, forcedSwitch: false, moves: isFinalActive ? battleState.moves : pokemon.movePreviews || [] };
    const attacks = app.querySelector("[data-battle-attacks]");
    if (attacks) attacks.innerHTML = battleAttackControls(animatingBattleControls);
  }

  function battle() {
    if (!battleState) return `<section class="screen battle-screen">${header()}<div class="battle-unavailable"><h2>Battle unavailable</h2><p>${escapeHtml(battleError || "Start a battle from the lead-selection screen.")}</p>${todayState.classic ? "" : '<button class="gloss-button purple" data-route="lead">Back</button>'}</div>${todayState.classic ? backButton() : ""}</section>`;
    const visualState = battleAnimating ? pendingBattleAnimation?.visualState : null;
    const player = visualState ? visualState.player : battleState.player.active;
    const enemy = visualState ? visualState.opponent : battleState.opponent.active;
    const effects = visualState?.effects || battleState.effects || {};
    const logEntries = battleState.log || (battleState.events || []).map((text, index) => ({ id: index + 1, side: "system", category: "event", text }));
    const lastEntry = logEntries.at(-1);
    const visibleLogEntries = logEntries.filter((entry) =>
      !(entry === lastEntry && entry.category === "turn") && (battleLogThrough === null || entry.id <= battleLogThrough));
    const logHtml = visibleLogEntries.map(battleLogRow).join("");
    const controls = battleAnimating ? animatingBattleControls : battleState;
    const classic = todayState.classic;
    const switchesHtml = controls.player.team.map((pokemon) => `<button class="switch-choice ${pokemon.active ? "selected" : ""} ${pokemon.fainted ? "fainted" : ""}" type="button" data-battle-switch="${pokemon.slot}" ${!pokemon.canSwitch || battleLoading || battleAnimating || controls.ended ? "disabled" : ""}><img class="sprite" src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt=""/><span>${escapeHtml(pokemon.name)}</span><small>${pokemon.fainted ? "fainted" : `${pokemon.percent}%`}</small><i class="switch-hp ${healthTone(pokemon.percent)}" aria-hidden="true"><b style="width:${pokemon.fainted ? 0 : pokemon.percent}%"></b></i></button>`).join("");
    const prompt = battleAnimating || battleLoading || controls.waiting
      ? "Resolving the turn…"
      : controls.ended
      ? `<strong>${battleState.winner === "Player" ? "You won!" : battleState.winner ? `${escapeHtml(battleState.winner)} won.` : "Battle over."}</strong>`
      : controls.forcedSwitch
        ? "Choose your next Pokémon."
        : `What will <strong>${escapeHtml(player?.name)}</strong> do?`;
    const log = `<div class="battle-log-stack">${logHtml || '<p class="battle-log-empty">The battle is starting…</p>'}</div>`;
    const logBody = (track) => `<div class="battle-log-body" ${track ? "data-battle-log" : ""} role="log" aria-label="Battle events" tabindex="0">${log}</div>`;
    const overlay = classic && (battleLogExpanded ? battleDialog("Battle log", logBody(true), "battle-log-dialog")
      : battleReferenceOpen && !controls.ended ? battleReference(controls)
      : !battleState.ended ? battleConfirmation(battleState) : "");
    return `<section class="screen battle-screen">${header()}<div class="arena battle-arena${battleAnimating ? " is-animating" : ""}" aria-label="Battlefield"${lastShowdownAnimation ? ` data-showdown-animation="${escapeHtml(lastShowdownAnimation)}"` : ""}${lastShowdownEngine ? ` data-showdown-engine="${escapeHtml(lastShowdownEngine)}"` : ""}${lastShowdownHandoffError ? ` data-showdown-handoff-error="${escapeHtml(lastShowdownHandoffError)}"` : ""}>
      ${battleFieldEffects(effects)}
      <div class="battle-fx-layer" aria-hidden="true"></div>
      <div class="battle-platform enemy" aria-hidden="true"></div><div class="battle-platform player" aria-hidden="true"></div>
      ${enemy ? `<div class="battler-slot enemy${enemy.substitute ? " has-substitute" : ""}" data-pokemon="${escapeHtml(enemy.id)}"><img class="${battleSpriteClasses(enemy)}" data-battle-nickname="${escapeHtml(enemy.startingName || enemy.name)}" data-battler-tip="opponent" tabindex="0" src="${battleSpriteSource(enemy, "opponent")}" alt="${escapeHtml(enemy.name)}" /></div>${battleSubstitute("opponent", enemy.substitute)}<section class="battle-hud enemy" aria-label="Opponent ${escapeHtml(enemy.name)}"><div class="battle-hud-title"><strong>${escapeHtml(enemy.name)}</strong><span>Lv. ${enemy.level}</span></div><div class="hp-bar ${healthTone(enemy.percent)}"><i style="width:${enemy.percent}%"></i></div><div class="battle-hud-detail"><span>HP</span><small>${enemy.percent}%</small>${enemy.status ? `<b>${escapeHtml(enemy.status.toUpperCase())}</b>` : ""}</div></section>` : ""}
      ${player ? `<div class="battler-slot player${player.substitute ? " has-substitute" : ""}" data-pokemon="${escapeHtml(player.id)}"><img class="${battleSpriteClasses(player)}" data-battle-nickname="${escapeHtml(player.startingName || player.name)}" data-battler-tip="player" tabindex="0" src="${battleSpriteSource(player, "player")}" alt="${escapeHtml(player.name)}" /></div>${battleSubstitute("player", player.substitute)}<section class="battle-hud player" aria-label="Your ${escapeHtml(player.name)}"><div class="battle-hud-title"><strong>${escapeHtml(player.name)}</strong><span>Lv. ${player.level}</span></div><div class="hp-bar ${healthTone(player.percent)}"><i style="width:${player.percent}%"></i></div><div class="battle-hud-detail"><span>HP</span><small>${player.percent}%</small>${player.status ? `<b>${escapeHtml(player.status.toUpperCase())}</b>` : ""}</div></section>` : ""}
    </div><div class="battle-panel${battleLogExpanded && !classic ? " log-expanded" : ""}"><section class="battle-log-card${battleLogExpanded && !classic ? " expanded" : ""}" aria-labelledby="battle-log-title"><header><h2 id="battle-log-title">Battle log</h2><div><button type="button" data-battle-log-new ${battleLogHasNew ? "" : "hidden"}>New events</button><button type="button" data-toggle-battle-log aria-expanded="${battleLogExpanded}">${battleLogExpanded && !classic ? "Collapse" : "Expand"}</button></div></header>${logBody(!classic || !battleLogExpanded)}</section>
      <div class="battle-command-area" ${battleLogExpanded && !classic ? 'inert aria-hidden="true"' : ""}><p class="prompt">${prompt} <small>Turn ${controls.turn}</small></p><div data-battle-attacks>${battleAttackControls(controls)}</div>
      <h2 class="section-label">Switch</h2><div class="switch-grid">${switchesHtml}</div>${battleError ? `<p class="battle-error" role="alert">${escapeHtml(battleError)}</p>` : ""}</div>
      ${classic ? "" : controls.ended ? '<div class="battle-result-actions"><button class="gloss-button green" type="button" data-open-result>Result</button><button class="gloss-button purple" data-route="home">Return home</button></div>' : '<button class="gloss-button red give-up" data-forfeit-battle>Give up</button>'}</div>
      ${classic ? `<div class="classic-battle-controls">${controls.ended ? '<button class="gloss-button green classic-battle-button" type="button" data-open-result>Result</button>'
        : '<button class="gloss-button orange classic-battle-button" type="button" data-open-reference aria-haspopup="dialog">Reference</button><button class="gloss-button red classic-battle-button" type="button" data-forfeit-battle>Give up</button>'}${backButton()}</div>` : ""}
      ${battleState.ended && resultOverlayOpen ? battleResultOverlay() : ""}
      ${overlay || ""}
    </section>`;
  }

  function sameResultPokemon(profile, pokemon) {
    if (Number.isInteger(profile?.teamSlot) || Number.isInteger(pokemon?.teamSlot)) return profile?.teamSlot === pokemon?.teamSlot;
    const name = toId(profile?.nickname || profile?.name);
    return Boolean(name && name === toId(pokemon?.startingName || pokemon?.nickname || pokemon?.name));
  }

  function resultPokemon(profile, tone, players = []) {
    if (!profile) return `<span class="result-credit ${tone} text-only">indirect</span>`;
    const index = profile.side === "player" ? players.findIndex((mon) => sameResultPokemon(profile, mon)) : -1;
    const tag = index < 0 ? "span" : "button";
    return `<${tag} class="result-credit ${tone}" ${index < 0 ? "" : `type="button" data-result-mon="player:${index}" aria-label="Inspect ${escapeHtml(profile.nickname || profile.name)}"`}><img class="sprite" src="${sprite(profile.id, false, profile.spriteId, profile.shiny)}" alt=""><b>${escapeHtml(profile.nickname || profile.name)}</b></${tag}>`;
  }

  function ordinal(value) {
    const remainder = value % 100;
    if (remainder >= 11 && remainder <= 13) return `${value}th`;
    return `${value}${value % 10 === 1 ? "st" : value % 10 === 2 ? "nd" : value % 10 === 3 ? "rd" : "th"}`;
  }

  function victoryStandingCard() {
    if (victoryStandingLoading) return '<section class="result-standing loading" data-victory-standing role="status">Checking today’s standings…</section>';
    if (victoryStandingError) return '<section class="result-standing unavailable" data-victory-standing role="status">Couldn’t refresh today’s ranking.</section>';
    if (!victoryStanding) return "";
    if (victoryStanding.firstFinisher) return '<section class="result-standing" data-victory-standing><strong>You’re today’s first finisher!</strong></section>';
    const players = `${victoryStanding.total} player${victoryStanding.total === 1 ? "" : "s"}`;
    const placement = victoryStanding.tied ? "You tied for" : "You ranked";
    return `<section class="result-standing" data-victory-standing><strong>${placement} <b>${ordinal(victoryStanding.rank)}</b> out of <b>${players}</b>.</strong><span>Better than <b>${victoryStanding.betterThanPercent}%</b> of players so far today!</span></section>`;
  }

  function battleResultOverlay(state = battleState, { leaderboard = false, username = "" } = {}) {
    if (todayState.board) return nuzzleBattleResult(state, leaderboard ? username : "");
    const knockouts = state.knockouts || [];
    const players = leaderboard && todayState.classic ? state.player.team : [];
    const cards = state.opponent.team.map((pokemon, index) => {
      const defeatedBy = knockouts.findLast((entry) => entry.defeated?.side === "opponent" && sameResultPokemon(entry.defeated, pokemon));
      const defeatedPlayer = knockouts.filter((entry) => entry.defeated?.side === "player" && entry.credited?.side === "opponent" && sameResultPokemon(entry.credited, pokemon));
      const greenCredits = defeatedBy
        ? resultPokemon(defeatedBy.credited, "ko-by", players)
        : `<span class="result-credit empty">${pokemon.fainted ? "no direct KO" : "survived"}</span>`;
      const redCredits = defeatedPlayer.length
        ? defeatedPlayer.map((entry) => resultPokemon(entry.defeated, "ko-earned", players)).join("")
        : '<span class="result-credit empty">no KOs</span>';
      const tag = players.length ? "button" : "div";
      return `<article class="result-mon-card"><div class="result-credit-row above" aria-label="Knocked out by">${greenCredits}</div><${tag} class="result-opponent"${players.length ? ` type="button" data-result-mon="opponent:${index}"` : ""}><img class="sprite" src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt=""><strong>${escapeHtml(pokemon.name)}</strong></${tag}><div class="result-credit-row below" aria-label="Pokémon knocked out">${redCredits}</div></article>`;
    }).join("");
    const victory = state.winner === "Player";
    const heading = victory ? "Victory!" : state.winner ? "Defeat" : "Battle complete";
    const challengeNumber = state.challengeDate === todayState.date ? todayState.number : state.challengeNumber || todayState.number;
    const subheading = leaderboard
      ? `${username} vs. ${state.opponent.name} - Nuzzle #${challengeNumber}`
      : state.forfeited ? `You forfeited against ${state.opponent.name}.` : `${state.opponent.name} - Nuzzle #${challengeNumber}`;
    const practice = !leaderboard && Boolean(previewBattlePath);
    const standing = !leaderboard && !practice && victory ? victoryStandingCard() : "";
    const fainted = todayState.classic ? state.player.team.filter((pokemon) => pokemon.fainted).map((pokemon) => pokemon.name) : [];
    const rosterResult = practice
      ? (fainted.length ? `<p class="classic-roster-result">Fainted: ${escapeHtml(fainted.join(", "))}</p>` : "")
      : todayState.classic
      ? `<p class="classic-roster-result">${victory ? fainted.length ? `Permanently lost: ${escapeHtml(fainted.join(", "))}` : "No Pokémon permanently lost." : "Run wiped. A fresh run starts the next day."}</p>`
      : "";
    const owner = leaderboard ? `${username}${username.toLowerCase().endsWith("s") ? "’" : "’s"}` : "your";
    const closeAttribute = leaderboard ? "data-close-leaderboard-result" : "data-close-result";
    return `<div class="result-backdrop" ${closeAttribute}><section class="result-modal ${victory ? "victory" : "defeat"}" role="dialog" aria-modal="true" aria-labelledby="result-title"><button class="result-close" type="button" aria-label="Close result" ${closeAttribute}>×</button><header><span>${leaderboard ? "leaderboard battle result" : "daily battle result"}</span><h2 id="result-title">${heading}</h2><p>${escapeHtml(subheading)}</p></header>${standing}${rosterResult}${players.length ? `<div class="leaderboard-team result-player-team" aria-label="${escapeHtml(username)}'s team">${players.map((mon, index) => `<button class="leaderboard-mon${mon.fainted ? " leaderboard-fainted" : ""}" type="button" data-result-mon="player:${index}" aria-label="Inspect ${escapeHtml(mon.name)}"><img class="sprite" src="${sprite(mon.id, false, mon.spriteId, mon.shiny)}" alt=""></button>`).join("")}</div>` : ""}<div class="result-legend"><span class="green-key">▲ Pokémon that KO'd it</span><span class="red-key">▼ ${escapeHtml(owner)} Pokémon it KO'd</span></div><div class="result-grid">${cards}</div></section></div>`;
  }

  function nuzzleResultBoard(state, line) {
    const labels = state.nuzzleBoard || (state.challengeDate === todayState.date ? todayState.board.cells.map(({ label }) => label) : null);
    if (!labels) return "";
    const cells = labels.map((label, index) => {
      const id = line?.assignment[index];
      const battler = id ? state.player.team.find((mon) => (mon.startingSpeciesId || mon.id) === id) : null;
      const mon = id ? boardCatalog.get(id) || battler : null;
      return `<div class="nuzzle-result-tile${id ? " cleared" : ""}">
        ${mon ? `<img src="${sprite(id, false, mon.spriteId, battler?.shiny)}" alt="${escapeHtml(mon.name)}">` : ""}
        <span>${boardTileText(label)}</span></div>`;
    }).join("");
    return `<div class="nuzzle-grid nuzzle-result-grid" role="group" aria-label="${line ? `Completed ${escapeHtml(boardLineLabel(line.name))}` : "Daily NUZZLE board"}">${boardColumnHeaders()}${cells}</div>`;
  }

  function nuzzleBattleResult(state, username = "") {
    const victory = state.winner === "Player";
    const lines = state.nuzzleLines || [];
    const heading = lines.length ? "NUZZLE!" : victory ? "Victory!" : state.winner ? "Defeat" : "Battle complete";
    const subheading = username ? `${username} vs. ${state.opponent.name} - Nuzzle #${state.challengeNumber || todayState.number}`
      : state.forfeited ? `You forfeited against ${state.opponent.name}.` : `${state.opponent.name} - Nuzzle #${state.challengeNumber || todayState.number}`;
    const closeAttribute = username ? "data-close-leaderboard-result" : "data-close-result";
    return `<div class="result-backdrop" ${closeAttribute}><section class="result-modal nuzzle-result-modal ${victory ? "victory" : "defeat"}" role="dialog" aria-modal="true" aria-labelledby="result-title">
      <button class="result-close" type="button" aria-label="Close result" ${closeAttribute}>×</button>
      <header><h2 id="result-title">${heading}</h2><p>${escapeHtml(subheading)}</p></header>
      ${lines.length > 1 ? `<label class="nuzzle-result-lines"><span>Cleared line</span><select data-result-line>${lines.map(({ name }, index) => `<option value="${index}">${escapeHtml(boardLineLabel(name))}</option>`).join("")}</select></label>`
        : lines.length ? `<p class="nuzzle-result-line">${escapeHtml(boardLineLabel(lines[0].name))}</p>`
          : victory ? "<p class=\"nuzzle-result-line\">This team didn’t complete a line.</p>" : ""}
      ${victory || username ? `<div data-nuzzle-result-board>${nuzzleResultBoard(state, lines[0])}</div>` : ""}
    </section></div>`;
  }

  function baseStatTotal(pokemon) {
    return Object.values(pokemon.baseStats).reduce((total, stat) => total + stat, 0);
  }

  function pc() {
    const trainer = todayState.trainer;
    const classic = todayState.classic;
    const bstBadge = (mon) => classic ? "" : `<small class="pc-bst">${baseStatTotal(mon)}</small>`;
    const bstLabel = (mon) => classic ? "" : `, BST ${baseStatTotal(mon)}`;
    const trainerSlots = trainer.pokemon.map((pokemon, index) => {
      return `<button class="party-slot trainer-party-slot" type="button" data-trainer-pokemon="${index}" aria-label="View ${escapeHtml(pokemon.name)}${pokemon.shiny ? ", shiny" : ""}${bstLabel(pokemon)}"><img class="sprite" src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt=""/><span>${escapeHtml(pokemon.name)}</span>${bstBadge(pokemon)}</button>`;
    }).join("");
    const party = [...team].slice(0, 6);
    const partySlots = Array.from({ length: 6 }, (_, index) => {
      const id = party[index];
      if (!id) return `<div class="party-slot empty" aria-label="Empty team slot"><span>empty</span></div>`;
      const mon = mons[id];
      const heldItem = mon.heldItemId ? shopItems.find((item) => item.id === mon.heldItemId) : null;
      return `<div class="party-card"><button class="party-slot" type="button" data-pc-detail="${id}" aria-label="View ${escapeHtml(mon.name)}${heldItem ? `, holding ${escapeHtml(heldItem.name)}` : ""}${bstLabel(mon)}"><img class="sprite" src="${sprite(id)}" alt=""/><span>${escapeHtml(mon.name)}</span>${bstBadge(mon)}</button>${pcHeldItemBadge(heldItem)}<button class="pc-quick-action remove" type="button" data-quick-team-remove="${id}" aria-label="Remove ${mon.name} from team">×</button></div>`;
    }).join("");
    const boxIds = pcOrder.filter((id) => !team.has(id));
    const boxMons = boxIds.map((id) => {
      const mon = mons[id];
      const heldItem = mon.heldItemId ? shopItems.find((item) => item.id === mon.heldItemId) : null;
      return `<div class="pc-mon-card"><button class="pc-mon" type="button" draggable="false" data-pc-mon="${id}" aria-label="View ${escapeHtml(mon.name)}${heldItem ? `, holding ${escapeHtml(heldItem.name)}` : ""}${bstLabel(mon)}"><img class="sprite" src="${sprite(id)}" alt=""/><span class="pc-mon-name">${escapeHtml(mon.name)}</span>${bstBadge(mon)}</button>${pcHeldItemBadge(heldItem)}<button class="pc-quick-action add" type="button" data-quick-team-add="${id}" aria-label="Add ${mon.name} to team">+</button></div>`;
    }).join("");
    return `<section class="screen">${header()}<div class="pc-stage${classic ? " classic-pc-stage" : ""}">
      <section class="pc-section trainer-reference-section" aria-labelledby="trainer-team-heading"><div class="pc-section-head"><h2 id="trainer-team-heading">${escapeHtml(trainer.name)}</h2><span>${trainer.pokemon.length} Pokémon</span></div><div class="party-strip">${trainerSlots}</div></section>
      <section class="pc-section party-section" aria-labelledby="party-heading"><div class="pc-section-head"><h2 id="party-heading">${classic ? "My team" : "team"}</h2><span>${party.length}/6</span></div><div class="party-strip">${partySlots}</div></section>
      <section class="pc-section box-section" aria-labelledby="box-heading"><div class="pc-section-head"><h2 id="box-heading">${classic ? '<button class="pc-type-count-trigger" type="button" data-open-type-counts aria-haspopup="dialog">My Pokémon</button>' : "box"}</h2><span>${classic ? `${pcOrder.length} owned` : `${boxIds.length} Pokémon`}</span></div><div class="pc-box">${boxMons || (classic && !pcOrder.length ? '<p class="classic-box-empty">Pokémon you catch go here.</p>' : "")}</div></section>
      ${classic && pcItemMessage ? `<p role="alert">${escapeHtml(pcItemMessage)}</p>` : ""}
      ${backButton()}</div>${classic ? pcTypeCounts() : ""}${selectedPcId ? pcPokemonSheet(selectedPcId) : ""}</section>`;
  }

  function pcTypeCounts() {
    const counts = new Map();
    for (const id of pcOrder) {
      for (const type of mons[id].types) counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    const rows = [...counts].sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
      .map(([type, count]) => `<li><strong class="type-chip ${toId(type)}">${escapeHtml(type)}</strong>: ${count}</li>`).join("");
    return `<dialog class="achievement-dialog pc-type-count-dialog" data-type-counts aria-labelledby="pc-type-count-title">
      <form method="dialog"><button class="result-close" aria-label="Close type counts">×</button></form>
      <h3 id="pc-type-count-title">My Pokémon</h3>
      ${rows ? `<ul>${rows}</ul>` : "<p>No Pokémon caught yet.</p>"}
    </dialog>`;
  }

  const trainingStats = [["hp", "HP"], ["atk", "Atk"], ["def", "Def"], ["spa", "SpA"], ["spd", "SpD"], ["spe", "Spe"]];
  const trainingStatNames = { hp: "HP", atk: "Atk", def: "Def", spa: "Sp. Atk", spd: "Sp. Def", spe: "Spe" };

  function beginTraining(mon) {
    trainingDraft = {
      speciesId: mon.speciesId,
      ability: mon.ability,
      moves: [...mon.moves],
    };
    trainingMoveSlot = null;
    trainingMoveSearch = "";
    trainingMessage = "";
    trainingTransactionKey = crypto.randomUUID();
  }

  function trainingForm(mon, speciesId = trainingDraft?.speciesId) {
    return mon.trainingForms?.find((form) => form.id === speciesId) || { id: mon.speciesId, name: mon.name, baseStats: mon.baseStats, ordinaryAbilities: mon.ordinaryAbilities, hiddenAbility: mon.hiddenAbility, learnableMoveIds: mon.learnableMoveIds, legalMoveIds: mon.legalMoveIds };
  }

  function availableTrainingForms(mon) {
    const targets = new Set(shopItems.filter((item) => item.effect === "form").map((item) => item.target));
    return (mon.trainingForms || []).filter((form) => form.id === mon.speciesId || (mon.speciesId.startsWith("rotom") && form.id.startsWith("rotom")) || targets.has(form.id));
  }

  function localTrainingQuote(mon) {
    const draft = trainingDraft;
    const form = trainingForm(mon);
    const lines = [];
    const add = (key, label, cost) => lines.push({ key, label, cost });
    if (draft.ability !== mon.ability) {
      const effect = draft.ability === form.hiddenAbility ? "ability-patch" : "ability-capsule";
      add("ability", `Ability ${mon.ability} → ${draft.ability}`, shopItems.find((item) => item.effect === effect).price);
    }
    if (draft.speciesId !== mon.speciesId) {
      const item = mon.speciesId.startsWith("rotom") && draft.speciesId.startsWith("rotom")
        ? shopItems.find((candidate) => candidate.effect === "rotom")
        : shopItems.find((candidate) => candidate.effect === "form" && candidate.target === draft.speciesId);
      add("form", `Form ${mon.name} → ${form.name}`, item.price);
    }
    const known = new Set(mon.moves.map(toId));
    for (const move of draft.moves) {
      const moveId = toId(move);
      if (known.has(moveId)) continue;
      const item = shopItems.find((candidate) => candidate.id === `tm-${moveId}`);
      add(`move-${moveId}`, `Learn ${move}`, item.price);
    }
    const changed = draft.speciesId !== mon.speciesId || draft.ability !== mon.ability
      || draft.moves.some((move, slot) => move !== mon.moves[slot]);
    return { lines, total: lines.reduce((sum, line) => sum + line.cost, 0), changed };
  }

  function moveCatalogItem(name, details = {}) {
    return shopItems.find((item) => item.group === "TMs" && item.moveId === toId(name)) || {
      name,
      type: details.type || "Normal",
      category: details.category || "Status",
      power: details.power || 0,
      accuracy: true,
      description: "Move details unavailable.",
    };
  }

  function showdownTypeIcon(type) {
    return `<span class="showdown-move-sprite"><img src="assets/showdown/types/${encodeURIComponent(type)}.png" alt="${escapeHtml(type)} type"></span>`;
  }

  function showdownMoveRow(item, price = null) {
    const power = item.category === "Status" || !item.power ? "-" : item.power;
    const accuracy = item.accuracy === true ? "-" : `${item.accuracy}%`;
    return `<span class="showdown-move-copy"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.description || "No additional effect.")}</small></span><span class="showdown-move-data">${showdownTypeIcon(item.type)}<span class="showdown-move-sprite"><img src="assets/showdown/categories/${encodeURIComponent(item.category)}.png" alt="${escapeHtml(item.category)} move"></span><span class="showdown-move-stat" data-move-stat><small>Power</small><b>${power}</b></span><span class="showdown-move-stat" data-move-stat><small>Accuracy</small><b>${accuracy}</b></span><span class="showdown-move-stat showdown-move-price${price === null ? " empty" : ""}" data-move-price><small>Price</small><b>${price === null ? "" : `₽${price.toLocaleString()}`}</b></span></span>`;
  }

  function trainingMovePicker(mon) {
    const form = trainingForm(mon);
    const query = trainingMoveSearch.trim().toLowerCase();
    const selectedElsewhere = new Set(trainingDraft.moves.filter((_, slot) => slot !== trainingMoveSlot).map(toId));
    const moves = shopItems.filter((item) => item.group === "TMs" && form.learnableMoveIds.includes(item.moveId) && !selectedElsewhere.has(item.moveId));
    const matches = (item) => !query || `${item.name} ${item.type} ${item.category} ${item.description || ""}`.toLowerCase().includes(query);
    const matchCount = moves.filter(matches).length;
    const currentMoveName = trainingDraft.moves[trainingMoveSlot];
    const currentMove = moveCatalogItem(currentMoveName);
    return `<section class="training-move-picker"><header><div class="training-move-nav"><button type="button" data-close-move-picker aria-label="Back to summary">←</button><small>Replace move ${trainingMoveSlot + 1}</small></div><div class="showdown-move-row training-current-move" data-current-training-move>${showdownMoveRow(currentMove)}</div></header><label class="move-search"><span>Search available moves</span><input type="search" value="${escapeHtml(trainingMoveSearch)}" placeholder="Search by name, type, category, or effect" data-training-move-search autofocus><small aria-live="polite" data-training-move-count>${matchCount} matching move${matchCount === 1 ? "" : "s"}</small></label><div class="training-move-list">${moves.map((item) => `<button class="showdown-move-row" type="button" data-select-training-move="${item.id}" data-move-search-text="${escapeHtml(`${item.name} ${item.type} ${item.category} ${item.description || ""}`.toLowerCase())}" ${matches(item) ? "" : "hidden"}>${showdownMoveRow(item, item.price)}</button>`).join("")}<p class="training-empty" ${matchCount ? "hidden" : ""}>No matching moves.</p></div></section>`;
  }

  function pcPokemonSheet(id) {
    const mon = mons[id];
    if (!trainingDraft) beginTraining(mon);
    const onTeam = team.has(id);
    const form = trainingForm(mon);
    const stats = trainingStats.map(([stat]) => `<span class="stat-card"><small>${trainingStatNames[stat]}</small><strong>${form.baseStats[stat]}</strong></span>`).join("");
    const swapChooser = pcSwapMode && !onTeam ? `<section class="swap-chooser" aria-labelledby="swap-heading"><h3 id="swap-heading">Who should ${mon.name} replace?</h3><p>The new Pokémon will take the same team position.</p><div class="swap-grid">${[...team].map((teamId) => `<button type="button" data-team-replace="${teamId}"><img class="sprite" src="${sprite(teamId)}" alt=""/><span>${mons[teamId].name}</span></button>`).join("")}</div></section>` : "";
    const heldItem = todayState.classic && shopItems.find((item) => item.id === mon.heldItemId);
    if (todayState.classic) return `<div class="sheet-backdrop classic-sheet-backdrop" data-close-pc-sheet><section class="pokemon-sheet classic-pokemon-sheet${swapChooser ? "" : " classic-summary-sheet"}" role="dialog" aria-modal="true" aria-labelledby="pokemon-sheet-title">
      <button class="sheet-close" type="button" data-close-pc-sheet aria-label="Close Pokémon details">×</button>
      <div class="pokemon-summary"><img class="sprite" src="${sprite(id)}" alt=""><div class="pokemon-summary-identity">
        <div class="pokemon-summary-name"><h2 id="pokemon-sheet-title">${escapeHtml(pokemonDisplayName(mon.name, mon.nickname))}</h2>
          <button class="pokemon-nickname-edit" type="button" data-edit-pokemon-nickname aria-label="Edit nickname" aria-haspopup="dialog"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 5 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 15z"/></svg></button></div>
        <div class="sheet-types">${mon.types.map(showdownTypeIcon).join("")}</div><p class="pokemon-met-location">Met: ${escapeHtml(pokemonMetLabel(mon))}</p>
      </div></div>
      ${swapChooser ? `${swapChooser}<div class="classic-sheet-actions home-actions"><button class="gloss-button slate" type="button" data-cancel-pc-swap>Back</button></div>`
        : `<section class="classic-summary" aria-labelledby="classic-summary-title">
          <h3 id="classic-summary-title">Summary</h3>
          <h4 class="nuzzle-summary-label">Base stats</h4>
          <div class="stat-grid">${stats}</div>
          <div class="classic-summary-options">
            ${classicOptionCard("ability", "Ability", mon.ability, abilityContent.get(toId(mon.ability))?.description || "No description available.")}
            ${classicOptionCard("item", "Held item", mon.item, heldItem?.detail || "No item equipped.", heldItem)}
          </div>
          <h4 class="nuzzle-summary-label">Moves</h4>
          <div class="summary-moves">${Array.from({ length: 4 }, (_, slot) => {
            const move = mon.moveDetails[slot];
            return move ? `<button class="showdown-move-row" type="button" data-board-edit-move="${slot}" aria-label="Change ${escapeHtml(move.name)}" aria-haspopup="dialog">${showdownMoveRow(boardMoveCatalog.get(toId(move.name)) || move)}</button>`
              : '<span class="summary-empty-move" aria-label="Empty move slot"></span>';
          }).join("")}</div>
          ${trainingMessage ? `<p class="summary-training-message" role="alert">${escapeHtml(trainingMessage)}</p>` : ""}
        </section>
        <div class="classic-sheet-actions home-actions"><button class="gloss-button ${onTeam ? "red" : "green"}" type="button" data-team-toggle="${id}">${onTeam ? "Remove from team" : "Add to team"}</button><button class="gloss-button slate" type="button" data-close-pc-sheet>Back</button></div>${buildPickers()}`}
      ${pokemonNicknamePicker()}
      </section></div>`;
    const itemChooser = pcItemMode ? pcItemPanel(mon) : "";
    const summaryMoves = trainingDraft.moves.map((move, slot) => `<button class="showdown-move-row summary-move-choice" type="button" data-edit-training-move="${slot}" aria-label="Change ${escapeHtml(move)}">${showdownMoveRow(moveCatalogItem(move))}</button>`).join("");
    const quote = localTrainingQuote(mon);
    const invalidMoveSlots = trainingDraft.moves.map((move, slot) => form.legalMoveIds.includes(toId(move)) ? null : slot).filter((slot) => slot !== null);
    const pending = quote.changed ? `<div class="summary-pending"><div><span>${quote.lines.length} pending change${quote.lines.length === 1 ? "" : "s"}<button type="button" data-reset-training>Reset</button></span><strong>Total ₽${quote.total.toLocaleString()}</strong></div><button class="gloss-button blue" type="button" data-apply-training ${quote.total <= balance && !invalidMoveSlots.length ? "" : "disabled"}>Apply changes</button></div>` : "";
    const summary = `<div class="pokemon-facts summary-facts"><p><span>Ability</span><button class="summary-ability-button" type="button" data-summary-ability="${toId(trainingDraft.ability)}" title="View and change ${escapeHtml(trainingDraft.ability)}"><strong>${escapeHtml(trainingDraft.ability)}</strong><span aria-hidden="true">›</span></button></p><p><span>Held item</span><strong>${escapeHtml(mon.item)}</strong></p></div><section class="sheet-section summary-sheet-section"><div class="stat-grid">${stats}</div><h3>Moves</h3><div class="summary-moves">${summaryMoves}</div></section>`;
    const normalContent = `<div class="pc-detail-panel">${trainingMoveSlot !== null ? trainingMovePicker(mon) : summary}</div>${trainingMoveSlot === null ? `${trainingMessage ? `<p class="summary-training-message" role="alert">${escapeHtml(trainingMessage)}</p>` : ""}${pending}<div class="sheet-actions"><button class="gloss-button ${onTeam ? "red" : "green"}" type="button" data-team-toggle="${id}">${onTeam ? "Remove from team" : "Add to team"}</button><button class="gloss-button blue" type="button" data-open-pc-items>Held item</button><button class="gloss-button slate" type="button" data-close-pc-sheet>Close</button></div>` : ""}`;
    const sheetContent = swapChooser || itemChooser || normalContent;
    const alternateMode = swapChooser || itemChooser;
    const abilityNames = [...form.ordinaryAbilities, form.hiddenAbility].filter(Boolean);
    const abilityCard = pcSummaryAbilityId ? `<div class="summary-move-backdrop" data-close-summary-ability><section class="summary-move-card summary-ability-card ability-picker-card" role="dialog" aria-labelledby="summary-ability-title"><header><small id="summary-ability-title">Choose ability</small><button type="button" data-close-summary-ability aria-label="Close ability details">×</button></header><div class="ability-picker-options">${abilityNames.map((ability) => { const details = abilityContent.get(toId(ability)) || { name: ability, description: "Ability details unavailable." }; const selected = ability === trainingDraft.ability; const original = ability === mon.ability; const effect = ability === form.hiddenAbility ? "ability-patch" : "ability-capsule"; const price = original ? 0 : shopItems.find((item) => item.effect === effect)?.price || 0; return `<button type="button" class="ability-picker-option${selected ? " selected" : ""}" data-select-summary-ability="${escapeHtml(ability)}" aria-pressed="${selected}"><span><strong>${escapeHtml(details.name)}</strong><small>${escapeHtml(details.description)}</small></span><b>${selected ? "Selected" : original ? "Current" : `₽${price.toLocaleString()}`}</b></button>`; }).join("")}</div></section></div>` : "";
    return `<div class="sheet-backdrop" data-close-pc-sheet><section class="pokemon-sheet${trainingMoveSlot !== null && !alternateMode ? " move-picker-sheet" : ""}" role="dialog" aria-modal="true" aria-labelledby="pokemon-sheet-title"><button class="sheet-close" type="button" data-close-pc-sheet aria-label="Close Pokémon details">×</button><div class="pokemon-summary"><img class="sprite" src="${sprite(id)}" alt="${mon.name}"/><div><p class="sheet-kicker">Pokémon details</p><h2 id="pokemon-sheet-title">${mon.name}</h2><div class="sheet-types">${mon.types.map((type) => `<span class="type-chip ${type.toLowerCase()}">${type}</span>`).join("")}</div></div></div><div class="sheet-mode-content">${sheetContent}</div>${alternateMode ? `<button class="gloss-button neutral sheet-secondary-action" type="button" ${swapChooser ? "data-cancel-pc-swap" : "data-cancel-pc-items"}>Cancel</button>` : ""}${abilityCard}</section></div>`;
  }

  function pokemonNicknamePicker() {
    return `<dialog id="pokemon-nickname-picker" class="nuzzle-board-picker pokemon-nickname-picker" aria-labelledby="pokemon-nickname-title">
      <form class="nuzzle-board-picker-panel">
        <header><h2 id="pokemon-nickname-title">Edit nickname</h2><button class="nuzzle-picker-close" type="button" data-close-pokemon-nickname aria-label="Close nickname editor">×</button></header>
        <label>Nickname <input name="nickname" type="text" maxlength="24" autocomplete="off" autofocus></label>
        <p class="summary-training-message" role="alert"></p>
        <div class="home-actions"><button class="gloss-button green" type="submit">Confirm</button></div>
      </form>
    </dialog>`;
  }

  function classicOptionCard(kind, label, name, description, item) {
    const icon = kind === "ability" ? "✨" : item ? heldItemSprite(item) : "";
    return `<button type="button" class="classic-option-card" data-board-option-open="${kind}" aria-haspopup="dialog" aria-label="Change ${label.toLowerCase()}: ${escapeHtml(name)}" aria-describedby="classic-${kind}-description">
      <span class="classic-option-icon" aria-hidden="true">${icon}</span>
      <span class="classic-option-copy">
        <strong class="classic-option-label">${label}: ${escapeHtml(name)}</strong>
        <small id="classic-${kind}-description" class="classic-option-description" title="${escapeHtml(description)}">${escapeHtml(description)}</small>
      </span>
    </button>`;
  }

  function encountersScreen(entering) {
    const remaining = encounters.filter((encounter) => !encounter.claimed).length;
    const pendingSlot = todayState.classic ? -1 : encounters.findIndex((encounter) => !encounter.claimed && encounter.revealed);
    const starterSlot = encounters.findIndex(({ kind, claimed }) => kind === "classic-starter" && !claimed);
    const visibleEncounters = encounters.map((encounter, slot) => ({ encounter, slot })).filter(({ encounter, slot }) =>
      !encounter.skipped && (!encounter.claimed || encountersRevealedThisVisit.has(slot)));
    return `<section class="screen">${header()}<div class="encounter-stage${todayState.classic ? " classic-encounters" : ""}">${remaining ? `<p class="encounter-count">${remaining} encounter${remaining === 1 ? "" : "s"} remaining</p>` : ""}
      <div class="encounter-list${todayState.classic && entering ? " encounter-list-entering" : ""}">${visibleEncounters.length ? visibleEncounters.map(({ encounter, slot: index }) => {
        if (!encounter.claimed) {
          if (encounter.locations || encounter.starterGroups) return classicEncounterChoices(encounter);
          if (encounter.pokemon?.length) {
            const single = encounter.pokemon.length === 1;
            const choices = encounter.pokemon.map((mon, candidateIndex) => {
              const bst = baseStatTotal(mon);
              return `<button class="encounter-card revealed" type="button" data-encounter-choice="${index}-${candidateIndex}" aria-label="${single ? "Claim" : "Choose"} ${escapeHtml(mon.name)}${todayState.classic ? "" : `, BST ${bst}`}">
                <span class="encounter-sprite"><img class="sprite" src="${sprite(mon.id, false, mon.spriteId, mon.shiny)}" alt=""/></span>
                <span class="encounter-copy"><strong>${escapeHtml(mon.name)}</strong>
                  ${todayState.classic ? "" : `<small class="encounter-bst">BST ${bst}</small>`}
                  <span class="encounter-types">${mon.types.map((type) => `<span class="type-chip ${type.toLowerCase()}">${type}</span>`).join("")}</span>
                </span>
              </button>`;
            }).join("");
            return `<div class="encounter-choice${single ? " single" : ""}"><p class="encounter-choice-prompt">${single ? "Claim encounter" : "Choose one"}</p><div class="encounter-choice-set">${choices}</div></div>`;
          }
          return `<button class="encounter-card mystery" type="button" data-encounter="${index}" aria-label="Reveal encounter ${index + 1}" ${pendingSlot !== -1 || (starterSlot !== -1 && starterSlot !== index) ? "disabled" : ""}><span class="encounter-mark" aria-hidden="true"><img src="assets/pixel-grass.png" alt=""/></span><span class="encounter-copy"><strong>${index === starterSlot ? "Starter encounter" : "Unknown encounter"}</strong><small>Tap to reveal</small></span></button>`;
        }
        const mon = encounter.pokemon[0];
        const place = [encounter.locationName, encounter.methodLabel].filter(Boolean).join(" - ");
        return `<article class="encounter-card revealed${todayState.classic ? " classic-catch-card" : ""}" data-mon-tip="${mon.id}"><span class="encounter-sprite"><img class="sprite" src="${sprite(mon.id, false, mon.spriteId, mon.shiny)}" alt=""/></span><span class="encounter-copy"><strong>${escapeHtml(mon.name)}${todayState.classic && mon.shiny ? " ✨" : ""}</strong>${place ? `<small>${escapeHtml(place)}</small>` : ""}<span class="encounter-types">${encounterTypeIcons(mon.types)}</span></span>${todayState.classic ? "" : '<span class="encounter-status">Added to PC</span>'}</article>`;
      }).join("") : `<div class="encounter-empty">${todayState.classic && pcOrder.length >= 24 ? "<p>Your roster is full (24/24)</p>" : `<p>${todayState.classic && gameState?.wiped ? "Run wiped" : "All encounters claimed"}</p><p>${gameState?.wiped ? "Fresh run" : "New encounters"} in <b data-rollover-countdown>${countdownText()}</b></p>`}</div>`}</div>
      ${todayState.classic && purchaseMessage ? `<p role="alert">${escapeHtml(purchaseMessage)}</p>` : ""}${backButton()}
    </div>${classicEncounterPreview()}</section>`;
  }

  function encounterTypeIcons(types) {
    return types.map((type) => todayState.classic ? showdownTypeIcon(type) : `<span class="type-chip ${type.toLowerCase()}">${type}</span>`).join("");
  }

  function encounterFloor(method) {
    return method?.label.match(/^(?:B\d+F|\d+F)(?:-\d+)?/)?.[0];
  }

  function encounterLocationTitle(location, method = location.methods[0]) {
    return [location.name, encounterFloor(method)].filter(Boolean).join(" ");
  }

  function classicEncounterChoices({ slot, locations, starterGroups }) {
    const starters = Boolean(starterGroups);
    return `<div class="encounter-choice classic-encounter-choices" role="group" aria-label="${starters ? "Starter encounter" : "Revealed location"}">
      ${(starterGroups || locations).map((option) => `<button class="encounter-card revealed classic-location-card" type="button" data-encounter-preview="${slot}:${option.id}" aria-haspopup="dialog">
        <img class="encounter-location-image${starters ? " encounter-starter-image" : ""}" src="${starters ? `assets/${option.id}-starter.png` : escapeHtml(option.image)}" alt="">
        <span class="encounter-location-caption"><strong>${escapeHtml(starters ? option.label : encounterLocationTitle(option))}</strong>${option.region ? `<small>${escapeHtml(option.region)}</small>` : ""}</span>
      </button>`).join("")}
    </div>`;
  }

  function encounterPreviewOptions() {
    const { slot, id, methodId } = encounterPreview;
    const encounter = encounters[slot];
    if (!encounter || encounter.claimed) return {};
    const location = encounter.locations?.find((entry) => entry.id === id);
    const starters = encounter.starterGroups?.find((group) => group.id === id);
    const method = location?.methods.find((entry) => entry.id === methodId) ?? location?.methods[0];
    return { location, starters, method, spawns: method?.spawns ?? starters?.pokemon ?? [] };
  }

  function encounterOdds(spawns, starters = false) {
    const starterColors = { Grass: "green", Fire: "red", Water: "blue" };
    return spawns.map((mon) => `<li><button class="encounter-odds-entry" type="button" data-inspect-encounter="${mon.speciesId}" aria-describedby="encounter-pokemon-tooltip">
      <span class="encounter-odds-types">${encounterTypeIcons(mon.types)}</span>
      <img class="sprite" src="${sprite(mon.speciesId, false, mon.spriteId)}" alt="">
      <span>${escapeHtml(mon.name)}</span>
      ${starters ? "" : `<strong>${Number(mon.chance.toFixed(2))}%</strong>`}
    </button>${starters ? `<button class="gloss-button ${starterColors[mon.types[0]]} starter-choose" type="button" data-choose-starter="${mon.speciesId}" aria-label="Choose ${escapeHtml(mon.name)}">Choose</button>` : ""}</li>`).join("");
  }

  function encounterMethodPages(location, method, spawns, starters) {
    if (!location || location.methods.length === 1) {
      return `<div class="encounter-method-panel"><ul class="encounter-odds" aria-label="${starters ? "Starter Pokémon" : "Possible catches"}">${encounterOdds(spawns, Boolean(starters))}</ul></div>`;
    }
    return `<div class="encounter-method-panel encounter-method-pager">${location.methods.map((option) =>
      `<section class="encounter-method-page" id="encounter-odds-${option.id}" role="tabpanel" aria-labelledby="encounter-method-${option.id}" ${option.id === method.id ? "" : "inert"}><ul class="encounter-odds" aria-label="Possible catches">${encounterOdds(option.spawns)}</ul></section>`
    ).join("")}</div>`;
  }

  function encounterRollLabel(method) {
    if (method.id === "hatch-egg") return method.label;
    const label = method.label.toLowerCase().replace(/\b(?:b?\d+f|bf)\b/g, (floor) => floor.toUpperCase());
    return `Roll ${label}`;
  }

  function classicEncounterPreview() {
    if (!encounterPreview) return "";
    const { location, starters, method, spawns } = encounterPreviewOptions();
    if (!location && !starters) return "";
    const title = location ? encounterLocationTitle(location, method) : `${starters.label} starters`;
    const encounterRows = Math.max(8, ...(location?.methods.map(({ spawns }) => spawns.length) ?? []));
    return `<dialog id="classic-encounter-preview" class="nuzzle-board-picker encounter-preview${starters ? " starter-preview" : ""}" style="--encounter-rows: ${encounterRows}" aria-labelledby="encounter-preview-title">
      <section class="nuzzle-board-picker-panel">
        <header><h2 id="encounter-preview-title">${escapeHtml(title)}</h2><button type="button" class="nuzzle-picker-close" data-close-encounter-preview aria-label="Close encounter preview" autofocus>×</button></header>
        ${location ? `${location.game ? `<p class="encounter-preview-meta">Pokémon ${escapeHtml(location.game)}${location.methods.length === 1 ? ` - ${escapeHtml(method.label)}` : ""}</p>` : ""}
          ${location.methods.length > 1 ? `<div class="encounter-method-tabs"><div class="encounter-method-tablist" role="tablist" aria-label="Encounter methods">${location.methods.map((option) => `<button id="encounter-method-${option.id}" type="button" role="tab" aria-controls="encounter-odds-${option.id}" aria-selected="${option.id === method.id}" tabindex="${option.id === method.id ? 0 : -1}" data-encounter-method="${option.id}">${escapeHtml(option.label)}</button>`).join("")}<span class="encounter-method-underline" aria-hidden="true"></span></div></div>` : ""}`
          : `<p class="encounter-preview-meta">${escapeHtml(starters.region)}</p>`}
        ${encounterMethodPages(location, method, spawns, starters)}
        ${starters ? "" : `<div class="home-actions"><button class="gloss-button green" type="button" data-confirm-location>${escapeHtml(encounterRollLabel(method))}</button></div>`}
        ${purchaseMessage ? `<p role="alert">${escapeHtml(purchaseMessage)}</p>` : ""}
        <div class="home-actions encounter-preview-back"><button class="gloss-button slate" type="button" data-close-encounter-preview>Back</button></div>
      </section><div id="encounter-pokemon-tooltip" class="info-tooltip" role="tooltip" hidden></div></dialog>`;
  }

  function backButton(destination = "home") {
    return `<button class="gloss-button purple page-back${todayState.classic ? " classic-page-back" : ""}" type="button" data-route="${destination}">Back</button>`;
  }

  let shopItems = [];
  const itemGroupOrder = ["Held Items", "Key Items"];
  const itemGroupLabel = (group) => group === "Held Items" ? "Held items" : group === "Key Items" ? "Key items" : group;

  function heldItemSprite(item) {
    return `<i class="held-item-sprite" style="background-position:-${(item.spriteNumber % 16) * 24}px -${Math.floor(item.spriteNumber / 16) * 24}px"></i>`;
  }

  function achievementItemSprite(id) {
    const item = shopItems.find((item) => item.id === id);
    return Number.isInteger(item?.spriteNumber) ? heldItemSprite(item) : "";
  }

  function pcHeldItemBadge(item) {
    if (!item || !Number.isInteger(item.spriteNumber)) return "";
    return `<span class="pc-held-item-badge" data-held-item="${item.id}" title="Holding ${escapeHtml(item.name)}" aria-hidden="true">${heldItemSprite(item)}</span>`;
  }

  function itemIcon(item) {
    const iconClass = item.group === "Held Items" ? "held" : item.group === "TMs" ? "tm" : "training";
    const sprite = item.group === "Held Items" && Number.isInteger(item.spriteNumber)
      ? heldItemSprite(item)
      : escapeHtml(item.icon);
    return `<span class="item-icon ${iconClass}" aria-hidden="true">${sprite}</span>`;
  }

  function itemHolders(itemId, excludingPokemonId = null) {
    return Object.values(mons).filter((pokemon) => pokemon.id !== excludingPokemonId && pokemon.heldItemId === itemId);
  }

  function pcItemPanel(mon) {
    if (pendingPcItemTransfer) {
      const item = shopItems.find((candidate) => candidate.id === pendingPcItemTransfer.itemId);
      const holders = item ? itemHolders(item.id, mon.id) : [];
      const currentItem = mon.heldItemId ? shopItems.find((candidate) => candidate.id === mon.heldItemId) : null;
      if (!item || !holders.length) pendingPcItemTransfer = null;
      else {
        const replacement = currentItem ? `<p class="pc-transfer-note">${escapeHtml(mon.name)}'s ${escapeHtml(currentItem.name)} will return to the Bag.</p>` : "";
        const controls = holders.length === 1
          ? `<p><strong>${escapeHtml(holders[0].name)}</strong> is holding ${escapeHtml(item.name)}. Move it to <strong>${escapeHtml(mon.name)}</strong>?</p>${replacement}<div class="pc-transfer-actions"><button class="gloss-button blue" type="button" data-confirm-pc-transfer="${holders[0].id}">Move item</button><button class="plain-button" type="button" data-cancel-pc-transfer>Keep item</button></div>`
          : `<p>Every copy of ${escapeHtml(item.name)} is being held. Choose which Pokémon should give theirs to <strong>${escapeHtml(mon.name)}</strong>.</p>${replacement}<div class="pc-transfer-holders">${holders.map((holder) => `<button class="plain-button" type="button" data-confirm-pc-transfer="${holder.id}">Move from ${escapeHtml(holder.name)}</button>`).join("")}</div><button class="plain-button pc-transfer-cancel" type="button" data-cancel-pc-transfer>Back to items</button>`;
        return `<section class="pc-item-chooser pc-transfer-confirm" aria-labelledby="pc-item-heading"><h3 id="pc-item-heading">Move ${escapeHtml(item.name)}?</h3>${controls}</section>`;
      }
    }
    if (pendingPcItemId) {
      const item = shopItems.find((candidate) => candidate.id === pendingPcItemId);
      let controls = "";
      if (item.effect === "ability-capsule") {
        const choices = mon.ordinaryAbilities.filter((ability) => ability !== mon.ability);
        controls = choices.length ? `<label>Ability<select name="ability">${choices.map((ability) => `<option>${escapeHtml(ability)}</option>`).join("")}</select></label>` : `<p class="sheet-feedback">This Pokémon has no eligible ordinary ability to switch to.</p>`;
      } else if (item.effect === "ability-patch") controls = `<p>Change <strong>${escapeHtml(mon.ability)}</strong> to <strong>${escapeHtml(mon.hiddenAbility || "no eligible hidden ability")}</strong>.</p>`;
      else if (item.effect === "rotom") controls = `<label>Rotom form<select name="form">${[["rotom", "Base"], ["rotomheat", "Heat"], ["rotomwash", "Wash"], ["rotomfrost", "Frost"], ["rotomfan", "Fan"], ["rotommow", "Mow"]].map(([id, label]) => `<option value="${id}" ${id === mon.speciesId ? "disabled" : ""}>${label}</option>`).join("")}</select></label>`;
      else if (item.effect === "form") controls = `<p>Change ${escapeHtml(mon.name)} to the form associated with ${escapeHtml(item.name)}.</p>`;
      else if (item.effect === "tm") controls = `<fieldset class="move-replace-field"><legend>Choose a move to replace</legend><div class="move-replace-grid">${mon.moves.map((move, slot) => `<label><input type="radio" name="slot" value="${slot}" ${slot === 0 ? "checked" : ""}><span>${escapeHtml(move)}</span></label>`).join("")}</div></fieldset>`;
      const cannotLearnTm = item.effect === "tm" && !mon.learnableMoveIds?.includes(item.moveId);
      const alreadyKnowsTm = item.effect === "tm" && mon.moves.some((move) => move.toLowerCase().replace(/[^a-z0-9]+/g, "") === item.moveId);
      const unusable = (item.effect === "ability-capsule" && !mon.ordinaryAbilities.some((ability) => ability !== mon.ability)) || (item.effect === "ability-patch" && (!mon.hiddenAbility || mon.hiddenAbility === mon.ability)) || cannotLearnTm || alreadyKnowsTm;
      if (cannotLearnTm) controls = `<p class="sheet-feedback">${escapeHtml(mon.name)} cannot learn ${escapeHtml(item.name)}.</p>`;
      else if (alreadyKnowsTm) controls = `<p class="sheet-feedback">${escapeHtml(mon.name)} already knows ${escapeHtml(item.name)}.</p>`;
      return `<section class="pc-item-chooser training-config" aria-labelledby="pc-item-heading"><h3 id="pc-item-heading">Use ${escapeHtml(item.name)}</h3><p>${escapeHtml(item.detail)}</p><form data-train-form data-item-id="${item.id}">${controls}<button class="gloss-button blue pc-item-confirm" type="submit" ${unusable ? "disabled" : ""}>Confirm</button></form></section>`;
    }
    const ownedItems = shopItems.filter((item) => item.group === "Held Items" && inventory[item.id] && item.id !== mon.heldItemId);
    const heldItem = mon.heldItemId ? shopItems.find((item) => item.id === mon.heldItemId) : null;
    const heldItemControl = heldItem ? `<div class="pc-held-item"><span><small>Currently holding</small><strong>${escapeHtml(heldItem.name)}</strong></span><button class="item-action take" type="button" data-pc-unequip>Take</button></div>` : "";
    const rows = ownedItems.length ? ownedItems.map((item) => {
      const action = item.group === "Held Items" ? "Give" : "Use";
      const incompatible = item.group === "TMs" && !mon.learnableMoveIds?.includes(item.moveId);
      const holders = item.group === "Held Items" ? itemHolders(item.id, mon.id) : [];
      const available = (inventory[item.id] || 0) - holders.length;
      const detail = incompatible ? `Cannot be learned by ${escapeHtml(mon.name)}` : item.group === "Held Items" && available < 1 && holders.length ? `Held by ${holders.map((holder) => escapeHtml(holder.name)).join(", ")}` : escapeHtml(item.detail);
      return `<div class="pc-item-row${incompatible ? " incompatible" : ""}">${itemIcon(item)}<span class="item-copy"><strong>${escapeHtml(item.name)}</strong><small>${detail}</small></span><span class="item-quantity">×${inventory[item.id]}</span><button class="item-action" type="button" data-pc-item="${item.id}" ${incompatible ? "disabled" : ""}>${action}</button></div>`;
    }).join("") : `<div class="pc-item-empty"><strong>No items</strong><span>This category is empty.</span></div>`;
    return `<section class="pc-item-chooser" aria-labelledby="pc-item-heading"><h3 id="pc-item-heading">Use item on ${mon.name}</h3>${pcItemMessage ? `<p class="pc-item-feedback" role="status">${escapeHtml(pcItemMessage)}</p>` : ""}${heldItemControl}<div class="pc-item-list">${rows}</div></section>`;
  }

  function shopRows() {
    const items = shopItems.filter((item) => item.group === activeShopGroup);
    if (!items.length) return '<div class="shop-empty"><strong>No items</strong><span>Nothing is available in this category yet.</span></div>';
    const query = martSearch.trim().toLowerCase();
    const matches = (item) => !query || `${item.name} ${item.detail} ${item.description || ""}`.toLowerCase().includes(query);
    const matchCount = items.filter(matches).length;
    return items.map((item) => {
      const soldOut = item.purchaseLimit === 1 && gameState?.purchasedUnique.includes(item.id);
      const searchText = `${item.name} ${item.detail} ${item.description || ""}`.toLowerCase();
      return `<div class="shop-item" data-mart-search-text="${escapeHtml(searchText)}" ${matches(item) ? "" : "hidden"}>${itemIcon(item)}<span class="item-copy"><strong>${escapeHtml(item.name)}</strong></span><button class="price-button" type="button" data-open-purchase="${item.id}" ${balance < item.price || soldOut ? "disabled" : ""}>${soldOut ? "Bought" : `₽${item.price.toLocaleString()}`}</button></div>`;
    }).join("") + `<p class="item-search-empty" data-mart-search-empty ${matchCount ? "hidden" : ""}>No matching items.</p>`;
  }

  function maxPurchaseQuantity(item) {
    if (!item || item.price < 1) return 0;
    const affordable = Math.min(999, Math.floor(balance / item.price));
    if (item.purchaseLimit === 1) return gameState?.purchasedUnique.includes(item.id) ? 0 : Math.min(1, affordable);
    return affordable;
  }

  function martSheet() {
    const item = shopItems.find((candidate) => candidate.id === martSheetItemId);
    if (!item || !martSheetMode) return "";
    const maxQuantity = maxPurchaseQuantity(item);
    const summary = `<div class="mart-sheet-summary">${itemIcon(item)}<h2 id="mart-sheet-title">${escapeHtml(item.name)}</h2></div>`;
    const remaining = Math.max(0, balance - item.price);
    return `<div class="sheet-backdrop mart-sheet-backdrop" data-close-mart-sheet><section class="mart-sheet" role="dialog" aria-modal="true" aria-labelledby="mart-sheet-title">
      <button class="sheet-close" type="button" data-close-mart-sheet aria-label="Close purchase">×</button>${summary}
      <p class="mart-item-description">${escapeHtml(item.description || item.detail)}</p>
      <form data-purchase-form="${item.id}">
        <div class="purchase-ledger"><p><span>Money</span><span class="purchase-value">₽${balance.toLocaleString()}</span></p><p><span>Price</span><span class="purchase-value">₽${item.price.toLocaleString()}</span></p><p><span>Remaining after</span><span class="purchase-value purchase-remaining">₽${remaining.toLocaleString()}</span></p></div>
        <div class="mart-sheet-actions"><button class="gloss-button blue" type="submit" ${maxQuantity ? "" : "disabled"}>Buy</button><button class="plain-button" type="button" data-close-mart-sheet>Close</button></div>
      </form>
    </section></div>`;
  }

  function mart() {
    const activeGroupIndex = itemGroupOrder.indexOf(activeShopGroup);
    const activeTabId = `shop-tab-${activeShopGroup.toLowerCase().replaceAll(" ", "-")}`;
    return `<section class="screen">${header()}<div class="mart-stage"><div class="mart-summary"><p class="purchase-message" aria-live="polite">${purchaseMessage}</p><p class="balance">Balance: <strong>₽${balance.toLocaleString()}</strong></p></div>
      <div class="shop-segments mart-segments" data-active-index="${activeGroupIndex}" role="tablist" aria-label="Mart categories">${itemGroupOrder.map((group) => { const selected = group === activeShopGroup; return `<button id="shop-tab-${group.toLowerCase().replaceAll(" ", "-")}" type="button" role="tab" aria-selected="${selected}" data-shop-group="${group}" class="${selected ? "selected" : ""}">${itemGroupLabel(group)}</button>`; }).join("")}</div>
      <label class="move-search item-search"><span>Search items</span><input type="search" value="${escapeHtml(martSearch)}" placeholder="Search by name or effect" data-mart-search><small aria-live="polite" data-mart-search-count>${shopItems.filter((item) => item.group === activeShopGroup && (!martSearch.trim() || `${item.name} ${item.detail} ${item.description || ""}`.toLowerCase().includes(martSearch.trim().toLowerCase()))).length} matching item${shopItems.filter((item) => item.group === activeShopGroup && (!martSearch.trim() || `${item.name} ${item.detail} ${item.description || ""}`.toLowerCase().includes(martSearch.trim().toLowerCase()))).length === 1 ? "" : "s"}</small></label>
      <div class="shop-list" id="shop-items" role="tabpanel" aria-labelledby="${activeTabId}">${shopRows()}</div>${backButton()}</div>${martSheet()}</section>`;
  }

  function bagContents() {
    const ownedItems = shopItems.filter((item) => item.group === activeBagGroup && inventory[item.id]);
    const query = bagSearch.trim().toLowerCase();
    const matches = (item) => !query || `${item.name} ${item.detail} ${item.description || ""}`.toLowerCase().includes(query);
    const matchCount = ownedItems.filter(matches).length;
    return ownedItems.length ? `<div class="bag-list">${ownedItems.map((item) => {
      const action = item.group === "Held Items" ? "give" : "use";
      const searchText = `${item.name} ${item.detail} ${item.description || ""}`.toLowerCase();
      return `<div class="bag-item" data-bag-search-text="${escapeHtml(searchText)}" ${matches(item) ? "" : "hidden"}>${itemIcon(item)}<span class="item-copy"><strong>${item.name}</strong><small>${item.detail}</small></span><span class="item-quantity" aria-label="${inventory[item.id]} owned">×${inventory[item.id]}</span><button class="item-action" type="button" data-route="pc" aria-label="${action} ${item.name} from the PC">${action === "give" ? "Give" : "Use"}</button></div>`;
    }).join("")}<p class="item-search-empty" data-bag-search-empty ${matchCount ? "hidden" : ""}>No matching items.</p></div>` : `<div class="bag-empty"><h2>No items</h2><p>Items in this category will appear here.</p><button class="gloss-button blue" type="button" data-visit-mart="${activeBagGroup}">Visit mart</button></div>`;
  }

  function bag() {
    const total = shopItems.reduce((sum, item) => sum + (inventory[item.id] || 0), 0);
    const activeGroupIndex = itemGroupOrder.indexOf(activeBagGroup);
    const activeTabId = `bag-tab-${activeBagGroup.toLowerCase().replaceAll(" ", "-")}`;
    return `<section class="screen">${header()}<div class="bag-stage"><div class="bag-summary"><span>${total} item${total === 1 ? "" : "s"}</span><span>₽${balance.toLocaleString()}</span></div>
      <div class="shop-segments bag-segments" data-active-index="${activeGroupIndex}" role="tablist" aria-label="Bag categories">${itemGroupOrder.map((group) => { const selected = group === activeBagGroup; return `<button id="bag-tab-${group.toLowerCase().replaceAll(" ", "-")}" type="button" role="tab" aria-selected="${selected}" data-bag-group="${group}" class="${selected ? "selected" : ""}">${itemGroupLabel(group)}</button>`; }).join("")}</div>
      <label class="move-search item-search"><span>Search items</span><input type="search" value="${escapeHtml(bagSearch)}" placeholder="Search by name or effect" data-bag-search><small aria-live="polite" data-bag-search-count>${shopItems.filter((item) => item.group === activeBagGroup && inventory[item.id] && (!bagSearch.trim() || `${item.name} ${item.detail} ${item.description || ""}`.toLowerCase().includes(bagSearch.trim().toLowerCase()))).length} matching item${shopItems.filter((item) => item.group === activeBagGroup && inventory[item.id] && (!bagSearch.trim() || `${item.name} ${item.detail} ${item.description || ""}`.toLowerCase().includes(bagSearch.trim().toLowerCase()))).length === 1 ? "" : "s"}</small></label>
      <div class="bag-contents" role="tabpanel" aria-labelledby="${activeTabId}">${bagContents()}</div>${backButton()}</div></section>`;
  }

  function leaderboardResultOverlay() {
    if (!leaderboardResultId) return "";
    if (leaderboardResult) return battleResultOverlay(leaderboardResult, { leaderboard: true, username: leaderboardResultUsername });
    const message = leaderboardResultLoading ? "Loading battle result…" : leaderboardResultError || "Battle result unavailable.";
    return `<div class="result-backdrop" data-close-leaderboard-result><section class="result-modal result-loading" role="dialog" aria-modal="true" aria-labelledby="result-title"><button class="result-close" type="button" aria-label="Close result" data-close-leaderboard-result>×</button><header><span>leaderboard battle result</span><h2 id="result-title">${leaderboardResultLoading ? "Loading…" : "Unavailable"}</h2><p>${escapeHtml(message)}</p></header></section></div>`;
  }

  function leaderboardScreen() {
    const entries = leaderboardData?.entries || [];
    const trophyNames = ["", "gold", "silver", "bronze"];
    const content = leaderboardLoading
      ? '<div class="leaderboard-empty"><strong>Loading leaderboard…</strong></div>'
      : leaderboardError
        ? `<div class="leaderboard-empty"><strong>Could not load leaderboard</strong><span>${escapeHtml(leaderboardError)}</span></div>`
        : entries.length
          ? `<ol class="leaderboard-list">${entries.map((entry) => {
            const trophy = trophyNames[entry.rank];
            const rank = trophy ? `<img class="leaderboard-trophy" src="assets/leaderboard/trophy-${trophy}.png" alt="">` : entry.rank;
            const teamCards = entry.team.map((pokemon, index) => {
              const bst = pokemon.bst ?? "-";
              return `<button class="leaderboard-mon" type="button" data-leaderboard-mon="${index}" aria-label="Inspect ${escapeHtml(pokemon.name)}, BST ${bst}" ${pokemon.baseStats ? "" : "disabled"}>
                <img class="sprite" src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt="">
                <span class="leaderboard-bst">${bst}</span>
              </button>`;
            }).join("");
            const totalCard = `<button class="leaderboard-mon leaderboard-total" type="button" aria-label="View ${escapeHtml(entry.username)}’s battle result, total BST ${entry.teamBst ?? "unavailable"}">
              <strong>TOTAL</strong><span class="leaderboard-bst">${entry.teamBst?.toLocaleString() ?? "-"}</span>
            </button>`;
            return `<li><div class="leaderboard-row${entry.won ? "" : " leaderboard-loss"}${entry.isCurrentPlayer ? " leaderboard-current" : ""}" data-leaderboard-result="${escapeHtml(entry.battleId)}"${entry.isCurrentPlayer ? ' aria-current="true"' : ""}><span class="leaderboard-rank" aria-label="Rank ${entry.rank}">${rank}</span><span class="leaderboard-entry"><span class="leaderboard-player-line"><strong class="leaderboard-player-name"><span>${escapeHtml(entry.username)}</span><small class="leaderboard-outcome">${entry.won ? "WIN" : "LOSS"}</small></strong><strong class="streak-count">${escapeHtml(entry.streakLabel || `${entry.streak}-day streak`)}</strong></span><span class="leaderboard-roster"><span class="leaderboard-avatar" aria-hidden="true">${avatarContent(entry)}</span><span class="leaderboard-team" aria-label="${entry.survivors} surviving Pokémon and ${entry.fainted} fainted Pokémon">${teamCards}${totalCard}</span></span></span></div></li>`;
          }).join("")}</ol>`
          : '<div class="leaderboard-empty"><strong>No results yet</strong><span>Today’s first completed battle will appear here.</span></div>';
    return `<section class="screen">${header()}<div class="leaderboard-stage"><h2>Leaderboard</h2><div class="leaderboard-content">${content}</div>${backButton()}</div>${leaderboardResultOverlay()}</section>`;
  }

  function settingsScreen() {
    const adminActions = currentUser?.isAdmin
      ? `<section class="more-developer" aria-labelledby="developer-actions-title"><h3 id="developer-actions-title">Developer</h3><div class="more-actions"><button class="gloss-button gold" type="button" data-route="config">Scheduler</button><button class="gloss-button slate" type="button" data-reset-daily-battle ${battleResetBusy || wipeMeBusy || !gameState?.dailyBattleAttempted ? "disabled" : ""}>${battleResetBusy ? "Resetting…" : "Battle reset"}</button>${todayState.board ? "" : `<button class="gloss-button crystal" type="button" data-wipe-me ${wipeMeBusy || battleResetBusy ? "disabled" : ""}>${wipeMeBusy ? "Resetting…" : "Reset day"}</button>`}</div><small class="more-status" role="status" aria-live="polite">${escapeHtml(wipeMeMessage || battleResetMessage)}</small></section>`
      : "";
    return `<section class="screen">${header()}<div class="simple-stage more-stage${currentUser?.isAdmin ? " has-developer-actions" : ""}"><div class="more-content"><h2>More</h2><div class="more-actions"><button class="gloss-button red" type="button" data-open-more-card="how-to-play">How to play</button>${todayState.board ? "" : '<button class="gloss-button yellow" type="button" data-open-more-card="nuzlocke">What a Nuzlocke is</button>'}<button class="gloss-button green" type="button" data-open-more-card="schedule">Schedule</button><button class="gloss-button blue" type="button" data-open-more-card="affiliation">Affiliation</button><button class="gloss-button discord" type="button" data-open-more-card="discord">Discord</button>${todayState.classic ? '<button class="gloss-button slate" type="button" data-open-more-card="settings">Settings</button>' : ""}</div>${adminActions}</div>${backButton()}</div>${moreCard()}</section>`;
  }

  function moreCard() {
    if (!moreCardOpen) return "";
    const cards = {
      "how-to-play": {
        title: "How to play",
        content: `<ol class="more-card-steps"><li><strong>Claim encounters.</strong> Everyone receives the same twelve daily trios; choose one Pokémon from each.</li><li><strong>Build a team.</strong> Choose up to six Pokémon, then adjust their moves, abilities, and held items with the daily ₽50,000 budget.</li><li><strong>Challenge the daily trainer.</strong> Pick your lead and play out the simulated battle.</li><li><strong>Compare solutions.</strong> The leaderboard unlocks after your battle is complete, so nobody can scout another player’s answer first.</li><li><strong>Return tomorrow.</strong> Boxes, items, and money reset at midnight Eastern for a new shared puzzle.</li></ol>`,
      },
      nuzlocke: {
        title: "What a Nuzlocke is",
        content: `<p>A <a href="https://bulbapedia.bulbagarden.net/wiki/Nuzlocke_Challenge" target="_blank" rel="noopener noreferrer">Nuzlocke</a> is a fan-created way to make Pokémon more challenging through limited encounters and meaningful fainting.</p><p>Everyone chooses from the same limited encounters and gets one battle attempt. Wins with lower starting-team BST rank higher, with fewer faints breaking BST ties.</p>`,
      },
      schedule: {
        title: "Battle schedule",
        content: `<dl class="battle-schedule"><div><dt>Sunday</dt><dd>Theme teams</dd></div><div><dt>Monday</dt><dd>Gym leaders</dd></div><div><dt>Tuesday</dt><dd>Regular trainers</dd></div><div><dt>Wednesday</dt><dd>Rival battles</dd></div><div><dt>Thursday</dt><dd>Ace trainers</dd></div><div><dt>Friday</dt><dd>Elite 4</dd></div><div><dt>Saturday</dt><dd>Champions</dd></div></dl><p class="schedule-note">On holidays, a special holiday-themed trainer may appear instead of the regularly scheduled opponent.</p><p class="schedule-reset">Battles, boxes, encounters, items, and preparation budgets reset daily at 12:00 AM Eastern Time.</p>`,
      },
      affiliation: {
        title: "Affiliation",
        content: `${todayState.board
          ? "<p><strong>Nuzzle is an unofficial, fan-made daily Pokémon puzzle and battle simulator.</strong></p>"
          : '<p><strong>Nuzzle is an unofficial, fan-made daily <a href="https://bulbapedia.bulbagarden.net/wiki/Nuzlocke_Challenge" target="_blank" rel="noopener noreferrer">Nuzlocke</a> battle simulator.</strong></p><p>It turns the fan-created, self-imposed rules of a Nuzlocke into a daily puzzle, similar in spirit to Wordle or Pokédoku but built around a simulated battle.</p>'
        }<p>Battles use the open-source <a href="https://github.com/smogon/pokemon-showdown" target="_blank" rel="noopener noreferrer">Pokémon Showdown</a> engine. Sprites are used for identification and readability in place of a text-only display.</p><p>Nuzzle is not affiliated with or endorsed by Nintendo, Creatures Inc., GAME FREAK inc., The Pokémon Company, Smogon, or Pokémon Showdown. Pokémon, Pokémon character names, and sprites are © Nintendo, Creatures Inc., and GAME FREAK inc.</p>`,
      },
      discord: {
        title: "Discord",
        content: `<p><strong>Join the <a href="https://discord.gg/nwWpFZHv7c" target="_blank" rel="noopener noreferrer">discord</a>!</strong></p><p>Share your runs, report bugs, follow game updates, and hang out with the Nuzzle community.</p>`,
      },
      settings: {
        title: "Settings",
        content: `<section class="battle-settings" aria-labelledby="battle-settings-title"><h3 id="battle-settings-title">Battle</h3>
        ${[["move", "Move Confirmations"], ["switch", "Switch Confirmations"]].map(([type, label]) =>
          `<label class="battle-setting"><span>${label}</span><input type="checkbox" role="switch" data-confirmation-setting="${type}" ${battleConfirmations[type] ? "checked" : ""}><span class="battle-setting-track" aria-hidden="true"></span></label>`).join("")}</section>`,
      },
    };
    if (todayState.board) {
      cards["how-to-play"].content = `<ol class="more-card-steps"><li>Tap a tile on today's board to find matching Pokémon.</li><li>Build a team of six. Each Pokémon fills one tile in a row, column, or diagonal. The builder and battle preview show which lines your team covers.</li><li>Pick a lead and beat the daily trainer to complete every line your team covers.</li><li>After your battle, check today's leaderboard to see other players' lines and win streaks.</li></ol>`;
      cards.schedule.content = "<p>A new board and trainer arrive every day at midnight Eastern time.</p>";
    }
    if (todayState.classic) {
      cards["how-to-play"].content = `<ol class="more-card-steps"><li>Finish your daily encounters.</li><li>Build a team of six, or bring every Pokémon you have if fewer than six remain.</li><li>Beat the daily trainer to extend your streak. A missed day ends your streak, and a loss also wipes your run.</li></ol>`;
      cards.nuzlocke.content = `<p>A <a href="https://bulbapedia.bulbagarden.net/wiki/Nuzlocke_Challenge" target="_blank" rel="noopener noreferrer"><strong>Nuzlocke</strong></a> is a fan-created way to make Pokémon more challenging through limited encounters and perma-death on a faint.</p><p>In Nuzzle, everyone gets daily encounters and one attempt against a daily trainer battle. Beware because Pokémon that faint will be lost forever! Winning continues your run streak. Losses cause a wipe - but you can always try again tomorrow!</p><p>The leaderboard ranks by win/loss and streak length.</p>`;
      cards.schedule.content = `<dl class="battle-schedule"><div><dt>Monday</dt><dd>Regular trainers and team grunts</dd></div><div><dt>Tuesday</dt><dd>Gym leaders</dd></div><div><dt>Wednesday</dt><dd>Ace trainers, team admins/bosses</dd></div><div><dt>Thursday</dt><dd>Rival battles</dd></div><div><dt>Friday</dt><dd>Elite 4 members</dd></div><div><dt>Saturday</dt><dd>Champions</dd></div><div><dt>Sunday</dt><dd>Theme teams</dd></div></dl>`;
    }
    const card = cards[moreCardOpen];
    if (!card) return "";
    return `<div class="auth-backdrop more-card-backdrop" data-close-more-card><section class="auth-card more-card more-card-${moreCardOpen}" role="dialog" aria-modal="true" aria-labelledby="more-card-title"><button class="auth-close" type="button" aria-label="Close ${card.title}" data-close-more-card>×</button><h2 id="more-card-title">${card.title}</h2><div class="more-card-content">${card.content}</div><button class="gloss-button purple more-card-back" type="button" data-close-more-card>Back</button></section></div>`;
  }

  async function resetDailyBattle() {
    if (!currentUser?.isAdmin || battleResetBusy || !gameState?.dailyBattleAttempted) return;
    battleResetBusy = true;
    battleResetMessage = "";
    wipeMeMessage = "";
    render();
    try {
      await apiRequest("/api/admin/battle/reset", { method: "POST" });
      gameState.dailyBattleAttempted = false;
      gameState.dailyBattleId = null;
      gameState.dailyBattleEnded = false;
      battleState = null;
      resultOverlayOpen = false;
      localStorage.removeItem("nuzzleBattleId");
      battleResetMessage = "Today's battle is ready to play again.";
    } catch (error) {
      battleResetMessage = error.message;
    } finally {
      battleResetBusy = false;
      render();
    }
  }

  async function wipeMe() {
    if (!currentUser?.isAdmin || wipeMeBusy || battleResetBusy) return;
    if (!confirm("Reset today's personal choices and battle while keeping the same shared encounters?")) return;
    wipeMeBusy = true;
    wipeMeMessage = "";
    battleResetMessage = "";
    render();
    try {
      applyGameState(await apiRequest("/api/admin/wipe-me", { method: "POST" }));
      battleState = null;
      resultOverlayOpen = false;
      selectedPcId = null;
      encountersRevealedThisVisit = new Set();
      encounterListScrollTop = 0;
      localStorage.removeItem("nuzzleBattleId");
      wipeMeMessage = `Today reset. The same ${encounters.length} shared encounters are ready.`;
    } catch (error) {
      wipeMeMessage = error.message;
    } finally {
      wipeMeBusy = false;
      render();
    }
  }

  function formatGameDate(date, pad = false) {
    const [year, month, day] = String(date || "").split("-");
    return pad ? `${month}/${day}/${year}` : `${Number(month)}/${Number(day)}/${year}`;
  }

  function trainerSpriteChoices(sprites, query = "", selectedId = trainerDraft.spriteId) {
    const search = String(query).trim().toLowerCase();
    const matches = search
      ? sprites.filter((trainer) => trainer.id.includes(search) || trainer.name.toLowerCase().includes(search))
      : sprites;
    return matches.length
      ? matches.map((trainer) => {
        const selected = trainer.id === selectedId;
        return `<button class="avatar-choice trainer-sprite-choice${selected ? " selected" : ""}" type="button" data-trainer-sprite-option="${trainer.id}" aria-label="${escapeHtml(trainer.name)}" aria-pressed="${selected}" title="${escapeHtml(trainer.name)}"><img class="sprite" src="${trainerSprite(trainer.id)}" alt="" loading="lazy"></button>`;
      }).join("")
      : '<p class="trainer-sprite-empty">No matching trainer sprites.</p>';
  }

  function trainerForm(sprites) {
    if (!trainerFormOpen) return "";
    const title = trainerEditingId ? "Edit trainer" : "Add trainer";
    const selected = sprites.find(({ id }) => id === trainerDraft.spriteId);
    return `<dialog class="scheduler-dialog" data-trainer-dialog aria-labelledby="trainer-form-title"><form class="trainer-form" data-trainer-form>
      <div class="trainer-form-head"><h2 id="trainer-form-title">${title}</h2><button type="button" data-close-trainer-dialog aria-label="Close">&times;</button></div>
      <button type="button" class="trainer-sprite-trigger" data-open-trainer-picker aria-label="Choose trainer sprite, current sprite ${escapeHtml(selected?.name || "Unknown Trainer")}"><img class="sprite" src="${trainerSprite(trainerDraft.spriteId)}" alt=""></button>
      <label>Trainer name<input name="name" maxlength="40" required value="${escapeHtml(trainerDraft.name)}"></label>
      <button class="gloss-button slate" type="button" data-open-team-import>Import team</button>
      ${trainerDraft.teamText.trim() ? '<p class="config-help">Team imported</p>' : ""}
      ${configError ? `<p class="battle-error" role="alert">${escapeHtml(configError)}</p>` : ""}
      <button class="gloss-button blue" type="submit" ${configBusy || !selected || !trainerDraft.teamText.trim() ? "disabled" : ""}>${trainerEditingId ? "Save trainer" : "Add to queue"}</button>
    </form></dialog>
    <dialog class="scheduler-dialog" data-trainer-picker aria-labelledby="trainer-picker-title"><div class="trainer-form">
      <div class="trainer-form-head"><h2 id="trainer-picker-title">Choose trainer sprite</h2><button type="button" data-close-trainer-dialog aria-label="Close">&times;</button></div>
      <label class="avatar-search trainer-sprite-search"><span>Find a trainer</span><input type="search" autocomplete="off" data-trainer-sprite-search></label>
      <div class="avatar-grid trainer-sprite-grid" data-trainer-sprite-grid>${trainerSpriteChoices(sprites)}</div>
    </div></dialog>
    <dialog class="scheduler-dialog" data-team-import aria-labelledby="team-import-title"><form class="trainer-form" data-team-import-form>
      <div class="trainer-form-head"><h2 id="team-import-title">Import team</h2><button type="button" data-close-trainer-dialog aria-label="Close">&times;</button></div>
      <label>Showdown team<textarea name="teamText" rows="10" required>${escapeHtml(trainerDraft.teamText)}</textarea></label>
      <button class="gloss-button blue" type="submit">Use team</button>
    </form></dialog>`;
  }

  function configScreen() {
    if (!currentUser?.isAdmin) return settingsScreen();
    const current = adminConfig?.current;
    const queue = adminConfig?.queue || [];
    const sprites = adminConfig?.sprites || [];
    const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });
    const scheduledDate = (date) => `${weekday.format(new Date(`${date}T00:00:00Z`))}, ${formatGameDate(date)}`;
    const currentCard = current ? `<section class="config-current"><span>live now - Nuzzle #${current.number}</span><strong>${escapeHtml(current.trainer.name)}</strong><small>${formatGameDate(current.date)}</small><div>${current.trainer.pokemon.map((pokemon) => `<img class="sprite" src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt="${escapeHtml(pokemon.name)}">`).join("")}</div></section>` : "";
    const rows = queue.map((trainer, index) => `<article class="trainer-queue-row" data-trainer-row="${trainer.id}">
      <div class="trainer-order-controls"><button type="button" aria-label="Move ${escapeHtml(trainer.name)} up" data-move-trainer="${trainer.id}" data-direction="up" ${index === 0 ? "disabled" : ""}>&uarr;</button><button type="button" aria-label="Move ${escapeHtml(trainer.name)} down" data-move-trainer="${trainer.id}" data-direction="down" ${index === queue.length - 1 ? "disabled" : ""}>&darr;</button></div>
      <button class="trainer-queue-edit" type="button" data-edit-trainer="${trainer.id}" aria-label="Edit ${escapeHtml(trainer.name)}"><span class="trainer-queue-copy"><span>${scheduledDate(trainer.scheduledDate)} - NUZZLE #${current ? current.number + index + 1 : index + 1}</span><strong>${escapeHtml(trainer.name)}</strong><span class="trainer-queue-team">${trainer.pokemon.map((pokemon) => `<img class="sprite" src="${sprite(pokemon.id, false, pokemon.spriteId, pokemon.shiny)}" alt="${escapeHtml(pokemon.name)}">`).join("")}</span></span><img class="sprite trainer-queue-avatar" src="${trainerSprite(trainer.spriteId)}" alt=""></button>
      <button class="trainer-remove" type="button" aria-label="Remove ${escapeHtml(trainer.name)}" data-remove-trainer="${trainer.id}">&times;</button>
    </article>`).join("");
    return `<section class="screen config-screen">${header()}<div class="config-stage"><div class="config-heading"><h2>Scheduler</h2></div>
      ${currentCard}${configError && !trainerFormOpen ? `<p class="battle-error" role="alert">${escapeHtml(configError)}</p>` : ""}
      <div class="trainer-queue" data-trainer-queue>${configBusy && !adminConfig ? '<p class="config-empty">Loading queue&hellip;</p>' : rows || '<p class="config-empty">No trainers queued. Brock will be used as the fallback.</p>'}</div>
      <div class="config-actions"><button class="gloss-button green" type="button" data-open-trainer-form>New team</button><button class="gloss-button blue" type="button" data-open-more-card="schedule">Schedule</button>${backButton("settings")}</div>
      ${trainerForm(sprites)}</div>${moreCard()}</section>`;
  }

  async function submitTrainer() {
    if (configBusy) return;
    configBusy = true;
    configError = "";
    render();
    try {
      const url = trainerEditingId ? `/api/admin/trainers/${trainerEditingId}` : "/api/admin/trainers";
      adminConfig = await apiRequest(url, { method: trainerEditingId ? "PUT" : "POST", body: JSON.stringify(trainerDraft) });
      if (!trainerEditingId) clearTrainerDraft();
      trainerFormOpen = false;
      trainerEditingId = null;
    } catch (error) {
      configError = error.message;
    } finally {
      configBusy = false;
      render();
    }
  }

  async function removeTrainer(id) {
    if (configBusy) return;
    configBusy = true;
    try {
      adminConfig = await apiRequest(`/api/admin/trainers/${id}`, { method: "DELETE" });
      configError = "";
    } catch (error) {
      configError = error.message;
    } finally {
      configBusy = false;
      render();
    }
  }

  async function persistTrainerOrder(ids) {
    if (configBusy) return;
    configBusy = true;
    try {
      adminConfig = await apiRequest("/api/admin/trainers/order", { method: "PUT", body: JSON.stringify({ ids }) });
      configError = "";
    } catch (error) {
      configError = error.message;
      await loadAdminConfig();
      return;
    } finally {
      configBusy = false;
      render();
    }
  }

  function render(options) {
    if (route !== "battle" && battleAnimating) {
      battleAnimationRun++;
      pendingBattleAnimation = null;
      battleAnimating = false;
      battleLogThrough = null;
      animatingBattleControls = null;
      if (battleState?.ended) resultOverlayOpen = true;
    }
    const liveArena = route === "battle" && (options?.keepBattleArena || (battleAnimating && !pendingBattleAnimation))
      ? app.querySelector(".battle-arena")
      : null;
    const pcBox = route === "pc" && app.querySelector(".classic-pc-stage .pc-box");
    if (pcBox) pcBoxScrollTop = pcBox.scrollTop;
    const trainerQueue = route === "config" && app.querySelector("[data-trainer-queue]");
    if (trainerQueue) trainerQueueScrollTop = trainerQueue.scrollTop;
    if (route === "encounters") {
      const encounterList = document.querySelector(".encounter-list");
      if (Number.isFinite(options?.encounterScrollTop)) encounterListScrollTop = options.encounterScrollTop;
      else if (encounterList) encounterListScrollTop = encounterList.scrollTop;
    }
    if (route === "mart") {
      const shopList = document.querySelector(".shop-list");
      if (shopList) martListScrollTop = shopList.scrollTop;
    }
    if (route === "leaderboard" && !leaderboardResultId && !leaderboardScrollCaptureLocked) {
      const leaderboardContent = document.querySelector(".leaderboard-content");
      if (leaderboardContent) leaderboardScrollTop = leaderboardContent.scrollTop;
    }
    const currentLog = document.querySelector("[data-battle-log]");
    if (currentLog) {
      battleLogScrollTop = currentLog.scrollTop;
      battleLogFollow = currentLog.scrollHeight - currentLog.scrollTop - currentLog.clientHeight < 24;
      if (battleLogFollow) battleLogHasNew = false;
    }
    hideTooltip();
    const screens = { home, lead, battle, pc, bag, encounters: () => encountersScreen(!app.querySelector(".encounter-stage")), mart, builder: boardBuilder, leaderboard: todayState.classic || todayState.board ? boardLeaderboard : leaderboardScreen, settings: settingsScreen, config: configScreen };
    const achievementProgress = achievementData?.userId === currentUser?.id ? achievementData?.progress : null;
    const sampleCharms = previewAchievements && /^\d+$/.test(previewShinyCatchCount ?? "");
    if (todayState.classic) {
      screens.achievements = () => achievementsPreview({
        header: header(), back: backButton(), itemSprite: achievementItemSprite,
        badgeSample: previewAchievements ? previewBadgeSample : null,
        shinyCatches: sampleCharms ? Number(previewShinyCatchCount) : (gameState?.shinyCatches ?? 0),
        progress: achievementProgress, sample: previewAchievements, error: achievementError,
      });
    }
    app.innerHTML = `${screens[route] ? screens[route]() : simpleScreen(route)}${welcomeCard()}`;
    if (liveArena) app.querySelector(".battle-arena")?.replaceWith(liveArena);
    bind();
    const classicRanking = app.querySelector("[data-classic-ranking]");
    if (classicRanking) bindClassicRanking(classicRanking);
    if (route === "achievements") bindAchievementsPreview(app, {
      progress: achievementProgress, sample: previewAchievements, monTip, pokemonMetLabel, pokemonDisplayName, formatGameDate, escapeHtml, itemSprite: achievementItemSprite,
      shinyCharmEarners: sampleCharms ? sampleShinyCharmEarners : gameState?.shinyCharmEarners,
    });
    if (todayState.board) bindBoard();
    if (pendingBattleAnimation && route === "battle") requestAnimationFrame(playPendingBattleAnimation);
    leaderboardScrollCaptureLocked = false;
    updateCountdown();
  }

  async function loadAchievements() {
    const userId = currentUser?.id;
    achievementError = false;
    try {
      const progress = await apiRequest("/api/achievements");
      if (userId === currentUser?.id) achievementData = { userId, progress };
    } catch {
      if (userId === currentUser?.id) achievementError = true;
    }
    if (route === "achievements" && userId === currentUser?.id) render();
  }

  function pokemonDisplayName(speciesName, nickname) {
    return nickname ? `${nickname} (${speciesName})` : speciesName;
  }

  function pokemonMetLabel({ metLocation, metRegion, metChance, metBaseChance }) {
    const chance = Number.isFinite(metChance) ? metChance : metBaseChance;
    const odds = Number.isFinite(chance) ? `${Number(chance.toFixed(2))}% odds` : "";
    const details = [metRegion, odds].filter(Boolean);
    return `${metLocation || "Unknown"}${details.length ? ` (${details.join(", ")})` : ""}`;
  }

  function monTip(mon) {
    if (!mon?.baseStats) return "";
    const currentHp = Number.isFinite(mon.hp) && mon.maxHp > 0
      ? `<div class="tip-row">HP: ${(100 * mon.hp / mon.maxHp).toFixed(1)}% (${mon.hp}/${mon.maxHp})</div>`
      : "";
    const detailed = todayState.board || todayState.classic;
    const types = detailed ? mon.types.map(showdownTypeIcon).join("")
      : mon.types.map((type) => `<i class="type-chip ${toId(type)}">${escapeHtml(type)}</i>`).join("");
    const stats = trainingStats.map(([key, label]) => `${label} ${mon.baseStats[key]}`).join(" / ");
    const moveList = detailed
      ? `<strong>Moves</strong><ul class="tip-moves">${mon.moves.map((move) => `<li>${escapeHtml(move)}</li>`).join("")}</ul>`
      : mon.moves.map((move) => `• ${escapeHtml(move)}`).join("<br>");
    const weaknesses = mon.matchups?.weakTo;
    const weaknessRows = [2, 4].map((multiplier) => {
      const types = weaknesses?.filter((weakness) => typeof weakness === "string" ? multiplier === 2 : weakness.multiplier === multiplier)
        .map((weakness) => showdownTypeIcon(typeof weakness === "string" ? weakness : weakness.type)).join("");
      return types ? `<div class="tip-weakness"><b>${multiplier}x</b><span>${types}</span></div>` : "";
    }).join("");
    const matchups = weaknesses ? `<div class="tip-row tip-matchup"><strong>Weak to</strong>${weaknessRows || "<span>None</span>"}</div>` : "";
    return `<div class="tip-head">${escapeHtml(pokemonDisplayName(mon.name, mon.customNickname))}<span class="tip-types">${types}</span></div>
      ${currentHp}
      <div class="tip-row">Ability: ${escapeHtml(mon.ability)} / Item: ${escapeHtml(mon.item)}${mon.metLocation ? ` / Met: ${escapeHtml(pokemonMetLabel(mon))}` : ""}</div>
      <div class="tip-row">${stats}</div><div class="tip-row">${moveList}</div>${matchups}`;
  }


  const boundBattlerTips = new WeakSet();

  function bindBattlerTip(image, side) {
    if (boundBattlerTips.has(image)) return;
    boundBattlerTips.add(image);
    addInfoInteractions(image, () => battleAnimating ? "" : monTip(battleState?.[side].active), true);
  }

  function moveTip(id) {
    const move = moves[id];
    return `<div class="tip-head">${move.name}<span class="tip-types"><i class="type-chip ${move.type.toLowerCase()}">${move.type}</i></span></div><div class="tip-row">Base power: <strong>${move.power}</strong><br>Accuracy: <strong>${move.accuracy}</strong></div><div class="tip-row">${move.description}</div><div class="tip-row">△ <strong>${move.effectiveness}</strong></div>`;
  }

  function battleMoveTip(slot) {
    const move = battleState?.moves.find((candidate) => candidate.slot === Number(slot));
    if (!move) return "";
    const power = move.power ?? "-";
    const accuracy = move.accuracy == null ? "-" : `${move.accuracy}%`;
    return `<div class="tip-head">${escapeHtml(move.name)}<span class="tip-types"><i class="type-chip ${move.type.toLowerCase()}">${escapeHtml(move.type)}</i></span></div><div class="tip-row">Base power: <strong>${power}</strong><br>Accuracy: <strong>${accuracy}</strong></div><div class="tip-row">${escapeHtml(move.description)}</div>`;
  }

  function alignOpponentSprite() {
    const arena = document.querySelector(".battle-arena");
    const slot = arena?.querySelector(".battler-slot.enemy");
    const image = slot?.querySelector(".active-sprite");
    if (!arena || !slot || !image) return;
    if (!image.complete || !image.naturalWidth) {
      image.addEventListener("load", alignOpponentSprite, { once: true });
      return;
    }
    const arenaRect = arena.getBoundingClientRect();
    const stageScale = arenaRect.width / 640;
    const calibration = battleSpriteCalibration.opponent;
    const renderedWidth = image.naturalWidth * stageScale * calibration.scale;
    const renderedHeight = image.naturalHeight * stageScale * calibration.scale;
    const anchorX = (430 + calibration.x) * stageScale;
    const anchorY = (135 + calibration.y) * stageScale;
    image.style.setProperty("--foe-sprite-size", `${renderedWidth}px`);
    image.style.setProperty("--foe-sprite-left", `${anchorX - renderedWidth / 2}px`);
    image.style.setProperty("--foe-sprite-top", `${anchorY - renderedHeight / 2}px`);
    slot.style.setProperty("--sprite-anchor-x", `${anchorX}px`);
    slot.style.setProperty("--sprite-anchor-y", `${anchorY}px`);
    slot.classList.add("is-aligned");
  }

  function alignPlayerSprite() {
    const arena = document.querySelector(".battle-arena");
    const slot = arena?.querySelector(".battler-slot.player");
    const image = slot?.querySelector(".active-sprite");
    if (!arena || !slot || !image) return;
    if (!image.complete || !image.naturalWidth) {
      image.addEventListener("load", alignPlayerSprite, { once: true });
      return;
    }
    const arenaRect = arena.getBoundingClientRect();
    const marker = "/assets/showdown/";
    const pathname = decodeURIComponent(new URL(image.currentSrc || image.src, location.href).pathname);
    const key = pathname.includes(marker) ? pathname.split(marker)[1] : "";
    const [visibleX, visibleY, visibleWidth, visibleHeight, canvasWidth, canvasHeight] = spriteBounds[key]
      || [0, 0, image.naturalWidth, image.naturalHeight, image.naturalWidth, image.naturalHeight];
    const stageScale = arenaRect.width / 640;
    const calibration = battleSpriteCalibration.player;
    const spriteScale = stageScale * 2 * calibration.scale;
    const renderedWidth = canvasWidth * spriteScale;
    const renderedHeight = canvasHeight * spriteScale;
    const anchorX = (210 + calibration.x) * stageScale;
    const anchorY = (245 + calibration.y) * stageScale;
    const left = anchorX - renderedWidth / 2;
    const top = anchorY - renderedHeight / 2;
    image.style.setProperty("--player-sprite-left", `${left}px`);
    image.style.setProperty("--player-sprite-top", `${top}px`);
    image.style.setProperty("--player-sprite-width", `${renderedWidth}px`);
    image.style.setProperty("--player-sprite-height", `${renderedHeight}px`);
    image.dataset.visibleLeft = String(left + visibleX * spriteScale);
    image.dataset.visibleRight = String(left + (visibleX + visibleWidth) * spriteScale);
    image.dataset.visibleTop = String(top + visibleY * spriteScale);
    image.dataset.visibleBottom = String(top + (visibleY + visibleHeight) * spriteScale);
    slot.style.setProperty("--sprite-anchor-x", `${anchorX}px`);
    slot.style.setProperty("--sprite-anchor-y", `${anchorY}px`);
    slot.classList.add("is-aligned");
  }

  function alignBattleSprites() {
    alignOpponentSprite();
    alignPlayerSprite();
  }

  const battleAnimationDelay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

  function animateBattleElement(element, keyframes, options) {
    if (!element) return Promise.resolve();
    const animation = element.animate(keyframes, { easing: "cubic-bezier(.2,.75,.25,1)", fill: "none", ...options });
    return animation.finished.catch(() => {});
  }

  function battleSpriteFor(side, name = "") {
    const image = document.querySelector(`.battler-slot.${side === "player" ? "player" : "enemy"} .active-sprite`);
    if (!image || (name && ![image.alt, image.dataset.battleNickname].some((label) => toId(label) === toId(name)))) return null;
    return image;
  }

  function updateBattleHudPercent(side, percent) {
    const hudSide = side === "player" ? "player" : "enemy";
    const bar = document.querySelector(`.battle-hud.${hudSide} .hp-bar`);
    if (!bar) return;
    bar.className = `hp-bar ${healthTone(percent)}`;
    const fill = bar.querySelector("i");
    if (fill) fill.style.width = `${percent}%`;
    const label = bar.parentElement.querySelector(".battle-hud-detail small");
    if (label) label.textContent = `${percent}%`;
  }

  async function setBattleSideVisual(side, pokemon) {
    if (!pokemon) return null;
    const arena = document.querySelector(".battle-arena");
    if (!arena) return null;
    const hudSide = side === "player" ? "player" : "enemy";
    let slot = arena.querySelector(`.battler-slot.${hudSide}`);
    if (!slot) {
      slot = document.createElement("div");
      slot.className = `battler-slot ${hudSide}`;
      arena.append(slot);
    }
    slot.classList.remove("is-aligned");
    slot.classList.toggle("has-substitute", Boolean(pokemon.substitute));
    if (!pokemon.substitute) arena.querySelector(`[data-battle-substitute="${side}"]`)?.remove();
    slot.dataset.pokemon = pokemon.id;
    const image = document.createElement("img");
    image.className = battleSpriteClasses(pokemon);
    image.dataset.battlerTip = side;
    image.dataset.battleNickname = pokemon.startingName || pokemon.name;
    image.tabIndex = 0;
    bindBattlerTip(image, side);
    image.src = battleSpriteSource(pokemon, side);
    image.alt = pokemon.name;
    slot.replaceChildren(image);
    let hud = arena.querySelector(`.battle-hud.${hudSide}`);
    if (!hud) {
      hud = document.createElement("section");
      hud.className = `battle-hud ${hudSide}`;
      arena.append(hud);
    }
    hud.setAttribute("aria-label", `${side === "player" ? "Your" : "Opponent"} ${pokemon.name}`);
    hud.innerHTML = `<div class="battle-hud-title"><strong>${escapeHtml(pokemon.name)}</strong><span>Lv. ${pokemon.level}</span></div><div class="hp-bar ${healthTone(pokemon.percent)}"><i style="width:${pokemon.percent}%"></i></div><div class="battle-hud-detail"><span>HP</span><small>${pokemon.percent}%</small>${pokemon.status ? `<b>${escapeHtml(pokemon.status.toUpperCase())}</b>` : ""}</div>`;
    if (!image.complete || !image.naturalWidth) await new Promise((resolve) => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener("error", resolve, { once: true });
    });
    if (side === "player") alignPlayerSprite();
    else alignOpponentSprite();
    return battleSpriteFor(side, pokemon.name);
  }

  async function syncBattleSideToState(side, pokemon) {
    if (!pokemon) return;
    let image = battleSpriteFor(side, pokemon.name);
    if (!image) image = await setBattleSideVisual(side, pokemon);
    updateBattleHudPercent(side, pokemon.percent);
    const detail = document.querySelector(`.battle-hud.${side === "player" ? "player" : "enemy"} .battle-hud-detail`);
    let badge = detail?.querySelector("b");
    if (pokemon.status) {
      if (detail && !badge) {
        badge = document.createElement("b");
        detail.append(badge);
      }
      if (badge) badge.textContent = pokemon.status.toUpperCase();
    } else {
      badge?.remove();
    }
    if (image) {
      for (const [charge, className] of Object.entries(battleChargeClasses)) {
        image.classList.toggle(className, pokemon.charge === charge);
      }
      image.classList.toggle("is-fainted", pokemon.fainted || pokemon.percent === 0);
    }
  }

  function syncPersistentBattleVisuals() {
    const arena = document.querySelector(".battle-arena");
    if (!arena) return;
    const template = document.createElement("template");
    template.innerHTML = battleFieldEffects(battleState.effects || {});
    const currentField = arena.querySelector(".battle-field-state");
    if (currentField) {
      const currentEffects = new Map([...currentField.children].map((effect) => [effect.dataset.fieldEffect, effect]));
      for (const effect of [...template.content.firstElementChild.children]) {
        const key = effect.dataset.fieldEffect;
        const current = currentEffects.get(key);
        if (!current) currentField.append(effect);
        else if (current.dataset.layers !== effect.dataset.layers) current.replaceWith(effect);
        currentEffects.delete(key);
      }
      for (const effect of currentEffects.values()) effect.remove();
    }
    for (const side of ["player", "opponent"]) {
      const hudSide = side === "player" ? "player" : "enemy";
      const pokemon = battleState[side].active;
      const slot = arena.querySelector(`.battler-slot.${hudSide}`);
      const spriteElement = slot?.querySelector(".active-sprite");
      spriteElement?.getAnimations().forEach((animation) => animation.cancel());
      slot?.classList.toggle("has-substitute", Boolean(pokemon?.substitute));
      let substitute = arena.querySelector(`[data-battle-substitute="${side}"]`);
      substitute?.getAnimations().forEach((animation) => animation.cancel());
      if (!pokemon?.substitute) {
        substitute?.remove();
      } else if (!substitute) {
        substitute = document.createElement("img");
        substitute.className = `battle-substitute ${side}`;
        substitute.dataset.battleSubstitute = side;
        substitute.alt = "";
        substitute.src = `https://play.pokemonshowdown.com/sprites/${side === "player" ? "gen5-back" : "gen5"}/substitute.png`;
        arena.append(substitute);
      }
    }
  }

  function battleEffectPoint(element, arena) {
    const arenaRect = arena.getBoundingClientRect();
    const rect = element?.getBoundingClientRect() || arenaRect;
    return { x: rect.left - arenaRect.left + rect.width / 2, y: rect.top - arenaRect.top + rect.height * .52 };
  }

  async function animateHazardChange(entry, arena) {
    const { effect, active } = entry.animation;
    const side = entry.side;
    const field = arena.querySelector(".battle-field-state");
    if (!field) return;
    const current = field.querySelector(`[data-field-effect="${side}-${effect}"]`);
    if (!active) {
      current?.remove();
      return;
    }

    const layers = Number(current?.dataset.layers || 0);
    const template = document.createElement("template");
    template.innerHTML = battleHazard(side, effect, layers + 1);
    const marker = template.content.firstElementChild;
    const firstNewSprite = current?.children.length || 0;
    const newSprites = [...marker.children].slice(firstNewSprite);
    await Promise.all(newSprites.map((sprite) => sprite.decode().catch(() => {})));
    if (current) {
      current.dataset.layers = marker.dataset.layers;
      current.append(...newSprites);
    } else {
      field.append(marker);
    }

    const source = battleSpriteFor(side === "player" ? "opponent" : "player");
    const start = battleEffectPoint(source, arena);
    const arenaRect = arena.getBoundingClientRect();
    await Promise.all(newSprites.map((sprite, index) => {
      const frame = sprite.getBoundingClientRect();
      const x = start.x - (frame.left - arenaRect.left + frame.width / 2);
      const y = start.y - (frame.top - arenaRect.top + frame.height / 2);
      const arc = Math.max(18, arenaRect.height * .13);
      return animateBattleElement(sprite, [
        { transform: `translate(${x}px, ${y}px) scale(.25)`, opacity: .3 },
        { transform: `translate(${x * .48}px, ${y * .48 - arc}px) scale(.9)`, opacity: 1, offset: .5 },
        { transform: "none", opacity: 1 },
      ], { delay: index * 60, duration: 460, easing: "linear", fill: "backwards" });
    }));
  }

  async function animateBarrierChange(side, effect, active, arena) {
    const field = arena.querySelector(".battle-field-state");
    let barrier = field?.querySelector(`[data-field-effect="${side}-${effect}"]`);
    if (!field || Boolean(barrier) === active) return;
    if (active) {
      field.insertAdjacentHTML("beforeend", battleScreen(side, effect));
      barrier = field.lastElementChild;
    }
    const frames = active ? [{ opacity: .35, scale: ".24 .78" }, { opacity: 1, scale: "1" }] : [{ opacity: 1 }, { opacity: 0 }];
    await animateBattleElement(barrier, frames, { duration: active ? 320 : 220 });
    if (!active) barrier.remove();
  }

  async function animateBackdropChange(arena, { scope, effect, active }) {
    const field = arena.querySelector(".battle-field-state");
    const previous = [...field.querySelectorAll(`[data-field-effect^="${scope}-"]`)].filter((element) =>
      scope !== "pseudoWeather" || element.dataset.fieldEffect === `${scope}-${effect}`);
    const key = `${scope}-${effect}`;
    let entrance;
    if (active && !previous.some((element) => element.dataset.fieldEffect === key)) {
      field.insertAdjacentHTML(scope === "weather" ? "afterbegin" : "beforeend", battleBackdrop(scope, effect));
      entrance = animateBattleElement(field.querySelector(`[data-field-effect="${key}"]`), [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    }
    const exits = previous.filter((element) => !active || element.dataset.fieldEffect !== key).map(async (element) => {
      await animateBattleElement(element, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
      element.remove();
    });
    await Promise.all([entrance, ...exits]);
  }

  function addBattleEffect(arena, className, point) {
    const effect = document.createElement("i");
    effect.className = `battle-fx ${className}`;
    effect.style.left = `${point.x}px`;
    effect.style.top = `${point.y}px`;
    arena.querySelector(".battle-fx-layer")?.append(effect);
    return effect;
  }

  function showdownProjection(location, baseZ = location.z || 0) {
    const loc = { x: 0, y: 0, z: 0, scale: 1, xscale: null, yscale: null, opacity: 1, ...location };
    const perspective = Math.max(.1, 1.5 - .5 * (loc.z / 200));
    const basePerspective = Math.max(.1, 1.5 - .5 * (baseZ / 200));
    const xscale = loc.xscale ?? loc.scale;
    const yscale = loc.yscale ?? loc.scale;
    return {
      x: 210 + 220 * (loc.z / 200) + loc.x * perspective,
      y: 245 - 110 * (loc.z / 200) - loc.y * perspective,
      scaleX: perspective / basePerspective * xscale,
      scaleY: perspective / basePerspective * yscale,
      opacity: loc.opacity,
    };
  }

  function showdownSpriteTransform(location, baseZ, arena) {
    const projected = showdownProjection(location, baseZ);
    const origin = showdownProjection({ x: 0, y: 0, z: baseZ }, baseZ);
    const scale = arena.clientWidth / 640;
    return {
      transform: `translate(${(projected.x - origin.x) * scale}px, ${(projected.y - origin.y) * scale}px) scale(${projected.scaleX}, ${projected.scaleY})`,
      opacity: projected.opacity,
    };
  }

  class NuzzleShowdownSprite {
    constructor(element, side, scene) {
      this.element = element;
      this.scene = scene;
      this.isFrontSprite = side === "opponent";
      this.isMissedPokemon = false;
      this.x = 0;
      this.y = 0;
      this.z = this.isFrontSprite ? 200 : 0;
      this.queueTime = 0;
      this.state = { x: this.x, y: this.y, z: this.z, scale: 1, opacity: 1 };
      this.sp = {
        url: element?.currentSrc || element?.src || "",
        w: element?.naturalWidth || 96,
        h: element?.naturalHeight || 96,
        shiny: false,
      };
    }
    leftof(offset) {
      return this.x + (this.isFrontSprite ? 1 : -1) * offset;
    }
    behind(offset) {
      return this.z + (this.isFrontSprite ? 1 : -1) * offset;
    }
    delay(time) {
      this.queueTime += time;
      this.scene.maxEnd = Math.max(this.scene.maxEnd, this.queueTime);
      return this;
    }
    anim(destination = {}, transition = "linear") {
      const end = { x: this.x, y: this.y, z: this.z, scale: 1, opacity: 1, time: 500, ...destination };
      const start = { ...this.state };
      const delay = this.queueTime;
      const duration = end.time ?? 500;
      this.queueTime += duration;
      this.state = { ...end };
      this.scene.maxEnd = Math.max(this.scene.maxEnd, this.queueTime);
      this.scene.schedule(delay, () => {
        if (!this.element?.isConnected || this.element.matches(chargedBattleSprite)) return;
        const startFrame = showdownSpriteTransform(start, this.z, this.scene.arena);
        const endFrame = showdownSpriteTransform(end, this.z, this.scene.arena);
        const keyframes = [startFrame];
        if (String(transition).startsWith("ballistic")) {
          const midpoint = {
            ...start,
            x: (Number(start.x) + Number(end.x)) / 2,
            y: (Number(start.y) + Number(end.y)) / 2 + (String(transition).includes("Under") ? -28 : 28),
            z: (Number(start.z) + Number(end.z)) / 2,
            scale: ((start.scale ?? 1) + (end.scale ?? 1)) / 2,
            opacity: ((start.opacity ?? 1) + (end.opacity ?? 1)) / 2,
          };
          keyframes.push({ ...showdownSpriteTransform(midpoint, this.z, this.scene.arena), offset: .5 });
        }
        keyframes.push(endFrame);
        const animation = this.element.animate(keyframes, {
          duration: Math.max(1, duration),
          easing: transition === "swing" ? "ease-in-out" : transition === "decel" ? "cubic-bezier(0,0,.25,1)" : "linear",
          fill: "forwards",
        });
        this.scene.running.push(animation.finished.catch(() => {}));
      });
      return this;
    }
  }

  class NuzzleShowdownScene {
    constructor(arena, attackerSide) {
      this.arena = arena;
      this.layer = arena.querySelector(".battle-fx-layer");
      this.timeOffset = 0;
      this.maxEnd = 0;
      this.timers = [];
      this.running = [];
      this.effects = new Set();
      this.battle = { mySide: { x: 0, y: 0, z: attackerSide === "player" ? 0 : 200 } };
    }
    wait(time) {
      this.timeOffset += time;
      this.maxEnd = Math.max(this.maxEnd, this.timeOffset);
    }
    schedule(delay, callback) {
      const timer = setTimeout(callback, Math.max(0, delay));
      this.timers.push(timer);
    }
    effectData(effect) {
      return typeof effect === "string" ? window.BattleEffects?.[effect] : effect;
    }
    effectFrame(location, effect) {
      const loc = { x: 0, y: 0, z: 0, scale: 1, opacity: 1, ...location };
      const projected = showdownProjection(loc, loc.z);
      const perspective = Math.max(.1, 1.5 - .5 * (loc.z / 200));
      const stageScale = this.arena.clientWidth / 640;
      const xscale = loc.xscale ?? loc.scale;
      const yscale = loc.yscale ?? loc.scale;
      const width = (effect.w || 100) * perspective * xscale * stageScale;
      const height = (effect.h || 100) * perspective * yscale * stageScale;
      return {
        left: `${projected.x * stageScale - width / 2}px`,
        top: `${projected.y * stageScale - height / 2}px`,
        width: `${width}px`,
        height: `${height}px`,
        opacity: loc.opacity,
      };
    }
    showEffect(effect, start = {}, end = {}, transition = "linear", after = "", additionalCss = null) {
      const data = this.effectData(effect) || { w: 100, h: 100 };
      let element;
      if (data.url) {
        element = document.createElement("img");
        element.src = /^(?:https?:|data:|\/|assets\/)/.test(data.url) ? data.url : `https://play.pokemonshowdown.com/fx/${data.url}`;
      } else {
        element = document.createElement("div");
        element.className = "showdown-raw-effect";
      }
      element.classList.add("showdown-battle-effect");
      Object.assign(element.style, additionalCss || {});
      this.layer?.append(element);
      this.effects.add(element);
      return this.animateEffect(element, data, start, end, transition, after);
    }
    animateEffect(element, effect, start = {}, end = {}, transition = "linear", after = "") {
      const data = this.effectData(effect) || effect || { w: 100, h: 100 };
      const startTime = (start.time || 0) + this.timeOffset;
      let endTime = (end.time || (start.time || 0) + 500) + this.timeOffset;
      const mergedEnd = { ...start, ...end };
      const afterDuration = after === "explode" ? 200 : after === "fade" ? 100 : 0;
      this.maxEnd = Math.max(this.maxEnd, endTime + afterDuration);
      Object.assign(element.style, this.effectFrame(start, data), { position: "absolute", display: "block", opacity: "0" });
      this.schedule(startTime, () => {
        if (!element.isConnected) return;
        const frames = [this.effectFrame(start, data)];
        if (String(transition).startsWith("ballistic")) {
          const midpoint = {
            ...start,
            ...mergedEnd,
            x: ((start.x || 0) + (mergedEnd.x || 0)) / 2,
            y: ((start.y || 0) + (mergedEnd.y || 0)) / 2 + (String(transition).includes("Under") ? -28 : 28),
            z: ((start.z || 0) + (mergedEnd.z || 0)) / 2,
          };
          frames.push({ ...this.effectFrame(midpoint, data), offset: .5 });
        }
        frames.push(this.effectFrame(mergedEnd, data));
        if (after === "fade") frames.push({ ...this.effectFrame(mergedEnd, data), opacity: 0 });
        if (after === "explode") frames.push({ ...this.effectFrame({ ...mergedEnd, scale: (mergedEnd.scale || 1) * 3, opacity: 0 }, data), opacity: 0 });
        const animation = element.animate(frames, {
          duration: Math.max(1, endTime - startTime + afterDuration),
          easing: transition === "swing" ? "ease-in-out" : transition === "decel" ? "cubic-bezier(0,0,.25,1)" : "linear",
          fill: "forwards",
        });
        this.running.push(animation.finished.catch(() => {}));
      });
      return element;
    }
    backgroundEffect(background, duration, opacity = 1, delay = 0) {
      const element = document.createElement("div");
      element.className = "showdown-battle-background-effect";
      element.style.background = background;
      this.layer?.append(element);
      this.effects.add(element);
      const start = this.timeOffset + delay;
      this.maxEnd = Math.max(this.maxEnd, start + duration + 250);
      this.schedule(start, () => {
        const animation = element.animate([{ opacity: 0 }, { opacity, offset: .2 }, { opacity, offset: .8 }, { opacity: 0 }], { duration: duration + 250, fill: "forwards" });
        this.running.push(animation.finished.catch(() => {}));
      });
    }
    async finish() {
      await battleAnimationDelay(this.maxEnd + 30);
      await Promise.all(this.running);
      this.effects.forEach((element) => element.remove());
    }
  }

  async function animateWithShowdownScene(entry, arena, attackerElement, defenderElement) {
    if (!window.$ || !window.BattleScene || !window.Sprite) return false;
    const $ = window.$;
    const stage = document.createElement("div");
    stage.className = "showdown-native-stage";
    stage.style.visibility = "hidden";
    stage.style.transform = `scale(${arena.clientWidth / 640})`;
    const backdrop = document.createElement("div");
    backdrop.className = "showdown-native-backdrop";
    backdrop.style.transform = stage.style.transform;
    backdrop.style.visibility = "hidden";
    const arenaStyle = getComputedStyle(arena);
    backdrop.style.backgroundImage = arenaStyle.backgroundImage;
    backdrop.style.backgroundPosition = arenaStyle.backgroundPosition;
    backdrop.style.backgroundSize = arenaStyle.backgroundSize;
    backdrop.style.backgroundRepeat = arenaStyle.backgroundRepeat;
    const spriteLayer = document.createElement("div");
    spriteLayer.className = "showdown-native-sprites";
    const fxLayer = document.createElement("div");
    fxLayer.className = "showdown-native-fx";
    const backgroundLayer = document.createElement("div");
    backgroundLayer.className = "showdown-native-background-effects";
    stage.append(backgroundLayer, spriteLayer, fxLayer);
    arena.prepend(backdrop);
    arena.querySelector(".battle-fx-layer")?.append(stage);

    const scene = Object.create(window.BattleScene.prototype);
    scene.animating = true;
    scene.acceleration = 1;
    scene.timeOffset = 0;
    scene.minDelay = 0;
    scene.activeAnimations = $();
    scene.$fx = $(fxLayer);
    scene.$bg = $(backdrop);
    scene.$bgEffect = $(backgroundLayer);
    scene.$delay = $("<div></div>");
    scene.battle = { mySide: { x: 0, y: 0, z: 0 } };

    const makeSprite = (source, side, role, invisible = false) => {
      const isFront = side === "opponent";
      const calibration = battleSpriteCalibration[side];
      const perspective = isFront ? 1 : 2;
      const spriteData = {
        url: source.currentSrc || source.src,
        w: (source.naturalWidth || 96) * calibration.scale,
        h: (source.naturalHeight || 96) * calibration.scale,
        gen: 5,
      };
      const spriteObject = new window.Sprite(spriteData, {
        x: calibration.x / perspective,
        y: -calibration.y / perspective,
        z: isFront ? 200 : 0,
        opacity: 1,
      }, scene);
      spriteObject.isFrontSprite = isFront;
      spriteObject.isMissedPokemon = false;
      spriteObject.leftof = function (offset) { return this.x + (this.isFrontSprite ? 1 : -1) * offset; };
      spriteObject.behind = function (offset) { return this.z + (this.isFrontSprite ? 1 : -1) * offset; };
      spriteObject.$el
        .addClass(`showdown-native-${role}`)
        .css({ display: "block", visibility: invisible ? "hidden" : "visible" });
      $(spriteLayer).append(spriteObject.$el);
      return spriteObject;
    };
    const attackerSide = entry.side === "opponent" ? "opponent" : "player";
    const defenderSide = attackerSide === "player" ? "opponent" : "player";
    const defenderCharging = defenderElement.matches(chargedBattleSprite);
    const attacker = makeSprite(attackerElement, attackerSide, "attacker");
    const defender = makeSprite(defenderElement, defenderSide, "defender", defenderCharging || Boolean(entry.animation.noTarget));
    const playerSprite = attackerSide === "player" ? attacker : defender;
    scene.battle.mySide = { x: playerSprite.x, y: playerSprite.y, z: playerSprite.z };
    const attackerVisibility = attackerElement.style.visibility;
    const defenderVisibility = defenderElement.style.visibility;
    try {
      await Promise.all([attacker.$el[0], defender.$el[0]].map((image) => image.decode?.().catch(() => {})));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const handoffError = [[attackerElement, attacker.$el[0]], [defenderElement, defender.$el[0]]].reduce((largest, [source, clone]) => {
        if (source === defenderElement && defenderCharging) return largest;
        const sourceRect = source.getBoundingClientRect();
        const cloneRect = clone.getBoundingClientRect();
        return Math.max(largest, ...["left", "top", "width", "height"].map((key) => Math.abs(sourceRect[key] - cloneRect[key])));
      }, 0);
      lastShowdownHandoffError = handoffError.toFixed(3);
      arena.dataset.showdownHandoffError = lastShowdownHandoffError;
      if (handoffError > 1) throw new Error(`Showdown sprite handoff shifted by ${handoffError.toFixed(2)}px`);
      stage.style.visibility = "visible";
      backdrop.style.visibility = "visible";
      attackerElement.style.visibility = "hidden";
      if (!defenderCharging) defenderElement.style.visibility = "hidden";
      window.BattleMoveAnims[entry.animation.moveId].anim(scene, [attacker, defender]);
      const queues = [attacker.$el.promise(), defender.$el.promise(), scene.$fx.children().promise(), scene.$bgEffect.children().promise()];
      if (scene.timeOffset || scene.minDelay) scene.$delay.delay(Math.max(scene.timeOffset, scene.minDelay));
      queues.push(scene.$delay.promise());
      await Promise.race([
        new Promise((resolve) => $.when(...queues).done(resolve)),
        battleAnimationDelay(6000),
      ]);
      lastShowdownEngine = "native";
      arena.dataset.showdownEngine = lastShowdownEngine;
      return true;
    } finally {
      attackerElement.style.visibility = attackerVisibility;
      defenderElement.style.visibility = defenderVisibility;
      backdrop.remove();
      stage.remove();
    }
  }

  async function animateShowdownMove(entry, arena) {
    const moveAnimation = window.BattleMoveAnims?.[entry.animation.moveId];
    if (!moveAnimation?.anim || !window.BattleEffects || !window.BattleOtherAnims) {
      arena.dataset.showdownAnimationFallback = `missing definition for ${entry.animation.moveId}`;
      return false;
    }
    const attackerSide = entry.side === "opponent" ? "opponent" : "player";
    const defenderSide = attackerSide === "player" ? "opponent" : "player";
    const attackerElement = battleSpriteFor(attackerSide, entry.animation.name);
    const defenderElement = battleSpriteFor(defenderSide);
    if (!attackerElement || !defenderElement) {
      arena.dataset.showdownAnimationFallback = `missing ${!attackerElement ? "attacker" : "defender"} sprite for ${entry.animation.moveId}`;
      return false;
    }
    const scene = new NuzzleShowdownScene(arena, attackerSide);
    const attacker = new NuzzleShowdownSprite(attackerElement, attackerSide, scene);
    const defender = new NuzzleShowdownSprite(defenderElement, defenderSide, scene);
    const attackerSlot = attackerElement.closest(".battler-slot");
    const defenderSlot = defenderElement.closest(".battler-slot");
    const attackerZIndex = attackerSlot?.style.zIndex || "";
    const defenderZIndex = defenderSlot?.style.zIndex || "";
    const defenderVisibility = defenderElement.style.visibility;
    if (attackerSlot) attackerSlot.style.zIndex = "2";
    if (defenderSlot) defenderSlot.style.zIndex = "1";
    if (entry.animation.noTarget) defenderElement.style.visibility = "hidden";
    try {
      lastShowdownAnimation = entry.animation.moveId;
      arena.dataset.showdownAnimation = lastShowdownAnimation;
      if (await animateWithShowdownScene(entry, arena, attackerElement, defenderElement)) return true;
      moveAnimation.anim(scene, [attacker, defender]);
      await scene.finish();
      attackerElement.getAnimations().forEach((animation) => animation.cancel());
      defenderElement.getAnimations().forEach((animation) => animation.cancel());
      attackerElement.style.removeProperty("transform");
      defenderElement.style.removeProperty("transform");
      return true;
    } catch (error) {
      delete arena.dataset.showdownAnimation;
      lastShowdownAnimation = "";
      lastShowdownEngine = "";
      arena.dataset.showdownAnimationFallback = `${entry.animation.moveId}: ${String(error?.stack || error?.message || error).slice(0, 600)}`;
      console.warn(`Showdown animation failed for ${entry.animation.moveId}`, error);
      scene.effects.forEach((element) => element.remove());
      return false;
    } finally {
      if (attackerSlot) attackerSlot.style.zIndex = attackerZIndex;
      if (defenderSlot) defenderSlot.style.zIndex = defenderZIndex;
      defenderElement.style.visibility = defenderVisibility;
    }
  }

  async function animateMoveEntry(entry, arena) {
    if (await animateShowdownMove(entry, arena)) return;
    const animation = entry.animation;
    const attackerSide = entry.side === "opponent" ? "opponent" : "player";
    const targetSide = attackerSide === "player" ? "opponent" : "player";
    const attacker = battleSpriteFor(attackerSide, animation.name);
    const target = battleSpriteFor(targetSide);
    const direction = attackerSide === "player" ? 1 : -1;
    const distance = Math.max(14, arena.clientWidth * .075);
    const attackerMotion = animateBattleElement(attacker, [
      { transform: "translate(0, 0) scale(1)" },
      { transform: `translate(${direction * distance}px, ${-distance * .28}px) scale(1.06)`, offset: .55 },
      { transform: "translate(0, 0) scale(1)" },
    ], { duration: 360 });
    const targetPoint = battleEffectPoint(target, arena);
    const typeClass = `fx-type-${toId(animation.type || "normal")}`;
    if (animation.category === "Physical") {
      await battleAnimationDelay(135);
      const impact = addBattleEffect(arena, `battle-fx-impact ${typeClass}`, targetPoint);
      await Promise.all([
        attackerMotion,
        animateBattleElement(impact, [
          { opacity: 0, transform: "translate(-50%, -50%) scale(.25) rotate(-18deg)" },
          { opacity: 1, transform: "translate(-50%, -50%) scale(1.15) rotate(4deg)", offset: .45 },
          { opacity: 0, transform: "translate(-50%, -50%) scale(1.55) rotate(16deg)" },
        ], { duration: 330 }),
      ]);
      impact.remove();
      return;
    }
    if (animation.category === "Status") {
      const aura = addBattleEffect(arena, `battle-fx-aura ${typeClass}`, targetPoint);
      await Promise.all([
        attackerMotion,
        animateBattleElement(aura, [
          { opacity: 0, transform: "translate(-50%, -50%) scale(.35)" },
          { opacity: .9, transform: "translate(-50%, -50%) scale(1)", offset: .45 },
          { opacity: 0, transform: "translate(-50%, -50%) scale(1.45)" },
        ], { duration: 520 }),
      ]);
      aura.remove();
      return;
    }
    const startPoint = battleEffectPoint(attacker, arena);
    const projectile = addBattleEffect(arena, `battle-fx-projectile ${typeClass}`, startPoint);
    const deltaX = targetPoint.x - startPoint.x;
    const deltaY = targetPoint.y - startPoint.y;
    await Promise.all([
      attackerMotion,
      animateBattleElement(projectile, [
        { opacity: 0, transform: "translate(-50%, -50%) scale(.35)" },
        { opacity: 1, offset: .18, transform: "translate(-50%, -50%) scale(1)" },
        { opacity: 1, offset: .82, transform: `translate(-50%, -50%) translate(${deltaX}px, ${deltaY}px) scale(1.15)` },
        { opacity: 0, transform: `translate(-50%, -50%) translate(${deltaX}px, ${deltaY}px) scale(1.7)` },
      ], { duration: 500 }),
    ]);
    projectile.remove();
  }

  async function animateBattleEntry(entry, arena, percents, sequence) {
    const animation = entry.animation;
    if (!animation) return;
    const side = entry.side === "opponent" ? "opponent" : "player";
    let spriteElement = battleSpriteFor(side, animation.name);
    if (animation.kind === "charge") {
      if (!spriteElement) return;
      const from = getComputedStyle(spriteElement);
      const transform = animation.charge === "vanish" ? `translateX(${side === "player" ? -14 : 14}px)`
        : animation.charge === "airborne" ? "translateY(calc(-1 * var(--battle-charge-offset)))" : "translateY(var(--battle-charge-offset))";
      await animateBattleElement(spriteElement, [
        { opacity: from.opacity, transform: from.transform },
        { opacity: .3, transform },
      ], { duration: 360 });
      spriteElement.classList.add(battleChargeClasses[animation.charge]);
      return;
    }
    if (animation.kind === "move") {
      if (animation.endsCharge && spriteElement) {
        const verticalCharge = spriteElement.matches(".is-airborne, .is-burrowed");
        const fromTransform = getComputedStyle(spriteElement).transform;
        spriteElement.classList.remove(...Object.values(battleChargeClasses));
        if (verticalCharge) {
          const landed = getComputedStyle(spriteElement);
          await animateBattleElement(spriteElement, [
            { opacity: .3, transform: fromTransform },
            { opacity: landed.opacity, transform: landed.transform },
          ], { duration: 180 });
        }
      }
      if (Object.hasOwn(battleHazardSprites, animation.moveId) || battleBarriers.has(animation.moveId) || battleBackdropMoves.has(animation.moveId)) return;
      await animateMoveEntry(entry, arena);
      return;
    }
    if (animation.kind === "field") {
      if (animation.scope === "side" && Object.hasOwn(battleHazardSprites, animation.effect)) {
        await animateHazardChange(entry, arena);
        return;
      }
      if (animation.scope === "side" && battleBarriers.has(animation.effect)) {
        await animateBarrierChange(side, animation.effect, animation.active, arena);
        return;
      }
      if (animation.scope === "weather" || animation.scope === "terrain" || animation.effect === "trickroom") {
        await animateBackdropChange(arena, animation);
        return;
      }
      await animateBattleElement(arena, [
        { filter: "brightness(1)" },
        { filter: animation.active ? "brightness(1.12) saturate(1.12)" : "brightness(.94) saturate(.82)", offset: .5 },
        { filter: "brightness(1)" },
      ], { duration: 360 });
      return;
    }
    if (animation.kind === "substitute") {
      const slot = document.querySelector(`.battler-slot.${side === "player" ? "player" : "enemy"}`);
      const activeSprite = slot?.querySelector(".active-sprite");
      let substitute = arena.querySelector(`[data-battle-substitute="${side}"]`);
      if (animation.active && !substitute) {
        substitute = document.createElement("img");
        substitute.className = `battle-substitute ${side}`;
        substitute.dataset.battleSubstitute = side;
        substitute.alt = "";
        substitute.src = `https://play.pokemonshowdown.com/sprites/${side === "player" ? "gen5-back" : "gen5"}/substitute.png`;
        arena.append(substitute);
      }
      if (animation.active) {
        slot?.classList.add("has-substitute");
        await Promise.all([
          activeSprite && animateBattleElement(activeSprite, [{ opacity: 1, transform: "translateX(0)" }, { opacity: .42, transform: `translateX(${side === "player" ? -16 : 16}px)` }], { duration: 360, fill: "forwards" }),
          substitute && animateBattleElement(substitute, [{ opacity: 0, transform: "translateY(18px) scale(.5)" }, { opacity: 1, transform: "translateY(-5px) scale(1.08)", offset: .75 }, { opacity: 1, transform: "translateY(0) scale(1)" }], { duration: 430, fill: "forwards" }),
        ].filter(Boolean));
      } else {
        await Promise.all([
          activeSprite && animateBattleElement(activeSprite, [{ opacity: .42 }, { opacity: 1 }], { duration: 340, fill: "forwards" }),
          substitute && animateBattleElement(substitute, [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(.62) translateY(14px)" }], { duration: 340, fill: "forwards" }),
        ].filter(Boolean));
        substitute?.remove();
        slot?.classList.remove("has-substitute");
      }
      return;
    }
    if (animation.kind === "switch") {
      arena.querySelector(`[data-field-effect="${side}-protect"]`)?.remove();
      const roster = sequence.rosters[side];
      const matchesNickname = (candidate) => toId(candidate.startingName) === toId(animation.name);
      const pokemon = roster.find((candidate) => matchesNickname(candidate) && candidate.id === animation.speciesId)
        || roster.find(matchesNickname)
        || roster.find((candidate) => candidate.id === animation.speciesId || toId(candidate.name) === toId(animation.name));
      if (pokemon) {
        const percent = animation.percent ?? pokemon.percent;
        percents[side] = percent;
        spriteElement = await setBattleSideVisual(side, {
          ...pokemon, percent,
          id: animation.speciesId || pokemon.id,
          name: animation.speciesName || pokemon.name,
          spriteId: animation.spriteId || pokemon.spriteId,
          level: animation.level ?? pokemon.level,
          status: animation.status ?? pokemon.status,
          shiny: animation.shiny ?? pokemon.shiny,
          fainted: false, charge: null, substitute: false,
        });
      }
      if (!spriteElement) return;
      if (side === "player" && pokemon && spriteElement.isConnected) showIncomingBattleMoves(pokemon);
      const direction = side === "player" ? -1 : 1;
      await animateBattleElement(spriteElement, [
        { opacity: 0, transform: `translateX(${direction * 34}px) scale(.35)` },
        { opacity: 1, transform: "translateX(0) scale(1.08)", offset: .75 },
        { opacity: 1, transform: "translateX(0) scale(1)" },
      ], { duration: 430 });
      return;
    }
    if (animation.kind === "damage") {
      if (!spriteElement) return;
      const bar = document.querySelector(`.battle-hud.${side === "player" ? "player" : "enemy"} .hp-bar i`);
      const from = percents[side];
      percents[side] = animation.percent;
      updateBattleHudPercent(side, animation.percent);
      const shake = animateBattleElement(spriteElement, [
        { translate: "0", filter: "brightness(1)" },
        { translate: "-7px", filter: "brightness(2.2)", offset: .22 },
        { translate: "7px", filter: "brightness(.65)", offset: .48 },
        { translate: "-4px", filter: "brightness(1.7)", offset: .72 },
        { translate: "0", filter: "brightness(1)" },
      ], { duration: 310 });
      const hp = animateBattleElement(bar, [{ width: `${from}%` }, { width: `${animation.percent}%` }], { duration: 430, easing: "ease-in-out" });
      await Promise.all([shake, hp]);
      return;
    }
    if (animation.kind === "heal") {
      if (!spriteElement) return;
      const bar = document.querySelector(`.battle-hud.${side === "player" ? "player" : "enemy"} .hp-bar i`);
      const from = percents[side];
      percents[side] = animation.percent;
      updateBattleHudPercent(side, animation.percent);
      const point = battleEffectPoint(spriteElement, arena);
      const aura = addBattleEffect(arena, "battle-fx-aura fx-type-grass", point);
      await Promise.all([
        animateBattleElement(bar, [{ width: `${from}%` }, { width: `${animation.percent}%` }], { duration: 430, easing: "ease-in-out" }),
        animateBattleElement(aura, [{ opacity: 0, transform: "translate(-50%, -50%) scale(.3)" }, { opacity: .85, offset: .5 }, { opacity: 0, transform: "translate(-50%, -70%) scale(1.35)" }], { duration: 520 }),
      ]);
      aura.remove();
      return;
    }
    if (animation.kind === "faint") {
      if (!spriteElement) return;
      percents[side] = 0;
      updateBattleHudPercent(side, 0);
      const from = getComputedStyle(spriteElement);
      await animateBattleElement(spriteElement, [{ opacity: from.opacity, transform: from.transform }, { opacity: 0, transform: "translateY(28px) scale(.72)" }], { duration: 500, easing: "ease-in" });
      spriteElement.classList.add("is-fainted");
      arena.querySelector(`[data-field-effect="${side}-protect"]`)?.remove();
      return;
    }
    const point = battleEffectPoint(spriteElement, arena);
    const tone = animation.kind === "status" ? `fx-type-${toId(animation.status || "poison")}` : animation.direction === "down" ? "battle-fx-down" : "battle-fx-up";
    const aura = addBattleEffect(arena, `battle-fx-aura ${tone}`, point);
    await animateBattleElement(aura, [
      { opacity: 0, transform: `translate(-50%, -40%) scale(.35)` },
      { opacity: .9, offset: .45, transform: `translate(-50%, ${animation.direction === "down" ? "-35%" : "-65%"}) scale(1)` },
      { opacity: 0, transform: `translate(-50%, ${animation.direction === "down" ? "-10%" : "-90%"}) scale(1.35)` },
    ], { duration: 500 });
    aura.remove();
    if (animation.kind === "status" && spriteElement) {
      const detail = document.querySelector(`.battle-hud.${side === "player" ? "player" : "enemy"} .battle-hud-detail`);
      let badge = detail?.querySelector("b");
      if (detail && !badge) {
        badge = document.createElement("b");
        detail.append(badge);
      }
      if (badge) badge.textContent = String(animation.status || "").toUpperCase();
    }
  }

  async function playPendingBattleAnimation() {
    const sequence = pendingBattleAnimation;
    if (!sequence || sequence.battleId !== battleState?.id || route !== "battle") return;
    pendingBattleAnimation = null;
    const run = ++battleAnimationRun;
    const arena = document.querySelector(".battle-arena");
    if (!arena || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      battleAnimating = false;
      battleLogThrough = null;
      if (battleState?.ended) resultOverlayOpen = true;
      render();
      return;
    }
    await spriteBoundsReady;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (run !== battleAnimationRun || !arena.isConnected) return;
    alignBattleSprites();
    arena.classList.add("is-animating");
    const percents = { ...sequence.previousPercents };
    for (const entry of sequence.entries) {
      if (run !== battleAnimationRun || !arena.isConnected) return;
      appendBattleLogEntry(entry);
      if (entry.animation) {
        await animateBattleEntry(entry, arena, percents, sequence);
        await battleAnimationDelay(45);
      }
    }
    if (run !== battleAnimationRun) return;
    await Promise.all([
      syncBattleSideToState("player", battleState.player.active),
      syncBattleSideToState("opponent", battleState.opponent.active),
    ]);
    if (run !== battleAnimationRun || !arena.isConnected) return;
    await Promise.all(["player", "opponent"].map((side) => animateBarrierChange(side, "protect", false, arena)));
    if (run !== battleAnimationRun || !arena.isConnected) return;
    syncPersistentBattleVisuals();
    battleAnimating = false;
    battleLogThrough = null;
    animatingBattleControls = null;
    arena.classList.remove("is-animating");
    if (battleState.ended) resultOverlayOpen = true;
    render({ keepBattleArena: true });
  }

  function showTooltip(target, html, popup = tooltip) {
    if (!html) {
      popup.hidden = true;
      return;
    }
    popup.innerHTML = html;
    popup.hidden = false;
    const rect = target.getBoundingClientRect();
    const tip = popup.getBoundingClientRect();
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft || 0;
    const viewportTop = viewport?.offsetTop || 0;
    const viewportWidth = viewport?.width || innerWidth;
    const viewportHeight = viewport?.height || innerHeight;
    const left = Math.max(viewportLeft + 10, Math.min(viewportLeft + viewportWidth - tip.width - 10, rect.left));
    const top = rect.top > viewportTop + tip.height + 10
      ? rect.top - tip.height - 6
      : Math.min(viewportTop + viewportHeight - tip.height - 10, rect.bottom + 6);
    popup.style.left = `${left}px`;
    popup.style.top = `${Math.max(viewportTop + 10, top)}px`;
  }

  function dismissTooltip(popup) {
    popup.hidden = true;
    tappedTooltips.delete(popup);
  }

  function hideTooltip() {
    dismissTooltip(tooltip);
  }

  function toggleTooltip(target, html, popup = tooltip) {
    if (!popup.hidden && tappedTooltips.get(popup) === target) {
      dismissTooltip(popup);
      return;
    }
    showTooltip(target, html, popup);
    if (!popup.hidden) tappedTooltips.set(popup, target);
  }

  async function updateEncounter(slot, choice = null) {
    if (gameBusy) return;
    const preservedScrollTop = document.querySelector(".encounter-list")?.scrollTop ?? encounterListScrollTop;
    gameBusy = true;
    if (todayState.classic) purchaseMessage = "";
    try {
      const choose = choice !== null;
      const body = todayState.classic ? { date: gameState.date, ...(choice || {}) } : choose ? { candidateIndex: choice } : {};
      const endpoint = `${slot}${choose ? "/choose" : ""}`;
      applyGameState(await apiRequest(`/api/game/encounters/${endpoint}`, {
        method: "POST",
        body: JSON.stringify(body),
      }));
      encounterPreview = null;
      encountersRevealedThisVisit.add(slot);
    } catch (error) {
      purchaseMessage = error.message;
      if (todayState.classic) {
        try { await loadGame(); } catch {}
      }
    } finally {
      gameBusy = false;
      render({ encounterScrollTop: preservedScrollTop });
    }
  }

  function bindClassicEncounters() {
    document.querySelectorAll("[data-encounter-preview]").forEach((button) => button.addEventListener("click", async () => {
      if (gameBusy) return;
      const [slot, id] = button.dataset.encounterPreview.split(":");
      if (encounters[Number(slot)]?.kind === "classic-starter" && !await updateStarterPreview(Number(slot), "open", id)) return;
      encounterPreview = { slot: Number(slot), id };
      purchaseMessage = "";
      render();
    }));
    document.querySelectorAll(".encounter-location-image").forEach((image) => {
      const showFallback = () => { image.src = "assets/pixel-grass.png"; };
      if (image.complete && !image.naturalWidth) showFallback();
      else image.addEventListener("error", showFallback, { once: true });
    });
    const picker = document.querySelector("#classic-encounter-preview");
    if (!picker) return;
    const { slot, id } = encounterPreview;
    picker.addEventListener("close", async () => {
      if (!picker.isConnected) return;
      encounterPreview = null;
      if (encounters[slot]?.kind === "classic-starter" && await updateStarterPreview(slot, "back", id)) {
        if (encounters[slot]?.claimed) encountersRevealedThisVisit.add(slot);
      }
      render();
      document.querySelector(`[data-encounter-preview="${slot}:${id}"]`)?.focus({ preventScroll: true });
    });
    picker.querySelectorAll("[data-close-encounter-preview]").forEach((button) => button.addEventListener("click", () => picker.close()));
    picker.addEventListener("click", (event) => { if (event.target === picker) picker.close(); });
    const { location } = encounterPreviewOptions();
    const selectedChoice = () => location ? { locationId: id, methodId: encounterPreviewOptions().method.id }
      : { starterGroupId: id, starterSpeciesId: encounterPreview.starterSpeciesId };
    const confirmEncounter = () => void updateEncounter(slot, selectedChoice());
    picker.querySelector("[data-confirm-location]")?.addEventListener("click", confirmEncounter);
    picker.querySelectorAll("[data-choose-starter]").forEach((button) => button.addEventListener("click", () => {
      if (gameBusy) return;
      encounterPreview.starterSpeciesId = button.dataset.chooseStarter;
      confirmEncounter();
    }));
    const popup = picker.querySelector("#encounter-pokemon-tooltip");
    const panel = picker.querySelector(".encounter-method-panel");
    const dismiss = () => dismissTooltip(popup);
    const tabs = Array.from(picker.querySelectorAll("[data-encounter-method]"));
    if (tabs.length) bindEncounterMethodPages(picker, panel, tabs, location, dismiss);
    picker.addEventListener("pointerdown", (event) => {
      if (!event.target.closest("[data-inspect-encounter]")) dismiss();
    });
    panel.addEventListener("scroll", dismiss);
    const inspect = (event) => {
      const button = event.target.closest("[data-inspect-encounter]");
      if (!button) return;
      const mon = encounterPreviewOptions().spawns.find(({ speciesId }) => speciesId === button.dataset.inspectEncounter);
      if (event.type === "click") toggleTooltip(button, monTip(mon), popup);
      else showTooltip(button, monTip(mon), popup);
    };
    panel.addEventListener("click", inspect);
    panel.addEventListener("focusin", (event) => { if (event.target.matches(":focus-visible")) inspect(event); });
    panel.addEventListener("focusout", dismiss);
    picker.showModal();
  }

  function bindEncounterMethodPages(picker, panel, tabs, location, dismiss) {
    const tabBar = picker.querySelector(".encounter-method-tabs");
    const underline = picker.querySelector(".encounter-method-underline");
    const title = picker.querySelector("#encounter-preview-title");
    const roll = picker.querySelector("[data-confirm-location]");
    const pages = [...panel.children];
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let selected = tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
    let drag = null;
    let lastSwipe = -Infinity;

    const positionUnderline = (position) => {
      const first = tabs[Math.floor(position)];
      const next = tabs[Math.ceil(position)];
      const fraction = position % 1;
      underline.style.width = `${first.offsetWidth + (next.offsetWidth - first.offsetWidth) * fraction}px`;
      underline.style.transform = `translateX(${first.offsetLeft + (next.offsetLeft - first.offsetLeft) * fraction}px)`;
    };
    const centerTab = (behavior) => {
      const tab = tabs[selected];
      tabBar.scrollTo({ left: tab.offsetLeft - (tabBar.clientWidth - tab.offsetWidth) / 2, behavior });
    };
    const activate = (index) => {
      if (index === selected) return;
      selected = index;
      const method = location.methods[index];
      encounterPreview.methodId = method.id;
      title.textContent = encounterLocationTitle(location, method);
      roll.textContent = encounterRollLabel(method);
      tabs.forEach((tab, i) => {
        tab.setAttribute("aria-selected", String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
        pages[i].inert = i !== index;
      });
      centerTab(reducedMotion.matches ? "instant" : "smooth");
      dismiss();
    };
    const trackPage = () => {
      if (!panel.clientWidth) return;
      const position = Math.max(0, Math.min(tabs.length - 1, panel.scrollLeft / panel.clientWidth));
      positionUnderline(position);
      roll.disabled = Boolean(drag?.active) || Math.abs(position - selected) > .02;
    };
    const scrollToPage = (index) => {
      activate(index);
      panel.scrollTo({ left: index * panel.clientWidth, behavior: reducedMotion.matches ? "instant" : "smooth" });
      trackPage();
    };
    for (const [index, tab] of tabs.entries()) {
      tab.addEventListener("click", () => scrollToPage(index));
      tab.addEventListener("keydown", (event) => {
        const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (direction == null) return;
        event.preventDefault();
        const next = (index + direction + tabs.length) % tabs.length;
        scrollToPage(next);
        tabs[next].focus({ preventScroll: true });
      });
    }
    panel.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || event.pointerType === "mouse" || roll.disabled) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, active: false };
    });
    panel.addEventListener("pointermove", (event) => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.active) {
        if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy)) return;
        drag.active = true;
        panel.setPointerCapture(event.pointerId);
        dismiss();
      }
      const width = panel.clientWidth;
      panel.scrollLeft = selected * width - Math.max(-width, Math.min(width, dx));
      trackPage();
    });
    const finishSwipe = (event) => {
      if (drag?.id !== event.pointerId) return;
      const { x, active } = drag;
      drag = null;
      if (!active) return;
      const dx = event.clientX - x;
      const direction = event.type === "pointerup" && Math.abs(dx) >= 36 ? Math.sign(dx) : 0;
      lastSwipe = performance.now();
      scrollToPage(Math.max(0, Math.min(tabs.length - 1, selected - direction)));
    };
    panel.addEventListener("pointerup", finishSwipe);
    panel.addEventListener("pointercancel", finishSwipe);
    panel.addEventListener("click", (event) => {
      if (event.detail && performance.now() - lastSwipe < 300) event.stopImmediatePropagation();
    }, true);
    panel.addEventListener("scroll", trackPage, { passive: true });
    panel.addEventListener("scrollend", trackPage);
    const layout = new ResizeObserver(() => {
      if (!panel.isConnected) {
        layout.disconnect();
        return;
      }
      if (!panel.clientWidth) return;
      panel.scrollLeft = selected * panel.clientWidth;
      positionUnderline(selected);
      centerTab("instant");
    });
    layout.observe(panel);
    picker.addEventListener("close", () => layout.disconnect(), { once: true });
  }

  async function updateStarterPreview(slot, action, starterGroupId) {
    gameBusy = true;
    purchaseMessage = "";
    try {
      applyGameState(await apiRequest(`/api/game/encounters/${slot}/starter-preview`, {
        method: "POST",
        body: JSON.stringify({ date: gameState.date, action, starterGroupId }),
      }));
      return true;
    } catch (error) {
      purchaseMessage = error.message;
      if (action === "open") render();
      return false;
    } finally {
      gameBusy = false;
    }
  }

  async function purchaseItem(item, quantity = 1) {
    if (gameBusy) return;
    gameBusy = true;
    try {
      applyGameState(await apiRequest(`/api/game/shop/${item.id}`, { method: "POST", body: JSON.stringify({ quantity }) }));
      purchaseMessage = `${quantity === 1 ? item.name : `${quantity} ${item.name}`} added to your bag.`;
      martSheetItemId = null;
      martSheetMode = null;
    } catch (error) {
      purchaseMessage = error.message;
    } finally {
      gameBusy = false;
      render();
    }
  }

  async function persistTeam(teamIds) {
    if (gameBusy) return;
    gameBusy = true;
    if (todayState.classic) pcItemMessage = "";
    try {
      applyGameState(await apiRequest("/api/game/team", { method: "PUT", body: JSON.stringify({ teamIds }) }));
    } catch (error) {
      pcItemMessage = error.message;
    } finally {
      gameBusy = false;
      render();
    }
  }

  async function equipItem(item, sourcePokemonId = null) {
    if (gameBusy) return;
    gameBusy = true;
    const targetName = mons[selectedPcId].name;
    const sourceName = sourcePokemonId ? mons[sourcePokemonId]?.name : null;
    try {
      applyGameState(await apiRequest(`/api/game/pokemon/${selectedPcId}/equip`, { method: "POST", body: JSON.stringify({ itemId: item.id, sourcePokemonId }) }));
      pendingPcItemTransfer = null;
      pcItemMessage = sourceName ? `Moved ${item.name} from ${sourceName} to ${targetName}.` : `${targetName} is now holding ${item.name}.`;
    } catch (error) {
      pendingPcItemTransfer = null;
      pcItemMessage = error.message;
    } finally {
      gameBusy = false;
      render();
    }
  }

  async function unequipItem() {
    if (gameBusy || !selectedPcId) return;
    gameBusy = true;
    const pokemonName = mons[selectedPcId].name;
    try {
      applyGameState(await apiRequest(`/api/game/pokemon/${selectedPcId}/unequip`, { method: "POST", body: "{}" }));
      pcItemMessage = `${pokemonName}'s held item was returned to the Bag.`;
    } catch (error) {
      pcItemMessage = error.message;
    } finally {
      gameBusy = false;
      render();
    }
  }

  async function trainPokemon(item, options) {
    if (gameBusy) return;
    gameBusy = true;
    const previousId = selectedPcId;
    try {
      const next = await apiRequest(`/api/game/pokemon/${selectedPcId}/train`, { method: "POST", body: JSON.stringify({ itemId: item.id, options }) });
      applyGameState(next);
      if (!mons[selectedPcId]) {
        const expectedId = options.form || item.target;
        selectedPcId = mons[expectedId] ? expectedId : pcOrder.find((id) => mons[id]?.encounterFamilyId === pokemonContent.get(previousId)?.encounterFamilyId) || null;
      }
      pcItemMessage = `${item.name} used successfully.`;
      pcItemMode = false;
      pendingPcItemId = null;
    } catch (error) {
      pcItemMessage = error.message;
    } finally {
      gameBusy = false;
      render();
    }
  }

  function hasPendingTraining(mon = mons[selectedPcId]) {
    return !todayState.classic && Boolean(mon && trainingDraft && localTrainingQuote(mon).changed);
  }

  function pcDetailIds() {
    return [...[...team], ...pcOrder.filter((id) => !team.has(id))].filter((id) => mons[id]);
  }

  function navigatePcDetail(direction, skipConfirmation = false) {
    if (!selectedPcId || pcSwapMode || pcItemMode || pcSummaryMoveId || pcSummaryAbilityId || trainingMoveSlot !== null) return false;
    const ids = pcDetailIds();
    const nextId = ids[ids.indexOf(selectedPcId) + direction];
    if (!nextId) return false;
    if (!skipConfirmation && hasPendingTraining() && !window.confirm("Discard your pending training changes?")) return false;
    selectedPcId = nextId;
    pcSummaryMoveId = null;
    pcSummaryAbilityId = null;
    pcSwapMode = false;
    pcItemMode = false;
    pendingPcItemId = null;
    pendingPcItemTransfer = null;
    selectedNature = null;
    pcItemMessage = "";
    trainingDraft = null;
    trainingMoveSlot = null;
    trainingMoveSearch = "";
    trainingMessage = "";
    beginTraining(mons[selectedPcId]);
    render();
    return true;
  }

  function closePcDetail(skipConfirmation = false) {
    if (!skipConfirmation && hasPendingTraining() && !window.confirm("Discard your pending training changes?")) return false;
    selectedPcId = null;
    pcSummaryMoveId = null;
    pcSummaryAbilityId = null;
    pcSwapMode = false;
    pcItemMode = false;
    pendingPcItemId = null;
    pendingPcItemTransfer = null;
    selectedNature = null;
    trainingDraft = null;
    trainingMoveSlot = null;
    trainingMoveSearch = "";
    trainingMessage = "";
    render();
    return true;
  }

  function pcSheetPreview(id) {
    const trainingState = { trainingDraft, trainingMoveSlot, trainingMoveSearch, trainingMessage, trainingTransactionKey };
    try {
      beginTraining(mons[id]);
      const template = document.createElement("template");
      template.innerHTML = pcPokemonSheet(id);
      const preview = template.content.querySelector(".pokemon-sheet");
      preview.classList.add("pc-swipe-neighbor");
      preview.setAttribute("aria-hidden", "true");
      preview.inert = true;
      preview.querySelectorAll("[id]").forEach((element) => element.removeAttribute("id"));
      return preview;
    } finally {
      ({ trainingDraft, trainingMoveSlot, trainingMoveSearch, trainingMessage, trainingTransactionKey } = trainingState);
    }
  }

  function bindPcDetailSwipe() {
    const sheet = document.querySelector(".pokemon-sheet");
    const mobileSheet = window.matchMedia("(max-width: 520px), (max-width: 1000px) and (max-height: 520px)").matches;
    if (!sheet || !mobileSheet || pcSwapMode || pcItemMode || pcSummaryMoveId || pcSummaryAbilityId || trainingMoveSlot !== null) return;
    const backdrop = sheet.closest(".sheet-backdrop");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reducedMotion ? 0 : 240;
    let gesture = null;
    let touchGesture = null;
    let neighbor = null;
    let suppressClickUntil = 0;
    const interactiveSelector = "button, input, select, textarea, a, [contenteditable], .summary-move-backdrop";
    const allowsGesture = (target) => !target.closest(interactiveSelector)
      || Boolean(todayState.classic && target.closest(".classic-summary button"));
    const clearGestureStyles = () => {
      sheet.style.removeProperty("transition");
      sheet.style.removeProperty("transform");
      sheet.style.removeProperty("will-change");
      backdrop.style.removeProperty("--pc-backdrop-alpha");
      backdrop.style.removeProperty("--pc-backdrop-blur");
      backdrop.style.removeProperty("transition");
      neighbor?.remove();
      neighbor = null;
    };
    const settle = (sheetTransform, neighborTransform, after, preserveUntilRemoval = false) => {
      const transition = duration ? `transform ${duration}ms cubic-bezier(.22,.8,.24,1)` : "none";
      sheet.style.transition = transition;
      sheet.style.transform = sheetTransform;
      if (neighbor) {
        neighbor.style.transition = transition;
        neighbor.style.transform = neighborTransform;
      }
      window.setTimeout(() => {
        if (!preserveUntilRemoval) clearGestureStyles();
        after?.();
      }, duration);
    };
    const addNeighbor = (direction) => {
      const ids = pcDetailIds();
      const targetId = ids[ids.indexOf(selectedPcId) + direction];
      if (!targetId) return null;
      neighbor = pcSheetPreview(targetId);
      const bounds = sheet.getBoundingClientRect();
      Object.assign(neighbor.style, {
        top: `${bounds.top}px`,
        left: `${bounds.left}px`,
        width: `${bounds.width}px`,
        height: `${bounds.height}px`,
        transform: `translate3d(${direction * (bounds.width + 12)}px, 0, 0)`,
      });
      backdrop.append(neighbor);
      return targetId;
    };
    const canDragClosedFrom = (target) => {
      if (!allowsGesture(target) || sheet.scrollTop > 1 || backdrop.scrollTop > 1) return false;
      const scrollRegion = target.closest(".training-scroll, .pc-detail-panel");
      return !scrollRegion || scrollRegion.scrollTop <= 1;
    };
    const updateVerticalDrag = (offset) => {
      const progress = Math.min(1, offset / Math.max(1, sheet.getBoundingClientRect().height * .7));
      sheet.style.transform = `translate3d(0, ${offset}px, 0)`;
      backdrop.style.setProperty("--pc-backdrop-alpha", String(.38 * (1 - progress)));
      backdrop.style.setProperty("--pc-backdrop-blur", `${4 * (1 - progress)}px`);
    };
    const finishVerticalDrag = ({ deltaY, velocityY, sheetTop }) => {
      const height = sheet.getBoundingClientRect().height;
      const commits = deltaY >= height * .25 || velocityY >= .65;
      backdrop.style.transition = duration ? `background-color ${duration}ms ease, backdrop-filter ${duration}ms ease` : "none";
      if (commits && (!hasPendingTraining() || window.confirm("Discard your pending training changes?"))) {
        backdrop.style.setProperty("--pc-backdrop-alpha", "0");
        backdrop.style.setProperty("--pc-backdrop-blur", "0px");
        const offscreenOffset = Math.max(Math.max(0, deltaY), window.innerHeight - sheetTop + 24);
        settle(`translate3d(0, ${offscreenOffset}px, 0)`, "none", () => closePcDetail(true), true);
      } else {
        backdrop.style.removeProperty("--pc-backdrop-alpha");
        backdrop.style.removeProperty("--pc-backdrop-blur");
        settle("translate3d(0, 0, 0)", "none");
      }
    };
    sheet.addEventListener("click", (event) => {
      if (!event.detail || performance.now() > suppressClickUntil) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    sheet.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" || event.isPrimary === false) return;
      if (!allowsGesture(event.target)) return;
      suppressClickUntil = 0;
      gesture = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        lastTime: performance.now(),
        velocityX: 0,
        velocityY: 0,
        axis: null,
        direction: 0,
        targetId: null,
        canClose: canDragClosedFrom(event.target),
        pointerType: event.pointerType,
        sheetTop: sheet.getBoundingClientRect().top,
      };
      sheet.style.willChange = "transform";
    });
    sheet.addEventListener("pointermove", (event) => {
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      const deltaX = event.clientX - gesture.x;
      const deltaY = event.clientY - gesture.y;
      const now = performance.now();
      const elapsed = Math.max(1, now - gesture.lastTime);
      gesture.velocityX = (event.clientX - gesture.lastX) / elapsed;
      gesture.velocityY = (event.clientY - gesture.lastY) / elapsed;
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
      gesture.lastTime = now;
      if (!gesture.axis && Math.hypot(deltaX, deltaY) >= 8) {
        if (gesture.canClose && deltaY > 0 && Math.abs(deltaY) > Math.abs(deltaX)) {
          gesture.axis = gesture.pointerType === "touch" ? "touch-vertical" : "vertical";
        } else if (Math.abs(deltaX) > Math.abs(deltaY)) {
          gesture.axis = "horizontal";
          if (gesture.pointerType !== "touch") sheet.setPointerCapture(event.pointerId);
          gesture.direction = deltaX < 0 ? 1 : -1;
          gesture.targetId = addNeighbor(gesture.direction);
        }
      }
      if (gesture.axis === "horizontal") {
        event.preventDefault();
        const bounds = sheet.getBoundingClientRect();
        const offset = gesture.targetId ? deltaX : deltaX * .2;
        sheet.style.transform = `translate3d(${offset}px, 0, 0)`;
        if (neighbor) neighbor.style.transform = `translate3d(${offset + gesture.direction * (bounds.width + 12)}px, 0, 0)`;
      } else if (gesture.axis === "vertical") {
        event.preventDefault();
        updateVerticalDrag(Math.max(0, deltaY));
      }
    });
    sheet.addEventListener("pointerup", (event) => {
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      const deltaX = event.clientX - gesture.x;
      const deltaY = event.clientY - gesture.y;
      const finished = gesture;
      gesture = null;
      if (finished.axis) suppressClickUntil = performance.now() + 350;
      if (finished.axis === "horizontal") {
        const width = sheet.getBoundingClientRect().width;
        const commits = finished.targetId && Math.sign(deltaX || -finished.direction) === -finished.direction
          && (Math.abs(deltaX) >= width * .22 || Math.abs(finished.velocityX) >= .55);
        if (commits && (!hasPendingTraining() || window.confirm("Discard your pending training changes?"))) {
          settle(`translate3d(${-finished.direction * (width + 12)}px, 0, 0)`, "translate3d(0, 0, 0)", () => navigatePcDetail(finished.direction, true));
        } else {
          settle("translate3d(0, 0, 0)", `translate3d(${finished.direction * (width + 12)}px, 0, 0)`);
        }
      } else if (finished.axis === "vertical") {
        finishVerticalDrag({ deltaY, velocityY: finished.velocityY, sheetTop: finished.sheetTop });
      } else if (finished.axis === "touch-vertical") {
        // Touch events retain control of vertical drags after the browser cancels pointer tracking.
      } else {
        clearGestureStyles();
      }
    });
    sheet.addEventListener("pointercancel", () => {
      if (!gesture) return;
      if (gesture.axis === "touch-vertical") {
        gesture = null;
        return;
      }
      const direction = gesture.direction;
      const width = sheet.getBoundingClientRect().width;
      gesture = null;
      settle("translate3d(0, 0, 0)", direction ? `translate3d(${direction * (width + 12)}px, 0, 0)` : "none");
    });
    sheet.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1 || !canDragClosedFrom(event.target)) return;
      const touch = event.touches[0];
      touchGesture = {
        identifier: touch.identifier,
        x: touch.clientX,
        y: touch.clientY,
        lastY: touch.clientY,
        lastTime: performance.now(),
        velocityY: 0,
        active: false,
        sheetTop: sheet.getBoundingClientRect().top,
      };
    }, { passive: true });
    sheet.addEventListener("touchmove", (event) => {
      if (!touchGesture) return;
      const touch = [...event.touches].find((candidate) => candidate.identifier === touchGesture.identifier);
      if (!touch) return;
      const deltaX = touch.clientX - touchGesture.x;
      const deltaY = touch.clientY - touchGesture.y;
      if (!touchGesture.active && deltaY >= 8 && Math.abs(deltaY) > Math.abs(deltaX)) touchGesture.active = true;
      if (!touchGesture.active) return;
      event.preventDefault();
      const now = performance.now();
      touchGesture.velocityY = (touch.clientY - touchGesture.lastY) / Math.max(1, now - touchGesture.lastTime);
      touchGesture.lastY = touch.clientY;
      touchGesture.lastTime = now;
      sheet.style.willChange = "transform";
      updateVerticalDrag(Math.max(0, deltaY));
    }, { passive: false });
    sheet.addEventListener("touchend", (event) => {
      if (!touchGesture) return;
      const touch = [...event.changedTouches].find((candidate) => candidate.identifier === touchGesture.identifier);
      const finished = touchGesture;
      touchGesture = null;
      if (!finished.active || !touch) return;
      suppressClickUntil = performance.now() + 350;
      finishVerticalDrag({ deltaY: Math.max(0, touch.clientY - finished.y), velocityY: finished.velocityY, sheetTop: finished.sheetTop });
    });
    sheet.addEventListener("touchcancel", () => {
      if (!touchGesture) return;
      const active = touchGesture.active;
      touchGesture = null;
      if (active) finishVerticalDrag({ deltaY: 0, velocityY: 0, sheetTop: sheet.getBoundingClientRect().top });
    });
  }

  async function applyTraining() {
    const mon = mons[selectedPcId];
    if (gameBusy || !mon || !trainingDraft) return;
    const quote = localTrainingQuote(mon);
    if (!quote.changed || quote.total > balance) return;
    gameBusy = true;
    trainingMessage = "";
    const targetSpeciesId = trainingDraft.speciesId;
    try {
      const result = await apiRequest(`/api/game/pokemon/${selectedPcId}/training/apply`, {
        method: "POST",
        body: JSON.stringify({ build: trainingDraft, expectedCost: quote.total, idempotencyKey: trainingTransactionKey }),
      });
      applyGameState(result.state);
      selectedPcId = mons[targetSpeciesId] ? targetSpeciesId : selectedPcId;
      beginTraining(mons[selectedPcId]);
      trainingMessage = `Training applied for ₽${quote.total.toLocaleString()}.`;
    } catch (error) {
      trainingMessage = error.message;
    } finally {
      gameBusy = false;
      render();
    }
  }

  function addInfoInteractions(element, html, inspectOnly = false) {
    if (inspectOnly) {
      const show = () => showTooltip(element, html());
      element.addEventListener("mouseenter", show);
      element.addEventListener("mouseleave", hideTooltip);
      element.addEventListener("focus", show);
      element.addEventListener("blur", hideTooltip);
      element.addEventListener("click", () => toggleTooltip(element, html()));
      return;
    }
    let timer = null;
    let held = false;
    const start = (event) => {
      held = false;
      timer = setTimeout(() => {
        held = true;
        element.dataset.held = "true";
        element.classList.add("hold-active");
        showTooltip(element, html());
        if (navigator.vibrate) navigator.vibrate(18);
      }, 430);
      if (event.pointerType === "mouse") showTooltip(element, html());
    };
    const end = () => {
      clearTimeout(timer);
      element.classList.remove("hold-active");
      if (held) setTimeout(hideTooltip, 90);
    };
    element.addEventListener("pointerdown", start);
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
    element.addEventListener("pointerleave", () => { clearTimeout(timer); if (!held) hideTooltip(); });
    element.addEventListener("mouseenter", () => showTooltip(element, html()));
    element.addEventListener("mouseleave", hideTooltip);
    element.addEventListener("click", (event) => {
      if (element.dataset.held === "true") {
        event.preventDefault();
        event.stopImmediatePropagation();
        delete element.dataset.held;
      }
    }, true);
  }

  function updateTrainerPlacement(key) {
    const output = app.querySelector("[data-trainer-placement]");
    if (!output) return;
    let [x = 0, y = 0, scale = 100] = (localStorage.getItem(trainerPlacementKey) || "").split(",").filter(Boolean).map(Number);
    if (key === "a") x--;
    if (key === "d") x++;
    if (key === "w") y--;
    if (key === "s") y++;
    if (key === "arrowup") scale = Math.min(400, scale + 1);
    if (key === "arrowdown") scale = Math.max(10, scale - 1);
    if (key === "home") [x, y, scale] = [0, 0, 100];
    if (key) localStorage.setItem(trainerPlacementKey, `${x},${y},${scale}`);
    const image = app.querySelector(".lead-arena .trainer");
    image.style.translate = `${x}px ${y}px`;
    image.style.scale = String(scale / 100);
    output.value = `X: ${x}px, Y: ${y}px, Scale: ${scale}%`;
  }

  if (placeTrainer) document.addEventListener("keydown", (event) => {
    if (route !== "lead" || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey
      || event.target.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
    const key = event.key.toLowerCase();
    if (!["w", "a", "s", "d", "arrowup", "arrowdown", "home"].includes(key)) return;
    event.preventDefault();
    updateTrainerPlacement(key);
  });

  function bind() {
    alignBattleSprites();
    if (placeTrainer && route === "lead") updateTrainerPlacement();
    const pcBox = app.querySelector(".classic-pc-stage .pc-box");
    if (pcBox) pcBox.scrollTop = pcBoxScrollTop;
    const typeCounts = app.querySelector("[data-type-counts]");
    app.querySelector("[data-open-type-counts]")?.addEventListener("click", () => typeCounts.showModal());
    typeCounts?.addEventListener("click", (event) => {
      if (event.target === typeCounts) typeCounts.close();
    });
    const encounterList = document.querySelector(".encounter-list");
    if (encounterList) {
      const restoredScrollTop = encounterListScrollTop;
      encounterList.scrollTop = restoredScrollTop;
      requestAnimationFrame(() => {
        if (encounterList.isConnected) encounterList.scrollTop = restoredScrollTop;
      });
      encounterList.addEventListener("scroll", () => {
        encounterListScrollTop = encounterList.scrollTop;
      }, { passive: true });
      encounterList.addEventListener("wheel", (event) => {
        if (!event.deltaY) return;
        const previousScrollTop = encounterList.scrollTop;
        encounterList.scrollTop += event.deltaY;
        if (encounterList.scrollTop !== previousScrollTop) event.preventDefault();
      }, { passive: false });
    }
    const shopList = document.querySelector(".shop-list");
    if (shopList) {
      shopList.scrollTop = martListScrollTop;
      shopList.addEventListener("scroll", () => {
        martListScrollTop = shopList.scrollTop;
      }, { passive: true });
    }
    const leaderboardContent = document.querySelector(".leaderboard-content");
    if (leaderboardContent) {
      const restoredScrollTop = leaderboardScrollTop;
      leaderboardContent.scrollTop = restoredScrollTop;
      requestAnimationFrame(() => {
        if (leaderboardContent.isConnected) leaderboardContent.scrollTop = restoredScrollTop;
      });
      leaderboardContent.addEventListener("scroll", () => {
        if (leaderboardContent.isConnected && !leaderboardResultId && !leaderboardScrollCaptureLocked) leaderboardScrollTop = leaderboardContent.scrollTop;
      }, { passive: true });
    }
    document.querySelector("[data-toggle-theme]")?.addEventListener("click", (event) => {
      theme = theme === "dark" ? "light" : "dark";
      localStorage.setItem("nuzzleTheme", theme);
      event.currentTarget.setAttribute("aria-checked", String(theme === "dark"));
      event.currentTarget.setAttribute("aria-label", `Use ${theme === "dark" ? "light" : "dark"} mode`);
      applyTheme();
    });
    document.querySelector("[data-open-account]")?.addEventListener("click", () => {
      resetAuthDialog();
      authOpen = true;
      authMode = currentUser?.isGuest ? "guest" : "login";
      authError = "";
      avatarPickerOpen = false;
      avatarQuery = "";
      avatarError = "";
      pendingRoute = null;
      render();
      requestAnimationFrame(() => document.querySelector(currentUser?.isGuest ? "[data-guest-login]" : currentUser ? "[data-logout]" : "#auth-username")?.focus({ preventScroll: true }));
    });
    document.querySelectorAll("[data-close-auth]").forEach((element) => element.addEventListener("click", (event) => {
      if (element.classList.contains("auth-backdrop") && event.target !== element) return;
      authOpen = false;
      avatarPickerOpen = false;
      avatarQuery = "";
      resetAuthDialog();
      pendingRoute = null;
      render();
    }));
    document.querySelector("[data-auth-mode]")?.addEventListener("click", (event) => {
      authMode = event.currentTarget.dataset.authMode;
      authError = "";
      render();
      requestAnimationFrame(() => document.querySelector("#auth-username")?.focus({ preventScroll: true }));
    });
    document.querySelector("[data-guest-register]")?.addEventListener("click", () => {
      authMode = "register";
      authError = "";
      render();
      requestAnimationFrame(() => document.querySelector("#auth-username")?.focus({ preventScroll: true }));
    });
    document.querySelector("[data-guest-login]")?.addEventListener("click", () => {
      authMode = "login";
      authError = "";
      render();
      requestAnimationFrame(() => document.querySelector("#auth-username")?.focus({ preventScroll: true }));
    });
    document.querySelector("[data-auth-form]")?.addEventListener("submit", (event) => {
      event.preventDefault();
      void submitAuth(event.currentTarget);
    });
    document.querySelector("[data-logout]")?.addEventListener("click", () => void logout());
    document.querySelector("[data-dismiss-welcome]")?.addEventListener("click", () => void dismissWelcome());
    document.querySelector("[data-edit-avatar]")?.addEventListener("click", () => {
      avatarPickerOpen = true;
      avatarQuery = "";
      avatarError = "";
      render();
      void loadAvatarSprites();
    });
    document.querySelector("[data-cancel-avatar]")?.addEventListener("click", () => {
      avatarPickerOpen = false;
      avatarQuery = "";
      avatarError = "";
      render();
      requestAnimationFrame(() => document.querySelector("[data-edit-avatar]")?.focus({ preventScroll: true }));
    });
    const avatarSearch = document.querySelector("[data-avatar-search]");
    avatarSearch?.addEventListener("input", () => {
      avatarQuery = avatarSearch.value;
      const grid = document.querySelector("[data-avatar-grid]");
      if (grid) grid.innerHTML = avatarChoices();
    });
    document.querySelector("[data-avatar-grid]")?.addEventListener("click", (event) => {
      const choice = event.target.closest("[data-avatar-sprite]");
      if (!choice) return;
      void selectAvatar(choice.dataset.avatarSprite);
    });
    document.querySelectorAll("[data-route]").forEach((button) => button.addEventListener("click", () => {
      const requestedRoute = button.dataset.route;
      if (requestedRoute === "builder" && route === "home") {
        boardFilter = null;
        boardQuery = "";
        boardPickingReplacement = false;
      }
      if (!currentUser && requestedRoute !== "home") {
        openAuth(requestedRoute);
        return;
      }
      let nextRoute = requestedRoute === "lead" && battleState && !battleState.ended && !placeTrainer ? "battle" : requestedRoute;
      if (nextRoute !== "battle") {
        battleLogExpanded = false;
        battleReferenceOpen = false;
        battleSelection = null;
      }
      if (nextRoute === "config" && !currentUser?.isAdmin) nextRoute = "settings";
      if (route === "encounters" && nextRoute !== "encounters") {
        encounterPreview = null;
        if (todayState.classic) purchaseMessage = "";
        encountersRevealedThisVisit = new Set();
        encounterListScrollTop = 0;
      }
      if (route === "mart" && nextRoute !== "mart") {
        martSheetItemId = null;
        martSheetMode = null;
        martListScrollTop = 0;
      }
      if (route === "leaderboard" && nextRoute !== "leaderboard") {
        classicLeaderboardTab = 0;
        leaderboardScrollTop = 0;
        streakRecordOpen = false;
        leaderboardResultId = null;
        leaderboardResult = null;
        leaderboardResultLoading = false;
        leaderboardResultError = "";
        leaderboardResultRequest++;
      }
      if (nextRoute !== "pc") {
        pcBoxScrollTop = 0;
        selectedPcId = null;
        pcSummaryMoveId = null;
        pcSummaryAbilityId = null;
      }
      moreCardOpen = null;
      if (nextRoute !== "config") {
        trainerFormOpen = false;
        trainerEditingId = null;
        trainerQueueScrollTop = 0;
      }
      route = nextRoute;
      const opensFinishedResult = route === "battle" && battleState?.ended;
      if (opensFinishedResult) resultOverlayOpen = true;
      if (route === "lead") selectedLeadId = null;
      if (route === "mart") purchaseMessage = "";
      render();
      scrollTo(0, 0);
      if (opensFinishedResult && battleState.winner === "Player") void refreshVictoryStanding();
      if (route === "config" && !adminConfig) void loadAdminConfig();
      if (route === "leaderboard") void loadLeaderboard();
      if (route === "achievements") void loadAchievements();
    }));
    document.querySelectorAll("[data-open-more-card]").forEach((button) => button.addEventListener("click", () => {
      moreCardOpen = button.dataset.openMoreCard;
      render();
      requestAnimationFrame(() => document.querySelector(".more-card .auth-close")?.focus({ preventScroll: true }));
    }));
    document.querySelectorAll("[data-confirmation-setting]").forEach((input) => input.addEventListener("change", () => {
      const type = input.dataset.confirmationSetting;
      battleConfirmations[type] = input.checked;
      localStorage.setItem(`nuzzle-confirm-${type}`, input.checked ? "on" : "off");
    }));
    document.querySelectorAll("[data-close-more-card]").forEach((element) => element.addEventListener("click", (event) => {
      if (element.classList.contains("more-card-backdrop") && event.target !== element) return;
      const trigger = moreCardOpen;
      moreCardOpen = null;
      render();
      requestAnimationFrame(() => document.querySelector(`[data-open-more-card="${trigger}"]`)?.focus({ preventScroll: true }));
    }));
    if (route === "config") bindTrainerForm();
    document.querySelectorAll("[data-remove-trainer]").forEach((button) => button.addEventListener("click", () => void removeTrainer(button.dataset.removeTrainer)));
    document.querySelectorAll("[data-move-trainer]").forEach((button) => button.addEventListener("click", () => {
      const ids = (adminConfig?.queue || []).map((trainer) => trainer.id);
      const from = ids.indexOf(button.dataset.moveTrainer);
      const to = button.dataset.direction === "up" ? from - 1 : from + 1;
      if (from < 0 || to < 0 || to >= ids.length) return;
      ids.splice(to, 0, ids.splice(from, 1)[0]);
      void persistTrainerOrder(ids);
    }));
    document.querySelectorAll("[data-select-lead]").forEach((button) => button.addEventListener("click", () => {
      selectedLeadId = button.dataset.selectLead;
      document.querySelectorAll("[data-select-lead]").forEach((choice) => {
        const selected = choice.dataset.selectLead === selectedLeadId;
        choice.classList.toggle("selected", selected);
        choice.setAttribute("aria-pressed", String(selected));
      });
      const details = document.querySelector("[data-lead-details]");
      if (details) details.innerHTML = leadDetails(selectedLeadId);
      document.querySelector("[data-start-battle]")?.removeAttribute("disabled");
    }));
    document.querySelector("[data-start-battle]")?.addEventListener("click", startBattle);
    for (const type of ["move", "switch"]) {
      document.querySelectorAll(`[data-battle-${type}]`).forEach((button) => button.addEventListener("click", () => {
        if (battleLoading || battleAnimating || battleState.ended) return;
        const action = { type, slot: Number(button.getAttribute(`data-battle-${type}`)) };
        if (!todayState.classic || !battleConfirmations[type]) {
          void submitBattleChoice(action);
          return;
        }
        battleSelection = { ...action, rqid: battleState.rqid };
        render();
      }));
    }
    document.querySelector("[data-open-reference]")?.addEventListener("click", () => {
      battleReferenceOpen = true;
      render();
    });
    const battlePopup = document.querySelector("[data-battle-dialog]");
    if (battlePopup) {
      const trigger = battleLogExpanded ? "[data-toggle-battle-log]" : battleReferenceOpen ? "[data-open-reference]" : `[data-battle-${battleSelection.type}="${battleSelection.slot}"]`;
      battlePopup.querySelector("[data-close-battle-dialog]").addEventListener("click", () => battlePopup.close());
      battlePopup.addEventListener("click", (event) => { if (event.target === battlePopup) battlePopup.close(); });
      battlePopup.addEventListener("close", () => {
        if (!battlePopup.isConnected) return;
        battleLogExpanded = false;
        battleReferenceOpen = false;
        battleSelection = null;
        render();
        document.querySelector(trigger)?.focus({ preventScroll: true });
      });
      battlePopup.querySelector("[data-confirm-battle-action]")?.addEventListener("click", () => {
        if (battleSelection?.rqid !== battleState.rqid) return;
        const { type, slot } = battleSelection;
        battleSelection = null;
        void submitBattleChoice({ type, slot });
      });
      const referenceTip = battlePopup.querySelector("#battle-reference-tip");
      battlePopup.addEventListener("pointerdown", (event) => {
        if (referenceTip && !event.target.closest("[data-reference-mon]")) dismissTooltip(referenceTip);
      });
      battlePopup.querySelectorAll("[data-reference-mon]").forEach((button) => {
        const [side, index] = button.dataset.referenceMon.split(":");
        const info = () => monTip(battleState.reference[side][Number(index)]);
        button.addEventListener("click", () => toggleTooltip(button, info(), referenceTip));
        button.addEventListener("focus", () => { if (button.matches(":focus-visible")) showTooltip(button, info(), referenceTip); });
        button.addEventListener("blur", () => dismissTooltip(referenceTip));
      });
      battlePopup.showModal();
    }
    document.querySelector("[data-forfeit-battle]")?.addEventListener("click", () => {
      if (todayState.classic && !window.confirm("Forfeit today’s battle? This wipes your run. A fresh run starts tomorrow.")) return;
      void forfeitBattle();
    });
    document.querySelector("[data-open-result]")?.addEventListener("click", () => {
      resultOverlayOpen = true;
      render();
      if (battleState?.winner === "Player") void refreshVictoryStanding();
    });
    document.querySelector("[data-result-line]")?.addEventListener("change", (event) => {
      const result = route === "leaderboard" ? leaderboardResult : battleState;
      const line = result.nuzzleLines[Number(event.target.value)];
      document.querySelector("[data-nuzzle-result-board]").innerHTML = nuzzleResultBoard(result, line);
    });
    document.querySelectorAll("[data-close-result]").forEach((element) => element.addEventListener("click", (event) => {
      if (element.classList.contains("result-backdrop") && event.target !== element) return;
      resultOverlayOpen = false;
      victoryStandingRequest++;
      victoryStandingLoading = false;
      render();
      requestAnimationFrame(() => document.querySelector("[data-open-result]")?.focus({ preventScroll: true }));
    }));
    document.querySelector("[data-open-streak-record]")?.addEventListener("click", () => {
      streakRecordOpen = true;
      render();
      document.querySelector(".streak-record-modal .result-close")?.focus({ preventScroll: true });
    });
    document.querySelectorAll("[data-close-streak-record]").forEach((element) => element.addEventListener("click", (event) => {
      if (event.target === element) closeStreakRecord();
    }));
    document.querySelectorAll(".streak-record-modal [data-leaderboard-mon]").forEach((button) => {
      const record = leaderboardStreakRecord();
      const battle = record?.loss || record?.lastWin;
      addInfoInteractions(button, () => monTip(battle?.team[Number(button.dataset.leaderboardMon)]), true);
    });
    document.querySelectorAll("[data-leaderboard-result]").forEach((row) => {
      const entry = leaderboardData?.entries?.find((candidate) => candidate.battleId === row.dataset.leaderboardResult);
      if (!entry) return;
      row.addEventListener("click", (event) => {
        if (!event.target.closest("[data-leaderboard-mon]")) void openLeaderboardResult(entry);
      });
      row.querySelectorAll("[data-leaderboard-mon]").forEach((button) => {
        addInfoInteractions(button, () => monTip(entry.team[Number(button.dataset.leaderboardMon)]), true);
      });
    });
    document.querySelectorAll("[data-close-leaderboard-result]").forEach((element) => element.addEventListener("click", (event) => {
      if (element.classList.contains("result-backdrop") && event.target !== element) return;
      closeLeaderboardResult();
    }));
    document.querySelectorAll("[data-result-mon]").forEach((button) => {
      const [side, index] = button.dataset.resultMon.split(":");
      addInfoInteractions(button, () => monTip(leaderboardResult?.[side].team[Number(index)]), true);
    });
    document.querySelector("[data-reset-daily-battle]")?.addEventListener("click", resetDailyBattle);
    document.querySelector("[data-wipe-me]")?.addEventListener("click", wipeMe);
    document.querySelector("[data-toggle-battle-log]")?.addEventListener("click", () => {
      battleLogExpanded = !battleLogExpanded;
      render();
      if (!todayState.classic) requestAnimationFrame(() => document.querySelector("[data-toggle-battle-log]")?.focus());
    });
    const battleLog = document.querySelector("[data-battle-log]");
    if (battleLog) {
      battleLog.addEventListener("scroll", () => {
        battleLogScrollTop = battleLog.scrollTop;
        battleLogFollow = battleLog.scrollHeight - battleLog.scrollTop - battleLog.clientHeight < 24;
        if (battleLogFollow) {
          battleLogHasNew = false;
          const newEvents = app.querySelector("[data-battle-log-new]");
          if (newEvents) newEvents.hidden = true;
        }
      }, { passive: true });
      requestAnimationFrame(() => {
        battleLog.scrollTop = battleLogFollow ? battleLog.scrollHeight : battleLogScrollTop;
      });
    }
    document.querySelector("[data-battle-log-new]")?.addEventListener("click", () => {
      const log = document.querySelector("[data-battle-log]");
      if (!log) return;
      battleLogFollow = true;
      battleLogHasNew = false;
      log.scrollTop = log.scrollHeight;
      render();
    });
    document.querySelectorAll("[data-encounter]").forEach((button) => button.addEventListener("click", () => void updateEncounter(Number(button.dataset.encounter))));
    document.querySelectorAll("[data-encounter-choice]").forEach((button) => button.addEventListener("click", () => {
      const [slot, candidateIndex] = button.dataset.encounterChoice.split("-").map(Number);
      void updateEncounter(slot, candidateIndex);
    }));
    if (todayState.classic && route === "encounters") bindClassicEncounters();
    const bindShopRows = () => {
      document.querySelectorAll("[data-open-purchase]").forEach((button) => button.addEventListener("click", () => {
        martSheetItemId = button.dataset.openPurchase;
        martSheetMode = "buy";
        render();
        requestAnimationFrame(() => document.querySelector("[data-purchase-form] button[type='submit']")?.focus({ preventScroll: true }));
      }));
    };
    document.querySelectorAll("[data-shop-group]").forEach((button) => button.addEventListener("click", () => {
      if (button.dataset.shopGroup === activeShopGroup) return;
      activeShopGroup = button.dataset.shopGroup;
      martSearch = "";
      purchaseMessage = "";
      document.querySelector(".purchase-message").textContent = "";
      document.querySelector(".shop-segments").dataset.activeIndex = itemGroupOrder.indexOf(activeShopGroup);
      document.querySelectorAll("[data-shop-group]").forEach((tab) => {
        const selected = tab.dataset.shopGroup === activeShopGroup;
        tab.classList.toggle("selected", selected);
        tab.setAttribute("aria-selected", String(selected));
      });
      const shopList = document.querySelector(".shop-list");
      shopList.setAttribute("aria-labelledby", button.id);
      shopList.innerHTML = shopRows();
      const search = document.querySelector("[data-mart-search]");
      if (search) search.value = "";
      const count = document.querySelector("[data-mart-search-count]");
      const itemCount = shopItems.filter((item) => item.group === activeShopGroup).length;
      if (count) count.textContent = `${itemCount} matching item${itemCount === 1 ? "" : "s"}`;
      martListScrollTop = 0;
      shopList.scrollTop = 0;
      bindShopRows();
    }));
    bindShopRows();
    document.querySelector("[data-mart-search]")?.addEventListener("input", (event) => {
      martSearch = event.currentTarget.value;
      const query = martSearch.trim().toLowerCase();
      let matchCount = 0;
      document.querySelectorAll("[data-mart-search-text]").forEach((row) => {
        const matches = !query || row.dataset.martSearchText.includes(query);
        row.hidden = !matches;
        if (matches) matchCount++;
      });
      const empty = document.querySelector("[data-mart-search-empty]");
      if (empty) empty.hidden = matchCount > 0;
      const count = document.querySelector("[data-mart-search-count]");
      if (count) count.textContent = `${matchCount} matching item${matchCount === 1 ? "" : "s"}`;
    });
    document.querySelectorAll("[data-close-mart-sheet]").forEach((element) => element.addEventListener("click", (event) => {
      if (element.classList.contains("mart-sheet-backdrop") && event.target !== element) return;
      martSheetItemId = null;
      martSheetMode = null;
      render();
    }));
    document.querySelector("[data-purchase-form]")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const item = shopItems.find((candidate) => candidate.id === event.currentTarget.dataset.purchaseForm);
      if (item) void purchaseItem(item);
    });
    const bindVisitMart = () => document.querySelector("[data-visit-mart]")?.addEventListener("click", (event) => {
      activeShopGroup = event.currentTarget.dataset.visitMart;
      purchaseMessage = "";
      route = "mart";
      render();
      scrollTo(0, 0);
    });
    document.querySelectorAll("[data-bag-group]").forEach((button) => button.addEventListener("click", () => {
      if (button.dataset.bagGroup === activeBagGroup) return;
      activeBagGroup = button.dataset.bagGroup;
      bagSearch = "";
      const segments = document.querySelector(".bag-segments");
      segments.dataset.activeIndex = itemGroupOrder.indexOf(activeBagGroup);
      document.querySelectorAll("[data-bag-group]").forEach((tab) => {
        const selected = tab.dataset.bagGroup === activeBagGroup;
        tab.classList.toggle("selected", selected);
        tab.setAttribute("aria-selected", String(selected));
      });
      const bagPanel = document.querySelector(".bag-contents");
      bagPanel.setAttribute("aria-labelledby", button.id);
      bagPanel.innerHTML = bagContents();
      const search = document.querySelector("[data-bag-search]");
      if (search) search.value = "";
      const count = document.querySelector("[data-bag-search-count]");
      const itemCount = shopItems.filter((item) => item.group === activeBagGroup && inventory[item.id]).length;
      if (count) count.textContent = `${itemCount} matching item${itemCount === 1 ? "" : "s"}`;
      bindVisitMart();
    }));
    bindVisitMart();
    document.querySelector("[data-bag-search]")?.addEventListener("input", (event) => {
      bagSearch = event.currentTarget.value;
      const query = bagSearch.trim().toLowerCase();
      let matchCount = 0;
      document.querySelectorAll("[data-bag-search-text]").forEach((row) => {
        const matches = !query || row.dataset.bagSearchText.includes(query);
        row.hidden = !matches;
        if (matches) matchCount++;
      });
      const empty = document.querySelector("[data-bag-search-empty]");
      if (empty) empty.hidden = matchCount > 0;
      const count = document.querySelector("[data-bag-search-count]");
      if (count) count.textContent = `${matchCount} matching item${matchCount === 1 ? "" : "s"}`;
    });
    document.querySelectorAll("[data-pc-detail]").forEach((button) => button.addEventListener("click", () => { selectedPcId = button.dataset.pcDetail; pcDetailView = "summary"; pcSummaryMoveId = null; pcSummaryAbilityId = null; pcSwapMode = false; pcItemMode = false; pendingPcItemId = null; pendingPcItemTransfer = null; selectedNature = null; pcItemMessage = ""; trainingDraft = null; trainingMoveSlot = null; trainingMessage = ""; beginTraining(mons[selectedPcId]); render(); }));
    bindPcDetailSwipe();
    if (todayState.classic && selectedPcId) {
      bindBuildPickers(mons[selectedPcId]);
      bindPokemonNickname(mons[selectedPcId]);
    }
    document.querySelectorAll("[data-close-pc-sheet]").forEach((element) => element.addEventListener("click", (event) => {
      if (element.classList.contains("sheet-backdrop") && event.target !== element) return;
      closePcDetail();
    }));
    document.querySelectorAll("[data-summary-move]").forEach((button) => button.addEventListener("click", () => { pcSummaryMoveId = button.dataset.summaryMove; render(); }));
    document.querySelectorAll("[data-close-summary-move]").forEach((element) => element.addEventListener("click", (event) => {
      if (element.classList.contains("summary-move-backdrop") && event.target !== element) return;
      pcSummaryMoveId = null;
      render();
    }));
    document.querySelectorAll("[data-summary-ability]").forEach((button) => button.addEventListener("click", () => { pcSummaryAbilityId = button.dataset.summaryAbility; render(); }));
    document.querySelectorAll("[data-select-summary-ability]").forEach((button) => button.addEventListener("click", () => {
      trainingDraft.ability = button.dataset.selectSummaryAbility;
      pcSummaryAbilityId = null;
      render();
    }));
    document.querySelectorAll("[data-close-summary-ability]").forEach((element) => element.addEventListener("click", (event) => {
      if (element.classList.contains("summary-move-backdrop") && event.target !== element) return;
      pcSummaryAbilityId = null;
      render();
    }));
    document.querySelector("[data-open-pc-items]")?.addEventListener("click", () => {
      pcSwapMode = false;
      pcItemMode = true;
      pendingPcItemId = null;
      pendingPcItemTransfer = null;
      selectedNature = null;
      pcItemMessage = "";
      render();
    });
    document.querySelectorAll("[data-pc-item]").forEach((button) => button.addEventListener("click", () => {
      const item = shopItems.find((candidate) => candidate.id === button.dataset.pcItem);
      if (!item || !inventory[item.id]) return;
      if (item.group !== "Held Items") {
        pendingPcItemId = item.id;
        selectedNature = null;
        render();
        return;
      }
      const holders = itemHolders(item.id, selectedPcId);
      if ((inventory[item.id] || 0) - holders.length < 1 && holders.length) {
        pendingPcItemTransfer = { itemId: item.id };
        pcItemMessage = "";
        render();
        return;
      }
      void equipItem(item);
    }));
    document.querySelectorAll("[data-confirm-pc-transfer]").forEach((button) => button.addEventListener("click", () => {
      const item = shopItems.find((candidate) => candidate.id === pendingPcItemTransfer?.itemId);
      if (item) void equipItem(item, button.dataset.confirmPcTransfer);
    }));
    document.querySelector("[data-cancel-pc-transfer]")?.addEventListener("click", () => { pendingPcItemTransfer = null; render(); });
    document.querySelector("[data-pc-unequip]")?.addEventListener("click", () => void unequipItem());
    document.querySelector("[data-train-form]")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const item = shopItems.find((candidate) => candidate.id === event.currentTarget.dataset.itemId);
      const fields = new FormData(event.currentTarget);
      const options = Object.fromEntries(fields.entries());
      if (options.quantity) options.quantity = Number(options.quantity);
      if (options.value) options.value = Number(options.value);
      if (options.slot !== undefined) options.slot = Number(options.slot);
      if (item) void trainPokemon(item, options);
    });
    document.querySelector("[data-training-ability]")?.addEventListener("change", (event) => { trainingDraft.ability = event.currentTarget.value; render(); });
    document.querySelector("[data-training-form]")?.addEventListener("change", (event) => {
      trainingDraft.speciesId = event.currentTarget.value;
      const form = trainingForm(mons[selectedPcId]);
      const abilities = [...form.ordinaryAbilities, form.hiddenAbility].filter(Boolean);
      if (!abilities.includes(trainingDraft.ability)) trainingDraft.ability = form.ordinaryAbilities[0];
      render();
    });
    document.querySelectorAll("[data-edit-training-move]").forEach((button) => button.addEventListener("click", () => { trainingMoveSlot = Number(button.dataset.editTrainingMove); trainingMoveSearch = ""; render(); }));
    document.querySelector("[data-close-move-picker]")?.addEventListener("click", () => { trainingMoveSlot = null; trainingMoveSearch = ""; render(); });
    document.querySelector("[data-training-move-search]")?.addEventListener("input", (event) => {
      trainingMoveSearch = event.currentTarget.value;
      const query = trainingMoveSearch.trim().toLowerCase();
      const picker = event.currentTarget.closest(".training-move-picker");
      let matchCount = 0;
      picker?.querySelectorAll("[data-select-training-move]").forEach((button) => {
        const matches = !query || button.dataset.moveSearchText.includes(query);
        button.hidden = !matches;
        if (matches) matchCount += 1;
      });
      const count = picker?.querySelector("[data-training-move-count]");
      if (count) count.textContent = `${matchCount} matching move${matchCount === 1 ? "" : "s"}`;
      const empty = picker?.querySelector(".training-empty");
      if (empty) empty.hidden = Boolean(matchCount);
    });
    document.querySelectorAll("[data-select-training-move]").forEach((button) => button.addEventListener("click", () => {
      const item = shopItems.find((candidate) => candidate.id === button.dataset.selectTrainingMove);
      if (!item) return;
      trainingDraft.moves[trainingMoveSlot] = item.move;
      trainingMoveSlot = null;
      trainingMoveSearch = "";
      render();
    }));
    document.querySelector("[data-reset-training]")?.addEventListener("click", () => { beginTraining(mons[selectedPcId]); render(); });
    document.querySelector("[data-apply-training]")?.addEventListener("click", () => void applyTraining());
    document.querySelectorAll("[data-quick-team-remove]").forEach((button) => button.addEventListener("click", () => {
      const id = button.dataset.quickTeamRemove;
      void persistTeam([...team].filter((teamId) => teamId !== id));
    }));
    document.querySelectorAll("[data-quick-team-add]").forEach((button) => button.addEventListener("click", () => {
      const id = button.dataset.quickTeamAdd;
      if (team.size < 6) {
        void persistTeam([...team, id]);
        return;
      }
      selectedPcId = id;
      pcDetailView = "summary";
      pcSwapMode = true;
      pcItemMode = false;
      pendingPcItemId = null;
      pendingPcItemTransfer = null;
      selectedNature = null;
      pcItemMessage = "";
      trainingDraft = null;
      render();
    }));
    document.querySelector("[data-team-toggle]")?.addEventListener("click", (event) => {
      const id = event.currentTarget.dataset.teamToggle;
      if (team.has(id)) {
        const nextTeam = [...team].filter((teamId) => teamId !== id);
        selectedPcId = null;
        pcSwapMode = false;
        pcItemMode = false;
        pendingPcItemId = null;
        pendingPcItemTransfer = null;
        selectedNature = null;
        render();
        void persistTeam(nextTeam);
        return;
      }
      else if (team.size < 6) {
        void persistTeam([...team, id]);
        return;
      }
      else pcSwapMode = true;
      render();
    });
    document.querySelectorAll("[data-team-replace]").forEach((button) => button.addEventListener("click", () => {
      const outgoingId = button.dataset.teamReplace;
      const nextTeam = [...team].map((id) => id === outgoingId ? selectedPcId : id);
      pcSwapMode = false;
      void persistTeam(nextTeam);
    }));
    document.querySelector("[data-cancel-pc-swap]")?.addEventListener("click", () => {
      pcSwapMode = false;
      render();
    });
    document.querySelector("[data-cancel-pc-items]")?.addEventListener("click", () => {
      pcItemMode = false;
      pendingPcItemId = null;
      pendingPcItemTransfer = null;
      selectedNature = null;
      render();
    });
    document.querySelectorAll("[data-mon-tip]").forEach((element) => addInfoInteractions(element, () => monTip(mons[element.dataset.monTip]), todayState.classic));
    document.querySelectorAll("[data-trainer-pokemon]").forEach((element) => addInfoInteractions(element, () => monTip(todayState.trainer.pokemon[Number(element.dataset.trainerPokemon)]), true));
    document.querySelectorAll("[data-battler-tip]").forEach((element) => bindBattlerTip(element, element.dataset.battlerTip));
    if (!todayState.classic) document.querySelectorAll("[data-battle-switch]").forEach((element) => addInfoInteractions(element, () => monTip(battleState?.player.team.find((mon) => mon.slot === Number(element.dataset.battleSwitch)))));
    document.querySelectorAll("[data-move-tip]").forEach((element) => addInfoInteractions(element, () => moveTip(element.dataset.moveTip)));
    document.querySelectorAll("[data-battle-move-tip]").forEach((element) => addInfoInteractions(element, () => battleMoveTip(element.dataset.battleMoveTip)));
    document.onkeydown = (event) => {
      if (document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") hideTooltip();
      if (event.key === "Escape" && leaderboardResultId) {
        closeLeaderboardResult();
      } else if (event.key === "Escape" && streakRecordOpen) {
        closeStreakRecord();
      } else if (event.key === "Escape" && moreCardOpen) {
        const trigger = moreCardOpen;
        moreCardOpen = null;
        render();
        requestAnimationFrame(() => document.querySelector(`[data-open-more-card="${trigger}"]`)?.focus());
      } else if (event.key === "Escape" && authOpen) {
        authOpen = false;
        resetAuthDialog();
        pendingRoute = null;
        render();
        requestAnimationFrame(() => document.querySelector("[data-open-account]")?.focus());
      } else if (event.key === "Escape" && battleLogExpanded) {
        battleLogExpanded = false;
        render();
        requestAnimationFrame(() => document.querySelector("[data-toggle-battle-log]")?.focus());
      } else if (event.key === "Escape" && selectedPcId) {
        if (pcSummaryMoveId) pcSummaryMoveId = null;
        else if (pcSummaryAbilityId) pcSummaryAbilityId = null;
        else if (pcSwapMode) pcSwapMode = false;
        else if (pcItemMode) { pcItemMode = false; pendingPcItemId = null; pendingPcItemTransfer = null; selectedNature = null; }
        else { closePcDetail(); return; }
        render();
      }
    };
    bindPcDrag();
  }

  function bindTrainerForm() {
    const queue = app.querySelector("[data-trainer-queue]");
    if (!queue) return;
    queue.scrollTop = trainerQueueScrollTop;
    const openForm = (trainer = null) => {
      if (configBusy) return;
      trainerEditingId = trainer?.id ?? null;
      if (trainer) trainerDraft = { name: trainer.name, spriteId: trainer.spriteId, teamText: trainer.teamText };
      else loadTrainerDraft();
      trainerFormOpen = true;
      configError = "";
      render();
    };
    app.querySelector("[data-open-trainer-form]")?.addEventListener("click", () => openForm());
    app.querySelectorAll("[data-edit-trainer]").forEach((button) => button.addEventListener("click", () => {
      openForm(adminConfig.queue.find(({ id }) => id === button.dataset.editTrainer));
    }));
    const editor = app.querySelector("[data-trainer-dialog]");
    if (!editor) return;
    const spritePicker = app.querySelector("[data-trainer-picker]");
    const teamImport = app.querySelector("[data-team-import]");
    for (const dialog of [editor, spritePicker, teamImport]) {
      dialog.querySelector("[data-close-trainer-dialog]").addEventListener("click", () => dialog.close());
      dialog.addEventListener("click", (event) => { if (event.target === dialog && !configBusy) dialog.close(); });
      dialog.addEventListener("cancel", (event) => { if (configBusy) event.preventDefault(); });
    }
    editor.querySelector("[data-close-trainer-dialog]").disabled = configBusy;
    editor.addEventListener("close", () => {
      if (!editor.isConnected) return;
      const trigger = trainerEditingId ? `[data-edit-trainer="${trainerEditingId}"]` : "[data-open-trainer-form]";
      trainerFormOpen = false;
      trainerEditingId = null;
      configError = "";
      render();
      app.querySelector(trigger)?.focus({ preventScroll: true });
    });
    editor.querySelector("[data-trainer-form]").addEventListener("submit", (event) => {
      event.preventDefault();
      void submitTrainer();
    });
    editor.querySelector('[name="name"]').addEventListener("input", (event) => {
      trainerDraft.name = event.target.value;
      saveTrainerDraft();
    });
    editor.querySelector("[data-open-trainer-picker]").addEventListener("click", () => spritePicker.showModal());
    editor.querySelector("[data-open-team-import]").addEventListener("click", () => teamImport.showModal());
    const spriteGrid = spritePicker.querySelector("[data-trainer-sprite-grid]");
    spritePicker.querySelector("[data-trainer-sprite-search]").addEventListener("input", (event) => {
      spriteGrid.innerHTML = trainerSpriteChoices(adminConfig.sprites, event.target.value);
      spriteGrid.scrollTop = 0;
    });
    spriteGrid.addEventListener("click", (event) => {
      const option = event.target.closest("[data-trainer-sprite-option]");
      if (!option) return;
      trainerDraft.spriteId = option.dataset.trainerSpriteOption;
      saveTrainerDraft();
      render();
      app.querySelector("[data-open-trainer-picker]")?.focus();
    });
    const teamText = teamImport.querySelector('[name="teamText"]');
    teamImport.addEventListener("close", () => { teamText.value = trainerDraft.teamText; });
    teamImport.querySelector("[data-team-import-form]").addEventListener("submit", (event) => {
      event.preventDefault();
      trainerDraft.teamText = teamText.value.trim();
      saveTrainerDraft();
      render();
      app.querySelector("[data-open-team-import]")?.focus();
    });
    editor.showModal();
  }

  function bindPcDrag() {
    document.querySelectorAll("[data-pc-mon]").forEach((element) => {
      let holdTimer;
      let dragArmed = false;
      let moved = false;
      element.addEventListener("pointerdown", (event) => {
        element.setPointerCapture?.(event.pointerId);
        holdTimer = setTimeout(() => {
          dragArmed = true;
          element.classList.add("dragging");
        }, 430);
      });
      element.addEventListener("pointermove", (event) => {
        if (!dragArmed) return;
        event.preventDefault();
        hideTooltip();
        const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-pc-mon]");
        if (!target || target === element) return;
        const sourceId = element.dataset.pcMon;
        const targetId = target.dataset.pcMon;
        const from = pcOrder.indexOf(sourceId);
        const to = pcOrder.indexOf(targetId);
        pcOrder.splice(to, 0, pcOrder.splice(from, 1)[0]);
        const sourceCard = element.closest(".pc-mon-card");
        const targetCard = target.closest(".pc-mon-card");
        targetCard.parentElement.insertBefore(sourceCard, to > from ? targetCard.nextSibling : targetCard);
        moved = true;
      });
      element.addEventListener("pointerup", () => {
        clearTimeout(holdTimer);
        if (dragArmed || moved) element.dataset.held = "true";
        dragArmed = false;
        moved = false;
        element.classList.remove("dragging");
      });
      element.addEventListener("pointercancel", () => { clearTimeout(holdTimer); dragArmed = false; element.classList.remove("dragging"); });
      element.addEventListener("click", () => {
        if (element.dataset.held || dragArmed) { delete element.dataset.held; dragArmed = false; return; }
        selectedPcId = element.dataset.pcMon;
        pcDetailView = "summary";
        pcSummaryMoveId = null;
        pcSummaryAbilityId = null;
        pcSwapMode = false;
        pcItemMode = false;
        pendingPcItemId = null;
        pendingPcItemTransfer = null;
        selectedNature = null;
        pcItemMessage = "";
        trainingDraft = null;
        trainingMoveSlot = null;
        trainingMessage = "";
        render();
      });
    });
  }

  async function resumeBattle(shouldRender = true) {
    if (!currentUser) return;
    const battleId = gameState?.dailyBattleAttempted && gameState?.dailyBattleId
      ? gameState.dailyBattleId
      : todayState.board || todayState.classic || currentUser.isGuest ? null : localStorage.getItem("nuzzleBattleId");
    if (!battleId) return;
    try {
      acceptBattleState(await apiRequest(`/api/battles/${battleId}`));
      localStorage.setItem("nuzzleBattleId", battleId);
      if (!battleState.ended) route = "battle";
    } catch (error) {
      localStorage.removeItem("nuzzleBattleId");
      battleError = error.message;
    }
    if (shouldRender) render();
  }

  async function loadSession() {
    try {
      await loadToday();
      if (!todayState.board) await loadContent();
      const result = await apiRequest("/api/auth/me");
      currentUser = result.user;
      if (previewBattlePath) {
        route = "battle";
        try {
          acceptBattleState(await apiRequest(previewBattlePath, { method: "POST" }));
        } catch (error) {
          battleError = error.message;
        }
        render();
        return;
      }
      welcomeOpen = Boolean(currentUser && !currentUser.welcomeSeen && !previewAchievements);
      welcomeError = "";
      loadTrainerDraft();
      if (currentUser) {
        await loadGame();
        if (!previewAchievements) await resumeBattle(false);
      }
    } catch {
      currentUser = null;
    }
    if (previewStreak && todayState.classic && currentUser && route === "home") {
      route = "leaderboard";
      void loadLeaderboard();
      return;
    }
    render();
  }

  applyTheme();
  render();
  window.addEventListener("resize", alignBattleSprites);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void loadToday().then(async () => {
      if (currentUser) await loadGame();
      render();
    }).catch(() => {});
  });
  void loadSession();
})();
