import { seedField, source } from "../lib/vrs.js";
import { createInitialAppData } from "../lib/simulation.js";
import { useState, useMemo } from "react";
import { Trophy, Shuffle } from "lucide-react";
import { eventOf, formats, schedule, validEvent } from "../lib/tournament.js";
const storage = "cs2sim.leagues.v1";
function read() {
  try {
    const a = JSON.parse(localStorage.getItem(storage));
    return Array.isArray(a) ? a.filter(validEvent) : [];
  } catch {
    return [];
  }
}
const names = {
  single: "Single Elimination",
  double: "Double Elimination",
  groups: "Groups → Playoffs",
  swiss: "Swiss → Playoffs",
};
const field = "rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text min-w-0";
const button = "rounded-xl bg-accent px-4 py-2 font-semibold text-bg disabled:opacity-40";
export default function League({ addTeams, teams = [], history, ru, launch, open, publicId, disabled }) {
  const [local, setLocal] = useState(() => (publicId ? [] : read())),
    [id, setId] = useState(publicId || local[0]?.id || "");
  const [format, setFormat] = useState("single"),
    [series, setSeries] = useState("BO3"),
    [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [name, setName] = useState("Arena Cup"),
    [picked, pick] = useState([]),
    [error, fail] = useState("");
  const available = teams.filter((t) => t.players.length === 5);
  const events = useMemo(() => {
    const m = new Map(local.map((e) => [e.id, e]));
    for (const h of history) {
      const e = eventOf(h)?.event;
      if (validEvent(e)) m.set(e.id, e);
    }
    return [...m.values()];
  }, [local, history]);
  const event = events.find((e) => e.id === id);
  const board = useMemo(() => (event ? schedule(event, history) : null), [event, history]);
  const draft = {
    id: "draft",
    format,
    series,
    start: date,
    name,
    teams: picked.map((k) => ({ id: k, name: available.find((t) => t.id === k)?.name })),
  };
  function create() {
    if (!validEvent(draft)) return;
    const e = { ...draft, name: name.trim(), id: crypto.randomUUID() };
    const next = [e, ...read()];
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setLocal(next);
      setId(e.id);
      fail("");
    } catch {
      fail(ru ? "Не удалось сохранить турнир" : "Local storage unavailable");
    }
  }
  function shuffle() {
    const a = [...picked];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    pick(a);
  }
  const title = (k) => event.teams.find((t) => t.id === k)?.name;
  const grid = board ? [...board.rounds] : [];
  if (event?.format === "single") {
    for (let size = event.teams.length / 2 ** grid.length; size >= 2; size /= 2) {
      const day = grid.length;
      const date = new Date(Date.parse(event.start) + day * 86400000).toISOString().slice(0, 10);
      const label = { 2: "Final", 4: "Semifinal", 8: "Quarterfinal" }[size];
      grid.push({
        label,
        date,
        games: Array.from({ length: size / 2 }, (_, i) => ({
          future: true,
          slot: day + "-" + i,
          from: grid[day - 1].games.slice(2 * i, 2 * i + 2),
        })),
      });
    }
  } else grid.reverse();
  const stageTitle = (s) =>
    ru
      ? ({
          "Play-In": "Отбор",
          Quarterfinal: "Четвертьфинал",
          Semifinal: "Полуфинал",
          Final: "Финал",
          "Grand Final": "Гранд-финал",
          "Bracket Reset": "Повтор финала",
        }[s] ??
        s.replace("Groups", "Группы").replace("Lower", "Нижняя сетка").replace("Upper", "Верхняя сетка"))
      : s;
  if (publicId && !event)
    return (
      <p>{ru ? "Турнир появится после синхронизации первой серии" : "Waiting for the first synced series"}</p>
    );
  return (
    <section className="space-y-5 min-w-0">
      <header className="flex items-center flex-wrap gap-3">
        <Trophy className="text-accent" />
        <h1 className="font-display text-2xl font-bold mr-auto">{ru ? "Турниры" : "Tournaments"}</h1>
        {!publicId && (
          <select className={field + " max-w-full"} value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">{ru ? "+ Новый турнир" : "+ New tournament"}</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {e.start}
              </option>
            ))}
          </select>
        )}
      </header>
      {!event ? (
        <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex gap-3 flex-wrap">
            <input
              aria-label="Event"
              className={field}
              maxLength={70}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <select
              aria-label="Bracket"
              className={field}
              value={format}
              onChange={(e) => setFormat(e.target.value)}
            >
              {formats.map((k) => (
                <option key={k} value={k}>
                  {names[k]}
                </option>
              ))}
            </select>
            <select
              aria-label="Series"
              className={field}
              value={series}
              onChange={(e) => setSeries(e.target.value)}
            >
              {["BO1", "BO3", "BO5"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <input
              aria-label="Start"
              className={field}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <b>
              {ru ? "Посев" : "Seeds"} · {picked.length}
            </b>
            <span className="text-muted">
              {format === "swiss" ? "8 / 16" : "4 / 8 / 16"} {ru ? "команд" : "teams"}
            </span>
            <button
              className="quiet-action"
              onClick={() => {
                const { ids, additions } = seedField(teams, createInitialAppData().teams);
                if (additions.length) addTeams(additions);
                pick(ids);
              }}
            >
              {ru ? "Посеять топ-16 VRS" : "Seed VRS top 16"}
            </button>
            <a className="text-sm text-muted underline" href={source} target="_blank" rel="noreferrer">
              Valve · 07.12.2026
            </a>
            <span className="text-xs text-muted">
              {ru ? "Роли и навыки оценочные" : "Estimated roles and skills"}
            </span>
            <button className="quiet-action" onClick={shuffle}>
              <Shuffle size={16} /> {ru ? "Жеребьёвка" : "Draw"}
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {available.map((t) => (
              <button
                key={t.id}
                aria-pressed={picked.includes(t.id)}
                onClick={() =>
                  pick(
                    picked.includes(t.id)
                      ? picked.filter((x) => x !== t.id)
                      : picked.concat(t.id).slice(0, 16),
                  )
                }
                className={field + " text-left truncate aria-pressed:border-accent aria-pressed:text-accent"}
              >
                {t.vrs?.points > 0 && (
                  <small className="float-right pl-1 text-muted tabular-nums">{t.vrs.points} VRS</small>
                )}
                {picked.includes(t.id) ? picked.indexOf(t.id) + 1 : "+"}　{t.name}
              </button>
            ))}
          </div>
          <button className={button} disabled={!validEvent(draft)} onClick={create}>
            {ru ? "Создать сетку" : "Create bracket"}
          </button>
          <p className="text-muted text-sm">
            {ru
              ? "До первой серии сетка хранится в этом браузере. Затем она восстанавливается из истории матчей. Удаление результатов меняет сетку."
              : "Stored in this browser until the first series. Deleting a result changes the bracket."}
          </p>
          {error && <p role="alert">{error}</p>}
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-border bg-card p-5">
            <small className="text-accent">
              {names[event.format]}　/　{event.series}　/　LAN
            </small>
            <h2 className="text-3xl font-display font-semibold my-2">{event.name}</h2>
            <p className="text-muted">
              {event.start}　·　{event.teams.length} {ru ? "команд" : "teams"}　·　{board.accepted.length}{" "}
              {ru ? "серий сыграно" : "series complete"}
            </p>
            {event.format === "swiss" && (
              <p>Swiss · {event.teams.length === 8 ? "2W / 2L" : "3W / 3L"} · Buchholz</p>
            )}
            {event.format === "groups" && (
              <p>
                {ru ? "Лучшие две команды каждой группы проходят в плей-офф" : "Top two per group advance"}
              </p>
            )}
            {!publicId && board.accepted.length > 0 && (
              <a
                className="text-accent underline"
                target="_blank"
                rel="noreferrer"
                href={"?event=" + event.id}
              >
                {ru ? "Страница зрителя" : "Spectator page"} ↗
              </a>
            )}
            {board.champion && (
              <>
                <h2 className="mt-4 text-2xl text-accent">★ {title(board.champion)}</h2>
                <div className="flex flex-wrap gap-4 mt-2">
                  {board.awards.map((p, i) => (
                    <span key={i}>
                      {i ? "EVP" : "MVP"} · {p.name}　{p.rating.toFixed(2)}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
          {board.conflicts.length > 0 && (
            <p role="alert">
              {ru ? "Конфликт результатов. Проверь историю серий" : "Conflicting series in history"} ·{" "}
              {board.conflicts.join(", ")}
            </p>
          )}
          {["swiss", "groups"].includes(event.format) && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {board.standings().map((r) => (
                <div className={field} key={r.id}>
                  <b className="text-accent">
                    {r.group} {r.w}–{r.l}
                  </b>
                  　{title(r.id)}
                </div>
              ))}
            </div>
          )}
          <div className="arena-bracket" data-knockout={event.format === "single"}>
            {grid.map((r) => (
              <div key={r.date} className="arena-stage rounded-2xl border border-border bg-card p-4">
                <div className="flex justify-between">
                  <b>{stageTitle(r.label)}</b>
                  <small className="text-muted">{r.date}</small>
                </div>
                {r.games.map((g) => {
                  if (g.future)
                    return (
                      <div className="arena-next" key={g.slot}>
                        {g.from.map((src, i) => (
                          <div key={i}>
                            {src.winner
                              ? title(src.winner)
                              : (ru ? "Победитель пары " : "Winner of match ") +
                                (Number(src.slot.split("-")[1]) + 1)}
                          </div>
                        ))}
                      </div>
                    );
                  const ready =
                    !disabled &&
                    !board.conflicts.length &&
                    [g.a, g.b].every((k) => available.some((t) => t.id === k));
                  return (
                    <div key={g.slot} className={field + " arena-game space-y-1"}>
                      {[g.a, g.b].map((k, i) => (
                        <div
                          key={k}
                          className={
                            "flex justify-between " + (g.winner === k ? "text-accent font-bold" : "")
                          }
                        >
                          <span className="truncate">
                            <small className="arena-seed">{board.table.get(k).seed + 1}</small>
                            {title(k)}
                          </span>
                          <b>{g.score?.[i] ?? "–"}</b>
                        </div>
                      ))}
                      {!publicId &&
                        (g.entry ? (
                          <button onClick={() => open(g.entry)} className="text-muted">
                            {ru ? "Результаты" : "Results"} ↗
                          </button>
                        ) : (
                          <div className="flex gap-2 pt-2">
                            <button
                              className={button}
                              disabled={!ready}
                              onClick={() => launch(event, g, false)}
                            >
                              {ru ? "Быстро" : "Instant"}
                            </button>
                            <button
                              disabled={!ready}
                              className="quiet-action"
                              onClick={() => launch(event, g, true)}
                            >
                              {ru ? "В эфир" : "Live"}
                            </button>
                          </div>
                        ))}
                    </div>
                  );
                })}
              </div>
            ))}
            {event.format === "single" && (
              <div className="arena-trophy rounded-2xl border border-border bg-card p-5">
                <Trophy size={40} />
                <small>{ru ? "Чемпион" : "Champion"}</small>
                <strong>{board.champion ? title(board.champion) : "—"}</strong>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
