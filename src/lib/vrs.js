// World standings. Points and names are from Valve. The remaining fields
// (including roles, captain, preferences and attributes) are simulation presets.
export const source =
  "https://github.com/ValveSoftware/counter-strike_regional_standings/blob/5b543948dac4603bf1609cdf3c3a99ae45b438a2/live/2026/standings_global_2026_12_07.md";
const rows = [
  [1959, "MOUZ", "MOUZ", "EU", "4623015", "42130", ["PR", "Spinx", "torzsi", "xelex", "xertioN"]],
  [1938, "FURIA", "FUR", "BR", "5306142", "42103", ["FalleN", "KSCERATO", "molodoy", "YEKINDAR", "yuurih"]],
  [1863, "Vitality", "VIT", "EU", "4302561", "04321", ["flameZ", "jL", "mezii", "ropz", "ZywOo"]],
  [1846, "BETBOOM", "BB", "CIS", "6025341", "42031", ["Boombl4", "d1Ledez", "Magnojez", "S1ren", "zorte"]],
  [1845, "Spirit", "TS", "CIS", "5640321", "04123", ["donk", "magixx", "sh1ro", "tN1R", "zont1x"]],
  [1790, "Aurora", "AUR", "EU", "5203641", "34210", ["Jimpphat", "kyxsan", "Wicadia", "woxic", "XANTARES"]],
  [1762, "Natus Vincere", "NAVI", "EU", "4032651", "43201", ["Aleksib", "b1t", "iM", "makazze", "w0nderful"]],
  [1740, "Falcons", "FAL", "EU", "5603241", "40123", ["karrigan", "kyousuke", "m0NESY", "NiKo", "TeSeS"]],
  [1716, "The MongolZ", "MGLZ", "APAC", "0653421", "14230", ["910", "bLitz", "cobrazera", "nin9", "Techno"]],
  [1678, "FUT", "FUT", "EU", "0432651", "03412", ["dem0n", "dziugss", "Krabeni", "SunPayus", "xfl0ud"]],
  [1643, "G2", "G2", "EU", "5046321", "34021", ["HeavyGod", "huNter-", "MATYS", "NertZ", "r1nkle"]],
  [1626, "Nemiga", "NMG", "CIS", "6230541", "01342", ["KaiR0N-", "khaN", "robo", "syph0", "Xant3r"]],
  [1600, "1win", "1WIN", "CIS", "6502341", "12304", ["ArtFr0st", "Ax1Le", "BELCHONOKK", "fame", "nafany"]],
  [
    1574,
    "Ninjas in Pyjamas",
    "NIP",
    "EU",
    "4063521",
    "02341",
    ["adamb", "Krimbo", "sjuush", "stavn", "xKacpersky"],
  ],
  [1567, "PARIVISION", "PARI", "CIS", "2560431", "23104", ["FL1T", "HObbit", "Jame", "xiELO", "zweih"]],
  [1557, "Legacy", "LGC", "BR", "6352041", "40321", ["arT", "dumau", "latto", "n1ssim", "try"]],
];
const profiles = [
  [5, -3, -3, -6, 9, 0],
  [6, 2, 3, -7, -1, 2],
  [3, 4, 5, -4, -4, 3],
  [-3, 2, 0, 8, -4, 1],
  [-6, 7, 0, 6, -5, 0],
];
export function standings(maps, roles) {
  return rows.map(([points, name, tag, region, preferences, order, names], i) => {
    const id = "vrs26-" + tag.toLowerCase(),
      base = 81 + Math.round((points - 1557) / 57);
    const preferredMaps = [...preferences].map((k) => maps[k]);
    const players = names.map((nickname, j) => {
      const r = Number(order[j]),
        star = ["donk", "ZywOo", "m0NESY", "sh1ro", "ropz", "KSCERATO", "NiKo", "XANTARES"].includes(nickname)
          ? 6
          : 0;
      const [aim, gameSense, clutch, utility, entry, consistency] = profiles[r].map((v, n) =>
        Math.min(99, base + v + (n === 3 ? 0 : star)),
      );
      return {
        id: id + "-" + nickname,
        name: nickname,
        nickname,
        role: roles[r],
        isCaptain: tag === "PARI" ? nickname === "Jame" : r === 4,
        aim,
        gameSense,
        clutch,
        utility,
        entry,
        consistency,
      };
    });
    return {
      id,
      name,
      tag,
      logo: ["MZ", "FR", "VT", "BB", "TS", "AU", "NV", "FL", "MZL", "FT", "G2", "NG", "1W", "NP", "PV", "LG"][
        i
      ],
      region,
      preferredMaps,
      players,
      vrs: { rank: i + 1, points, date: "2026-12-07" },
      coach: {
        id: id + "-coach",
        name: tag + " Staff",
        nickname: tag + " Staff",
        tacticalRating: base + 3,
        mapKnowledge: base + 2,
        motivationRating: base,
        preferredMaps,
      },
    };
  });
}

// Reuse matching rosters with the manager's edits. Preserve older lineups,
// including edited presets, under their original IDs for existing brackets.
export function seedField(teams, seeds) {
  const additions = [];
  const ids = seeds.map((seed) => {
    const same = teams.find(
      (t) =>
        t.name === seed.name &&
        t.players.length === 5 &&
        seed.players.every((p) => t.players.some((q) => q.nickname === p.nickname)),
    );
    if (same) return same.id;
    let id = seed.id;
    while (teams.some((t) => t.id === id)) id += "-new";
    const players = seed.players.map((p) => ({ ...p, id: p.id.replace(seed.id, id) }));
    additions.push({
      ...seed,
      id,
      players,
      captainId: players.find((p) => p.isCaptain).id,
      coach: { ...seed.coach, id: id + "-coach" },
    });
    return id;
  });
  return { ids, additions };
}
