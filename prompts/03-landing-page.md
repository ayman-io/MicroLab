# Prompt 03 — Landing Page (Phase 0B)

## Prerequisites

The brand identity and design tokens from `prompts/02-brand-and-design-system.md` must already exist. Read `prompts/00-project-context.md` and follow `prompts/01-gemini-workflow.md`.

## Objective

Build a polished, responsive public landing page for MicroLab 8086 using the approved design system and shadcn/ui.

## Page structure

1. Navigation bar with brand logo, product links, theme toggle, and primary CTA.
2. Hero with the headline: **Write Assembly. Design Circuits. See the Hardware Come Alive.**
3. Supporting description explaining the 8086 + circuit integration concept.
4. Primary CTA: **Start Building**.
5. Secondary CTA: **Explore Features**.
6. A carefully designed product preview showing a believable engineering workspace. Use static mock visuals only; do not imply the simulation is already functional.
7. Core feature section: 8086 Emulator, Assembly & Debugger, Circuit Designer, 8255 Integration, Logic Analyzer, and Learning Tools.
8. How It Works section with a simple three-step explanation.
9. Separate sections highlighting CPU simulation, circuit design, and hardware integration.
10. Learning/education section.
11. Footer with navigation and project information.

## Design direction

- Keep the existing MicroLab brand and OKLCH tokens.
- Aim for a distinctive technical/editorial layout, not a generic SaaS template.
- Use strong typography, deliberate whitespace, subtle grid/circuit motifs, and restrained lime accents.
- Avoid excessive gradients, glow effects, shadows, and decorative animations.
- Use responsive layouts and accessible contrast.
- Respect reduced-motion preferences.

## Behavior

- Navigation links must work.
- CTAs must route to the appropriate existing page or a clearly labeled not-yet-available state.
- Theme toggle must work.
- Mobile navigation must be usable by keyboard and touch.
- Do not add fake authentication or backend flows.

## Acceptance criteria

- Landing page is responsive on desktop, tablet, and mobile.
- It uses the shared logo, tokens, typography, and shadcn/ui foundations.
- Main CTA has a real local navigation destination.
- No broken links, console errors, or misleading claims about unfinished simulation functionality.
- No CPU/circuit engine implementation is added in this task.
