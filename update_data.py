#!/usr/bin/env python3
"""
Fetch latest League of Legends champion & spell cooldown data from Riot Data Dragon
(both Traditional Chinese zh_TW and English en_US) PLUS charge/ammo recharge times
from CommunityDragon, and write a zero-CORS local bundle to data/champions.js.
"""

import concurrent.futures
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone

DDRAGON_BASE = "https://ddragon.leagueoflegends.com"
VERSIONS_URL = f"{DDRAGON_BASE}/api/versions.json"
CDRAGON_CHAMP_URL = (
    "https://raw.communitydragon.org/latest/plugins/"
    "rcp-be-lol-game-data/global/default/v1/champions/{key}.json"
)
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_PATH = os.path.join(SCRIPT_DIR, "data", "champions.js")


def fetch_json(url: str, timeout: int = 30):
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "LOL-ARAM-Archmage-Helper/1.1"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def strip_html(text: str) -> str:
    if not text:
        return ""
    text = re.sub(r"<br\s*/?>", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def normalize_num(v):
    f = float(v)
    return int(f) if f.is_integer() else round(f, 2)


def fetch_cdragon_ammo_for_champ(champ_key: str):
    """Return dict mapping spellKey ('Q','W','E','R') -> ammo info from CommunityDragon."""
    url = CDRAGON_CHAMP_URL.format(key=champ_key)
    try:
        data = fetch_json(url, timeout=20)
    except Exception as exc:
        print(f"  [warn] CDragon fetch failed for key={champ_key}: {exc}", file=sys.stderr)
        return {}

    result = {}
    for s in data.get("spells", []):
        skey = (s.get("spellKey") or "").upper()
        if skey not in ("Q", "W", "E", "R"):
            continue
        ammo = s.get("ammo") or {}
        recharge = ammo.get("ammoRechargeTime") or []
        max_ammo = ammo.get("maxAmmo") or []
        # Check if this spell genuinely uses ammo recharge time
        has_recharge = any(float(x) > 0 for x in recharge)
        has_ammo = any(int(x) > 0 for x in max_ammo)
        if has_recharge and has_ammo:
            result[skey] = {
                "recharge": [normalize_num(x) for x in recharge],
                "maxAmmo": [int(x) for x in max_ammo],
            }
    return result


def build_champion_dataset():
    print("Fetching latest Data Dragon version...")
    versions = fetch_json(VERSIONS_URL)
    latest_version = versions[0]
    print(f"Latest patch version: {latest_version}")

    tw_url = f"{DDRAGON_BASE}/cdn/{latest_version}/data/zh_TW/championFull.json"
    en_url = f"{DDRAGON_BASE}/cdn/{latest_version}/data/en_US/championFull.json"

    print("Downloading zh_TW championFull.json...")
    tw_data = fetch_json(tw_url)["data"]

    print("Downloading en_US championFull.json...")
    en_data = fetch_json(en_url)["data"]

    print(f"Fetching CommunityDragon charge/ammo data for {len(tw_data)} champions...")
    ammo_by_champ_id = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as executor:
        future_to_id = {
            executor.submit(fetch_cdragon_ammo_for_champ, tw_data[cid]["key"]): cid
            for cid in tw_data
        }
        for future in concurrent.futures.as_completed(future_to_id):
            cid = future_to_id[future]
            ammo_by_champ_id[cid] = future.result()

    spell_keys = ["Q", "W", "E", "R"]
    champions = []
    charge_spell_count = 0

    for champ_id in sorted(tw_data.keys()):
        tw_c = tw_data[champ_id]
        en_c = en_data.get(champ_id, tw_c)
        champ_ammo = ammo_by_champ_id.get(champ_id, {})

        spells = []
        tw_spells = tw_c.get("spells", [])
        en_spells = en_c.get("spells", [])

        for idx in range(min(4, len(tw_spells))):
            tw_s = tw_spells[idx]
            en_s = en_spells[idx] if idx < len(en_spells) else tw_s
            skey = spell_keys[idx]

            raw_cd = tw_s.get("cooldown", [])
            cooldowns = [normalize_num(v) for v in raw_cd]
            maxrank = int(tw_s.get("maxrank", len(cooldowns) or 5))
            if len(cooldowns) > maxrank:
                cooldowns = cooldowns[:maxrank]

            spell_entry = {
                "key": skey,
                "id": tw_s.get("id", ""),
                "nameTw": tw_s.get("name", ""),
                "nameEn": en_s.get("name", ""),
                "maxrank": maxrank,
                "cooldown": cooldowns,
                "cooldownBurn": tw_s.get("cooldownBurn", ""),
                "image": tw_s.get("image", {}).get("full", ""),
                "description": strip_html(tw_s.get("description", "")),
            }

            ammo_info = champ_ammo.get(skey)
            if ammo_info:
                recharge = ammo_info["recharge"][:maxrank]
                max_ammo = ammo_info["maxAmmo"][:maxrank]
                positive_vals = [v for v in recharge if v > 0]
                if positive_vals:
                    last_pos = positive_vals[-1]
                    clean_recharge = [v if v > 0 else last_pos for v in recharge]
                    if len(clean_recharge) < maxrank:
                        clean_recharge.extend([last_pos] * (maxrank - len(clean_recharge)))
                    # Only use ammoRechargeTime when it is longer than DDragon's cast-lockout CD
                    # (excludes internal Riot hacks like LeBlanc R [5s vs 45s] or Warwick W [3s vs 80s])
                    dd_first = cooldowns[0] if cooldowns else 0
                    if clean_recharge[0] > dd_first:
                        spell_entry["castCooldown"] = cooldowns
                        spell_entry["cooldown"] = clean_recharge
                        if max(max_ammo) > 1 and clean_recharge[0] >= 2:
                            spell_entry["isChargeSpell"] = True
                            spell_entry["maxAmmo"] = max_ammo
                            charge_spell_count += 1

            spells.append(spell_entry)

        champions.append({
            "id": champ_id,
            "key": tw_c.get("key", ""),
            "nameTw": tw_c.get("name", champ_id),
            "nameEn": en_c.get("name", champ_id),
            "titleTw": tw_c.get("title", ""),
            "titleEn": en_c.get("title", ""),
            "tags": tw_c.get("tags", []),
            "image": tw_c.get("image", {}).get("full", f"{champ_id}.png"),
            "spells": spells,
        })

    champions.sort(key=lambda c: c["nameEn"].lower())

    payload = {
        "version": latest_version,
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "champions": champions,
    }
    print(f"Detected and enriched {charge_spell_count} charge/ammo spells.")
    return payload


def main():
    payload = build_champion_dataset()
    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    js_content = (
        "// Auto-generated from Riot Data Dragon + CommunityDragon by update_data.py\n"
        f"// Patch: {payload['version']} | Updated: {payload['updatedAt']}\n"
        "window.CHAMPIONS_DATA = "
        + json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        f.write(js_content)

    size_kb = os.path.getsize(OUTPUT_PATH) / 1024
    print(
        f"Saved {len(payload['champions'])} champions (patch {payload['version']}) "
        f"to {OUTPUT_PATH} ({size_kb:.1f} KB)."
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Error updating champion data: {exc}", file=sys.stderr)
        sys.exit(1)
