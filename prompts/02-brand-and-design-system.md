# Prompt 02 — Brand Identity and Design System (Phase 0A)

## Objective

Create the MicroLab 8086 visual identity and foundational design system. This is the first implementation task.

**Do not build the CPU emulator, assembler, circuit editor, or simulation engines in this phase.** Use static content and clearly identified mock data only where necessary to demonstrate the design system.

## Brand direction

Name: **MicroLab 8086**  
Tagline: **Understand Every Instruction. Visualize Every Connection.**

Brand character: professional, modern, technical, educational, precise, minimal, and friendly to engineering students.

Create an original logo concept combining a microprocessor/chip motif with an abstract letter M or circuit traces. Make it work as a compact icon and a horizontal wordmark. Implement it as SVG or CSS; do not depend on an external logo image.

## Color requirements

Use the provided lime-green OKLCH system as the primary color. Preserve these values. The theme below is the source of truth; correct only clear mapping mistakes, such as mapping `--color-card-foreground` to `--card` instead of `--card-foreground`.

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";

@custom-variant dark (&:is(.dark *));

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --font-sans: var(--font-sans);
  --font-mono: var(--font-geist-mono);
  --font-heading: var(--font-sans);
  --color-sidebar-ring: var(--sidebar-ring);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar: var(--sidebar);
  --color-chart-5: var(--chart-5);
  --color-chart-4: var(--chart-4);
  --color-chart-3: var(--chart-3);
  --color-chart-2: var(--chart-2);
  --color-chart-1: var(--chart-1);
  --color-ring: var(--ring);
  --color-input: var(--input);
  --color-border: var(--border);
  --color-destructive: var(--destructive);
  --color-accent-foreground: var(--accent-foreground);
  --color-accent: var(--accent);
  --color-muted-foreground: var(--muted-foreground);
  --color-muted: var(--muted);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-secondary: var(--secondary);
  --color-popover-foreground: var(--popover-foreground);
  --color-popover: var(--popover);
  --color-card-foreground: var(--card-foreground);
  --color-card: var(--card);
  --radius-sm: calc(var(--radius) * 0.6);
  --radius-md: calc(var(--radius) * 0.8);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 1.4);
  --radius-2xl: calc(var(--radius) * 1.8);
  --radius-3xl: calc(var(--radius) * 2.2);
  --radius-4xl: calc(var(--radius) * 2.6);
}

:root {
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.148 0.004 228.8);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.148 0.004 228.8);
  --primary: oklch(0.841 0.238 128.85);
  --primary-foreground: oklch(0.405 0.101 131.063);
  --secondary: oklch(0.967 0.001 286.375);
  --secondary-foreground: oklch(0.21 0.006 285.885);
  --muted: oklch(0.963 0.002 197.1);
  --muted-foreground: oklch(0.56 0.021 213.5);
  --accent: oklch(0.841 0.238 128.85);
  --accent-foreground: oklch(0.405 0.101 131.063);
  --destructive: oklch(0.577 0.245 27.325);
  --border: oklch(0.925 0.005 214.3);
  --input: oklch(0.925 0.005 214.3);
  --ring: oklch(0.723 0.014 214.4);
  --chart-1: oklch(0.897 0.196 126.665);
  --chart-2: oklch(0.768 0.233 130.85);
  --chart-3: oklch(0.648 0.2 131.684);
  --chart-4: oklch(0.532 0.157 131.589);
  --chart-5: oklch(0.453 0.124 130.933);
  --radius: 0.625rem;
  --sidebar: oklch(0.987 0.002 197.1);
  --sidebar-foreground: oklch(0.148 0.004 228.8);
  --sidebar-primary: oklch(0.648 0.2 131.684);
  --sidebar-primary-foreground: oklch(0.986 0.031 120.757);
  --sidebar-accent: oklch(0.963 0.002 197.1);
  --sidebar-accent-foreground: oklch(0.218 0.008 223.9);
  --sidebar-border: oklch(0.925 0.005 214.3);
  --sidebar-ring: oklch(0.723 0.014 214.4);
  --background: oklch(1 0 0);
  --foreground: oklch(0.148 0.004 228.8);
}

