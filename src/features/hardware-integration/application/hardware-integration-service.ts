import { assemble8086 } from '@/features/assembler/domain/assembler';
import type { AssembleResult } from '@/features/assembler/domain/types';
import { validateCircuitElectrical } from '@/features/circuit-designer/domain/electrical-validator';
import {
  DEFAULT_PPI_CONFIG,
} from '@/features/circuit-designer/domain/operations';
import type {
  CircuitComponent,
  CircuitDocument,
  PpiPortConfig,
} from '@/features/circuit-designer/domain/types';
import {
  DigitalCircuitSimulator,
  type ExternalPinDriver,
} from '@/features/circuit-simulation/domain/simulator';
import type {
  SignalValue,
  SimulationSnapshot,
  WaveformPoint,
} from '@/features/circuit-simulation/domain/types';
import { Cpu8086Engine } from '@/features/cpu8086/domain/cpu-engine';
import {
  deriveOperatingMode,
  INTEL_8086_DIP40_PINS,
  type CPUOperatingMode,
} from '@/features/cpu8086/domain/dip40-pinout';
import {
  formatHex,
  type BusEvent,
  type ExecutionEvent,
  type IoPortAdapter,
} from '@/features/cpu8086/domain/types';
import { Ppi8255, type PpiSnapshot } from '@/features/ppi8255/domain/ppi8255';
import { DosBiosRuntime } from '@/features/dos-runtime/domain/dos-bios-services';
import { loadProgramImage } from '@/features/dos-runtime/domain/program-loader';
import { detectRuntimeRequirements } from '@/features/dos-runtime/domain/runtime-detector';
import {
  detectIoPortConflicts,
  findDecoderForPort,
  formatPortHex,
  isPeripheralWiredToDecoder,
  matchDecoderSlot,
  normalizePort16,
  type InputInterfaceSnapshot,
  type IoDecoderSnapshot,
  type OutputLatchSnapshot,
} from '../domain/generic-io';
import type {
  CpuExecutionStatus,
  CpuInstanceSnapshot,
  CpuProgramStatus,
  HardwareIoTraceEvent,
  HardwareLogEntry,
  UnifiedHardwareSnapshot,
} from '../domain/types';

const MAX_TRACE = 200;
const MAX_BUS = 250;
const MAX_IO_EVENTS = 160;
const MAX_WAVEFORM = 80;
const MAX_LOG = 160;

interface CpuRuntime {
  id: string;
  label: string;
  engine: Cpu8086Engine;
  dosRuntime: DosBiosRuntime;
  source: string;
  ioMap: PpiPortConfig;
  configuredMode: CPUOperatingMode;
  targetPpiId: string | null;
  targetDecoderId: string | null;
  codeSegment: number;
  originOffset: number;
  assembled: AssembleResult | null;
  programStatus: CpuProgramStatus;
  sampledInputs: Record<string, SignalValue>;
  lastBusEvent: BusEvent | null;
  trace: ExecutionEvent[];
  busEvents: BusEvent[];
  breakpoints: Set<number>;
}

interface OutputLatchRuntime {
  id: string;
  label: string;
  port: number;
  value: number;
  lastWriteStep: number | null;
  lastCpuId: string | null;
}

interface InputInterfaceRuntime {
  id: string;
  label: string;
  port: number;
  sampledPins: Record<string, SignalValue>;
  lastValue: number;
  lastReadStep: number | null;
  lastCpuId: string | null;
}

interface IoDecoderRuntime {
  id: string;
  label: string;
  baseAddress: number;
  endAddress: number;
  activeSlot: number | null;
  lastPort: number | null;
  lastAccessStep: number | null;
}

/**
 * Clean Architecture Application Service connecting:
 *   Multiple Intel8086 CPU instances <-> Generic I/O Bus / Decoders / Latches / Input Interfaces
 *   (plus legacy 8255 PPI compatibility) <-> DigitalCircuitSimulator.
 *
 * Strictly framework-independent (zero React / Zustand / DOM imports).
 * Every CPU component has isolated registers, 1 MB memory, program, and I/O map.
 */
export class HardwareIntegrationService {
  readonly simulator = new DigitalCircuitSimulator();
  private circuitDoc: CircuitDocument;
  private cpus = new Map<string, CpuRuntime>();
  private ppis = new Map<string, Ppi8255>();
  private outputLatches = new Map<string, OutputLatchRuntime>();
  private inputInterfaces = new Map<string, InputInterfaceRuntime>();
  private ioDecoders = new Map<string, IoDecoderRuntime>();
  private ioEvents: HardwareIoTraceEvent[] = [];
  private lastIoEvent: HardwareIoTraceEvent | null = null;
  private waveform: WaveformPoint[] = [];
  private logs: HardwareLogEntry[] = [];
  private lastCircuitSnapshot: SimulationSnapshot;
  private nextLogId = 1;
  private nextIoId = 1;

  constructor(initialCircuit: CircuitDocument) {
    this.circuitDoc = initialCircuit;
    this.reconcileTopology(initialCircuit);
    this.lastCircuitSnapshot = this.evaluateCircuit();
  }

  private addLog(
    level: HardwareLogEntry['level'],
    source: HardwareLogEntry['source'],
    message: string,
    componentId?: string
  ): void {
    this.logs.push({
      id: this.nextLogId++,
      level,
      source,
      componentId,
      message,
    });
    if (this.logs.length > MAX_LOG) {
      this.logs.splice(0, this.logs.length - MAX_LOG);
    }
  }

  private recordIoEvent(event: Omit<HardwareIoTraceEvent, 'id'>): void {
    const fullEvent: HardwareIoTraceEvent = { id: this.nextIoId++, ...event };
    this.ioEvents.push(fullEvent);
    this.lastIoEvent = fullEvent;
    if (this.ioEvents.length > MAX_IO_EVENTS) {
      this.ioEvents.splice(0, this.ioEvents.length - MAX_IO_EVENTS);
    }
  }

