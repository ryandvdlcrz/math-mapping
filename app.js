// Global State Management

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, doc, setDoc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// Your Firebase configuration object
const firebaseConfig = {
  apiKey: "AIzaSyDelXji9HsTdn-NMKwsGxvYSyeqlqZ4I-A",
  authDomain: "math-mapping.firebaseapp.com",
  projectId: "math-mapping",
  storageBucket: "math-mapping.firebasestorage.app",
  messagingSenderId: "137193925130",
  appId: "1:137193925130:web:a782c2c92419b30d534df3"
};

// Initialize Firebase & Firestore database instance
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const STORAGE_KEY = "clashMathVillage_v1";

const BUILDINGS_CONFIG = [
  {
    id: "townHall",
    name: "Town Hall",
    maxLevel: 5,
    upgradeCosts: [100, 200, 350, 500],
    describePerk: (lvl) => `+${(lvl - 1) * 10}% Bonus Gold on every step`
  },
  {
    id: "goldMine",
    name: "Gold Mine",
    maxLevel: 5,
    upgradeCosts: [80, 150, 250, 400],
    describePerk: (lvl) => `+${(lvl - 1) * 20} extra Gold per tower destroyed`
  },
  {
    id: "elixirCollector",
    name: "Elixir Collector",
    maxLevel: 5,
    upgradeCosts: [80, 150, 250, 400],
    describePerk: (lvl) => `+${(lvl - 1) * 15} extra Elixir per tower destroyed`
  },
  {
    id: "spellFactory",
    name: "Spell Factory",
    maxLevel: 5,
    upgradeCosts: [90, 180, 300, 450],
    describePerk: (lvl) => `Max ${getMaxSpellCapacity(lvl)}/spell • -${(lvl - 1) * 5} Elixir brew discount`
  }
];

const SPELLS_CONFIG = [
  {
    id: "freeze",
    icon: "❄️",
    name: "Freeze Spell",
    baseCost: 40,
    desc: "Freezes the enemy tower so your next wrong answer won't knock out a troop."
  },
  {
    id: "rage",
    icon: "⚡",
    name: "Rage Spell",
    baseCost: 50,
    desc: "Enrages your squad so your next correct step earns 2x Gold & Elixir."
  },
  {
    id: "hint",
    icon: "🧪",
    name: "50/50 Scout Potion",
    baseCost: 30,
    desc: "Eliminates wrong choices on the current step to reveal the best path."
  }
];

let totalStars = 0;
let goldCount = 0;
let elixirCount = 0;
let gemCount = 0;

let highestUnlockedBaseIndex = 0; // 0: Easy, 1: Average, 2: Hard, 3: Bonus
let baseBestStars = [0, 0, 0, 0];

let villageLevels = {
  townHall: 1,
  goldMine: 1,
  elixirCollector: 1,
  spellFactory: 1
};

let spellInventory = {
  freeze: 1,
  rage: 1,
  hint: 1
};

let currentHomeTab = "campaign";
let currentMission = "Easy";
let currentMissionBaseIndex = 0;
let missionQuestions = [];
let currentMissionQuestionIndex = 0;

let activeStepIndex = 1; // 1 to 4 (tracks current step for active question)
let currentTowerHP = 100;
let troopsRemaining = 3;
let comboStreak = 0;
let missionMistakes = 0;
let missionLoot = { gold: 0, elixir: 0, gems: 0 };
let activeBattleEffects = { freeze: false, rage: false, usedHintThisStep: false };
let toastTimeout = null;
let stepTransitionTimer = null;
let isStepTransitioning = false;

// Audio Engine Setup
let synth = null;

document.addEventListener("DOMContentLoaded", () => {
  loadProgress();
  initAudio();
  updateHeaderUI();
  updateBaseLocksUI();
  renderVillageSection();
  updateBattleSpellBarUI();
});

function getMaxSpellCapacity(factoryLevel = villageLevels.spellFactory) {
  return 3 + (factoryLevel - 1) * 2;
}

function getSpellBrewCost(baseCost) {
  const discount = (villageLevels.spellFactory - 1) * 5;
  return Math.max(15, baseCost - discount);
}

function saveProgress() {
  try {
    const payload = {
      totalStars,
      goldCount,
      elixirCount,
      gemCount,
      highestUnlockedBaseIndex,
      baseBestStars,
      villageLevels,
      spellInventory
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (typeof saved.totalStars === "number") totalStars = saved.totalStars;
    if (typeof saved.goldCount === "number") goldCount = saved.goldCount;
    if (typeof saved.elixirCount === "number") elixirCount = saved.elixirCount;
    if (typeof saved.gemCount === "number") gemCount = saved.gemCount;
    if (typeof saved.highestUnlockedBaseIndex === "number") highestUnlockedBaseIndex = saved.highestUnlockedBaseIndex;
    if (Array.isArray(saved.baseBestStars) && saved.baseBestStars.length === 4) baseBestStars = saved.baseBestStars;
    if (saved.villageLevels) villageLevels = { ...villageLevels, ...saved.villageLevels };
    if (saved.spellInventory) spellInventory = { ...spellInventory, ...saved.spellInventory };
  } catch {
    // Ignore malformed saved state
  }
}

function initAudio() {
  if (typeof Tone !== "undefined") {
    synth = new Tone.Synth().toDestination();
  }
}

async function ensureAudioStarted() {
  if (typeof Tone !== "undefined" && Tone.context.state !== "running") {
    await Tone.start();
  }
}

function playSound(type) {
  if (!synth || Tone.context.state !== "running") return;
  const now = Tone.now();
  if (type === "correct") {
    const pitchBoost = Math.min(comboStreak, 4);
    const notes = ["E5", "F5", "G5", "A5", "B5"];
    const baseNote = notes[pitchBoost] || "E5";
    synth.triggerAttackRelease(baseNote, "16n", now);
    synth.triggerAttackRelease("C6", "16n", now + 0.09);
  } else if (type === "incorrect") {
    synth.triggerAttackRelease("G2", "8n", now);
    synth.triggerAttackRelease("D2", "8n", now + 0.12);
  } else if (type === "victory") {
    synth.triggerAttackRelease("C5", "16n", now);
    synth.triggerAttackRelease("E5", "16n", now + 0.1);
    synth.triggerAttackRelease("G5", "16n", now + 0.2);
    synth.triggerAttackRelease("C6", "4n", now + 0.3);
  } else if (type === "defeat") {
    synth.triggerAttackRelease("E3", "8n", now);
    synth.triggerAttackRelease("Eb3", "8n", now + 0.16);
    synth.triggerAttackRelease("D3", "4n", now + 0.32);
  } else if (type === "star") {
    synth.triggerAttackRelease("A5", "16n", now);
  } else if (type === "upgrade") {
    synth.triggerAttackRelease("D5", "16n", now);
    synth.triggerAttackRelease("F#5", "16n", now + 0.08);
    synth.triggerAttackRelease("A5", "8n", now + 0.16);
  } else if (type === "spell") {
    synth.triggerAttackRelease("G5", "16n", now);
    synth.triggerAttackRelease("B5", "16n", now + 0.07);
    synth.triggerAttackRelease("D6", "8n", now + 0.14);
  }
}

function showToast(message) {
  const toast = document.getElementById("coc-toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.add("hidden");
  }, 2600);
}

