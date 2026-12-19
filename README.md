# MicroLab 8086 — Gemini Prompt Pack

A phased collection of focused Markdown prompts for building **MicroLab 8086**, a browser-only 8086 microprocessor and digital-circuit learning platform.

The prompts are deliberately split into small files so Gemini can work on one bounded task at a time instead of trying to generate the whole application in one pass.

## How to use this repository

1. Import or open this repository in your Gemini development environment.
2. Start by asking Gemini to read `GEMINI.md` and `prompts/00-project-context.md` completely.
3. Ask Gemini to follow `prompts/01-gemini-workflow.md` for every task.
4. Run the prompts in the order below. Paste only the prompt for the current phase, along with the context files it references.
5. Review the result and acceptance criteria before moving to the next prompt.
6. Keep this repository as the project's source of truth. Update the prompts when an architectural or product decision changes.

### Recommended first message to Gemini

> Read `GEMINI.md`, `prompts/00-project-context.md`, and `prompts/01-gemini-workflow.md`. Treat them as the project-wide instructions and source of truth. Inspect the existing repository before changing anything. Start with `prompts/02-brand-and-design-system.md` only. Do not implement later phases until the current phase is complete and reviewed.

## Prompt order

| Order | File | Purpose |
|---:|---|---|
| 0 | `GEMINI.md` | Repository-wide working instructions for Gemini |
| 1 | `prompts/00-project-context.md` | Product scope, constraints, stack, and decisions |
| 2 | `prompts/01-gemini-workflow.md` | How Gemini must plan, implement, verify, and report |
| 3 | `prompts/02-brand-and-design-system.md` | Brand identity, color tokens, shadcn/ui, typography, themes |
| 4 | `prompts/03-landing-page.md` | Landing page implementation |
| 5 | `prompts/04-dashboard.md` | Engineering dashboard and project flows |
| 6 | `prompts/05-simulation-workspace-ui.md` | Main engineering workspace shell and panels |
| 7 | `prompts/06-clean-architecture-foundation.md` | Feature-based Clean Architecture and shared foundations |
| 8 | `prompts/07-8086-cpu-engine.md` | 8086 CPU domain and execution engine |
| 9 | `prompts/08-assembler-and-debugger.md` | Assembler, machine code, and debugger |
| 10 | `prompts/09-circuit-designer.md` | Circuit editor and component/wire model |
| 11 | `prompts/10-digital-circuit-simulation.md` | Deterministic digital simulation engine |
| 12 | `prompts/11-8255-ppi-integration.md` | CPU I/O and 8255 PPI integration |
| 13 | `prompts/12-visualization-tools.md` | Memory/stack inspector, logic analyzer, bus visualizer |
| 14 | `prompts/13-ai-assistant.md` | Safe, optional educational assistant |
| 15 | `prompts/14-persistence-security-performance.md` | Browser persistence, security, caching, performance |
| 16 | `prompts/15-testing-and-release.md` | Test strategy, quality gates, documentation, release readiness |

## Important workflow rule

Do not ask Gemini to execute all prompts at once. Each prompt represents a reviewable increment. The first design milestone is intentionally limited to visual identity and UI. CPU and circuit simulation logic must not be implemented during the design milestone.

## Project constraints at a glance

- Frontend-only. No backend, API server, database server, or server-side runtime.
- React + TypeScript + Vite.
- Tailwind CSS v4 + shadcn/ui.
- Zustand for shared client state.
- React Konva for the circuit canvas.
- Monaco Editor for Assembly editing.
- Web Workers for CPU/circuit computation where useful.
- IndexedDB for projects; LocalStorage only for small preferences.
- Zod for validating imported data and runtime boundaries.
- Vitest and React Testing Library.
- Feature-based Clean Architecture, SOLID, SoC, KISS, and DRY.
- Lime-green primary accent and the supplied OKLCH palette must be preserved.

## Notes

- The code in these prompts is a specification, not permission to ignore the current repository. Gemini must inspect the existing code and adapt safely.
- Do not claim a feature is complete unless it has been implemented and verified.
- If a requested capability cannot be implemented accurately in the current phase, state the limitation and propose the smallest safe next step.
