---
name: fouine
description: Marten-warm dark ops dashboard — one ember accent on warm charcoal.
colors:
  ember-500: "oklch(0.7 0.16 55)"
  ember-400: "oklch(0.76 0.15 60)"
  ember-300: "oklch(0.82 0.11 66)"
  ember-800: "oklch(0.42 0.1 50)"
  ember-900: "oklch(0.33 0.075 51)"
  ember-950: "oklch(0.25 0.05 52)"
  background: "oklch(0.16 0.008 66)"
  surface: "oklch(0.2 0.008 68)"
  surface-raised: "oklch(0.27 0.008 70)"
  border: "oklch(0.27 0.008 70)"
  foreground: "oklch(0.95 0.008 85)"
  muted-text: "oklch(0.68 0.007 75)"
  quiet-label: "oklch(0.58 0.007 72)"
  danger: "oklch(0.55 0.16 25)"
  surface-opaque: "oklch(0.176 0.008 67)"
  status-running: "oklch(0.76 0.15 60)"
  status-done: "oklch(0.765 0.177 163.2)"
  status-failed: "oklch(0.704 0.191 22.2)"
  status-skipped: "oklch(0.746 0.16 232.7)"
  status-pending: "oklch(0.58 0.007 72)"
  live: "oklch(0.8 0.17 145)"
typography:
  meta:
    fontFamily: "system-ui, -apple-system, sans-serif"
    fontSize: "11px"
    lineHeight: "16px"
  row:
    fontFamily: "system-ui, -apple-system, sans-serif"
    fontSize: "13px"
    lineHeight: "20px"
  headline:
    fontFamily: "system-ui, -apple-system, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    letterSpacing: "-0.025em"
  title:
    fontFamily: "system-ui, -apple-system, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    letterSpacing: "-0.025em"
  body:
    fontFamily: "system-ui, -apple-system, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "system-ui, -apple-system, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    letterSpacing: "0.05em"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  full: "9999px"
spacing:
  gutter: "16px"
  row-y: "10px"
  content-width: "1152px"
  form-width: "720px"
  page: "28px"
  group: "10px"
  card: "24px"
  row: "10px 16px"
components:
  button-primary:
    backgroundColor: "{colors.ember-500}"
    textColor: "{colors.background}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.ember-400}"
    textColor: "{colors.background}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.muted-text}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  input-text:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    padding: "4px 12px"
    height: "36px"
  status-skipped:
    backgroundColor: "oklch(0.29 0.066 243 / 0.3)"
    textColor: "oklch(0.828 0.111 230.3 / 0.8)"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  switch-on:
    backgroundColor: "oklch(0.88 0.006 82)"
    rounded: "{rounded.full}"
    size: "36px 20px"
  kbd:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted-text}"
    rounded: "{rounded.sm}"
    padding: "0 4px"
    height: "18px"
  badge-running:
    backgroundColor: "{colors.ember-950}"
    textColor: "{colors.ember-300}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  nav-active:
    backgroundColor: "{colors.ember-950}"
    textColor: "{colors.ember-300}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  chip-trigger:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.muted-text}"
    rounded: "{rounded.md}"
    padding: "2px 6px"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "14px 16px"
---

# Design System: fouine

## Overview

**Creative North Star: "marten warm"**

A fouine is a stone marten — warm brown coat, cream throat — and the UI leans into that instead of the dev-tool-blue reflex. This is a product UI, a tool that serves the task: a developer glances at it between a terminal and a PR tab to check review status, then leaves. Dark, always. It lives next to a terminal, so it behaves like one: dense, quiet, tabular, no ceremony.

One family of warm charcoal neutrals carries every surface; a single ember accent marks the few things that are alive or actionable. Status is read at a glance from a fixed color grammar, never from decoration. Cards earn their place — sibling stats share one divided container rather than repeating card chrome. Motion is reserved for liveness: a running dot breathes, a skeleton shimmers while data loads, nothing else moves.

