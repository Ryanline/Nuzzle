import { shinyCharmMilestones } from "./classic-shiny-charms.js";

// Sample progress for the localhost design preview.
const gymRegions = [
  ["Kanto", [
    ["Boulder", "Brock", "brock-gen1rb"], ["Cascade", "Misty", "misty-gen1rb"], ["Thunder", "Lt. Surge", "ltsurge-gen1rb"], ["Rainbow", "Erika", "erika-gen1rb"],
    ["Soul", "Koga", "koga-gen1rb"], ["Marsh", "Sabrina", "sabrina-gen1rb"], ["Volcano", "Blaine", "blaine-gen1rb"], ["Earth", "Giovanni", "giovanni-gen1rb"],
  ]],
  ["Johto", [
    ["Zephyr", "Falkner", "falkner-gen2"], ["Hive", "Bugsy", "bugsy-gen2"], ["Plain", "Whitney", "whitney-gen2"], ["Fog", "Morty", "morty-gen2"],
    ["Storm", "Chuck", "chuck-gen2"], ["Mineral", "Jasmine", "jasmine-gen2"], ["Glacier", "Pryce", "pryce-gen2"], ["Rising", "Clair", "clair-gen2"],
  ]],
  ["Hoenn", [
    ["Stone", "Roxanne", "roxanne-gen3"], ["Knuckle", "Brawly", "brawly-gen3"], ["Dynamo", "Wattson", "wattson-gen3"], ["Heat", "Flannery", "flannery-gen3"],
    ["Balance", "Norman", "norman-gen3"], ["Feather", "Winona", "winona-gen3"], ["Mind", "Tate and Liza", "tateandliza-gen3"], ["Rain", "Juan or Wallace", "wallace-gen3rs"],
  ]],
  ["Sinnoh", [
    ["Coal", "Roark", "roark"], ["Forest", "Gardenia", "gardenia"], ["Cobble", "Maylene", "maylene"], ["Fen", "Crasher Wake", "crasherwake"],
    ["Relic", "Fantina", "fantina"], ["Mine", "Byron", "byron"], ["Icicle", "Candice", "candice"], ["Beacon", "Volkner", "volkner"],
  ]],
];

const defeatedLeaders = new Set(["Brock", "Sabrina", "Bugsy", "Morty"]);
const gymBadges = gymRegions.flatMap(([, entries], row) => entries.map(([name, trainer, trainerSpriteId], column) =>
  ({ name, gym: [row, column], trainer, trainerSpriteId, detail: `Defeat ${trainer}` })));
const typeBadges = [
  ["Normal", "silkscarf", "Tauros"], ["Fire", "charcoal", "Ninetales"], ["Water", "mysticwater", "Golduck"],
  ["Electric", "magnet", "Raichu"], ["Grass", "miracleseed", "Victreebel"], ["Ice", "nevermeltice", "Dewgong"],
  ["Fighting", "blackbelt", "Hitmonchan"], ["Poison", "poisonbarb", "Arbok"], ["Ground", "softsand", "Dugtrio"],
  ["Flying", "sharpbeak", "Pidgeot"], ["Psychic", "twistedspoon", "Alakazam"], ["Bug", "silverpowder", "Beedrill"],
  ["Rock", "hardstone", "Golem"], ["Ghost", "spelltag", "Gengar"], ["Dragon", "dragonfang", "Dragonite"],
  ["Dark", "blackglasses", "Mightyena"], ["Steel", "metalcoat", "Aggron"], ["Fairy", "fairyfeather", "Clefable"],
].map(([type, item, mascot]) => ({
  name: `${type} expert`, type, item, mascot, detail: `Win a daily battle with six ${type.toLowerCase()} type Pokémon`,
}));
const groups = [
  { name: "Gym badges", badges: gymBadges },
  { name: "Type badges", badges: typeBadges },
];

