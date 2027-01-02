import { getRatingColor } from "../lib/simulation.js";

export const ratingColumns = [
  ["rating", "Rating 3.0"],
  ["swingPercent", "Swing %"],
  ["ratingCT", "RTG CT"],
  ["ratingT", "RTG T"],
  ["multiKillPercent", "MK %"],
  ["kdDiff", "K−D"],
];

export function ratingText(player, key) {
  const n = key === "kdDiff" ? player.kills - player.deaths : player[key];
  if (!Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  if (key === "kdDiff") return sign + n;
  if (key === "swingPercent") return sign + n.toFixed(2) + "%";
  if (key === "multiKillPercent") return n.toFixed(1) + "%";
  return n.toFixed(2);
}

export function RatingCell({ player, field }) {
  const value = field === "kdDiff" ? player.kills - player.deaths : player[field];
  const main = field === "rating";
  const signed = field === "swingPercent" || field === "kdDiff";
  const color = !Number.isFinite(value)
    ? "var(--muted)"
    : signed
      ? value > 0
        ? "#62dfaa"
        : value < 0
          ? "#ff838a"
          : "inherit"
      : field === "multiKillPercent"
        ? "inherit"
        : getRatingColor(value);
  return (
    <span
      className="numbers inline-block whitespace-nowrap text-right tabular-nums"
      style={{
        color,
        ...(main
          ? { backgroundColor: color + "16", borderRadius: 6, fontWeight: 800, padding: "4px 9px" }
          : {}),
      }}
    >
      {ratingText(player, field)}
    </span>
  );
}

export function RatingNote({ ru, legacy }) {
  return (
    <details className="my-3 rounded-xl border border-border bg-card/60 px-4 py-2 text-sm text-muted">
      <summary className="cursor-pointer font-semibold text-text">
        {ru ? "Как считаются Rating 3.0 и Swing?" : "How do Rating 3.0 and Swing work?"}
      </summary>
      <div className="grid gap-3 py-3 leading-relaxed md:grid-cols-2">
        <p>
          {ru
            ? "Рейтинг симулятора учитывает урон, ценность фрагов, ассисты, размены, клатчи и выживание. За сейв в проигранном раунде нет бонуса KAST в рейтинге. 1.00 — ориентир среднего уровня. Формула отличается от HLTV."
            : "This simulator uses damage, kill value, assists, trades, clutches and survival. Saving a weapon in a loss gives no survival bonus. 1.00 is the reference average. This is an independent model."}
        </p>
        <p>
          {ru
            ? "Swing — среднее изменение шансов на победу за раунд в процентных пунктах. MK — доля раундов с двумя и более убийствами. CT и T считаются отдельно. Прочерк означает, что данных нет."
            : "Swing measures average win probability added per round in percentage points. MK counts the share of rounds with at least two kills. CT and T are rated separately. A dash means no data."}
        </p>
        {legacy && (
          <p className="md:col-span-2">
            {ru
              ? "Для архивов без полных событий оценка приблизительная. Если нет даже итогов раундов, сохранён исходный рейтинг."
              : "Older games with missing events use estimates. Games without round summaries keep their original rating."}
          </p>
        )}
      </div>
    </details>
  );
}