**Key Characteristics:**
- Dark-only warm charcoal, never pure black or white.
- One ember accent with a closed usage list; rarity is the point.
- Compact Operate-mode density: small rows, tight paddings, tabular numbers everywhere.
- Flat app surfaces with tonal layering and borders; shadows belong to floating overlays only.
- Status grammar fixed: ember = running, emerald = completed, red = failed, neutral = pending.

## Colors

Warm-tinted charcoal neutrals with a single amber-orange ember accent — the throat-to-coat gradient of a stone marten. All tokens live in `apps/web/src/global.css` under `@theme`: the `zinc-*` scale is remapped warm (hue ~66–85) so one change recolors every page, and the shadcn semantic vars (`primary`, `ring`, `accent`) point at ember.

### Primary
- **Ember** (oklch(0.7 0.16 55)): the single accent. Running reviews, links, primary actions, focus ring, active nav — and nothing else.

### Neutral
- **Warm Charcoal Background** (oklch(0.16 0.008 66)): page background; never pure black.
- **Warm Surface** (oklch(0.2 0.008 68)): cards, panels, list containers at 40–50% opacity over background.
- **Raised Surface** (oklch(0.27 0.008 70)): hovers, chips, dividers, borders — one warm step above surface.
- **Warm Foreground** (oklch(0.95 0.008 85)): primary text; never pure white.
- **Muted Text** (oklch(0.68 0.007 75)): secondary text, values in quiet contexts.
- **Quiet Label** (oklch(0.58 0.007 72)): section labels, stat labels, timestamps — always dimmer than the values they name.
- **Alarm Red** (oklch(0.55 0.16 25)): failure surfaces only (failed badges, needs-you panels, danger stats).
- **Opaque Surface** (`bg-surface`, oklch(0.176 0.008 67)): the panel surface as one solid colour, for StatStrip cells and sticky table headers that can't stack a translucent layer.

### Status
Status colours are `@theme` tokens (`bg-status-running`, `-done`, `-failed`, `-skipped`, `-pending`, and `bg-live`) and are read only through `components/status.tsx` — screens never pick a status colour themselves.
- **Running** — ember-400, the breathing dot (`pulse-running`).
- **Done** — emerald-400.
- **Failed** — red-400.
- **Skipped** — sky-400, muted (70% dot, sky wash at 30%). Nothing ran; cool and quiet, never the pending grey.
- **Pending** — zinc-500.
- **Live** — a separate green (hue 145) for SSE connection health only.

### Named Rules
**The One Ember Rule.** Ember appears only for running work, links, primary actions, the focus ring, and active nav. Never decoration, never success. The one recorded exemption is the ember logo square — the brand mark, not a UI state.
**The Two Greens Rule.** Emerald (`status-done`) means run outcome (completed); the `live` green means SSE connection health, shown only by LiveIndicator in the shell footer. Distinct meanings, never interchangeable. Red means failed and zinc means pending in both grammars, unchanged.
**The Fixed Order Rule.** Chart series take hues in fixed order — ember first, then sky, amber, violet, zinc-as-neutral — and the order is load-bearing, not cosmetic: adjacent ramp entries were contrast-checked (worst adjacent pair ΔE 19.7 under deuteranopia). Never reorder without re-running the palette check. Past the end of the ramp, fold the rest into one "Other" bucket painted zinc; never wrap the index. Screens get this from one helper, `foldCategories(entries)` in `components/charts/colors.ts` (exported from `@/components/charts`), which sorts, assigns `CATEGORY_COLORS` and folds — never `CATEGORY_COLORS[i % length]` by hand. (These are Tailwind class-string tokens, not `@theme` tokens — documented here and in the sidecar, not the frontmatter.)
**The Severity Rule.** Finding severity is blocking = red, question = amber, nit = muted zinc — the same mapping in the review view, the stats mix bars, and the severity pills.

## Typography

**Display Font:** system-ui, -apple-system, sans-serif (with sans-serif fallback)
**Body Font:** system-ui, -apple-system, sans-serif (with sans-serif fallback)
**Label/Mono Font:** ui-monospace stack, for repo names, ids, costs, and CLI tokens like `/fouine`