  /**
   * Returns all 8255 PPI component IDs logically linked to a given 8086 CPU component
   * via `cpuConfig.targetPpiId` (explicit CPU Bus Interface binding).
   */
  getConnectedPpiIds(cpuId: string): string[] {
    const cpuComp = this.circuitDoc.components.find(
      (c) => c.id === cpuId && c.type === 'cpu-8086'
    );
    if (!cpuComp) return [];

    const connected = new Set<string>();
    const runtime = this.cpus.get(cpuId);
    const explicit = runtime?.targetPpiId ?? cpuComp.properties.cpuConfig?.targetPpiId;
    if (explicit && this.ppis.has(explicit)) {
      connected.add(explicit);
    }

    // Legacy fallback if an unmigrated document still contains IO_BUS <-> BUS wires
    for (const wire of this.circuitDoc.wires) {
      if (wire.fromComponentId === cpuId && wire.fromPinId === 'IO_BUS') {
        if (this.ppis.has(wire.toComponentId) && wire.toPinId === 'BUS') {
          connected.add(wire.toComponentId);
        }
      } else if (wire.toComponentId === cpuId && wire.toPinId === 'IO_BUS') {
        if (this.ppis.has(wire.fromComponentId) && wire.fromPinId === 'BUS') {
          connected.add(wire.fromComponentId);
        }
      }
    }

    return Array.from(connected);
  }

  private findMatchingOutputLatches(cpuId: string, port16: number): OutputLatchRuntime[] {
    const runtime = this.cpus.get(cpuId);
    const preferredDecoderId = runtime?.targetDecoderId ?? null;
    const allMatching = Array.from(this.outputLatches.values()).filter(
      (l) => l.port === port16
    );
    if (allMatching.length === 0) return [];
    if (preferredDecoderId) {
      const wired = allMatching.filter((l) =>
        isPeripheralWiredToDecoder(this.circuitDoc, preferredDecoderId, l.id)
      );
      if (wired.length > 0) return wired;
      // If CPU has an explicit decoder bound, don't leak to latches wired to a DIFFERENT decoder
      const otherDecoders = Array.from(this.ioDecoders.keys()).filter(
        (id) => id !== preferredDecoderId
      );
      const isolated = allMatching.filter(
        (l) => !otherDecoders.some((decId) => isPeripheralWiredToDecoder(this.circuitDoc, decId, l.id))
      );
      return isolated;
    }
    return allMatching;
  }

  private findMatchingInputInterfaces(cpuId: string, port16: number): InputInterfaceRuntime[] {
    const runtime = this.cpus.get(cpuId);
    const preferredDecoderId = runtime?.targetDecoderId ?? null;
    const allMatching = Array.from(this.inputInterfaces.values()).filter(
      (i) => i.port === port16
    );
    if (allMatching.length === 0) return [];
    if (preferredDecoderId) {
      const wired = allMatching.filter((i) =>
        isPeripheralWiredToDecoder(this.circuitDoc, preferredDecoderId, i.id)
      );
      if (wired.length > 0) return wired;
      const otherDecoders = Array.from(this.ioDecoders.keys()).filter(
        (id) => id !== preferredDecoderId
      );
      const isolated = allMatching.filter(
        (i) => !otherDecoders.some((decId) => isPeripheralWiredToDecoder(this.circuitDoc, decId, i.id))
      );
      return isolated;
    }
    return allMatching;
  }

  private activateDecoderForAccess(cpuId: string, port16: number, step: number): void {
    const runtime = this.cpus.get(cpuId);
    const match = findDecoderForPort(this.circuitDoc, port16, runtime?.targetDecoderId ?? null);
    for (const dec of this.ioDecoders.values()) {
      if (match && dec.id === match.decoderId) {
        dec.activeSlot = match.slot;
        dec.lastPort = port16;
        dec.lastAccessStep = step;
      } else if (
        !runtime?.targetDecoderId ||
        dec.id === runtime.targetDecoderId
      ) {
        dec.activeSlot = null;
      }
    }
  }

  private sampleInputInterfaceByte(iface: InputInterfaceRuntime): number {
    let value = 0;
    for (let i = 0; i < 8; i++) {
      const sig = iface.sampledPins[`D${i}`] ?? 'LOW';
      if (sig === 'HIGH') {
        value |= 1 << i;
      }
    }
    return value & 0xff;
  }

