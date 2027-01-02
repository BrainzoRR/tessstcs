import matches from "../lib/tournament/matches.json";
import {KillInspector,DemoComparison} from "./Inspection";
import {highlights,studio,reelMs,clipMs,clipTime} from "../lib/studio.js";
import {playCrowd} from "../lib/arena.js";
import { MatchInsights, RoundAudit } from "./MatchInsights";
import { DecisionReview } from "./DecisionReview";
import { useEffect, useMemo, useRef, useState } from "react";
import { Observer } from "./Observer";
import { prepareSeries, ENGINE } from "../lib/preparation.js";
import { tournament, tournamentSource } from "../lib/proSamples.js";
import { demos, library, trace, tournamentThrows } from "../lib/lineups.js";
import { RADAR_ASSETS } from "../lib/radarData.js";
import { buildMovement } from "../lib/movement.js";
import { bestRound, performance as metrics, labValues, reference } from "../lib/review.js";
const frame = { width: 500, height: 500 },
  view = { left: 0, top: 0, width: 1, height: 1 };
const worker = () => new Worker(new URL("./analysis.worker.js", import.meta.url), { type: "module" });
const percent = (n, d) => (d ? Math.round((100 * n) / d) + "%" : "—");
const mapList = Object.keys(reference);
const mapSelect = (value, set) => (
  <select aria-label="Map" value={value} onChange={(e) => set(e.target.value)}>
    {mapList.map((m) => (
      <option key={m}>{m}</option>
    ))}
  </select>
);
export function Preparation({ a, b, entries, setup, ru }) {
  const result = useMemo(
    () => a && b && prepareSeries(a, b, entries, setup.matchDate || undefined),
    [a, b, entries, setup.matchDate],
  );
  const [map, setMap] = useState("Mirage");
  if (!result) return null;
  const chosen = (setup.format === "BO1" && setup.singleMap) || map;
  return (
    <section className="review">
      <header>
        <b>{ru ? "Подготовка тренеров" : "Coach preparation"}</b>
        {setup.format === "BO1" && setup.singleMap ? <b>{chosen}</b> : mapSelect(map, setMap)}
      </header>
      <div className="grid gap-3 md:grid-cols-2">
        {[a, b].map((team, i) => {
          const r = result[i ? "teamB" : "teamA"],
            m = r.maps[chosen];
          return (
            <article key={i}>
              <strong>
                {team.tag} · {team.coach.nickname}
              </strong>
              <p>
                {ru ? "Общий состав в последних сериях" : "Roster overlap"} ·{" "}
                {percent(r.together, 5 * r.series)} ({r.series})
              </p>
              {m ? (
                <>
                  <p>
                    {ru ? "Соперник за T" : "Rival on T"} · {m.T} {ru ? "раундов" : "rounds"}
                  </p>
                  <p>
                    {ru ? "Установки на A без эко" : "A plants excl. eco"} · {percent(m.A, m.A + m.B)} &nbsp;
                    / &nbsp; MID · {percent(m.mid, m.T)}
                  </p>
                  <p>
                    {ru ? "Форс после пистолетки" : "Force after pistol loss"} · {percent(m.force, m.lost)}{" "}
                    &nbsp; / &nbsp; ECO B · {percent(m.ecoB, m.eco)}
                  </p>
                  <b>
                    {Math.abs(m.A - m.B) / (m.A + m.B) >= 0.23 && m.A + m.B >= 5
                      ? (ru ? "Проверить усиление " : "Watch ") + (m.A > m.B ? "A" : "B")
                      : ru
                        ? "Базовая расстановка"
                        : "Standard setup"}
                  </b>
                </>
              ) : (
                <p>{ru ? "Нет игр соперника на этой карте" : "No rival data for this map"}</p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
export function ContextStats({ entries, map, ru }) {
  const rows = useMemo(() => metrics(entries, map), [entries, map]);
  return (
    <section className="review">
      <strong>{ru ? "Рейтинг 3.0 · Влияние" : "Rating 3.0 · Impact"}</strong>
      <small>
        {ru
          ? "Swing показывает вклад игрока в изменение шансов на победу в процентных пунктах за раунд. Модель учитывает урон, закуп, размены, флешки и бомбу."
          : "Swing estimates the change in win probability per round in percentage points, including damage, equipment, trades, flashes and bomb events."}
      </small>
      <div className="overflow-auto">
        <table>
          <thead>
            <tr>
              {["Player", "R", "Rating", "Impact", "Swing", "K", "Adj. K", "Surv.", "Open", "Clutch"].map(
                (x) => (
                  <th key={x}>{x}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td>{p.n}</td>
                <td>{p.rating?.toFixed(2) ?? "—"}</td>
                <td>{p.impact.toFixed(2)}</td>
                <td>{((p.swing * 100) / p.n).toFixed(1)}</td>
                <td>{p.k}</td>
                <td>{p.adjusted.toFixed(1)}</td>
                <td>{percent(p.live, p.n)}</td>
                <td>{percent(p.opens, p.tries)}</td>
                <td>
                  {p.wins}/{p.clutches}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function Lab({ teams, ru }) {
  const [map, choose] = useState("Mirage"),
    [grenade, setGrenade] = useState("flash"),
    [index, select] = useState(0),
    [n, setN] = useState(100),
    [row, setRow] = useState(null),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(false);
  const [first, setFirst] = useState(0),
    [second, setSecond] = useState(1);
  const work = useRef(null);
  useEffect(() => () => work.current?.terminate(), []);
  const [archive, setArchive] = useState(false);
  const old = library(map).filter((a) => a.grenade === grenade);
  const recorded = archive && old.length > 0;
  const lines = recorded ? old : tournamentThrows(map).filter((a) => a.grenade === grenade);
  const l = lines[index] ?? lines[0],
    source = l?.source ?? demos[map]?.source;
  const matchInfo = !recorded && l ? matches[l.match] : null;
  function stop() {
    work.current?.terminate();
    setBusy(false);
  }
  function run() {
    if (busy) {
      stop();
      return;
    }
    setRow(null);
    fail(false);
    setBusy(true);
    const w = (work.current = worker());
    w.onerror = () => {
      fail(true);
      stop();
    };
    w.onmessage = ({ data }) => {
      if (data.error) {
        fail(true);
        stop();
        return;
      }
      setRow(data.row);
      if (data.row.n >= n) stop();
    };
    w.postMessage({ teamA: teams[first], teamB: teams[second], n, map });
  }
  const labels = ru
    ? [
        "CT, %",
        "Первый фраг, с",
        "Установка, с",
        "Установки, %",
        "Смоки / раунд",
        "Огонь / раунд",
        "Флешки / раунд",
        "Демо / раунд",
        "HS, %",
        "Размены, %",
        "Дистанция, ед.",
        "Клатчи",
        "Эйсы",
        "Овертаймы",
      ]
    : [
        "CT %",
        "First kill, s",
        "Plant, s",
        "Plants %",
        "Smoke / round",
        "Fire / round",
        "Flash / round",
        "Pro / round",
        "HS %",
        "Trades %",
        "Distance, u",
        "Clutches",
        "Aces",
        "Overtimes",
      ];
  return (
    <section className="review">
      <header>
        <b>{ru ? "Лаборатория · раскидки" : "Lab · lineups"}</b>
        <fieldset disabled={busy}>
          {mapSelect(map, (v) => {
            choose(v);
            select(0);
            setRow(null);
          })}
        </fieldset>
        {["flash", "smoke", "molotov", "he"].map((g) => (
          <button
            key={g}
            aria-pressed={grenade === g}
            onClick={() => {
              setGrenade(g);
              select(0);
            }}
          >
            {g.toUpperCase()}
          </button>
        ))}
      </header>
      <header>
        <button aria-pressed={!recorded} onClick={() => {setArchive(false); select(0);}}>
          {ru ? "Турниры 2026" : "2026 events"}
        </button>
        {old.length > 0 && <button aria-pressed={recorded} onClick={() => {setArchive(true); select(0);}}>
          {ru ? "Траектории из демо" : "Demo paths"}
        </button>}
        {!recorded && <span>{tournament[map].maps} {ru ? "карт" : "maps"} · {tournament[map].rounds} {ru ? "раундов" : "rounds"}</span>}
      </header>
      {l ? (
        <div className="grid items-center gap-4 md:grid-cols-2">
          <svg viewBox="0 0 500 500" className="w-full bg-[#091421]">
            <image width="500" height="500" href={RADAR_ASSETS[map][l.start.level]} />
            <polyline
              fill="none"
              stroke="#7eeaff"
              strokeWidth="3"
              strokeDasharray="5 3"
              points={(recorded ? trace(map, { lineup: l.index, origin: l.start, pos: l.end }) : [l.start, l.end])
                .map((p) => [p.x * 500, p.y * 500].join(","))
                .join(" ")}
            />
            <circle cx={l.start.x * 500} cy={l.start.y * 500} r="6" fill="white" />
            <circle
              cx={l.end.x * 500}
              cy={l.end.y * 500}
              r="11"
              stroke="#ffcd52"
              strokeWidth="3"
              fill="#ffcd5244"
            />
          </svg>
          <article>
            <b>
              {!recorded ? (matchInfo?.slice(0,2).join(" vs ").replaceAll("-", " ").toUpperCase() || "HLTV") : source
                .split("/")
                .at(-1)
                .replace(/-m\d-.*/, "").replace("-vs-"," vs ").replaceAll("-"," ")
                .toUpperCase()}
            </b>
            {!recorded && <p>{matchInfo?.[2]} · HLTV #{l.match}</p>}
            <p>
              {l.ct ? "CT" : "T"} · {ru?(l.start.level==="lower"?"нижний":"верхний"):l.start.level} · {ru ? "Раунд" : "Round"} {l.round} · {l.time}s
            </p>
            <p>
              {recorded ? <>{l.flight}s · tick {l.tick}</> :
                <>{ru ? "Похожих бросков" : "Similar throws"} · {l.count}</>}
            </p>
            <input
              aria-label={ru ? "Номер броска" : "Throw number"}
              type="range"
              min="0"
              max={lines.length - 1}
              value={index}
              onChange={(e) => select(+e.target.value)}
            />
            <header>
              <button onClick={() => select((index + lines.length - 1) % lines.length)}>←</button>
              <b>
                {index + 1} / {lines.length}
              </b>
              <button onClick={() => select((index + 1) % lines.length)}>→</button>
            </header>
            {!recorded && <p>{ru ? "Пунктир соединяет место броска и точку срабатывания. В матче движок рассчитывает полёт и отскоки." : "The dashed line connects release and detonation. The simulation computes flight and bounces."}</p>}
            <a
              href={!recorded ? tournamentSource : "https://huggingface.co/datasets/skkwowee/chimera-cs2/blob/94405b3cb7107293555141bce9b02a3f7b988809/" + source}
              target="_blank"
              rel="noreferrer"
            >
              {!recorded ? (ru ? "Источник данных" : "Data source") : (ru ? "Источник демо" : "Demo source")}
            </a>
          </article>
        </div>
      ) : (
        <p>{ru ? "Для этой карты используются расчётные броски." : "Modelled throws only on this map."}</p>
      )}
      <strong>{ru ? "Проверка баланса" : "Balance test"}</strong>
      <small>
        {ru
          ? "Локальные BO1. Результаты не записываются в историю. Для сравнения — сводка шести мейджоров."
          : "Local BO1s, excluded from history. Reference from six Majors."}
      </small>
      <header>
        {[first, second].map((v, i) => (
          <select
            key={i}
            disabled={busy}
            value={v}
            onChange={(e) => {
              (i ? setSecond : setFirst)(+e.target.value);
              setRow(null);
            }}
          >
            {teams.map((t, j) => (
              <option key={j} value={j}>
                {t.tag}
              </option>
            ))}
          </select>
        ))}
        <select
          value={n}
          disabled={busy}
          onChange={(e) => {
            setN(+e.target.value);
            setRow(null);
          }}
        >
          {[20, 100, 1000, 10000].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button onClick={run} disabled={first === second || !teams[first] || !teams[second]}>
          {busy ? (ru ? "Стоп" : "Stop") : ru ? "Запустить тест" : "Run test"}
        </button>
        <b>
          {row?.n ?? 0} / {n}
        </b>
      </header>
      {error && <p>{ru ? "Ошибка расчёта" : "Calculation failed"}</p>}
      {row && (
        <>
          <table>
            <thead>
              <tr>
                <th>{map}</th>
                <th>SIM</th>
                <th>MAJOR</th>
              </tr>
            </thead>
            <tbody>
              {labValues(row).map((v, i) => (
                <tr key={i}>
                  <td>{labels[i]}</td>
                  <td>{v?.toFixed(1) ?? "—"}</td>
                  <td>{reference[map][i] ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {[row.zones, row.scores].map((obj, i) => (
            <small key={i}>
              {Object.entries(obj)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => k + " × " + v)
                .join(" · ")}
            </small>
          ))}
        </>
      )}
    </section>
  );
}
export function Film({ round, ru, clock, vision, xray=false, focus }) {
  const movement = useMemo(() => buildMovement(round), [round]);
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {Object.entries(RADAR_ASSETS[round.mapName]).filter(([level])=>!focus||focus.victimPositionSeed.level===level).map(([level, src]) => (
        <div key={level} className="relative aspect-square w-full max-w-[500px] flex-1 bg-[#08121e] overflow-hidden">
        <div className="absolute inset-0" style={focus?clipZoom(focus):undefined}>
          <img src={src} alt={level} className="absolute inset-0 w-full" />
          <Observer motion={{ round, movement, clock, vision, xray }} frame={frame} view={view} level={level} />
        </div>
        </div>
      ))}
    </div>
  );
}
function Playback({ maps, ru }) {
  const [vision,setVision]=useState("");
  const [xray,setXray]=useState(false);
  const [map, setMap] = useState(0),
    [round, setRound] = useState(0),
    [play, setPlay] = useState(true),
    [montage,setMontage]=useState(false),
    [speed, rate] = useState(4),
    [at, setAt] = useState(0);
  const clock = useRef(0),
    list = maps[map].rounds,
    r = list[round];
  function seek(t) {
    clock.current = t;
    setAt(t);
  }
  function jump(i,j,highlights=false){
    setMontage(highlights);
    const item=maps[i].rounds[j];
    seek(highlights?Math.max(0,(item.timeline.findLast(e=>e.kind==="kill")?.elapsed??item.endedAt)-10):0);
    setMap(i);
    setRound(j);
  }
  useEffect(() => {
    if (!play) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const t = clock.current + ((now - last) * speed) / 1000;
      last = now;
      if (t >= r.endedAt + 1.5) {
        if(montage){
          if(map+1<maps.length)jump(map+1,bestRound(maps[map+1].rounds),true);
          else {setPlay(false);setMontage(false)}
        }else if (round + 1 < list.length) jump(map, round + 1);
        else if (map + 1 < maps.length) jump(map + 1, 0);
        else {
          seek(r.endedAt);
          setPlay(false);
        }
      } else seek(t);
    }, 60);
    return () => clearInterval(timer);
  }, [play, r, round, map, speed, list, maps,montage]);
  const kills = r.timeline.filter((e) => e.kind === "kill" && e.elapsed <= at);
  const score = at >= r.endedAt ? r.scoreAfter : r.scoreBefore;
  return (
    <>
      <header>
        <select aria-label="Map replay" value={map} onChange={(e) => jump(+e.target.value, 0)}>
          {maps.map((m, i) => (
            <option value={i} key={i}>
              {m.mapName}
            </option>
          ))}
        </select>
        <select aria-label="Round replay" value={round} onChange={(e) => jump(map, +e.target.value)}>
          {list.map((x, i) => (
            <option value={i} key={i}>
              R{i + 1}
            </option>
          ))}
        </select>
        <button aria-pressed={montage} onClick={()=>{jump(0,bestRound(maps[0].rounds),true);setPlay(true)}}>{ru?"Хайлайты серии":"Series highlights"}</button>
        <button onClick={() => jump(map, bestRound(list))}>{ru ? "Лучший раунд" : "Best round"}</button>
        <button onClick={() => setPlay(!play)}>{play ? "Ⅱ" : "▶"}</button>
        <select aria-label="Replay speed" value={speed} onChange={(e) => rate(+e.target.value)}>
          {[0.5, 1, 2, 4, 8].map((x) => (
            <option key={x} value={x}>
              ×{x}
            </option>
          ))}
        </select>
        <b>
          {score.teamA} – {score.teamB}
        </b>
        <span>{at.toFixed(1)}s</span>
      </header>
      <input
        aria-label="Replay time"
        type="range"
        min="0"
        max={r.endedAt}
        step=".1"
        value={Math.min(at, r.endedAt)}
        onChange={(e) => seek(+e.target.value)}
      />
      <div className="insight-controls">
        <select value={vision} aria-label={ru?"Обзор повтора":"Replay vision"} onChange={e=>setVision(e.target.value)}>
          <option value="">{ru?"Все игроки":"All players"}</option>
          {Object.values(r.startLoadouts).flat().map(p=><option key={p.id} value={"p/"+p.id}>{p.nickname} · POV</option>)}
        </select>
        {!vision&&<button aria-pressed={xray} onClick={()=>setXray(!xray)}>X-ray {xray?"✓":"–"}</button>}
        {!vision&&xray&&<small>{ru?"Стрелка — видит · кольцо — заметил · пунктир — преграда или вне обзора":"Arrow · visibility / ring · spotted / dashed · obstructed or out of view"}</small>}
        {vision&&<small>{ru?"Линия — прицел · ≈ звук · ? последняя известная позиция":"Line — aim · ≈ sound · ? last known position"}</small>}
      </div>
      <Film clock={clock} round={r} ru={ru} vision={vision} xray={xray} />
      <Studio rounds={list} ru={ru} />
      {!r.classic && !r.legacyGeometry && <KillInspector key={map+"-"+round} round={r} ru={ru} jump={t=>{setPlay(false);seek(t)}}/>}
      <DemoComparison key={r.mapName} round={r} ru={ru} at={at} jump={t=>{setPlay(false);seek(t)}}/>
      <RoundAudit round={r} ru={ru} jump={t=>{setPlay(false);seek(t)}} />
      <DecisionReview round={r} ru={ru} at={at} jump={t=>{setPlay(false);seek(t)}} />
      <small>
        {kills.map((e) => e.killerNickname + " [" + e.weaponLabel + "] " + e.victimNickname).join(" · ") ||
          "5 v 5"}
      </small>
    </>
  );
}
export function Review({ results, ru }) {
  const [maps, setMaps] = useState(null),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(false);
  const handle = useRef(null);
  useEffect(() => () => handle.current?.terminate(), []);
  const record = results.record;
  if (!record?.settings) return null;
  function load() {
    if (maps) {
      setMaps(null);
      return;
    }
    const w = (handle.current = worker());
    setBusy(true);
    fail(false);
    w.onmessage = ({ data }) => {
      setBusy(false);
      if (data.maps) setMaps(data.maps);
      else fail(true);
      w.terminate();
    };
    w.onerror = () => {
      setBusy(false);
      fail(true);
      w.terminate();
    };
    w.postMessage({ results });
  }
  return (
    <section className="review">
      <header>
        <b>
          {ru ? "Протокол серии" : "Series record"} · v{record.version}
        </b>
        {[ENGINE,"17.0.0","16.0.0","15.0.0","14.0.0","13.0.0","12.0.0","11.0.0","10.0.0","9.0.0","8.0.0","7.0.0","6.0.0","5.0.0","4.0.0"].includes(record.version) && (
          <button disabled={busy} onClick={load}>
            {busy
              ? ru
                ? "Сверяем раунды…"
                : "Verifying…"
              : maps
                ? ru
                  ? "Закрыть повтор"
                  : "Close replay"
                : ru
                  ? "Проверить и посмотреть"
                  : "Verify & replay"}
          </button>
        )}
      </header>
      <small>
        ID · {results.id} · Seed · {record.settings.seed}
      </small>
      <details>
        <summary>{ru ? "Составы на старте" : "Starting rosters"}</summary>
        {[record.teamA, record.teamB].map((t, i) => (
          <article key={i}>
            <strong>
              {t.tag} · {t.coach.nickname}
            </strong>
            <p>Aim / Game Sense / Entry / Utility / Clutch / Consistency</p>
            {t.players.map((p) => (
              <p key={p.id}>
                {p.isCaptain ? "★ " : ""}
                {p.nickname} · {[p.aim, p.gameSense, p.entry, p.utility, p.clutch, p.consistency].join(" / ")}
              </p>
            ))}
          </article>
        ))}
      </details>
      {results.maps?.length > 0 && results.maps.every((m) =>
        m.rounds?.every((r) => r.playerRoundStats && r.sides && r.timeline)
      ) && <MatchInsights results={results} ru={ru} />}
      {![ENGINE,"17.0.0","16.0.0","15.0.0","14.0.0","13.0.0","12.0.0","11.0.0","10.0.0","9.0.0","8.0.0","7.0.0","6.0.0","5.0.0","4.0.0"].includes(record.version) && (
        <p>{ru ? "Для повтора нужна исходная версия движка" : "Original engine version required"}</p>
      )}
      {error && (
        <p role="alert">
          {ru
            ? "Не удалось подтвердить совпадение раундов. Повтор остановлен."
            : "Could not verify rounds. Playback stopped."}
        </p>
      )}
      {maps && (
        <>
          <b>{ru ? "Результат и раунды совпали" : "Result and rounds match"}</b>
          <Playback maps={maps} ru={ru} />
        </>
      )}
    </section>
  );
}
export function HalfReport({ rounds, ru }) {
  const all = rounds.flatMap((r) => r.timeline.filter((e) => e.kind === "kill"));
  const ranked = new Map();
  for (const e of all) ranked.set(e.killerNickname, (ranked.get(e.killerNickname) ?? 0) + 1);
  const top = [...ranked.entries()].sort((a, b) => b[1] - a[1])[0];
  return (
    <div className="cast-break">
      <small>{ru ? "Первая половина · места смертей" : "First half · deaths"}</small>
      <section className="flex w-full justify-center gap-2">
        {Object.entries(RADAR_ASSETS[rounds[0].mapName]).map(([level, src]) => (
          <svg key={level} viewBox="0 0 500 500" style={{ width: "min(45vw,55vh)" }}>
            <defs>
              <radialGradient id={"hot-" + level}>
                <stop offset="0" stopColor="#ffe99d" />
                <stop offset=".4" stopColor="#ff7249" stopOpacity=".6" />
                <stop offset="1" stopColor="#ff2f2f" stopOpacity="0" />
              </radialGradient>
            </defs>
            <image href={src} width="500" height="500" opacity=".8" />
            {all
              .filter((e) => e.victimPositionSeed?.level === level)
              .map(({ victimPositionSeed: p }, i) => (
                <circle key={i} cx={500 * p.x} cy={500 * p.y} r="21" fill={"url(#hot-" + level + ")"} />
              ))}
          </svg>
        ))}
      </section>
      <strong>
        ★ {top?.[0]} · {top?.[1]} K
      </strong>
    </div>
  );
}
function clipZoom(kill) {
  const a = kill.killerPositionSeed,
    b = kill.victimPositionSeed;
  const zoom = Math.min(2.4, 0.74 / Math.max(0.01, Math.abs(a.x - b.x), Math.abs(a.y - b.y)));
  const axis = (a, b) => Math.max(0, Math.min(1, (((a + b) * zoom) / 2 - 0.5) / (zoom - 1))) * 100 + "%";
  return zoom > 1.05
    ? { transform: "scale(" + zoom + ")", transformOrigin: axis(a.x, b.x) + " " + axis(a.y, b.y) }
    : {};
}

function Studio({ rounds, ru }) {
  const { teams, duel } = useMemo(() => studio(rounds), [rounds]);
  const rows = [
    [ru ? "Убийства с AWP" : "AWP kills", "awp"],
    [ru ? "Урон гранатами" : "Utility damage", "damage"],
    [ru ? "Ослепления соперников" : "Enemies flashed", "flashes"],
    [ru ? "Поражения после первой потери" : "Lost after first death", "lostEntry"],
    [ru ? "Проиграны после установки за T" : "T losses after plant", "lostPlant"],
    [ru ? "Не успели поставить" : "Ran out of time", "time"],
  ];
  const hero = (k) => {
    const p = teams[k].star;
    return (
      p && (
        <b>
          {p.nickname} · {p.kills}/{p.deaths}
        </b>
      )
    );
  };
  return (
    <section className="map-studio">
      <header>
        {hero("teamA")}
        <small>{ru ? "Лидеры карты" : "Map leaders"}</small>
        {hero("teamB")}
      </header>
      {duel && (
        <strong>
          {duel.a}　{duel.teamA} – {duel.teamB}　{duel.b}
        </strong>
      )}
      {rows.map(([label, k]) => (
        <div key={k}>
          <b>{teams.teamA[k]}</b>
          <span>{label}</span>
          <b>{teams.teamB[k]}</b>
        </div>
      ))}
    </section>
  );
}

function Clip({ round, clip, ms, ru, audio, volume }) {
  const clock = useRef(0);
  const start = useRef(Date.now() - ms);
  const { hero, kill, index, clutch } = clip;
  useEffect(() => {
    let frame;
    const tick = () => {
      clock.current = clipTime(kill, Date.now() - start.current);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [kill]);
  useEffect(() => {
    if (!audio?.current || !volume) return;
    const timer = setTimeout(
      () => void playCrowd(audio.current, clutch >= 2 || hero.kills >= 4 ? "roar" : "cheers", volume * 0.8),
      Math.max(0, start.current + 1800 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [audio, volume, hero, clutch]);
  return (
    <div className="cast-break">
      <small>
        {round.mapName}　/　R{index + 1}　·　{ru ? "Моменты карты" : "Map highlights"}　/　×0.5
      </small>
      <section style={{ width: "min(90vw,60vh)" }}>
        <Film round={round} clock={clock} ru={ru} focus={kill} />
      </section>
      <strong>
        ★ {hero.nickname}　{clutch ? "1v" + clutch : hero.kills + "K"}　·　{hero.damage} DMG
      </strong>
    </div>
  );
}

export function MapMoment({ map, ru, ms, audio, volume }) {
  const clips = useMemo(() => highlights(map.rounds), [map]);
  const clip = clips[Math.floor(ms / clipMs)];
  if (ms >= reelMs || !clip)
    return (
      <div className="cast-break">
        <small>
          {map.mapName}　·　{ru ? "Разбор карты" : "Studio"}
        </small>
        <Studio rounds={map.rounds} ru={ru} />
      </div>
    );
  return (
    <Clip
      key={clip.index}
      round={map.rounds[clip.index]}
      clip={clip}
      ms={ms % clipMs}
      ru={ru}
      audio={audio}
      volume={volume}
    />
  );
}