function updateHeaderUI() {
  document.getElementById("star-count").innerText = totalStars;
  document.getElementById("gold-count").innerText = goldCount;
  document.getElementById("elixir-count").innerText = elixirCount;
  document.getElementById("gem-count").innerText = gemCount;

  const spellBadge = document.getElementById("village-spell-badge");
  if (spellBadge) {
    const totalSpells = spellInventory.freeze + spellInventory.rage + spellInventory.hint;
    spellBadge.textContent = `${totalSpells} Spell${totalSpells === 1 ? "" : "s"}`;
  }
}

function switchHomeTab(tab) {
  currentHomeTab = tab === "village" ? "village" : "campaign";
  const mapSection = document.getElementById("map-section");
  const villageSection = document.getElementById("village-section");
  const tabCampaign = document.getElementById("tab-campaign");
  const tabVillage = document.getElementById("tab-village");

  if (currentHomeTab === "village") {
    mapSection.classList.add("hidden");
    villageSection.classList.remove("hidden");
    tabCampaign.classList.remove("active");
    tabVillage.classList.add("active");
    renderVillageSection();
  } else {
    villageSection.classList.add("hidden");
    mapSection.classList.remove("hidden");
    tabVillage.classList.remove("active");
    tabCampaign.classList.add("active");
    updateBaseLocksUI();
  }
}

/* =========================================================
   MY VILLAGE & SPELL FACTORY
   ========================================================= */

function getVillageBuildingSVG(buildingId, level) {
  const accent = level >= 4 ? "#00cec9" : level >= 2 ? "#f1c40f" : "#bdc3c7";
  if (buildingId === "townHall") {
    return `
      <svg viewBox="0 0 90 80" width="84" height="74" aria-hidden="true">
        <rect x="16" y="34" width="58" height="36" rx="5" fill="#95a5a6" stroke="#2c3e50" stroke-width="3"/>
        <polygon points="10,36 45,10 80,36" fill="${level >= 3 ? "#8e44ad" : "#c0392b"}" stroke="#2c1608" stroke-width="3"/>
        <polygon points="32,36 45,20 58,36" fill="${accent}" stroke="#2c1608" stroke-width="2"/>
        <rect x="35" y="48" width="20" height="22" rx="3" fill="#5c3a21" stroke="#2c1608" stroke-width="2"/>
        <circle cx="45" cy="14" r="5" fill="${accent}" stroke="#111" stroke-width="1.5"/>
      </svg>`;
  }
  if (buildingId === "goldMine") {
    return `
      <svg viewBox="0 0 90 80" width="84" height="74" aria-hidden="true">
        <rect x="18" y="36" width="54" height="34" rx="8" fill="#7f5539" stroke="#2c1608" stroke-width="3"/>
        <rect x="26" y="48" width="38" height="18" rx="4" fill="#2c3e50"/>
        <circle cx="36" cy="54" r="6" fill="#f1c40f"/>
        <circle cx="46" cy="51" r="7" fill="#f39c12"/>
        <circle cx="55" cy="55" r="6" fill="#f1c40f"/>
        <rect x="24" y="20" width="42" height="14" rx="4" fill="${accent}" stroke="#2c1608" stroke-width="2.5"/>
      </svg>`;
  }
  if (buildingId === "elixirCollector") {
    return `
      <svg viewBox="0 0 90 80" width="84" height="74" aria-hidden="true">
        <rect x="24" y="54" width="42" height="18" rx="5" fill="#4a3525" stroke="#1a1a1a" stroke-width="2.5"/>
        <rect x="28" y="22" width="34" height="36" rx="10" fill="rgba(232, 67, 147, 0.28)" stroke="#dfe6e9" stroke-width="3"/>
        <rect x="31" y="34" width="28" height="21" rx="7" fill="#e84393"/>
        <rect x="24" y="16" width="42" height="10" rx="4" fill="${accent}" stroke="#1a1a1a" stroke-width="2.5"/>
      </svg>`;
  }
  // spellFactory
  return `
    <svg viewBox="0 0 90 80" width="84" height="74" aria-hidden="true">
      <polygon points="22,68 30,30 60,30 68,68" fill="#5b4b8a" stroke="#1f1638" stroke-width="3"/>
      <ellipse cx="45" cy="28" rx="22" ry="8" fill="#8e44ad" stroke="#1f1638" stroke-width="2.5"/>
      <circle cx="45" cy="18" r="10" fill="#00cec9" stroke="${accent}" stroke-width="3"/>
      <rect x="38" y="46" width="14" height="22" rx="7" fill="#1f1638"/>
    </svg>`;
}

