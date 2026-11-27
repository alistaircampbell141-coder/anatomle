import { motion, AnimatePresence } from "motion/react";
import type { GuessResult } from "@/lib/game";
import { heatColor, heatFromDistance, heatLabel, inkOn } from "@/lib/game";

interface Props {
  guesses: GuessResult[];
  latestKey: string | null;
  focusKey: string | null;
  onFocus: (key: string | null) => void;
}

export default function GuessList({ guesses, latestKey, focusKey, onFocus }: Props) {
  const sorted = [...guesses].sort((a, b) => a.distance_cm - b.distance_cm);
  if (!guesses.length) {
    return (
      <div className="px-1 py-6 text-sm leading-relaxed text-[var(--ink-muted)]" data-testid="guess-list-empty">
        <p className="font-serif italic">No entries in the ledger yet.</p>
        <p className="mt-2">
          Name any organ. Its position in the body will be measured against the hidden specimen — the
          redder it glows, the closer you are.
        </p>
      </div>
    );
  }
  return (
    <ol className="flex flex-col" data-testid="guess-list">
      <AnimatePresence initial={false}>
        {sorted.map((g, i) => {
          const t = g.correct ? 1 : heatFromDistance(g.distance_cm);
          const bg = heatColor(t);
          const selected = focusKey === g.key;
          return (
            <motion.li
              key={g.key}
              layout
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.25 }}
            >
              <button
                type="button"
                data-testid={`guess-row-${g.key}`}
                onClick={() => onFocus(selected ? null : g.key)}
                className={`group grid w-full grid-cols-[1.75rem_0.9rem_1fr_auto] items-center gap-3 border-b border-dashed border-[var(--rule)] px-1 py-2.5 text-left transition-[background-color] duration-150 hover:bg-white/[0.03] ${
                  selected ? "bg-white/[0.05]" : ""
                }`}
              >
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">{String(i + 1).padStart(2, "0")}</span>
                <span
                  className="h-3.5 w-3.5 border border-black/40"
                  style={{ background: bg }}
                  aria-hidden
                />
                <span className="min-w-0">
                  <span className={`block truncate font-serif ${g.key === latestKey ? "underline decoration-[var(--accent-red)] decoration-2 underline-offset-4" : ""}`}>
                    {g.label}
                  </span>
                  <span className="block font-mono text-[10px] uppercase tracking-widest text-[var(--ink-muted)]">
                    {g.category}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className="px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest"
                    style={{ background: bg, color: inkOn(t) }}
                    data-testid={`guess-heat-${g.key}`}
                  >
                    {heatLabel(g.correct ? 0 : g.distance_cm)}
                  </span>
                  <span className="w-16 text-right font-mono text-sm font-semibold tabular-nums" data-testid={`guess-distance-${g.key}`}>
                    {g.distance_cm.toFixed(1)}
                    <span className="ml-0.5 text-[10px] text-[var(--ink-muted)]">cm</span>
                  </span>
                </span>
              </button>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}