  private createIoRouter(cpuId: string): IoPortAdapter {
    const describePort = (port: number, map: PpiPortConfig): string => {
      const p = port & 0xff;
      if (p === map.portA) return 'Port A';
      if (p === map.portB) return 'Port B';
      if (p === map.portC) return 'Port C';
      if (p === map.control) return 'Control Register';
      return `Unmapped (${formatPortHex(port)})`;
    };

    const resolveLegacyPpi = (): {
      ppiId: string | null;
      ppi: Ppi8255 | null;
      ppiLabel: string | null;
      map: PpiPortConfig;
    } => {
      const runtime = this.cpus.get(cpuId);
      const map = runtime?.ioMap ?? this.circuitDoc.ppiConfig ?? DEFAULT_PPI_CONFIG;
      const connectedIds = this.getConnectedPpiIds(cpuId);
      const ppiId = connectedIds[0] ?? null;
      const ppi = ppiId ? this.ppis.get(ppiId) ?? null : null;
      const ppiComp = ppiId
        ? this.circuitDoc.components.find((c) => c.id === ppiId)
        : undefined;
      return {
        ppiId,
        ppi,
        ppiLabel: ppiComp?.label ?? null,
        map,
      };
    };

    return {
      readPort: (port, width) => {
        const runtime = this.cpus.get(cpuId);
        const port16 = normalizePort16(port);
        const step = (runtime?.engine.getSnapshot().stepCount ?? 0) + 1;

        // 1. Generic 16-bit Input Interface routing
        const matchingInputs = this.findMatchingInputInterfaces(cpuId, port16);
        if (matchingInputs.length > 0) {
          this.activateDecoderForAccess(cpuId, port16, step);
          // Refresh live circuit pins right before sampling the input interface
          this.evaluateCircuit();
          if (matchingInputs.length > 1) {
            this.addLog(
              'warning',
              'io',
              `${runtime?.label ?? cpuId}: Input port conflict at ${formatPortHex(port16)} (${matchingInputs.map((i) => i.label).join(', ')}).`,
              matchingInputs[0].id
            );
          }
          const target = matchingInputs[0];
          const value = this.sampleInputInterfaceByte(target);
          target.lastValue = value;
          target.lastReadStep = step;
          target.lastCpuId = cpuId;

          this.recordIoEvent({
            cpuId,
            cpuLabel: runtime?.label ?? cpuId,
            step,
            operation: 'IN',
            port: port16,
            value,
            ppiId: null,
            ppiLabel: null,
            peripheralId: target.id,
            peripheralLabel: target.label,
            target: `${target.label} (${formatPortHex(port16)})`,
            summary: `${runtime?.label ?? cpuId} IN ${formatPortHex(port16)} ← ${target.label} (${formatHex(value, 2)}H)`,
          });
          return value;
        }

        // 2. Legacy 8255 PPI fallback (for previously saved projects)
        const { ppiId, ppi, ppiLabel, map } = resolveLegacyPpi();
        if (ppi) {
          const targetName = describePort(port, map);
          this.evaluateCircuit();
          ppi.setConfig(map);
          const value = ppi.readPort(port, width);
          this.recordIoEvent({
            cpuId,
            cpuLabel: runtime?.label ?? cpuId,
            step,
            operation: 'IN',
            port: port & 0xff,
            value,
            ppiId,
            ppiLabel,
            peripheralId: ppiId,
            peripheralLabel: ppiLabel,
            target: targetName,
            summary: `${runtime?.label ?? cpuId} IN ${formatHex(port, 2)}H (${ppiLabel} ${targetName}) → ${formatHex(value, 2)}H`,
          });
          return value;
        }

        // 3. Explicit unmapped port handling
        this.activateDecoderForAccess(cpuId, port16, step);
        this.addLog(
          'warning',
          'bus',
          `${runtime?.label ?? cpuId}: IN ${formatPortHex(port16)} — no input peripheral mapped at this port.`,
          cpuId
        );
        this.recordIoEvent({
          cpuId,
          cpuLabel: runtime?.label ?? cpuId,
          step,
          operation: 'IN',
          port: port16,
          value: 0xff,
          ppiId: null,
          ppiLabel: null,
          peripheralId: null,
          peripheralLabel: null,
          target: 'Unmapped',
          summary: `IN ${formatPortHex(port16)} → FFH (unmapped port)`,
        });
        return 0xff;
      },

      writePort: (port, value, width) => {
        const runtime = this.cpus.get(cpuId);
        const port16 = normalizePort16(port);
        const masked = value & 0xff;
        const step = (runtime?.engine.getSnapshot().stepCount ?? 0) + 1;

        // 1. Generic 16-bit Output Latch routing
        const matchingLatches = this.findMatchingOutputLatches(cpuId, port16);
        if (matchingLatches.length > 0) {
          this.activateDecoderForAccess(cpuId, port16, step);
          if (matchingLatches.length > 1) {
            this.addLog(
              'warning',
              'io',
              `${runtime?.label ?? cpuId}: Output port conflict at ${formatPortHex(port16)} (${matchingLatches.map((l) => l.label).join(', ')}).`,
              matchingLatches[0].id
            );
          }
          for (const latch of matchingLatches) {
            latch.value = masked;
            latch.lastWriteStep = step;
            latch.lastCpuId = cpuId;
          }
          const primary = matchingLatches[0];
          this.recordIoEvent({
            cpuId,
            cpuLabel: runtime?.label ?? cpuId,
            step,
            operation: 'OUT',
            port: port16,
            value: masked,
            ppiId: null,
            ppiLabel: null,
            peripheralId: primary.id,
            peripheralLabel: primary.label,
            target: `${primary.label} (${formatPortHex(port16)})`,
            summary: `${runtime?.label ?? cpuId} OUT ${formatPortHex(port16)}, ${formatHex(masked, 2)}H → ${primary.label}`,
          });
          return;
        }

        // 2. Legacy 8255 PPI fallback (for previously saved projects)
        const { ppiId, ppi, ppiLabel, map } = resolveLegacyPpi();
        if (ppi) {
          const targetName = describePort(port, map);
          ppi.setConfig(map);
          ppi.writePort(port, masked, width);
          this.recordIoEvent({
            cpuId,
            cpuLabel: runtime?.label ?? cpuId,
            step,
            operation: 'OUT',
            port: port & 0xff,
            value: masked,
            ppiId,
            ppiLabel,
            peripheralId: ppiId,
            peripheralLabel: ppiLabel,
            target: targetName,
            summary: `${runtime?.label ?? cpuId} OUT ${formatHex(port, 2)}H, ${formatHex(masked, 2)}H → ${ppiLabel} ${targetName}`,
          });
          return;
        }

        // 3. Explicit unmapped port handling
        this.activateDecoderForAccess(cpuId, port16, step);
        this.addLog(
          'warning',
          'bus',
          `${runtime?.label ?? cpuId}: OUT ${formatPortHex(port16)}, ${formatHex(masked, 2)}H — no output latch mapped at this port.`,
          cpuId
        );
        this.recordIoEvent({
          cpuId,
          cpuLabel: runtime?.label ?? cpuId,
          step,
          operation: 'OUT',
          port: port16,
          value: masked,
          ppiId: null,
          ppiLabel: null,
          peripheralId: null,
          peripheralLabel: null,
          target: 'Unmapped',
          summary: `OUT ${formatPortHex(port16)}, ${formatHex(masked, 2)}H (unmapped port)`,
        });
      },
    };
  }

