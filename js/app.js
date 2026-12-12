/**
 * LOL ARAM Mayhem - Archmage Mutual-Reset Helper PRO (v2.0)
 * Features:
 *  - All-champion Archmage Tier Ranking & Sidebar Min-AH Badges
 *  - Special filters: 🔥 完美互刷 / 💥 可刷大招 + Sort by Min AH
 *  - Bench Compare Tray (compare up to 4 ARAM bench champions side-by-side)
 *  - ARAM Build & Augment Haste Planner + Smart Gap-Fill Item Suggestions
 *  - Clickable 2-skill selection (Q/W/E/R) + Charge/Ammo cooldown support
 *  - Interactive "滾鍵盤" Real-Time Cast Loop Visualizer
 *  - Mini HUD Overlay Mode for 2nd monitor / in-game corner reference
 */
(function () {
  "use strict";

  const STORAGE_KEY_FAVS = "aram_archmage_favs_v1";
  const STORAGE_KEY_REFUND = "aram_archmage_refund_v1";
  const STORAGE_KEY_DDRAGON = "aram_archmage_ddragon_cache_v1";

  const PRESETS = window.ARAM_PRESETS || {
    augments: [],
    items: [],
    championTips: {},
  };

  const ROLE_LABELS = {
    ALL: "全部",
    FAV: "⭐ 收藏",
    PERFECT: "🔥 完美互刷",
    ULT_LOOP: "💥 可刷大招",
    Mage: "法師",
    Fighter: "鬥士",
    Assassin: "刺客",
    Tank: "坦克",
    Marksman: "射手",
    Support: "輔助",
  };

  const ROLE_ORDER = [
    "ALL",
    "FAV",
    "PERFECT",
    "ULT_LOOP",
    "Mage",
    "Fighter",
    "Assassin",
    "Tank",
    "Marksman",
    "Support",
  ];

  // State
  const state = {
    dataset: null,
    champions: [],
    summariesById: {},
    aliases: window.CHAMPION_ALIASES || {},
    favorites: new Set(),
    compareIds: [],
    searchQuery: "",
    activeRole: "ALL",
    sortByHaste: false,
    miniMode: false,
    selectedChampId: null,
    selectedSpellKeys: ["Q", "W"],
    inspectedRanks: null,
    refundRatio: 0.3,
    currentHaste: 0,
    extraHasteByKey: { Q: 0, W: 0, E: 0, R: 0 },
    castDelay: 0.25,
    loopMode: "BOTH",
    // Target Skill Focus (null | "Q" | "W" | "E" | "R")
    focusSkillKey: null,
    focusSkillRank: null,
    // Build Planner selections
    selectedAugmentIds: new Set(),
    selectedItemIds: new Set(),
    itemCategoryFilter: "ALL",
  };

  // Interactive Cast Roller state (kept outside main render so animation runs smoothly)
  const roller = {
    timer: null,
    running: false,
    cdA: 0,
    cdB: 0,
    maxCdA: 1,
    maxCdB: 1,
    refundToA: 0,
    refundToB: 0,
    casts: 0,
    startTime: 0,
    nextCast: "A",
    autoCooldown: 0,
    keyA: "Q",
    keyB: "W",
  };

  // DOM refs
  const els = {
    patchBadge: document.getElementById("patchBadge"),
    syncDdragonBtn: document.getElementById("syncDdragonBtn"),
    checkUpdateBtn: document.getElementById("checkUpdateBtn"),
    updateModal: document.getElementById("updateModal"),
    updateModalBody: document.getElementById("updateModalBody"),
    closeUpdateModalBtn: document.getElementById("closeUpdateModalBtn"),
    miniModeBtn: document.getElementById("miniModeBtn"),
    refundPresets: document.getElementById("refundPresets"),
    refundCustomInput: document.getElementById("refundCustomInput"),
    searchInput: document.getElementById("searchInput"),
    searchShortcutHint: document.getElementById("searchShortcutHint"),
    searchClearBtn: document.getElementById("searchClearBtn"),
    tagFilters: document.getElementById("tagFilters"),
    champCountLabel: document.getElementById("champCountLabel"),
    sortModeBtn: document.getElementById("sortModeBtn"),
    championGrid: document.getElementById("championGrid"),
    comparePanel: document.getElementById("comparePanel"),
    champHeader: document.getElementById("champHeader"),
    proTipBanner: document.getElementById("proTipBanner"),
    skillSelectHint: document.getElementById("skillSelectHint"),
    selectedPairIndicator: document.getElementById("selectedPairIndicator"),
    skillsGrid: document.getElementById("skillsGrid"),
    targetFocusPanel: document.getElementById("targetFocusPanel"),
    pairsStrip: document.getElementById("pairsStrip"),
    currentHasteSlider: document.getElementById("currentHasteSlider"),
    currentHasteInput: document.getElementById("currentHasteInput"),
    castModePresets: document.getElementById("castModePresets"),
    loopModePresets: document.getElementById("loopModePresets"),
    loopModeABtn: document.getElementById("loopModeABtn"),
    loopModeBBtn: document.getElementById("loopModeBBtn"),
    hasteProgressWrap: document.getElementById("hasteProgressWrap"),
    toggleBuilderBtn: document.getElementById("toggleBuilderBtn"),
    builderDrawer: document.getElementById("builderDrawer"),
    toggleAdvancedBtn: document.getElementById("toggleAdvancedBtn"),
    advancedDrawer: document.getElementById("advancedDrawer"),
    castDelayInput: document.getElementById("castDelayInput"),
    resetAdvancedBtn: document.getElementById("resetAdvancedBtn"),
    analysisPanel: document.getElementById("analysisPanel"),
    toast: document.getElementById("toast"),
  };

  let toastTimer = null;
  function showToast(msg, duration = 2600) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.add("hidden");
    }, duration);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatMaxAmmo(maxAmmo) {
    if (!Array.isArray(maxAmmo) || maxAmmo.length === 0) return "";
    const uniq = [...new Set(maxAmmo)];
    return uniq.length === 1 ? `${uniq[0]} 層` : `${maxAmmo.join("/")} 層`;
  }

  function formatSec(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return "-";
    return Number.isInteger(val) ? `${val}s` : `${Number(val.toFixed(2))}s`;
  }

  function getChampIconUrl(champ) {
    const v = state.dataset ? state.dataset.version : "16.24.1";
    return `https://ddragon.leagueoflegends.com/cdn/${v}/img/champion/${champ.image}`;
  }

  function getSpellIconUrl(spell) {
    const v = state.dataset ? state.dataset.version : "16.24.1";
    return `https://ddragon.leagueoflegends.com/cdn/${v}/img/spell/${spell.image}`;
  }

  function recomputeAllSummaries() {
    const map = {};
    const opts = { refundRatio: state.refundRatio, castDelay: state.castDelay };
    state.champions.forEach((c) => {
      map[c.id] = window.ArchmageCalc.summarizeChampion(c, opts);
    });
    state.summariesById = map;
  }

  function loadPersistedState() {
    try {
      const savedFavs = JSON.parse(localStorage.getItem(STORAGE_KEY_FAVS) || "[]");
      if (Array.isArray(savedFavs)) {
        state.favorites = new Set(savedFavs);
      }
    } catch (_) {}

    try {
      const savedRefund = parseFloat(localStorage.getItem(STORAGE_KEY_REFUND));
      if (savedRefund >= 0.05 && savedRefund <= 1.0) {
        state.refundRatio = savedRefund;
      }
    } catch (_) {}

    let baseData = window.CHAMPIONS_DATA || { version: "unknown", champions: [] };
    try {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEY_DDRAGON) || "null");
      if (cached && cached.champions && cached.champions.length > 0) {
        if (cached.version && cached.version !== baseData.version) {
          baseData = cached;
        }
      }
    } catch (_) {}

    state.dataset = baseData;
    state.champions = baseData.champions || [];
    recomputeAllSummaries();
  }

  function saveFavorites() {
    try {
      localStorage.setItem(STORAGE_KEY_FAVS, JSON.stringify([...state.favorites]));
    } catch (_) {}
  }

  function getCalcOptions() {
    return {
      refundRatio: state.refundRatio,
      currentHaste: state.currentHaste,
      extraHasteByKey: { ...state.extraHasteByKey },
      castDelay: state.castDelay,
      loopMode: state.loopMode,
    };
  }

  function getSelectedChampion() {
    return state.champions.find((c) => c.id === state.selectedChampId) || state.champions[0] || null;
  }

  function getFilteredChampions() {
    const q = state.searchQuery.trim().toLowerCase();
    const list = state.champions.filter((c) => {
      const sum = state.summariesById[c.id];
      if (state.activeRole === "FAV" && !state.favorites.has(c.id)) return false;
      if (state.activeRole === "PERFECT" && !(sum && sum.isPerfect)) return false;
      if (state.activeRole === "ULT_LOOP" && !(sum && sum.canLoopUlt)) return false;
      if (
        !["ALL", "FAV", "PERFECT", "ULT_LOOP"].includes(state.activeRole) &&
        !(c.tags || []).includes(state.activeRole)
      ) {
        return false;
      }
      if (!q) return true;

      const aliases = state.aliases[c.id] || [];
      const haystack = [c.id, c.nameTw, c.nameEn, c.titleTw, c.titleEn, ...aliases]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    if (state.sortByHaste) {
      list.sort((a, b) => {
        const sA = state.summariesById[a.id];
        const sB = state.summariesById[b.id];
        const hA = sA && sA.minHaste !== null ? sA.minHaste : 99999;
        const hB = sB && sB.minHaste !== null ? sB.minHaste : 99999;
        if (hA !== hB) return hA - hB;
        if (sA && sB && sA.canLoopUlt !== sB.canLoopUlt) {
          return sA.canLoopUlt ? -1 : 1;
        }
        return a.nameEn.localeCompare(b.nameEn);
      });
    }
    return list;
  }

  function autoSelectBestPairForChampion(champ) {
    const pairs = window.ArchmageCalc.analyzeChampion(champ, getCalcOptions());
    const bestBasic = pairs.find((p) => p.valid && !p.includesUlt) || pairs.find((p) => p.valid);
    if (bestBasic) {
      state.selectedSpellKeys = [bestBasic.spellA.key, bestBasic.spellB.key];
    } else {
      state.selectedSpellKeys = ["Q", "W"];
    }
    state.inspectedRanks = null;
  }

  function selectChampion(champId) {
    const champ = state.champions.find((c) => c.id === champId);
    if (!champ) return;
    stopRoller();
    state.selectedChampId = champ.id;
    state.loopMode = "BOTH";
    state.focusSkillKey = null;
    state.focusSkillRank = null;
    autoSelectBestPairForChampion(champ);
    renderModeControls();
    renderChampionGrid();
    renderWorkspace();
  }

  function toggleFocusSkill(spellKey) {
    const champ = getSelectedChampion();
    if (!champ) return;
    if (state.focusSkillKey === spellKey) {
      state.focusSkillKey = null;
      state.focusSkillRank = null;
    } else {
      state.focusSkillKey = spellKey;
      const sp = champ.spells.find((s) => s.key === spellKey);
      state.focusSkillRank = sp ? sp.cooldown.length || 1 : 1;
    }
    renderWorkspace();
  }

  function toggleSpellSelection(spellKey) {
    stopRoller();
    const idx = state.selectedSpellKeys.indexOf(spellKey);
    if (idx !== -1) {
      state.selectedSpellKeys.splice(idx, 1);
    } else if (state.selectedSpellKeys.length < 2) {
      state.selectedSpellKeys.push(spellKey);
    } else {
      state.selectedSpellKeys = [state.selectedSpellKeys[1], spellKey];
    }
    state.inspectedRanks = null;
    renderWorkspace();
  }

  function selectPairKeys(keyA, keyB) {
    stopRoller();
    state.selectedSpellKeys = [keyA, keyB];
    state.inspectedRanks = null;
    renderWorkspace();
  }

  function toggleCompareChampion(champId) {
    const idx = state.compareIds.indexOf(champId);
    if (idx !== -1) {
      state.compareIds.splice(idx, 1);
    } else {
      if (state.compareIds.length >= 4) {
        showToast("最多可同時對比 4 位備選區英雄");
        return;
      }
      state.compareIds.push(champId);
    }
    renderComparePanel();
    renderWorkspace();
  }

  function recalcHasteFromBuilder() {
    let globalHaste = 0;
    const extra = { Q: 0, W: 0, E: 0, R: 0 };

    PRESETS.augments.forEach((aug) => {
      if (!state.selectedAugmentIds.has(aug.id)) return;
      globalHaste += aug.globalHaste || 0;
      if (aug.extraByKey) {
        Object.keys(aug.extraByKey).forEach((k) => {
          extra[k] += aug.extraByKey[k];
        });
      }
    });

    PRESETS.items.forEach((it) => {
      if (!state.selectedItemIds.has(it.id)) return;
      globalHaste += it.haste || 0;
      if (it.extraR) {
        extra.R += it.extraR;
      }
    });

    state.currentHaste = globalHaste;
    state.extraHasteByKey = extra;

    els.currentHasteInput.value = globalHaste;
    els.currentHasteSlider.value = Math.min(500, globalHaste);

    ["Q", "W", "E", "R"].forEach((k) => {
      const inp = document.getElementById(`extraHaste${k}`);
      if (inp) inp.value = extra[k];
      const btn = document.querySelector(`.mini-toggle[data-extra-key="${k}"]`);
      if (btn) {
        btn.classList.toggle("active", extra[k] >= parseInt(btn.dataset.extraVal, 10));
      }
    });

    renderBuilderDrawer();
    renderWorkspace();
  }

  /* ==================== Interactive Cast Loop Roller ==================== */
  function stopRoller() {
    if (roller.timer) {
      clearInterval(roller.timer);
      roller.timer = null;
    }
    roller.running = false;
  }

  function resetRollerState(simResult, spellAKey, spellBKey) {
    stopRoller();
    roller.keyA = spellAKey;
    roller.keyB = spellBKey;
    roller.maxCdA = Math.max(0.1, simResult.simulation.actualCdA);
    roller.maxCdB = Math.max(0.1, simResult.simulation.actualCdB);
    roller.refundToA = simResult.refundToA;
    roller.refundToB = simResult.refundToB;
    roller.cdA = 0;
    roller.cdB = 0;
    roller.casts = 0;
    roller.startTime = 0;
    roller.nextCast = "A";
    roller.autoCooldown = 0;
  }

  function castInRoller(slot) {
    if (slot === "A" && roller.cdA > 0.01) return false;
    if (slot === "B" && roller.cdB > 0.01) return false;
    if (roller.casts === 0) {
      roller.startTime = performance.now();
    }
    roller.casts += 1;

    let flashedSlot = null;
    let refundAmt = 0;

    if (slot === "A") {
      roller.cdA = roller.maxCdA;
      if (roller.cdB > 0) {
        refundAmt = Math.min(roller.cdB, roller.refundToB);
        roller.cdB = Math.max(0, roller.cdB - roller.refundToB);
        flashedSlot = "B";
      }
      roller.nextCast = "B";
    } else {
      roller.cdB = roller.maxCdB;
      if (roller.cdA > 0) {
        refundAmt = Math.min(roller.cdA, roller.refundToA);
        roller.cdA = Math.max(0, roller.cdA - roller.refundToA);
        flashedSlot = "A";
      }
      roller.nextCast = "A";
    }

    updateRollerDOM(flashedSlot, refundAmt);
    ensureRollerTicker();
    return true;
  }

  function ensureRollerTicker() {
    if (roller.timer) return;
    const TICK_MS = 50;
    roller.timer = setInterval(() => {
      const dt = TICK_MS / 1000;
      roller.cdA = Math.max(0, roller.cdA - dt);
      roller.cdB = Math.max(0, roller.cdB - dt);

      if (roller.running) {
        roller.autoCooldown = Math.max(0, roller.autoCooldown - dt);
        if (roller.autoCooldown <= 0) {
          const castInterval = Math.max(0.18, state.castDelay || 0.22);
          if (roller.nextCast === "A" && roller.cdA <= 0.01) {
            castInRoller("A");
            roller.autoCooldown = castInterval;
          } else if (roller.nextCast === "B" && roller.cdB <= 0.01) {
            castInRoller("B");
            roller.autoCooldown = castInterval;
          }
        }
      }

      updateRollerDOM(null, 0);

      if (!roller.running && roller.cdA <= 0 && roller.cdB <= 0) {
        clearInterval(roller.timer);
        roller.timer = null;
      }
    }, TICK_MS);
  }

  function updateRollerDOM(flashedSlot, refundAmt) {
    const btnA = document.getElementById("rollerBtnA");
    const btnB = document.getElementById("rollerBtnB");
    const fillA = document.getElementById("rollerFillA");
    const fillB = document.getElementById("rollerFillB");
    const cdTextA = document.getElementById("rollerCdTextA");
    const cdTextB = document.getElementById("rollerCdTextB");
    const popA = document.getElementById("rollerPopA");
    const popB = document.getElementById("rollerPopB");
    const statsEl = document.getElementById("rollerStats");

    if (!btnA || !btnB) {
      stopRoller();
      return;
    }

    const pctA = Math.min(100, (roller.cdA / roller.maxCdA) * 100);
    const pctB = Math.min(100, (roller.cdB / roller.maxCdB) * 100);

    fillA.style.width = `${pctA}%`;
    fillB.style.width = `${pctB}%`;
    cdTextA.textContent = roller.cdA <= 0.01 ? "就緒" : `${roller.cdA.toFixed(2)}s`;
    cdTextB.textContent = roller.cdB <= 0.01 ? "就緒" : `${roller.cdB.toFixed(2)}s`;

    btnA.classList.toggle("ready", roller.cdA <= 0.01);
    btnB.classList.toggle("ready", roller.cdB <= 0.01);

    if (flashedSlot === "A" && refundAmt > 0) {
      btnA.classList.add("flashed");
      popA.textContent = `⚡ 返還 -${refundAmt.toFixed(2)}s`;
      setTimeout(() => btnA && btnA.classList.remove("flashed"), 220);
    } else if (flashedSlot === "B" && refundAmt > 0) {
      btnB.classList.add("flashed");
      popB.textContent = `⚡ 返還 -${refundAmt.toFixed(2)}s`;
      setTimeout(() => btnB && btnB.classList.remove("flashed"), 220);
    }

    if (statsEl) {
      const elapsed = roller.startTime ? Math.max(0.2, (performance.now() - roller.startTime) / 1000) : 0;
      const cps = elapsed > 0 && roller.casts > 1 ? (roller.casts / elapsed).toFixed(1) : "0.0";
      statsEl.innerHTML = `<span>已施放：<strong class="num">${roller.casts}</strong> 次</span><span>實測頻率：<strong class="num">${cps}</strong> 招/秒</span>`;
    }
  }

  /* ==================== Rendering ==================== */

  function renderModeControls() {
    if (els.castModePresets) {
      els.castModePresets.querySelectorAll(".seg-btn").forEach((btn) => {
        const d = parseFloat(btn.dataset.delay);
        btn.classList.toggle("active", Math.abs(d - state.castDelay) < 0.001);
      });
    }
    if (els.loopModePresets) {
      els.loopModePresets.querySelectorAll(".seg-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.loopMode === state.loopMode);
      });
    }
    const kA = state.selectedSpellKeys[0] || "A";
    const kB = state.selectedSpellKeys[1] || "B";
    if (els.loopModeABtn) els.loopModeABtn.textContent = `單向 ${kA}→${kB}`;
    if (els.loopModeBBtn) els.loopModeBBtn.textContent = `單向 ${kB}→${kA}`;
  }

  function renderRefundControls() {
    const pct = Math.round(state.refundRatio * 100);
    els.refundCustomInput.value = pct;
    els.refundPresets.querySelectorAll(".seg-btn").forEach((btn) => {
      const r = parseFloat(btn.dataset.ratio);
      btn.classList.toggle("active", Math.abs(r - state.refundRatio) < 0.001);
    });
  }

  function renderTagFilters() {
    els.tagFilters.innerHTML = ROLE_ORDER.map((role) => {
      const isActive = state.activeRole === role;
      const isSpecial = role === "PERFECT" || role === "ULT_LOOP";
      let count = 0;
      if (role === "ALL") {
        count = state.champions.length;
      } else if (role === "FAV") {
        count = state.favorites.size;
      } else if (role === "PERFECT") {
        count = state.champions.filter((c) => state.summariesById[c.id]?.isPerfect).length;
      } else if (role === "ULT_LOOP") {
        count = state.champions.filter((c) => state.summariesById[c.id]?.canLoopUlt).length;
      } else {
        count = state.champions.filter((c) => (c.tags || []).includes(role)).length;
      }
      return `
        <button type="button" class="tag-btn ${isSpecial ? "tag-special" : ""} ${
        isActive ? "active" : ""
      }" data-role="${role}">
          ${ROLE_LABELS[role]} <span class="num">(${count})</span>
        </button>
      `;
    }).join("");
  }

  function renderChampionGrid() {
    const list = getFilteredChampions();
    els.champCountLabel.textContent = `顯示 ${list.length} / ${state.champions.length} 位英雄`;
    els.sortModeBtn.textContent = state.sortByHaste ? "排序：🏆 門檻低→高" : "排序：名稱 ▾";

    if (list.length === 0) {
      els.championGrid.innerHTML = `<div class="empty-state">找不到符合條件的英雄</div>`;
      return;
    }

    els.championGrid.innerHTML = list
      .map((c) => {
        const isActive = c.id === state.selectedChampId;
        const isFav = state.favorites.has(c.id);
        const sum = state.summariesById[c.id];
        let badgeHtml = "";
        if (sum && sum.minHaste !== null) {
          const rCls =
            sum.rating === "S+"
              ? "rating-sp"
              : sum.rating === "S"
              ? "rating-s"
              : sum.rating === "A"
              ? "rating-a"
              : "rating-b";
          const label = sum.rating === "S+" ? `R ${sum.minHaste}` : `${sum.minHaste}`;
          badgeHtml = `<span class="champ-ah-badge num ${rCls}" title="最低互刷門檻 ${sum.minHaste} 加速（評級 ${sum.rating}）">${label}</span>`;
        }
        return `
          <button
            type="button"
            class="champ-item ${isActive ? "active" : ""}"
            data-champ-id="${c.id}"
            role="option"
            aria-selected="${isActive}"
          >
            ${badgeHtml}
            ${isFav ? '<span class="champ-fav-dot" title="已收藏">★</span>' : ""}
            <img
              class="champ-avatar"
              src="${getChampIconUrl(c)}"
              alt="${escapeHtml(c.nameTw)}"
              loading="lazy"
              onerror="this.style.visibility='hidden'"
            />
            <span class="champ-name-tw">${escapeHtml(c.nameTw)}</span>
            <span class="champ-name-en">${escapeHtml(c.nameEn)}</span>
          </button>
        `;
      })
      .join("");
  }

  function renderComparePanel() {
    if (state.compareIds.length === 0) {
      els.comparePanel.classList.add("hidden");
      els.comparePanel.innerHTML = "";
      return;
    }

    els.comparePanel.classList.remove("hidden");
    const items = state.compareIds
      .map((id) => state.summariesById[id])
      .filter(Boolean);

    let lowestHaste = Infinity;
    items.forEach((s) => {
      if (s.minHaste !== null && s.minHaste < lowestHaste) lowestHaste = s.minHaste;
    });

    const cardsHtml = items
      .map((sum) => {
        const c = sum.champion;
        const best = sum.bestOverall;
        const isWinner = items.length > 1 && sum.minHaste === lowestHaste;
        const rSlug = sum.rating.toLowerCase().replace("+", "p");
        return `
          <div class="compare-card ${isWinner ? "is-winner" : ""}" data-jump-champ="${c.id}">
            <button type="button" class="compare-remove" data-remove-compare="${c.id}" title="移出對比">✕</button>
            <div class="compare-card-head">
              <img src="${getChampIconUrl(c)}" alt="${escapeHtml(c.nameTw)}" onerror="this.style.visibility='hidden'" />
              <div>
                <strong>${escapeHtml(c.nameTw)}</strong>
                <span class="rating-pill ${rSlug}">${sum.rating}</span>
                ${isWinner ? '<span class="rating-pill s">門檻最低</span>' : ""}
              </div>
            </div>
            ${
              best
                ? `<div class="compare-stat-line num">最佳組合：<strong>${best.spellA.key} Lv.${best.best.rankA} ⇄ ${best.spellB.key} Lv.${best.best.rankB}</strong></div>
                   <div class="compare-stat-line num">最低加速：<strong style="color:var(--tier-${best.best.tier})">${best.best.minHaste}</strong> ${
                    best.maxRankPenalty > 0 ? `· ⚠️ 點滿 +${best.maxRankPenalty}` : "· ✅ 可放心點滿"
                  }</div>`
                : `<div class="compare-stat-line">無可用互刷組合</div>`
            }
          </div>
        `;
      })
      .join("");

    els.comparePanel.innerHTML = `
      <div class="panel-header">
        <h3>⚖️ 選角備選區對比（${items.length}/4）— 點擊卡片快速切換英雄</h3>
        <button type="button" class="btn-link" id="clearCompareBtn">清空對比</button>
      </div>
      <div class="compare-grid">${cardsHtml}</div>
    `;
  }

  function renderBuilderDrawer() {
    const augHtml = PRESETS.augments
      .map((aug) => {
        const active = state.selectedAugmentIds.has(aug.id);
        return `
          <button type="button" class="preset-chip tier-${aug.tier} ${active ? "active" : ""}" data-aug-id="${aug.id}">
            <span>${escapeHtml(aug.name)}</span>
            <span class="preset-sub num">${escapeHtml(aug.sub)}</span>
          </button>
        `;
      })
      .join("");

    const cats = [
      { id: "ALL", label: "全部裝備" },
      { id: "AP", label: "AP 法師" },
      { id: "AD", label: "AD 鬥士" },
      { id: "TANK", label: "坦克" },
      { id: "SUP", label: "輔助/鞋" },
    ];
    const catBtns = cats
      .map(
        (cat) =>
          `<button type="button" class="chip-btn ${
            state.itemCategoryFilter === cat.id ? "active" : ""
          }" data-item-cat="${cat.id}">${cat.label}</button>`
      )
      .join("");

    const filteredItems = PRESETS.items.filter(
      (it) => state.itemCategoryFilter === "ALL" || it.category === state.itemCategoryFilter
    );
    const itemsHtml = filteredItems
      .map((it) => {
        const active = state.selectedItemIds.has(it.id);
        const bonusTxt = it.extraR ? `+${it.haste} / R+${it.extraR}` : `+${it.haste}`;
        return `
          <button type="button" class="preset-chip ${active ? "active" : ""}" data-item-id="${it.id}">
            <span>${escapeHtml(it.name)}</span>
            <span class="preset-sub num">${bonusTxt}</span>
          </button>
        `;
      })
      .join("");

    els.builderDrawer.innerHTML = `
      <div>
        <div class="builder-section-head">
          <span class="adv-title">🃏 勾選已抽到的加速海克斯卡片（自動計入全域與單招加速）</span>
          <button type="button" class="btn-link" id="clearBuilderBtn">清空已選卡片與裝備</button>
        </div>
        <div class="builder-chips">${augHtml}</div>
      </div>
      <div>
        <div class="builder-section-head">
          <span class="adv-title">🛡️ 勾選已購買的高技能加速裝備（自動加總至目前技能加速）</span>
          <div class="quick-haste-btns">${catBtns}</div>
        </div>
        <div class="builder-chips">${itemsHtml}</div>
      </div>
    `;
  }

  function renderHasteProgress(activeAnalysis) {
    if (!activeAnalysis || !activeAnalysis.valid || !activeAnalysis.best) {
      els.hasteProgressWrap.innerHTML = "";
      return;
    }

    const target = activeAnalysis.best.minHaste;
    const cur = state.currentHaste;
    const pct = target > 0 ? Math.min(100, Math.round((cur / target) * 100)) : 100;
    const gap = Math.max(0, target - cur);
    const reached = gap === 0;

    let suggestHtml = "";
    if (!reached) {
      const picks = window.ArchmageCalc.suggestItemsForGap(
        gap,
        state.selectedItemIds,
        PRESETS.items
      );
      if (picks.length > 0) {
        const pickNames = picks.map((p) => `${p.name} (+${p.haste})`).join(" + ");
        const pickIds = picks.map((p) => p.id).join(",");
        suggestHtml = `
          <div class="gap-suggest-row">
            <span>💡 智慧湊裝建議：再補 <strong>${pickNames}</strong> 可直接補齊這段加速！</span>
            <button type="button" class="gap-apply-btn" data-apply-items="${pickIds}">一鍵套用補裝</button>
          </div>
        `;
      }
    }

    els.hasteProgressWrap.innerHTML = `
      <div class="progress-head">
        <span>互刷達標進度（${activeAnalysis.spellA.key} Lv.${activeAnalysis.best.rankA} ⇄ ${activeAnalysis.spellB.key} Lv.${activeAnalysis.best.rankB}）</span>
        <span class="num ${reached ? "status-ok" : "status-gap"}">
          ${reached ? `✅ 已達標！（${cur} / ${target} 加速）` : `目前 ${cur} / 目標 ${target} 加速（還差 ${gap}）`}
        </span>
      </div>
      <div class="progress-track">
        <div class="progress-fill ${reached ? "" : "short"}" style="width: ${pct}%"></div>
      </div>
      ${suggestHtml}
    `;
  }

  function renderWorkspace() {
    const champ = getSelectedChampion();
    if (!champ) return;

    const opts = getCalcOptions();
    const allPairs = window.ArchmageCalc.analyzeChampion(champ, opts);
    const spellMap = {};
    champ.spells.forEach((s) => {
      spellMap[s.key] = s;
    });

    let activeAnalysis = null;
    if (state.selectedSpellKeys.length === 2) {
      const sA = spellMap[state.selectedSpellKeys[0]];
      const sB = spellMap[state.selectedSpellKeys[1]];
      if (sA && sB) {
        activeAnalysis = window.ArchmageCalc.analyzeSkillPair(sA, sB, opts);
      }
    }

    // 1. Champion Header
    const isFav = state.favorites.has(champ.id);
    const isCompared = state.compareIds.includes(champ.id);
    const sum = state.summariesById[champ.id];
    const ratingSlug = sum ? sum.rating.toLowerCase().replace("+", "p") : "c";
    const rolePills = (champ.tags || [])
      .map((t) => `<span class="role-pill">${ROLE_LABELS[t] || t}</span>`)
      .join("");

    els.champHeader.innerHTML = `
      <div class="champ-header-left">
        <img
          class="champ-hero-avatar"
          src="${getChampIconUrl(champ)}"
          alt="${escapeHtml(champ.nameTw)}"
          onerror="this.style.visibility='hidden'"
        />
        <div>
          <div class="champ-title-row">
            <h2>${escapeHtml(champ.nameTw)}</h2>
            <span class="rating-pill ${ratingSlug}">大法師評級 ${sum ? sum.rating : "-"}</span>
            <span class="champ-en-sub">${escapeHtml(champ.nameEn)} · ${escapeHtml(champ.titleTw)}</span>
          </div>
          <div class="champ-tags-row">${rolePills}</div>
        </div>
      </div>
      <div class="champ-header-actions">
        <button type="button" class="compare-add-btn ${isCompared ? "is-added" : ""}" id="toggleCompareBtn">
          ${isCompared ? "✓ 已加入對比" : "⚖️ 加入選角對比"}
        </button>
        <button type="button" class="fav-btn ${isFav ? "is-fav" : ""}" id="toggleFavBtn">
          ${isFav ? "★ 已收藏" : "☆ 加入收藏"}
        </button>
      </div>
    `;

    // 1.5 Pro Tip Banner
    const proTip = PRESETS.championTips[champ.id];
    if (proTip) {
      els.proTipBanner.classList.remove("hidden");
      els.proTipBanner.innerHTML = `<span>💡</span><div><strong>${escapeHtml(champ.nameTw)} 大法師實戰撇步：</strong>${escapeHtml(proTip)}</div>`;
    } else {
      els.proTipBanner.classList.add("hidden");
      els.proTipBanner.innerHTML = "";
    }

    // 2. Selected Pair Indicator
    renderModeControls();
    const arrowSym =
      state.loopMode === "A_RESETS_B" ? "→" : state.loopMode === "B_RESETS_A" ? "←" : "⇄";
    if (state.selectedSpellKeys.length === 2) {
      els.selectedPairIndicator.textContent = `互刷組合：${state.selectedSpellKeys[0]} ${arrowSym} ${state.selectedSpellKeys[1]}`;
    } else if (state.selectedSpellKeys.length === 1) {
      els.selectedPairIndicator.textContent = `已選 ${state.selectedSpellKeys[0]}，請再點選第 2 招`;
    } else {
      els.selectedPairIndicator.textContent = "請點選 2 個技能";
    }

    // 3. Clickable 4-Skill Cards
    const bestRankByKey = {};
    if (activeAnalysis && activeAnalysis.valid && activeAnalysis.best) {
      bestRankByKey[activeAnalysis.spellA.key] = activeAnalysis.best.rankA;
      bestRankByKey[activeAnalysis.spellB.key] = activeAnalysis.best.rankB;
    }

    els.skillsGrid.innerHTML = champ.spells
      .map((spell) => {
        const slotIdx = state.selectedSpellKeys.indexOf(spell.key);
        const slotClass = slotIdx === 0 ? "selected-a" : slotIdx === 1 ? "selected-b" : "";
        const slotBadge =
          slotIdx === 0
            ? '<span class="skill-slot-badge slot-a">互刷 A</span>'
            : slotIdx === 1
            ? '<span class="skill-slot-badge slot-b">互刷 B</span>'
            : "";

        const cdPills = spell.cooldown
          .map((cd, i) => {
            const rank = i + 1;
            const isBest = bestRankByKey[spell.key] === rank;
            const isZero = !(cd > 0);
            const cdLabel = spell.isChargeSpell ? "充能冷卻" : "基礎冷卻";
            return `<span class="cd-pill num ${isBest ? "is-best-rank" : ""} ${
              isZero ? "is-zero" : ""
            }" title="Lv.${rank} ${cdLabel} ${cd} 秒">Lv${rank} ${formatSec(cd)}</span>`;
          })
          .join("");

        let chargeMetaHtml = "";
        if (spell.isChargeSpell) {
          const castCd =
            Array.isArray(spell.castCooldown) && spell.castCooldown[0] > 0
              ? `施放間隔 ${formatSec(spell.castCooldown[0])}`
              : "無施放間隔";
          chargeMetaHtml = `
            <div class="charge-meta">
              <span>⚡ 充能上限 ${formatMaxAmmo(spell.maxAmmo)}</span>
              <span class="charge-lockout num">${castCd}</span>
            </div>
          `;
        }

        const isFocused = state.focusSkillKey === spell.key;
        return `
          <div class="skill-card ${slotClass}" data-spell-key="${spell.key}" role="button" tabindex="0">
            ${slotBadge}
            <div class="skill-card-top">
              <div class="skill-icon-wrap">
                <img
                  class="skill-icon"
                  src="${getSpellIconUrl(spell)}"
                  alt="${escapeHtml(spell.nameTw)}"
                  onerror="this.style.visibility='hidden'"
                />
                <span class="skill-key-badge">${spell.key}</span>
              </div>
              <div class="skill-names">
                <div class="skill-name-tw" title="${escapeHtml(spell.nameTw)}">${escapeHtml(spell.nameTw)}</div>
                <div class="skill-name-en" title="${escapeHtml(spell.nameEn)}">${escapeHtml(spell.nameEn)}</div>
              </div>
            </div>
            ${chargeMetaHtml}
            <div class="skill-cds">${cdPills}</div>
            <button
              type="button"
              class="skill-focus-btn ${isFocused ? "active" : ""}"
              data-focus-key="${spell.key}"
              title="展開分析：所有能讓 ${spell.key} 無限施放或極速刷新的達成手段"
            >
              ${isFocused ? `🎯 正在分析專刷 ${spell.key}` : `🎯 重點刷 ${spell.key}`}
            </button>
          </div>
        `;
      })
      .join("");

    // 3.5 Target Skill Focus Panel
    renderTargetFocusPanel(champ);

    // 4. All Pairs Quick Overview Strip
    const selectedSet = new Set(state.selectedSpellKeys);
    els.pairsStrip.innerHTML = allPairs
      .map((pair) => {
        const isSelected =
          state.selectedSpellKeys.length === 2 &&
          selectedSet.has(pair.spellA.key) &&
          selectedSet.has(pair.spellB.key);
        const tierClass = pair.valid ? `tier-${pair.best.tier}` : "tier-invalid";
        const hasteText = pair.valid ? `${pair.best.minHaste} 加速` : "無法互刷";
        const subText = pair.valid
          ? `最佳：${pair.spellA.key} Lv.${pair.best.rankA} (${formatSec(pair.best.cdA)}) + ${pair.spellB.key} Lv.${pair.best.rankB} (${formatSec(pair.best.cdB)})`
          : "含 0 秒冷卻技能";

        return `
          <button
            type="button"
            class="pair-chip ${isSelected ? "active" : ""}"
            data-pair-a="${pair.spellA.key}"
            data-pair-b="${pair.spellB.key}"
          >
            <div class="pair-chip-top">
              <span class="pair-chip-name">${pair.spellA.key} ⇄ ${pair.spellB.key}</span>
              <span class="pair-chip-haste num ${tierClass}">${hasteText}</span>
            </div>
            <div class="pair-chip-sub num">${subText}</div>
          </button>
        `;
      })
      .join("");

    // 4.5 Haste Progress Bar
    renderHasteProgress(activeAnalysis);

    // 5. Detailed Analysis Panel
    renderAnalysisPanel(activeAnalysis);
  }

  function renderTargetFocusPanel(champ) {
    if (!state.focusSkillKey) {
      els.targetFocusPanel.classList.add("hidden");
      els.targetFocusPanel.innerHTML = "";
      return;
    }

    els.targetFocusPanel.classList.remove("hidden");
    const opts = getCalcOptions();
    const res = window.ArchmageCalc.analyzeTargetSkillFocus(
      champ,
      state.focusSkillKey,
      state.focusSkillRank,
      opts
    );

    if (!res.valid) {
      els.targetFocusPanel.innerHTML = `
        <div class="panel-header">
          <h3>🎯 重點刷新分析：${escapeHtml(state.focusSkillKey)}</h3>
          <button type="button" class="btn-link" id="closeFocusBtn">收合</button>
        </div>
        <div class="warning-box">
          <span>⚠️</span>
          <div>${escapeHtml(res.reason || "無法分析此技能")}</div>
        </div>
      `;
      return;
    }

    const tSpell = res.targetSpell;
    const rankBtns = tSpell.cooldown
      .map((cd, i) => {
        const r = i + 1;
        return `<button type="button" class="seg-btn ${
          r === res.targetRank ? "active" : ""
        }" data-focus-rank="${r}">Lv.${r} (${formatSec(cd)})</button>`;
      })
      .join("");

    // Summary banner for fastest strategy at current AH
    const fastest = res.fastestStrategy;
    const summaryHtml = fastest
      ? `
        <div class="focus-summary-banner">
          <div>
            <div class="rec-kicker">目前技能加速（${state.currentHaste}）下，最快刷好 ${tSpell.key} 的手段</div>
            <div class="rec-main-title" style="font-size:17px">${escapeHtml(fastest.label)}</div>
            <div class="focus-cd-compare num">
              <span class="cd-old">原實際 CD ${formatSec(res.originalTargetCd)}</span>
              <span>→</span>
              <span class="cd-new">${formatSec(fastest.effectiveCd)}</span>
              <span class="cd-saved-pill">縮短 ${fastest.savedPct}%（省下 ${formatSec(fastest.savedSec)}）</span>
            </div>
          </div>
          <div class="rec-metric-box" style="min-width:130px">
            <div class="rec-metric-label">加速倍率</div>
            <div class="rec-metric-value num" style="color:var(--cyan);font-size:24px">
              ${fastest.effectiveCd > 0.05 ? `${(res.originalTargetCd / fastest.effectiveCd).toFixed(1)}×` : "瞬間!"}
            </div>
            <div class="rec-metric-status status-ok">${fastest.badge}</div>
          </div>
        </div>
      `
      : "";

    // Column 1: Direct 2-skill mutual-reset pairs containing targetKey
    const pairsHtml =
      res.mutualPairs.length > 0
        ? res.mutualPairs
            .map((p) => {
              const other = p.spellA.key === tSpell.key ? p.spellB : p.spellA;
              const tierCls = `tier-${p.best.tier}`;
              return `
                <button
                  type="button"
                  class="focus-pair-row"
                  data-focus-jump-a="${p.spellA.key}"
                  data-focus-jump-b="${p.spellB.key}"
                >
                  <div>
                    <strong>${p.spellA.key} ⇄ ${p.spellB.key}</strong>（搭 ${escapeHtml(other.nameTw)}）
                    <div class="funnel-meta num">最佳點法：${p.spellA.key} Lv.${p.best.rankA} (${formatSec(p.best.cdA)}) + ${p.spellB.key} Lv.${p.best.rankB} (${formatSec(p.best.cdB)})</div>
                  </div>
                  <span class="pair-chip-haste num ${tierCls}">${p.best.minHaste} 加速</span>
                </button>
              `;
            })
            .join("")
        : `<div class="funnel-meta">此技能沒有可用的兩招互刷組合（其他技能皆為 0 秒冷卻）。</div>`;

    // Column 2: Funnel strategies (Single 100% deterministic + Multi cascade)
    const funnelsHtml =
      res.funnelStrategies.length > 0
        ? res.funnelStrategies
            .map((st, idx) => {
              const isFastest = idx === 0;
              const barPct =
                res.originalTargetCd > 0
                  ? Math.max(4, Math.min(100, Math.round((st.effectiveCd / res.originalTargetCd) * 100)))
                  : 0;
              let detailTxt = "";
              if (st.type === "SINGLE") {
                detailTxt = `建議點法：${st.feederKey} Lv.${st.feederRank}（基礎 ${formatSec(st.feederBaseCd)}，每發 100% 返還 -${formatSec(st.refundPerCast)}）· 共需按 ${st.casts} 次`;
              } else {
                const rankSummary = st.feeders.map((f) => `${f.key}${f.rank}`).join("+");
                detailTxt = `參考點法 ${rankSummary} · 運氣區間 P10~P90：${formatSec(st.p10)} ~ ${formatSec(st.p90)} · 平均按 ${st.avgCasts} 招`;
              }
              return `
                <div class="focus-funnel-card ${isFastest ? "is-fastest" : ""}">
                  <div class="funnel-top">
                    <div>
                      <span class="funnel-label">${isFastest ? "👑 " : ""}${escapeHtml(st.label)}</span>
                      <span class="funnel-badge ${st.type === "SINGLE" ? "single" : "multi"}">${st.badge}</span>
                    </div>
                    <strong class="num" style="color:var(--tier-optimal)">
                      ${formatSec(st.effectiveCd)} <small style="color:var(--text-muted)">(-${st.savedPct}%)</small>
                    </strong>
                  </div>
                  <div class="funnel-meta num">${detailTxt}</div>
                  <div class="funnel-bar-track" title="刷後實際 CD 佔原 CD 的 ${barPct}%">
                    <div class="funnel-bar-fill" style="width:${barPct}%"></div>
                  </div>
                </div>
              `;
            })
            .join("")
        : `<div class="funnel-meta">無其他具冷卻秒數的技能可灌注此技能。</div>`;

    els.targetFocusPanel.innerHTML = `
      <div class="panel-header">
        <div>
          <h3>🎯 重點刷新分析：${tSpell.key}（${escapeHtml(tSpell.nameTw)}）</h3>
          <p class="panel-hint">已整合兩招無限互刷門檻與「目前加速 ${state.currentHaste}」下的單招／多招狂洗冷卻實戰模擬</p>
        </div>
        <div class="focus-head-right">
          <div class="segmented" id="focusRankSeg">${rankBtns}</div>
          <button type="button" class="btn-link" id="closeFocusBtn">收合 ✕</button>
        </div>
      </div>
      ${summaryHtml}
      <div class="focus-sections">
        <div>
          <h4 class="focus-col-title">🔁 手段 ①：直接兩招無限互刷（點擊切入矩陣）</h4>
          <div class="focus-pair-list">${pairsHtml}</div>
        </div>
        <div>
          <h4 class="focus-col-title">⚡ 手段 ② & ③：單招 100% 精準灌 / 多招全開連發（目前 ${state.currentHaste} 加速）</h4>
          <div class="focus-funnel-list">${funnelsHtml}</div>
        </div>
      </div>
      <div class="pool-footnote">
        ℹ️ 大法師卡池說明：全職業與無魔力英雄原則上皆可抽到（實際為冷卻返還，非魔力消耗），但 Riot 會依版本對極少數特殊英雄調整權重或暫時移出。
      </div>
    `;
  }

  function renderAnalysisPanel(analysis) {
    if (!analysis) {
      els.analysisPanel.innerHTML = `
        <div class="info-box">
          <span>💡</span>
          <div>請在上方技能列點選<strong>任意兩個技能</strong>，系統會立刻為你算出最佳技能點法與最低所需技能加速。</div>
        </div>
      `;
      return;
    }

    const { spellA, spellB } = analysis;

    if (!analysis.valid) {
      els.analysisPanel.innerHTML = `
        <div class="warning-box">
          <span>⚠️</span>
          <div>
            <strong>${spellA.key}（${escapeHtml(spellA.nameTw)}）與 ${spellB.key}（${escapeHtml(spellB.nameTw)}）無法進行標準大法師互刷計算</strong>：
            其中至少一個技能的基礎冷卻為 0 秒（例如切換型、被動型或特殊技能）。請改選其他兩個有標準冷卻秒數的技能。
          </div>
        </div>
      `;
      return;
    }

    const best = analysis.best;
    const inspected =
      (state.inspectedRanks &&
        analysis.matrix[state.inspectedRanks.rankA - 1] &&
        analysis.matrix[state.inspectedRanks.rankA - 1][state.inspectedRanks.rankB - 1]) ||
      best;

    const currentH = state.currentHaste;
    const bestReached = currentH >= best.minHaste;
    const bestGap = Math.max(0, best.minHaste - currentH);
    const bestTierColor = `var(--tier-${best.tier})`;

    const altList = analysis.bestAlternatives
      .slice(1, 4)
      .map((c) => `${spellA.key}${c.rankA}+${spellB.key}${c.rankB}`)
      .join("、");

    // Charge-spell explanation banner
    const chargeSpells = [spellA, spellB].filter((s) => s.isChargeSpell);
    let chargeNoteHtml = "";
    if (chargeSpells.length > 0) {
      const descParts = chargeSpells.map((s) => {
        const castCdText =
          Array.isArray(s.castCooldown) && s.castCooldown[0] > 0
            ? `，單次施放間隔 ${formatSec(s.castCooldown[0])}`
            : "";
        return `<strong>${s.key}（${escapeHtml(s.nameTw)}）</strong>上限 ${formatMaxAmmo(s.maxAmmo)}、充能時間 <span class="num">${s.cooldown.map(formatSec).join(" / ")}</span>${castCdText}`;
      });
      chargeNoteHtml = `
        <div class="charge-note-box">
          <span>⚡</span>
          <div>
            <strong>充能技能計算說明：</strong>${descParts.join("；")}。大法師冷卻返還與互刷門檻已自動改採<strong>「充能時間」</strong>計算（而非短暫的施放間隔）。
          </div>
        </div>
      `;
    }

    let adviceBannerHtml = "";
    if (analysis.maxRankPenalty > 0 && analysis.maxRankCell) {
      adviceBannerHtml = `
        <div class="warning-box">
          <span>⚠️</span>
          <div>
            <strong>點滿陷阱提醒：</strong>若把 ${spellA.key} 與 ${spellB.key} 都點滿（${spellA.key} Lv.${analysis.maxRankCell.rankA} ${formatSec(analysis.maxRankCell.cdA)} / ${spellB.key} Lv.${analysis.maxRankCell.rankB} ${formatSec(analysis.maxRankCell.cdB)}），
            所需技能加速會暴增到 <strong class="num">${analysis.maxRankCell.minHaste}</strong>（比最佳點法多 <strong class="num">+${analysis.maxRankPenalty}</strong> 加速）！
            建議先停在 <strong>${spellA.key} Lv.${best.rankA} + ${spellB.key} Lv.${best.rankB}</strong>。
          </div>
        </div>
      `;
    } else if (analysis.maxRankCell && analysis.maxRankCell.valid) {
      adviceBannerHtml = `
        <div class="info-box">
          <span>✅</span>
          <div>
            <strong>放心點滿：</strong>這組技能兩招點滿（${spellA.key} Lv.${analysis.maxRankCell.rankA} + ${spellB.key} Lv.${analysis.maxRankCell.rankB}）即為最低門檻（<strong class="num">${analysis.maxRankCell.minHaste}</strong> 技能加速），不會因為升等而破壞互刷！
          </div>
        </div>
      `;
    }

    // Matrix HTML
    const colsCount = spellB.cooldown.length;
    let matrixHeader = `<th>${spellA.key} \\ ${spellB.key}</th>`;
    for (let j = 0; j < colsCount; j++) {
      matrixHeader += `<th>${spellB.key} Lv.${j + 1}<span class="th-cd num">${formatSec(spellB.cooldown[j])}</span></th>`;
    }

    let matrixRows = "";
    for (let i = 0; i < analysis.matrix.length; i++) {
      const row = analysis.matrix[i];
      let tds = `<th>${spellA.key} Lv.${i + 1}<span class="th-cd num">${formatSec(spellA.cooldown[i])}</span></th>`;
      for (let j = 0; j < row.length; j++) {
        const cell = row[j];
        const isBest = cell.valid && cell.minHaste === best.minHaste;
        const isSelected = inspected.rankA === cell.rankA && inspected.rankB === cell.rankB;
        const isReached = cell.valid && currentH > 0 && currentH >= cell.minHaste;
        const tierCls = cell.valid ? `tier-${cell.tier}` : "tier-invalid";

        tds += `
          <td
            class="matrix-cell ${tierCls} ${isSelected ? "is-selected" : ""}"
            data-rank-a="${cell.rankA}"
            data-rank-b="${cell.rankB}"
            title="${spellA.key} Lv.${cell.rankA} (${formatSec(cell.cdA)}) + ${spellB.key} Lv.${cell.rankB} (${formatSec(cell.cdB)})：需 ${cell.valid ? cell.minHaste : '-'} 加速"
          >
            ${isReached ? '<span class="cell-check" title="目前技能加速已達標">✓</span>' : ""}
            ${isBest ? '<span class="cell-star" title="最低加速門檻點法">★</span>' : ""}
            <span class="cell-haste num">${cell.valid ? cell.minHaste : "-"}</span>
            <span class="cell-tag">${isBest ? "最佳" : isReached ? "已達標" : "加速"}</span>
          </td>
        `;
      }
      matrixRows += `<tr>${tds}</tr>`;
    }

    // Simulator + Interactive Cast Roller
    const simAtUserHaste = currentH > 0;
    const simHasteVal = simAtUserHaste ? currentH : inspected.minHaste;
    const simResult = window.ArchmageCalc.calcPairHaste(inspected.cdA, inspected.cdB, {
      refundRatio: state.refundRatio,
      extraHasteA: state.extraHasteByKey[spellA.key] || 0,
      extraHasteB: state.extraHasteByKey[spellB.key] || 0,
      castDelay: state.castDelay,
      currentHaste: simHasteVal,
      loopMode: state.loopMode,
    });
    const sim = simResult.simulation;

    resetRollerState(simResult, spellA.key, spellB.key);

    const simBadgeHtml = sim.canLoop
      ? `<span class="sim-badge tier-optimal">✅ 無限互刷達成</span>`
      : `<span class="sim-badge tier-medium">還差 ${sim.hasteGap} 加速</span>`;

    const bottleneckText =
      inspected.bottleneck === "A"
        ? `瓶頸在 <strong>${spellA.key}</strong>（需 ${inspected.reqForA} 加速，${spellB.key} 只需 ${inspected.reqForB}）`
        : inspected.bottleneck === "B"
        ? `瓶頸在 <strong>${spellB.key}</strong>（需 ${inspected.reqForB} 加速，${spellA.key} 只需 ${inspected.reqForA}）`
        : `兩招冷卻完全平衡（皆需 ${inspected.minHaste} 加速）`;

    // Side-by-side comparison: Practical (0.5s) vs Strict (0s)
    const compareDelay = state.castDelay === 0 ? 0.5 : 0;
    const compareAnalysis = window.ArchmageCalc.analyzeSkillPair(spellA, spellB, {
      ...getCalcOptions(),
      castDelay: compareDelay,
    });
    const compareMinHaste =
      compareAnalysis && compareAnalysis.valid && compareAnalysis.best
        ? compareAnalysis.best.minHaste
        : null;
    const comparePillHtml =
      compareMinHaste !== null && compareMinHaste !== best.minHaste
        ? `<div class="rec-compare-pill num">${
            compareDelay > 0
              ? `實戰手感 (0.5s) 僅需 ${compareMinHaste}`
              : `嚴格理論 (0s) 需 ${compareMinHaste}`
          }</div>`
        : "";

    const loopArrow =
      state.loopMode === "A_RESETS_B" ? "→" : state.loopMode === "B_RESETS_A" ? "←" : "⇄";
    const loopModeLabel =
      state.loopMode === "A_RESETS_B"
        ? `單向 ${spellA.key} 刷 ${spellB.key}`
        : state.loopMode === "B_RESETS_A"
        ? `單向 ${spellB.key} 刷 ${spellA.key}`
        : "雙向互刷";

    // Zilean Q+W one-way quick switch helper
    let zileanHintHtml = "";
    if (
      state.selectedChampId === "Zilean" &&
      state.loopMode === "BOTH" &&
      ((spellA.key === "Q" && spellB.key === "W") ||
        (spellA.key === "W" && spellB.key === "Q"))
    ) {
      const targetMode = spellA.key === "Q" ? "A_RESETS_B" : "B_RESETS_A";
      zileanHintHtml = `<button type="button" class="oneway-hint-btn" data-quick-loop="${targetMode}">⚡ 極靈 W 自減 Q 10s，點此切「單向 Q→W」看真實門檻</button>`;
    }

    els.analysisPanel.innerHTML = `
      <div class="rec-banner">
        <div>
          <div class="rec-kicker">大法師最佳點法建議（${loopModeLabel} · 返還 ${Math.round(state.refundRatio * 100)}%${
      state.castDelay > 0 ? ` · 含施法時間 ${state.castDelay}s` : " · 嚴格 0s"
    }）</div>
          <div class="rec-main-title">
            <span class="hl-a">${spellA.key} 點到 Lv.${best.rankA}</span>（${formatSec(best.cdA)}）
            ${loopArrow}
            <span class="hl-b">${spellB.key} 點到 Lv.${best.rankB}</span>（${formatSec(best.cdB)}）
          </div>
          <div class="rec-detail">
            ${escapeHtml(spellA.nameTw)} ${loopArrow} ${escapeHtml(spellB.nameTw)}
            ${altList ? ` · 同門檻替代點法：<span class="num">${altList}</span>` : ""}
            ${zileanHintHtml}
          </div>
        </div>
        <div class="rec-metric-box">
          <div class="rec-metric-label">最低需要技能加速</div>
          <div class="rec-metric-value num" style="color: ${bestTierColor}">${best.minHaste}</div>
          <div class="rec-metric-status ${bestReached ? "status-ok" : "status-gap"}">
            ${
              currentH === 0
                ? "輸入目前加速可即時驗算"
                : bestReached
                ? `✅ 目前 ${currentH} 加速已達標！`
                : `目前 ${currentH} 加速（還差 ${bestGap}）`
            }
          </div>
          ${comparePillHtml}
        </div>
      </div>

      ${chargeNoteHtml}
      ${adviceBannerHtml}

      <div class="analysis-split">
        <div class="matrix-wrap">
          <h3 class="sub-heading">
            <span>等級點法矩陣（所需最低技能加速）</span>
            <small>★ = 最低門檻 · 點擊任一格預覽施法循環</small>
          </h3>
          <table class="matrix-table">
            <thead><tr>${matrixHeader}</tr></thead>
            <tbody>${matrixRows}</tbody>
          </table>
        </div>

        <div class="sim-card">
          <div class="sim-header">
            <div class="sim-ranks">
              循環模擬：${spellA.key} Lv.${inspected.rankA} ⇄ ${spellB.key} Lv.${inspected.rankB}
            </div>
            ${simBadgeHtml}
          </div>

          <div class="sim-footnote">
            模擬基準：全域技能加速 <strong class="num">${simHasteVal}</strong>
            ${simAtUserHaste ? "（你目前的數值）" : "（此點法的最低門檻值）"}
            ${state.castDelay > 0 ? ` · 施法間隔 Δt = ${state.castDelay}s` : ""}
          </div>

          <!-- Interactive Live Cast Roller -->
          <div class="live-roller">
            <div class="roller-head">
              <span class="roller-title">🎮 實戰滾鍵盤手感測試</span>
              <button type="button" class="roller-btn" id="rollerAutoBtn">▶ 自動滾鍵盤</button>
            </div>
            <div class="roller-skills">
              <button type="button" class="roller-skill-btn ready" id="rollerBtnA">
                <div class="roller-skill-top">
                  <span>按 ${spellA.key}</span>
                  <span class="num" id="rollerCdTextA">就緒</span>
                </div>
                <div class="roller-refund-pop num" id="rollerPopA"></div>
                <div class="roller-cd-bar"><div class="roller-cd-fill" id="rollerFillA"></div></div>
              </button>
              <button type="button" class="roller-skill-btn ready" id="rollerBtnB">
                <div class="roller-skill-top">
                  <span>按 ${spellB.key}</span>
                  <span class="num" id="rollerCdTextB">就緒</span>
                </div>
                <div class="roller-refund-pop num" id="rollerPopB"></div>
                <div class="roller-cd-bar"><div class="roller-cd-fill" id="rollerFillB"></div></div>
              </button>
            </div>
            <div class="roller-stats" id="rollerStats">
              <span>點擊上方技能或按「自動滾鍵盤」體驗大法師刷新</span>
            </div>
          </div>

          <div class="sim-step">
            <div class="sim-step-title">① 施放 ${spellA.key}（${spellA.isChargeSpell ? "充能" : "基礎"} CD ${formatSec(inspected.cdA)}）</div>
            <div class="sim-step-math num">
              → ${spellA.key} 進入實際${spellA.isChargeSpell ? "充能" : "冷卻"} <strong>${formatSec(sim.actualCdA)}</strong><br/>
              → 返還 ${spellB.key} 冷卻 ${Math.round(state.refundRatio * 100)}% × ${formatSec(inspected.cdA)} = <strong>-${formatSec(inspected.refundToB)}</strong>
            </div>
            <div class="sim-step-result ${sim.remainB <= 1e-4 ? "status-ok" : "status-gap"}">
              ${spellB.key} 剩餘冷卻：${sim.remainB <= 1e-4 ? "0s（瞬間轉好！）" : formatSec(sim.remainB)}
            </div>
          </div>

          <div class="sim-step">
            <div class="sim-step-title">② 施放 ${spellB.key}（${spellB.isChargeSpell ? "充能" : "基礎"} CD ${formatSec(inspected.cdB)}）</div>
            <div class="sim-step-math num">
              → ${spellB.key} 進入實際${spellB.isChargeSpell ? "充能" : "冷卻"} <strong>${formatSec(sim.actualCdB)}</strong><br/>
              → 返還 ${spellA.key} 冷卻 ${Math.round(state.refundRatio * 100)}% × ${formatSec(inspected.cdB)} = <strong>-${formatSec(inspected.refundToA)}</strong>
            </div>
            <div class="sim-step-result ${sim.remainA <= 1e-4 ? "status-ok" : "status-gap"}">
              ${spellA.key} 剩餘冷卻：${sim.remainA <= 1e-4 ? "0s（瞬間轉好！）" : formatSec(sim.remainA)}
            </div>
          </div>

          <div class="sim-footnote">
            ${bottleneckText}<br/>
            ※ 提醒：實戰中若還有第 3 招在冷卻，大法師的返還可能會隨機分攤到該技能。
          </div>
        </div>
      </div>
    `;
  }

  /* ==================== One-Click Update Checker ==================== */
  function compareSemver(a, b) {
    const pa = String(a || "0.0.0").split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b || "0.0.0").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) {
        return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
      }
    }
    return 0;
  }

  function closeUpdateModal() {
    els.updateModal.classList.add("hidden");
  }

  async function checkForUpdates() {
    const cfg = window.APP_CONFIG || {
      appVersion: "2.0.0",
      githubOwner: "dxgrey",
      githubRepo: "lol-aram-archmage-helper",
      branch: "main",
    };
    const repoUrl = `https://github.com/${cfg.githubOwner}/${cfg.githubRepo}`;
    const zipUrl = `${repoUrl}/archive/refs/heads/${cfg.branch}.zip`;
    const rawVersionUrl = `https://raw.githubusercontent.com/${cfg.githubOwner}/${cfg.githubRepo}/${cfg.branch}/version.json?t=${Date.now()}`;
    const localAppVer = cfg.appVersion;
    const localPatch = state.dataset ? state.dataset.version : "--";

    els.updateModal.classList.remove("hidden");
    els.updateModalBody.innerHTML = `
      <div class="update-box">
        <div class="update-box-title">⏳ 正在檢查最新版本...</div>
        <div class="update-box-desc">
          正在連線至 GitHub（<span class="num">${escapeHtml(cfg.githubOwner)}/${escapeHtml(cfg.githubRepo)}</span>）與 Riot Data Dragon...
        </div>
      </div>
    `;

    const [ghResult, riotResult] = await Promise.allSettled([
      fetch(rawVersionUrl, { cache: "no-store" }).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      }),
      fetch("https://ddragon.leagueoflegends.com/api/versions.json", { cache: "no-store" }).then(
        (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        }
      ),
    ]);

    // 1. GitHub App Version Box
    let appBoxHtml = "";
    if (ghResult.status === "fulfilled" && ghResult.value && ghResult.value.appVersion) {
      const remote = ghResult.value;
      const cmp = compareSemver(remote.appVersion, localAppVer);
      if (cmp > 0) {
        appBoxHtml = `
          <div class="update-box has-update">
            <div class="update-box-title">🎉 發現新版本：v${escapeHtml(remote.appVersion)}</div>
            <div class="update-box-desc">
              目前版本：<span class="num">v${escapeHtml(localAppVer)}</span> → 最新版本：<strong class="num">v${escapeHtml(remote.appVersion)}</strong>（${escapeHtml(remote.releasedAt || "")}）<br/>
              ${remote.notes ? `更新說明：${escapeHtml(remote.notes)}<br/>` : ""}
              💡 本機版可直接雙擊資料夾內的 <code>update_app.bat</code> 一鍵自動覆蓋更新！
            </div>
            <div class="update-actions">
              <a class="btn-primary-link" href="${zipUrl}" target="_blank" rel="noopener">⬇ 下載最新版 ZIP</a>
              <a class="btn-secondary-link" href="${repoUrl}" target="_blank" rel="noopener">前往 GitHub</a>
            </div>
          </div>
        `;
      } else {
        appBoxHtml = `
          <div class="update-box is-latest">
            <div class="update-box-title">✅ 程式目前已是最新版本（v${escapeHtml(localAppVer)}）</div>
            <div class="update-box-desc">
              已與 GitHub（<span class="num">${escapeHtml(cfg.githubOwner)}/${escapeHtml(cfg.githubRepo)}</span>）比對完成。
            </div>
            <div class="update-actions">
              <a class="btn-secondary-link" href="${repoUrl}" target="_blank" rel="noopener">開啟 GitHub 專案頁</a>
            </div>
          </div>
        `;
      }
    } else {
      const reason = ghResult.status === "rejected" ? ghResult.reason.message : "無法解析版本資訊";
      appBoxHtml = `
        <div class="update-box">
          <div class="update-box-title">⚠️ 無法取得 GitHub 遠端版本（目前本機 v${escapeHtml(localAppVer)}）</div>
          <div class="update-box-desc">
            原因：<span class="num">${escapeHtml(reason)}</span>（若專案剛建立或尚未設為公開，推送至 GitHub 後即可自動比對）。
          </div>
          <div class="update-actions">
            <a class="btn-secondary-link" href="${repoUrl}" target="_blank" rel="noopener">前往 GitHub 確認</a>
          </div>
        </div>
      `;
    }

    // 2. Riot Data Dragon Patch Box
    let patchBoxHtml = "";
    if (riotResult.status === "fulfilled" && Array.isArray(riotResult.value) && riotResult.value[0]) {
      const latestPatch = riotResult.value[0];
      if (latestPatch !== localPatch) {
        patchBoxHtml = `
          <div class="update-box has-update">
            <div class="update-box-title">🆕 偵測到 LOL 新版本：Patch ${escapeHtml(latestPatch)}</div>
            <div class="update-box-desc">
              本機資料版本為 <span class="num">Patch ${escapeHtml(localPatch)}</span>，可直接點擊下方按鈕立即同步最新英雄技能冷卻。
            </div>
            <div class="update-actions">
              <button type="button" class="btn-primary-link" id="modalSyncDdragonBtn">↻ 立即線上同步資料</button>
            </div>
          </div>
        `;
      } else {
        patchBoxHtml = `
          <div class="update-box is-latest">
            <div class="update-box-title">✅ 英雄技能資料已是最新（Patch ${escapeHtml(localPatch)}）</div>
            <div class="update-box-desc">與 Riot 官方 Data Dragon 最新版本一致（共 ${state.champions.length} 位英雄）。</div>
          </div>
        `;
      }
    } else {
      patchBoxHtml = `
        <div class="update-box">
          <div class="update-box-title">ℹ️ 離線模式（本機英雄資料 Patch ${escapeHtml(localPatch)}）</div>
          <div class="update-box-desc">無法連線至 Riot Data Dragon，目前使用內建離線資料運作。</div>
        </div>
      `;
    }

    els.updateModalBody.innerHTML = appBoxHtml + patchBoxHtml;
  }

  /* ==================== Online Data Dragon Sync ==================== */
  async function syncFromDataDragon() {
    els.syncDdragonBtn.disabled = true;
    els.syncDdragonBtn.textContent = "同步中...";
    try {
      const vResp = await fetch("https://ddragon.leagueoflegends.com/api/versions.json");
      if (!vResp.ok) throw new Error("無法取得版本清單");
      const versions = await vResp.json();
      const latest = versions[0];

      const [twResp, enResp] = await Promise.all([
        fetch(`https://ddragon.leagueoflegends.com/cdn/${latest}/data/zh_TW/championFull.json`),
        fetch(`https://ddragon.leagueoflegends.com/cdn/${latest}/data/en_US/championFull.json`),
      ]);
      if (!twResp.ok || !enResp.ok) throw new Error("下載英雄資料失敗");

      const twData = (await twResp.json()).data;
      const enData = (await enResp.json()).data;
      const spellKeys = ["Q", "W", "E", "R"];

      const existingSpellMeta = {};
      ((window.CHAMPIONS_DATA && window.CHAMPIONS_DATA.champions) || []).forEach((c) => {
        (c.spells || []).forEach((s) => {
          if (s.isChargeSpell || s.castCooldown) {
            existingSpellMeta[`${c.id}:${s.key}`] = {
              isChargeSpell: s.isChargeSpell,
              cooldown: s.cooldown,
              castCooldown: s.castCooldown,
              maxAmmo: s.maxAmmo,
            };
          }
        });
      });

      const champions = Object.keys(twData)
        .sort()
        .map((id) => {
          const twC = twData[id];
          const enC = enData[id] || twC;
          const spells = (twC.spells || []).slice(0, 4).map((twS, idx) => {
            const enS = (enC.spells || [])[idx] || twS;
            const skey = spellKeys[idx];
            const maxrank = Number(twS.maxrank) || (twS.cooldown || []).length || 5;
            const cooldown = (twS.cooldown || []).slice(0, maxrank).map((v) => {
              const n = Number(v);
              return Number.isInteger(n) ? n : Math.round(n * 100) / 100;
            });
            const entry = {
              key: skey,
              id: twS.id || "",
              nameTw: twS.name || "",
              nameEn: enS.name || "",
              maxrank,
              cooldown,
              cooldownBurn: twS.cooldownBurn || "",
              image: (twS.image && twS.image.full) || "",
            };
            const savedMeta = existingSpellMeta[`${id}:${skey}`];
            if (savedMeta && savedMeta.cooldown && savedMeta.cooldown[0] > (cooldown[0] || 0)) {
              entry.castCooldown = cooldown;
              entry.cooldown = savedMeta.cooldown;
              if (savedMeta.isChargeSpell) {
                entry.isChargeSpell = true;
                entry.maxAmmo = savedMeta.maxAmmo;
              }
            }
            return entry;
          });
          return {
            id,
            key: twC.key || "",
            nameTw: twC.name || id,
            nameEn: enC.name || id,
            titleTw: twC.title || "",
            titleEn: enC.title || "",
            tags: twC.tags || [],
            image: (twC.image && twC.image.full) || `${id}.png`,
            spells,
          };
        })
        .sort((a, b) => a.nameEn.localeCompare(b.nameEn));

      const payload = {
        version: latest,
        updatedAt: new Date().toISOString(),
        champions,
      };
      state.dataset = payload;
      state.champions = champions;
      recomputeAllSummaries();
      try {
        localStorage.setItem(STORAGE_KEY_DDRAGON, JSON.stringify(payload));
      } catch (_) {}

      els.patchBadge.textContent = `Patch ${latest}`;
      renderTagFilters();
      renderChampionGrid();
      renderComparePanel();
      renderWorkspace();
      showToast(`✅ 已同步至 Riot 最新版本 Patch ${latest}（共 ${champions.length} 位英雄）`);
    } catch (err) {
      showToast(`❌ 同步失敗：${err.message || "請確認網路連線"}`);
    } finally {
      els.syncDdragonBtn.disabled = false;
      els.syncDdragonBtn.innerHTML = '<span class="sync-icon">↻</span> 線上同步';
    }
  }

  /* ==================== Event Binding ==================== */
  function bindEvents() {
    // Mini HUD mode toggle
    els.miniModeBtn.addEventListener("click", () => {
      state.miniMode = !state.miniMode;
      document.body.classList.toggle("mini-mode", state.miniMode);
      els.miniModeBtn.textContent = state.miniMode ? "✕ 退出精簡" : "📌 精簡掛機";
    });

    // Refund presets
    els.refundPresets.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.refundRatio = parseFloat(btn.dataset.ratio);
      localStorage.setItem(STORAGE_KEY_REFUND, String(state.refundRatio));
      recomputeAllSummaries();
      renderRefundControls();
      renderTagFilters();
      renderChampionGrid();
      renderComparePanel();
      renderWorkspace();
    });

    els.refundCustomInput.addEventListener("input", () => {
      const val = parseFloat(els.refundCustomInput.value);
      if (val >= 5 && val <= 100) {
        state.refundRatio = val / 100;
        localStorage.setItem(STORAGE_KEY_REFUND, String(state.refundRatio));
        recomputeAllSummaries();
        renderRefundControls();
        renderTagFilters();
        renderChampionGrid();
        renderComparePanel();
        renderWorkspace();
      }
    });

    // Online sync
    els.syncDdragonBtn.addEventListener("click", syncFromDataDragon);

    // One-click update checker modal
    els.checkUpdateBtn.addEventListener("click", checkForUpdates);
    els.closeUpdateModalBtn.addEventListener("click", closeUpdateModal);
    els.updateModal.addEventListener("click", (e) => {
      if (e.target === els.updateModal) {
        closeUpdateModal();
        return;
      }
      if (e.target.closest("#modalSyncDdragonBtn")) {
        closeUpdateModal();
        syncFromDataDragon();
      }
    });

    // Search input
    els.searchInput.addEventListener("input", () => {
      state.searchQuery = els.searchInput.value;
      const hasText = state.searchQuery.length > 0;
      els.searchClearBtn.classList.toggle("hidden", !hasText);
      els.searchShortcutHint.classList.toggle("hidden", hasText);
      renderChampionGrid();
    });

    els.searchClearBtn.addEventListener("click", () => {
      state.searchQuery = "";
      els.searchInput.value = "";
      els.searchClearBtn.classList.add("hidden");
      els.searchShortcutHint.classList.remove("hidden");
      renderChampionGrid();
      els.searchInput.focus();
    });

    // Sort mode toggle
    els.sortModeBtn.addEventListener("click", () => {
      state.sortByHaste = !state.sortByHaste;
      renderChampionGrid();
    });

    // Global keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (
        e.key === "/" &&
        document.activeElement.tagName !== "INPUT" &&
        document.activeElement.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        els.searchInput.focus();
        els.searchInput.select();
      } else if (e.key === "Escape" && document.activeElement === els.searchInput) {
        if (state.searchQuery) {
          els.searchClearBtn.click();
        } else {
          els.searchInput.blur();
        }
      }
    });

    // Role & tier filter tabs
    els.tagFilters.addEventListener("click", (e) => {
      const btn = e.target.closest(".tag-btn");
      if (!btn) return;
      state.activeRole = btn.dataset.role;
      renderTagFilters();
      renderChampionGrid();
    });

    // Champion grid click
    els.championGrid.addEventListener("click", (e) => {
      const item = e.target.closest(".champ-item");
      if (!item) return;
      selectChampion(item.dataset.champId);
    });

    // Compare tray clicks
    els.comparePanel.addEventListener("click", (e) => {
      const clearBtn = e.target.closest("#clearCompareBtn");
      if (clearBtn) {
        state.compareIds = [];
        renderComparePanel();
        renderWorkspace();
        return;
      }
      const removeBtn = e.target.closest("[data-remove-compare]");
      if (removeBtn) {
        e.stopPropagation();
        toggleCompareChampion(removeBtn.dataset.removeCompare);
        return;
      }
      const card = e.target.closest("[data-jump-champ]");
      if (card) {
        selectChampion(card.dataset.jumpChamp);
      }
    });

    // Header actions (Favorite + Compare)
    els.champHeader.addEventListener("click", (e) => {
      const favBtn = e.target.closest("#toggleFavBtn");
      if (favBtn) {
        const champ = getSelectedChampion();
        if (!champ) return;
        if (state.favorites.has(champ.id)) {
          state.favorites.delete(champ.id);
          showToast(`已將 ${champ.nameTw} 移出收藏`);
        } else {
          state.favorites.add(champ.id);
          showToast(`已收藏 ${champ.nameTw} ★`);
        }
        saveFavorites();
        renderTagFilters();
        renderChampionGrid();
        renderWorkspace();
        return;
      }
      const cmpBtn = e.target.closest("#toggleCompareBtn");
      if (cmpBtn) {
        const champ = getSelectedChampion();
        if (champ) toggleCompareChampion(champ.id);
      }
    });

    // Clickable 4-skill selector & Focus Target Skill button
    els.skillsGrid.addEventListener("click", (e) => {
      const focusBtn = e.target.closest("[data-focus-key]");
      if (focusBtn) {
        e.stopPropagation();
        toggleFocusSkill(focusBtn.dataset.focusKey);
        return;
      }
      const card = e.target.closest(".skill-card");
      if (!card) return;
      toggleSpellSelection(card.dataset.spellKey);
    });

    // Target Focus Panel interactions
    els.targetFocusPanel.addEventListener("click", (e) => {
      if (e.target.closest("#closeFocusBtn")) {
        state.focusSkillKey = null;
        state.focusSkillRank = null;
        renderWorkspace();
        return;
      }
      const rankBtn = e.target.closest("[data-focus-rank]");
      if (rankBtn) {
        state.focusSkillRank = parseInt(rankBtn.dataset.focusRank, 10);
        renderWorkspace();
        return;
      }
      const jumpBtn = e.target.closest("[data-focus-jump-a]");
      if (jumpBtn) {
        selectPairKeys(jumpBtn.dataset.focusJumpA, jumpBtn.dataset.focusJumpB);
        els.analysisPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });

    els.skillsGrid.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const card = e.target.closest(".skill-card");
        if (!card) return;
        e.preventDefault();
        toggleSpellSelection(card.dataset.spellKey);
      }
    });

    // All pairs strip click
    els.pairsStrip.addEventListener("click", (e) => {
      const chip = e.target.closest(".pair-chip");
      if (!chip) return;
      selectPairKeys(chip.dataset.pairA, chip.dataset.pairB);
    });

    // Current Ability Haste slider & number input
    const updateCurrentHaste = (val) => {
      const n = Math.max(0, Math.min(1500, parseInt(val, 10) || 0));
      state.currentHaste = n;
      els.currentHasteInput.value = n;
      els.currentHasteSlider.value = Math.min(500, n);
      renderWorkspace();
    };

    els.currentHasteSlider.addEventListener("input", () =>
      updateCurrentHaste(els.currentHasteSlider.value)
    );
    els.currentHasteInput.addEventListener("input", () =>
      updateCurrentHaste(els.currentHasteInput.value)
    );

    document.querySelectorAll(".quick-haste-btns .chip-btn").forEach((btn) => {
      btn.addEventListener("click", () => updateCurrentHaste(btn.dataset.haste));
    });

    // Smart Gap-Fill one-click apply
    els.hasteProgressWrap.addEventListener("click", (e) => {
      const applyBtn = e.target.closest("[data-apply-items]");
      if (!applyBtn) return;
      const ids = applyBtn.dataset.applyItems.split(",").filter(Boolean);
      ids.forEach((id) => state.selectedItemIds.add(id));
      // Open builder drawer so user sees what was applied
      els.builderDrawer.classList.remove("hidden");
      els.toggleBuilderBtn.setAttribute("aria-expanded", "true");
      recalcHasteFromBuilder();
      showToast(`已套用推薦補裝，目前技能加速：${state.currentHaste}`);
    });

    // Builder drawer toggle & interactions
    els.toggleBuilderBtn.addEventListener("click", () => {
      const isHidden = els.builderDrawer.classList.toggle("hidden");
      els.toggleBuilderBtn.setAttribute("aria-expanded", String(!isHidden));
      if (!isHidden) renderBuilderDrawer();
    });

    els.builderDrawer.addEventListener("click", (e) => {
      const clearBtn = e.target.closest("#clearBuilderBtn");
      if (clearBtn) {
        state.selectedAugmentIds.clear();
        state.selectedItemIds.clear();
        recalcHasteFromBuilder();
        showToast("已清空配裝與卡片加速");
        return;
      }
      const augBtn = e.target.closest("[data-aug-id]");
      if (augBtn) {
        const id = augBtn.dataset.augId;
        if (state.selectedAugmentIds.has(id)) state.selectedAugmentIds.delete(id);
        else state.selectedAugmentIds.add(id);
        recalcHasteFromBuilder();
        return;
      }
      const itemBtn = e.target.closest("[data-item-id]");
      if (itemBtn) {
        const id = itemBtn.dataset.itemId;
        if (state.selectedItemIds.has(id)) state.selectedItemIds.delete(id);
        else state.selectedItemIds.add(id);
        recalcHasteFromBuilder();
        return;
      }
      const catBtn = e.target.closest("[data-item-cat]");
      if (catBtn) {
        state.itemCategoryFilter = catBtn.dataset.itemCat;
        renderBuilderDrawer();
      }
    });

    // Advanced drawer toggle
    els.toggleAdvancedBtn.addEventListener("click", () => {
      const isHidden = els.advancedDrawer.classList.toggle("hidden");
      els.toggleAdvancedBtn.setAttribute("aria-expanded", String(!isHidden));
    });

    // Extra per-skill haste inputs & +200 quick toggles
    ["Q", "W", "E", "R"].forEach((key) => {
      const input = document.getElementById(`extraHaste${key}`);
      const toggleBtn = document.querySelector(`.mini-toggle[data-extra-key="${key}"]`);
      const syncBtn = () => {
        if (!toggleBtn) return;
        const target = parseInt(toggleBtn.dataset.extraVal, 10);
        toggleBtn.classList.toggle("active", state.extraHasteByKey[key] === target);
      };
      input.addEventListener("input", () => {
        state.extraHasteByKey[key] = Math.max(0, parseInt(input.value, 10) || 0);
        syncBtn();
        renderWorkspace();
      });
      if (toggleBtn) {
        toggleBtn.addEventListener("click", () => {
          const target = parseInt(toggleBtn.dataset.extraVal, 10);
          const next = state.extraHasteByKey[key] === target ? 0 : target;
          state.extraHasteByKey[key] = next;
          input.value = next;
          syncBtn();
          renderWorkspace();
        });
      }
    });

    // Cast delay & main-bar Cast Time Mode presets
    const updateDelay = (val) => {
      const n = Math.max(0, Math.min(3, parseFloat(val) || 0));
      state.castDelay = n;
      els.castDelayInput.value = n;
      recomputeAllSummaries();
      renderModeControls();
      renderTagFilters();
      renderChampionGrid();
      renderComparePanel();
      renderWorkspace();
    };
    els.castDelayInput.addEventListener("input", () => updateDelay(els.castDelayInput.value));
    document.querySelectorAll(".delay-row .chip-btn").forEach((btn) => {
      btn.addEventListener("click", () => updateDelay(btn.dataset.delay));
    });
    els.castModePresets.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      updateDelay(btn.dataset.delay);
    });

    // One-way / Two-way loop mode presets
    els.loopModePresets.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.loopMode = btn.dataset.loopMode;
      state.inspectedRanks = null;
      renderModeControls();
      renderWorkspace();
    });

    els.resetAdvancedBtn.addEventListener("click", () => {
      ["Q", "W", "E", "R"].forEach((key) => {
        state.extraHasteByKey[key] = 0;
        const input = document.getElementById(`extraHaste${key}`);
        if (input) input.value = 0;
        const btn = document.querySelector(`.mini-toggle[data-extra-key="${key}"]`);
        if (btn) btn.classList.remove("active");
      });
      state.castDelay = 0.25;
      els.castDelayInput.value = 0.25;
      recomputeAllSummaries();
      renderModeControls();
      renderTagFilters();
      renderChampionGrid();
      renderWorkspace();
      showToast("已重設進階參數（恢復單招前搖 0.25s）");
    });

    // Analysis panel interactions: Matrix cell click + Quick One-Way + Interactive Cast Roller
    els.analysisPanel.addEventListener("click", (e) => {
      const quickLoop = e.target.closest("[data-quick-loop]");
      if (quickLoop) {
        state.loopMode = quickLoop.dataset.quickLoop;
        state.inspectedRanks = null;
        renderModeControls();
        renderWorkspace();
        showToast("已切換為單向刷新模式（極靈 W 自減 Q 冷卻）");
        return;
      }
      const rollerAuto = e.target.closest("#rollerAutoBtn");
      if (rollerAuto) {
        roller.running = !roller.running;
        rollerAuto.classList.toggle("running", roller.running);
        rollerAuto.textContent = roller.running ? "⏹ 停止滾鍵盤" : "▶ 自動滾鍵盤";
        if (roller.running) {
          roller.autoCooldown = 0;
          ensureRollerTicker();
        }
        return;
      }
      if (e.target.closest("#rollerBtnA")) {
        castInRoller("A");
        return;
      }
      if (e.target.closest("#rollerBtnB")) {
        castInRoller("B");
        return;
      }

      const cell = e.target.closest(".matrix-cell");
      if (!cell) return;
      state.inspectedRanks = {
        rankA: parseInt(cell.dataset.rankA, 10),
        rankB: parseInt(cell.dataset.rankB, 10),
      };
      renderWorkspace();
    });
  }

  /* ==================== Init ==================== */
  function init() {
    loadPersistedState();
    els.patchBadge.textContent = `Patch ${state.dataset.version || "--"}`;
    renderRefundControls();
    renderTagFilters();
    renderBuilderDrawer();

    const defaultChamp =
      state.champions.find((c) => c.id === "Zilean") || state.champions[0];
    if (defaultChamp) {
      state.selectedChampId = defaultChamp.id;
      autoSelectBestPairForChampion(defaultChamp);
    }

    renderChampionGrid();
    renderComparePanel();
    renderWorkspace();
    bindEvents();
  }

  init();
})();
