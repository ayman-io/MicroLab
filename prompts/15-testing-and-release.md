# Prompt 15 — Testing, Quality Gates, Documentation, and Release Readiness

## Objective

Establish a repeatable quality process and verify the integrated MicroLab 8086 application. Do not claim complete 8086 or circuit fidelity beyond what is actually implemented and tested.

## Testing stack

Use Vitest for unit/integration tests and React Testing Library for UI tests. Add browser-level end-to-end testing only if the repository already supports it or it is justified and can be configured without unnecessary complexity.

## Required test areas

### CPU and ALU

- Register widths and aliases.
- Arithmetic/logical operations and flags.
- Little-endian memory.
- Segment:offset translation.
- Addressing modes.
- Stack semantics.
- Control-flow instructions.
- Unsupported opcode behavior.

### Assembler and debugger

- Lexer/parser and diagnostics.
- Labels and symbol resolution.
- Machine-code test vectors.
- Source mapping.
- Breakpoints and execution controls.
- CPU fault handling.

### Circuit and simulation

- Component and pin model.
- Wire graph validation.
- Gate truth tables.
- Switch/LED/seven-segment behavior.
- Unknown/high-Z handling where supported.
- Deterministic propagation.
- Undo/redo.

### 8255 and integration

- Control word and port direction.
- Input/output behavior.
- I/O address mapping.
- CPU OUT to circuit output.
- Circuit input to CPU IN.
- Event ordering.

### Persistence and UI

- IndexedDB repository behavior.
- Import schema validation and migrations.
- Export compatibility.
- Theme preference.
- Landing page/dashboard navigation.
- Workspace responsive layout and panel interactions.
- Accessibility basics for keyboard navigation and focus.

## Reference validation

Compare CPU encoding and execution behavior against trusted Intel 8086 references and independently prepared test vectors. Record the source and expected result for important vectors. Do not use the current engine as its own oracle.

## Release quality gates

Before declaring a milestone complete:

1. TypeScript checks pass.
2. Lint passes, if configured.
3. Relevant unit/component tests pass.
4. Production build succeeds.
5. Smoke-test main user flows.
6. Check browser console for new errors.
7. Review accessibility and responsive behavior.
8. Review dependency vulnerabilities.
9. Update the supported-feature matrix and known limitations.
10. Update project documentation.

## Documentation deliverables

- Project setup and run instructions.
- Architecture overview and feature boundaries.
- Supported 8086 instruction list and known limitations.
- Assembler syntax/grammar documentation.
- Circuit component and digital-signal behavior documentation.
- 8255 register/mode and project I/O mapping documentation.
- Project file schema and import/export guide.
- Testing instructions.
- User guide for the main workflows.

## Final report

Provide a truthful release-readiness report with completed items, incomplete items, test evidence, known defects, and recommended next steps. Never label the project fully accurate or production-ready without evidence.
