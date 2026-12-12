export function timeAgo(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts * 1000) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ts * 1000).toLocaleDateString();
}

export function duration(start: number, end: number | null): string {
  const secs = Math.floor((end ?? Date.now() / 1000) - start);
  if (secs < 60) return `${secs}s`;
  const m = Math.floor(secs / 60);
  if (m < 60) return `${m}m ${secs % 60}s`;
  // Past an hour the seconds are noise, and "3375m 32s" overflows a row cell.
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

const TRIGGER_LABELS: Record<string, string> = {
  opened: "opened",
  synchronize: "push",
  reopened: "reopened",
  command: "/fouine",
  retry: "retry",
};

export function triggerLabel(trigger: string | null): string | null {
  if (!trigger) return null;
  return TRIGGER_LABELS[trigger] ?? trigger;
}

export function formatCost(cost: number | null): string | null {
  if (cost == null) return null;
  return `$${cost.toFixed(4)}`;
}

// Formats a raw second count (e.g. an averaged duration) — distinct from
// `duration`, which takes start/end timestamps.
export function formatSeconds(secs: number | null): string | null {
  if (secs == null) return null;
  const s = Math.round(secs);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

const TOKEN_UNITS = [
  ["k", 1e3],
  ["M", 1e6],
  ["B", 1e9],
] as const;

// Three significant digits in the largest unit that keeps the number under
// 1000: 12.3k, 29.1M, 1.5B. Rounding can carry a value over the edge (999,950
// is 999.95k, which rounds to 1000k), so that case moves up a unit and reads 1M.
export function formatTokens(tokens: number | null): string | null {
  if (tokens == null) return null;
  if (Math.abs(tokens) < 1000) return `${tokens}`;
  for (let i = 0; i < TOKEN_UNITS.length; i++) {
    const [unit, size] = TOKEN_UNITS[i]!;
    const rounded = Number((tokens / size).toPrecision(3));
    if (Math.abs(rounded) < 1000 || i === TOKEN_UNITS.length - 1) return `${rounded}${unit}`;
  }
  return null; // unreachable: the last unit always returns
}
