import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getHotkeyManager, useHotkey as useLibHotkey, useHotkeyRegistrations } from "@tanstack/react-hotkeys";
import type { PlatformHotkeys, RawHotkeyChord } from "@tanstack/react-hotkeys";

// Keyboard primitives for the dashboard, a thin layer over TanStack Hotkeys
// (@tanstack/react-hotkeys). Screens only see this file's API:
//
//   useHotkey("g i", goInbox)          // a sequence: g, then i within a second
//   useHotkey(["j", "arrowdown"], next)
//   useHotkey("mod+enter", submit, { allowInInputs: true })
//
//   const nav = useListNavigation(rows, { onOpen, onRetry, getKey: (r) => r.id });
//   <li {...nav.getItemProps(i)} />
//
// Key specs are lowercase `KeyboardEvent.key` names ("j", "enter", "escape",
// "arrowdown", "?", "/") joined to modifiers with "+" ("shift+r", "mod+k" —
// mod is ⌘ on macOS, Ctrl elsewhere). A space separates the steps of a
// sequence. toHotkey() turns them into the library's form.
//
// What the library does for us (the keyboard contract, issue #200):
//   - skips keys while the user types in an input, textarea, select or
//     contenteditable (ignoreInputs), and during IME composition;
//   - matches modifiers exactly, so "j" stays off ⌘J/Ctrl+J and ⌘R, ⌘L stay
//     with the browser ("?" still matches with its implicit Shift);
//   - sequences: the key that continues a started "g …" belongs to it and
//     never also fires a single-key hotkey (`g r` on Runs doesn't retry);
//   - suspension: useSuspendHotkeys activates an exclusive scope, which
//     silences every other hotkey.
// What stays local: an open Radix/native dialog suspends hotkeys on its own
// (the library only routes Escape to overlays), checked on each key press;
// and hints for keys bound elsewhere (useShortcutHint) in the `?` sheet.

declare module "@tanstack/hotkeys" {
  interface HotkeyMeta {
    /** Our spec strings, "|"-joined, so the ? sheet can render <Kbd keys>. */
    specs?: string;
    /** Whether the binding is enabled and labelled, i.e. listed in the sheet. */
    listed?: boolean;
  }
}

// --- suspension ------------------------------------------------------------

/** Suspend every hotkey while `active` — for overlays that aren't a dialog. */
export function useSuspendHotkeys(active: boolean) {
  const id = useId();
  useEffect(() => {
    if (!active) return;
    // A distinct scope per caller: the library warns on stacking one exclusive scope twice.
    return getHotkeyManager().activateScope(`suspend${id}`, { exclusive: true });
  }, [active, id]);
}

/** True while any dialog is open: Radix (data-state=open) or a native <dialog open>. */
export function hotkeysSuspended(): boolean {
  if (typeof document === "undefined") return false;
  return document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], dialog[open]') != null;
}

// --- the ? sheet --------------------------------------------------------------

export interface RegisteredShortcut {
  id: string;
  /** Spec strings as passed to useHotkey; render with <Kbd keys={…} />. */
  keys: string[];
  label: string;
  group: string;
}

// Hints: shortcuts listed but bound elsewhere (the ⌘K palette, Enter on a row).
const hints = new Map<string, RegisteredShortcut>();
let hintSnapshot: RegisteredShortcut[] = [];
const hintListeners = new Set<() => void>();
function publishHints() {
  hintSnapshot = [...hints.values()];
  for (const l of hintListeners) l();
}

/** Everything currently bound with a label, plus hints, in registration order. */
export function useRegisteredShortcuts(): RegisteredShortcut[] {
  const registrations = useHotkeyRegistrations();
  const hinted = useSyncExternalStore(
    (cb) => {
      hintListeners.add(cb);
      return () => hintListeners.delete(cb);
    },
    () => hintSnapshot,
    () => hintSnapshot,
  );
  return useMemo(() => {
    const bound: RegisteredShortcut[] = [];
    for (const r of registrations) {
      const m = r.options.meta;
      if (r.alternateOf || !m?.listed || !m.name || !m.specs) continue;
      bound.push({ id: r.id, keys: m.specs.split("|"), label: m.name, group: m.group ?? "General" });
    }
    // Same label in the same group (two lists both binding j) shows once.
    const seen = new Set<string>();
    return [...bound, ...hinted].filter((s) => {
      const k = `${s.group}\u0000${s.label}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [registrations, hinted]);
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
    hints.set(id, { id, keys: specKey.split("|"), label, group });
    publishHints();
    return () => {
      hints.delete(id);
      publishHints();
    };
  }, [id, specKey, label, group, enabled]);
}

// --- binding ----------------------------------------------------------------

export interface HotkeyOptions {
  /** Default true. A disabled hotkey never fires. */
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

// Our lowercase names → the library's KeyboardEvent.key casing.
const NAMED_KEYS: Record<string, string> = {
  arrowdown: "ArrowDown",
  arrowup: "ArrowUp",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  enter: "Enter",
  escape: "Escape",
  esc: "Escape",
  tab: "Tab",
  space: "Space",
  backspace: "Backspace",
  delete: "Delete",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  plus: "+",
};

function toChord(step: string): RawHotkeyChord {
  const parts = step.toLowerCase().split("+");
  const raw = parts.pop()!;
  const key = NAMED_KEYS[raw] ?? (raw.length === 1 ? raw.toUpperCase() : raw);
  const has = (m: string) => parts.includes(m);
  return { key, mod: has("mod"), ctrl: has("ctrl"), meta: has("meta") || has("cmd"), alt: has("alt"), shift: has("shift") };
}

/** "g i" → a sequence, "mod+k" → a chord; several specs → one hotkey with alternates. */
function toHotkey(specs: string[]): PlatformHotkeys {
  const [first, ...rest] = specs.map((spec) => {
    const steps = spec.trim().split(/\s+/).map(toChord);
    return steps.length === 1 ? steps[0]! : steps;
  });
  return { default: first!, alternates: rest };
}

/** Bind one or more key specs (or sequences) to a handler for the component's lifetime. */
export function useHotkey(
  keys: string | string[],
  handler: (e: KeyboardEvent) => void,
  { enabled = true, preventDefault = true, allowInInputs = false, label, group }: HotkeyOptions = {},
) {
  const specKey = Array.isArray(keys) ? keys.join("|") : keys;
  const hotkey = useMemo(() => toHotkey(specKey.split("|")), [specKey]);
  useLibHotkey(hotkey, (e) => handler(e), {
    // Read on every key press, so a dialog opening mid-session silences us.
    enabled: () => enabled && !hotkeysSuspended(),
    preventDefault,
    // Don't stop propagation (the old engine never did) and step aside when
    // another listener already handled the key, e.g. a Radix menu's arrows.
    stopPropagation: false,
    ignoreDefaultPrevented: true,
    // true, not 'auto': 'auto' lets Escape and mod chords through in fields.
    ignoreInputs: !allowInInputs,
    meta: { name: label, group: group ?? "General", specs: specKey, listed: enabled && label != null },
  });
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