function renderVillageSection(justUpgradedId = null) {
  const bonusesText = document.getElementById("village-bonuses-text");
  if (bonusesText) {
    const goldBoostPct = (villageLevels.townHall - 1) * 10;
    const passiveGold = (villageLevels.goldMine - 1) * 20;
    const passiveElixir = (villageLevels.elixirCollector - 1) * 15;
    bonusesText.textContent =
      `Town Hall Lv.${villageLevels.townHall} • +${goldBoostPct}% Gold Boost • +${passiveGold} Gold / +${passiveElixir} Elixir per tower`;
  }

  const buildingsGrid = document.getElementById("village-buildings-grid");
  if (buildingsGrid) {
    buildingsGrid.innerHTML = "";
    BUILDINGS_CONFIG.forEach((b) => {
      const level = villageLevels[b.id] || 1;
      const isMax = level >= b.maxLevel;
      const cost = isMax ? 0 : b.upgradeCosts[level - 1];
      const canAfford = !isMax && goldCount >= cost;

      const card = document.createElement("div");
      card.className = `building-card${justUpgradedId === b.id ? " upgraded-pop" : ""}`;

      card.innerHTML = `
        <span class="building-level-pill">Lv. ${level} / ${b.maxLevel}</span>
        <div class="building-art">${getVillageBuildingSVG(b.id, level)}</div>
        <h4>${b.name}</h4>
        <p class="card-perk">${b.describePerk(level)}</p>
      `;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "coc-btn coc-btn-upgrade";
      if (isMax) {
        btn.disabled = true;
        btn.textContent = "MAX LEVEL ⭐";
      } else {
        btn.disabled = !canAfford;
        btn.innerHTML = `<i class="fa-solid fa-arrow-up"></i> UPGRADE (${cost} 🪙)`;
        btn.addEventListener("click", () => upgradeBuilding(b.id));
      }
      card.appendChild(btn);
      buildingsGrid.appendChild(card);
    });
  }

  const spellGrid = document.getElementById("spell-shop-grid");
  if (spellGrid) {
    spellGrid.innerHTML = "";
    const maxCap = getMaxSpellCapacity();
    SPELLS_CONFIG.forEach((spell) => {
      const owned = spellInventory[spell.id] || 0;
      const cost = getSpellBrewCost(spell.baseCost);
      const isFull = owned >= maxCap;
      const canAfford = !isFull && elixirCount >= cost;

      const card = document.createElement("div");
      card.className = "spell-card";
      card.innerHTML = `
        <span class="spell-owned-pill">Owned: ${owned} / ${maxCap}</span>
        <div class="spell-icon-big">${spell.icon}</div>
        <h4>${spell.name}</h4>
        <p class="card-perk">${spell.desc}</p>
      `;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "coc-btn coc-btn-brew";
      if (isFull) {
        btn.disabled = true;
        btn.textContent = "BAG FULL";
      } else {
        btn.disabled = !canAfford;
        btn.innerHTML = `<i class="fa-solid fa-flask"></i> BREW (${cost} 🧪)`;
        btn.addEventListener("click", () => brewSpell(spell.id));
      }
      card.appendChild(btn);
      spellGrid.appendChild(card);
    });
  }
}

async function upgradeBuilding(buildingId) {
  await ensureAudioStarted();
  const cfg = BUILDINGS_CONFIG.find(b => b.id === buildingId);
  if (!cfg) return;
  const level = villageLevels[buildingId] || 1;
  if (level >= cfg.maxLevel) return;

  const cost = cfg.upgradeCosts[level - 1];
  if (goldCount < cost) {
    playSound("incorrect");
    showToast(`Need ${cost} Gold 🪙 to upgrade ${cfg.name}!`);
    return;
  }

  goldCount -= cost;
  villageLevels[buildingId] = level + 1;
  playSound("upgrade");
  saveProgress();
  updateHeaderUI();
  renderVillageSection(buildingId);
  showToast(`🔨 ${cfg.name} upgraded to Lv.${level + 1}!`);
}

async function brewSpell(spellId) {
  await ensureAudioStarted();
  const cfg = SPELLS_CONFIG.find(s => s.id === spellId);
  if (!cfg) return;
  const maxCap = getMaxSpellCapacity();
  const owned = spellInventory[spellId] || 0;
  if (owned >= maxCap) {
    showToast("Spell bag is full! Upgrade your Spell Factory for more room.");
    return;
  }

  const cost = getSpellBrewCost(cfg.baseCost);
  if (elixirCount < cost) {
    playSound("incorrect");
    showToast(`Need ${cost} Elixir 🧪 to brew ${cfg.name}!`);
    return;
  }

  elixirCount -= cost;
  spellInventory[spellId] = owned + 1;
  playSound("spell");
  saveProgress();
  updateHeaderUI();
  renderVillageSection();
  showToast(`${cfg.icon} Brewed ${cfg.name}!`);
}

/* =========================================================
   CAMPAIGN MAP & BATTLE SETUP
   ========================================================= */

function updateBaseLocksUI() {
  for (let i = 0; i <= 3; i++) {
    const card = document.getElementById(`base-card-${i}`);
    const btn = document.getElementById(`btn-base-${i}`);
    const starsBadge = document.getElementById(`base-stars-${i}`);
    if (!card || !btn) continue;

    if (starsBadge) {
      const earned = baseBestStars[i] || 0;
      starsBadge.textContent = "★".repeat(earned) + "☆".repeat(3 - earned);
    }

    if (i <= highestUnlockedBaseIndex) {
      card.classList.remove("locked");
      card.classList.add("unlocked");
      btn.className = i === 3 ? "coc-btn coc-btn-attack boss-btn" : "coc-btn coc-btn-attack";
      btn.innerHTML = i === 3 ? "WAR ATTACK" : "ATTACK BASE";
    } else {
      card.classList.remove("unlocked");
      card.classList.add("locked");
      btn.className = "coc-btn coc-btn-locked";
      btn.innerHTML = '<i class="fa-solid fa-lock"></i> LOCKED';
    }
  }
}

