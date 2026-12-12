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

  /**
   * Deterministic PRNG (Mulberry32) so multi-skill random-refund simulations
   * produce stable, flicker-free expected values on re-renders.
   */
  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Exact discrete simulation: Spam ONLY one feederSkill (100% Archmage hits on targetSkill).
   */
  function simulateSingleFeederToTarget(
    targetSpell,
    targetRank,
    feederSpell,
    feederRank,
    options = {}
  ) {
    const refundRatio =
      typeof options.refundRatio === "number" ? options.refundRatio : 0.3;
    const currentHaste = Math.max(0, Number(options.currentHaste) || 0);
    const extraByKey = options.extraHasteByKey || {};
    const extraT = Number(extraByKey[targetSpell.key]) || 0;
    const extraF = Number(extraByKey[feederSpell.key]) || 0;
    // Minimum physical interval between casts of the same feeder skill
    const minCastInterval = Math.max(0.25, Number(options.castDelay) || 0.25);

    const baseT = targetSpell.cooldown[targetRank - 1] || 0;
    const baseF = feederSpell.cooldown[feederRank - 1] || 0;
    if (!(baseT > 0) || !(baseF > 0) || !(refundRatio > 0)) {
      return { valid: false };
    }

    const actualT = baseT / (1 + (currentHaste + extraT) / 100);
    const actualF = baseF / (1 + (currentHaste + extraF) / 100);
    const stepF = Math.max(actualF, minCastInterval);
    const refundPerCast = refundRatio * baseF;

    // t = 0: targetSkill just entered cooldown (actualT), immediately cast feederSkill #1
    let remT = actualT - refundPerCast;
    let casts = 1;
    let elapsed = 0;

    if (remT <= 0) {
      return {
        valid: true,
        feederKey: feederSpell.key,
        feederNameTw: feederSpell.nameTw,
        feederRank,
        feederBaseCd: baseF,
        feederActualCd: round2(actualF),
        refundPerCast: round2(refundPerCast),
        originalTargetCd: round2(actualT),
        effectiveCd: 0,
        savedSec: round2(actualT),
        savedPct: 100,
        casts,
      };
    }

    // Subsequent casts happen every stepF seconds until remT hits 0
    const MAX_CASTS = 200;
    while (remT > 1e-6 && casts < MAX_CASTS) {
      if (remT <= stepF) {
        // Target finishes naturally before next feeder cast
        elapsed += remT;
        remT = 0;
        break;
      }
      elapsed += stepF;
      remT -= stepF;
      // Cast feeder again
      casts += 1;
      remT = Math.max(0, remT - refundPerCast);
    }

    const eff = round2(elapsed);
    const savedSec = round2(Math.max(0, actualT - eff));
    const savedPct = actualT > 0 ? Math.round((savedSec / actualT) * 100) : 0;

    return {
      valid: true,
      feederKey: feederSpell.key,
      feederNameTw: feederSpell.nameTw,
      feederRank,
      feederBaseCd: baseF,
      feederActualCd: round2(actualF),
      refundPerCast: round2(refundPerCast),
      originalTargetCd: round2(actualT),
      effectiveCd: eff,
      savedSec,
      savedPct,
      casts,
    };
  }

  /**
   * Event-driven discrete simulation for spamming 2 or 3 feeder skills simultaneously
   * while targetSkill is on cooldown (Archmage randomly refunds one OTHER skill on CD).
   */
  function simulateMultiFeedersToTarget(
    targetSpell,
    targetRank,
    feedersWithRanks,
    options = {}
  ) {
    const refundRatio =
      typeof options.refundRatio === "number" ? options.refundRatio : 0.3;
    const currentHaste = Math.max(0, Number(options.currentHaste) || 0);
    const extraByKey = options.extraHasteByKey || {};
    const extraT = Number(extraByKey[targetSpell.key]) || 0;
    const castAnim = Math.max(0.2, Number(options.castDelay) || 0.25);
    const runs = options.runs || 140;

    const baseT = targetSpell.cooldown[targetRank - 1] || 0;
    if (!(baseT > 0) || !(refundRatio > 0)) return { valid: false };

    const feeders = feedersWithRanks
      .map(({ spell, rank }) => {
        const baseCd = spell.cooldown[rank - 1] || 0;
        const extra = Number(extraByKey[spell.key]) || 0;
        return {
          key: spell.key,
          nameTw: spell.nameTw,
          rank,
          baseCd,
          actualCd: baseCd > 0 ? baseCd / (1 + (currentHaste + extra) / 100) : 0,
          refund: refundRatio * baseCd,
        };
      })
      .filter((f) => f.baseCd > 0);

    if (feeders.length < 2) return { valid: false };

    const actualT = baseT / (1 + (currentHaste + extraT) / 100);
    const rng = createRng(
      (Math.round(actualT * 100) * 31 + feeders.length * 997 + currentHaste * 17) >>> 0
    );

    const times = [];
    let totalCasts = 0;

    for (let r = 0; r < runs; r++) {
      let t = 0;
      let remT = actualT;
      let nextGlobalCast = 0; // player cast animation lock
      const remF = feeders.map(() => 0);
      let casts = 0;
      const MAX_EVENTS = 250;

      for (let step = 0; step < MAX_EVENTS && remT > 1e-5; step++) {
        // Earliest time any feeder is ready AND player is not in cast animation
        let earliestReady = Infinity;
        let chosenIdx = -1;
        for (let i = 0; i < feeders.length; i++) {
          const readyAt = Math.max(t + remF[i], nextGlobalCast);
          if (readyAt < earliestReady - 1e-6) {
            earliestReady = readyAt;
            chosenIdx = i;
          } else if (
            Math.abs(readyAt - earliestReady) <= 1e-6 &&
            chosenIdx !== -1 &&
            feeders[i].refund > feeders[chosenIdx].refund
          ) {
            // Tie-break: prefer casting the feeder with larger refund
            chosenIdx = i;
          }
        }

        const dt = earliestReady - t;
        if (remT <= dt) {
          t += remT;
          remT = 0;
          break;
        }

        // Advance time to earliestReady
        t = earliestReady;
        remT -= dt;
        for (let i = 0; i < feeders.length; i++) {
          remF[i] = Math.max(0, remF[i] - dt);
        }

        // Cast chosen feeder
        casts += 1;
        const f = feeders[chosenIdx];
        remF[chosenIdx] = f.actualCd;
        nextGlobalCast = t + castAnim;

        // Collect all OTHER skills currently on cooldown (target + other feeders with rem > 0)
        const candidates = [-1]; // -1 represents targetSkill (remT > 0)
        for (let i = 0; i < feeders.length; i++) {
          if (i !== chosenIdx && remF[i] > 1e-5) {
            candidates.push(i);
          }
        }

        const picked = candidates[Math.floor(rng() * candidates.length)];
        if (picked === -1) {
          remT = Math.max(0, remT - f.refund);
        } else {
          remF[picked] = Math.max(0, remF[picked] - f.refund);
        }
      }

      times.push(t);
      totalCasts += casts;
    }

    times.sort((a, b) => a - b);
    const avg = times.reduce((acc, v) => acc + v, 0) / times.length;
    const p10 = times[Math.floor(times.length * 0.1)];
    const p90 = times[Math.min(times.length - 1, Math.floor(times.length * 0.9))];
    const savedSec = round2(Math.max(0, actualT - avg));
    const savedPct = actualT > 0 ? Math.round((savedSec / actualT) * 100) : 0;

    return {
      valid: true,
      keys: feeders.map((f) => f.key),
      feeders,
      originalTargetCd: round2(actualT),
      effectiveCd: round2(avg),
      p10: round2(p10),
      p90: round2(p90),
      savedSec,
      savedPct,
      avgCasts: round2(totalCasts / runs),
    };
  }

  /**
   * Comprehensive strategy solver for focusing/spamming a single target skill (Q, W, E, or R):
   *  1. Direct 2-skill mutual-reset pairs containing targetKey
   *  2. 100% deterministic single-feeder strategies (auto-optimizing feeder rank)
   *  3. Multi-feeder cascade strategies (2-skill and 3-skill combos)
   */
  function analyzeTargetSkillFocus(champion, targetKey, targetRank, options = {}) {
    const spells = champion.spells || [];
    const targetSpell = spells.find((s) => s.key === targetKey);
    if (!targetSpell) return { valid: false, reason: "找不到目標技能" };

    const safeRank = Math.max(
      1,
      Math.min(targetSpell.cooldown.length || 1, targetRank || targetSpell.cooldown.length || 1)
    );
    const baseT = targetSpell.cooldown[safeRank - 1] || 0;
    if (!(baseT > 0)) {
      return {
        valid: false,
        targetSpell,
        targetRank: safeRank,
        reason: `${targetSpell.key}（${targetSpell.nameTw}）基礎冷卻為 0 秒，無需透過大法師刷新。`,
      };
    }

    const extraByKey = options.extraHasteByKey || {};
    const currentHaste = Math.max(0, Number(options.currentHaste) || 0);
    const extraT = Number(extraByKey[targetSpell.key]) || 0;
    const originalTargetCd = round2(baseT / (1 + (currentHaste + extraT) / 100));

    // 1. Direct 2-skill mutual-reset pairs containing targetKey
    const allPairs = analyzeChampion(champion, options);
    const mutualPairs = allPairs.filter(
      (p) => p.valid && (p.spellA.key === targetKey || p.spellB.key === targetKey)
    );

    // 2. Single-feeder strategies (other valid spells, auto-pick best rank)
    const otherValidSpells = spells.filter(
      (s) => s.key !== targetKey && Array.isArray(s.cooldown) && s.cooldown.some((v) => v > 0)
    );

    const singleFeeders = [];
    for (const feeder of otherValidSpells) {
      let bestRes = null;
      for (let r = 1; r <= feeder.cooldown.length; r++) {
        const res = simulateSingleFeederToTarget(
          targetSpell,
          safeRank,
          feeder,
          r,
          options
        );
        if (!res.valid) continue;
        if (
          !bestRes ||
          res.effectiveCd < bestRes.effectiveCd - 1e-4 ||
          (Math.abs(res.effectiveCd - bestRes.effectiveCd) <= 1e-4 &&
            res.casts < bestRes.casts) ||
          (Math.abs(res.effectiveCd - bestRes.effectiveCd) <= 1e-4 &&
            res.casts === bestRes.casts &&
            res.feederRank > bestRes.feederRank)
        ) {
          bestRes = res;
        }
      }
      if (bestRes) {
        singleFeeders.push({
          type: "SINGLE",
          label: `只按 ${feeder.key} 精準灌 ${targetKey}`,
          badge: "100% 穩定",
          ...bestRes,
        });
      }
    }

    // 3. Multi-feeder strategies (2-skill combos + all-3 combo using each feeder's best single rank)
    const bestRankByKey = {};
    singleFeeders.forEach((sf) => {
      bestRankByKey[sf.feederKey] = sf.feederRank;
    });

    const multiFeeders = [];
    // All 2-feeder combos
    for (let i = 0; i < otherValidSpells.length; i++) {
      for (let j = i + 1; j < otherValidSpells.length; j++) {
        const s1 = otherValidSpells[i];
        const s2 = otherValidSpells[j];
        // Exclude R from being used as a feeder unless it's the only option? Keep basic combos + ult combos clearly labeled
        const res = simulateMultiFeedersToTarget(
          targetSpell,
          safeRank,
          [
            { spell: s1, rank: bestRankByKey[s1.key] || s1.cooldown.length },
            { spell: s2, rank: bestRankByKey[s2.key] || s2.cooldown.length },
          ],
          options
        );
        if (res.valid) {
          multiFeeders.push({
            type: "MULTI",
            label: `${s1.key} + ${s2.key} 連發灌 ${targetKey}`,
            badge: "連鎖隨機",
            ...res,
          });
        }
      }
    }

    // All 3-feeder combo (if 3 other valid spells exist)
    if (otherValidSpells.length === 3) {
      const res3 = simulateMultiFeedersToTarget(
        targetSpell,
        safeRank,
        otherValidSpells.map((s) => ({
          spell: s,
          rank: bestRankByKey[s.key] || s.cooldown.length,
        })),
        options
      );
      if (res3.valid) {
        multiFeeders.push({
          type: "MULTI",
          label: `${otherValidSpells.map((s) => s.key).join(" + ")} 全開狂刷 ${targetKey}`,
          badge: "火力全開",
          ...res3,
        });
      }
    }

    // Combine and rank all funnel strategies by shortest effectiveCd
    const funnelStrategies = [...singleFeeders, ...multiFeeders].sort((a, b) => {
      if (Math.abs(a.effectiveCd - b.effectiveCd) > 0.05) {
        return a.effectiveCd - b.effectiveCd;
      }
      return a.type === "SINGLE" ? -1 : 1;
    });

    return {
      valid: true,
      targetSpell,
      targetRank: safeRank,
      targetBaseCd: baseT,
      originalTargetCd,
      mutualPairs,
      funnelStrategies,
      fastestStrategy: funnelStrategies[0] || null,
    };
  }

  global.ArchmageCalc = {
    calcPairHaste,
    analyzeSkillPair,
    analyzeChampion,
    summarizeChampion,
    suggestItemsForGap,
    simulateSingleFeederToTarget,
    simulateMultiFeedersToTarget,
    analyzeTargetSkillFocus,
    getDifficultyTier,
  };
})(typeof window !== "undefined" ? window : globalThis);
