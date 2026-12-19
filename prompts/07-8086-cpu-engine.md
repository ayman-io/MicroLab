# Prompt 07 — Intel 8086 CPU Engine (Phase 2A)

## Prerequisites

Read `prompts/00-project-context.md`, `prompts/01-gemini-workflow.md`, and `prompts/06-clean-architecture-foundation.md`. Implement the CPU core in a framework-independent domain/application module.

## Objective

Implement a testable Intel 8086 instruction-level CPU engine. Correctness is more important than the number of supported instructions.

## Required architectural state

- AX, BX, CX, DX with correct 8-bit high/low register access where supported.
- CS, DS, SS, ES.
- SP, BP, SI, DI.
- IP.
- FLAGS with correctly modeled supported flags.
- 1 MB physical memory representation.
- 20-bit physical address calculation from segment:offset.

Use explicit types and value objects where they clarify register width, addresses, flags, and memory operations.

## CPU responsibilities

- Reset and initialize state.
- Load a byte program at a configured segment:offset.
- Fetch instruction bytes.
- Decode supported instructions.
- Resolve operands/addressing modes.
- Execute instructions.
- Update registers, memory, IP, and flags correctly.
- Emit structured execution events for the debugger and visualizations.
- Support step execution and controlled run/pause orchestration.

Keep instruction decoding and execution modular. A Strategy/handler registry is acceptable if it remains clear and testable.

## Accuracy requirements

- Use authoritative 8086 behavior for each implemented instruction.
- Correctly distinguish byte and word operations.
- Implement flag behavior per instruction, including which flags are affected, unaffected, or undefined where relevant.
- Handle signed and unsigned interpretations explicitly.
- Handle little-endian memory access.
- Handle segment:offset addressing and documented 20-bit behavior.
- Report unsupported instructions and invalid encodings explicitly; never silently execute a substitute.
- Do not claim cycle accuracy. This phase targets instruction-level architectural correctness.

## I/O boundary

Define an abstract I/O port interface for `IN` and `OUT`. Do not directly depend on the 8255 UI or circuit model. The PPI adapter will be implemented in a later phase.

## Testing

Create unit tests per instruction group and for:

- Register access and 8-bit aliases.
- ALU arithmetic and logical operations.
- Carry, zero, sign, overflow, parity, auxiliary carry, and direction/interrupt-related flag behavior as applicable.
- Memory bounds and little-endian access.
- Segment:offset physical addressing.
- Stack push/pop semantics.
- IP advancement and control-flow instructions.
- Unsupported opcode diagnostics.

Example acceptance vector:

```asm
MOV AL, 0FFH
ADD AL, 01H
```

Expected: `AL = 00H`, `CF = 1`, `ZF = 1`; test all other affected flags according to 8086 semantics.

## Worker integration

If execution can block the UI, expose the engine through a Web Worker adapter. Keep the core engine runnable directly in unit tests without a Worker.

## Acceptance criteria

- CPU core has no React/Zustand/browser dependencies.
- Every implemented instruction has tests.
- Execution emits structured events.
- Invalid/unsupported instructions produce explicit diagnostics.
- Typecheck and tests pass.
- Documentation lists supported and unsupported instructions honestly.