function getEnemyBuildingSVG(baseIndex) {
  if (baseIndex === 0) {
    return `
      <svg viewBox="0 0 110 95" width="104" height="90" aria-hidden="true">
        <ellipse cx="55" cy="84" rx="42" ry="9" fill="rgba(0,0,0,0.35)"/>
        <rect x="24" y="54" width="62" height="28" rx="6" fill="#7f5539" stroke="#2c1608" stroke-width="3"/>
        <circle cx="34" cy="76" r="10" fill="#4a3525" stroke="#1a1a1a" stroke-width="3"/>
        <circle cx="76" cy="76" r="10" fill="#4a3525" stroke="#1a1a1a" stroke-width="3"/>
        <rect x="14" y="34" width="56" height="24" rx="10" fill="#2c3e50" stroke="#111" stroke-width="3"/>
        <ellipse cx="14" cy="46" rx="7" ry="12" fill="#111" stroke="#576574" stroke-width="2"/>
        <rect x="44" y="32" width="20" height="28" rx="4" fill="#b7950b" stroke="#2c1608" stroke-width="2"/>
      </svg>`;
  }
  if (baseIndex === 1) {
    return `
      <svg viewBox="0 0 110 100" width="104" height="94" aria-hidden="true">
        <ellipse cx="55" cy="89" rx="40" ry="9" fill="rgba(0,0,0,0.35)"/>
        <rect x="30" y="34" width="50" height="54" rx="4" fill="#9c6644" stroke="#2c1608" stroke-width="3"/>
        <rect x="24" y="20" width="62" height="18" rx="4" fill="#6f4e37" stroke="#2c1608" stroke-width="3"/>
        <rect x="28" y="12" width="12" height="10" fill="#b08968" stroke="#2c1608" stroke-width="2"/>
        <rect x="49" y="12" width="12" height="10" fill="#b08968" stroke="#2c1608" stroke-width="2"/>
        <rect x="70" y="12" width="12" height="10" fill="#b08968" stroke="#2c1608" stroke-width="2"/>
        <circle cx="55" cy="18" r="7" fill="#ff6b9d" stroke="#1a1a1a" stroke-width="2"/>
        <rect x="46" y="56" width="18" height="32" rx="8" fill="#3d2413" stroke="#2c1608" stroke-width="2"/>
      </svg>`;
  }
  if (baseIndex === 2) {
    return `
      <svg viewBox="0 0 110 104" width="104" height="96" aria-hidden="true">
        <ellipse cx="55" cy="92" rx="40" ry="9" fill="rgba(0,0,0,0.35)"/>
        <polygon points="32,90 40,28 70,28 78,90" fill="#5b4b8a" stroke="#1f1638" stroke-width="3"/>
        <rect x="28" y="22" width="54" height="12" rx="4" fill="#7c63b8" stroke="#1f1638" stroke-width="3"/>
        <circle cx="55" cy="14" r="11" fill="#00cec9" stroke="#ffffff" stroke-width="2.5"/>
        <circle cx="52" cy="11" r="4" fill="#ffffff" opacity="0.8"/>
        <rect x="47" y="54" width="16" height="24" rx="8" fill="#1f1638"/>
      </svg>`;
  }
  return `
    <svg viewBox="0 0 116 105" width="110" height="98" aria-hidden="true">
      <ellipse cx="58" cy="93" rx="46" ry="9" fill="rgba(0,0,0,0.4)"/>
      <rect x="18" y="42" width="80" height="48" rx="6" fill="#95a5a6" stroke="#2c3e50" stroke-width="3"/>
      <polygon points="12,44 58,10 104,44" fill="#c0392b" stroke="#2c1608" stroke-width="3"/>
      <polygon points="40,44 58,22 76,44" fill="#f1c40f" stroke="#2c1608" stroke-width="2"/>
      <rect x="44" y="60" width="28" height="30" rx="4" fill="#5c3a21" stroke="#2c1608" stroke-width="3"/>
      <circle cx="58" cy="30" r="6" fill="#ffeaa7" stroke="#2c1608" stroke-width="2"/>
    </svg>`;
}

function getEnemyProjectileEmoji(baseIndex) {
  if (baseIndex === 0) return "💣";
  if (baseIndex === 1) return "🏹";
  if (baseIndex === 2) return "🔮";
  return "🔥";
}

async function selectMission(missionName, baseIndex) {
  await ensureAudioStarted();

  if (baseIndex > highestUnlockedBaseIndex) {
    const card = document.getElementById(`base-card-${baseIndex}`);
    if (card) {
      card.classList.add("shake-target");
      setTimeout(() => card.classList.remove("shake-target"), 400);
    }
    showToast("🔒 Base Locked! Clear the previous mission to unlock it.");
    playSound("incorrect");
    return;
  }

  currentMission = missionName;
  currentMissionBaseIndex = baseIndex;

  missionQuestions = gameQuestions.filter(q =>
    q.mission.toLowerCase().includes(missionName.toLowerCase())
  );

  if (missionQuestions.length === 0) {
    missionQuestions = gameQuestions.slice(baseIndex * 5, (baseIndex + 1) * 5);
  }

  currentMissionQuestionIndex = 0;
  comboStreak = 0;
  missionMistakes = 0;
  missionLoot = { gold: 0, elixir: 0, gems: 0 };

  document.getElementById("home-tabs").classList.add("hidden");
  document.getElementById("map-section").classList.add("hidden");
  document.getElementById("village-section").classList.add("hidden");
  document.getElementById("battle-section").classList.remove("hidden");

  loadMissionQuestion();
}

function returnToMap() {
  clearTimeout(stepTransitionTimer);
  isStepTransitioning = false;
  const fxLayer = document.getElementById("arena-fx-layer");
  if (fxLayer) fxLayer.innerHTML = "";
  closeResultModal();
  document.getElementById("battle-section").classList.add("hidden");
  document.getElementById("home-tabs").classList.remove("hidden");
  switchHomeTab("campaign");
}

