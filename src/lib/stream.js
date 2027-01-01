import { breakMs } from "./studio.js";
// The simulator has already computed the result. Only reveal information
// available at this playback frame, including at halftime and in overtime.
export function streamState(summary, events, playing) {
  const frame = events.at(-1);
  const plant = events.find((event) => event.bombPlanted);
  const action = events.findLast((e) => e.defuseAttempt || e.defuseStarted || e.defuseCancelled);
  const finished = Boolean(summary && (!playing || events.length === summary.timeline.length));
  const elapsed = finished ? summary.endedAt : (frame?.elapsed ?? 0);
  const seconds = Math.max(0, (plant?.detonationAt ?? 115) - elapsed);
  return {
    finished,
    seconds,
    score: finished ? summary.scoreAfter : summary?.scoreBefore,
    strategy: events.some((e) => e.kind === "strategy") ? summary?.strategy : null,
    bomb: plant && !finished ? plant.plantSite : null,
    defusing: Boolean(action && !action.defuseCancelled && !finished),
    winner: finished ? summary.winnerKey : null,
  };
}

// Wall clock is independent of match time. Reserve part of the budget for
// contacts so two quick trades are still readable at the fastest setting.
export function streamPlan(round, minutes, mapEnd, intro = 0) {
  const budget = (minutes * 60000) / 22;
  const replayMs = Math.min(5600, budget * 0.18);
  const after = Math.min(3800, budget * 0.13);
  const live = budget - after - replayMs;
  const points = [{ ms: intro, at: 0 }];
  // Budget wall time for the exchange itself, not just its kill feed.
  // Split at burst boundaries so a half-second contact survives fast playback.
  const bursts = (round.bursts ?? []).filter((b) => b.until > b.from);
  const areas = round.timeline.filter((e) => e.pos && e.until > e.elapsed);
  const extra = (spans) =>
    spans
      .map(({ from, until }) => ({ from, until: Math.min(round.endedAt, until) }))
      .filter((s) => s.until > s.from);
  const windows = [
    ...extra(bursts).map((s) => ({ ...s, weight: 0.24 / bursts.length })),
    ...extra(areas.map((e) => ({ from: e.elapsed, until: e.until }))).map((s) => ({
      ...s,
      weight: 0.13 / areas.length,
    })),
  ];
  const base = 0.91 - windows.reduce((n, w) => n + w.weight, 0);
  function offset(at, i) {
    let part = 0.025 + (base * at) / round.endedAt + (0.065 * i) / round.timeline.length;
    for (const w of windows) part += w.weight * Math.min(1, Math.max(0, (at - w.from) / (w.until - w.from)));
    return intro + live * part;
  }
  const frames = round.timeline.map((e, i) => {
    const ms = offset(e.elapsed, i + 1);
    points.push({ ms, at: e.elapsed });
    return ms;
  });
  for (const at of new Set(windows.flatMap((w) => [w.from, w.until]))) {
    if (points.some((p) => p.at === at)) continue;
    points.push({ ms: offset(at, round.timeline.filter((e) => e.elapsed < at).length), at });
  }
  points.sort((a, b) => a.ms - b.ms);
  const kills = round.timeline.filter((e) => e.kind === "kill");
  const decisive = replayPick(round, kills);
  const finish = Math.min(round.endedAt, (decisive?.elapsed ?? round.endedAt) + 1);
  return {
    points,
    frames,
    live: intro + live,
    intro,
    replayStart: intro + live + after,
    replayEnd: intro + budget,
    finish,
    decisive,
    duration: intro + budget + (mapEnd ? breakMs : 0),
  };
}

export function streamTime(plan, ms) {
  if (ms < plan.intro) return 0;
  if (ms >= plan.replayStart && ms < plan.replayEnd && plan.decisive) {
    const t = (ms - plan.replayStart) / (plan.replayEnd - plan.replayStart);
    const impact = plan.decisive.elapsed;
    // Run in fast, then spend most of the replay on the final correction.
    const lead = Math.max(0, impact - 4.2),
      slow = Math.max(lead, impact - 0.62);
    if (t < 0.34) return lead + ((slow - lead) * t) / 0.34;
    if (t < 0.79) return slow + ((impact - slow) * (t - 0.34)) / 0.45;
    return impact + ((plan.finish - impact) * (t - 0.79)) / 0.21;
  }
  const i = plan.points.findIndex((p) => p.ms > ms);
  if (i < 0) return plan.points.at(-1).at;
  if (!i) return 0;
  const a = plan.points[i - 1],
    b = plan.points[i];
  return a.at + ((b.at - a.at) * (ms - a.ms)) / (b.ms - a.ms);
}

// Labels may move when players stack. The small anchor, tracer, facing ray
// and death marker always use the unmodified physical point.
export function spreadNumbers(points, radius, width, height) {
  const dots = points.map((p) => ({ ...p, dx: p.x, dy: p.y }));
  const spacing = radius * 2.15;
  for (let pass = 0; pass < 9; pass++) {
    let moved = false;
    for (let i = 0; i < dots.length; i++) {
      const a = dots[i];
      for (const b of dots.slice(i + 1)) {
        const x = b.dx - a.dx,
          y = b.dy - a.dy,
          d = Math.hypot(x, y);
        if (d >= spacing) continue;
        const yaw = d > 0.0001 ? Math.atan2(y, x) : i * 2.4;
        const amount = (spacing - d) / 2;
        a.dx -= Math.cos(yaw) * amount;
        a.dy -= Math.sin(yaw) * amount;
        b.dx += Math.cos(yaw) * amount;
        b.dy += Math.sin(yaw) * amount;
        moved = true;
      }
    }
    for (const a of dots) {
      a.dx = Math.min(width - radius, Math.max(radius, a.dx));
      a.dy = Math.min(height - radius, Math.max(radius, a.dy));
    }
    if (!moved) break;
  }
  return dots;
}