const shinyCollection = [
  {
    id: "nightlight", species: "crobat", customNickname: "Nightlight", metLocation: "Mt. Moon", metRegion: "Kanto", metChance: 69,
    date: "2026-12-10", moves: ["Brave Bird", "Cross Poison", "U-turn", "Roost"],
    battle: { trainer: "Brock", date: "2026-12-10", kind: "Lost in battle", fainted: true,
      team: ["crobat", "blastoise", "nidoking", "jolteon", "arcanine", "gengar"] },
  },
  {
    id: "cherry", species: "gyarados", customNickname: "Cherry", metLocation: "Lake Valor", metRegion: "Sinnoh", metChance: 55,
    date: "2026-12-08", moves: ["Waterfall", "Crunch", "Ice Fang", "Dragon Dance"],
    battle: { trainer: "Misty", date: "2026-12-09", kind: "Last battle", fainted: false,
      team: ["gyarados", "lapras", "starmie", "vaporeon", "kingdra", "blastoise"] },
  },
  {
    id: "peaches", species: "crobat", customNickname: "Peaches", metLocation: "Burned Tower", metRegion: "Johto", metChance: 5,
    date: "2026-12-06", moves: ["Brave Bird", "Cross Poison", "U-turn", "Roost"],
  },
];
const sampleCaught = new Set([
  "venusaur", "charizard", "blastoise", "butterfree", "raticate", "fearow", "raichu", "nidoking", "arcanine",
  "golduck", "alakazam", "golem", "tentacruel", "gengar", "exeggutor", "kingler", "starmie", "gyarados",
  "lapras", "vaporeon", "jolteon", "zapdos", "crobat", "umbreon", "kingdra", "pelipper", "abomasnow",
]);
const shinyCharmBadges = shinyCharmMilestones.map(({ threshold, boost }, index) => ({
  name: `Shiny charm ${index + 1}`,
  charm: index + 1,
  threshold,
  boost,
  detail: `Catch ${["one shiny", "five shinies", "fifteen shinies"][index]}.`,
}));
const secretBadges = [
  { id: "married", name: "Wifey", mascot: "Gardevoir", previewIcon: { src: "ring.png", crop: [0, 0, 32, 32, 96, 64] }, detail: "Marry Ryanline." },
  { id: "lucky-7s", name: "Lucky 7s", mascot: "Roselia", previewIcon: { src: "ranunc.svg" }, detail: "Happy 7th anniversary!" },
  { id: "discord-friend", name: "Discord friend", mascot: "Porygon2", mascotShiny: true, previewIcon: { src: "discord.png" }, detail: "Join our Discord.", link: "https://discord.gg/nwWpFZHv7c" },
  { id: "udder-terror", name: "Udder terror", mascot: "Miltank", previewIcon: { src: "milk.png", crop: [128, 32, 32, 32, 160, 192] }, detail: "Face Whitney." },
  { id: "shrimp", name: "Shrimp", mascot: "Clawitzer", previewIcon: { src: "shrimp.png", crop: [80, 48, 352, 416, 512, 512] }, detail: "Defeat a daily battle with a total team BST of 2700 or less." },
  { id: "first-place", name: "1st place", mascot: "Ho-Oh", mascotSpriteId: "hooh", previewIcon: { src: "awards.png", crop: [128, 32, 32, 32, 192, 128] }, detail: "Finish a day in 1st place on the leaderboard." },
  { id: "second-place", name: "2nd place", mascot: "Lugia", previewIcon: { src: "awards.png", crop: [160, 32, 32, 32, 192, 128] }, detail: "Finish a day in 2nd place on the leaderboard." },
  { id: "third-place", name: "3rd place", mascot: "Dodrio", previewIcon: { src: "awards.png", crop: [0, 64, 32, 32, 192, 128] }, detail: "Finish a day in 3rd place on the leaderboard." },
  { id: "streak", name: "Streak", mascot: "Rapidash", previewIcon: { src: "flame.png" }, detail: "Reach a 10-day winning streak." },
  { id: "longest-streak", name: "Longest streak", mascot: "Rapidash", mascotShiny: true, previewIcon: { src: "flame-blue.png" }, detail: "Set the longest winning streak ever." },
  { id: "splash", name: "Splash", mascot: "Magikarp", previewIcon: { src: "karp-gold.png", crop: [128, 96, 384, 384, 640, 640] }, detail: "Win with a Pokémon that knows Splash." },
  { id: "open-hand", name: "Open hand", mascot: "Hariyama", previewIcon: { src: "hands.png", crop: [0, 80, 16, 16, 176, 96] }, detail: "Win with no held items." },
  { id: "survivor", name: "Survivor", mascot: "Cubone", previewIcon: { src: "tombstone.png" }, detail: "Win with exactly one Pokémon left standing." },
];
export const sampleShinyCharmEarners = {
  1: { name: "Crobat", spriteId: "crobat" },
  2: { name: "Umbreon", spriteId: "umbreon" },
  3: { name: "Vaporeon", spriteId: "vaporeon" },
};
const badges = [...groups.flatMap(({ badges }) => badges), ...shinyCharmBadges, ...secretBadges];
const sprite = (id, shiny = false) => `assets/showdown/gen5${shiny ? "-shiny" : ""}/${encodeURIComponent(id)}.png`;

