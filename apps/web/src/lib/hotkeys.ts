import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

// Keyboard primitives for the dashboard. Two hooks, no dependency:
//
//   useHotkey("g i", goInbox)          // a chord: g, then i within a second
//   useHotkey(["j", "arrowdown"], next)
//   useHotkey("mod+enter", submit, { allowInInputs: true })
//
//   const nav = useListNavigation(rows, { onOpen, onRetry, getKey: (r) => r.id });
//   <li {...nav.getItemProps(i)} />
//
// Key specs are lowercase `KeyboardEvent.key` names ("j", "enter", "escape",
// "arrowdown", "?", "/") joined to modifiers with "+" ("shift+r", "mod+k" —
// mod is ⌘ on macOS, Ctrl elsewhere). A space separates the steps of a chord.
//
// Every binding is inert (the keyboard contract, issue #200):
//   - while the user is typing (input, textarea, select, contenteditable),
//     unless `allowInInputs` is set; and while an IME composes;
//   - when Ctrl, ⌘ or Alt is held and the spec didn't ask for it, so ⌘R, ⌘L
//     and friends stay with the browser (Shift alone is fine: "?" needs it);
//   - while hotkeys are suspended: any open dialog (Radix `role=dialog` with
//     data-state=open, or a native <dialog open>) suspends them automatically,
//     and anything else modal calls useSuspendHotkeys(open).
//
// Give a binding a `label` (and `group`) and it shows up in the `?` sheet
// (ShortcutSheet, components/shortcut-sheet.tsx) for as long as it's mounted.

// --- suspension ------------------------------------------------------------

let suspendCount = 0;

/** Suspend every hotkey while `active` — for overlays that aren't a Radix dialog. */
export function useSuspendHotkeys(active: boolean) {
  useEffect(() => {
    if (!active) return;
    suspendCount++;
    return () => {
      suspendCount--;
    };
  }, [active]);
}

export function hotkeysSuspended(): boolean {
  if (suspendCount > 0) return true;
  if (typeof document === "undefined") return false;
  return document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], dialog[open]') != null;
}

// --- registry (feeds the ? sheet) ------------------------------------------

export interface RegisteredShortcut {
  id: string;
  /** Spec strings as passed to useHotkey; render with <Kbd keys={…} />. */
  keys: string[];
  label: string;
  group: string;
}

const registry = new Map<string, RegisteredShortcut>();
let snapshot: RegisteredShortcut[] = [];
const listeners = new Set<() => void>();

