import { MatchCard } from "./MatchCard";
import { world, replayPortals, centerOf } from "../lib/portals.js";
import { physicalCover, withLegacyGeometry, withGeometry11, withGeometry12 } from "../lib/geometry.js";
import { sightPair } from "../lib/studio.js";
import { readLabel } from "./DecisionReview";
import { heightCue } from "../lib/navigation.js";
import { cover, withClassicTerrain } from "../lib/terrain.js";
import { activeSmoke, trace } from "../lib/lineups.js";
import { title as tacticName } from "./MatchDesk";
import { spottedBy, individualSight, radarMemory } from "../lib/broadcast.js";
import { useEffect, useRef } from "react";
import { shotFrame } from "../lib/shotFrame.js";
import { tracerEnd } from "../lib/marksmanship.js";
import { positionAt, canSee } from "../lib/movement.js";
import { spreadNumbers, streamTime } from "../lib/stream.js";

export const palettes = {
  classic: { CT: "#74d4ff", T: "#ffbf55" },
  mint: { CT: "#62ebc9", T: "#ff907b" },
  violet: { CT: "#b8a2ff", T: "#cef572" },
};

// Keep animation local to the radar so ten moving dots do not cause the
// entire match UI to render on every frame. Both floors use the same clock.
export function Observer({ motion, view, frame, level }) {
  const ref = useRef(null);
  const vision = motion.vision;
  const xray = motion.xray && !vision;
  const clock = motion.clock;
  const { movement, round, plan, started, palette: tint = palettes.classic } = motion;
  useEffect(() => {
    if (!frame.width || !frame.height) return;
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const display = canvas.ownerDocument.defaultView;
    if (!display) return;
    const scale = Math.min(display.devicePixelRatio * 1.5, 3);
    canvas.width = frame.width * scale;
    canvas.height = frame.height * scale;
    ctx.scale(scale, scale);
    const x = (p) => ((p.x - view.left) * frame.width) / view.width;
    const y = (p) => ((p.y - view.top) * frame.height) / view.height;
    const r = Math.max(4, Math.min(16, frame.width * 0.02));
    const { tracks, plant, site } = movement;
    const player = vision?.startsWith("p/") ? tracks.find((t) => "p/" + t.id === vision) : null;
    const reports = player
      ? (round.actions ?? []).filter(
          (a) => a.id === player.id && ["intel", "clear", "heard"].includes(a.kind),
        )
      : [];
    const circle = (cx, cy, radius, color, edge, width) => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      if (edge) {
        ctx.strokeStyle = edge;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    };
    const areas = round.timeline.filter((e) => e.pos?.level === level && e.until > e.elapsed);
    const bursts = (round.bursts ?? []).filter((b) => b.a.level === level);
    const impacts = round.timeline
      .filter((e) => e.kind === "flash" || (e.grenade === "he" && e.victimId))
      .map((e) => {
        const target = tracks.find((t) => t.id === e.victimId);
        return {
          id: e.victimId,
          at: e.elapsed,
          flash: e.kind === "flash",
          pos: positionAt(target, e.elapsed),
        };
      })
      .filter((e) => e.pos.level === level);
    function line(a, b, color, width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x(a), y(a));
      ctx.lineTo(x(b), y(b));
      ctx.stroke();
    }
    const flights = new Map();
    function drawArea(e, time) {
      const cx = x(e.pos),
        cy = y(e.pos);
      const age = time - e.elapsed;
      const fire = e.kind !== "smoke";
      const radius = Math.max(1.8 * r, (e.radius * frame.width) / (500 * view.width));
      const flash = e.grenade === "flash",
        blast = e.grenade === "he";
      const hue = flash ? "#7af5ff" : blast ? "#ff6565" : fire ? "#ffa14d" : "#d7eeff";
      if (age < 0.32 && e.origin?.level === level) {
        const duration = Math.max(0.01, e.elapsed - (e.thrownAt ?? e.elapsed - 1.6));
        const t = Math.min(1, 1 + age / duration);
        if (t < 0) return;
        if (!flights.has(e)) flights.set(e, trace(round.mapName, e));
        const path = flights.get(e);
        const f = t * (path.length - 1);
        const at = (k) => {
          const i = Math.floor(k),
            p = path[i],
            q = path[i + 1] ?? p;
          return { x: p.x + (q.x - p.x) * (k - i), y: p.y + (q.y - p.y) * (k - i) };
        };
        const tail = Math.max(0, f - (path.length - 1) * 0.68);
        const head = at(f);
        ctx.save();
        ctx.lineCap = "round";
        for (let k = tail; k < f; ) {
          const next = Math.min(f, Math.floor(k) + 1, k + (path.length - 1) / 12);
          const intensity = (next - tail) / (f - tail);
          ctx.globalAlpha = (0.12 + intensity * 0.82) * (1 - Math.max(age, 0) / 0.32);
          line(at(k), at(next), hue, 1 + 1.7 * intensity);
          k = next;
        }
        ctx.restore();
        if (age < 0) circle(x(head), y(head), r * 0.48, hue, "#04151e", 2);
      }
      if (age < 0) return;
      if (e.blocked) return;
      if (flash || blast) {
        ctx.save();
        ctx.translate(cx, cy);
        const t = age / e.duration,
          extent = r * (1.9 + t * 2.7);
        ctx.globalAlpha = Math.max(0.08, 1 - t);
        const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, extent);
        glow.addColorStop(0, "#ffffff");
        glow.addColorStop(0.4, hue + "bd");
        glow.addColorStop(1, hue + "00");
        circle(0, 0, extent, glow);
        ctx.strokeStyle = hue;
        ctx.lineWidth = 2;
        for (let j = 0; j < 12; j++) {
          ctx.rotate(Math.PI / 6);
          ctx.beginPath();
          ctx.moveTo(r * 0.7, 0);
          ctx.lineTo(extent * (j % 2 ? 0.6 : 1), 0);
          ctx.stroke();
        }
        ctx.font = "bold " + Math.max(11, r * 1.12) + "px sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#091524";
        ctx.strokeText(flash ? "FLASH" : "HE", 0, -r * 1.8);
        ctx.fillStyle = "#fff";
        ctx.fillText(flash ? "FLASH" : "HE", 0, -r * 1.8);
        ctx.restore();
        return;
      }
      if (!fire && !activeSmoke(e, time)) return;
      ctx.save();
      if (e.cells) {
        const half = e.cells.length >> 1,
          unit = (4 * frame.width) / (500 * view.width);
        ctx.beginPath();
        for (let row = 0; row < e.cells.length; row++)
          for (let col = 0; col < e.cells.length; col++) {
            if (!(e.cells[row] & (1 << col))) continue;
            if (fire && Math.hypot(col - half, row - half) * 4 > 5 + age * 11) continue;
            ctx.rect(
              cx + (col - half - 0.5) * unit,
              cy + (row - half - 0.5) * unit,
              unit + 0.35,
              unit + 0.35,
            );
          }
        ctx.clip();
      }
      ctx.translate(cx, cy);
      const fade = Math.min(1, (e.until - time) * 1.8);
      ctx.globalAlpha = fade;
      const size = radius * Math.min(1, 0.55 + age * 1.6);
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.5);
      gradient.addColorStop(0, fire ? "#fff580" : "#f2f9ff");
      gradient.addColorStop(0.55, fire ? "#ff5311ed" : "#bdd0deeb");
      gradient.addColorStop(1, fire ? "#ff430000" : "#8297ac00");
      circle(0, 0, size * 1.5, gradient);
      for (let i = 0; i < 10; i++) {
        const a = i * 2.4;
        const d = size * Math.sqrt(i / 11) * 0.87;
        const px = d * Math.cos(a),
          py = d * Math.sin(a);
        const pulse = Math.sin(age * (fire ? 3 : 0.85) + i * 7);
        if (fire) {
          const h = size * (0.62 + pulse * 0.21);
          const w = size * 0.24;
          ctx.fillStyle = "#ff7b18";
          ctx.beginPath();
          ctx.moveTo(px, py - h);
          ctx.bezierCurveTo(px + w * pulse, py - h * 0.56, px + w * 1.8, py, px, py + w);
          ctx.bezierCurveTo(px - w * 1.7, py, px - w, py - h * 0.35, px, py - h);
          ctx.fill();
          circle(px, py, w * 0.65, "#fff69e");
        } else {
          circle(px, py, size * (0.43 + 0.07 * pulse), i % 2 ? "#d4e4eea8" : "#839db7ad");
        }
      }
      if (e.cells) {
        ctx.restore();
        ctx.save();
        ctx.translate(cx, cy);
        ctx.globalAlpha = fade;
      }
      ctx.strokeStyle = fire ? "#ffb140" : "#e8f5ff";
      ctx.lineWidth = Math.max(1, r * 0.21);
      ctx.beginPath();
      ctx.arc(0, 0, size * 1.19, -Math.PI / 2, 2 * Math.PI * ((e.until - time) / e.duration - 0.25));
      ctx.stroke();
      ctx.restore();
    }

    let request;
    const byId = new Map(tracks.map((t) => [t.id, t]));
    const paths = new Map();
    const shots = (round.actions ?? []).filter((a) => a.kind === "shot");
    const kits = (round.actions ?? [])
      .filter((a) => a.kind === "kitDrop" && a.pos.level === level)
      .map((a) => ({
        ...a,
        until: round.actions.find((b) => b.kind === "kitPickup" && b.kitId === a.kitId)?.at ?? Infinity,
      }));
    const hazards = round.timeline.filter(
      (e) => e.kind === "hazard" && e.victimPositionSeed?.level === level,
    );
    const loot = (round.actions ?? []).filter((a) => a.kind === "pickup" && a.pos?.level === level);
    const drops = (round.actions ?? []).filter((a) => a.kind === "drop" && a.pos.level === level);
    // Build the two cover paths once per view. A faint rim follows the
    // same cell boundaries used for the shot and the player's route.
    const low = new Path2D(),
      tall = new Path2D();
    const key = round.mapName + (level === "lower" ? "Lower" : "");
    const changes = round.actions?.filter((e) => e.kind === "portal");
    const walls = () => physicalCover(key, cover[key] ?? []);
    const boxes =
      round.classic || round.legacyGeometry
        ? (cover[key] ?? [])
        : round.geometry11
          ? withGeometry11(walls)
          : walls();
    const edge = (n) => (Math.ceil((n - 2) / 4) * 4) / 500;
    if (!round.classic)
      for (const [l, t, w, h, z] of boxes) {
        if (z > 176 && z !== Infinity) continue;
        const a = { x: edge(l), y: edge(t) },
          b = { x: edge(w), y: edge(h) };
        (z < 64 ? low : tall).rect(x(a), y(a), x(b) - x(a), y(b) - y(a));
      }
    const draw = () => {
      const time = clock ? clock.current : streamTime(plan, Date.now() - started);
      const frame = () => paint(time);
      if (round.classic) return withClassicTerrain(frame);
      if (round.legacyGeometry) return withLegacyGeometry(frame);
      if (round.geometry12) return withGeometry12(() => replayPortals(round.mapName, changes, time, frame));
      if (round.geometry11) return withGeometry11(() => replayPortals(round.mapName, changes, time, frame));
      return replayPortals(round.mapName, changes, time, frame);
    };
    const paint = (time) => {
      ctx.clearRect(0, 0, frame.width, frame.height);
      ctx.save();
      ctx.fillStyle = "#10182055";
      ctx.fill(tall);
      ctx.lineWidth = Math.max(0.8, r * 0.1);
      ctx.strokeStyle = "#e9f4ff66";
      ctx.stroke(tall);
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = "#ffe4a980";
      ctx.stroke(low);
      ctx.setLineDash([]);
      for (const panel of world?.closed ?? []) {
        const p = centerOf(panel);
        if (p.level !== level || player) continue;
        const [, , axis, , lo, hi] = panel;
        const color = panel[1] === "glass" ? "#87e2ff" : "#ffb464";
        if (axis === "floor") circle(x(p), y(p), r * 0.42, color);
        else {
          const key = axis === "x" ? "y" : "x";
          line({ ...p, [key]: lo / 500 }, { ...p, [key]: hi / 500 }, color, r * 0.28);
        }
      }
      ctx.restore();
      const live = tracks
        .filter((t) => time < t.death)
        .map((t) => ({ t, p: positionAt(t, time) }))
        .filter((row) => row.p.level === level)
        .map(({ t, p }) => ({ t, p, x: x(p), y: y(p) }));

      const clouds = areas.filter((e) => activeSmoke(e, time));
      const blind = new Set(
        round.timeline
          .filter((e) => e.kind === "flash" && e.elapsed <= time && e.blindUntil > time)
          .map((e) => e.victimId),
      );
      const labels = spreadNumbers(
        spottedBy(round.mapName, vision, live, clouds, time, blind),
        r,
        frame.width,
        frame.height,
      );
      const ids = new Set(labels.map((row) => row.t.id));

      const me = player && live.find((row) => row.t.id === player.id);
      for (const e of areas) {
        if (time >= e.until || time < (e.thrownAt ?? e.elapsed - 1.6)) continue;
        if (
          player &&
          (!me ||
            (e.actorId !== player.id &&
              (time < e.elapsed ||
                !individualSight(
                  round.mapName,
                  me,
                  e.pos,
                  clouds.filter((c) => c !== e),
                  time,
                  blind,
                ))))
        )
          continue;
        drawArea(e, time);
      }
      if (xray) {
        const burst = bursts.find((b) => b.from <= time && b.until >= time);
        const pair = sightPair(round.mapName, live, clouds, time, blind, burst);
        if (pair) {
          const { a, b, seen, back, reason } = pair;
          ctx.save();
          const color = reason === "clear" ? "#70ffd0" : reason === "angle" ? "#ffe09b" : "#ff8b87";
          if (reason !== "clear") ctx.setLineDash([5, 4]);
          line(a.p, b.p, color, 2);
          ctx.setLineDash([]);
          for (const [row, other, can] of [
            [a, b, seen],
            [b, a, back],
          ]) {
            const yaw = row.t.looks.findLast((e) => e.at <= time)?.yaw;
            if (Number.isFinite(yaw))
              line(
                row.p,
                { x: row.p.x + 0.064 * Math.cos(yaw), y: row.p.y + 0.064 * Math.sin(yaw) },
                tint[row.t.side],
                2,
              );
            const spotted = round.actions?.findLast(
              (e) =>
                e.at <= time &&
                e.id === row.t.id &&
                e.kind === "intel" &&
                e.target === other.t.id &&
                e.seen === e.at,
            );
            if (can && spotted && time - spotted.at < 0.5)
              circle(other.x, other.y, r * 1.65, "transparent", color, 2);
          }
          const target = burst
            ? "DUEL"
            : { wall: "COVER", smoke: "SMOKE", angle: "FOV", clear: "LOS" }[reason];
          const text =
            "#" +
            a.t.number +
            " " +
            (seen ? "→" : "·") +
            " " +
            target +
            " " +
            (back ? "←" : "·") +
            " #" +
            b.t.number;
          ctx.font = "bold " + Math.max(11, r * 1.2) + "px monospace";
          ctx.textAlign = "center";
          const w = ctx.measureText(text).width + 18;
          ctx.fillStyle = "#07121eee";
          ctx.fillRect((frame.width - w) / 2, 6, w, 26);
          ctx.fillStyle = color;
          ctx.fillText(text, frame.width / 2, 24);
          ctx.restore();
        }
      }
      if (me) {
        ctx.save();
        for (const hint of radarMemory(reports, time, ids, tracks)) {
          if (hint.pos.level !== level && !hint.sound) continue;
          ctx.globalAlpha = 1 - hint.age / (hint.sound ? 3 : 7);
          const cx = x(hint.pos),
            cy = y(hint.pos);
          ctx.setLineDash([3, 3]);
          circle(
            cx,
            cy,
            hint.sound ? (1.6 + hint.age * 0.9) * r : r,
            "#06152477",
            hint.sound ? "#9effcd" : "#ffc476",
            1.8,
          );
          ctx.fillStyle = hint.sound ? "#9effcd" : "#ffc476";
          ctx.font = "bold " + 1.35 * r + "px Arial";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(
            hint.sound ? (hint.band === "above" ? "↑" : hint.band === "below" ? "↓" : "≈") : "?",
            cx,
            cy,
          );
        }
        ctx.restore();
      }
      for (const e of impacts) {
        if (player && !ids.has(e.id)) continue;
        const age = time - e.at;
        if (age < 0 || age > 1.2) continue;
        ctx.globalAlpha = 1 - age / 1.2;
        circle(
          x(e.pos),
          y(e.pos),
          r * (1.3 + age),
          e.flash ? "#ffffffbc" : "#ff78447e",
          e.flash ? "white" : "#ffb469",
          2,
        );
        ctx.globalAlpha = 1;
      }
      for (const drop of drops) {
        if (drop.at > time || vision) continue;
        const item = round.actions.findLast((a) => a.index === drop.index && a.at <= time);
        if (!item?.pos || item.kind === "pickup" || item.pos.level !== level) continue;
        ctx.save();
        ctx.translate(x(item.pos), y(item.pos));
        ctx.fillStyle = "#151f29dd";
        ctx.fillRect(-r * 1.35, -r * 0.6, r * 2.7, r * 1.2);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "bold " + Math.max(7, r * 0.8) + "px Arial";
        ctx.fillStyle = drop.weapon === "AWP" ? "#caa4ff" : "#e6edf7";
        ctx.fillText(drop.weapon, 0, 0, r * 2.45);
        ctx.restore();
      }
      for (const { p, t, x: cx, y: cy } of labels) {
        const look = t.looks.findLast((o) => o.at <= time);
        if (!look || (player && (player !== t || blind.has(t.id)))) continue;
        if (t === player) {
          let tip = p;
          for (let d = 3; d <= 158; d += 3) {
            const q = {
              ...p,
              x: p.x + (Math.cos(look.yaw) * d) / 500,
              y: p.y + (Math.sin(look.yaw) * d) / 500,
            };
            if (!canSee(round.mapName, p, q, clouds)) break;
            tip = q;
          }
          line(p, tip, "#eafff6bc", 1.4);
          circle(x(tip), y(tip), r * 0.2, "#fff");
        }
        const length = (4.4 * r * view.width) / frame.width;
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 4.4 * r);
        glow.addColorStop(0, tint[t.side] + "94");
        glow.addColorStop(1, tint[t.side] + "09");
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let angle = -4; angle <= 4; angle++) {
          const a = look.yaw + angle * 0.125;
          const q = { ...p };
          let end = p;
          for (let index = 1; index <= 6; index++) {
            q.x = p.x + ((length * index) / 6) * Math.cos(a);
            q.y = p.y + ((length * index) / 6) * Math.sin(a);
            if (!canSee(round.mapName, p, q, clouds)) break;
            end = { ...q };
          }
          ctx.lineTo(x(end), y(end));
        }
        ctx.closePath();
        ctx.fillStyle = glow;
        ctx.fill();
      }
      for (const a of round.actions ?? [])
        if (
          a.kind === "prefire" &&
          a.from.level === level &&
          ids.has(a.id) &&
          a.at <= time &&
          time - a.at < 0.22
        ) {
          ctx.save();
          ctx.setLineDash([3, 3]);
          line(a.from, tracerEnd(round.mapName, a.from, a.to, a), "#ffbe5a", 2);
          ctx.restore();
        }
      const firing = new Map();
      for (const burst of bursts) {
        if (time < burst.from || time >= burst.until || !ids.has(burst.ct) || !ids.has(burst.t)) continue;
        const { a, b } = burst;
        if (burst.passive !== burst.t) firing.set(burst.t, b);
        if (burst.passive !== burst.ct) firing.set(burst.ct, a);
        if (round.classic && !shots.length) line(a, tracerEnd(round.mapName, a, b), "#ffc675", 2);
      }
      for (const shot of shots) {
        const age = time - shot.at;
        if (age < 0 || age > 0.29) continue;
        if ((vision || player) && (!ids.has(shot.id) || !ids.has(shot.target))) continue;
        if (!paths.has(shot)) paths.set(shot, shotFrame(round.mapName, changes, byId, shot));
        const path = paths.get(shot);
        if (!path || path.from.level !== level) continue;
        const { from, clipped } = path;
        const tip =
          (vision || player) && path.hits ? path.hits.findLast((hit) => ids.has(hit.id))?.point : path.tip;
        if (!tip) continue;
        const along = (t) => ({ x: from.x + (tip.x - from.x) * t, y: from.y + (tip.y - from.y) * t });
        const head = along(Math.min(1, age / 0.055));
        const tail = along(Math.max(0, (age - 0.055) / 0.24));
        ctx.save();
        ctx.globalAlpha = 1 - age / 0.29;
        line(tail, head, "#492312", Math.max(2, r * 0.46));
        line(tail, head, shot.damage ? "#ffcf60" : "#fac785bb", Math.max(1.6, r * 0.24));
        if (age < 0.08) circle(x(head), y(head), r * 0.31, "#fffde6");
        const t = (age - 0.055) / 0.235;
        if (t >= 0 && path.hits) {
          for (const hit of path.hits) {
            if ((player || vision) && !ids.has(hit.id)) continue;
            circle(
              x(hit.point),
              y(hit.point),
              r * (0.65 + t),
              "#ff7c3911",
              hit.friendly ? "#ff5050" : hit.part === "head" ? "#fff" : "#ff9d59",
              2,
            );
          }
        } else if (t >= 0 && shot.damage) {
          circle(x(tip), y(tip), r * (0.65 + t), "#ff7c3911", shot.part === "head" ? "#fff" : "#ff9d59", 2);
        } else if (t >= 0 && clipped) {
          const angle = Math.atan2(from.y - tip.y, from.x - tip.x);
          for (const a of [angle - 0.85, angle + 0.18, angle + 1]) {
            const spark = (d) => ({ x: tip.x + (Math.cos(a) * d) / 500, y: tip.y + (Math.sin(a) * d) / 500 });
            line(spark(t * 4), spark(2 + t * 5), "#ffe49a", 1.6);
          }
        }
        ctx.restore();
      }
      if (!vision)
        for (const kit of kits) {
          if (time < kit.at || time >= kit.until) continue;
          circle(x(kit.pos), y(kit.pos), r * 0.86, "#0b2132", "#72e3ff", 1.5);
          ctx.fillStyle = "#91eeff";
          ctx.textAlign = "center";
          ctx.font = "bold " + Math.max(7, r * 0.73) + "px Arial";
          ctx.fillText("KIT", x(kit.pos), y(kit.pos) + r * 0.26);
        }
      const possession = movement.possession.findLast((p) => p.at <= time);
      if (!vision && possession?.pos?.level === level && (!plant || time < plant.elapsed)) {
        const pos = possession.pos;
        ctx.fillStyle = "#ff414b";
        ctx.fillRect(x(pos) - r, y(pos) - r * 0.7, r * 2, r * 1.4);
        ctx.fillStyle = "white";
        ctx.font = "bold " + r + "px Arial";
        ctx.textAlign = "center";
        ctx.fillText("C4", x(pos), y(pos) + r * 0.3);
      }
      if (!vision)
        for (const e of hazards) {
          const age = time - e.elapsed;
          if (age < 0 || age > 1) continue;
          const pos = e.victimPositionSeed;
          ctx.save();
          ctx.fillStyle = "#ffab70";
          ctx.textAlign = "center";
          ctx.strokeStyle = "#291622";
          ctx.lineWidth = 3;
          ctx.font = "bold " + Math.max(10, r) + "px Arial";
          const text = (e.cause === "c4" ? "C4 " : e.friendly ? "FF " : "") + "−" + e.damage;
          const h = y(pos) - (2 + age) * r;
          ctx.strokeText(text, x(pos), h);
          ctx.fillText(text, x(pos), h);
          ctx.restore();
        }
      for (const { t, p, dx: cx, dy: cy } of labels) {
        const color = tint[t.side];
        const contact = !round.rules16 && firing.get(t.id);
        const yaw = contact
          ? Math.atan2(y(contact) - y(p), x(contact) - x(p))
          : t.looks.findLast((o) => o.at <= time)?.yaw;
        if (Math.hypot(cx - x(p), cy - y(p)) > r * 0.6) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x(p), y(p));
          ctx.lineTo(cx, cy);
          ctx.stroke();
          circle(x(p), y(p), 2.6, color, "#08121d", 1);
        }
        if (Number.isFinite(yaw)) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(yaw);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(r * 1.82, 0);
          ctx.lineTo(r, -r * 0.42);
          ctx.lineTo(r, r * 0.42);
          ctx.fill();
          ctx.restore();
        }
        if (contact) {
          const pulse = (time * 3) % 1;
          circle(cx, cy, r * (1.43 + 0.4 * pulse), "#ff7f242e", "#ffb23c", 2);
        }
        circle(cx, cy, r, color, contact ? "white" : "#050a10", contact ? 2.8 : 1.6);
        if (t === player) circle(cx, cy, r * 1.35, "transparent", "#b9ffdf", 2.5);
        if (blind.has(t.id)) {
          circle(cx, cy, r * 1.28, "#ffffff66", "#c6f8ff", r * 0.3);
        }
        const cue = round.classic ? 0 : heightCue(round.mapName, p);
        if (cue && !p.lift) {
          ctx.save();
          ctx.translate(cx - r * 0.88, cy + r * 0.82);
          const s = Math.max(4, r * 0.53);
          circle(0, 0, s, "#0b1725", color, 1);
          ctx.lineWidth = Math.max(1.3, s * 0.32);
          ctx.strokeStyle = "#fff";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(-s * 0.55, cue * s * 0.24);
          ctx.lineTo(0, -cue * s * 0.33);
          ctx.lineTo(s * 0.55, cue * s * 0.24);
          ctx.stroke();
          ctx.restore();
        }
        if (p.lift) {
          ctx.fillStyle = "#fff";
          ctx.font = "bold " + r + "px Arial";
          ctx.textAlign = "center";
          ctx.fillText(p.lift < 0 ? "↓" : "↑", cx, cy - 1.3 * r);
        }
        if (p.under) {
          ctx.save();
          ctx.setLineDash([2, 2]);
          circle(cx, cy, r * 1.25, "transparent", "#fff", 1.3);
          ctx.restore();
        }
        ctx.fillStyle = "#08121d";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "900 " + r * 1.3 + "px Arial";
        ctx.fillText(String(t.number), cx, cy + 0.5);
        const taken = loot.findLast((a) => a.id === t.id && a.at <= time && time - a.at < 3.5);
        if (taken) {
          const label = "↑ " + (taken.weapon === "AK47" ? "AK" : taken.weapon);
          ctx.save();
          ctx.font = "800 " + Math.max(10, r * 1.1) + "px Arial";
          const width = ctx.measureText(label).width + 8;
          const yy = cy < 4 * r ? cy + 2.6 * r : cy - 2.6 * r;
          ctx.fillStyle = "#062322";
          ctx.fillRect(cx - width / 2, yy - r, width, 2 * r);
          ctx.fillStyle = "#88ffce";
          ctx.fillText(label, cx, yy);
          ctx.restore();
        }
        if (t.id === possession?.id && (!plant || time < plant.elapsed)) {
          ctx.fillStyle = "#ff434a";
          ctx.fillRect(cx + r * 0.45, cy - r * 1.4, r * 0.93, r * 0.84);
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1;
          ctx.strokeRect(cx + r * 0.45, cy - r * 1.4, r * 0.93, r * 0.84);
        }
      }
      if (plant && site.level === level && (!player || ids.has(plant.actorId) || time >= plant.elapsed)) {
        const action = round.timeline.findLast(
          (e) => (e.defuseStarted || e.defuseAttempt || e.defuseCancelled) && e.elapsed <= time,
        );
        const defuse = action && !action.defuseCancelled ? action : null;
        const fraction = defuse
          ? (time - defuse.elapsed) / defuse.defuseDuration
          : (time - plant.elapsed + 3) / 3;
        if ((!player || !defuse || ids.has(defuse.actorId)) && fraction >= 0 && fraction <= 1) {
          ctx.strokeStyle = defuse ? tint.CT : "#ff5159";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(x(site), y(site), r * 2, -Math.PI / 2, Math.PI * (2 * fraction - 0.5));
          ctx.stroke();
        }
      }
      request = display.requestAnimationFrame(draw);
    };
    draw();
    return () => display.cancelAnimationFrame(request);
  }, [
    movement,
    round,
    plan,
    started,
    clock,
    vision,
    xray,
    tint,
    frame,
    level,
    view.left,
    view.top,
    view.width,
    view.height,
  ]);
  return <canvas className="cast-motion" ref={ref} aria-hidden="true" />;
}

