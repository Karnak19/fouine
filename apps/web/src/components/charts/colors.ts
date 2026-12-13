// Categorical palettes. These stay raw `ember-*`/`sky-*`/`violet-*`/`amber-*`
// utilities rather than semantic tokens: there is no semantic token for "the
// third category", and the point of a categorical ramp is that hue N always
// means the same thing.
//
// Hues are assigned in a FIXED order — first series gets ember, second sky, and
// so on. Callers that index into this with `i % TRIGGER_COLORS.length` will
// silently reuse a hue once they run past the end, which makes two different
// categories look like the same one. Prefer keeping the first
// TRIGGER_COLORS.length - 1 categories and folding the rest into a single
// "Other" bucket painted with the last (zinc) entry.
// The order is load-bearing, not cosmetic. Adjacent entries land next to each
// other in a stacked bar, and violet-400 against sky-400 is ΔE 5.7 under
// deuteranopia — indistinguishable for a red-green colourblind reader, below
// even the 6–8 band that secondary encoding can rescue. Moving amber between
// them takes the worst adjacent pair to 19.7. Re-run the check before
// reordering again:
//   node <dataviz skill>/scripts/validate_palette.js \
//     "#f59740,#00bcff,#ffb900,#a684ff,#7d7a76" --mode dark --surface "#100d0a"
export const CATEGORY_COLORS = [
  "bg-ember-400",
  "bg-sky-400",
  "bg-amber-400",
  "bg-violet-400",
  "bg-zinc-500",
];

/** Legacy name for CATEGORY_COLORS (it started life colouring triggers). */
export const TRIGGER_COLORS = CATEGORY_COLORS;

/** The fold bucket's colour: the last, neutral entry. */
export const OTHER_COLOR = CATEGORY_COLORS[CATEGORY_COLORS.length - 1]!;

// The fold's key carries a NUL so nothing a text column can hold will collide
// with it: a category genuinely called "other" keeps its own hue.
export const OTHER = "\u0000other";

export interface CategorySlice {
  key: string;
  label: string;
  count: number;
  color: string;
}

/**
 * THE way to colour categories (it's what MixBar, DonutChart and the stacked
 * bars want): sorts by count, gives the largest ones a hue each in the fixed
 * order, and folds the rest into one "N others" slice painted OTHER_COLOR.
 * When everything fits there is nothing to fold — a fifth category keeps its
 * own name on the last hue rather than becoming "1 others". Zero and negative
 * counts are dropped (a proportion can't draw them). Never index the palette
 * with `i % length` yourself: that repeats hues.
 *
 *   foldCategories(triggers.map((t) => ({ key: t.trigger, label: triggerLabel(t.trigger), count: t.count })))
 */
export function foldCategories(entries: { key: string; label?: string; count: number }[]): CategorySlice[] {
  const ordered = [...entries].sort((a, b) => b.count - a.count);
  const keep = ordered.length <= CATEGORY_COLORS.length ? ordered.length : CATEGORY_COLORS.length - 1;
  const head = ordered.slice(0, keep);
  const tail = ordered.slice(keep);
  const slices: CategorySlice[] = head.map((e, i) => ({
    key: e.key,
    label: e.label ?? e.key,
    count: e.count,
    color: CATEGORY_COLORS[i]!,
  }));
  if (tail.length > 0) {
    slices.push({
      key: OTHER,
      label: `${tail.length} others`,
      count: tail.reduce((s, e) => s + e.count, 0),
      color: OTHER_COLOR,
    });
  }
  return slices.filter((s) => s.count > 0);
}

// Same palette as the review view: blocking = alarm, question = ask, nit = muted.
export const SEVERITY_COLORS: Record<string, string> = {
  blocking: "bg-red-400",
  question: "bg-amber-400",
  nit: "bg-zinc-500",
};