  /**
   * Honest instruction-level derivation of Intel 8086 DIP-40 output pin states.
   * Returns `null` for inputs, power rails, and timing-dependent/unmodeled signals
   * so the simulator keeps them externally sampled or explicitly `UNKNOWN`/`HIGH-Z`.
   */
  private getDrivenCpuPinValue(runtime: CpuRuntime, pinId: string): SignalValue | null {
    const mode = deriveOperatingMode(runtime.sampledInputs.P33, runtime.configuredMode);
    const evt = runtime.lastBusEvent;

    // Never drive input pins, power pins, or MN/MX#
    if (
      pinId === 'P1' ||
      pinId === 'P20' ||
      pinId === 'P40' ||
      pinId === 'P17' ||
      pinId === 'P18' ||
      pinId === 'P19' ||
      pinId === 'P21' ||
      pinId === 'P22' ||
      pinId === 'P23' ||
      pinId === 'P33'
    ) {
      return null;
    }

    // Timing/queue/arbitration signals not modeled at instruction level stay UNKNOWN / HIGH-Z
    if (pinId === 'P25' || pinId === 'P24') {
      return null; // ALE/QS0 and INTA#/QS1 -> UNKNOWN (honest)
    }
    if (mode === 'minimum' && (pinId === 'P31' || pinId === 'P30')) {
      return null; // HOLD input & HLDA unmodeled
    }
    if (mode === 'maximum' && (pinId === 'P31' || pinId === 'P30' || pinId === 'P29')) {
      return null; // RQ/GT0#, RQ/GT1#, LOCK# unmodeled
    }

    // Without a real bus transaction, do NOT fabricate output pin levels
    if (!evt) return null;

    const isRead = evt.operation === 'MEMR' || evt.operation === 'IOR';
    const isWrite = evt.operation === 'MEMW' || evt.operation === 'IOW';
    const isMemory = evt.operation === 'MEMR' || evt.operation === 'MEMW';

    // AD0..AD15 (P16..P2, P39) -> last instruction data phase bits (snapshot only)
    if (pinId === 'P39') {
      return evt.width === 16 ? ((evt.data >> 15) & 1 ? 'HIGH' : 'LOW') : 'HIGH-Z';
    }
    const pNum = parseInt(pinId.slice(1), 10);
    if (pNum >= 2 && pNum <= 16) {
      const bit = 16 - pNum; // P16 -> AD0, P2 -> AD14
      if (evt.width === 8 && bit >= 8) return 'HIGH-Z';
      return (evt.data >> bit) & 1 ? 'HIGH' : 'LOW';
    }

    // A16/S3..A19/S6 (P38..P35) -> upper physical address bits on memory cycles
    if (pinId === 'P38') return isMemory ? ((evt.address >> 16) & 1 ? 'HIGH' : 'LOW') : 'LOW';
    if (pinId === 'P37') return isMemory ? ((evt.address >> 17) & 1 ? 'HIGH' : 'LOW') : 'LOW';
    if (pinId === 'P36') return isMemory ? ((evt.address >> 18) & 1 ? 'HIGH' : 'LOW') : 'LOW';
    if (pinId === 'P35') return isMemory ? ((evt.address >> 19) & 1 ? 'HIGH' : 'LOW') : 'LOW';

    // BHE#/S7 (P34) -> active-low for 16-bit word or odd-address byte access
    if (pinId === 'P34') {
      const enablesHighByte = evt.width === 16 || (evt.address & 1) === 1;
      return enablesHighByte ? 'LOW' : 'HIGH';
    }

    // RD# (P32) -> active-low on MEMR/IOR
    if (pinId === 'P32') return isRead ? 'LOW' : 'HIGH';

    if (mode === 'minimum') {
      if (pinId === 'P29') return isWrite ? 'LOW' : 'HIGH'; // WR#
      if (pinId === 'P28') return isMemory ? 'HIGH' : 'LOW'; // M/IO
      if (pinId === 'P27') return isWrite ? 'HIGH' : 'LOW'; // DT/R
      if (pinId === 'P26') return isRead || isWrite ? 'LOW' : 'HIGH'; // DEN#
    } else {
      // Maximum mode active-low 8288 status encoding (S2, S1, S0):
      // IOR = 001, IOW = 010, MEMR = 101, MEMW = 110, passive = 111
      const s2 = evt.operation === 'IOR' || evt.operation === 'IOW' ? 'LOW' : 'HIGH';
      const s1 = evt.operation === 'MEMR' || evt.operation === 'MEMW' ? 'LOW' : 'HIGH';
      const s0 = isRead ? 'LOW' : 'HIGH';
      if (pinId === 'P28') return s2;
      if (pinId === 'P27') return s1;
      if (pinId === 'P26') return s0;
    }

    return null;
  }

  private createExternalDriver(): ExternalPinDriver {
    return {
      getDrivenPinValue: (componentId, pinId) => {
        const latch = this.outputLatches.get(componentId);
        if (latch) {
          if (pinId.startsWith('Q')) {
            const bit = parseInt(pinId.slice(1), 10);
            if (Number.isFinite(bit) && bit >= 0 && bit <= 7) {
              return (latch.value >> bit) & 1 ? 'HIGH' : 'LOW';
            }
          }
          return null;
        }
        const dec = this.ioDecoders.get(componentId);
        if (dec) {
          if (pinId.startsWith('CS')) {
            const slot = parseInt(pinId.slice(2), 10);
            if (Number.isFinite(slot) && slot >= 0 && slot <= 3) {
              return dec.activeSlot === slot ? 'HIGH' : 'LOW';
            }
          }
          return null;
        }
        const ppi = this.ppis.get(componentId);
        if (ppi) return ppi.getDrivenPinValue(pinId);
        const cpu = this.cpus.get(componentId);
        if (cpu) return this.getDrivenCpuPinValue(cpu, pinId);
        return null;
      },
      onExternalInputSampled: (componentId, pinId, value) => {
        const iface = this.inputInterfaces.get(componentId);
        if (iface) {
          if (pinId.startsWith('D')) {
            iface.sampledPins[pinId] = value;
          }
          return;
        }
        const ppi = this.ppis.get(componentId);
        if (ppi) {
          ppi.setExternalPinInput(pinId, value);
          return;
        }
        const cpu = this.cpus.get(componentId);
        if (cpu) {
          cpu.sampledInputs[pinId] = value;
        }
      },
    };
  }

