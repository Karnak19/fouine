import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Select as SelectRoot,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// The form vocabulary: Field wraps any one control with its label, hint and
// error; Select, Switch, RadioCards and Checkbox are the only controls besides
// ui/input and ui/textarea. Checkbox, Switch and RadioCards are real native
// inputs (visually replaced, never removed), so Space, Tab, arrow keys between
// radios, form submission and screen readers all work for free. Focus is the
// global ember ring; selection itself is never ember — a switch that is on is
// bright neutral, not orange (ember is for running work and actions).

type ControlProps = {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-labelledby"?: string;
};

// A plain DOM element that isn't itself a form control is layout around one
// (an input and its button in a flex row). Field looks through it.
const NATIVE_CONTROLS = new Set(["input", "textarea", "select", "button"]);
const isWrapper = (el: ReactElement) => typeof el.type === "string" && !NATIVE_CONTROLS.has(el.type);

/** The control a Field labels: the child itself, or the first control inside a layout wrapper. */
function findControl(node: ReactNode): ReactElement<ControlProps> | null {
  if (!isValidElement<ControlProps & { children?: ReactNode }>(node)) return null;
  if (!isWrapper(node)) return node;
  for (const child of Children.toArray(node.props.children)) {
    const found = findControl(child);
    if (found) return found;
  }
  return null;
}

/** Rebuild `node` with `target` swapped for `next`, leaving the wrappers' own props alone. */
function replaceControl(node: ReactNode, target: ReactElement, next: ReactElement): ReactNode {
  if (node === target) return next;
  if (!isValidElement<{ children?: ReactNode }>(node) || !isWrapper(node)) return node;
  return cloneElement(node, undefined, ...Children.toArray(node.props.children).map((c) => replaceControl(c, target, next)));
}

/**
 * Label + control + hint/error. The control gets `id`, `aria-describedby` and
 * `aria-invalid` wired automatically (unless it already sets `id`). The child
 * can be the control itself or a plain layout element around it (a `<div>`
 * holding an input and its button): only the control is wired, never the wrapper.
 *
 * layout="stack" (default): label above, full-width control.
 * layout="row": label and hint left, control right — for Switch and short Selects.
 */
export function Field({
  label,
  hint,
  error,
  layout = "stack",
  htmlFor,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  layout?: "stack" | "row";
  /** Only needed if the child manages its own id. */
  htmlFor?: string;
  children: ReactElement;
  className?: string;
}) {
  const auto = useId();
  const target = findControl(children);
  const id = htmlFor ?? target?.props.id ?? auto;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined;
  const control = target
    ? replaceControl(
        children,
        target,
        cloneElement(target, {
          id,
          "aria-describedby": target.props["aria-describedby"] ?? describedBy,
          "aria-invalid": target.props["aria-invalid"] ?? (error ? true : undefined),
          // For controls that aren't labelable elements (RadioCards' radiogroup).
          "aria-labelledby": target.props["aria-labelledby"] ?? `${id}-label`,
        }),
      )
    : children;

  const labelEl = (
    <label id={`${id}-label`} htmlFor={id} className="block text-body font-medium text-zinc-200">
      {label}
    </label>
  );
  const hintEl = hint && (
    <p id={hintId} className="text-row text-zinc-500 text-pretty">
      {hint}
    </p>
  );
  const errorEl = error && (
    <p id={errorId} role="alert" className="text-row text-red-300">
      {error}
    </p>
  );

  if (layout === "row") {
    return (
      <div className={cn("flex items-start justify-between gap-6", className)}>
        <div className="min-w-0 space-y-1">
          {labelEl}
          {hintEl}
          {errorEl}
        </div>
        <div className="shrink-0 pt-px">{control}</div>
      </div>
    );
  }
  return (
    <div className={cn("space-y-1.5", className)}>
      {labelEl}
      {control}
      {hintEl}
      {errorEl}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

// Radix forbids "" as an item value, but "" is exactly what "inherit the
// global default" is in our settings. Map it to a private sentinel.
const EMPTY = "\u0000empty";
const toItem = (v: string) => (v === "" ? EMPTY : v);
const fromItem = (v: string) => (v === EMPTY ? "" : v);

/**
 * A styled, keyboard-complete select (Radix under the hood: type-ahead,
 * arrows, Home/End). `value: ""` is allowed and round-trips as "".
 */
export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  size = "default",
  disabled,
  className,
  id,
  name,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  "aria-label": ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  size?: "sm" | "default";
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-label"?: string;
}) {
  return (
    <SelectRoot value={toItem(value)} onValueChange={(v) => onValueChange(fromItem(v))} disabled={disabled} name={name}>
      <SelectTrigger
        id={id}
        size={size}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        aria-label={ariaLabel}
        className={cn("w-full min-w-40 sm:w-auto", className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={toItem(o.value)} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectRoot>
  );
}

type NativeToggleProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  name?: string;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
};

/** On/off. Native checkbox with role="switch". On = bright neutral, never ember. */
export function Switch({ checked, onCheckedChange, className, ...rest }: NativeToggleProps) {
  return (
    <span className={cn("relative inline-flex h-5 w-9 shrink-0", className)}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onCheckedChange(e.target.checked)}
        className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
        {...rest}
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 rounded-full border border-zinc-700 bg-zinc-800 transition-colors",
          "peer-checked:border-zinc-300 peer-checked:bg-zinc-200",
          "peer-hover:border-zinc-600 peer-checked:peer-hover:bg-zinc-100",
          "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-zinc-950",
          "peer-disabled:opacity-50",
        )}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-0.5 left-0.5 size-4 rounded-full bg-zinc-400 transition-[translate,background-color] duration-150 ease-out peer-checked:translate-x-4 peer-checked:bg-zinc-950"
      />
    </span>
  );
}

