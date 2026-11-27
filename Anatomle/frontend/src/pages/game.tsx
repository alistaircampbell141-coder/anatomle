import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BarChart3, HelpCircle, RotateCcw, Share2, Flag, Shuffle } from "lucide-react";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { Toaster } from "@/components/ui/sonner";
import AnatomyViewer from "@/components/AnatomyViewer";
import GuessInput from "@/components/GuessInput";
import GuessList from "@/components/GuessList";
import { HowToPlayDialog, StatsDialog } from "@/components/GameDialogs";
import type { GameState, GuessResult, Mode, Organ, Puzzle, Reveal, Stats } from "@/lib/game";
import {
  STORAGE,
  emptyGame,
  emptyStats,
  heatColor,
  heatFromDistance,
  load,
  recordResult,
  save,
  shareText,
} from "@/lib/game";

function detailOf(err: unknown): string {
  if (err instanceof ApiError && err.body && typeof err.body === "object" && "detail" in err.body) {
    const d = (err.body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
  }
  return "The laboratory is unreachable. Try again shortly.";
}

const iconBtn =
  "inline-flex h-9 w-9 items-center justify-center border border-transparent text-[var(--ink-muted)] transition-[color,border-color,background-color] duration-150 hover:border-[var(--rule)] hover:text-[var(--ink)]";

export default function Game() {
  const [mode, setMode] = useState<Mode>("daily");
  const [games, setGames] = useState<Record<Mode, GameState | null>>(() => ({
    daily: load<GameState | null>(STORAGE.daily, null),
    practice: load<GameState | null>(STORAGE.practice, null),
  }));
  const [stats, setStats] = useState<Stats>(() => load(STORAGE.stats, emptyStats()));
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [latestKey, setLatestKey] = useState<string | null>(null);
  const [showSkin, setShowSkin] = useState(true);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [helpOpen, setHelpOpen] = useState(() => !load(STORAGE.seenHelp, false));
  const [statsOpen, setStatsOpen] = useState(false);

  const organsQ = useQuery({
    queryKey: ["organs"],
    queryFn: () => apiGet<Organ[]>("/organs"),
    staleTime: Infinity,
  });
  const dailyQ = useQuery({
    queryKey: ["puzzle", "daily"],
    queryFn: () => apiGet<Puzzle>("/puzzles/daily"),
  });

  const organs = organsQ.data ?? [];
  const organCount = dailyQ.data?.organ_count ?? (organs.length || 36);

  const game: GameState | null =
    mode === "daily"
      ? dailyQ.data
        ? games.daily?.puzzleId === dailyQ.data.id
          ? games.daily
          : emptyGame(dailyQ.data.id)
        : null
      : games.practice;

  const puzzleMeta: Puzzle | undefined =
    mode === "daily" ? dailyQ.data : game ? { id: game.puzzleId, mode: "practice", number: null, date: null, organ_count: organCount } : undefined;

  const updateGame = (m: Mode, g: GameState) => {
    setGames((prev) => ({ ...prev, [m]: g }));
    save(m === "daily" ? STORAGE.daily : STORAGE.practice, g);
  };

  const finish = (g: GameState, won: boolean) => {
    const next = recordResult(stats, won, g.guesses.length);
    setStats(next);
    save(STORAGE.stats, next);
    setFocusKey(g.answer?.key ?? null);
    setTimeout(() => setStatsOpen(true), 1600);
  };

  const newPractice = useMutation({
    mutationFn: () => apiPost<Puzzle>("/puzzles/practice"),
    onSuccess: (p) => {
      updateGame("practice", emptyGame(p.id));
      setFocusKey(null);
      setLatestKey(null);
    },
    onError: (e) => toast.error(detailOf(e)),
  });

  const guessM = useMutation({
    mutationFn: (v: { game: GameState; mode: Mode; guess: string }) =>
      apiPost<GuessResult>(`/puzzles/${v.game.puzzleId}/guess`, { guess: v.guess }),
    onSuccess: (res, v) => {
      if (v.game.guesses.some((g) => g.key === res.key)) {
        toast(`${res.label} is already in the ledger.`);
        return;
      }
      const g: GameState = {
        ...v.game,
        guesses: [...v.game.guesses, res],
        status: res.correct ? "won" : "playing",
        answer: res.correct ? { key: res.key, label: res.label, category: res.category } : null,
      };
      updateGame(v.mode, g);
      setLatestKey(res.key);
      if (res.correct) finish(g, true);
    },
    onError: (e) => toast.error(detailOf(e)),
  });

  const giveUp = useMutation({
    mutationFn: (v: { game: GameState; mode: Mode }) => apiGet<Reveal>(`/puzzles/${v.game.puzzleId}/reveal`),
    onSuccess: (ans, v) => {
      const g: GameState = { ...v.game, status: "lost", answer: ans };
      updateGame(v.mode, g);
      finish(g, false);
    },
    onError: (e) => toast.error(detailOf(e)),
  });

  const switchMode = (m: Mode) => {
    setMode(m);
    setFocusKey(null);
    setLatestKey(null);
    if (m === "practice" && !games.practice && !newPractice.isPending) newPractice.mutate();
  };

  const guesses = game?.guesses ?? [];
  const guessedKeys = useMemo(() => new Set(guesses.map((g) => g.key)), [guesses]);
  const heat = useMemo(
    () => Object.fromEntries(guesses.map((g) => [g.key, heatColor(g.correct ? 1 : heatFromDistance(g.distance_cm))])),
    [guesses],
  );
  const labels = useMemo(() => {
    const l: Record<string, string> = Object.fromEntries(guesses.map((g) => [g.key, g.label]));
    if (game?.answer) l[game.answer.key] = game.answer.label;
    return l;
  }, [guesses, game?.answer]);
  const closest = guesses.length ? guesses.reduce((a, b) => (b.distance_cm < a.distance_cm ? b : a)) : null;
  const done = game?.status === "won" || game?.status === "lost";

  const share = async () => {
    if (!game) return;
    try {
      await navigator.clipboard.writeText(shareText(puzzleMeta, game));
      toast.success("Result copied to clipboard");
    } catch {
      toast.error("Could not copy — your browser blocked the clipboard");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--page)] text-[var(--ink)] lg:h-screen">
      <div className="grain pointer-events-none fixed inset-0 z-50" aria-hidden />

      {/* Masthead */}
      <header className="shrink-0 border-b-4 border-double border-[var(--rule-strong)] px-4 sm:px-8">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-end justify-between gap-3 py-3">
          <div className="flex items-baseline gap-4">
            <h1 className="font-serif text-4xl font-bold italic tracking-tight sm:text-5xl" data-testid="app-title">
              Anatomle
            </h1>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.3em] text-[var(--ink-muted)] md:inline">
              An anatomical guessing game · Vol. I
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex border border-[var(--ink)]/60" role="tablist" data-testid="mode-toggle">
              {(["daily", "practice"] as Mode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  data-testid={`mode-toggle-${m}`}
                  onClick={() => switchMode(m)}
                  className={`px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.2em] transition-[background-color,color] duration-200 ${
                    mode === m ? "bg-[var(--ink)] text-[var(--page)]" : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <button type="button" className={iconBtn} onClick={() => setHelpOpen(true)} data-testid="how-to-play-button" aria-label="How to play">
              <HelpCircle className="h-4 w-4" />
            </button>
            <button type="button" className={iconBtn} onClick={() => setStatsOpen(true)} data-testid="stats-modal-button" aria-label="Statistics">
              <BarChart3 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[1500px] flex-1 grid-cols-1 gap-0 lg:min-h-0 lg:grid-cols-12">
        {/* Specimen plate */}
        <section className="relative h-[58vh] overflow-hidden border-b border-[var(--rule)] lg:col-span-7 lg:h-auto lg:border-b-0 lg:border-r xl:col-span-8">
          <div className="plate-bg absolute inset-0" aria-hidden />
          <AnatomyViewer
            heat={heat}
            labels={labels}
            revealKey={game?.answer?.key ?? null}
            focusKey={focusKey}
            showSkeleton={showSkeleton}
            showSkin={showSkin}
          />
          <div className="pointer-events-none absolute left-4 top-4 sm:left-6 sm:top-5">
            <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-[var(--ink-muted)]">
              Fig. {mode === "daily" ? dailyQ.data?.number ?? "—" : "P"}
            </div>
            <div className="font-serif text-lg italic" data-testid="puzzle-label">
              {mode === "daily" ? `Daily specimen${dailyQ.data ? ` · ${dailyQ.data.date}` : ""}` : "Practice specimen"}
            </div>
          </div>
          <div className="absolute right-4 top-4 flex flex-col items-end gap-1 sm:right-6 sm:top-5">
            {[
              ["Skin", showSkin, setShowSkin, "toggle-skin"] as const,
              ["Skeleton", showSkeleton, setShowSkeleton, "toggle-skeleton"] as const,
            ].map(([label, on, set, id]) => (
              <button
                key={id}
                type="button"
                data-testid={id}
                onClick={() => set(!on)}
                className={`font-mono text-[10px] uppercase tracking-[0.25em] transition-colors duration-150 ${on ? "text-[var(--ink)]" : "text-[var(--ink-muted)]/60 line-through"}`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              data-testid="reset-view-button"
              onClick={() => setFocusKey((k) => (k === null ? "" : null))}
              className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.25em] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
            >
              <RotateCcw className="h-3 w-3" /> View
            </button>
          </div>
          <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex items-end justify-between sm:bottom-5 sm:left-6 sm:right-6">
            <div data-testid="closest-indicator">
              {closest && (
                <>
                  <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-[var(--ink-muted)]">Closest</div>
                  <div className="font-serif text-xl">
                    {closest.label}{" "}
                    <span className="font-mono text-sm" style={{ color: heatColor(closest.correct ? 1 : heatFromDistance(closest.distance_cm)) }}>
                      {closest.distance_cm.toFixed(1)} cm
                    </span>
                  </div>
                </>
              )}
            </div>
            <div className="hidden w-40 sm:block" aria-hidden>
              <div className="h-1.5 w-full" style={{ background: `linear-gradient(90deg, ${[0, 0.35, 0.6, 0.8, 1].map(heatColor).join(",")})` }} />
              <div className="mt-1 flex justify-between font-mono text-[9px] uppercase tracking-widest text-[var(--ink-muted)]">
                <span>Cold</span>
                <span>Hot</span>
              </div>
            </div>
          </div>
        </section>

        {/* Ledger */}
        <aside className="flex flex-col gap-4 px-4 py-5 sm:px-6 lg:col-span-5 lg:min-h-0 xl:col-span-4">
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="font-serif text-2xl italic">Which organ is it?</h2>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]" data-testid="guess-count">
                {guesses.length} {guesses.length === 1 ? "guess" : "guesses"}
              </span>
            </div>
            <GuessInput
              organs={organs}
              guessedKeys={guessedKeys}
              disabled={!game || done}
              pending={guessM.isPending}
              onGuess={(g) => game && guessM.mutate({ game, mode, guess: g })}
            />
            {!game && (
              <p className="mt-2 font-mono text-[11px] text-[var(--ink-muted)]" data-testid="puzzle-loading">
                {dailyQ.isError || newPractice.isError ? "Laboratory offline — puzzle unavailable." : "Fetching specimen…"}
              </p>
            )}
          </div>

          {done && game?.answer && (
            <div
              className={`border p-4 ${game.status === "won" ? "border-[#2f6b4f] bg-[#12291f]" : "border-[var(--accent-red)]/60 bg-[#2a1012]"}`}
              data-testid="result-banner"
            >
              <div className="font-mono text-[10px] uppercase tracking-[0.3em] opacity-70">
                {game.status === "won" ? "Specimen identified" : "Specimen revealed"}
              </div>
              <div className="mt-1 font-serif text-3xl italic" data-testid="result-organ">
                {game.answer.label}
              </div>
              <div className="mt-1 text-sm opacity-80">
                {game.status === "won"
                  ? `Found in ${game.guesses.length} ${game.guesses.length === 1 ? "guess" : "guesses"}.`
                  : `You surrendered after ${game.guesses.length} ${game.guesses.length === 1 ? "guess" : "guesses"}.`}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={share}
                  data-testid="share-button"
                  className="inline-flex items-center gap-2 border border-[var(--ink)]/70 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.2em] transition-[background-color,color] duration-150 hover:bg-[var(--ink)] hover:text-[var(--page)]"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>
                <button
                  type="button"
                  onClick={() => (mode === "practice" ? newPractice.mutate() : switchMode("practice"))}
                  data-testid="play-practice-button"
                  className="inline-flex items-center gap-2 bg-[var(--accent-red)] px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-white transition-[background-color] duration-150 hover:bg-[#a50d22]"
                >
                  <Shuffle className="h-3.5 w-3.5" /> {mode === "practice" ? "New specimen" : "Practice"}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between border-b border-[var(--rule-strong)] pb-1">
            <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-[var(--ink-muted)]">Ledger · nearest first</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-[var(--ink-muted)]">Distance</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            <GuessList guesses={guesses} latestKey={latestKey} focusKey={focusKey} onFocus={setFocusKey} />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-3">
            {mode === "practice" ? (
              <button
                type="button"
                onClick={() => newPractice.mutate()}
                disabled={newPractice.isPending}
                data-testid="new-practice-button"
                className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] disabled:opacity-40"
              >
                <Shuffle className="h-3.5 w-3.5" /> New specimen
              </button>
            ) : (
              <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-[var(--ink-muted)]">New specimen at 00:00 UTC</span>
            )}
            {!done && game && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Reveal the answer and end this round?")) giveUp.mutate({ game, mode });
                }}
                disabled={giveUp.isPending}
                data-testid="give-up-button"
                className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--ink-muted)] transition-colors hover:text-[var(--accent-red)] disabled:opacity-40"
              >
                <Flag className="h-3.5 w-3.5" /> Give up
              </button>
            )}
          </div>
        </aside>
      </main>

      <footer className="shrink-0 border-t border-[var(--rule)] px-4 py-2 sm:px-8">
        <p className="mx-auto max-w-[1500px] font-mono text-[9px] leading-relaxed tracking-wide text-[var(--ink-muted)]/80" data-testid="attribution">
          Model: <a className="underline underline-offset-2 hover:text-[var(--ink)]" href="https://github.com/MervinR07/open-anatomy-3d" target="_blank" rel="noreferrer">open-anatomy-3d</a> — BodyParts3D © The Database Center for Life Science (CC BY 4.0). Modified by open-anatomy-3d, CC BY 4.0. Not for diagnosis.
        </p>
      </footer>

      <HowToPlayDialog
        open={helpOpen}
        organCount={organCount}
        onOpenChange={(o) => {
          setHelpOpen(o);
          if (!o) save(STORAGE.seenHelp, true);
        }}
      />
      <StatsDialog
        open={statsOpen}
        onOpenChange={setStatsOpen}
        stats={stats}
        onReset={() => {
          const s = emptyStats();
          setStats(s);
          save(STORAGE.stats, s);
        }}
      />
      <Toaster position="bottom-right" />
    </div>
  );
}