function badgeMedal(badge, itemSprite) {
  if (badge.previewIcon) {
    const { src, crop } = badge.previewIcon;
    if (!crop) return `<img class="achievement-custom-badge" src="assets/achievements/${src}" alt="">`;
    const [x, y, width, height, sheetWidth, sheetHeight] = crop;
    return `<svg class="achievement-custom-badge" viewBox="0 0 ${width} ${height}" aria-hidden="true"><image href="assets/achievements/${src}" x="-${x}" y="-${y}" width="${sheetWidth}" height="${sheetHeight}"></image></svg>`;
  }
  if (badge.gym) {
    const [row, column] = badge.gym;
    // Crop the enlarged section of the supplied sheet. Each cell is 68px in the source.
    return `<span class="achievement-gym-badge" style="background-position: -${70 + column * 34}px -${row * 34}px" aria-hidden="true"></span>`;
  }
  if (badge.item) return `<span class="achievement-expert-badge" aria-hidden="true">${itemSprite(badge.item)}</span>`;
  return `<img class="achievement-charm" src="assets/achievements/shiny-charm-${badge.charm}.svg" alt="">`;
}

export function earnedBadgeGroups(progress, shinyCatches, badgeSample, sample) {
  const earnedCharms = shinyCharmBadges.filter(({ threshold }) => shinyCatches >= threshold);
  const normalize = (name) => String(name ?? "").toLowerCase().replace(/^gym leader\s+/, "").replace(/[^a-z]/g, "");
  const earnedLeaders = new Set([...(sample ? defeatedLeaders : progress.defeatedLeaders)].map(normalize));
  const earnedTypes = new Set(sample ? typeBadges.map(({ type }) => type) : progress.typeWins);
  const earnedSecrets = new Set(sample ? secretBadges.map(({ id }) => id) : progress.secretAwards || []);
  const hasGymBadge = ({ trainer }) => earnedLeaders.has(normalize(trainer))
    || (trainer === "Juan or Wallace" && ["juan", "wallace"].some((name) => earnedLeaders.has(name)))
    || (trainer === "Tate and Liza" && ["tateliza", "lizaandtate", "lizatate"].some((name) => earnedLeaders.has(name)));
  const earnedBadges = new Set(badgeSample === "none" ? [] : badgeSample === "gym" ? gymBadges.slice(0, 1) : [
    ...gymBadges.filter(hasGymBadge),
    ...typeBadges.filter(({ type }) => earnedTypes.has(type)),
    ...earnedCharms,
    ...secretBadges.filter(({ id }) => earnedSecrets.has(id)),
  ]);
  const orderedTypes = [...typeBadges].sort((a, b) => (progress.typeCounts?.[b.type] || 0) - (progress.typeCounts?.[a.type] || 0) || a.type.localeCompare(b.type));
  return [groups[0], { ...groups[1], badges: orderedTypes }, { name: "Secret badges", badges: [...shinyCharmBadges, ...secretBadges] }]
    .map((group) => ({ ...group, badges: group.badges.filter((badge) => earnedBadges.has(badge)) }))
    .filter(({ badges }) => badges.length);
}

