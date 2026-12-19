# MicroLab 8086 — Architecture & Release Notes

MicroLab 8086 is a **frontend-only** React + TypeScript + Vite application with zero backend, server database, or bundled API keys.

## Simplified Navigation Structure (5 Core Areas)

1. **Home / Landing Page** (`#/`) — Product overview and architecture highlights.
2. **Projects Dashboard** (`#/dashboard`) — Create, duplicate, import, export, and open local IndexedDB projects.
3. **Unified Simulation Workspace** (`#/workspace`) — Single engineering environment combining the interactive circuit canvas, first-class `Intel 8086 CPU` components (`cpu-8086`), contextual click-to-program Assembly editor, 8255 PPI hardware integration, and live I/O trace dock.
4. **Instruction Reference** (`#/reference`) — Searchable reference of supported and unimplemented 8086 instructions.
5. **Settings** (`#/settings`) — Theme preferences, local storage reset, default 8255 I/O map reference, plus embedded **Design System** and **Prompt Pack** tabs (moved out of primary navigation without deleting functionality).

## Implemented Feature Modules (Clean Architecture)

- `src/features/cpu8086/domain/` — Framework-independent Intel 8086 CPU engine (`Cpu8086Engine`), 1 MB little-endian physical memory (`Memory1MB`), byte/word ALU with flag semantics (`CF`, `PF`, `AF`, `ZF`, `SF`, `OF`, `DF`, `IF`), abstract `IoPortAdapter`, structured bus/memory events, and the single-source-of-truth physical DIP-40 pinout (`dip40-pinout.ts` defining pins `P1`–`P40`, Minimum/Maximum mode mappings for pins 24–31, Pin 33 `MN/MX#` derivation, active-low metadata, and honest support notes).
- `src/features/assembler/domain/` — Controlled two-pass flat-model and MASM/Emu8086 small-model assembler (`masm-assembler.ts`), reusable macro preprocessor (`preprocessor.ts` supporting `MACRO`/`ENDM`, parameters, `LOCAL` labels, angle-bracket/quoted args, and source tracking), `ProgramImage` relocation builder, bounded cache, and line-level diagnostics (no `eval()` / `new Function()`).
- `src/features/dos-runtime/domain/` — Pure DOS/BIOS text-mode runtime (`VirtualConsole` 80×25 grid, `DosBiosRuntime` handling `INT 10h` `00h/02h/03h/06h/0Eh`, `INT 21h` `01h/02h/06h/07h/08h/09h/0Ah/2Ah/2Ch/4Ch`, `INT 20h`, `loadProgramImage`, and `DOS_COMPATIBILITY_REPORT`). All guest code runs on the real `Cpu8086Engine` with non-blocking `requestAnimationFrame` batching and `waiting-for-input` yielding.
- `src/features/circuit-designer/domain/` — Pure immutable circuit graph, component catalog (`cpu-8086` physical 40-pin DIP, `switch`, `button`, `led`, `seven-seg`, `gate-and/or/not/nand/nor/xor/xnor`, `vcc`, `gnd`, `ppi-8255`), mode-aware wire validation preserving physical pin IDs `P1`–`P40`, per-CPU `CpuComponentConfig` (`operatingMode` + `targetPpiId`), electrical validator (`electrical-validator.ts` checking missing power rails, power shorts, output conflicts, duplicate IDs, and Pin 33 overrides), and Command-pattern `HistoryStack` for undo/redo.
- `src/features/circuit-simulation/domain/` — Deterministic 3-value digital simulator (`LOW`, `HIGH`, `UNKNOWN`, `HIGH-Z`) solving nets with external pin drivers for both `cpu-8086` and `ppi-8255`, driver-conflict detection, bounded oscillation containment, LED state, and 7-segment display decoding.
- `src/features/ppi8255/domain/` — Intel 8255 PPI Mode 0 + Port C BSR model with configurable port mapping (default: PA `00H`, PB `02H`, PC `04H`, Control `06H`) and honest warnings for unimplemented Modes 1 and 2.
- `src/features/hardware-integration/` — Multi-CPU, multi-PPI Clean Architecture integration layer:
  - `domain/types.ts` — `CpuInstanceSnapshot` (including `operatingMode`, `configuredMode`, `modeSource`, `pinStates`, `lastBusEvent`, and `dos`), `HardwareIoTraceEvent`, `HardwareLogEntry`, and `UnifiedHardwareSnapshot` (including `electricalDiagnostics`).
  - `application/hardware-integration-service.ts` — `HardwareIntegrationService` managing isolated per-component `Cpu8086Engine`, `DosBiosRuntime`, and `Ppi8255` registries, instruction-level `IN`/`OUT` routing via `cpuConfig.targetPpiId`, Pin 33 `MN/MX#` mode derivation, honest DIP-40 output pin snapshots derived from `lastBusEvent`, `ProgramImage` loading, terminal key/text submission, pause/resume/stop/restart controls, and `ensureUnifiedCpuComponent()`.
  - `presentation/stores/workspace-ui-store.ts` — Focused UI-only Zustand store persisting panel dimensions, collapsed states, CPU programmer panel layout, and DOS terminal window preferences (`terminalMode`, `terminalAutoOpen`, `terminalMinimized`, `terminalMaximized`, `terminalRect`).
