import { useEffect, useRef } from "react";
import { positionAt } from "../lib/movement.js";
import { streamTime } from "../lib/stream.js";

const tint = { CT: "#74d4ff", T: "#ffbf55" };

// Keep animation local to the radar so ten moving dots do not cause the
// entire match UI to render on every frame. Both floors use the same clock.
export function Observer({ motion, view, frame, level }) {
  const ref = useRef(null);
  const { movement, round, plan, started } = motion;
  useEffect(() => {
    if (!frame.width || !frame.height) return;
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const scale = Math.min(window.devicePixelRatio * 1.5, 3);
    canvas.width = frame.width * scale;
    canvas.height = frame.height * scale;
    ctx.scale(scale, scale);
    const x = (p) => ((p.x - view.left) * frame.width) / view.width;
    const y = (p) => ((p.y - view.top) * frame.height) / view.height;
    const r = Math.max(4, Math.min(16, frame.width * 0.02));
    const { tracks, plant, site } = movement;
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
    const bursts = round.bursts.filter((b) => b.a.level === level);
    const impacts = round.timeline
      .filter((e) => e.kind === "flash" || e.grenade === "he")
      .map((e) => {
        const target = tracks.find((t) => t.id === e.victimId);
        return { at: e.elapsed, flash: e.kind === "flash", pos: positionAt(target, e.elapsed) };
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
    function drawArea(e, time) {
      const cx = x(e.pos),
        cy = y(e.pos);
      const age = time - e.elapsed;
      const fire = e.kind !== "smoke";
      const radius = Math.max(1.8 * r, (e.radius * frame.width) / (500 * view.width));
      if (age < 0) {
        const t = 1 + age / 1.6;
        if (t < 0 || e.origin.level !== level) return;
        const ox = x(e.origin),
          oy = y(e.origin);
        const px = ox + (cx - ox) * t,
          py = oy + (cy - oy) * t - 6 * r * t * (1 - t);
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = fire ? "#ffba63" : "#d7eeff";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.quadraticCurveTo((ox + px) / 2, oy + ((cy - oy) * t) / 2 - 3 * r * t, px, py);
        ctx.stroke();
        ctx.restore();
        circle(px, py, r * 0.42, fire ? "#ff9035" : "#ddf5ff", "#091420", 1.5);
        return;
      }
      ctx.save();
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
      ctx.strokeStyle = fire ? "#ffb140" : "#e8f5ff";
      ctx.lineWidth = Math.max(1, r * 0.21);
      ctx.beginPath();
      ctx.arc(0, 0, size * 1.19, -Math.PI / 2, 2 * Math.PI * ((e.until - time) / e.duration - 0.25));
      ctx.stroke();
      ctx.restore();
    }

    let request;
    const draw = () => {
      const time = streamTime(plan, Date.now() - started);
      ctx.clearRect(0, 0, frame.width, frame.height);
      for (const e of areas) if (time < e.until && time >= e.elapsed - 1.6) drawArea(e, time);
      for (const e of impacts) {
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
      const firing = new Map();
      for (const burst of bursts) {
        if (time < burst.from || time > burst.until) continue;
        const { a, b } = burst;
        firing.set(burst.t, b);
        firing.set(burst.ct, a);
        line(a, b, "#492312", Math.max(3, r * 0.52));
        line(a, b, "#ffcc64", Math.max(1.8, r * 0.29));
        const q = ((time - burst.from) * 4) % 1;
        for (const t of [q, 1 - q])
          circle(x(a) + (x(b) - x(a)) * t, y(a) + (y(b) - y(a)) * t, r * 0.32, "#fffbe7");
      }
      const possession = movement.possession.findLast((p) => p.at <= time);
      if (possession?.pos?.level === level && (!plant || time < plant.elapsed)) {
        const pos = possession.pos;
        ctx.fillStyle = "#ff414b";
        ctx.fillRect(x(pos) - r, y(pos) - r * 0.7, r * 2, r * 1.4);
        ctx.fillStyle = "white";
        ctx.font = "bold " + r + "px Arial";
        ctx.textAlign = "center";
        ctx.fillText("C4", x(pos), y(pos) + r * 0.3);
      }
      for (const t of tracks) {
        if (time >= t.death) continue;
        const p = positionAt(t, time);
        if (p.level !== level) continue;
        const cx = x(p),
          cy = y(p),
          color = tint[t.side];
        const contact = firing.get(t.id);
        const aim = contact ?? positionAt(t, Math.min(t.death, time + 0.25));
        const moving = Math.abs(x(aim) - cx) + Math.abs(y(aim) - cy) > 0.1;
        if (moving) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(Math.atan2(y(aim) - cy, x(aim) - cx));
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(r * 1.96, 0);
          ctx.lineTo(r, -r * 0.52);
          ctx.lineTo(r, r * 0.52);
          ctx.fill();
          ctx.restore();
        }
        if (contact) {
          const pulse = (time * 3) % 1;
          circle(cx, cy, r * (1.43 + 0.4 * pulse), "#ff7f242e", "#ffb23c", 2);
        }
        circle(cx, cy, r, color, contact ? "white" : "#050a10", contact ? 2.8 : 1.6);
        ctx.fillStyle = "#08121d";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "900 " + r * 1.3 + "px Arial";
        ctx.fillText(String(t.number), cx, cy + 0.5);
        if (t.id === possession?.id && (!plant || time < plant.elapsed)) {
          ctx.fillStyle = "#ff434a";
          ctx.fillRect(cx + r * 0.45, cy - r * 1.4, r * 0.93, r * 0.84);
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1;
          ctx.strokeRect(cx + r * 0.45, cy - r * 1.4, r * 0.93, r * 0.84);
        }
      }
      if (plant && site.level === level) {
        const action = round.timeline.findLast(
          (e) => (e.defuseStarted || e.defuseAttempt || e.defuseCancelled) && e.elapsed <= time,
        );
        const defuse = action && !action.defuseCancelled ? action : null;
        const fraction = defuse ? (time - defuse.elapsed) / defuse.defuseDuration : (time - plant.elapsed + 3) / 3;
        if (fraction >= 0 && fraction <= 1) {
          ctx.strokeStyle = defuse ? tint.CT : "#ff5159";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(x(site), y(site), r * 2, -Math.PI / 2, Math.PI * (2 * fraction - 0.5));
          ctx.stroke();
        }
      }
      request = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(request);
  }, [movement, round, plan, started, frame, level, view.left, view.top, view.width, view.height]);
  return <canvas className="cast-motion" ref={ref} aria-hidden="true" />;
}

export function MapBreak({ match, ru }) {
  const completed = match.maps.filter((m) => m.finished);
  const map = completed.at(-1);
  const next = match.status === "live" && match.maps[match.currentMapIndex];
  return (
    <div className="cast-break">
      <small>
        {match.tournament.name} &nbsp; / &nbsp; {match.format} &nbsp; · &nbsp; {ru ? "Итоги карты" : "Map results"}
      </small>
      <h2>
        {match.teamA.tag} &nbsp; {match.seriesScore.teamA} – {match.seriesScore.teamB} &nbsp; {match.teamB.tag}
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
      <i />
    </div>
  );
}