// Zoom the whole map layer, including the bitmap, deaths, C4 and traces.
// During a replay keep both endpoints on screen with a fixed, stable camera.
export function duelCamera(frag, view, limit = 1.95) {
  const a = frag?.killerPositionSeed,
    b = frag?.victimPositionSeed;
  if (![a?.x, b?.x, a?.y, b?.y].every(Number.isFinite) || a.level !== b.level) return null;
  const u = (p) => (p.x - view.left) / view.width;
  const v = (p) => (p.y - view.top) / view.height;
  const zoom = Math.min(limit, 0.68 / Math.max(0.01, Math.abs(u(a) - u(b)), Math.abs(v(a) - v(b))));
  if (zoom <= 1) return null;
  const center = (n) => Math.max(0, Math.min(1, (n * zoom - 0.5) / (zoom - 1)));
  return {
    transform: "scale(" + zoom + ")",
    transformOrigin: center((u(a) + u(b)) / 2) * 100 + "% " + center((v(a) + v(b)) / 2) * 100 + "%",
  };
}

// Spectator-only edit points in wall time. Merge close exchanges, keep both
// endpoints framed and pull back for simultaneous fights far apart.
export function directorPlan(round, plan) {
  if (!plan) return [];
  const cuts = [];
  const clock = (t) => {
    const k = plan.points.findIndex((p) => p.at >= t);
    if (k < 0) return plan.live;
    const b = plan.points[k],
      a = plan.points[k - 1];
    if (!a || b.at === a.at) return b.ms;
    return a.ms + ((b.ms - a.ms) * (t - a.at)) / (b.at - a.at);
  };
  for (const b of round.bursts ?? []) {
    if (b.until <= b.from || b.collateral || b.a.level !== b.b.level) continue;
    const start = Math.max(plan.intro, clock(b.from) - 620),
      end = Math.min(plan.live, clock(b.until) + 430);
    const prev = cuts.at(-1);
    const points = [b.a, b.b];
    // Do not let a chain of unrelated contacts lock the whole map wide.
    const weight = (round.actions ?? []).reduce(
      (s, a) =>
        a.kind === "shot" &&
        a.at >= b.from &&
        a.at <= b.until &&
        ((a.id === b.t && a.target === b.ct) || (a.id === b.ct && a.target === b.t))
          ? s + 1 + (a.damage ?? 0) / 20
          : s,
      0,
    );
    if (prev && start - prev.end < 350 && start - prev.start > 1800) {
      const cut = Math.min(prev.end, Math.max(prev.start + 900, start + 270));
      prev.end = cut;
      cuts.push({
        start: cut,
        end: Math.max(cut + 100, end),
        points: [...points],
        best: points,
        weight,
        runner: 0,
      });
    } else if (prev && start - prev.end < 350) {
      prev.end = Math.max(prev.end, end);
      prev.points.push(...points);
      if (weight > prev.weight) {
        prev.runner = prev.weight;
        prev.best = points;
        prev.weight = weight;
      } else prev.runner = Math.max(prev.runner, weight);
    } else cuts.push({ start, end, points: [...points], best: points, weight, runner: 0 });
  }
  return cuts.map(({ start, end, points, best, weight, runner }) => {
    if (weight >= 4 && weight > runner * 1.6) points = best;
    const level = points[0].level;
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const wide = span > 0.32 || points.some((p) => p.level !== level);
    return {
      start,
      end: Math.min(plan.live, end),
      level: best[0].level,
      focus: wide
        ? null
        : {
            killerPositionSeed: { x: Math.min(...xs), y: Math.min(...ys), level },
            victimPositionSeed: { x: Math.max(...xs), y: Math.max(...ys), level },
            zoom: span < 0.12 ? 1.56 : 1.32,
          },
    };
  });
}

// Prefer an exceptional play over a routine final kill. Score only the
// post-round replay; the live HUD and kill feed still use the current time.
export function replayPick(round, kills) {
  let best,
    score = -Infinity;
  for (const k of kills) {
    const chain = kills.filter(
      (e) => e.killerId === k.killerId && e.elapsed <= k.elapsed && k.elapsed - e.elapsed < 4,
    ).length;
    const won = k.killerTeamKey === round.winnerKey;
    const clutch = round.clutch && k.killerNickname === round.clutch.nickname && won;
    const value =
      Number(won) * 2 +
      (chain - 1) * 3 +
      (clutch ? 4 : 0) +
      (k.collateral ? 5 : 0) +
      (k.throughCover ? 2 : 0) +
      (k.throughSmoke ? 2 : 0) +
      (k.headshot ? 0.6 : 0);
    if (value >= score) {
      best = k;
      score = value;
    }
  }
  return best;
}
