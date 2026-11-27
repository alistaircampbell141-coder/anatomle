// Mirrors backend/models/game.py — keep in sync by hand.
export interface Organ {
  key: string;
  label: string;
  category: string;
  aliases: string[];
}

export type Mode = "daily" | "practice";

export interface Puzzle {
  id: string;
  mode: Mode;
  number: number | null;
  date: string | null;
  organ_count: number;
}

export interface GuessResult {
  key: string;
  label: string;
  category: string;
  distance_cm: number;
  proximity: number;
  correct: boolean;
}

export interface Reveal {
  key: string;
  label: string;
  category: string;
}

// ---- client-side game state (localStorage) ----
export type Status = "playing" | "won" | "lost";

export interface GameState {
  puzzleId: string;
  guesses: GuessResult[];
  status: Status;
  answer: Reveal | null;
}

export interface Stats {
  played: number;
  wins: number;
  currentStreak: number;
  maxStreak: number;
  totalWinGuesses: number;
  dist: Record<string, number>;
}

export const DIST_BUCKETS = ["1-3", "4-6", "7-10", "11-15", "16+"] as const;

export const emptyGame = (puzzleId: string): GameState => ({
  puzzleId,
  guesses: [],
  status: "playing",
  answer: null,
});

export const emptyStats = (): Stats => ({
  played: 0,
  wins: 0,
  currentStreak: 0,
  maxStreak: 0,
  totalWinGuesses: 0,
  dist: Object.fromEntries(DIST_BUCKETS.map((b) => [b, 0])),
});

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export const STORAGE = {
  daily: "anatomle:daily",
  practice: "anatomle:practice",
  stats: "anatomle:stats",
  seenHelp: "anatomle:seen-help",
} as const;

export function bucketFor(n: number): string {
  if (n <= 3) return "1-3";
  if (n <= 6) return "4-6";
  if (n <= 10) return "7-10";
  if (n <= 15) return "11-15";
  return "16+";
}

export function recordResult(stats: Stats, won: boolean, guesses: number): Stats {
  const next: Stats = { ...stats, dist: { ...stats.dist } };
  next.played += 1;
  if (won) {
    next.wins += 1;
    next.currentStreak += 1;
    next.maxStreak = Math.max(next.maxStreak, next.currentStreak);
    next.totalWinGuesses += guesses;
    const b = bucketFor(guesses);
    next.dist[b] = (next.dist[b] ?? 0) + 1;
  } else {
    next.currentStreak = 0;
  }
  return next;
}

// ---- thermal scale: cold = white, hot = red ----
const STOPS: [number, [number, number, number]][] = [
  [0, [255, 255, 255]],
  [0.35, [255, 214, 204]],
  [0.6, [255, 138, 117]],
  [0.8, [230, 57, 70]],
  [1, [139, 0, 21]],
];

export const MAX_HEAT_CM = 60;

/** Heat 0..1 from a distance in cm (0 cm = 1 = hottest). */
export function heatFromDistance(cm: number): number {
  return 1 - Math.min(cm, MAX_HEAT_CM) / MAX_HEAT_CM;
}

export function heatColor(t: number): string {
  const x = Math.max(0, Math.min(1, t));
  for (let i = 1; i < STOPS.length; i++) {
    const [p1, c1] = STOPS[i];
    const [p0, c0] = STOPS[i - 1];
    if (x <= p1) {
      const f = (x - p0) / (p1 - p0);
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * f));
      return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return "#8b0015";
}

export function heatLabel(cm: number): string {
  if (cm === 0) return "Found";
  if (cm < 10) return "Scalding";
  if (cm < 20) return "Hot";
  if (cm < 35) return "Warm";
  if (cm < 50) return "Cool";
  return "Cold";
}

/** Readable text colour on top of a heat swatch. */
export function inkOn(t: number): string {
  return t > 0.62 ? "#fff7ec" : "#1a1410";
}

export function shareText(puzzle: Puzzle | undefined, game: GameState): string {
  const head =
    puzzle?.mode === "daily" ? `Anatomle #${puzzle.number}` : "Anatomle (practice)";
  const squares = game.guesses
    .map((g) => {
      if (g.correct) return "🟩";
      const t = heatFromDistance(g.distance_cm);
      return t > 0.8 ? "🟥" : t > 0.6 ? "🟧" : t > 0.35 ? "🟨" : "⬜";
    })
    .join("");
  const verdict = game.status === "won" ? `found in ${game.guesses.length}` : "gave up";
  return `${head} — ${verdict}\n${squares}\n${window.location.origin}`;
}