function badgeGrid(groupBadges, itemSprite, clickable = true) {
  return `<div class="achievement-grid">${groupBadges.map((badge) => {
    const label = `${badgeMedal(badge, itemSprite)}<strong>${badge.name}${badge.gym ? "<br>badge" : ""}</strong>`;
    return clickable ? `<button type="button" class="achievement-tile" data-achievement-badge="${badges.indexOf(badge)}" aria-haspopup="dialog">${label}</button>`
      : `<div class="achievement-tile">${label}</div>`;
  }).join("")}</div>`;
}

function badgeGroups(itemSprite, shinyCatches, badgeSample, progress, sample) {
  const earned = earnedBadgeGroups(progress, shinyCatches, badgeSample, sample);
  if (!earned.length) return '<p class="achievement-empty">No badges</p>';
  return earned.map(({ name, badges: groupBadges }) => `<section class="achievement-group">
    <h3>${name}</h3>
    ${badgeGrid(groupBadges, itemSprite)}
  </section>`).join("");
}

export function compactAchievements(entry, kind, { pokedex, typeCounts, itemSprite, escapeHtml }) {
  if (kind === "achievement") {
    const badges = earnedBadgeGroups({ ...entry, typeCounts }, entry.shinyCatches).flatMap(({ badges }) => badges);
    return badges.length ? badgeGrid(badges, itemSprite) : '<p class="achievement-empty">No badges</p>';
  }
  const caught = new Set(entry.caught);
  const shiny = new Set(entry.shinySpecies);
  return `<ul class="achievement-dex-grid">${pokedex.map(({ id, name, spriteId }) => `
    <li class="${caught.has(id) ? "caught" : "uncaught"}"><img class="sprite" src="${sprite(spriteId, shiny.has(id))}" alt="${escapeHtml(name)}" loading="lazy"></li>`).join("")}</ul>`;
}

export function sampleCollectionRanks(ranks) {
  const eligible = new Set(ranks.pokedexCatalog.map(({ id }) => id));
  const caught = [...sampleCaught].filter((id) => eligible.has(id));
  const trainer = { username: "Sample trainer", rank: 1 };
  const badges = { defeatedLeaders: ["Brock", "Misty"], typeWins: ["Water"], shinyCatches: 1,
    secretAwards: secretBadges.map(({ id }) => id) };
  const score = earnedBadgeGroups({ ...badges, typeCounts: ranks.typeCounts }, badges.shinyCatches)
    .reduce((sum, { badges }) => sum + badges.length, 0);
  return {
    ...ranks,
    achievement: [{ ...trainer, ...badges, score }],
    pokedex: [{ ...trainer, caught, shinySpecies: shinyCollection.map(({ species }) => species), score: caught.length }],
  };
}

function pokedexPanel() {
  return `<div class="achievement-tools">
    <input type="search" aria-label="Search Pokédex" placeholder="Search Pokédex" data-dex-search>
    <select aria-label="Pokédex filter" data-dex-filter>
      <option value="all">All Pokémon</option><option value="caught">Caught</option><option value="uncaught">Uncaught</option><option value="legendary">Legendary</option><option value="shiny">Shiny</option>
    </select>
  </div><ul class="achievement-dex-grid" data-dex-results></ul><p class="achievement-empty" data-dex-empty hidden>No Pokémon match.</p>`;
}

const tabGap = 4;
const tabOffset = (position) => `translateX(calc(${position * 100}% + ${position * tabGap}px))`;

export function slidingPanels(sections, prefix, label, active = 0) {
  return `<div class="achievement-sections" data-sliding-tabs role="group" aria-label="${label}" style="--tab-count:${sections.length};--tab-gaps:${(sections.length - 1) * tabGap}px">
    <span class="achievement-tab-indicator" aria-hidden="true" style="transform:${tabOffset(active)}"></span>${sections.map(([id, name], index) => `
    <button type="button" data-achievement-section="${id}" aria-controls="${prefix}-${id}" aria-pressed="${index === active}">${name}</button>`).join("")}</div>
    <div class="achievement-pager"><div class="achievement-track" style="transform:translateX(${active * -100}%)">${sections.map(([id, , content], index) => `
      <div class="achievement-scroll" id="${prefix}-${id}"${index !== active ? ' inert aria-hidden="true"' : ""}>${content}</div>`).join("")}</div></div>`;
}

