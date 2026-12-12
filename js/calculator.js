/**
 * Archmage (大法師) Mutual-Reset Calculator Engine
 *
 * Formula:
 *   When casting skill B (base CD = T_B), Archmage refunds p * T_B seconds off skill A.
 *   Actual CD of A = T_A / (1 + (H + H_A) / 100)
 *   For A to be immediately ready (with optional cast interval dt):
 *     p * T_B + dt >= T_A / (1 + (H + H_A) / 100)
 *     => H >= 100 * (T_A / (p * T_B + dt) - 1) - H_A
 *
 *   Similarly, casting A refunds p * T_A off B:
 *     => H >= 100 * (T_B / (p * T_A + dt) - 1) - H_B
 *
 *   Minimum global Ability Haste H_min = max(0, ceil(reqA), ceil(reqB)).
 */

(function (global) {
  "use strict";

  const EPS = 1e-9;

  function round2(num) {
    return Math.round(num * 100) / 100;
  }

  function getDifficultyTier(minHaste) {
    if (minHaste === null || !Number.isFinite(minHaste)) return "invalid";
    if (minHaste <= 160) return "easy";
    if (minHaste <= 250) return "optimal";
    if (minHaste <= 360) return "medium";
    return "hard";
  }

  function calcPairHaste(cdA, cdB, options = {}) {
    const refundRatio =
      typeof options.refundRatio === "number" ? options.refundRatio : 0.3;
    const extraHasteA = Number(options.extraHasteA) || 0;
    const extraHasteB = Number(options.extraHasteB) || 0;
    const castDelay = Math.max(0, Number(options.castDelay) || 0);
    const currentHaste = Math.max(0, Number(options.currentHaste) || 0);
    const loopMode = options.loopMode || "BOTH"; // "BOTH" | "A_RESETS_B" | "B_RESETS_A"

    if (!(cdA > 0) || !(cdB > 0) || !(refundRatio > 0)) {
      return {
        valid: false,
        reason: "其中一個技能基礎冷卻為 0 秒，無法參與大法師冷卻返還互刷",
        cdA,
        cdB,
        loopMode,
        minHaste: null,
        exactMinHaste: null,
        tier: "invalid",
      };
    }

    const refundToA = refundRatio * cdB; // Cast B -> refunds A
    const refundToB = refundRatio * cdA; // Cast A -> refunds B

    const denomA = refundToA + castDelay;
    const denomB = refundToB + castDelay;

    const reqForA = 100 * (cdA / denomA - 1) - extraHasteA;
    const reqForB = 100 * (cdB / denomB - 1) - extraHasteB;

    let exactMinHaste;
    let bottleneck;
    if (loopMode === "A_RESETS_B") {
      exactMinHaste = Math.max(0, reqForB);
      bottleneck = "B";
    } else if (loopMode === "B_RESETS_A") {
      exactMinHaste = Math.max(0, reqForA);
      bottleneck = "A";
    } else {
      exactMinHaste = Math.max(0, reqForA, reqForB);
      bottleneck = "BOTH";
      if (Math.abs(reqForA - reqForB) > 0.05) {
        bottleneck = reqForA > reqForB ? "A" : "B";
      }
    }

    const minHaste = Math.ceil(exactMinHaste - EPS);

    const actualCdA = cdA / (1 + (currentHaste + extraHasteA) / 100);
    const actualCdB = cdB / (1 + (currentHaste + extraHasteB) / 100);

    const remainA = Math.max(0, actualCdA - refundToA - castDelay);
    const remainB = Math.max(0, actualCdB - refundToB - castDelay);
    const canLoop =
      loopMode === "A_RESETS_B"
        ? remainB <= 1e-4
        : loopMode === "B_RESETS_A"
        ? remainA <= 1e-4
        : remainA <= 1e-4 && remainB <= 1e-4;
    const hasteGap = Math.max(0, minHaste - currentHaste);

    return {
      valid: true,
      cdA,
      cdB,
      loopMode,
      refundRatio,
      refundToA: round2(refundToA),
      refundToB: round2(refundToB),
      reqForA: Math.max(0, Math.ceil(reqForA - EPS)),
      reqForB: Math.max(0, Math.ceil(reqForB - EPS)),
      exactMinHaste: round2(exactMinHaste),
      minHaste,
      bottleneck,
      tier: getDifficultyTier(minHaste),
      simulation: {
        currentHaste,
        actualCdA: round2(actualCdA),
        actualCdB: round2(actualCdB),
        remainA: round2(remainA),
        remainB: round2(remainB),
        canLoop,
        hasteGap,
      },
    };
  }

  function analyzeSkillPair(spellA, spellB, options = {}) {
    const extraByKey = options.extraHasteByKey || {};
    const pairOptions = {
      refundRatio:
        typeof options.refundRatio === "number" ? options.refundRatio : 0.3,
      extraHasteA: Number(extraByKey[spellA.key]) || 0,
      extraHasteB: Number(extraByKey[spellB.key]) || 0,
      castDelay: Math.max(0, Number(options.castDelay) || 0),
      currentHaste: Math.max(0, Number(options.currentHaste) || 0),
      loopMode: options.loopMode || "BOTH",
    };

    const cdsA = Array.isArray(spellA.cooldown) ? spellA.cooldown : [];
    const cdsB = Array.isArray(spellB.cooldown) ? spellB.cooldown : [];

    const matrix = [];
    const validCells = [];

    for (let i = 0; i < cdsA.length; i++) {
      const row = [];
      for (let j = 0; j < cdsB.length; j++) {
        const res = calcPairHaste(cdsA[i], cdsB[j], pairOptions);
        const cell = {
          rankA: i + 1,
          rankB: j + 1,
          ...res,
        };
        row.push(cell);
        if (cell.valid) {
          validCells.push(cell);
        }
      }
      matrix.push(row);
    }

    if (validCells.length === 0) {
      return {
        pairId: `${spellA.key}+${spellB.key}`,
        spellA,
        spellB,
        includesUlt: spellA.key === "R" || spellB.key === "R",
        valid: false,
        best: null,
        bestAlternatives: [],
        maxRankCell: null,
        maxRankPenalty: 0,
        matrix,
      };
    }

    let bestMinHaste = Infinity;
    for (const c of validCells) {
      if (c.minHaste < bestMinHaste) {
        bestMinHaste = c.minHaste;
      }
    }

    // All cells tying for lowest required AH; prefer higher total skill ranks first
    const bestAlternatives = validCells
      .filter((c) => c.minHaste === bestMinHaste)
      .sort((a, b) => {
        const sumDiff = b.rankA + b.rankB - (a.rankA + a.rankB);
        if (sumDiff !== 0) return sumDiff;
        return b.rankA - a.rankA;
      });

    const best = bestAlternatives[0];
    const maxRankCell =
      matrix[cdsA.length - 1] && matrix[cdsA.length - 1][cdsB.length - 1]
        ? matrix[cdsA.length - 1][cdsB.length - 1]
        : null;

    const maxRankPenalty =
      maxRankCell && maxRankCell.valid ? maxRankCell.minHaste - best.minHaste : 0;

    return {
      pairId: `${spellA.key}+${spellB.key}`,
      spellA,
      spellB,
      includesUlt: spellA.key === "R" || spellB.key === "R",
      valid: true,
      best,
      bestAlternatives,
      maxRankCell,
      maxRankPenalty,
      matrix,
    };
  }

  function analyzeChampion(champion, options = {}) {
    const spells = champion.spells || [];
    const pairs = [];

    for (let i = 0; i < spells.length; i++) {
      for (let j = i + 1; j < spells.length; j++) {
        pairs.push(analyzeSkillPair(spells[i], spells[j], options));
      }
    }

    // Sort valid pairs by lowest required AH, then basic pairs before ult pairs
    pairs.sort((a, b) => {
      if (a.valid !== b.valid) return a.valid ? -1 : 1;
      if (!a.valid) return 0;
      if (a.best.minHaste !== b.best.minHaste) {
        return a.best.minHaste - b.best.minHaste;
      }
      if (a.includesUlt !== b.includesUlt) {
        return a.includesUlt ? 1 : -1;
      }
      return 0;
    });

    return pairs;
  }

  /**
   * Pre-compute a champion's Archmage summary for Tier List, Sidebar badges, and Bench Compare.
   */
  function summarizeChampion(champion, options = {}) {
    const pairs = analyzeChampion(champion, options);
    const validPairs = pairs.filter((p) => p.valid);
    const bestOverall = validPairs[0] || null;
    const bestBasic = validPairs.find((p) => !p.includesUlt) || null;
    const bestUlt = validPairs.find((p) => p.includesUlt) || null;

    const minHaste = bestOverall ? bestOverall.best.minHaste : null;
    const ultMinHaste = bestUlt ? bestUlt.best.minHaste : null;
    const perfectThreshold = Math.ceil(
      100 * (1 / ((options.refundRatio || 0.3) || 0.3) - 1) - EPS
    );

    let rating = "C";
    if (minHaste !== null) {
      if (ultMinHaste !== null && ultMinHaste <= perfectThreshold + 30) {
        rating = "S+";
      } else if (minHaste <= perfectThreshold) {
        rating = "S";
      } else if (minHaste <= perfectThreshold + 55) {
        rating = "A";
      } else if (minHaste <= perfectThreshold + 135) {
        rating = "B";
      }
    }

    return {
      champion,
      minHaste,
      ultMinHaste,
      bestOverall,
      bestBasic,
      bestUlt,
      rating,
      isPerfect: minHaste !== null && minHaste <= perfectThreshold,
      canLoopUlt: ultMinHaste !== null && ultMinHaste <= Math.max(350, perfectThreshold + 120),
    };
  }

  /**
   * Suggest 1-3 unselected items to bridge the remaining Ability Haste gap.
   */
  function suggestItemsForGap(gap, selectedIds, allItems) {
    if (!(gap > 0) || !Array.isArray(allItems)) return [];
    const available = allItems
      .filter((it) => !selectedIds.has(it.id) && it.haste > 0)
      .sort((a, b) => b.haste - a.haste);

    const picks = [];
    let remaining = gap;
    for (const item of available) {
      if (remaining <= 0 || picks.length >= 3) break;
      picks.push(item);
      remaining -= item.haste;
    }
    return picks;
  }

  global.ArchmageCalc = {
    calcPairHaste,
    analyzeSkillPair,
    analyzeChampion,
    summarizeChampion,
    suggestItemsForGap,
    getDifficultyTier,
  };
})(typeof window !== "undefined" ? window : globalThis);