function loadMissionQuestion() {
  clearTimeout(stepTransitionTimer);
  isStepTransitioning = false;
  const fxLayer = document.getElementById("arena-fx-layer");
  if (fxLayer) fxLayer.innerHTML = "";

  const q = missionQuestions[currentMissionQuestionIndex];
  if (!q) return;

  currentTowerHP = 100;
  activeStepIndex = 1;
  troopsRemaining = 3;
  activeBattleEffects = { freeze: false, rage: false, usedHintThisStep: false };

  updateTowerHPUI();
  updateSquadUI();
  updateComboUI();
  renderEnemyBuilding();
  syncBattleSpellAuras();
  updateBattleSpellBarUI();

  document.getElementById("next-btn").classList.add("hidden");
  document.getElementById("question-tracker").innerText =
    `Question ${currentMissionQuestionIndex + 1} of ${missionQuestions.length}`;
  document.getElementById("item-number").innerText = `Item ${q.id}`;
  document.getElementById("item-difficulty").innerText = q.mission;
  document.getElementById("problem-text").innerText = q.problem;

  renderSingleStep(q);
}

function renderEnemyBuilding() {
  const buildingEl = document.getElementById("enemy-building");
  if (!buildingEl) return;
  buildingEl.classList.remove("destroyed", "damaged", "firing", "frozen");
  buildingEl.innerHTML = getEnemyBuildingSVG(currentMissionBaseIndex);
}

function updateSquadUI() {
  const label = document.getElementById("troops-left-label");
  if (label) {
    label.textContent = `${troopsRemaining}/3`;
  }
  for (let i = 0; i < 3; i++) {
    const troop = document.getElementById(`troop-${i}`);
    if (!troop) continue;
    if (i < troopsRemaining) {
      troop.classList.remove("defeated");
    } else {
      troop.classList.add("defeated");
    }
  }
}

function updateComboUI() {
  const badge = document.getElementById("combo-badge");
  if (!badge) return;
  if (comboStreak >= 2) {
    badge.textContent = `🔥 ${comboStreak}x COMBO!`;
    badge.classList.remove("hidden");
  } else {
    badge.classList.add("hidden");
  }
}

function updateArenaStepVisuals() {
  const banner = document.getElementById("arena-status-banner");
  const scoutBalloon = document.getElementById("scout-balloon");
  const attackRoute = document.getElementById("attack-route");

  if (!banner || !scoutBalloon || !attackRoute) return;

  scoutBalloon.classList.add("hidden");
  attackRoute.classList.add("hidden");

  if (activeStepIndex === 1) {
    banner.textContent = "STEP 1: SCOUTING ENEMY BASE...";
    scoutBalloon.classList.remove("hidden");
  } else if (activeStepIndex === 2) {
    banner.textContent = "STEP 2: MAPPING ATTACK ROUTE!";
    attackRoute.classList.remove("hidden");
  } else if (activeStepIndex === 3) {
    banner.textContent = "STEP 3: DEPLOY TROOPS & STRIKE!";
  } else if (activeStepIndex === 4) {
    banner.textContent = "STEP 4: VERIFY & CLAIM LOOT!";
  } else {
    banner.textContent = "💥 BASE DEFENSE DESTROYED!";
  }
}

/* =========================================================
   BATTLE SPELL CASTING
   ========================================================= */

function syncBattleSpellAuras() {
  const buildingEl = document.getElementById("enemy-building");
  const squadEl = document.getElementById("troop-squad");
  if (buildingEl) buildingEl.classList.toggle("frozen", activeBattleEffects.freeze);
  if (squadEl) squadEl.classList.toggle("enraged", activeBattleEffects.rage);
}

function updateBattleSpellBarUI() {
  const freezeBtn = document.getElementById("cast-freeze-btn");
  const rageBtn = document.getElementById("cast-rage-btn");
  const hintBtn = document.getElementById("cast-hint-btn");

  const freezeQty = document.getElementById("battle-qty-freeze");
  const rageQty = document.getElementById("battle-qty-rage");
  const hintQty = document.getElementById("battle-qty-hint");

  if (freezeQty) freezeQty.textContent = spellInventory.freeze;
  if (rageQty) rageQty.textContent = spellInventory.rage;
  if (hintQty) hintQty.textContent = spellInventory.hint;

  const stepFinished = activeStepIndex > 4 || troopsRemaining === 0 || isStepTransitioning;
  const remainingWrongCount = Array.from(document.querySelectorAll("#polya-steps-container .option-btn"))
    .filter(btn => btn.dataset.correct !== "true" && !btn.disabled).length;

  if (freezeBtn) {
    freezeBtn.classList.toggle("active-effect", activeBattleEffects.freeze);
    freezeBtn.disabled = stepFinished || activeBattleEffects.freeze || spellInventory.freeze <= 0;
  }
  if (rageBtn) {
    rageBtn.classList.toggle("active-effect", activeBattleEffects.rage);
    rageBtn.disabled = stepFinished || activeBattleEffects.rage || spellInventory.rage <= 0;
  }
  if (hintBtn) {
    hintBtn.classList.toggle("active-effect", activeBattleEffects.usedHintThisStep);
    hintBtn.disabled =
      stepFinished ||
      activeBattleEffects.usedHintThisStep ||
      spellInventory.hint <= 0 ||
      remainingWrongCount <= 1;
  }
}

async function castBattleSpell(spellId) {
  await ensureAudioStarted();
  if (activeStepIndex > 4 || troopsRemaining === 0 || isStepTransitioning) return;

  if ((spellInventory[spellId] || 0) <= 0) {
    playSound("incorrect");
    showToast("Out of that spell! Brew more in My Village.");
    return;
  }

  if (spellId === "freeze") {
    if (activeBattleEffects.freeze) return;
    spellInventory.freeze -= 1;
    activeBattleEffects.freeze = true;
    playSound("spell");
    syncBattleSpellAuras();
    showToast("❄️ Freeze active! Enemy tower can't hit you on your next mistake.");
  } else if (spellId === "rage") {
    if (activeBattleEffects.rage) return;
    spellInventory.rage -= 1;
    activeBattleEffects.rage = true;
    playSound("spell");
    syncBattleSpellAuras();
    showToast("⚡ Rage active! Your next correct step earns 2x Gold & Elixir!");
  } else if (spellId === "hint") {
    if (activeBattleEffects.usedHintThisStep) return;
    const wrongBtns = Array.from(document.querySelectorAll("#polya-steps-container .option-btn"))
      .filter(btn => btn.dataset.correct !== "true" && !btn.disabled);

    if (wrongBtns.length <= 1) {
      showToast("Only 1 wrong choice left — save your 50/50 Hint!");
      return;
    }

    // Shuffle wrong choices before eliminating so it never favors one position
    for (let i = wrongBtns.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [wrongBtns[i], wrongBtns[j]] = [wrongBtns[j], wrongBtns[i]];
    }

    spellInventory.hint -= 1;
    activeBattleEffects.usedHintThisStep = true;
    const eliminateCount = Math.min(wrongBtns.length - 1, Math.max(1, Math.floor((wrongBtns.length + 1) / 2)));
    wrongBtns.slice(0, eliminateCount).forEach((btn) => {
      btn.disabled = true;
      btn.classList.add("hint-eliminated");
    });
    playSound("spell");
    showToast(`🧪 50/50 Hint removed ${eliminateCount} wrong option${eliminateCount === 1 ? "" : "s"} for this step!`);
  }

  saveProgress();
  updateHeaderUI();
  updateBattleSpellBarUI();
}

