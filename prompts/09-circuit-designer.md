# Prompt 09 — Circuit Designer (Phase 3A)

## Prerequisites

Read the project context and workflow prompts. Reuse the existing Simulation Workspace shell. Keep the circuit domain model independent of React Konva rendering.

## Objective

Build an interactive digital-circuit editor with a professional canvas workflow inspired by Tinkercad-style circuit tools.

## Editor capabilities

- Component library with categories.
- Drag components onto the canvas.
- Select one or multiple components.
- Move and snap to grid.
- Rotate components.
- Delete, duplicate, and copy/paste where feasible.
- Zoom and pan.
- Create, select, and delete wires.
- Connect component pins with validation.
- Show selected component properties in the right inspector.
- Undo/redo through a command/history model.
- Save/load through an abstract project/circuit repository boundary.

## Initial component palette

- Input switch.
- Push button.
- LED.
- Logic gates: AND, OR, NOT, NAND, NOR, XOR, XNOR.
- Seven-segment display.
- Power/GND symbols if represented by the digital model.

Do not add analog components unless a real analog simulation model is planned and implemented separately.

## Domain model

Define typed entities/value objects for:

- Circuit document.
- Component instance and component type.
- Pin identifier and pin direction.
- Wire/connection endpoints.
- Position, rotation, and component properties.
- Stable IDs and schema version.

Validate invalid connections, such as incompatible pin direction or unsupported multi-driver conditions, according to documented rules. Keep the connection graph as the source of truth.

## Rendering

Use React Konva for the interactive canvas. The renderer must reflect domain/editor state; it must not become the source of truth for connectivity or electrical behavior.

Use efficient rendering and avoid redrawing the entire scene on every unrelated React state update.

## Tests

Test domain operations independently from canvas rendering:

- Create/remove component.
- Move/rotate component.
- Create/remove wire.
- Pin existence and compatibility.
- Connection graph integrity.
- Undo/redo operations.
- Circuit serialization shape and schema validation.

## Acceptance criteria

- Components can be added, selected, moved, rotated, and deleted.
- Wires connect defined pins and invalid connections are handled clearly.
- Zoom/pan and grid behavior are usable.
- Domain graph remains independent from React Konva.
- No fake electrical simulation is added; that belongs to the next phase.
