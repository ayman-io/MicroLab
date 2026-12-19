# MicroLab 8086 — Design Tokens (Phase 0A)

Source of truth: `src/index.css` (derived from `prompts/02-brand-and-design-system.md`).

## Typography

- **Sans / Heading**: `Geist` (`--font-geist-sans`, mapped to `--font-sans` and `--font-heading`)
- **Monospace**: `Geist Mono` (`--font-geist-mono`, mapped to `--font-mono`)

## Color Tokens (OKLCH)

| Token | Light | Dark (default) | Purpose |
| --- | --- | --- | --- |
| `--background` | `oklch(1 0 0)` | `oklch(0.148 0.004 228.8)` | App root background |
| `--foreground` | `oklch(0.148 0.004 228.8)` | `oklch(0.987 0.002 197.1)` | Primary text |
| `--card` | `oklch(1 0 0)` | `oklch(0.218 0.008 223.9)` | Panels, cards, dialogs |
| `--primary` | `oklch(0.841 0.238 128.85)` | `oklch(0.768 0.233 130.85)` | Lime accent, primary CTAs, brand mark |
| `--primary-foreground` | `oklch(0.405 0.101 131.063)` | `oklch(0.405 0.101 131.063)` | Foreground on lime primary |
| `--secondary` | `oklch(0.967 0.001 286.375)` | `oklch(0.274 0.006 286.033)` | Secondary surfaces |
| `--muted` | `oklch(0.963 0.002 197.1)` | `oklch(0.275 0.011 216.9)` | Muted containers, tab tracks |
| `--muted-foreground` | `oklch(0.56 0.021 213.5)` | `oklch(0.723 0.014 214.4)` | Supporting metadata |
| `--destructive` | `oklch(0.577 0.245 27.325)` | `oklch(0.704 0.191 22.216)` | Error / fault states |
| `--border` | `oklch(0.925 0.005 214.3)` | `oklch(1 0 0 / 10%)` | Borders and separators |
| `--ring` | `oklch(0.723 0.014 214.4)` | `oklch(0.56 0.021 213.5)` | Keyboard focus ring |

## Theme Behavior

- Default theme is `dark` for the engineering workspace.
- User preference persists in `localStorage` under `microlab-theme`.
- Inline head script in `index.html` applies the saved class before first paint to prevent theme flash.

## Radius

- Base `--radius`: `0.625rem` (`sm` through `4xl` computed via multipliers).