**Character:** One system family carries everything; hierarchy comes from weight and scale, never from a second typeface. Numbers are always tabular so costs, durations, and counts line up in rows and strips.

### Scale
Six named steps, `@theme` `--text-*` tokens, used instead of one-off `text-[0.7rem]` sizes (`cn` knows them, so they merge correctly):
`text-meta` 11px (chips, kbd, column headers) · `text-label` 12px (section/stat labels, secondary row text, timestamps) · `text-row` 13px (list-row primary text, table cells, hints) · `text-body` 14px (prose, inputs, buttons) · `text-title` 18px (settings section titles) · `text-headline` 24px (page titles, stat values).

### Hierarchy
- **Headline** (bold 700, 24px, tight tracking): page titles (`Dashboard`, `Agents`, `Settings`).
- **Title** (semibold 600, 18px, tight tracking): card titles in settings and settings-like surfaces.
- **Body** (regular 400, 14px, relaxed line-height): descriptions, list text, empty-state copy.
- **Label** (medium 500, 12px, wide tracking, uppercase): section labels (`Agents`, `Running now`, `Cost · last 30d`) and stat labels — always quiet (zinc-500), values stay brighter than labels.
- **Mono** (13–14px, repo names / ids / CLI tokens): identity strings, never prose.

### Named Rules
**The Tabular Rule.** Every number, cost, duration, and timestamp renders `tabular-nums` — stats, table cells, badges, time-ago stamps, no exceptions.
**The Quiet Label Rule.** Labels stay quiet (zinc-500 small-caps) and values stay brighter than their labels — stat values in zinc-100/ember-300/red-300 over zinc-500 names, section labels in zinc-500 over brighter content.

## Layout

Pages are single-column content blocks (`space-y-7`, 28px between sections) inside a shell: desktop left sidebar (w-56, 224px) plus scrolling main with roomy content padding (16px mobile, 32px desktop); mobile collapses to a top header and a fixed 5-item bottom tab bar with safe-area padding (Ask and Settings move to the header), and content carries bottom clearance for the bar. Every screen centres in `max-w-content`. Chat is the deliberate exception — it owns its vertical space with an internal scroll viewport and a stuck composer instead of letting main scroll.

Sibling stats live in one bordered container with internal dividers (`divide-x`/`divide-y`), wrapping to two columns on small screens. List rows are compact (`px-4 py-2.5`) with a fixed-width badge cell (w-28, fits "completed") so every title block shares one left edge; metadata (trigger chip, model, cost, time-ago) right-aligns in fixed-width tabular columns and hides progressively on narrow screens. Panels pair a small-caps label with a bordered body (`space-y-2.5`, 10px label-to-body gap); the agents page spreads summary stats across the row on wide viewports and lets them wrap left on narrow ones.

Widths and rhythm are tokens: page bodies sit in `max-w-content` (72rem), settings forms in `max-w-form` (720px); every list and table row is `px-gutter py-row` (16px / 10px).

### Named Rules
**The One Container Rule.** Sibling stats live in ONE bordered container with internal dividers, never repeated cards. No nested cards — a card inside a card is always wrong.

## Elevation & Depth

Depth comes from tonal layering and 1px warm borders, not shadows: background → translucent surface (`bg-zinc-900/40`) → raised hover (`bg-zinc-800/40`–`/60`) → chip (`bg-zinc-800/80`). Attention states tint the whole container instead of lifting it — the running panel is ember-bordered on an ember wash (`border-ember-800/50 bg-ember-950/25`), the needs-you panel red-bordered on a red wash.

Shadows exist but only on the floating layer: inputs carry a faint `shadow-sm`, popovers/dialogs/dropdowns/chart tooltips use `shadow-md`, dialogs and dropdown menus reach `shadow-lg`. App surfaces — cards, panels, rows, stat strips — are always shadow-free.