- `src/features/workspace/` — Unified canvas (`CircuitCanvas`), dedicated `Intel8086PinInspector`, contextual floating/docked `CpuProgrammerPanel` (with **Import `.asm`**, **Run DOS**, **Auto-open runtime window**, and **Compatibility Report**), floating/docked interactive `DOSRuntimeWindow` / `DosTerminalSurface`, `BottomDock` (with **Runtime** and **I/O Trace** tabs), and `AssistantPanel`.
- `src/features/integration/coordinator.ts` — Legacy single-CPU coordinator kept intact for backward compatibility with its existing unit tests.
- `src/shared/infrastructure/storage/` — Zod schema validation (`schemaVersion: 1`, 2 MB import cap, `cpu-8086` `operatingMode`/`targetPpiId` support, and automatic migration from legacy 4-pin `IO_BUS` wires), JSON import/export, IndexedDB `ProjectRepository`, and runnable starter templates pre-wired with DIP-40 `Intel 8086` power rails and `targetPpiId` links.

## Real CPU-to-Circuit Signal Flow

```text
Assembly Source
  → assemble8086()
  → Machine Code
  → Selected Intel 8086 Cpu8086Engine Instance
  → IN / OUT Instruction
  → HardwareIntegrationService IO Router (per-CPU ioMap)
  → Linked Intel 8255 PPI (via cpuConfig.targetPpiId)
  → DigitalCircuitSimulator
  → Signal Propagation → Connected LEDs / 7-Segment Displays
  → HardwareIoTraceEvent + DIP-40 Bus Snapshot + Live Canvas Update
```

## Known Limitations & Honest Boundaries

- **CPU & DIP-40 fidelity**: Targets instruction-level architectural correctness, not cycle-accurate bus timing or BIU/EU prefetch queue simulation. Timing-dependent or unmodeled pins (`ALE`, `QS0`, `QS1`, `INTA#`, `HLDA`, `LOCK#`, `RQ/GT*`, and pre-execution outputs) explicitly remain `UNKNOWN` or `HIGH-Z`.
- **DOS / 8086 coverage**: Supports `INT`/`IRET`, string ops (`MOVSB/W`, `CMPSB/W`, `STOSB/W`, `LODSB/W`, `SCASB/W`) with `REP`/`REPE`/`REPNE`, `CBW`/`CWD`, `JCXZ`, `IMUL`/`IDIV`, `PUSHF`/`POPF`, `LAHF`/`SAHF`, segment overrides, and text-mode DOS/BIOS services. DOS file I/O (`INT 21h AH=3Ch–42h`), VGA graphics modes, far calls/large memory model, and 8087 FPU are not implemented and emit explicit runtime errors when invoked.
- **`Gymawy.asm` compatibility test note**: `Gymawy.asm` was not attached to the workspace/prompt; end-to-end tests instead execute a full MASM small-model gym-management fixture on `Cpu8086Engine`. Users can import their own `.asm` file directly from the CPU Programmer panel.
- **8255 PPI**: Mode 0 and Port C Bit Set/Reset (BSR) are implemented. Modes 1 and 2 emit explicit diagnostic warnings.
- **Canvas & Editor rendering**: Lightweight zero-CDN interactive SVG canvas and monospace editor with breakpoint gutter ensure offline iframe reliability and instant startup.
- **Execution loop**: DOS execution runs in non-blocking batched `requestAnimationFrame` slices on the main thread (250 instructions/frame) rather than a dedicated Web Worker.
- **Lint script**: `package.json` defines `typecheck` (`tsc --noEmit`), `test` (`vitest run`), and `build` (`vite build`), with no `lint` script configured.
- **Security**: Never uses `eval()` or `new Function()`. Configure a strict Content Security Policy (CSP) header at deployment hosting for static production builds.
