# Prompt 00 — MicroLab 8086 Project Context

Read this file before implementing any feature. It defines the product's purpose, scope, constraints, and confirmed decisions.

## Product

**Name:** MicroLab 8086  
**Tagline:** Understand Every Instruction. Visualize Every Connection.

MicroLab 8086 is a browser-based educational engineering platform combining:

- An Intel 8086 microprocessor simulator.
- Assembly programming, machine-code generation, and debugging.
- A drag-and-drop digital circuit designer inspired by Tinkercad.
- A digital circuit simulation engine.
- Intel 8255 PPI integration connecting CPU I/O instructions to simulated hardware.
- Memory, stack, bus, and signal visualization.

The product is a university graduation project. Priorities are **8086 simulation correctness** and a **usable circuit-design experience**.

## Product principles

- Accurate and explainable simulation behavior.
- Professional engineering-tool UX, not a generic SaaS dashboard.
- Clear separation between simulation models and visual rendering.
- Browser-only operation and local project ownership.
- Honest support boundaries: never advertise an unsupported instruction or circuit behavior as implemented.

## Confirmed technology stack

- React + TypeScript + Vite.
- Tailwind CSS v4.
- shadcn/ui.
- Zustand.
- React Router.
- React Konva for circuit editing.
- Monaco Editor for Assembly editing.
- Lucide React icons.
- Zod for validation at data boundaries.
- IndexedDB for project and circuit persistence.
- LocalStorage for small preferences only.
- Web Workers for heavy computation when appropriate.
- Vitest + React Testing Library.

Use compatible stable versions and inspect the current repository before changing dependencies.

## Absolute platform constraint

This is a frontend-only application. Do not introduce FastAPI, Express, a Node backend, REST/GraphQL servers, PostgreSQL, a hosted application database, or any other backend service. Static hosting is acceptable. Optional external AI connectivity must never be required for the core application to work.

## Main features

1. 8086 emulator: registers, ALU, flags, memory, instruction decoding/execution, addressing modes, I/O.
2. Assembler: parser, labels, instruction encoding, machine code, source mapping, diagnostics.
3. Debugger: run, pause, stop, step, breakpoints, execution trace, register watch.
4. Circuit designer: components, pins, wires, drag/drop, grid snapping, zoom/pan, rotate, undo/redo, inspector.
5. Digital circuit simulation: logic gates, switches, LEDs, push buttons, seven-segment display, signal propagation.
6. 8255 PPI: ports A/B/C, control register, Mode 0 first, CPU IN/OUT integration.
7. Memory inspector and stack visualization.
8. Logic analyzer and waveform history.
9. Address/data/control bus visualization.
10. Instruction reference.
11. Optional AI educational assistant.

## 8086 accuracy scope

Model the architectural registers:

- General-purpose: AX, BX, CX, DX (with byte-register access where supported).
- Segment: CS, DS, SS, ES.
- Pointer/index: SP, BP, SI, DI.
- IP and FLAGS.

Model 1 MB of physical memory and 20-bit physical addressing. Use the real-mode address calculation `physical = (segment << 4) + offset`, with the 20-bit address-space behavior explicitly documented and tested.

Prioritize instruction-level architectural correctness first. Do not claim full cycle accuracy unless bus timing, prefetch behavior, and relevant hardware details are actually modeled and verified. The 8086 BIU/EU split and six-byte prefetch queue are advanced accuracy goals, not assumptions that may be faked.

## Circuit and hardware integration scope

Start with digital logic. Use explicit signal states such as HIGH, LOW, UNKNOWN, and HIGH-Z where the implementation supports them. Keep the circuit graph and simulation state as the source of truth; the canvas is only a view/editor of that model.

Implement 8255 Mode 0 first. Define the port-address mapping as a project configuration, not a universal 8086 standard. An illustrative mapping may be:

- Port A: `00H`
- Port B: `02H`
- Port C: `04H`
- Control: `06H`

Document the mapping and test it. Add Modes 1 and 2 only after Mode 0 is working and tested.

## Architecture principles

- Feature-based Clean Architecture.
- SOLID, Separation of Concerns, KISS, and DRY.
- Domain code must not depend on React, Zustand, browser APIs, or IndexedDB.
- Presentation calls application use cases; it does not implement CPU/circuit business rules.
- Data adapters implement domain repository interfaces.
- CPU, assembler, circuit designer, circuit simulation, PPI, and visualization must have clear boundaries.
- Use design patterns only when they solve an actual problem.

## Design direction

Product personality: professional, modern, technical, educational, precise, minimal, and approachable.

- Primary accent: the supplied vivid lime green.
- Neutrals: clean off-white in light mode; charcoal/slate in dark mode.
- Dark theme should be the default for the engineering workspace.
- Fully support light mode.
- Geist or a similar modern sans-serif; Geist Mono for code and technical values.
- Avoid excessive gradients, shadows, and decorative color.
- Use green for primary actions and active/success states; red for errors; amber for warnings.
- Use the exact OKLCH values supplied in `prompts/02-brand-and-design-system.md` as the initial design tokens.

## Main application areas

- Landing page.
- Engineering dashboard and local project management.
- Main simulation workspace: top toolbar, left navigation/library, center canvas/editor, right inspector, bottom dock.
- Instruction reference/documentation.
- Settings and theme preferences.

## Quality expectations

The result must be responsive, accessible, typed, testable, maintainable, and visually coherent. Build in small verified increments. Do not trade CPU correctness for visual polish or vice versa.