### Named Rules
**The Flat Field Rule.** App surfaces are flat at rest: tonal layering plus borders, no shadows. Shadows appear only on floating overlays (popover, dialog, dropdown, tooltip) and the small input inset — never on a card, panel, or row.

## Shapes

Gently rounded rects throughout: containers, cards, and panels at 8px (`rounded-lg`); buttons, inputs, chips, and nav items at 6px (`rounded-md`); status pills fully round (`rounded-full`); severity pills softly squared (bordered, 4–6px). Borders are hairline warm zinc, often translucent (`border-zinc-800/70`–`/80`); error and empty states use dashed borders to read as non-content. Geometry stays rectilinear — the only circles are status dots (6px) and the ember logo square (28px, 6px radius).

## Components

### Buttons
- **Shape:** gently rounded rects (6px radius), medium weight 14px text.
- **Primary:** ember fill (`bg-ember-500`) with near-black text, padding 8px 16px; hover lifts to ember-400. The only ember button — one primary action per surface.
- **Hover / Focus:** color transitions plus a subtle press scale (`active:scale-[0.96]`, disabled for reduced motion); focus is always the 2px ember ring with offset, enforced globally so the browser's blue outline never shows.
- **Secondary / Ghost / Tertiary:** outline (transparent, zinc-700 border, hover zinc-800 fill) for Retry/Re-run affordances; ghost (transparent, zinc-400 text) for nav-adjacent and icon actions; destructive (deep red fill) reserved for Stop.

- **Naming:** the action that runs a failed run again is **Retry**, everywhere (button, `r` hotkey, toasts). Not "Re-run".
- **Variant budget:** primary (one per surface), outline (Retry, secondary actions), ghost (icon and nav-adjacent), destructive (Stop only). Nothing else.
- **Disabled:** a muted look of its own, not half opacity: primary and destructive drop to a raised neutral fill (`zinc-800`) with quiet `zinc-500` text, so a disabled primary carries no ember; outline and ghost dim their text to `zinc-600`. Screens never restyle disabled locally.
- **As a link:** `<Button asChild>` around a router `<Link>` or an `<a>` for actions that navigate (Open on GitHub, All repos). Never hand-roll button classes on an anchor.

### Chips (`components/status.tsx`)
- **StatusPill** `{status, label?, size?: "sm"|"md"}` — the single way to draw a run status: fully round, dot + label (`px-2 py-0.5`, 12px medium, tabular, inset ring). Running = ember wash + breathing dot; completed = emerald; failed = red; skipped = sky, muted; pending = zinc. `StatusDot {status}` is the bare 6px dot with an accessible name. `ui/badge` now delegates here.
- **SeverityTag** `{severity}` — squared (4px), bordered, no dot: blocking red, question amber, nit zinc.
- **AgentChip** `{trigger? | agent?}` and **TriggerChip** `{trigger}` — flat muted rects (`bg-zinc-800/80`, 11px; agent zinc-300, trigger zinc-400, `/fouine` in mono).
- **State:** the running dot is the only breathing element on a quiet page (`pulse-running`, 1.4s).

### Page header (`components/page-header.tsx`)
`PageHeader {title, mono?, back?: {to, label}, meta?, status?, actions?}`. Two groups, never three: left is identity (24px title, status right beside it, one quiet 13px meta line under), right is actions. Wraps on narrow screens with actions dropping under the title; nothing floats in the middle. Every page uses it — no hand-rolled `<h1>`.

### Panels (`components/panel.tsx`)
`Panel {label?, count?, actions?, tone?: "default"|"running"|"alarm", padded?, divided?}` replaces every hand-rolled `rounded-lg border border-zinc-800`. Flush by default (lists and tables run edge to edge), `padded` for prose. `running` = ember border on ember wash, `alarm` = red border on red wash, only while the state holds. `SectionLabel {count?, actions?}` is the small-caps label on its own.

