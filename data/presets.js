/**
 * ARAM Mayhem 熱門高技能加速裝備、增幅裝置（卡片）與英雄專屬大法師實戰撇步
 */
window.ARAM_PRESETS = {
  augments: [
    {
      id: "bread_butter",
      name: "麵包與奶油",
      sub: "Q +200 加速",
      tier: "gold",
      extraByKey: { Q: 200 },
      globalHaste: 0,
    },
    {
      id: "bread_jam",
      name: "麵包與果醬",
      sub: "W +200 加速",
      tier: "gold",
      extraByKey: { W: 200 },
      globalHaste: 0,
    },
    {
      id: "bread_cheese",
      name: "麵包與起司",
      sub: "E +200 加速",
      tier: "gold",
      extraByKey: { E: 200 },
      globalHaste: 0,
    },
    {
      id: "ultimate_rev",
      name: "終極覺醒 / 惡意大招",
      sub: "R +100 加速",
      tier: "gold",
      extraByKey: { R: 100 },
      globalHaste: 0,
    },
    {
      id: "recursion",
      name: "遞迴 (Recursion)",
      sub: "全技能 +60 加速",
      tier: "gold",
      globalHaste: 60,
    },
    {
      id: "ability_haste_silver",
      name: "熟練施法 (銀卡)",
      sub: "全技能 +40 加速",
      tier: "silver",
      globalHaste: 40,
    },
    {
      id: "eureka",
      name: "尤里卡 (Eureka)",
      sub: "AP 轉技能加速 (預設 +120)",
      tier: "prismatic",
      globalHaste: 120,
      isEureka: true,
    },
    {
      id: "accelerate",
      name: "加速狂潮 / 轉化卡",
      sub: "全技能 +100 加速",
      tier: "prismatic",
      globalHaste: 100,
    },
  ],

  items: [
    // AP / 法師
    { id: "cosmic", name: "宇宙驅動", haste: 25, category: "AP", tag: "法師" },
    { id: "horizon", name: "視界專注", haste: 25, category: "AP", tag: "法師" },
    { id: "seraph", name: "大天使之杖", haste: 25, category: "AP", tag: "魔力" },
    { id: "blackfire", name: "黑色火炬", haste: 20, category: "AP", tag: "魔力" },
    { id: "malignance", name: "惡意", haste: 15, extraR: 20, category: "AP", tag: "大招" },
    { id: "cryptbloom", name: "晦暗之花", haste: 15, category: "AP", tag: "法穿" },
    { id: "nashor", name: "納什之牙", haste: 15, category: "AP", tag: "攻速" },
    { id: "luden", name: "盧登的夥伴", haste: 10, category: "AP", tag: "魔力" },
    // AD / 鬥士
    { id: "shojin", name: "朔極之矛", haste: 25, category: "AD", tag: "鬥士" },
    { id: "cleaver", name: "黑色切割者", haste: 20, category: "AD", tag: "物穿" },
    { id: "axiom", name: "公理圓弧", haste: 20, category: "AD", tag: "大招" },
    { id: "essence", name: "奪魄之鐮", haste: 15, category: "AD", tag: "回魔" },
    { id: "hubris", name: "傲慢 / 殘暴系", haste: 15, category: "AD", tag: "物理" },
    { id: "trinity", name: "三相之力", haste: 15, category: "AD", tag: "鬥士" },
    // 坦克 / 輔助 / 鞋子
    { id: "ionian", name: "愛歐尼亞之靴", haste: 10, category: "SUP", tag: "鞋子" },
    { id: "frozen_heart", name: "冰霜之心", haste: 20, category: "TANK", tag: "坦/魔力" },
    { id: "visage", name: "振奮盔甲 / 坦裝", haste: 15, category: "TANK", tag: "坦克" },
    { id: "moonstone", name: "月石再生器", haste: 20, category: "SUP", tag: "輔助" },
    { id: "shurelya", name: "舒瑞亞的戰歌", haste: 15, category: "SUP", tag: "輔助" },
    { id: "dawncore", name: "救贖 / 輔助裝", haste: 15, category: "SUP", tag: "輔助" },
  ],

  // 熱門大法師英雄專屬實戰撇步
  championTips: {
    Zilean:
      "極靈拿到大法師是頂級神角！Q 點滿 (8s) + W 停在 Lv.4 (8s) 即可用 234 加速無限雙炸彈連暈；千萬別把 W 點到 Lv.5 (6s)，否則門檻會暴增到 345！記得把 E 留著不按，避免大法師返還分攤到 E。",
    Ashe:
      "艾希「無限全圖冰箭」核心：E（鷹擊長空）只點到 Lv.4（充能 60s），搭配 R Lv.3（60s）只需 234 加速即可 E⇄R 無限刷大招！千萬別點 E5（50s）！前期 E2 (80s) + R2 (80s) 也能提前啟動。",
    Teemo:
      "提摩 R（毒性陷阱）是充能技（35/30/25s），建議搭配「惡意」+「大天使」解決魔力消耗；若抽到「麵包與果醬 (+200 W)」或「尤里卡」，W⇄R 門檻會大幅驟降，實現整張地圖鋪滿香菇！",
    Ryze:
      "雷茲本身具備 E 刷新 Q 的機制，拿到大法師後 Q/W/E 三招交替幾乎無停頓，建議優先撐高魔力裝備（大天使、黑色火炬、冰霜之心）兼顧傷害與技能加速。",
    Ezreal:
      "伊澤瑞爾 Q 命中目標會額外減少全技能 1.5 秒冷卻！實際需要的技能加速會比純公式更低，可利用「施法間隔 Δt」或實戰測試微調，Q⇄E 可實現無限瞬移風箏。",
    Cassiopeia:
      "卡莎碧雅 E 基礎冷卻極短（0.75s），和大法師搭配時建議用 Q⇄W 互刷或搭配高加速瘋狂觸發返還，出裝記得補魔力（大天使 + 黑色火炬）。",
    Lux:
      "拉克絲 Q⇄E 基礎冷卻非常接近，點法容易對齊至 234 加速門檻，且 Q+E 雙控場＋高爆發在大亂鬥清兵與開戰極強。",
    Karthus:
      "卡爾瑟斯 Q（1s）雖然短，但 W⇄E 或搭配高技能加速狂按 Q 可以極速洗掉大招 R 的冷卻，出「惡意」搭配大法師可頻繁全圖開唱。",
    Gragas:
      "古拉格斯 E 撞到人會返還固定冷卻，加上大法師後 E⇄W 或 Q⇄E 可以把敵人無限撞牆控到死！",
    Syndra:
      "星朵拉 Q（存球）與 W/E 互刷可在地上鋪滿暗黑星體，滿球 R 秒殺脆皮，出裝走黑色火炬＋宇宙驅動＋視界專注很快就能達標。",
    Xerath:
      "齊勒斯 Q⇄W 基礎冷卻曲線非常適合對齊，高加速下可在超遠距離無限轟炸，注意魔力控管並善用被動回魔。",
    Ziggs:
      "希格斯 Q⇄E 互刷可在兵線鋪滿海克斯地雷並無限丟炸彈，推塔與守塔能力拉滿。",
  },
};
