# Bradel — Design System (`DESIGN.md`)

## Direction: Clean Studio Parity (Light-First, Instant Dark Mode)
Mode: **Read + Operate**. Chrome recedes so the document, its tables, diagrams, and screenshots own the viewport.

## Typography
- **UI & Reading Sans:** `Inter` (self-hosted via `@fontsource/inter`, weights 400, 500, 600, 700).
- **Code & Technical Data:** `JetBrains Mono` (self-hosted via `@fontsource/jetbrains-mono`, weights 400, 500).
- **Reading measure:** `72ch` (`max-width: 780px` default, toggleable Wide `1040px` for dense scorecards and side-by-side screenshots).
- **Heading spacing:** Strictly more margin above headings (`2.25em` H2, `1.75em` H3) than below (`0.65em` H2, `0.5em` H3).
- **Tabular numerals:** `font-variant-numeric: tabular-nums` on tables, scores, line numbers, file sizes, and lightbox counters.

## Color Tokens

### Light Theme (Studio Paper — Default)
- `--bg-app`: `#F8F9FB` (chrome, sidebar, tab strip)
- `--bg-canvas`: `#FFFFFF` (primary reading sheet)
- `--bg-subtle`: `#F1F3F7` (code blocks, table headers, hover fills)
- `--bg-elevated`: `#FFFFFF` (popovers, command/find bar)
- `--border-hairline`: `#E3E7EE`
- `--border-strong`: `#CBD2DF`
- `--text-primary`: `#141923` (contrast > 16:1 on white)
- `--text-secondary`: `#4B5568` (contrast > 7.2:1 on white)
- `--text-muted`: `#636E82` (contrast > 5.0:1 on white)
- `--accent`: `#2558D9` (links, active outline item, focus rings; contrast > 5.8:1 on white)
- `--accent-soft`: `#EBF1FF`
- `--selection-bg`: `#D8E4FF`

### Dark Theme (Studio Slate)
- `--bg-app`: `#11141A`
- `--bg-canvas`: `#161A22`
- `--bg-subtle`: `#1E2430`
- `--bg-elevated`: `#202735`
- `--border-hairline`: `#272F3F`
- `--border-strong`: `#39445B`
- `--text-primary`: `#ECEFF5` (contrast > 14:1 on canvas)
- `--text-secondary`: `#B0B9C9` (contrast > 8.5:1 on canvas)
- `--text-muted`: `#8C97AC` (contrast > 5.5:1 on canvas)
- `--accent`: `#6D9BFF` (contrast > 6.5:1 on canvas)
- `--accent-soft`: `#1D2A44`
- `--selection-bg`: `#253A63`

### Alert Callout Surfaces (Full 1px Border + Subtle Tint + Leading SVG Icon — Never a One-Sided Bar)
- **Note:** Blue tint (`#F2F6FF` / `#182338`), full border (`#C7D8FE` / `#2B4069`), icon & label `#1F4EC4` / `#7DA6FF`
- **Tip:** Emerald tint (`#F0FAF5` / `#142921`), full border (`#BCE6D0` / `#245340`), icon & label `#136F46` / `#5FD19B`
- **Important:** Violet tint (`#F6F3FF` / `#221B35`), full border (`#D8CCFA` / `#44346E`), icon & label `#5B38B8` / `#B197FC`
- **Warning:** Amber tint (`#FFF9ED` / `#2D2414`), full border (`#F4DA9C` / `#624B1F`), icon & label `#9A5D08` / `#F3B754`
- **Caution:** Rose tint (`#FFF3F4` / `#30191D`), full border (`#F7C5CA` / `#692C36`), icon & label `#B42334` / `#F47B89`

## Components & Restraint
- All icons from `lucide-react` at consistent `1.6` stroke weight (never emoji or Unicode glyphs as UI icons).
- Lightbox overlay uses a darkened studio backdrop (`rgba(11, 14, 20, 0.88)`) with soft-elevated toolbar, 1:1 / Fit zoom controls, previous/next keyboard stepping, and direct "Open in Folder" / "Copy Path" actions.
- Visible `2px solid var(--accent)` focus rings with `2px` offset on all keyboard-focusable controls.