export function MapBreak({ match, ru }) {
  const completed = match.maps.filter((m) => m.finished);
  const map = completed.at(-1);
  const next = match.status === "live" && match.maps[match.currentMapIndex];
  return (
    <div className="cast-break">
      <small>
        {match.tournament.name} &nbsp; / &nbsp; {match.format} &nbsp; · &nbsp;{" "}
        {ru ? "Итоги карты" : "Map results"}
      </small>
      <h2>
        {match.teamA.tag} &nbsp; {match.seriesScore.teamA} – {match.seriesScore.teamB} &nbsp;{" "}
        {match.teamB.tag}
      </h2>
      <div>
        {completed.map((m) => (
          <b key={m.mapName}>
            {m.mapName} &nbsp; {m.score.teamA}–{m.score.teamB}
          </b>
        ))}
      </div>
      <div className="cast-tables">
        {["teamA", "teamB"].map((key) => (
          <div key={key} data-side={map.lastRoundSummary.sides[key]}>
            <div>
              <b>{match[key].tag}</b>
              <span>K / D</span>
              <span>ADR</span>
              <span>RTG</span>
            </div>
            {[...map[key + "State"].players]
              .sort((a, b) => b.stats.rating - a.stats.rating)
              .map((p, i) => (
                <div key={p.id}>
                  <strong>
                    {!i ? "★ " : ""}
                    {p.nickname}
                  </strong>
                  <span>
                    {p.stats.kills} / {p.stats.deaths}
                  </span>
                  <span>{p.stats.adr}</span>
                  <b>{p.stats.rating.toFixed(2)}</b>
                </div>
              ))}
          </div>
        ))}
      </div>
      <strong>
        {next ? (ru ? "Далее · " : "Next · ") + next.mapName : ru ? "Серия завершена" : "Series complete"}
      </strong>
      {match.results?.mvp && (
        <b className="cast-star">
          ★ MVP &nbsp; {match.results.mvp.nickname} · {match.results.mvp.rating?.toFixed(2)} RTG
        </b>
      )}
      <i />
    </div>
  );
}