### Stat strip (`components/stat.tsx`)
`StatStrip {cols?}` holds `Stat`s in one container; cells are divided by hairlines that stay continuous however the grid wraps (2 columns on a phone). Labels have a fixed height so values share a baseline.

### Run rows (`components/run-row.tsx`)
`RunRow` / `RunList` are the only run row. Fixed cells in fixed order: status (6rem, `STATUS_COL`) · repo#PR + title · agent · model · cost · duration (ticks while running) · time-ago · inline action. Model drops below lg, cost and duration below md. Below sm the row stacks instead of squeezing: status dot + title, then repo#PR · agent · time as a meta line, and the action column goes (phones retry from the run page). A missing model or duration renders a quiet dash so edges stay aligned; a missing cost leaves its cell empty. Lists on one page that should line up (the Inbox's Running now and Needs you) all pass `actionFor`, returning null where there is no action, so they reserve the same column. `search` (e.g. `{ from: "/" }`) rides on every row link so the run page's Back returns to the list it came from. Keyboard: j/k (then ↑/↓) select and focus the row, Enter opens, `r` retries a failed row; the selected row takes the hover fill plus an inset ember focus ring.

### Tables (`components/data-table.tsx`)
`DataTable {columns, rows, rowKey, onRowClick?, stickyHeader?}` over `ui/table`: 11px small-caps headers, `px-gutter py-row` cells, numeric columns right-aligned and tabular (header included). Below sm it becomes stacked rows (primary column as heading, the rest as label/value pairs) instead of a sideways scroll.

### Empty, error, loading (`components/empty-state.tsx`)
- **EmptyState** `{title, hint?, icon?, action?, framed?, compact?}` — icon, one line, the exact next step. Dashed border when standalone, `framed={false}` inside a Panel.
- **ErrorState** `{title?, cause?, remedy?, onRetry?, retrying?}` — red alert icon, the cause in mono, the remedy, an outline Retry. Dashed red-tinted border.
- **RowSkeleton** `{rows?}` — shaped like RunRow, so loading → loaded doesn't jump.

### Keyboard (`lib/hotkeys.ts`, `components/kbd.tsx`, `components/shortcut-sheet.tsx`)
`useHotkey(keys, handler, {label?, group?, enabled?, allowInInputs?})` with `"g i"` sequences and `"mod+k"` modifiers; `useListNavigation(items, {onOpen, onRetry, getKey})`. A thin wrapper over TanStack Hotkeys (`@tanstack/react-hotkeys`): the library skips text fields, matches modifiers exactly (so Ctrl/⌘/Alt-held keys stay with the browser) and gives the key that continues a started sequence to that sequence, never to a single-key hotkey (`g r` on Runs navigates, it doesn't retry). `useSuspendHotkeys(open)` activates an exclusive scope; an open Radix or native dialog also suspends hotkeys, checked on each key press. Labelled hotkeys list themselves in the `?` sheet (read from the library's registrations; `useShortcutHint` adds keys bound elsewhere). In the chat composer, Escape blurs the field so the shortcuts work again. `Kbd {keys}` draws a key cap (sequences as two caps with "then").

### Cards / Containers
- **Corner Style:** gently rounded (8px).
- **Background:** translucent warm surface (`bg-zinc-900/40`–`/50`), settings cards slightly more solid with 24px padding.
- **Shadow Strategy:** none — see Elevation; borders do the work.
- **Border:** 1px warm zinc (`border-zinc-800`), ember- or red-tinted for the running and needs-you attention panels.
- **Internal Padding:** stats and agent sections `px-4 py-3.5`; rows `px-4 py-2.5`; settings cards `p-6`.