  /**
   * Keeps CPU, generic I/O peripheral, and legacy PPI runtime registries synchronized
   * with the circuit topology. Existing CPU state is preserved when moving/rotating or wiring.
   */
  reconcileTopology(doc: CircuitDocument): SimulationSnapshot {
    this.circuitDoc = doc;

    const livePpiIds = new Set<string>();
    const liveCpuIds = new Set<string>();
    const liveLatchIds = new Set<string>();
    const liveInputIds = new Set<string>();
    const liveDecoderIds = new Set<string>();

    for (const comp of doc.components) {
      if (comp.type === 'output-latch-8') {
        liveLatchIds.add(comp.id);
        const port = normalizePort16(comp.properties.ioAddress ?? 0x0300);
        const existing = this.outputLatches.get(comp.id);
        if (!existing) {
          this.outputLatches.set(comp.id, {
            id: comp.id,
            label: comp.label,
            port,
            value: 0,
            lastWriteStep: null,
            lastCpuId: null,
          });
        } else {
          existing.label = comp.label;
          existing.port = port;
        }
      } else if (comp.type === 'input-interface-8') {
        liveInputIds.add(comp.id);
        const port = normalizePort16(comp.properties.ioAddress ?? 0x0300);
        const existing = this.inputInterfaces.get(comp.id);
        if (!existing) {
          this.inputInterfaces.set(comp.id, {
            id: comp.id,
            label: comp.label,
            port,
            sampledPins: {},
            lastValue: 0,
            lastReadStep: null,
            lastCpuId: null,
          });
        } else {
          existing.label = comp.label;
          existing.port = port;
        }
      } else if (comp.type === 'io-decoder') {
        liveDecoderIds.add(comp.id);
        const base = normalizePort16(comp.properties.ioAddress ?? 0x0300);
        const end = Math.max(base, normalizePort16(comp.properties.ioAddressEnd ?? base + 3));
        const existing = this.ioDecoders.get(comp.id);
        if (!existing) {
          this.ioDecoders.set(comp.id, {
            id: comp.id,
            label: comp.label,
            baseAddress: base,
            endAddress: end,
            activeSlot: null,
            lastPort: null,
            lastAccessStep: null,
          });
        } else {
          existing.label = comp.label;
          existing.baseAddress = base;
          existing.endAddress = end;
        }
      } else if (comp.type === 'ppi-8255') {
        livePpiIds.add(comp.id);
        if (!this.ppis.has(comp.id)) {
          const ppi = new Ppi8255({ ...doc.ppiConfig });
          ppi.subscribe((evt) => {
            this.addLog(
              evt.type === 'warning' ? 'warning' : 'info',
              'ppi',
              `${comp.label}: ${evt.message}`,
              comp.id
            );
          });
          this.ppis.set(comp.id, ppi);
        }
      } else if (comp.type === 'cpu-8086') {
        liveCpuIds.add(comp.id);
        const existing = this.cpus.get(comp.id);
        const cfg = comp.properties.cpuConfig;
        if (!existing) {
          const ioMap: PpiPortConfig = cfg?.ioMap
            ? { ...cfg.ioMap }
            : { ...doc.ppiConfig };
          const engine = new Cpu8086Engine(this.createIoRouter(comp.id));
          const dosRuntime = new DosBiosRuntime();
          engine.setInterruptHandler(dosRuntime);
          const runtime: CpuRuntime = {
            id: comp.id,
            label: comp.label,
            engine,
            dosRuntime,
            source: cfg?.assemblySource ?? '',
            ioMap,
            configuredMode: cfg?.operatingMode ?? 'minimum',
            targetPpiId: cfg?.targetPpiId ?? null,
            targetDecoderId: cfg?.targetDecoderId ?? null,
            codeSegment: cfg?.codeSegment ?? 0x1000,
            originOffset: cfg?.originOffset ?? 0x0000,
            assembled: null,
            programStatus: 'empty',
            sampledInputs: {},
            lastBusEvent: null,
            trace: [],
            busEvents: [],
            breakpoints: new Set(),
          };
          this.cpus.set(comp.id, runtime);
        } else {
          existing.label = comp.label;
          if (cfg?.ioMap) {
            existing.ioMap = { ...cfg.ioMap };
          }
          if (cfg?.operatingMode) {
            existing.configuredMode = cfg.operatingMode;
          }
          if (cfg?.targetPpiId !== undefined) {
            existing.targetPpiId = cfg.targetPpiId ?? null;
          }
          if (cfg?.targetDecoderId !== undefined) {
            existing.targetDecoderId = cfg.targetDecoderId ?? null;
          }
          if (cfg?.assemblySource !== undefined && cfg.assemblySource !== existing.source) {
            existing.source = cfg.assemblySource;
          }
        }
      }
    }

    // Remove deleted components' runtimes
    for (const id of Array.from(this.outputLatches.keys())) {
      if (!liveLatchIds.has(id)) this.outputLatches.delete(id);
    }
    for (const id of Array.from(this.inputInterfaces.keys())) {
      if (!liveInputIds.has(id)) this.inputInterfaces.delete(id);
    }
    for (const id of Array.from(this.ioDecoders.keys())) {
      if (!liveDecoderIds.has(id)) this.ioDecoders.delete(id);
    }
    for (const id of Array.from(this.ppis.keys())) {
      if (!livePpiIds.has(id)) this.ppis.delete(id);
    }
    for (const id of Array.from(this.cpus.keys())) {
      if (!liveCpuIds.has(id)) this.cpus.delete(id);
    }

    // Keep decoder slot metadata sane when addresses change
    for (const dec of this.ioDecoders.values()) {
      if (dec.lastPort !== null) {
        dec.activeSlot = matchDecoderSlot(dec.baseAddress, dec.endAddress, dec.lastPort);
      }
    }

    this.lastCircuitSnapshot = this.evaluateCircuit();
    return this.lastCircuitSnapshot;
  }

  evaluateCircuit(): SimulationSnapshot {
    const snap = this.simulator.evaluate(
      this.circuitDoc,
      this.createExternalDriver()
    );
    this.lastCircuitSnapshot = snap;
    this.recordWaveform(snap);
    return snap;
  }

  private recordWaveform(snap: SimulationSnapshot): void {
    const signals: Record<string, SignalValue> = {};
    for (const comp of this.circuitDoc.components) {
      if (comp.type === 'switch' || comp.type === 'button') {
        signals[`${comp.label}:OUT`] =
          snap.pinValues[`${comp.id}:out`] ?? 'UNKNOWN';
      } else if (comp.type === 'led') {
        signals[`${comp.label}:IN`] =
          snap.pinValues[`${comp.id}:in`] ?? 'UNKNOWN';
      } else if (comp.type === 'ppi-8255') {
        for (let i = 0; i < 4; i++) {
          signals[`${comp.label}.PA${i}`] =
            snap.pinValues[`${comp.id}:PA${i}`] ?? 'UNKNOWN';
        }
        for (let i = 0; i < 2; i++) {
          signals[`${comp.label}.PB${i}`] =
            snap.pinValues[`${comp.id}:PB${i}`] ?? 'UNKNOWN';
        }
      }
    }

    this.waveform.push({ step: snap.step, signals });
    if (this.waveform.length > MAX_WAVEFORM) {
      this.waveform.splice(0, this.waveform.length - MAX_WAVEFORM);
    }
  }