.dark {
  --background: oklch(0.148 0.004 228.8);
  --foreground: oklch(0.987 0.002 197.1);
  --card: oklch(0.218 0.008 223.9);
  --card-foreground: oklch(0.987 0.002 228.8);
  --popover: oklch(0.218 0.008 223.9);
  --popover-foreground: oklch(0.987 0.002 228.8);
  --primary: oklch(0.768 0.233 130.85);
  --primary-foreground: oklch(0.405 0.101 131.063);
  --secondary: oklch(0.274 0.006 286.033);
  --secondary-foreground: oklch(0.985 0 0);
  --muted: oklch(0.275 0.011 216.9);
  --muted-foreground: oklch(0.723 0.014 214.4);
  --accent: oklch(0.768 0.233 130.85);
  --accent-foreground: oklch(0.405 0.101 131.063);
  --destructive: oklch(0.704 0.191 22.216);
  --border: oklch(1 0 0 / 10%);
  --input: oklch(1 0 0 / 15%);
  --ring: oklch(0.56 0.021 213.5);
  --chart-1: oklch(0.897 0.196 126.665);
  --chart-2: oklch(0.768 0.233 130.85);
  --chart-3: oklch(0.648 0.2 131.684);
  --chart-4: oklch(0.532 0.157 131.589);
  --chart-5: oklch(0.453 0.124 130.933);
  --sidebar: oklch(0.218 0.008 223.9);
  --sidebar-foreground: oklch(0.987 0.002 197.1);
  --sidebar-primary: oklch(0.768 0.233 130.85);
  --sidebar-primary-foreground: oklch(0.274 0.072 132.109);
  --sidebar-accent: oklch(0.275 0.011 216.9);
  --sidebar-accent-foreground: oklch(0.987 0.002 216.9);
  --sidebar-border: oklch(1 0 0 / 10%);
  --sidebar-ring: oklch(0.56 0.021 213.5);
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground;
  }
  html {
    @apply font-sans;
  }
}

@layer utilities {
  ::-webkit-scrollbar {
    width: calc(var(--spacing) * 2);
    background: transparent;
  }
  ::-webkit-scrollbar-track {
    background: transparent;
  }
  ::-webkit-scrollbar-thumb {
    background-color: var(--color-border);
    border-radius: 9999px;
    border: 2px solid transparent;
    background-clip: padding-box;
    transition: background-color 0.15s ease;
    opacity: 0.8;
  }
  ::-webkit-scrollbar-thumb:hover {
    background-color: color-mix(in oklab, var(--color-border) 60%, transparent);
  }
}
```

Ensure font variables are actually defined by the installed font setup. Do not reference undefined CSS variables. Verify that the Tailwind v4 and shadcn/ui theme mappings compile in the current project.

## UI foundation

Use shadcn/ui as the primary component foundation. Install/configure only what is needed and follow the current project-compatible shadcn setup. Use Lucide React icons.

Create consistent tokens/variants for:

- Buttons: primary, secondary, outline, ghost, destructive.
- Cards and panels.
- Inputs, selects, textareas.
- Badges and status indicators.
- Dialogs, dropdowns, tooltips, popovers, tabs.
- Sidebar and separators.
- Focus, hover, pressed, disabled, loading, and error states.

Use a clear typographic scale and spacing system. Use Geist or a similar sans-serif and Geist Mono for code/technical values.

## Theme behavior

- Dark mode is the default for the engineering workspace.
- Light mode must be fully supported.
- Theme preference should persist as a small user preference.
- Avoid a flash of the wrong theme where feasible.
- Ensure adequate contrast and visible keyboard focus in both themes.

## Deliverables

1. Original SVG/CSS logo and wordmark component.
2. Global theme stylesheet using the provided tokens.
3. Working shadcn/ui foundation.
4. Reusable theme toggle and theme provider/store as appropriate.
5. A small design-system showcase route or development page demonstrating core components and both themes.
6. Brief design-token documentation.

## Acceptance criteria

- App starts and production build succeeds.
- The lime primary accent and neutral palette match the specification.
- Light and dark themes both work.
- Typography and component variants are consistent.
- No undefined font/token variables or broken Tailwind mappings.
- No CPU or circuit simulation logic has been added.
