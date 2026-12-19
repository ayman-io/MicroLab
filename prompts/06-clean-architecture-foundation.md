# Prompt 06 — Feature-Based Clean Architecture Foundation (Phase 1)

## Prerequisites

Read the project context and workflow files. Inspect the actual repository and preserve the UI work completed in Phase 0.

## Objective

Establish a maintainable feature-based Clean Architecture foundation before implementing domain engines.

## Suggested structure

```text
src/
├── app/
│   ├── providers/
│   ├── router/
│   ├── layouts/
│   └── app.tsx
├── shared/
│   ├── components/
│   ├── ui/
│   ├── hooks/
│   ├── lib/
│   ├── types/
│   ├── constants/
│   └── infrastructure/
│       └── storage/
├── features/
│   ├── cpu8086/
│   │   ├── domain/{entities,repositories,value-objects}/
│   │   ├── application/use-cases/
│   │   ├── data/{repositories,services,dtos,mappers}/
│   │   └── presentation/{components,pages,hooks,stores}/
│   ├── assembler/
│   ├── debugger/
│   ├── circuit-designer/
│   ├── circuit-simulation/
│   ├── ppi8255/
│   ├── logic-analyzer/
│   ├── bus-visualizer/
│   ├── instruction-reference/
│   └── ai-assistant/
├── workers/
│   ├── cpu.worker.ts
│   └── circuit.worker.ts
└── main.tsx
```

Create only folders/files that have a current purpose. Feature modules may receive the full layer structure when implemented; do not generate dozens of empty placeholder files.

## Dependency rules

- Domain contains entities, value objects, domain services, and repository interfaces.
- Domain must not import React, Zustand, browser APIs, IndexedDB, or presentation code.
- Application contains use cases and orchestration; it depends on domain abstractions.
- Data contains repository implementations, DTOs, mappers, and external/browser adapters.
- Presentation contains pages, components, hooks, and feature-specific Zustand stores.
- Presentation invokes application use cases; it must not own business rules.
- Data implements interfaces declared by domain/application boundaries.
- Keep CPU, assembler, circuit designer, circuit simulation, and PPI separable.

## Zustand rules

Use focused stores only for shared UI/application state. Potential stores include app/theme, projects, CPU view state, debugger controls, circuit editor selection, simulation controls, and inspector state. Do not create every store before there is state to manage.

Use selectors to minimize rerenders. Keep derived values derived. Do not place domain entities or all business logic inside stores.

## Shared foundations

- Strict TypeScript configuration.
- Central route configuration.
- Error boundaries where appropriate.
- Shared formatting/validation helpers only when genuinely shared.
- Dependency wiring/composition kept at the app boundary.
- Document module boundaries and import conventions.

## Patterns

Use Repository for persistence, Strategy for instruction handlers, Command for undo/redo, Observer/events for simulation changes, and Adapter for CPU/PPI boundaries only when they simplify a real requirement.

## Acceptance criteria

- Existing Phase 0 pages remain functional.
- Import boundaries are clear and documented.
- Domain modules can be tested without a browser or React renderer.
- Zustand is scoped and not treated as a universal data layer.
- No backend is added.
- Typecheck, tests, and build pass.
