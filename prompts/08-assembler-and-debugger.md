# Prompt 08 — Assembler and Step Debugger (Phase 2B)

## Prerequisites

Read the project context and workflow prompts. Integrate with the CPU engine through typed interfaces; do not duplicate CPU execution logic.

## Part A — Assembler

Build an Assembly pipeline:

`Source → Lexer → Parser → Symbol/Label Resolution → Instruction Encoder → Machine Code + Source Map`

Required capabilities:

- Case-insensitive mnemonics where appropriate.
- Labels and label resolution.
- Numeric literals in supported formats (hexadecimal, decimal, binary if specified).
- Comments.
- Register, immediate, memory, and supported addressing-mode operands.
- Instruction encoding for the implemented CPU instruction subset.
- Machine-code byte output.
- Source-line-to-byte-address mapping.
- Structured diagnostics with line/column and actionable messages.

Use a controlled parser. Never use `eval()` or `new Function()`.

Do not claim full Intel/MASM syntax support. Document the implemented grammar and reject unsupported syntax clearly.

## Part B — Assembly editor

Integrate Monaco Editor for Assembly source editing. Add syntax highlighting for supported mnemonics, registers, directives, comments, and numeric literals. Show diagnostics and assembled machine-code output. Avoid tightly coupling editor UI to parser internals.

## Part C — Debugger

Implement:

- Run, pause, stop, and single-step controls.
- Breakpoints by source line/address where source mapping exists.
- Current instruction and source-line highlighting.
- Register and FLAGS watch.
- Execution trace/history.
- Clear error state when execution faults.

Define behavior for stop/reset distinctly. Avoid unbounded execution loops; provide a safe execution budget/yield mechanism.

## State management

Use a focused Zustand presentation store for debugger controls and selected views. CPU state should remain owned by the CPU engine; do not create conflicting copies of authoritative CPU state.

## Tests

- Lexer/parser diagnostics.
- Labels and symbol resolution.
- Encoding test vectors for each supported instruction.
- Source mapping.
- Breakpoint behavior.
- Step/run/pause/stop semantics.
- Debugger handling of CPU faults.

Compare encoding against trusted 8086 references/test vectors. Document any subset limitations.

## Acceptance criteria

- Assembly source produces deterministic machine code for the supported grammar.
- Diagnostics include source location.
- Debugger controls operate on the real CPU engine.
- No duplicate execution logic exists in UI components.
- All supported encoding and debugger behavior is tested.