/* =========================================================
   MULTIPLE-CHOICE STEP RENDERING & COMBAT
   ========================================================= */

function getShuffledOptions(options) {
  const copy = options.map(opt => ({ ...opt }));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  const letters = ["A", "B", "C", "D", "E", "F"];
  return copy.map((opt, idx) => {
    const cleanText = opt.label.replace(/^[A-Za-z]\.\s*/, "");
    return {
      ...opt,
      displayLabel: `${letters[idx] || idx + 1}. ${cleanText}`
    };
  });
}

// Render ONLY 1 Step at a time
function renderSingleStep(questionObj) {
  const container = document.getElementById("polya-steps-container");
  container.innerHTML = "";
  isStepTransitioning = false;
  activeBattleEffects.usedHintThisStep = false;

  const stepsKeys = ["step1", "step2", "step3", "step4"];
  const key = stepsKeys[activeStepIndex - 1];
  const stepData = questionObj.steps[key];
  if (!stepData) return;

  updateArenaStepVisuals();

  const stepCard = document.createElement("div");
  stepCard.className = "polya-step-card single-step-card";

  const header = document.createElement("div");
  header.className = "step-header";

  const pill = document.createElement("span");
  pill.className = "step-pill";
  pill.textContent = `Step ${activeStepIndex} of 4`;

  const title = document.createElement("h4");
  title.textContent = stepData.title;

  header.appendChild(pill);
  header.appendChild(title);

  const optionsList = document.createElement("div");
  optionsList.className = "options-list";

  const shuffledOptions = getShuffledOptions(stepData.options);
  shuffledOptions.forEach((opt) => {
    const btn = document.createElement("button");
    btn.className = "option-btn";
    btn.dataset.correct = opt.correct ? "true" : "false";
    btn.textContent = opt.displayLabel;
    btn.addEventListener("click", (e) => checkAnswer(btn, opt.correct, e));
    optionsList.appendChild(btn);
  });

  stepCard.appendChild(header);
  stepCard.appendChild(optionsList);
  container.appendChild(stepCard);
  updateBattleSpellBarUI();
}

function triggerPlayerAttackFX(stepNumber, damageAmount, isEnraged = false) {
  const arena = document.getElementById("battle-arena");
  const fxLayer = document.getElementById("arena-fx-layer");
  const building = document.getElementById("enemy-building");

  for (let i = 0; i < troopsRemaining; i++) {
    const troop = document.getElementById(`troop-${i}`);
    if (troop) {
      troop.classList.remove("charging");
      void troop.offsetWidth;
      troop.classList.add("charging");
    }
  }

  if (!fxLayer) return;

  const projectilesByStep = {
    1: "🔭",
    2: "⚡",
    3: "🔥",
    4: "💥"
  };

  const proj = document.createElement("div");
  proj.className = "fx-projectile to-enemy";
  proj.textContent = isEnraged ? "⚡🔥" : (projectilesByStep[stepNumber] || "⚔️");
  fxLayer.appendChild(proj);

  setTimeout(() => {
    proj.remove();
    if (building) {
      building.classList.remove("damaged");
      void building.offsetWidth;
      building.classList.add("damaged");
      if (currentTowerHP <= 0) {
        building.classList.add("destroyed");
      }
    }
    if (arena) {
      arena.classList.remove("arena-shake");
      void arena.offsetWidth;
      arena.classList.add("arena-shake");
    }

    const boom = document.createElement("div");
    boom.className = "fx-boom";
    boom.style.right = "12%";
    boom.style.bottom = "54px";
    boom.textContent = currentTowerHP <= 0 ? "💥CRUSHED!" : (isEnraged ? "⚡2x CRIT!" : "💥HIT!");
    fxLayer.appendChild(boom);

    const dmg = document.createElement("div");
    dmg.className = "arena-damage-num enemy-dmg";
    dmg.textContent = `-${damageAmount}% HP`;
    fxLayer.appendChild(dmg);

    setTimeout(() => {
      boom.remove();
      dmg.remove();
    }, 950);
  }, 360);
}

function triggerEnemyCounterattackFX(hitTroopIndex) {
  const arena = document.getElementById("battle-arena");
  const fxLayer = document.getElementById("arena-fx-layer");
  const building = document.getElementById("enemy-building");

  if (building) {
    building.classList.remove("firing");
    void building.offsetWidth;
    building.classList.add("firing");
  }

  if (!fxLayer) return;

  const proj = document.createElement("div");
  proj.className = "fx-projectile to-player";
  proj.textContent = getEnemyProjectileEmoji(currentMissionBaseIndex);
  fxLayer.appendChild(proj);

  setTimeout(() => {
    proj.remove();
    const hitTroop = document.getElementById(`troop-${hitTroopIndex}`);
    if (hitTroop) {
      hitTroop.classList.add("hit");
      setTimeout(() => {
        hitTroop.classList.remove("hit");
        updateSquadUI();
      }, 360);
    }

    if (arena) {
      arena.classList.remove("arena-shake");
      void arena.offsetWidth;
      arena.classList.add("arena-shake");
    }

    const dmg = document.createElement("div");
    dmg.className = "arena-damage-num player-dmg";
    dmg.textContent = "💔 -1 Troop!";
    fxLayer.appendChild(dmg);
    setTimeout(() => dmg.remove(), 950);
  }, 360);
}

