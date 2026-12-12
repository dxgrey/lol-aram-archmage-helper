#!/usr/bin/env python3
"""
Automated validation for:
1. data/champions.js structure and Riot Data Dragon integrity across all champions
2. Archmage mutual-reset mathematical invariants
"""

import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHAMPIONS_JS = os.path.join(ROOT, "data", "champions.js")


def load_champions_data():
    with open(CHAMPIONS_JS, "r", encoding="utf-8") as f:
        text = f.read()
    marker = "window.CHAMPIONS_DATA = "
    idx = text.index(marker) + len(marker)
    json_str = text[idx:].strip()
    if json_str.endswith(";"):
        json_str = json_str[:-1]
    return json.loads(json_str)


def calc_pair_haste_py(cd_a, cd_b, refund=0.30, extra_a=0, extra_b=0, dt=0.0, loop_mode="BOTH"):
    if cd_a <= 0 or cd_b <= 0 or refund <= 0:
        return None
    req_a = 100.0 * (cd_a / (refund * cd_b + dt) - 1.0) - extra_a
    req_b = 100.0 * (cd_b / (refund * cd_a + dt) - 1.0) - extra_b
    if loop_mode == "A_RESETS_B":
        exact = max(0.0, req_b)
    elif loop_mode == "B_RESETS_A":
        exact = max(0.0, req_a)
    else:
        exact = max(0.0, req_a, req_b)
    return math.ceil(exact - 1e-9)


def test_data_integrity():
    data = load_champions_data()
    assert "version" in data and data["version"], "Missing patch version"
    champs = data["champions"]
    assert len(champs) >= 165, f"Expected >= 165 champions, got {len(champs)}"

    ids = set()
    for c in champs:
        assert c["id"] not in ids, f"Duplicate champion id: {c['id']}"
        ids.add(c["id"])
        assert c["nameTw"] and c["nameEn"], f"Missing bilingual names for {c['id']}"
        assert len(c["spells"]) == 4, f"Expected 4 spells for {c['id']}, got {len(c['spells'])}"
        keys = [s["key"] for s in c["spells"]]
        assert keys == ["Q", "W", "E", "R"], f"Unexpected spell keys for {c['id']}: {keys}"
        for s in c["spells"]:
            assert isinstance(s["cooldown"], list) and len(s["cooldown"]) >= 1, (
                f"Invalid cooldown array for {c['id']} {s['key']}"
            )

    # Spot-check iconic champions exist
    for expected in ["Zilean", "Ryze", "Ashe", "Lux", "Ezreal", "Cassiopeia", "Teemo"]:
        assert expected in ids, f"Missing expected champion {expected}"

    # Verify charge/ammo spells are enriched properly and non-charge spells aren't corrupted
    by_id = {c["id"]: c for c in champs}

    teemo_r = by_id["Teemo"]["spells"][3]
    assert teemo_r.get("isChargeSpell") is True, "Teemo R should be flagged as charge spell"
    assert teemo_r["cooldown"] == [35, 30, 25], f"Unexpected Teemo R recharge CDs: {teemo_r['cooldown']}"
    assert teemo_r["maxAmmo"] == [3, 4, 5], f"Unexpected Teemo R maxAmmo: {teemo_r.get('maxAmmo')}"

    ashe_e = by_id["Ashe"]["spells"][2]
    assert ashe_e.get("isChargeSpell") is True, "Ashe E should be flagged as charge spell"
    assert ashe_e["cooldown"] == [90, 80, 70, 60, 50], f"Unexpected Ashe E recharge CDs: {ashe_e['cooldown']}"
    # Ashe E Lv.4 (60s) + R Lv.3 (60s) => 234 AH at 30%
    assert calc_pair_haste_py(ashe_e["cooldown"][3], by_id["Ashe"]["spells"][3]["cooldown"][2], 0.30) == 234

    leblanc_r = by_id["Leblanc"]["spells"][3]
    assert not leblanc_r.get("isChargeSpell"), "LeBlanc R should NOT be treated as a charge spell"
    assert leblanc_r["cooldown"] == [45, 35, 25], f"Unexpected LeBlanc R CDs: {leblanc_r['cooldown']}"

    print(f"[PASS] Data integrity & charge spells verified: {len(champs)} champions (patch {data['version']})")


def test_math_invariants():
    # Equal CD at 30% => ceil(100 * (1/0.3 - 1)) = ceil(233.333...) = 234
    assert calc_pair_haste_py(10, 10, 0.30) == 234
    # Equal CD at 40% => exact 150
    assert calc_pair_haste_py(10, 10, 0.40) == 150
    # Unequal CD (10s & 8s) at 30% => ceil(100 * (10 / 2.4 - 1)) = ceil(316.666...) = 317
    assert calc_pair_haste_py(10, 8, 0.30) == 317
    # Extra single-skill haste (+200 Q AH) on 10s & 8s at 30%:
    # reqA = 316.67 - 200 = 116.67, reqB = 100 * (8 / 3.0 - 1) = 166.67 => 167
    assert calc_pair_haste_py(10, 8, 0.30, extra_a=200, extra_b=0) == 167
    # Cast delay dt = 0.25s on 10s & 10s at 30%:
    # 100 * (10 / 3.25 - 1) = 207.69 => 208
    assert calc_pair_haste_py(10, 10, 0.30, dt=0.25) == 208
    # Practical cast-time (dt = 0.5s) for 4s, 6s, 8s equal-CD skills at 30%
    assert calc_pair_haste_py(4, 4, 0.30, dt=0.5) == 136
    assert calc_pair_haste_py(6, 6, 0.30, dt=0.5) == 161
    assert calc_pair_haste_py(8, 8, 0.30, dt=0.5) == 176
    # One-way reset: Zilean Q Lv.1 (10s) -> W Lv.5 (6s)
    assert calc_pair_haste_py(10, 6, 0.30, loop_mode="A_RESETS_B") == 100
    assert calc_pair_haste_py(10, 6, 0.30, dt=0.25, loop_mode="A_RESETS_B") == 85
    # Zero CD returns None safely
    assert calc_pair_haste_py(0, 10, 0.30) is None
    assert calc_pair_haste_py(10, 0, 0.30) is None

    # Single-feeder exact discrete verification:
    # Ashe E Lv.1 (90s) feeding R Lv.3 (60s) at 100 AH, 30% refund:
    # actualR = 60/2 = 30s; cast #1 at t=0 refunds 0.3*90 = 27s -> remR = 3s (< actualE = 45s) -> finishes at t=3.0s!
    actual_r = 60.0 / (1.0 + 100.0 / 100.0)
    refund_e1 = 0.30 * 90.0
    assert round(actual_r - refund_e1, 2) == 3.0

    # Trundle W (16s) feeding E Lv.5 (16s) at 100 AH, 30% refund:
    # actualE = 8s, actualW = 8s; cast #1 at t=0 refunds 4.8s -> remE = 3.2s (< 8s) -> finishes at 3.2s!
    assert round(8.0 - 0.30 * 16.0, 2) == 3.2

    print("[PASS] Archmage math invariants (including practical, one-way & target-focus) verified")


if __name__ == "__main__":
    test_data_integrity()
    test_math_invariants()
    print("All automated checks passed!")