### Inputs / Fields (`components/form.tsx`)
- **Style:** flat dark fields (`bg-zinc-900`, zinc-700 border, 6px radius, 36px height, 14px text, zinc-500 placeholder), faint inset shadow only. Selects share it exactly (`Select {value, onValueChange, options}`, Radix underneath, `""` allowed as a value) — no browser-default `<select>`.
- **Field** `{label, hint?, error?, layout?: "stack"|"row"}` wraps any one control and wires id, `aria-describedby`, `aria-invalid`. The child may be a plain layout element around the control (an input and its button in a `<div>`): only the control is wired, never the wrapper. `row` puts the control on the right (switches, short selects).
- **Choice controls:** `Switch`, `Checkbox`, `RadioCards` are real native inputs, visually replaced. Selection is bright neutral (zinc-200 track, zinc-500 card border), never ember — ember stays for running work and actions.
- **Focus:** the global 2px ember ring — same as every other focusable, never a border-color shift alone.
- **Error / Disabled:** invalid controls take the destructive border and a red 13px error line; disabled controls halve opacity and drop pointer events.

### Settings layout (`components/settings-layout.tsx`)
`SettingsLayout {sections: {id, label}[]}` + `SettingsSection {id, title, description?, actions?}`: a sticky section index on the left with scroll-spy (active = quiet neutral fill, not ember), sections in the 720px form column, ids as URL hashes. Below lg the index becomes a sticky, horizontally scrolling strip.

### Live indicator (`components/live-badge.tsx`)
`LiveIndicator {status}` — 6px dot + 11px label, live green, reconnecting amber, error red. Lives in the shell footer only; pages don't draw their own.

### Navigation & shell (`components/shell.tsx`, `routes/__root.tsx`)
- **Seven destinations, one order, everywhere:** Inbox `/` · Runs `/runs` · Repos `/repos` · Agents `/agents` · Insights `/insights/*` · Ask `/chat` · Settings `/settings`. The sidebar, the mobile bar, the palette and the `?` sheet all read the one `NAV` list in `components/shell.tsx`; nothing else defines a page list.
- **Sidebar (md and up):** 224px, logo on top, then a quiet "Jump to… ⌘K" field that opens the palette, then the seven items. Items are 32px rows (`text-row`, 15px icons, 6px radius); active is the ember fill + ember text (`bg-ember-950/40 text-ember-300`), never a side stripe; hover warms to zinc-100 on a zinc-800 wash. The right slot of a row carries its count at rest and swaps to its `g` chord (`Kbd`) on hover or keyboard focus, so the chords are discoverable without crowding the column. Runs shows the in-flight count (ember breathing dot, ember number: running work, earned); Inbox shows the needs-you count (small red wash). Both come from the inbox query (`queryKeys.inbox()`), refreshed by the shared event stream — no endpoint of their own.
- **Sidebar footer:** install / sign-out rows when they apply, then one line: `LiveIndicator` (the only live marker in the app) on the left, a quiet `? shortcuts` hint on the right.
- **Mobile (below md):** a top header (logo + LiveIndicator, then 44px icon buttons for install, search/palette, Ask and Settings) and a fixed 5-column bottom bar — Inbox, Runs, Repos, Agents, Insights. Targets are at least 44×56px, labels `text-meta` (11px), 20px icons, ember active text with no fill. Counts become a 8px dot on the icon (ember breathing for in flight, red for needs you). Ask and Settings live in the header because five tabs is the most a 375px bar holds at that size. Header and bar both pad for safe areas (top, bottom, left, right); content carries bottom clearance for the bar.
- **Content column:** every screen sits in `mx-auto max-w-content`, padded 16px (mobile) / 32px (desktop). Ask (`/chat`) is the one full-height route (`FULL_HEIGHT_ROUTES`, exact pathname): internal scroll, stuck composer. Build is a normal scrolling page.
- **Insights tabs (`components/insights-tabs.tsx`):** `/insights` is a layout route; a small segmented control (Stats / Build) sits above whichever screen is open. Chat is not a tab: it is the Ask page, with its own nav item. Real sub-routes, not `?tab=`, so each keeps its URL state. The selected tab is neutral (zinc-800 fill, zinc-100 text) — ember already marks Insights in the nav.
- **Retired URLs** redirect client-side (`beforeLoad`, `replace`), search params kept: `/reviews[/$id]` → `/runs[/$id]`, `/repos/$o/$n/pr/$n` → `/runs?repo=$o/$n&pr=$n`, `/stats|/build` → `/insights/…`, `/insights` → `/insights/stats`, `/insights/chat` → `/chat`. Never server-side, so the `/repos/` SPA fallback for dotted repo names keeps working.