function checkAnswer(buttonEl, isCorrect, event) {
  ensureAudioStarted();

  const parentList = buttonEl.parentElement;
  const buttons = parentList.querySelectorAll(".option-btn");
  buttons.forEach(btn => btn.disabled = true);

  const targetCard = document.getElementById("target-card");

  if (isCorrect) {
    buttonEl.classList.add("correct");
    comboStreak += 1;
    updateComboUI();
    playSound("correct");

    const comboBonus = comboStreak >= 2 ? Math.min(comboStreak - 1, 3) * 10 : 0;
    const thMultiplier = 1 + (villageLevels.townHall - 1) * 0.1;
    const rageMultiplier = activeBattleEffects.rage ? 2 : 1;

    let goldReward = Math.round((50 + comboBonus) * thMultiplier) * rageMultiplier;
    let elixirReward = 30 * rageMultiplier;

    const wasRaged = activeBattleEffects.rage;
    activeBattleEffects.rage = false;
    syncBattleSpellAuras();

    const currentStep = activeStepIndex;
    currentTowerHP = Math.max(0, currentTowerHP - 25);

    // Passive Mine / Collector payout on finishing the tower
    let mineBonus = 0;
    let collectorBonus = 0;
    if (currentStep === 4) {
      mineBonus = (villageLevels.goldMine - 1) * 20;
      collectorBonus = (villageLevels.elixirCollector - 1) * 15;
      goldReward += mineBonus;
      elixirReward += collectorBonus;
    }

    totalStars += 1;
    goldCount += goldReward;
    elixirCount += elixirReward;
    missionLoot.gold += goldReward;
    missionLoot.elixir += elixirReward;

    const lootX = event?.clientX || window.innerWidth / 2;
    const lootY = event?.clientY || window.innerHeight / 2;
    const tags = [];
    if (wasRaged) tags.push("2x RAGE!");
    if (comboBonus > 0) tags.push(`+${comboBonus} Combo`);
    if (mineBonus > 0) tags.push(`+${mineBonus} Mine`);
    const tagStr = tags.length ? ` (${tags.join(", ")})` : "";
    spawnLootText(lootX, lootY, `+${goldReward} Gold! 🪙${tagStr}`);

    triggerPlayerAttackFX(currentStep, 25, wasRaged);
    updateTowerHPUI();
    updateHeaderUI();

    activeStepIndex++;

    if (activeStepIndex <= 4) {
      isStepTransitioning = true;
      updateBattleSpellBarUI();
      saveProgress();
      clearTimeout(stepTransitionTimer);
      stepTransitionTimer = setTimeout(() => {
        renderSingleStep(missionQuestions[currentMissionQuestionIndex]);
      }, 650);
    } else {
      updateBattleSpellBarUI();
      updateArenaStepVisuals();
      setTimeout(() => playSound("victory"), 320);

      gemCount += 2;
      missionLoot.gems += 2;
      updateHeaderUI();
      saveProgress();

      const isLastQuestion = currentMissionQuestionIndex === missionQuestions.length - 1;
      const nextBtn = document.getElementById("next-btn");

      if (isLastQuestion) {
        nextBtn.innerHTML = 'BASE DESTROYED! CLAIM VICTORY <i class="fa-solid fa-trophy"></i>';
      } else {
        nextBtn.innerHTML = 'NEXT QUESTION <i class="fa-solid fa-forward"></i>';
      }
      nextBtn.classList.remove("hidden");
    }
  } else {
    buttonEl.classList.add("incorrect");
    playSound("incorrect");

    targetCard.classList.add("shake-target");
    setTimeout(() => targetCard.classList.remove("shake-target"), 400);

    // Freeze Spell blocks enemy counterattack!
    if (activeBattleEffects.freeze) {
      activeBattleEffects.freeze = false;
      syncBattleSpellAuras();
      updateBattleSpellBarUI();
      const fxLayer = document.getElementById("arena-fx-layer");
      if (fxLayer) {
        const shieldTxt = document.createElement("div");
        shieldTxt.className = "arena-damage-num enemy-dmg";
        shieldTxt.textContent = "❄️ FROZEN! Blocked!";
        fxLayer.appendChild(shieldTxt);
        setTimeout(() => shieldTxt.remove(), 950);
      }
      showToast("❄️ Freeze Spell blocked the counterattack!");

      setTimeout(() => {
        buttons.forEach(btn => {
          if (!btn.classList.contains("incorrect") && !btn.classList.contains("hint-eliminated")) {
            btn.disabled = false;
          }
        });
        updateBattleSpellBarUI();
      }, 650);
      return;
    }

    comboStreak = 0;
    missionMistakes += 1;
    updateComboUI();

    const hitIndex = troopsRemaining - 1;
    troopsRemaining = Math.max(0, troopsRemaining - 1);
    triggerEnemyCounterattackFX(hitIndex);
    updateBattleSpellBarUI();

    if (troopsRemaining === 0) {
      setTimeout(() => {
        playSound("defeat");
        showDefeatModal();
      }, 750);
    } else {
      setTimeout(() => {
        buttons.forEach(btn => {
          if (!btn.classList.contains("incorrect") && !btn.classList.contains("hint-eliminated")) {
            btn.disabled = false;
          }
        });
        updateBattleSpellBarUI();
      }, 750);
    }
  }
}

function updateTowerHPUI() {
  const hpFill = document.getElementById("enemy-hp-fill");
  const badge = document.getElementById("enemy-destruction-badge");
  if (hpFill) {
    hpFill.style.width = `${currentTowerHP}%`;
    if (currentTowerHP <= 25) {
      hpFill.style.background = "linear-gradient(90deg, #e74c3c, #c0392b)";
    } else if (currentTowerHP <= 50) {
      hpFill.style.background = "linear-gradient(90deg, #f39c12, #d35400)";
    } else {
      hpFill.style.background = "linear-gradient(90deg, #2ecc71, #27ae60)";
    }
  }
  if (badge) {
    badge.textContent = `${100 - currentTowerHP}% DESTROYED`;
  }
}

