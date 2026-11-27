import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Stats } from "@/lib/game";
import { DIST_BUCKETS, heatColor } from "@/lib/game";

const panel =
  "rounded-none border border-[var(--ink)]/60 bg-[var(--paper)] text-[var(--ink)] shadow-[6px_6px_0_0_rgba(0,0,0,0.5)] sm:max-w-md";

interface HelpProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  organCount: number;
}

export function HowToPlayDialog({ open, onOpenChange, organCount }: HelpProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={panel} data-testid="how-to-play-dialog">
        <DialogHeader>
          <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-[var(--ink-muted)]">Plate I — Instructions</div>
          <DialogTitle className="font-serif text-3xl italic">How to play</DialogTitle>
          <DialogDescription className="text-[var(--ink-muted)]">
            A mystery organ is hidden somewhere inside the specimen.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm leading-relaxed">
          <p>
            Type the name of any organ ({organCount} in the atlas). It lights up on the body, coloured by its
            distance from the mystery organ.
          </p>
          <div>
            <div className="mb-1 h-3 w-full border border-black/40" style={{ background: `linear-gradient(90deg, ${[0, 0.35, 0.6, 0.8, 1].map(heatColor).join(",")})` }} />
            <div className="flex justify-between font-mono text-[10px] uppercase tracking-widest text-[var(--ink-muted)]">
              <span>Cold · 60 cm+</span>
              <span>Hot · 0 cm</span>
            </div>
          </div>
          <p>
            Distance is measured centre-to-centre in a life-size body, so the left and right kidney are different
            guesses. Keep narrowing in until you find it.
          </p>
          <p className="font-serif italic text-[var(--ink-muted)]">
            Daily: one shared specimen per day. Practice: as many as you like.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface StatsProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  stats: Stats;
  onReset: () => void;
}

export function StatsDialog({ open, onOpenChange, stats, onReset }: StatsProps) {
  const winPct = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;
  const avg = stats.wins ? (stats.totalWinGuesses / stats.wins).toFixed(1) : "—";
  const maxBar = Math.max(1, ...Object.values(stats.dist));
  const cells: [string, string | number, string][] = [
    ["Played", stats.played, "stat-played"],
    ["Win %", winPct, "stat-win-pct"],
    ["Streak", stats.currentStreak, "stat-current-streak"],
    ["Best", stats.maxStreak, "stat-max-streak"],
    ["Avg", avg, "stat-avg-guesses"],
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={panel} data-testid="stats-dialog">
        <DialogHeader>
          <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-[var(--ink-muted)]">Plate II — Records</div>
          <DialogTitle className="font-serif text-3xl italic">Statistics</DialogTitle>
          <DialogDescription className="text-[var(--ink-muted)]">Kept in this browser only.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-5 border-y border-[var(--rule)] py-3">
          {cells.map(([label, value, id]) => (
            <div key={label} className="text-center">
              <div className="font-mono text-2xl font-semibold tabular-nums" data-testid={id}>
                {value}
              </div>
              <div className="font-mono text-[9px] uppercase tracking-widest text-[var(--ink-muted)]">{label}</div>
            </div>
          ))}
        </div>
        <div>
          <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.3em] text-[var(--ink-muted)]">Guesses to find</div>
          <div className="space-y-1.5">
            {DIST_BUCKETS.map((b) => {
              const n = stats.dist[b] ?? 0;
              return (
                <div key={b} className="grid grid-cols-[3rem_1fr] items-center gap-2 font-mono text-xs">
                  <span className="text-[var(--ink-muted)]">{b}</span>
                  <div
                    className="flex h-5 items-center justify-end bg-[var(--accent-red)] px-1.5 text-[11px] text-white transition-[width] duration-500"
                    style={{ width: `${Math.max(8, (n / maxBar) * 100)}%`, opacity: n ? 1 : 0.35 }}
                    data-testid={`stat-dist-${b}`}
                  >
                    {n}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          onClick={onReset}
          data-testid="stats-reset-button"
          className="self-start font-mono text-[10px] uppercase tracking-widest text-[var(--ink-muted)] underline-offset-4 transition-colors hover:text-[var(--accent-red)] hover:underline"
        >
          Reset statistics
        </button>
      </DialogContent>
    </Dialog>
  );
}