  getCpuEngine(cpuId: string): Cpu8086Engine | null {
    return this.cpus.get(cpuId)?.engine ?? null;
  }

  updateCpuSource(cpuId: string, source: string): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    runtime.source = source;
  }

  updateCpuIoMap(cpuId: string, ioMap: PpiPortConfig): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    runtime.ioMap = { ...ioMap };
    for (const ppiId of this.getConnectedPpiIds(cpuId)) {
      this.ppis.get(ppiId)?.setConfig(ioMap);
    }
  }

  setCpuOperatingMode(cpuId: string, mode: CPUOperatingMode): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    runtime.configuredMode = mode;
    this.circuitDoc = {
      ...this.circuitDoc,
      components: this.circuitDoc.components.map((c) =>
        c.id === cpuId && c.properties.cpuConfig
          ? {
              ...c,
              properties: {
                ...c.properties,
                cpuConfig: { ...c.properties.cpuConfig, operatingMode: mode },
              },
            }
          : c
      ),
    };
    this.evaluateCircuit();
  }

  setCpuTargetPpi(cpuId: string, ppiId: string | null): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    runtime.targetPpiId = ppiId;
    if (ppiId) {
      this.ppis.get(ppiId)?.setConfig(runtime.ioMap);
    }
    this.addLog(
      'info',
      'bus',
      ppiId
        ? `${runtime.label}: bound instruction-level I/O bus to ${ppiId}.`
        : `${runtime.label}: unbound instruction-level I/O bus.`,
      cpuId
    );
  }

  setCpuBreakpoints(cpuId: string, lines: Set<number>): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    runtime.breakpoints = new Set(lines);
  }

  assembleCpu(cpuId: string, sourceOverride?: string): AssembleResult | null {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return null;
    if (sourceOverride !== undefined) {
      runtime.source = sourceOverride;
    }

    const res = assemble8086(runtime.source, runtime.originOffset);
    runtime.assembled = res;

    if (!res.success) {
      runtime.programStatus = 'error';
      for (const diag of res.diagnostics) {
        this.addLog(
          diag.severity === 'error' ? 'error' : 'warning',
          'assembler',
          `${runtime.label} L${diag.line}: ${diag.message}`,
          cpuId
        );
      }
    } else {
      runtime.programStatus = 'assembled';
      this.addLog(
        'success',
        'assembler',
        `${runtime.label}: assembled ${res.bytes.length} byte(s)${res.cacheHit ? ' (cached)' : ''}.`,
        cpuId
      );
    }
    return res;
  }

  loadProgramIntoCpu(cpuId: string): boolean {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return false;
    if (!runtime.assembled?.success) {
      const res = this.assembleCpu(cpuId);
      if (!res?.success) return false;
    }

    const assembled = runtime.assembled!;
    runtime.dosRuntime.reset();
    runtime.engine.reset(true);
    let loadedSeg = runtime.codeSegment;
    let loadedOff = assembled.origin;
    if (assembled.programImage) {
      loadProgramImage(runtime.engine, assembled.programImage);
      loadedSeg = assembled.programImage.codeSegment;
      loadedOff = assembled.programImage.entryOffset;
      runtime.codeSegment = loadedSeg;
    } else {
      runtime.engine.loadProgram(
        assembled.bytes,
        runtime.codeSegment,
        assembled.origin
      );
    }
    runtime.trace = [];
    runtime.busEvents = [];
    runtime.lastBusEvent = null;
    runtime.programStatus = 'loaded';
    runtime.dosRuntime.setStatus('idle');

    // Reset connected legacy PPIs and generic output latches/decoders scoped to this CPU
    for (const ppiId of this.getConnectedPpiIds(cpuId)) {
      this.ppis.get(ppiId)?.reset();
    }
    for (const latch of this.outputLatches.values()) {
      const boundToOtherCpu =
        runtime.targetDecoderId &&
        Array.from(this.ioDecoders.keys()).some(
          (decId) =>
            decId !== runtime.targetDecoderId &&
            isPeripheralWiredToDecoder(this.circuitDoc, decId, latch.id)
        );
      if (!boundToOtherCpu) {
        latch.value = 0;
        latch.lastWriteStep = null;
        latch.lastCpuId = null;
      }
    }
    for (const dec of this.ioDecoders.values()) {
      if (!runtime.targetDecoderId || dec.id === runtime.targetDecoderId) {
        dec.activeSlot = null;
        dec.lastPort = null;
        dec.lastAccessStep = null;
      }
    }
    this.evaluateCircuit();

    this.addLog(
      'info',
      assembled.isMasmModel ? 'dos' : 'cpu',
      `${runtime.label}: loaded ${assembled.bytes.length} byte(s)${assembled.isMasmModel ? ' (MASM small model)' : ''} at ${formatHex(loadedSeg)}:${formatHex(loadedOff)}H.`,
      cpuId
    );
    return true;
  }

  assembleAndLoadCpu(cpuId: string, sourceOverride?: string): AssembleResult | null {
    const res = this.assembleCpu(cpuId, sourceOverride);
    if (res?.success) {
      this.loadProgramIntoCpu(cpuId);
    }
    return res;
  }

  stepCpu(cpuId: string): ExecutionEvent | null {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return null;

    if (runtime.programStatus !== 'loaded') {
      const loaded = this.loadProgramIntoCpu(cpuId);
      if (!loaded) return null;
    }

    // Sample circuit inputs before executing instruction
    this.evaluateCircuit();
    const evt = runtime.engine.step();
    if (!evt) return null;

    runtime.trace.push(evt);
    if (runtime.trace.length > MAX_TRACE) {
      runtime.trace.splice(0, runtime.trace.length - MAX_TRACE);
    }

    runtime.busEvents.push(...evt.busEvents);
    if (evt.busEvents.length > 0) {
      runtime.lastBusEvent = evt.busEvents[evt.busEvents.length - 1];
    }
    if (runtime.busEvents.length > MAX_BUS) {
      runtime.busEvents.splice(0, runtime.busEvents.length - MAX_BUS);
    }

    // Propagate any PPI outputs driven by CPU OUT straight to circuit LEDs / 7-seg displays
    this.evaluateCircuit();

    if (evt.fault) {
      runtime.dosRuntime.setStatus('error', evt.fault);
      this.addLog(
        'error',
        'cpu',
        `${runtime.label} fault at IP=${formatHex(evt.ip)}H: ${evt.fault}`,
        cpuId
      );
    } else if (evt.waitingForInput) {
      // DosBiosRuntime already switched status to 'waiting-for-input'
    } else if (evt.halted) {
      const dosSnap = runtime.dosRuntime.getSnapshot();
      if (dosSnap.status !== 'completed') {
        runtime.dosRuntime.setStatus('completed');
      }
      this.addLog(
        'info',
        dosSnap.exitCode !== null ? 'dos' : 'cpu',
        dosSnap.exitCode !== null
          ? `${runtime.label}: program exited with code ${dosSnap.exitCode}.`
          : `${runtime.label} halted (HLT).`,
        cpuId
      );
    }

    return evt;
  }

  runCpuBatch(cpuId: string, maxSteps = 25): ExecutionEvent[] {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return [];

    if (runtime.programStatus !== 'loaded') {
      if (!this.loadProgramIntoCpu(cpuId)) return [];
    }

    const curDosStatus = runtime.dosRuntime.getSnapshot().status;
    if (curDosStatus === 'idle' || curDosStatus === 'paused' || curDosStatus === 'stopped') {
      runtime.dosRuntime.setStatus('running');
    }

    const bpOffsets = new Set<number>();
    for (const entry of runtime.assembled?.sourceMap ?? []) {
      if (runtime.breakpoints.has(entry.line)) {
        bpOffsets.add(entry.address);
      }
    }

    const events: ExecutionEvent[] = [];
    for (let i = 0; i < maxSteps; i++) {
      const snap = runtime.engine.getSnapshot();
      if (snap.halted || snap.fault || snap.waitingForInput) break;
      if (i > 0 && bpOffsets.has(snap.registers.IP)) {
        runtime.dosRuntime.setStatus('paused');
        this.addLog(
          'info',
          'cpu',
          `${runtime.label}: breakpoint hit at ${formatHex(snap.registers.IP)}H.`,
          cpuId
        );
        break;
      }
      const evt = this.stepCpu(cpuId);
      if (!evt) break;
      events.push(evt);
      if (evt.waitingForInput || evt.halted || evt.fault) break;
    }
    return events;
  }

  submitTerminalKey(cpuId: string, key: string): boolean {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return false;
    return runtime.dosRuntime.submitKey(key, runtime.engine);
  }

  submitTerminalText(cpuId: string, text: string): boolean {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return false;
    return runtime.dosRuntime.submitText(text, runtime.engine);
  }

  clearTerminal(cpuId: string): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    runtime.dosRuntime.console.clearScreen();
  }

  pauseCpu(cpuId: string): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    const status = runtime.dosRuntime.getSnapshot().status;
    if (status === 'running' || status === 'idle') {
      runtime.dosRuntime.setStatus('paused');
    }
  }

  resumeCpu(cpuId: string): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    const snap = runtime.engine.getSnapshot();
    if (!snap.halted && !snap.fault && !snap.waitingForInput) {
      runtime.dosRuntime.setStatus('running');
    }
  }

  stopCpu(cpuId: string): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    runtime.dosRuntime.setStatus('stopped');
    this.addLog('info', 'dos', `${runtime.label}: execution stopped.`, cpuId);
  }

  restartCpu(cpuId: string): boolean {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return false;
    if (!this.loadProgramIntoCpu(cpuId)) return false;
    runtime.dosRuntime.setStatus('running');
    return true;
  }

  setVirtualDate(cpuId: string, iso: string | null): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    runtime.dosRuntime.setVirtualDate(iso);
  }

  getDosRuntime(cpuId: string): DosBiosRuntime | null {
    return this.cpus.get(cpuId)?.dosRuntime ?? null;
  }

  resetCpu(cpuId: string): void {
    const runtime = this.cpus.get(cpuId);
    if (!runtime) return;
    runtime.dosRuntime.reset();
    runtime.engine.reset(true);
    runtime.trace = [];
    runtime.busEvents = [];
    runtime.lastBusEvent = null;
    for (const ppiId of this.getConnectedPpiIds(cpuId)) {
      this.ppis.get(ppiId)?.reset();
    }
    for (const latch of this.outputLatches.values()) {
      const boundToOtherCpu =
        runtime.targetDecoderId &&
        Array.from(this.ioDecoders.keys()).some(
          (decId) =>
            decId !== runtime.targetDecoderId &&
            isPeripheralWiredToDecoder(this.circuitDoc, decId, latch.id)
        );
      if (!boundToOtherCpu) {
        latch.value = 0;
        latch.lastWriteStep = null;
        latch.lastCpuId = null;
      }
    }
    for (const dec of this.ioDecoders.values()) {
      if (!runtime.targetDecoderId || dec.id === runtime.targetDecoderId) {
        dec.activeSlot = null;
        dec.lastPort = null;
        dec.lastAccessStep = null;
      }
    }
    if (runtime.assembled?.success) {
      if (runtime.assembled.programImage) {
        loadProgramImage(runtime.engine, runtime.assembled.programImage);
      } else {
        runtime.engine.loadProgram(
          runtime.assembled.bytes,
          runtime.codeSegment,
          runtime.assembled.origin
        );
      }
      runtime.programStatus = 'loaded';
    } else {
      runtime.programStatus = 'empty';
    }
    this.evaluateCircuit();
    this.addLog('info', 'cpu', `${runtime.label} reset.`, cpuId);
  }

  resetAll(): void {
    this.ioEvents = [];
    this.lastIoEvent = null;
    this.waveform = [];
    this.logs = [];
    this.simulator.reset();
    for (const ppi of this.ppis.values()) {
      ppi.reset();
    }
    for (const latch of this.outputLatches.values()) {
      latch.value = 0;
      latch.lastWriteStep = null;
      latch.lastCpuId = null;
    }
    for (const iface of this.inputInterfaces.values()) {
      iface.lastValue = 0;
      iface.lastReadStep = null;
      iface.lastCpuId = null;
    }
    for (const dec of this.ioDecoders.values()) {
      dec.activeSlot = null;
      dec.lastPort = null;
      dec.lastAccessStep = null;
    }
    for (const id of this.cpus.keys()) {
      this.resetCpu(id);
    }
    this.evaluateCircuit();
  }

  getCpuIds(): string[] {
    return Array.from(this.cpus.keys());
  }

  getSnapshot(): UnifiedHardwareSnapshot {
    const cpus: Record<string, CpuInstanceSnapshot> = {};
    for (const [id, runtime] of this.cpus.entries()) {
      const snap = runtime.engine.getSnapshot();
      const mnMxSignal = this.lastCircuitSnapshot.pinValues[`${id}:P33`];
      const effectiveMode = deriveOperatingMode(mnMxSignal, runtime.configuredMode);
      const modeSource =
        mnMxSignal === 'HIGH' || mnMxSignal === 'LOW' ? 'pin-33' : 'configured';

      const pinStates: Record<string, SignalValue> = {};
      for (const spec of INTEL_8086_DIP40_PINS) {
        const key = `${id}:${spec.pinId}`;
        pinStates[spec.pinId] = this.lastCircuitSnapshot.pinValues[key] ?? 'UNKNOWN';
      }

      const dosSnap = runtime.dosRuntime.getSnapshot();
      let executionStatus: CpuExecutionStatus = 'ready';
      if (snap.fault) executionStatus = 'fault';
      else if (snap.waitingForInput || dosSnap.status === 'waiting-for-input') {
        executionStatus = 'waiting-for-input';
      } else if (dosSnap.status === 'paused') executionStatus = 'paused';
      else if (dosSnap.status === 'stopped') executionStatus = 'stopped';
      else if (dosSnap.status === 'completed' && dosSnap.exitCode !== null) {
        executionStatus = 'completed';
      } else if (snap.halted) executionStatus = 'halted';
      else if (dosSnap.status === 'running') executionStatus = 'running';

      cpus[id] = {
        id,
        label: runtime.label,
        source: runtime.source,
        ioMap: { ...runtime.ioMap },
        operatingMode: effectiveMode,
        configuredMode: runtime.configuredMode,
        modeSource,
        connectedPpiIds: this.getConnectedPpiIds(id),
        programStatus: runtime.programStatus,
        executionStatus,
        assembled: runtime.assembled,
        runtimeRequirements: detectRuntimeRequirements(runtime.assembled),
        cpu: snap,
        dos: dosSnap,
        pinStates,
        lastBusEvent: runtime.lastBusEvent,
        trace: [...runtime.trace],
        busEvents: [...runtime.busEvents],
      };
    }

    const ppis: Record<string, PpiSnapshot> = {};
    for (const [id, ppi] of this.ppis.entries()) {
      ppis[id] = ppi.getSnapshot();
    }

    const outputLatches: Record<string, OutputLatchSnapshot> = {};
    for (const [id, l] of this.outputLatches.entries()) {
      outputLatches[id] = {
        id: l.id,
        label: l.label,
        port: l.port,
        value: l.value,
        lastWriteStep: l.lastWriteStep,
        lastCpuId: l.lastCpuId,
      };
    }

    const inputInterfaces: Record<string, InputInterfaceSnapshot> = {};
    for (const [id, iface] of this.inputInterfaces.entries()) {
      inputInterfaces[id] = {
        id: iface.id,
        label: iface.label,
        port: iface.port,
        value: this.sampleInputInterfaceByte(iface),
        lastReadStep: iface.lastReadStep,
        lastCpuId: iface.lastCpuId,
      };
    }

    const ioDecoders: Record<string, IoDecoderSnapshot> = {};
    for (const [id, d] of this.ioDecoders.entries()) {
      ioDecoders[id] = {
        id: d.id,
        label: d.label,
        baseAddress: d.baseAddress,
        endAddress: d.endAddress,
        activeSlot: d.activeSlot,
        lastPort: d.lastPort,
        lastAccessStep: d.lastAccessStep,
      };
    }

    return {
      cpus,
      ppis,
      outputLatches,
      inputInterfaces,
      ioDecoders,
      ioConflicts: detectIoPortConflicts(this.circuitDoc),
      lastIoEvent: this.lastIoEvent,
      circuit: this.lastCircuitSnapshot,
      electricalDiagnostics: validateCircuitElectrical(
        this.circuitDoc,
        this.lastCircuitSnapshot.pinValues
      ),
      ioEvents: [...this.ioEvents],
      waveform: [...this.waveform],
      logs: [...this.logs],
    };
  }
}

