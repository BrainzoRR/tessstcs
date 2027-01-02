import { createMatchFromSetup, startMatch, stepMatch, simulateEntireMatch } from "../lib/simulation.js";
import { withClassicTerrain } from "../lib/terrain.js";
import { ENGINE } from "../lib/preparation.js";
import { fingerprint, labRow, measure } from "../lib/review.js";
self.onmessage = async ({ data }) => {
  try {
    if (data.instant) {
      const { results } = simulateEntireMatch(data.instant);
      self.postMessage({ results });
      return;
    }
    if (data.results) {
      const { teamA, teamB, settings, version } = data.results.record;
      if (version === "4.0.0" || version === "5.0.0") {
        const old =
          version === "4.0.0"
            ? await import("../lib/v4/simulation.js")
            : { simulateEntireMatch, startMatch, createMatchFromSetup };
        const replay = withClassicTerrain(
          () =>
            old.simulateEntireMatch(old.startMatch(old.createMatchFromSetup(teamA, teamB, settings))).results,
        );
        if (fingerprint(replay) !== fingerprint(data.results)) throw Error("mismatch");
        for (const map of replay.maps) for (const round of map.rounds) round.classic = true;
        self.postMessage({ maps: replay.maps.map(({ mapName, rounds }) => ({ mapName, rounds })) });
        return;
      }
      if (version !== ENGINE && version !== "17.0.0" && version !== "16.0.0" && version !== "15.0.0" && version !== "14.0.0" && version !== "13.0.0" && version !== "12.0.0" && version !== "11.0.0" && version !== "10.0.0" && version !== "9.0.0" && version !== "8.0.0" && version !== "7.0.0" && version !== "6.0.0") throw Error("version");
      const setup = createMatchFromSetup(teamA, teamB, settings);
      setup.record.version = version;
      const result = simulateEntireMatch(startMatch(setup)).results;
      if (fingerprint(result) !== fingerprint(data.results)) throw Error("mismatch");
      self.postMessage({ maps: result.maps.map(({ mapName, rounds }) => ({ mapName, rounds })) });
      return;
    }
    const { teamA, teamB, map, n } = data;
    const row = labRow();
    for (let id = 0; row.n < n; id++) {
      let m = startMatch(
        createMatchFromSetup(teamA, teamB, { singleMap: map, format: "BO1", seed: "lab4-" + map + "-" + id }),
      );
      while (m.status === "live" && row.n < n) {
        m = stepMatch(m);
        measure(row, m.maps[0].rounds.at(-1));
        if (m.status !== "live") {
          const score = Object.values(m.maps[0].score).sort((a, b) => b - a);
          row.scores[score.join("–")] = (row.scores[score.join("–")] ?? 0) + 1;
          if (score[0] > 13) row.ot++;
        }
        if (row.n % 10 === 0 || row.n === n) self.postMessage({ row });
      }
    }
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