### Keyboard contract
- **Global:** `⌘K` / `Ctrl K` palette · `g i` Inbox · `g r` Runs · `g p` Repos · `g a` Agents · `g n` Insights · `g c` Ask · `g s` Settings · `?` shortcut sheet. The shell binds the chords once (`useNavHotkeys`) with labels, so they list themselves in the sheet.
- **Lists** (Inbox, Runs, repo Runs tab, Agents recent runs): `j`/`k` (then ↑/↓) move, Enter opens, `r` retries the selected row only if it failed (`useListNavigation`).
- **Inert** while focus is in an input, textarea, select or contenteditable; when Ctrl, ⌘ or Alt is held; and while any dialog or the palette is open (the palette calls `useSuspendHotkeys`).
- **Palette:** the seven pages first, each with its chord; then actions on live runs from the inbox query — "Retry last failed run", Retry for each failed run, Stop for each in-flight run; then repos, repo settings, and runs by title/repo. Typing a number offers "Open run #n" (`/runs/$id`); any other text (2+ chars) ends the list with "Ask fouine: …", which opens `/chat?q=…` — the page sends it once, then drops `q` from the URL.

### List Rows
- **Style:** full-row links (`flex items-center gap-3 px-4 py-2.5`) with a fixed-width badge cell, truncating mono identity, and right-aligned tabular metadata; hover warms the row. Failed rows pair with an outline Retry button.
- **States:** loading renders shape-matched skeleton rows (same padding, pulsing zinc bars, reduced-motion-safe); empty renders a centered icon + guidance (`Inbox`, zinc-700) with the exact next action (`/fouine`); errors render a dashed-border box with a Retry button — never a bare message.

### Chart Panels
- **Style:** small-caps zinc-500 label over a bordered translucent body; empty windows render the inbox empty state (an empty range is a normal answer, not a broken chart), loading renders pulsing bars. Distribution mixes are 8px rounded bars with dot legends; the cost trend paints bars in translucent ember-500 warming to ember-400 on hover.

## Do's and Don'ts

### Do:
- **Do** keep ember rare — five closed uses (running, links, primary actions, focus ring, active nav) plus the logo mark. Selected rows, checked switches and active settings sections are neutral.
- **Do** use the six named type steps (`text-meta` … `text-headline`), never `text-[0.7rem]`.
- **Do** render every number, cost, and duration in `tabular-nums`.
- **Do** group sibling stats in one divided container, never repeated cards.
- **Do** keep labels quieter than values (zinc-500 labels under brighter content).
- **Do** use the fixed chart hue order (ember, sky, amber, violet, zinc-neutral) and fold overflow into "Other".
- **Do** give every loading, empty, and error state its designed shape — skeleton rows, inbox empty state, dashed error box with Retry.
- **Do** respect reduced motion: kill the pulse, ping, and press-scale (global.css zeroes every animation and transition under `prefers-reduced-motion`).

### Don't:
- **Don't** use pure black (`#000`) or pure white (`#fff`) — the warmest dark is background, the brightest light is foreground.
- **Don't** use gradient text, glassmorphism, or side-stripe accents — active nav is a fill, not a border.
- **Don't** let ember double as success — completed is emerald, always.
- **Don't** confuse the two greens — emerald run outcome vs. the `live` green of connection health are different meanings.
- **Don't** hand-roll a run row, a page header, a bordered box or an empty state — the components exist.
- **Don't** shadow a card, panel, or row — shadows belong to floating overlays only.
- **Don't** choreograph page loads — the only motion is liveness (pulse), loading (skeleton shimmer), and the session streaming ping.
- **Don't** nest cards or invent one-off token formats — reuse the zinc/ember scales and the shadcn semantic vars.