function spawnLootText(x, y, text) {
  const loot = document.createElement("div");
  loot.className = "floating-loot";
  loot.innerText = text;
  loot.style.left = `${x}px`;
  loot.style.top = `${y}px`;
  document.body.appendChild(loot);

  setTimeout(() => loot.remove(), 1200);
}

function calculateMissionStars() {
  if (missionMistakes === 0) return 3;
  if (missionMistakes <= 2) return 2;
  return 1;
}

function showVictoryModal(unlockedNewBase) {
  const modal = document.getElementById("result-modal");
  const card = document.getElementById("result-modal-card");
  const ribbon = document.getElementById("modal-ribbon");
  const starsWrap = document.getElementById("modal-stars");
  const subtitle = document.getElementById("modal-subtitle");
  const message = document.getElementById("modal-message");
  const lootGrid = document.getElementById("modal-loot-grid");
  const actions = document.getElementById("modal-actions");

  const earnedStars = calculateMissionStars();
  if (earnedStars > (baseBestStars[currentMissionBaseIndex] || 0)) {
    baseBestStars[currentMissionBaseIndex] = earnedStars;
  }
  saveProgress();

  card.classList.remove("defeat");
  ribbon.textContent = "VICTORY!";
  subtitle.textContent = `${currentMission} Base Destroyed!`;

  const unlockNote = unlockedNewBase
    ? " 🔓 Next Enemy Base Unlocked!"
    : earnedStars < 3
      ? " Replay with fewer mistakes to earn 3 Stars!"
      : " Flawless 3-Star Raid!";
  message.textContent = `100% Destruction with ${missionMistakes} mistake${missionMistakes === 1 ? "" : "s"}.${unlockNote}`;

  starsWrap.classList.remove("hidden");
  const slots = starsWrap.querySelectorAll(".star-slot");
  slots.forEach(s => s.classList.remove("earned"));
  slots.forEach((slot, idx) => {
    if (idx < earnedStars) {
      setTimeout(() => {
        slot.classList.add("earned");
        playSound("star");
      }, (idx + 1) * 240);
    }
  });

  lootGrid.classList.remove("hidden");
  document.getElementById("modal-gold").textContent = `+${missionLoot.gold}`;
  document.getElementById("modal-elixir").textContent = `+${missionLoot.elixir}`;
  document.getElementById("modal-gems").textContent = `+${missionLoot.gems}`;

  actions.innerHTML = "";
  const replayBtn = document.createElement("button");
  replayBtn.className = "coc-btn coc-btn-secondary";
  replayBtn.innerHTML = '<i class="fa-solid fa-rotate-right"></i> REPLAY';
  replayBtn.addEventListener("click", () => {
    closeResultModal();
    selectMission(currentMission, currentMissionBaseIndex);
  });

  const villageBtn = document.createElement("button");
  villageBtn.className = "coc-btn coc-btn-upgrade";
  villageBtn.innerHTML = '<i class="fa-solid fa-chess-rook"></i> MY VILLAGE';
  villageBtn.addEventListener("click", () => {
    returnToMap();
    switchHomeTab("village");
  });

  const mapBtn = document.createElement("button");
  mapBtn.className = "coc-btn coc-btn-attack";
  mapBtn.innerHTML = '<i class="fa-solid fa-map"></i> BASE MAP';
  mapBtn.addEventListener("click", returnToMap);

  actions.appendChild(replayBtn);
  actions.appendChild(villageBtn);
  actions.appendChild(mapBtn);
  modal.classList.remove("hidden");
}

function showDefeatModal() {
  const modal = document.getElementById("result-modal");
  const card = document.getElementById("result-modal-card");
  const ribbon = document.getElementById("modal-ribbon");
  const starsWrap = document.getElementById("modal-stars");
  const subtitle = document.getElementById("modal-subtitle");
  const message = document.getElementById("modal-message");
  const lootGrid = document.getElementById("modal-loot-grid");
  const actions = document.getElementById("modal-actions");

  card.classList.add("defeat");
  ribbon.textContent = "DEFEAT!";
  starsWrap.classList.add("hidden");
  lootGrid.classList.add("hidden");
  subtitle.textContent = "Your Squad Fell in Battle!";
  message.textContent = "The enemy defense knocked out all 3 troops. Brew spells in My Village or strike again!";

  actions.innerHTML = "";
  const retryBtn = document.createElement("button");
  retryBtn.className = "coc-btn coc-btn-attack";
  retryBtn.innerHTML = '<i class="fa-solid fa-rotate-right"></i> RETRY QUESTION';
  retryBtn.addEventListener("click", () => {
    closeResultModal();
    loadMissionQuestion();
  });

  const mapBtn = document.createElement("button");
  mapBtn.className = "coc-btn coc-btn-secondary";
  mapBtn.innerHTML = '<i class="fa-solid fa-arrow-left"></i> BASE MAP';
  mapBtn.addEventListener("click", returnToMap);

  actions.appendChild(retryBtn);
  actions.appendChild(mapBtn);
  modal.classList.remove("hidden");
}

function closeResultModal() {
  const modal = document.getElementById("result-modal");
  if (modal) modal.classList.add("hidden");
}

function nextProblem() {
  if (currentMissionQuestionIndex < missionQuestions.length - 1) {
    currentMissionQuestionIndex++;
    loadMissionQuestion();
  } else {
    let unlockedNewBase = false;
    if (currentMissionBaseIndex >= highestUnlockedBaseIndex && highestUnlockedBaseIndex < 3) {
      highestUnlockedBaseIndex = currentMissionBaseIndex + 1;
      unlockedNewBase = true;
    }
    showVictoryModal(unlockedNewBase);
  }
}

window.switchHomeTab = switchHomeTab;
window.castBattleSpell = castBattleSpell;
window.selectMission = selectMission;
window.returnToMap = returnToMap;
window.nextProblem = nextProblem;
