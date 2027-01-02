import { previewTeam, mapEstimate } from "../lib/matchup.js";

const mapName = (map) => (map === "Dust" ? "Dust II" : map);

export function MatchCard({ match, round, ru, sides, tacticName }) {
  const keys = ["teamA", "teamB"];
  const previews = keys.map((k) =>
    previewTeam(match[k], round.mapName, match[k].report ?? match.record?.settings?.reports?.[k]),
  );
  const chance = mapEstimate(...previews);
  const known = previews.some((p) => p.results.length);
  const label = (a, b) => (ru ? a : b);
  return (
    <div className="cast-intro match-card">
      <div className="mc-heading">
        <b>{match.tournament.name}</b> {match.tournament.stage} <span>{match.format}</span>
      </div>
      <div className="mc-grid">
        {keys.map((k, i) => {
          const { players, record, results, star } = previews[i],
            plan = round.plans?.[k];
          return (
            <section key={k} data-side={sides[k]}>
              <div className="mc-title">
                <strong>{match[k].name}</strong>
                <b>{sides[k]}</b>
              </div>
              <div className="mc-stat">
                {mapName(round.mapName)}
                <b>
                  {record
                    ? Math.round((record.wins / record.played) * 100) +
                      "% · " +
                      record.wins +
                      "/" +
                      record.played
                    : label("Нет игр", "No games")}
                </b>
              </div>
              {players.map((p, j) => (
                <div
                  className="mc-player"
                  data-star={p === star}
                  key={p.id}
                  style={{ animationDelay: j * 90 + "ms" }}
                >
                  <i>{j + 1 + i * 5}</i>
                  <strong>{p.nickname}</strong>
                  <small>{p.role}</small>
                  <b>{p.rating == null ? "AIM " + p.aim : p.rating.toFixed(2) + " RTG"}</b>
                </div>
              ))}
              <div className="mc-recent">
                {results.length
                  ? results.map((r, j) => (
                      <div key={j} data-win={r.won}>
                        <small>{r.tag}</small>
                        <b>
                          {r.won ? "W" : "L"} {r.score}
                        </b>
                      </div>
                    ))
                  : label("Ещё нет результатов", "No results yet")}
              </div>
              {plan && (
                <div className="mc-coach">
                  {plan.coach} · {tacticName(plan.base, ru)} {plan.share}%<br />
                  {plan.captain} · {tacticName(plan.field, ru)} {100 - plan.share}%
                </div>
              )}
            </section>
          );
        })}
        <div className="mc-center">
          <small>{label("На карте", "Map")}</small>
          <strong>{mapName(round.mapName)}</strong>
          <div className="mc-odds">
            {keys.map((k, i) => (
              <b key={k} data-side={sides[k]}>
                {i ? 100 - chance : chance}%
              </b>
            ))}
          </div>
          <div className="mc-meter">
            {keys.map((k, i) => (
              <i key={k} data-side={sides[k]} style={{ width: (i ? 100 - chance : chance) + "%" }} />
            ))}
          </div>
          <small>
            {known
              ? label("Прогноз по форме и составу", "Form & lineup estimate")
              : label("Прогноз по составу", "Lineup estimate")}
          </small>
          <div className="mc-versus">{label("Ключевая дуэль", "Key matchup")}</div>
          {keys.map((k, i) => (
            <div key={k} className="mc-ace" data-side={sides[k]}>
              <b>{previews[i].star.nickname}</b>
              <small>
                AIM {previews[i].star.aim} · CLUTCH {previews[i].star.clutch}
              </small>
            </div>
          ))}
        </div>
      </div>
      <div className="cast-picks">
        {match.veto.steps.map((p, i) => (
          <div
            key={p.id}
            data-current={p.map === round.mapName}
            data-ban={p.action === "ban"}
            style={{ animationDelay: 420 + i * 115 + "ms" }}
          >
            <small>
              {p.teamTag} {p.action}
            </small>
            <b>{mapName(p.map)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
