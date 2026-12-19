# Prompt 11 — Intel 8255 PPI and CPU/Circuit Integration (Phase 4)

## Prerequisites

Read the project context and workflow. The CPU I/O boundary, circuit domain model, and digital simulation engine must exist.

## Objective

Connect 8086 I/O instructions to the simulated circuit through an explicit Intel 8255 PPI model.

## 8255 model

Implement:

- Port A (8-bit).
- Port B (8-bit).
- Port C (8-bit, with supported direction/group behavior).
- Control word register.
- Mode 0 first.
- Direction configuration for input/output.
- Bit set/reset behavior for Port C where applicable.
- Read/write semantics and clear diagnostics for unsupported modes.

Modes 1 and 2 are future extensions unless separately requested after Mode 0 is complete and tested.

## I/O mapping

Make the mapping configurable and document it as a project choice, not a universal 8086 standard. A starter mapping may be:

- Port A: `00H`
- Port B: `02H`
- Port C: `04H`
- Control register: `06H`

Keep address decoding in a dedicated adapter or I/O map configuration.

## Integration behavior

- CPU `OUT` writes to the mapped PPI register.
- CPU `IN` reads the mapped PPI register.
- PPI output bits drive connected circuit input pins/components.
- Circuit switch/button inputs update PPI input reads.
- Direction and mode configuration determine whether reads/writes are valid.
- Changes produce structured events that can be inspected in the UI.

## Example integration program

Assuming the illustrative mapping above and Mode 0 with Port A configured as output:

```asm
MOV AL, 80H
OUT 06H, AL
MOV AL, 01H
OUT 00H, AL
HLT
```

This example is only valid for the chosen project mapping and the implemented 8255 behavior. Verify the control word and port behavior against the 8255 specification; do not hardcode the example's LED result.

## Architecture

Use an adapter/bridge between CPU I/O operations, PPI state, and circuit simulation. Do not make the CPU depend directly on React, circuit canvas components, or UI stores.

Define clear event ordering so CPU writes and circuit propagation are deterministic. Document when a CPU I/O event becomes visible to the circuit and when circuit input changes become visible to the CPU.

## Tests

- Control word parsing/configuration.
- Port direction.
- Port reads and writes.
- Port C bit set/reset if implemented.
- Unmapped I/O ports.
- CPU OUT to PPI output pin.
- Circuit switch input to CPU IN.
- End-to-end LED/switch integration.
- Deterministic event ordering.

## Acceptance criteria

- Mode 0 works through tested CPU-to-PPI-to-circuit and circuit-to-PPI-to-CPU paths.
- Address mapping is configurable and documented.
- Unsupported 8255 modes are reported honestly.
- No UI dependency leaks into CPU/PPI domain logic.