export function bindSlidingPanels(screen, { initial = 0, onChange, onTap } = {}) {
  const pager = screen.querySelector(".achievement-pager");
  const track = screen.querySelector(".achievement-track");
  const sections = [...screen.querySelectorAll("[data-achievement-section]")];
  const panels = sections.map((tab) => screen.querySelector(`#${tab.getAttribute("aria-controls")}`));
  const tabStrip = screen.querySelector("[data-sliding-tabs]");
  const indicator = tabStrip.querySelector(".achievement-tab-indicator");
  let current = initial;
  const positionTrack = (offset = 0) => {
    const ratio = pager.clientWidth ? offset / pager.clientWidth : 0;
    indicator.style.transform = tabOffset(Math.max(0, Math.min(sections.length - 1, current - ratio)));
    track.style.transform = `translateX(calc(${current * -100}% + ${offset}px))`;
  };
  const selectSection = (index) => {
    if (!sections[index]) return;
    const changed = current !== index;
    current = index;
    sections.forEach((tab, position) => {
      tab.setAttribute("aria-pressed", position === index);
      panels[position].inert = position !== index;
      panels[position].setAttribute("aria-hidden", position !== index);
    });
    track.classList.remove("dragging");
    tabStrip.classList.remove("dragging");
    positionTrack();
    if (changed) onChange?.(index);
  };
  sections.forEach((button, index) => {
    let tabTap;
    button.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") tabTap = { x: event.clientX, y: event.clientY };
    });
    button.addEventListener("pointerup", (event) => {
      if (tabTap && Math.hypot(event.clientX - tabTap.x, event.clientY - tabTap.y) < 10) selectSection(index);
      tabTap = null;
    });
    button.addEventListener("pointercancel", () => { tabTap = null; });
    button.addEventListener("click", () => selectSection(index));
  });
  let swipe;
  let suppressClickUntil = 0;
  pager.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary) return;
    suppressClickUntil = 0;
    if (event.pointerType === "mouse" || event.target.closest("input, select")) return;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, target: event.target };
  });
  pager.addEventListener("pointermove", (event) => {
    if (swipe?.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (!swipe.dragging) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      swipe.dragging = true;
      track.classList.add("dragging");
      tabStrip.classList.add("dragging");
      pager.setPointerCapture(event.pointerId);
    }
    const beyondEdge = !sections[current - Math.sign(dx)];
    positionTrack(beyondEdge ? dx * .18 : Math.max(-pager.clientWidth, Math.min(dx, pager.clientWidth)));
  });
  const finishSwipe = (event) => {
    if (swipe?.id !== event.pointerId) return;
    const { target, x, y, dragging } = swipe;
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    swipe = null;
    if (event.type === "pointerup" && !dragging && Math.hypot(dx, dy) < 10) {
      onTap?.(target);
      return;
    }
    if (dragging) suppressClickUntil = performance.now() + 250;
    const direction = event.type === "pointerup" && dragging && Math.abs(dx) >= 42 ? Math.sign(dx) : 0;
    const next = current - direction;
    selectSection(sections[next] ? next : current);
  };
  pager.addEventListener("pointercancel", finishSwipe);
  pager.addEventListener("pointerup", finishSwipe);
  pager.addEventListener("click", (event) => {
    if (event.detail && performance.now() < suppressClickUntil) event.stopImmediatePropagation();
  }, true);
  return panels;
}

export function achievementsPreview({ header, back, itemSprite, shinyCatches = 0, badgeSample, progress, sample, error }) {
  if (!progress) {
    return `<section class="screen achievements-screen">${header}<div class="achievements-content">
      <h2 class="achievements-title">Achievements</h2><div class="achievement-scroll"><p class="achievement-empty">${error ? "Could not load achievements." : "Loading achievements…"}</p></div>${back}
    </div></section>`;
  }
  const sections = [["badges", "Badges", badgeGroups(itemSprite, shinyCatches, badgeSample, progress, sample)], ["pokedex", "Pokédex", pokedexPanel()]];
  return `<section class="screen achievements-screen">${header}
    <div class="achievements-content">
      <h2 class="achievements-title">Achievements</h2>
      ${slidingPanels(sections, "achievements", "Achievement sections")}
      ${back}
    </div>
    <dialog class="achievement-dialog" aria-labelledby="achievement-dialog-title">
      <form method="dialog"><button class="result-close" aria-label="Close details">×</button></form>
      <div data-achievement-dialog-content></div>
    </dialog>
  </section>`;
}

