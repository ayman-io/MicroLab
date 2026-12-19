# Prompt 12 — Memory, Stack, Logic Analyzer, and Bus Visualization (Phase 5)

## Prerequisites

Read project context and workflow. Consume actual CPU execution events and circuit/PPI simulation events. Do not invent independent visualization state that conflicts with the engines.

## A. Memory Inspector

- Display addresses and bytes in hexadecimal.
- Optional ASCII representation.
- Support segment:offset navigation and physical address display.
- Highlight recent reads/writes when the engine emits those events.
- Validate address ranges.
- Avoid rendering the entire 1 MB memory array at once; virtualize or page the view.

## B. Stack Inspector

- Display SS:SP and relevant stack memory.
- Show word boundaries and little-endian bytes.
- Highlight push/pop activity from real execution events.
- Clearly distinguish current SP from historical entries.

## C. Logic Analyzer

- Let users select digital signals/pins to observe.
- Display LOW/HIGH/UNKNOWN/HIGH-Z states supported by the engine.
- Show event/time or simulation-step axis.
- Support basic zoom/pan and event markers where practical.
- Keep waveform data bounded and configurable to avoid unbounded memory growth.
- Do not fabricate timing precision. Distinguish simulation steps from real clock cycles.

## D. Bus Visualizer

Visualize available CPU events for:

- Address bus.
- Data bus.
- Control/read/write signals.
- Memory read/write events.
- I/O read/write events.

Only display fields the CPU engine actually provides. Label instruction-level event views accurately. Do not claim pin-accurate or cycle-accurate bus timing unless that fidelity has been implemented.

## Architecture and performance

- Consume typed execution/simulation events.
- Keep visualization selectors/formatters separate from components.
- Use Zustand only for view state such as selected signals, ranges, and panel visibility.
- Use virtualization or bounded buffers for large memory/waveform displays.
- Do not put visualization calculations into the CPU or circuit engine.

## Tests and acceptance criteria

- Memory address and byte formatting tests.
- Correct stack pointer and byte-order display tests.
- Waveform event ordering and state transition tests.
- Bus event formatting tests.
- No unsupported timing claims.
- UI remains responsive with realistic event volumes.
