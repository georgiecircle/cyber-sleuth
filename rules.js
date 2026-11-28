// Every game-rule assumption the calculators make lives in this file.
// If you learn the real numbers, change them here and everything updates.

export const RULES = {
  // Column order in flowcharts and stage comparisons.
  stageRank: {
    "Baby I": 0, "Baby II": 1, "Rookie": 2, "Champion": 3,
    "Armor": 3.5, "Ultimate": 4, "Mega": 5, "Ultra": 6,
  },

  // ABI is capped at 200 in-game.
  abiCap: 200,

  // ABI gained when DE-digivolving *from* a form of this stage:  base + floor(level / 5)
  // Community-reported (Steam discussion): Rookie = 2 + lvl/5, Champion = 3 + lvl/5, "and so on".
  // Rookie and Champion are reported; the rest are EXTRAPOLATED (+1 per stage). Verify and edit.
  devolveBase: {
    "Baby II": 1, "Rookie": 2, "Champion": 3, "Armor": 3,
    "Ultimate": 4, "Mega": 5, "Ultra": 6,
  },

  // ABI gained when digivolving. The game gives *some*, but I couldn't find the formula,
  // so this is 0 (conservative: the planner may suggest slightly more loops than needed).
  digivolveAbi: 0,

  // Extra stat points a Digimon can receive from DigiFarm training, by ABI.
  // Reported: 0 ABI -> 50 points, 100 ABI -> 100, 200 ABI -> 150  =>  50 + ABI/2.
  trainBudget: (abi) => 50 + Math.floor(abi / 2),
};

export const STAT_KEYS = ["level", "hp", "sp", "atk", "def", "int", "spd", "abi", "cam"];
export const STAT_LABEL = {
  level: "Lv", hp: "HP", sp: "SP", atk: "ATK", def: "DEF",
  int: "INT", spd: "SPD", abi: "ABI", cam: "CAM",
};
