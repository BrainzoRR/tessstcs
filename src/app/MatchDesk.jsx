import { useState, useMemo } from "react";
import { MAP_ZONES } from "../lib/contacts.js";
import { archetype, styles, calls, maps, traits, combineCalls } from "../lib/playbook.js";
import { RADAR_ASSETS } from "../lib/radarData.js";

const labels = {
  auto: "Авто",
  default: "Медленный дефолт",
  fast: "Быстрый выход",
  mid: "Контроль мида",
  split: "Сплит",
  fake: "Фейк",
  double: "Двойной фейк",
  retake: "От ретейка",
  press: "Агрессивная защита",
  patient: "Осторожный",
  balanced: "Сбалансированный",
  bold: "Агрессивный",
};
export const title = (key, ru) => (ru ? labels[key] : key[0].toUpperCase() + key.slice(1));
const field = "rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text min-w-0 w-full";
export function PlayerStyle({ player, onChange, ru }) {
  const automatic = player.reaction == null;
  return (
    <div className="mt-4 grid grid-cols-2 gap-4 border-t border-border pt-3">
      <label className="grid gap-1 text-sm text-muted">
        {ru ? "Стиль игры" : "Play style"}
        <select
          className={field}
          value={player.style ?? "auto"}
          onChange={(e) => onChange({ ...player, style: e.target.value })}
        >
          {styles.map((s) => (
            <option key={s} value={s}>
              {title(s, ru)}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-1 text-sm text-muted">
        <div className="flex items-center justify-between gap-1">
          <label htmlFor={"reaction-" + player.id}>
            {ru ? "Реакция" : "Reaction"} · {traits(player).reaction}
          </label>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={automatic}
              onChange={() => onChange({ ...player, reaction: automatic ? traits(player).reaction : null })}
            />
            {title("auto", ru)}
          </label>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          id={"reaction-" + player.id}
          disabled={automatic}
          className="w-full accent-emerald-400 disabled:opacity-40"
          value={traits(player).reaction}
          onChange={(e) => onChange({ ...player, reaction: +e.target.value })}
        />
      </div>
      <small className="col-span-2 text-muted">
        <b>{archetype(player)} · </b>
        {ru
          ? "Авто выбирает стиль по роли, реакцию по Aim и Game Sense. Стиль влияет на риск, без прибавки к OVR."
          : "Auto uses role for style and Aim and Game Sense for reaction. Style changes risk without increasing OVR."}
      </small>
    </div>
  );
}

export function TacticalDesk({ team, update, ru }) {
  const [map, setMap] = useState("all");
  const captain =
    team.players.find((p) => p.isCaptain) ?? team.players.find((p) => p.role === "IGL") ?? team.players[0];
  if (!captain) return null;
  const state = { players: team.players, team, side: "T" };
  const selected = map === "all" ? "Mirage" : map;
  const mix = combineCalls(state, selected),
    pause = combineCalls(state, selected, true);
  function edit(person, s, coach) {
    const playbook = { ...person.playbook, [map]: s };
    if (s === "auto") delete playbook[map];
    update((t) =>
      coach
        ? { ...t, coach: { ...t.coach, playbook } }
        : { ...t, players: t.players.map((p) => (p.id === person.id ? { ...p, playbook } : p)) },
    );
  }
  return (
    <div className="desk-book">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>{ru ? "Тактическая книга" : "Playbook"}</strong>
        <select
          className={field + " !w-auto"}
          value={map}
          aria-label={ru ? "Тактики по картам" : "Map playbooks"}
          onChange={(e) => setMap(e.target.value)}
        >
          <option value="all">{ru ? "Базовый план" : "Default plan"}</option>
          {maps.map((m) => (
            <option key={m} value={m}>
              {m}
              {team.coach.playbook?.[m] || captain.playbook?.[m] ? " •" : ""}
            </option>
          ))}
        </select>
      </div>
      {map !== "all" && (
        <section className="grid gap-2">
          <small>
            {ru
              ? "Стартовые позиции · Т выходит на подход к точке, CT держит позицию. Авто отдаёт выбор тренеру."
              : "Starting positions · T stages on the approach, CT holds the angle. Auto delegates to coach."}
          </small>
          {team.players.map((p) => (
            <div key={p.id} className="grid grid-cols-3 items-center gap-2">
              <b className="truncate">{p.nickname}</b>
              {["T", "CT"].map((side) => (
                <select
                  key={side}
                  aria-label={p.nickname + " " + map + " " + side}
                  className={field}
                  value={p.positions?.[map]?.[side] ?? ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    update((t) => ({
                      ...t,
                      players: t.players.map((q) =>
                        q.id !== p.id
                          ? q
                          : {
                              ...q,
                              positions: { ...q.positions, [map]: { ...q.positions?.[map], [side]: value } },
                            },
                      ),
                    }));
                  }}
                >
                  <option value="">
                    {side} · {title("auto", ru)}
                  </option>
                  {Object.entries(MAP_ZONES[map]).map(([lane, zones]) => (
                    <optgroup key={lane} label={lane}>
                      {[lane, ...zones].map((z) => (
                        <option key={z} value={z === lane ? lane : lane + "/" + z}>
                          {side} · {z === lane ? lane : lane + " / " + z}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              ))}
            </div>
          ))}
        </section>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[team.coach, captain].map((p, i) => (
          <label key={i} className="grid gap-2 text-sm">
            <span>
              {i ? (ru ? "Капитан" : "Captain") : ru ? "Тренер" : "Coach"} · <b>{p.nickname}</b>
            </span>
            <select
              className={field}
              value={p.playbook?.[map] ?? "auto"}
              onChange={(e) => edit(p, e.target.value, i === 0)}
            >
              {calls.map((k) => (
                <option key={k} value={k}>
                  {k === "auto" && map !== "all" ? (ru ? "Как в базе" : "Inherit default") : title(k, ru)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="flex justify-between gap-2 text-xs">
        <b>
          {mix.share}% · {title(mix.base, ru)}
        </b>
        <span>{selected}</span>
        <b>
          {title(mix.field, ru)} · {100 - mix.share}%
        </b>
      </div>
      <div className="desk-mix">
        <i style={{ width: mix.share + "%" }} />
      </div>
      <small>
        {ru
          ? "Настройка карты важнее базового плана. При тайм-ауте вес тренера вырастет до " +
            pause.share +
            "%. Капитан забирает свои тактики при смене состава."
          : "Map overrides take priority. Coach weight rises to " +
            pause.share +
            "% on timeout. Calls follow the captain."}
      </small>
    </div>
  );
}
export function FlowLine({ points, side }) {
  if (points.length < 2) return null;
  const path = points
    .map((p, i) => [(100 * i) / (points.length - 1), 22 - 0.2 * p.teamA].join(","))
    .join(" ");
  return (
    <svg
      className="cast-flow"
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      data-side={side}
      aria-label="Win probability"
    >
      <path d="M0 12H100" stroke="#7993a5" strokeDasharray="2 3" fill="none" />
      <polygon points={"0,24 " + path + " 100,24"} fill="var(--tone)" opacity=".15" />
      <polyline points={path} fill="none" stroke="var(--tone)" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}

export function MovementChart({ entries, mapFilter, ru }) {
  const data = useMemo(
    () =>
      entries.flatMap((e) =>
        (e.data?.maps ?? [])
          .filter((m) => m?.rounds?.some((r) => r.paths) && (mapFilter === "all" || mapFilter === m.mapName))
          .map((m) => ({ map: m, date: e.matchDate, teams: e.teams })),
      ),
    [entries, mapFilter],
  );
  const [game, setGame] = useState(0),
    [round, setRound] = useState(0),
    [who, setWho] = useState("");
  const selected = data[game] ?? data[0],
    r = selected?.map.rounds[round] ?? selected?.map.rounds[0];
  const assets = RADAR_ASSETS[selected?.map.mapName];
  if (!r?.paths || !assets)
    return (
      <p className="text-sm text-muted">
        {ru ? "Маршруты доступны в новых матчах." : "Routes are available in new matches."}
      </p>
    );
  const players = Object.values(r.playerRoundStats).flat();
  const row = players.find((p) => p.id === who) ?? players[0];
  const path = r.paths[row.id] ?? [];
  const color = r.sides[row.teamKey] === "CT" ? "#77ddff" : "#ffc169";
  return (
    <section className="desk-book">
      <div className="flex flex-wrap gap-3">
        <select
          className={field + " flex-1 !min-w-40"}
          aria-label="Match"
          value={data.indexOf(selected)}
          onChange={(e) => {
            setGame(+e.target.value);
            setRound(0);
            setWho("");
          }}
        >
          {data.map((d, i) => (
            <option key={i} value={i}>
              {d.date} · {d.teams} · {d.map.mapName}
            </option>
          ))}
        </select>
        <select
          className={field + " !w-auto"}
          aria-label="Round"
          value={selected.map.rounds.indexOf(r)}
          onChange={(e) => setRound(+e.target.value)}
        >
          {selected.map.rounds.map((a, i) => (
            <option key={i} value={i}>
              {a.displayRound ?? "R" + (i + 1)}
            </option>
          ))}
        </select>
        <select
          className={field + " !w-auto"}
          aria-label="Player"
          value={row.id}
          onChange={(e) => setWho(e.target.value)}
        >
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nickname} · {r.sides[p.teamKey]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap justify-center gap-4">
        {Object.entries(assets).map(([level, src]) => (
          <svg key={level} className="w-full max-w-[500px] bg-[#0a1422]" viewBox="0 0 500 500">
            <image href={src} width="500" height="500" />
            {path.map((x, i) => {
              if (i % 2 || (level === "lower") !== (path[i + 1] >= 256 && path[i + 1] < 512)) return null;
              const y = path[i + 1] % 256;
              const last = i === path.length - 2;
              return (
                <circle
                  key={i}
                  cx={x * 2}
                  cy={y * 2}
                  r={last || i === 0 ? 6 : 4}
                  fill={i === 0 ? "#0a1422" : color}
                  fillOpacity={0.45 + (0.55 * (i + 2)) / path.length}
                  stroke={last ? "white" : color}
                  strokeWidth={last || i === 0 ? 2 : 1}
                >
                  <title>{(i / 2) * 5}s</title>
                </circle>
              );
            })}
            <text x="12" y="24" fill="#ddd" fontSize="13">
              {level.toUpperCase()}
            </text>
          </svg>
        ))}
      </div>
      <small>
        {ru
          ? "Позиции каждые 5 секунд. Пустой круг — старт, белая обводка — последний замер. Наведите на точку, чтобы увидеть время."
          : "Positions every 5 seconds. An open circle marks the start and a white border marks the last sample. Hover for time."}
      </small>
    </section>
  );
}
