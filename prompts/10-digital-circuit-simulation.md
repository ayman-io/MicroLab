# Prompt 10 — Digital Circuit Simulation Engine (Phase 3B)

## Prerequisites

Read project context and workflow. Integrate with the circuit designer's domain graph. Keep the simulation engine independent of React and canvas rendering.

## Objective

Implement deterministic digital logic simulation for the supported circuit component set.

## Signal model

Define a typed digital signal model. Support at minimum:

- LOW
- HIGH
- UNKNOWN

Support HIGH-Z where the component/electrical model requires it. Document how conflicting drivers, disconnected pins, and unknown inputs are resolved.

## Required behavior

- Evaluate supported logic gates.
- Read switch and push-button inputs.
- Drive LED state.
- Drive a seven-segment display from its input pins and configuration.
- Propagate signal changes through the connected graph.
- Detect/contain unstable feedback or oscillation according to an explicit strategy.
- Produce structured simulation events and snapshots.
- Support reset and deterministic stepping/event processing.

## Architecture

- Circuit graph and component definitions come from the circuit domain model.
- Simulation engine owns signal state and propagation rules.
- UI subscribes to snapshots/events through an adapter/store.
- Use an event queue or another justified deterministic propagation method.
- Batch high-frequency updates before sending them to the UI.
- Do not put simulation rules inside React components or Konva node renderers.

## Testing

- Truth tables for every gate.
- Switch input propagation.
- LED output behavior.
- Seven-segment decoding/display cases.
- Floating/disconnected input behavior.
- Unknown and high-impedance behavior where supported.
- Multiple-driver/conflict behavior.
- Feedback/oscillation handling.
- Deterministic repeatability.

## Acceptance criteria

- Simulation results are deterministic for a given circuit and input sequence.
- Component outputs reflect tested logic rules.
- Canvas shows actual engine state, not locally guessed visual state.
- Engine can run in a Worker through an adapter but remains testable directly.
- Unsupported electrical behavior is explicitly documented.
