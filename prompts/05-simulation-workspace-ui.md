# Prompt 05 — Main Simulation Workspace UI (Phase 0D)

## Prerequisites

Read `prompts/00-project-context.md` and `prompts/01-gemini-workflow.md`. The brand/design system and dashboard should already exist.

## Objective

Build the visual shell of the main MicroLab 8086 engineering workspace. This is the core product interface and should feel like a professional IDE/electronics engineering tool.

**This phase is UI-only. Do not implement CPU execution, circuit connectivity, or simulation behavior. Clearly mark unfinished tools as placeholders.**

## Layout

### Top toolbar

- Brand/project breadcrumb and editable project title.
- Save status indicator (local mock status only if persistence is not implemented).
- Undo/redo controls shown as disabled or explicitly placeholder until supported.
- Run, pause, and stop controls shown as disabled or clearly non-functional placeholders until an engine exists.
- Theme toggle.
- Settings menu.

### Left navigation/library panel

Provide navigable sections for:

- Project files.
- CPU tools.
- Assembly editor.
- Circuit component library.
- Instruction reference.

Use a compact, collapsible sidebar with clear active states and tooltips where useful.

### Center workspace

- Large central canvas/work area.
- Subtle technical grid background.
- Clear empty state explaining where the circuit/editor content will appear.
- Zoom and pan affordances may be represented visually, but do not pretend they work if not implemented.
- Ensure the canvas area can later host React Konva without redesigning the whole page.

### Right inspector panel

Context-aware panel shell with tabs or sections for:

- Properties.
- Pins/connections.
- CPU state.
- Help/details.

Use an informative no-selection empty state.

### Bottom dock

Tabs for:

- Console.
- CPU Registers.
- Memory.
- Execution Trace.
- Logic Analyzer.
- Bus Monitor.

Provide a resizable/collapsible dock if feasible with the chosen layout library. Keep its state manageable and avoid overengineering.

## UX expectations

- Desktop-first because this is an engineering workspace, while still responsive.
- On narrow screens, panels should become sheets/drawers or stacked sections rather than unusably squeezed columns.
- Support keyboard focus and accessible labels.
- Use shadcn/ui components and shared design tokens.
- Make visual hierarchy and panel boundaries clear without excessive borders.

## Acceptance criteria

- The workspace shell renders and navigates correctly.
- Panels can be opened/closed; resizing works if included.
- Responsive behavior is intentional.
- No fake simulation results or CPU values are shown as real.
- CPU/circuit business logic remains unimplemented in this phase.
