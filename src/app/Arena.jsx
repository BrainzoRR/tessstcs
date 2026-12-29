import { useEffect, useState } from "react";
import League from "./League.jsx";
import { eventOf } from "../lib/tournament.js";
export function Spectator({ id, local }) {
  const [entries, setEntries] = useState([]),
    [error, fail] = useState(false);
  useEffect(() => {
    let stopped = false,
      timer;
    async function refresh() {
      try {
        let rows;
        if (local) {
          const current = JSON.parse(localStorage.getItem("cs2sim_state_v1") || "{}");
          rows = current.state?.matchHistory ?? [];
        } else {
          const r = await fetch("/api/matches?event=" + encodeURIComponent(id), { cache: "no-store" });
          if (!r.ok) throw Error();
          rows = (await r.json()).entries;
        }
        if (!stopped) {
          setEntries(rows.filter((r) => eventOf(r)?.event?.id === id));
          fail(false);
        }
      } catch {
        if (!stopped) fail(true);
      }
      if (!stopped) timer = setTimeout(refresh, 60000);
    }
    refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id, local]);
  return (
    <main className="mx-auto max-w-7xl p-4">
      {error && <p role="alert">Нет связи с архивом</p>}
      <League key={id} publicId={id} history={entries} ru />
    </main>
  );
}
export function WeaponIcon({ id }) {
  const name = String(id).toUpperCase();
  const sniper = name.includes("AWP");
  const pistol = /USP|GLOCK|DEAGLE|P250|TEC|FIVE|DESERT/.test(name);
  const path = pistol
    ? "M9 5H42V10H27L25 14H20L18 21H10L14 10H9Z"
    : sniper
      ? "M1 9H12L18 7H36V9H57V11H36L33 13H29V17H23V13H19L15 19H11L13 12L2 15Z M17 3H33V6H17Z"
      : "M1 8H12L15 6H35V8H43V5H46V9H53V11H35L32 12L36 19L31 21L26 12H20L17 19H12L14 11H10L1 15Z";
  return (
    <svg className="cast-weapon" viewBox="0 0 58 24" aria-hidden="true">
      <path fill="currentColor" d={path} />
    </svg>
  );
}
export function Grenades({ round, player, elapsed, team }) {
  const bag = [...(round?.startLoadouts?.[team]?.find((p) => p.id === player.id)?.grenades ?? [])];
  for (const e of round?.timeline ?? []) {
    if (e.actorId !== player.id || !e.origin || !(e.thrownAt <= elapsed)) continue;
    const slot = bag.indexOf(e.grenade);
    if (slot >= 0) bag.splice(slot, 1);
  }
  return (
    <div className="cast-grenades">
      {bag.map((g, i) => (
        <i key={i} title={g} data-kind={g}>
          {{ he: "H", smoke: "S", flash: "F", molotov: "M", incendiary: "I" }[g]}
        </i>
      ))}
    </div>
  );
}