export function achievementBadgeDetail(index, itemSprite, shinyCharmEarners = {}, escapeHtml = (value) => String(value)) {
  const badge = badges[Number(index)];
  if (!badge) return "";
  const earner = shinyCharmEarners?.[badge.charm];
  const portrait = badge.gym ? `<img class="achievement-detail-sprite" src="assets/showdown/trainers/${badge.trainerSpriteId}.png" alt="${escapeHtml(badge.trainer)}">`
    : badge.mascot ? `<img class="achievement-detail-sprite" src="${sprite(badge.mascotSpriteId || badge.mascot.toLowerCase(), badge.mascotShiny)}" alt="${badge.mascotShiny ? "Shiny " : ""}${escapeHtml(badge.mascot)}">`
    : earner ? `<img class="achievement-detail-sprite" src="${sprite(earner.spriteId, true)}" alt="Shiny ${escapeHtml(earner.name)}">` : "";
  const link = badge.link ? `<p><a href="${badge.link}" target="_blank" rel="noopener noreferrer">${badge.link.replace(/^https?:\/\//, "")}</a></p>` : "";
  return `${badgeMedal(badge, itemSprite)}<h3 id="achievement-dialog-title">${badge.name}${badge.gym ? " badge" : ""}</h3>
    <p>${badge.detail}${badge.charm ? `<br>+${badge.boost}% shiny odds` : ""}</p>${link}${portrait}`;
}