/** Helper to migrate legacy projects without a cpu-8086 component into the unified DIP-40 canvas model. */
export function ensureUnifiedCpuComponent(
  circuit: CircuitDocument,
  legacySource: string
): CircuitDocument {
  const hasCpu = circuit.components.some((c) => c.type === 'cpu-8086');
  if (hasCpu) return circuit;

  const firstPpi = circuit.components.find((c) => c.type === 'ppi-8255');
  const cpuComp: CircuitComponent = {
    id: 'cpu-1',
    type: 'cpu-8086',
    label: 'Intel 8086',
    position: { x: firstPpi ? Math.max(40, firstPpi.position.x - 280) : 60, y: 40 },
    rotation: 0,
    properties: {
      cpuConfig: {
        assemblySource: legacySource,
        ioMap: { ...circuit.ppiConfig },
        operatingMode: 'minimum',
        ...(firstPpi ? { targetPpiId: firstPpi.id } : {}),
        codeSegment: 0x1000,
        originOffset: 0x0000,
      },
    },
  };

  const shiftedComponents = circuit.components.map((c) =>
    firstPpi && firstPpi.position.x < 280
      ? { ...c, position: { x: c.position.x + 280, y: c.position.y } }
      : c
  );

  return {
    ...circuit,
    components: [cpuComp, ...shiftedComponents],
    wires: [...circuit.wires],
  };
}