export function BroadcastIntro({ match, round, ru, sides }) {
  if (round.timeoutCalled)
    return (
      <div className="cast-intro cast-pause" data-side={sides[round.timeoutCalled]}>
        <small>
          {match.tournament.name} / {round.mapName}
        </small>
        <strong>{ru ? "Тактическая пауза" : "Tactical timeout"}</strong>
        <b>
          {match[round.timeoutCalled].name} · {match[round.timeoutCalled].coach.nickname}
        </b>
      </div>
    );
  if (round.rules17) return <MatchCard {...{ match, round, ru, sides }} tacticName={tacticName} />;
  return (
    <div className="cast-intro">
      <small>
        {match.tournament.name} &nbsp; / &nbsp; {match.tournament.stage} &nbsp; / &nbsp; {match.format}
      </small>
      <strong>{round.mapName === "Dust" ? "Dust II" : round.mapName}</strong>
      <div className="cast-lineups">
        {["teamA", "teamB"].map((key) => (
          <section key={key} data-side={sides[key]}>
            <h3>
              {match[key].name} <span>{sides[key]}</span>
            </h3>
            {round.plans?.[key] && (
              <p className="cast-tactics">
                <span>
                  {round.plans[key].coach} · {tacticName(round.plans[key].base, ru)} {round.plans[key].share}%
                </span>
                <span>
                  {round.plans[key].captain} · {tacticName(round.plans[key].field, ru)}{" "}
                  {100 - round.plans[key].share}%
                </span>
              </p>
            )}
            {round.plans?.[key]?.read && (
              <p className="cast-tactics">
                <span>{readLabel(round.plans[key].read, ru)}</span>
              </p>
            )}
            {match[key].players.map((p, i) => (
              <div key={p.id} style={{ animationDelay: i * 85 + "ms" }}>
                <b>{i + (key === "teamA" ? 1 : 6)}</b>
                {p.nickname}
                <small>{p.role}</small>
              </div>
            ))}
          </section>
        ))}
      </div>
      <div className="cast-duo">
        {["teamA", "teamB"].map((key) => {
          const star = match[key].players.reduce((a, b) => (a.aim > b.aim ? a : b));
          return (
            <span key={key} data-side={sides[key]}>
              ★ {star.nickname} · AIM {star.aim} · CLUTCH {star.clutch}
            </span>
          );
        })}
      </div>
      <div className="cast-picks">
        {match.veto.steps.map((pick, i) => (
          <div
            key={pick.id}
            data-ban={pick.action === "ban"}
            data-current={pick.map === round.mapName}
            style={{ animationDelay: 400 + i * 160 + "ms" }}
          >
            <small>
              {pick.teamTag} {pick.action}
            </small>
            <b>{pick.map === "Dust" ? "Dust II" : pick.map}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
