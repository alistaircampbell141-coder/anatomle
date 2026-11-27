import { useMemo, useState } from "react";
import type { Organ } from "@/lib/game";

interface Props {
  organs: Organ[];
  guessedKeys: Set<string>;
  disabled: boolean;
  pending: boolean;
  onGuess: (label: string) => void;
}

const norm = (s: string) => s.toLowerCase().replace(/[()&]/g, " ").replace(/\s+/g, " ").trim();

export default function GuessInput({ organs, guessedKeys, disabled, pending, onGuess }: Props) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const matches = useMemo(() => {
    const n = norm(q);
    if (!n) return [];
    return organs
      .filter((o) => !guessedKeys.has(o.key))
      .map((o) => {
        const names = [o.label, ...o.aliases].map(norm);
        const starts = names.some((x) => x.startsWith(n) || x.split(" ").some((w) => w.startsWith(n)));
        const has = names.some((x) => x.includes(n));
        return { o, score: starts ? 2 : has ? 1 : 0 };
      })
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score || a.o.label.localeCompare(b.o.label))
      .slice(0, 7)
      .map((m) => m.o);
  }, [q, organs, guessedKeys]);

  const submit = (label?: string) => {
    const pick = label ?? matches[active]?.label ?? q.trim();
    if (!pick || disabled || pending) return;
    onGuess(pick);
    setQ("");
    setActive(0);
    setOpen(false);
  };

  return (
    <div className="relative" data-testid="guess-input-wrapper">
      <form
        className="flex items-stretch border border-[var(--ink)]/70 bg-[var(--paper)] transition-[border-color,box-shadow] duration-200 focus-within:border-[var(--accent-red)] focus-within:shadow-[4px_4px_0_0_var(--accent-red)]"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          data-testid="guess-input"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => Math.min(i + 1, Math.max(matches.length - 1, 0)));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === "Escape") setOpen(false);
          }}
          disabled={disabled}
          placeholder={disabled ? "Specimen identified" : "Name an organ…"}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent px-4 py-3 font-serif text-lg italic text-[var(--ink)] placeholder:text-[var(--ink-muted)]/70 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          data-testid="submit-guess-button"
          disabled={disabled || pending || !q.trim()}
          className="border-l border-[var(--ink)]/70 bg-[var(--ink)] px-5 font-mono text-xs uppercase tracking-[0.25em] text-[var(--paper)] transition-[background-color,color] duration-200 hover:bg-[var(--accent-red)] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "…" : "Enter"}
        </button>
      </form>
      {open && matches.length > 0 && (
        <ul
          className="absolute left-0 right-0 top-full z-30 mt-1 border border-[var(--ink)]/70 bg-[var(--paper)] shadow-[4px_4px_0_0_rgba(0,0,0,0.45)]"
          data-testid="guess-suggestions"
          role="listbox"
        >
          {matches.map((o, i) => (
            <li key={o.key} role="option" aria-selected={i === active}>
              <button
                type="button"
                data-testid={`suggestion-${o.key}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  submit(o.label);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-baseline justify-between gap-3 px-4 py-2 text-left transition-colors duration-150 ${
                  i === active ? "bg-[var(--ink)] text-[var(--paper)]" : "text-[var(--ink)]"
                }`}
              >
                <span className="font-serif">{o.label}</span>
                <span className="font-mono text-[10px] uppercase tracking-widest opacity-60">{o.category}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );