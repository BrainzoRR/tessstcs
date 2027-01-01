import { useMemo, useState } from "react";
import { inspectKill, readDemo, demoPoints } from "../lib/inspection.js";
import { buildMovement, positionAt } from "../lib/movement.js";
import { RADAR_ASSETS } from "../lib/radarData.js";

const modes = { tap: "одиночный", burst: "короткая очередь", spray: "спрей" };
const parts = { head: "Голова", chest: "Корпус", arms: "Рука", legs: "Ноги", blast: "Взрыв" };
const cues = {
  step: "шаги",
  crossing: "типичный переход из демо",
  rival: "повторяющаяся позиция",
  defuse: "звук разминирования",
  visual: "последний контакт",
  plant: "установка",
  tracer: "выстрел",
  read: "чтение позиции",
};
export function KillInspector({ round, ru, jump }) {
  const kills = round.timeline.filter((e) => e.kind === "kill");
  const [index, select] = useState(0);
  const k = kills[index];
  const data = useMemo(() => k && inspectKill(round, k), [round, k]);
  if (!data) return null;
  const { shot, x, z, eye, floor, visible, range } = data;
  const label = k.grenadeKill
    ? k.grenadeKill.toUpperCase()
    : k.throughSmoke
      ? ru
        ? "Сквозь дым"
        : "Smoke"
      : k.collateral
        ? ru
          ? "Навылет"
          : "Collateral"
        : k.throughCover
          ? ru
            ? "Пробитие"
            : "Penetration"
          : ru
            ? "Прямое попадание"
            : "Direct hit";
  const duck = Math.min(0, k.victimPositionSeed.lift ?? 0);
  const barrier = shot?.barrier;
  return (
    <details className="inspect">
      <summary>
        {ru ? "Разбор убийств" : "Kill inspector"} · {kills.length}
      </summary>
      <header>
        <select
          aria-label={ru ? "Убийство" : "Kill"}
          value={index}
          onChange={(e) => {
            const i = +e.target.value;
            select(i);
            jump(kills[i].elapsed);
          }}
        >
          {kills.map((e, i) => (
            <option key={i} value={i}>
              {e.elapsed.toFixed(2)}s · {e.killerNickname} → {e.victimNickname}
            </option>
          ))}
        </select>
        <button onClick={() => jump(Math.max(0, k.elapsed - 0.25))}>
          {ru ? "До выстрела" : "Before impact"}
        </button>
        <button onClick={() => jump(k.elapsed)}>{ru ? "Момент фрага" : "Impact"}</button>
      </header>
      <div className="inspect-row">
        {Number.isFinite(z) && (
          <svg
            viewBox="-25 -5 50 86"
            width="72"
            height="124"
            role="img"
            aria-label={ru ? "Точка попадания" : "Hit location"}
          >
            <g fill="#385471" stroke="#90b1c9" strokeWidth=".55" transform={`translate(0 ${-duck})`}>
              <ellipse cx="0" cy="7" rx="5.1" ry="7.5" />
              <path d="M-8 14H8L12.6 20V39H8V43H-8V39H-12.6V20Z" />
              <path d={`M-8 43H-1V${70 + duck}H-8Z M8 43H1V${70 + duck}H8Z`} />
            </g>
            <circle cx={x} cy={72 - z + floor} r="3.1" fill="#ffb663" stroke="#fff" strokeWidth=".9" />
          </svg>
        )}
        <div>
          <b>
            {k.weaponLabel} · {label} · −{k.damage} HP
          </b>
          <p>
            {k.killerZone} → {k.zone} · {ru ? (parts[k.hitPart] ?? k.hitPart) : k.hitPart}{" "}
            {shot?.mode && " · " + (ru ? modes[shot.mode] : shot.mode)}
          </p>
          {Number.isFinite(z) && (
            <p>
              {Math.round(range)} u · Z {Math.round(eye)} → {Math.round(z)} ·{" "}
              {ru ? "над полом" : "above floor"} {Math.round(z - floor)} u
            </p>
          )}
          {visible != null && (
            <p>
              {ru ? "Видимых точек тела" : "Visible body samples"} {visible}/5
            </p>
          )}
          {shot?.settle != null && (
            <p>
              {ru ? "От начала контакта" : "Since contact"} · {shot.settle} {ru ? "мс" : "ms"} ·{" "}
              {shot.moving ? (ru ? "в движении" : "moving") : ru ? "с места" : "stationary"}
              {shot.plannedCover && (ru ? " · целился через укрытие" : " · aimed through cover")}
            </p>
          )}
          {shot?.preference && (
            <p>
              {ru ? "Стиль стрелка" : "Shooting style"} · {ru ? modes[shot.preference] : shot.preference}
              {Math.abs(shot.corner) > 0.12 &&
                " · " +
                  (shot.corner > 0
                    ? ru
                      ? "угол в пользу стрелка"
                      : "shooter has angle advantage"
                    : ru
                      ? "угол в пользу цели"
                      : "target has angle advantage")}
            </p>
          )}
          {shot?.source && (
            <p>
              {ru ? "Ориентир" : "Cue"} · {ru ? cues[shot.source] : shot.source}
            </p>
          )}
          {barrier && (
            <p>
              {ru ? (barrier.material === "metal" ? "Металл" : "Дерево") : barrier.material} · {barrier.units}{" "}
              u · {barrier.layers && (ru ? "слоёв " : "layers ") + barrier.layers + " · "}
              {Math.round(barrier.retained * 100)}% {ru ? "урона сохранено" : "damage retained"}
            </p>
          )}
          {k.grenadeKill && (
            <p>
              {ru ? "Бросок" : "Thrown"} · {k.thrownAt}s
            </p>
          )}
        </div>
      </div>
    </details>
  );
}
export function DemoComparison({ round, ru, at, jump }) {
  const [rounds, set] = useState(null),
    [error, fail] = useState(false),
    [index, select] = useState(0);
  const map = round.mapName;
  const movement = useMemo(() => rounds && buildMovement(round), [rounds, round]);
  async function open(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 3000000) throw Error();
      const data = readDemo(await file.text(), map);
      set(data);
      select(0);
      fail(false);
      jump(0);
    } catch {
      fail(true);
      set(null);
    }
  }
  const demo = rounds?.[index];
  const sample = Math.floor(Math.min(at, round.endedAt) / 5);
  const real = demo ? demoPoints(demo.paths, sample, map) : [];
  const simulated = movement?.tracks
    .filter((t) => t.death > sample * 5)
    .map((t) => ({ ...positionAt(t, sample * 5), side: t.side }));
  return (
    <details className="inspect">
      <summary>
        {ru ? "Сравнить с демо" : "Compare a demo"} · {map}
      </summary>
      <p>
        {ru
          ? "Загрузите JSON для этой карты. Файл остаётся в браузере. Команда для конвертации локального .dem в папке проекта"
          : "Load a JSON extract for this map. The file stays in your browser. From the project directory run"}
      </p>
      <code>python scripts/demo-routes.py match.dem local &gt; routes.json</code>
      <p>Python · pip install demoparser2 pandas</p>
      <input
        type="file"
        accept=".json,application/json"
        aria-label={ru ? "Маршруты демо" : "Demo routes"}
        onChange={open}
      />
      {error && (
        <p role="alert">
          {ru
            ? "Проверьте карту, формат файла и размер до 3 МБ."
            : "Check the map, file format and 3 MB limit."}
        </p>
      )}
      {demo && (
        <>
          <header>
            <select
              aria-label={ru ? "Раунд демо" : "Demo round"}
              value={index}
              onChange={(e) => {
                select(+e.target.value);
                jump(0);
              }}
            >
              {rounds.map((_, i) => (
                <option key={i} value={i}>
                  DEMO · R{i + 1}
                </option>
              ))}
            </select>
            {[0, 15, 30, 60]
              .filter((s) => s <= round.endedAt && s / 5 < demo.paths[0].length)
              .map((s) => (
                <button key={s} onClick={() => jump(s)} aria-pressed={sample * 5 === s}>
                  {s}s
                </button>
              ))}
            <button onClick={() => set(null)}>{ru ? "Убрать" : "Remove"}</button>
          </header>
          <p>
            {sample * 5}s · ○ {ru ? "Демо" : "Demo"} · ● {ru ? "Симуляция" : "Simulation"} ·{" "}
            <span style={{ color: "#ffbf55" }}>T</span> / <span style={{ color: "#74d4ff" }}>CT</span> ·{" "}
            {ru ? "Установка" : "Plant"} {demo.plant ?? "—"} / {round.plantedAt ?? "—"}
          </p>
          {sample >= demo.paths[0].length ? (
            <p>{ru ? "Демо закончилось" : "End of demo"}</p>
          ) : (
            <div className="flex flex-wrap justify-center gap-2">
              {Object.entries(RADAR_ASSETS[map]).map(([level, src]) => (
                <svg
                  key={level}
                  viewBox={
                    map !== "Nuke" ? "0 0 500 500" : level === "lower" ? "152 116 296 286" : "14 116 480 286"
                  }
                  style={{ width: "100%", maxWidth: 420, background: "#0b1420" }}
                  aria-label={level}
                >
                  {map === "Nuke" && (
                    <text x={level === "lower" ? 166 : 28} y="142" fill="#abc3d5" fontSize="13">
                      {level === "lower" ? (ru ? "Нижний" : "Lower") : ru ? "Верхний" : "Upper"}
                    </text>
                  )}
                  <image href={src} width="500" height="500" opacity="0.68" />
                  {[simulated, real].map((list, i) =>
                    list
                      .filter((p) => p.level === level)
                      .map((p, j) => {
                        const c = p.side === "CT" ? "#74d4ff" : "#ffbf55";
                        return (
                          <circle
                            key={i + "-" + j}
                            cx={p.x * 500}
                            cy={p.y * 500}
                            r={i ? 8 : 5}
                            stroke={i ? c : "#081321"}
                            strokeWidth={i ? 2.5 : 1}
                            fill={i ? "none" : c}
                          />
                        );
                      }),
                  )}
                </svg>
              ))}
            </div>
          )}
        </>
      )}
    </details>
  );
}