/** A checkbox, optionally with its own inline label. */
export function Checkbox({
  checked,
  onCheckedChange,
  label,
  className,
  ...rest
}: NativeToggleProps & { label?: ReactNode }) {
  const box = (
    <span className="relative inline-flex size-4 shrink-0">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onCheckedChange(e.target.checked)}
        className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
        {...rest}
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 rounded border border-zinc-600 bg-zinc-900 transition-colors",
          "peer-checked:border-zinc-200 peer-checked:bg-zinc-200 peer-hover:border-zinc-500",
          "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-zinc-950",
          "peer-disabled:opacity-50",
        )}
      />
      <Check
        aria-hidden
        size={12}
        strokeWidth={3}
        className="pointer-events-none absolute top-0.5 left-0.5 text-zinc-950 opacity-0 peer-checked:opacity-100"
      />
    </span>
  );
  if (!label) return <span className={className}>{box}</span>;
  return (
    <label className={cn("inline-flex cursor-pointer items-center gap-2 text-body text-zinc-300 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50", className)}>
      {box}
      {label}
    </label>
  );
}

export interface RadioCardOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

/**
 * A small set of exclusive choices shown side by side, each with a one-line
 * description — e.g. inherit / on / off, or merge / squash / rebase. Native
 * radios: arrow keys move between them. The chosen card gets a brighter
 * border and fill, not ember.
 */
export function RadioCards({
  value,
  onValueChange,
  options,
  name,
  columns,
  className,
  "aria-label": ariaLabel,
  "aria-describedby": describedBy,
  "aria-labelledby": labelledBy,
  id,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: RadioCardOption[];
  name?: string;
  /** Default: as many as there are options, up to 3; stacks on a phone. */
  columns?: 1 | 2 | 3 | 4;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-labelledby"?: string;
  id?: string;
}) {
  const auto = useId();
  const group = name ?? auto;
  const cols = columns ?? Math.min(3, options.length);
  return (
    <div
      role="radiogroup"
      id={id}
      aria-label={ariaLabel}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={cn(
        "grid grid-cols-1 gap-2",
        cols === 2 && "sm:grid-cols-2",
        cols === 3 && "sm:grid-cols-3",
        cols === 4 && "sm:grid-cols-2 lg:grid-cols-4",
        className,
      )}
    >
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "relative flex cursor-pointer gap-2.5 rounded-md border border-zinc-800 bg-zinc-900/40 px-3 py-2.5 transition-colors hover:border-zinc-700",
            "has-[:checked]:border-zinc-500 has-[:checked]:bg-zinc-800/60",
            "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-zinc-950",
            "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
          )}
        >
          <input
            type="radio"
            name={group}
            value={o.value}
            checked={value === o.value}
            disabled={o.disabled}
            onChange={() => onValueChange(o.value)}
            className="peer sr-only"
          />
          {/* Radio mark: ring, filled dot when chosen. */}
          <span
            aria-hidden
            className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-zinc-600 bg-zinc-900 peer-checked:border-zinc-200 after:size-1.5 after:rounded-full after:bg-zinc-100 after:opacity-0 peer-checked:after:opacity-100"
          />
          <span className="min-w-0">
            <span className="block text-body font-medium text-zinc-200">{o.label}</span>
            {o.description && <span className="block text-row text-zinc-500">{o.description}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}