export function bindAchievementsPreview(app, { progress, sample, monTip, pokemonMetLabel, pokemonDisplayName, formatGameDate, escapeHtml, itemSprite, shinyCharmEarners }) {
  const screen = app.querySelector(".achievements-screen");
  if (!screen || !progress) return;
  const { pokedex } = progress;
  let openDexEntry;
  const panels = bindSlidingPanels(screen, { onTap: (target) => openDexEntry?.(target) });

  const dexSearch = screen.querySelector("[data-dex-search]");
  const dexFilter = screen.querySelector("[data-dex-filter]");
  const dexResults = screen.querySelector("[data-dex-results]");
  const searchText = (value) => value.toLowerCase().trim();
  const catalog = new Map(pokedex.map((entry) => [entry.id, entry]));
  const shiniesBySpecies = new Map();
  const caughtSpecies = sample ? sampleCaught : new Set(progress.caught);
  for (const entry of sample ? shinyCollection : progress.shinies) {
    const pokemon = catalog.get(entry.species);
    if (!pokemon) continue;
    const specimens = shiniesBySpecies.get(entry.species) || [];
    specimens.push({ ...pokemon, ...entry, shiny: true, item: "None" });
    shiniesBySpecies.set(entry.species, specimens);
  }
  const filterDex = () => {
    panels[1].scrollTop = 0;
    const query = searchText(dexSearch.value);
    const matches = pokedex.filter(({ id, name, legendary }) => {
      const shiny = shiniesBySpecies.has(id);
      const status = shiny || caughtSpecies.has(id) ? "caught" : "uncaught";
      const matchesQuery = searchText(name).includes(query) || shiniesBySpecies.get(id)?.some(({ customNickname }) => searchText(customNickname || "").includes(query));
      const filter = dexFilter.value;
      return matchesQuery && (filter === "all" || filter === status || (filter === "shiny" && shiny) || (filter === "legendary" && legendary));
    });
    dexResults.innerHTML = matches.map(({ id, spriteId, name }) => {
      const shiny = shiniesBySpecies.has(id);
      const caught = shiny || caughtSpecies.has(id);
      const img = `<img class="sprite" src="${sprite(spriteId, shiny)}" alt="${shiny ? "" : escapeHtml(name)}" loading="lazy">`;
      return `<li class="${caught ? "caught" : "uncaught"}">${shiny
        ? `<button type="button" data-dex-entry="${escapeHtml(id)}" aria-haspopup="dialog" aria-label="Inspect shiny ${escapeHtml(name)}">${img}</button>`
        : img}</li>`;
    }).join("");
    screen.querySelector("[data-dex-empty]").hidden = matches.length > 0;
  };
  dexSearch.addEventListener("input", filterDex);
  dexFilter.addEventListener("change", filterDex);
  filterDex();

  const dialog = screen.querySelector("dialog");
  const dialogContent = dialog.querySelector("[data-achievement-dialog-content]");
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  screen.querySelectorAll("[data-achievement-badge]").forEach((button) => button.addEventListener("click", () => {
    dialog.classList.remove("achievement-lineup-dialog");
    dialogContent.innerHTML = achievementBadgeDetail(button.dataset.achievementBadge, itemSprite, shinyCharmEarners, escapeHtml);
    dialog.showModal();
  }));

  const nameOf = (mon) => pokemonDisplayName(mon.name, mon.customNickname);
  function showShinyDetails(specimens, selected = 0) {
    const mon = specimens[selected];
    const battle = mon.battle;
    const lineup = battle?.team.map((entry, index) => {
      if (typeof entry === "string") return index === 0 ? mon : { ...catalog.get(entry), item: "None", moves: [] };
      return index === 0 ? { ...entry, ...mon, moves: entry.moves, item: entry.item } : entry;
    }) || [];
    const catchDate = mon.date ? ` - <time datetime="${escapeHtml(mon.date)}">${formatGameDate(mon.date)}</time>` : "";
    dialog.classList.add("achievement-lineup-dialog");
    dialogContent.innerHTML = `<h3 id="achievement-dialog-title">${escapeHtml(nameOf(mon))}</h3>
      <p>Met: ${escapeHtml(pokemonMetLabel(mon))}${catchDate}</p>
      ${specimens.length > 1 ? `<div class="achievement-sections achievement-specimens" aria-label="Shiny catches">${specimens.map((entry, index) => `
        <button type="button" data-specimen="${index}" aria-pressed="${selected === index}">${escapeHtml(entry.customNickname)}</button>`).join("")}</div>` : ""}
      ${battle ? `<p>${escapeHtml(battle.kind)} - ${escapeHtml(battle.trainer)} - <time datetime="${escapeHtml(battle.date)}">${formatGameDate(battle.date)}</time></p>
      <div class="leaderboard-team achievement-lineup" aria-label="Battle lineup">${lineup.map((member, index) => `
        <button type="button" class="leaderboard-mon${index === 0 && battle.fainted ? " leaderboard-fainted" : ""}" data-lineup-mon="${index}" aria-pressed="${index === 0}"
          aria-label="Inspect ${escapeHtml(nameOf(member))}${index === 0 && battle.fainted ? ", fainted" : ""}"><img class="sprite" src="${sprite(member.spriteId, member.shiny)}" alt=""></button>`).join("")}</div>` : ""}
      <div class="achievement-mon-details" data-shiny-details>${monTip(lineup[0] || { ...mon, moves: mon.moves || [] })}</div>`;
    dialogContent.querySelectorAll("[data-specimen]").forEach((button) => button.addEventListener("click", () => {
      showShinyDetails(specimens, Number(button.dataset.specimen));
      dialogContent.querySelector('[data-specimen][aria-pressed="true"]')?.focus();
    }));
    const lineupButtons = [...dialogContent.querySelectorAll("[data-lineup-mon]")];
    lineupButtons.forEach((button, index) => button.addEventListener("click", () => {
      lineupButtons.forEach((member) => member.setAttribute("aria-pressed", member === button));
      dialogContent.querySelector("[data-shiny-details]").innerHTML = monTip(lineup[index]);
    }));
  }
  openDexEntry = (target) => {
    const id = target.closest("[data-dex-entry]")?.dataset.dexEntry;
    const specimens = shiniesBySpecies.get(id);
    if (!specimens?.length || dialog.open) return;
    showShinyDetails(specimens);
    dialog.showModal();
  };
  dexResults.addEventListener("click", (event) => openDexEntry(event.target));
}