function publish() {
  // Same label in the same group (two lists both binding j) shows once.
  const seen = new Set<string>();
  snapshot = [...registry.values()].filter((s) => {
    const k = `${s.group}\u0000${s.label}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  for (const l of listeners) l();
}

/** Everything currently bound with a label, in registration order. */
export function useRegisteredShortcuts(): RegisteredShortcut[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snapshot,
    () => snapshot,
  );
}

/**
 * List a shortcut in the ? sheet without binding it here — for keys handled
 * elsewhere (the ⌘K palette, a cmdk list's own arrows).
 */
export function useShortcutHint(keys: string | string[], label: string, group = "General", enabled = true) {
  const id = useId();
  const specKey = Array.isArray(keys) ? keys.join("|") : keys;
  useEffect(() => {
    if (!enabled) return;
    registry.set(id, { id, keys: specKey.split("|"), label, group });
    publish();
    return () => {
      registry.delete(id);
      publish();
    };
  }, [id, specKey, label, group, enabled]);
}

// --- binding ----------------------------------------------------------------

export interface HotkeyOptions {
  /** Default true. A disabled hotkey doesn't listen at all. */
  enabled?: boolean;
  /** Default true: the key is consumed, so the page doesn't also scroll. */
  preventDefault?: boolean;
  /** Default false: fire even with focus in a text field. */
  allowInInputs?: boolean;
  /** Shown in the ? sheet. Unlabelled hotkeys work but stay unlisted. */
  label?: string;
  /** Sheet section: "Go to", "List", "General"… Default "General". */
  group?: string;
}

const CHORD_TIMEOUT_MS = 1000;

const IS_MAC = typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

/** True when the event comes from somewhere the user types text. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (target as HTMLInputElement).type;
    return !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"].includes(type);
  }
  return target.getAttribute("role") === "combobox" || target.getAttribute("role") === "textbox";
}

interface Step {
  key: string;
  mod: boolean;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

function parseStep(spec: string): Step {
  const parts = spec.toLowerCase().split("+");
  // "shift++" style is not supported; "+" itself is written as "plus".
  const key = parts.pop()!.replace(/^plus$/, "+").replace(/^space$/, " ");
  const has = (m: string) => parts.includes(m);
  return { key, mod: has("mod"), ctrl: has("ctrl"), meta: has("meta") || has("cmd"), alt: has("alt"), shift: has("shift") };
}

function matches(step: Step, e: KeyboardEvent): boolean {
  if (e.key.toLowerCase() !== step.key) return false;
  const wantMeta = step.meta || (step.mod && IS_MAC);
  const wantCtrl = step.ctrl || (step.mod && !IS_MAC);
  if (e.metaKey !== wantMeta || e.ctrlKey !== wantCtrl || e.altKey !== step.alt) return false;
  // Shift only counts for letters: "?" already implies shift on most layouts,
  // so a spec of "?" must not require the user to "not hold shift".
  if (/^[a-z]$/.test(step.key)) return e.shiftKey === step.shift;
  return step.shift ? e.shiftKey : true;
}

/** Bind one or more key specs (or chords) to a handler for the component's lifetime. */
export function useHotkey(
  keys: string | string[],
  handler: (e: KeyboardEvent) => void,
  { enabled = true, preventDefault = true, allowInInputs = false, label, group }: HotkeyOptions = {},
) {
  const handlerRef = useRef(handler);
  useLayoutEffect(() => {
    handlerRef.current = handler;
  });
  const specKey = Array.isArray(keys) ? keys.join("|") : keys;
  useShortcutHint(keys, label ?? "", group, enabled && label != null);

  useEffect(() => {
    if (!enabled) return;
    const chords = specKey.split("|").map((c) => c.trim().split(/\s+/).map(parseStep));
    // Per-chord progress: how many steps already matched, and when.
    const progress = chords.map(() => ({ at: 0, time: 0 }));

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || (e.repeat && chords.every((c) => c.length > 1))) return;
      if (!allowInInputs && isTypingTarget(e.target)) return;
      if (hotkeysSuspended()) return;
      // Bare modifier presses never advance or reset a chord.
      if (["shift", "control", "alt", "meta"].includes(e.key.toLowerCase())) return;
      const now = performance.now();
      for (let i = 0; i < chords.length; i++) {
        const chord = chords[i]!;
        const p = progress[i]!;
        if (p.at > 0 && now - p.time > CHORD_TIMEOUT_MS) p.at = 0;
        if (matches(chord[p.at]!, e)) {
          p.at++;
          p.time = now;
          if (p.at === chord.length) {
            p.at = 0;
            if (preventDefault) e.preventDefault();
            handlerRef.current(e);
            return;
          }
          // A chord prefix is consumed so "g" doesn't also trigger something else.
          if (preventDefault) e.preventDefault();
        } else {
          // Restart: this key may itself be the chord's first step.
          p.at = matches(chord[0]!, e) ? 1 : 0;
          p.time = now;
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [specKey, enabled, preventDefault, allowInInputs]);
}

export interface ListNavigationOptions<T> {
  /** Enter on the active item. */
  onOpen?: (item: T, index: number) => void;
  /** `r` on the active item (retry/re-run). Omit to leave `r` unbound. */
  onRetry?: (item: T, index: number) => void;
  /** Stable identity, so the selection follows an item when the list refetches. */
  getKey?: (item: T) => string | number;
  /** Default true. Turn off when another list on the page owns the keys. */
  enabled?: boolean;
}

export interface ListItemProps {
  ref: (el: HTMLElement | null) => void;
  "data-active": boolean | undefined;
  "aria-current": true | undefined;
  onFocus: () => void;
}

/**
 * j/k and ↓/↑ move a selection through a list, Enter opens, `r` retries,
 * Escape clears. Arrows only act once a selection exists, so they keep
 * scrolling the page until the user opts in with j/k.
 *
 * The active row is also *focused* (its first link/button), so screen readers
 * follow along and the focus ring is the highlight. Spread `getItemProps(i)` on
 * each row element.
 */
export function useListNavigation<T>(items: T[], opts: ListNavigationOptions<T> = {}) {
  const { enabled = true, getKey } = opts;
  const optsRef = useRef(opts);
  useLayoutEffect(() => {
    optsRef.current = opts;
  });
  const [active, setActive] = useState<{ index: number; key: string | number | null }>({ index: -1, key: null });
  const els = useRef(new Map<number, HTMLElement>());

  // Follow the selected item by key when the list reorders under it.
  let activeIndex = active.index;
  if (getKey && active.key != null) {
    const found = items.findIndex((it) => getKey(it) === active.key);
    activeIndex = found;
  }
  if (activeIndex >= items.length) activeIndex = items.length - 1;

  const setActiveIndex = useCallback(
    (index: number) => {
      const item = items[index];
      setActive({ index, key: item != null && getKey ? getKey(item) : null });
    },
    [items, getKey],
  );

  const move = useCallback(
    (delta: number) => {
      if (items.length === 0) return;
      const next = activeIndex < 0 ? (delta > 0 ? 0 : items.length - 1) : Math.min(items.length - 1, Math.max(0, activeIndex + delta));
      setActiveIndex(next);
      const el = els.current.get(next);
      if (el) {
        const target = el.querySelector<HTMLElement>("a[href], button:not([disabled])") ?? el;
        target.focus({ preventScroll: true });
        el.scrollIntoView({ block: "nearest" });
      }
    },
    [items.length, activeIndex, setActiveIndex],
  );

  useHotkey("j", () => move(1), { enabled, label: "Next row", group: "List" });
  useHotkey("k", () => move(-1), { enabled, label: "Previous row", group: "List" });
  useShortcutHint("enter", "Open row", "List", enabled);
  useShortcutHint("r", "Retry failed run", "List", enabled && opts.onRetry != null);
  useHotkey("arrowdown", () => move(1), { enabled: enabled && activeIndex >= 0 });
  useHotkey("arrowup", () => move(-1), { enabled: enabled && activeIndex >= 0 });
  useHotkey(
    "enter",
    (e) => {
      // A focused link/button already handles Enter natively; doing it here
      // too would navigate twice.
      if (e.target instanceof HTMLElement && e.target.closest("a[href], button")) return;
      const item = items[activeIndex];
      if (item != null) optsRef.current.onOpen?.(item, activeIndex);
    },
    { enabled: enabled && activeIndex >= 0, preventDefault: false },
  );
  useHotkey(
    "r",
    () => {
      const item = items[activeIndex];
      if (item != null) optsRef.current.onRetry?.(item, activeIndex);
    },
    { enabled: enabled && activeIndex >= 0 && opts.onRetry != null },
  );
  useHotkey("escape", () => setActive({ index: -1, key: null }), {
    enabled: enabled && activeIndex >= 0,
    preventDefault: false,
  });

  const getItemProps = useCallback(
    (index: number): ListItemProps => ({
      ref: (el) => {
        if (el) els.current.set(index, el);
        else els.current.delete(index);
      },
      "data-active": index === activeIndex || undefined,
      "aria-current": index === activeIndex || undefined,
      // Tabbing or clicking into a row makes it the selection too.
      onFocus: () => {
        if (index !== activeIndex) setActiveIndex(index);
      },
    }),
    [activeIndex, setActiveIndex],
  );

  return { activeIndex, setActiveIndex, getItemProps };
}
