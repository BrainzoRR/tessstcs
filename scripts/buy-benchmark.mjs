import profiles from "../src/lib/buyProfiles.json" with { type: "json" };
import { MAP_POOL, RESERVE_MAPS, ROLES, createMatchFromSetup, simulateRound } from "../src/lib/simulation.js";
// Matched synthetic rounds, same map, team inputs and seed on both engines.
const n = Number(process.argv[2] ?? 5);
if (!Number.isInteger(n) || n < 1) throw Error("Expected positive rounds per matchup");
const seed = "economy-16";
function team(id) {
  return {
    id,
    name: id,
    tag: id,
    region: "EU",
    preferredMaps: [...MAP_POOL],
    coach: {
      id: `${id}-coach`,
      nickname: "Coach",
      tacticalRating: 80,
      motivationRating: 80,
      mapKnowledge: 80,
      preferredMaps: [...MAP_POOL],
    },
    players: ROLES.map((role, index) => ({
      id: `${id}-${index}`,
      nickname: `${id}${index}`,
      role,
      isCaptain: index === 4,
      aim: 80,
      gameSense: 80,
      utility: 85,
      entry: 80,
      clutch: 80,
      consistency: 80,
    })),
  };
}
const a = team("AAA");
const b = team("BBB");
const base = createMatchFromSetup(a, b, { seed: `${seed}-inputs`, format: "BO1", matchDate: "2026-01-01" });
const inputs = [base.maps[0].teamAState, base.maps[0].teamBState];
const money = { pistol: 800, eco: 1200, force: 2600, full: 10000 };
const events = {};
const maps = process.argv.slice(3);
const median = (values) => {
  const v = values.filter((x) => x != null).sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)] : null;
};
const buys = ["pistol-pistol", "eco-full", "force-full", "full-eco", "full-force", "full-full"];
const metrics = (rounds) => ({
  first: median(rounds.map((r) => r.first)),
  plant: median(rounds.map((r) => r.plant)),
  rate: rounds.filter((r) => r.plant).length / n,
  ct: rounds.filter((r) => r.ct).length / n,
});
for (const map of maps.length ? maps : [...MAP_POOL, ...RESERVE_MAPS]) {
  for (const buy of buys) {
    const [t, ct] = buy.split("-");
    const roundType = {};
    for (const [j, state] of inputs.entries()) {
      const type = state.side === "T" ? t : ct;
      roundType[j ? "teamB" : "teamA"] = type;
      for (const player of state.players) player.money = money[type];
    }
    const row = { map, buy, n, reference: profiles[map][buy] };
    for (const version of ["15.0.0", undefined]) {
      const rounds = [];
      for (let i = 0; i < n; i++) {
        const num = t === "pistol" ? 1 : 2;
        const { summary: s } = simulateRound(
          ...inputs,
          map,
          { score: { teamA: 0, teamB: 0 } },
          {
            version,
            seed: [seed, map, buy, i].join("/"),
            roundType,
            roundNumber: num,
            isOvertime: false,
            displayRound: "R" + num,
            halfLabel: "1H",
            timeoutCalled: null,
            matchFormat: "BO1",
          },
        );
        if (!version) {
          for (const e of [...s.actions, ...s.timeline]) {
            const k = e.cause ?? e.kind;
            if (
              [
                "kitDrop",
                "kitPickup",
                "handoff",
                "stash",
                "retrieve",
                "recoverC4",
                "holdFire",
                "he",
                "molotov",
                "incendiary",
                "c4",
              ].includes(k)
            )
              events[k] = (events[k] ?? 0) + 1;
          }
        }
        rounds.push({
          first: s.timeline.find((e) => e.kind === "kill")?.elapsed,
          plant: s.plantedAt,
          ct: s.winnerSide === "CT",
        });
      }
      row[version ? "before" : "after"] = metrics(rounds);
    }
    console.log(JSON.stringify(row));
  }
}
console.error(events);
