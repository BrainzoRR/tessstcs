import { useId, useState, useMemo } from "react";
import { RADAR_ASSETS } from "../lib/radarData.js";
import { matchInsights } from "../lib/insights.js";
import { auditRound } from "../lib/audit.js";

export function MatchInsights({ results, ru }) {
  const [index, setIndex] = useState(0),
    [team, setTeam] = useState("teamA"),
    [side, setSide] = useState("all"),
    [mode, setMode] = useState("deaths"),
    [filter, setFilter] = useState(null),
    [floor, setFloor] = useState("upper");
  const map = results.maps[index],
    assets = RADAR_ASSETS[map.mapName];
  const level = assets.lower ? floor : "upper";
  const data = useMemo(() => matchInsights(map.rounds, team, side), [map, team, side]);
  const key = useId().replace(/:/g, "");
  const lang = ru ? 0 : 1;
  const modes = {
    deaths: ["Смерти", "Deaths", "#ff7354"],
    trades: ["Размены", "Trades", "#55e4f3"],
    utility: ["Гранаты", "Utility", "#ffd477"],
    control: ["Контроль", "Control", "#57efaf"],
  };
  const control = mode === "control";
  const person = data.people.find((p) => p.id === filter);
  const cells = [...data.cells].filter(([i]) => (i >= 144 && i < 288) === (level === "lower"));
  const high = Math.max(1, ...cells.map(([, n]) => n));
  const points = control
    ? []
    : data[mode].filter((p) => p.pos?.level === level && (!person || p.id === person.id));
  const metrics = [
    ["Смерти", "Deaths", "deaths"],
    ["Размены", "Trades", "trades"],
    ["Урон гранат", "Utility DMG", "damage"],
    ["Ослепления", "Blinds", "flashes"],
    ["Броски", "Throws", "throws"],
    ["Новые зоны", "New cells", "gain"],
  ];
  const stat = (k) => (person ? [person] : data.people).reduce((sum, p) => sum + p[k], 0);
  const descriptions = {
    deaths: ["Ярче там, где чаще погибали игроки.", "Brighter areas mark more deaths."],
    trades: [
      "Где убили соперника в течение 5 секунд после его фрага.",
      "Enemy deaths within 5 seconds of their kill.",
    ],
    utility: [
      "Взрывы, давшие ослепление или урон. Учитываются попадания огнём.",
      "Detonations that blinded or damaged opponents, including fire ticks.",
    ],
    control: [
      "Яркость показывает частоту контроля. Без наблюдения зона теряется за 8 секунд.",
      "Brightness shows control frequency. Unwatched cells expire after 8 seconds.",
    ],
  };
  if (!assets) return null;
  return (
    <details className="match-insights">
      <summary>
        {ru ? "Анализ карты" : "Map analysis"}{" "}
        <span>
          {map.mapName} · {map.rounds.length} {ru ? "раундов" : "rounds"}
        </span>
      </summary>
      <div className="insight-controls">
        <select
          aria-label={ru ? "Карта анализа" : "Analysis map"}
          value={index}
          onChange={(e) => {
            setIndex(+e.target.value);
            setFloor("upper");
            setFilter(null);
          }}
        >
          {results.maps.map((m, i) => (
            <option value={i} key={i}>
              {m.mapName}
            </option>
          ))}
        </select>
        {["teamA", "teamB"].map((k) => (
          <button
            key={k}
            aria-pressed={team === k}
            onClick={() => {
              setTeam(k);
              setFilter(null);
            }}
          >
            {results.record[k].tag ?? results.record[k].name}
          </button>
        ))}
        <select
          aria-label={ru ? "Сторона анализа" : "Analysis side"}
          value={side}
          onChange={(e) => {
            setSide(e.target.value);
            setFilter(null);
          }}
        >
          <option value="all">{ru ? "Обе стороны" : "Both sides"}</option>
          <option>CT</option>
          <option>T</option>
        </select>
        {assets.lower && (
          <select value={level} aria-label={ru ? "Этаж" : "Floor"} onChange={(e) => setFloor(e.target.value)}>
            <option value="upper">{ru ? "Верх" : "Upper"}</option>
            <option value="lower">{ru ? "Низ" : "Lower"}</option>
          </select>
        )}
      </div>
      <div className="insight-grid">
        <div>
          <svg viewBox="0 0 500 500" role="img" aria-label={modes[mode][lang]}>
            <defs>
              <radialGradient id={key}>
                <stop stopColor="#fff4ba" stopOpacity=".94" />
                <stop offset=".32" stopColor={modes[mode][2]} stopOpacity=".77" />
                <stop offset="1" stopColor={modes[mode][2]} stopOpacity="0" />
              </radialGradient>
            </defs>
            <image href={assets[level]} width="500" height="500" opacity=".77" />
            {control
              ? cells.map(([i, n]) => (
                  <rect
                    key={i}
                    x={((i % 12) * 500) / 12}
                    y={(Math.floor((i % 144) / 12) * 500) / 12}
                    width="41"
                    height="41"
                    rx="4"
                    fill="#57efaf"
                    opacity={0.88 * Math.sqrt(n / high)}
                  />
                ))
              : points.map(({ pos }, i) => (
                  <circle key={i} cx={500 * pos.x} cy={500 * pos.y} r="23" fill={"url(#" + key + ")"} />
                ))}
          </svg>
          <small>{descriptions[mode][lang]}</small>
        </div>
        <div>
          <div className="insight-controls">
            {Object.entries(modes).map(([m, label]) => (
              <button
                key={m}
                disabled={m === "control" && !data.available}
                aria-pressed={mode === m}
                onClick={() => {
                  setMode(m);
                  if (m === "control") setFilter(null);
                }}
              >
                {label[lang]}
              </button>
            ))}
          </div>
          <div className="insight-controls">
            {!control && (
              <select
                aria-label={ru ? "Фильтр игрока" : "Player filter"}
                value={filter ?? ""}
                onChange={(e) => setFilter(e.target.value || null)}
              >
                <option value="">{ru ? "Вся команда" : "Whole team"}</option>
                {data.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <small>
              {data.count} {ru ? "раундов" : "rounds"} · {control ? cells.length : points.length}{" "}
              {control ? (ru ? "зон" : "cells") : ru ? "отметок" : "marks"}
            </small>
          </div>
          <div className="insight-stats">
            {metrics.map((m) => (
              <div key={m[2]}>
                <small>{m[lang]}</small>
                <b>{m[2] === "gain" && !data.available ? "—" : stat(m[2])}</b>
              </div>
            ))}
          </div>
          <small>
            {ru
              ? "Новая зона засчитывается первому игроку команды, вошедшему в ячейку за раунд. Статистика включает оба этажа."
              : "First team entry into a cell per round earns credit. Stats cover both floors."}
          </small>
        </div>
      </div>
    </details>
  );
}

const issues = {
  actor: ["Неверный участник", "Invalid actor"],
  position: ["Несовпадение позиции", "Position mismatch"],
  blast: ["Зона поражения", "Blast radius"],
  ray: ["Линия убийства", "Invalid kill ray"],
  shot: ["Линия выстрела", "Invalid shot ray"],
  wall: ["Препятствие", "Obstacle"],
  route: ["Разрыв маршрута", "Route gap"],
  detour: ["Длинный обход", "Long detour"],
  idle: ["Долгое ожидание", "Long wait"],
};
export function RoundAudit({ round, ru, jump }) {
  const rows = useMemo(() => auditRound(round), [round]);
  if (round.classic || !round.orders) return null;
  const n = rows.filter((r) => !r.warning).length;
  return (
    <details className="round-audit">
      <summary>
        {ru ? "Проверка раунда" : "Round audit"} · {n} {ru ? "ошибок" : "errors"} · {rows.length - n}{" "}
        {ru ? "для просмотра" : "to inspect"}
      </summary>
      <small>
        {ru
          ? "Проверяются линии огня, препятствия и маршруты. Долгое удержание позиции может быть намеренным."
          : "Checks sightlines, obstacles and paths. Long holds may be intentional."}
      </small>
      <div className="insight-controls">
        {rows.map((r, i) => (
          <button onClick={() => jump(Math.max(0, r.at - 0.5))} key={i}>
            {r.at.toFixed(1)}s ·{" "}
            {
              Object.values(round.playerRoundStats)
                .flat()
                .find((p) => p.id === r.id)?.nickname
            }{" "}
            · {issues[r.kind][ru ? 0 : 1]}
          </button>
        ))}
      </div>
    </details>
  );
}
