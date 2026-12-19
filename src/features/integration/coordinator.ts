import { Cpu8086Engine } from '@/features/cpu8086/domain/cpu-engine';
import type {
  BusEvent,
  CpuSnapshot,
  ExecutionEvent,
} from '@/features/cpu8086/domain/types';
import { assemble8086 } from '@/features/assembler/domain/assembler';
import type { AssembleResult } from '@/features/assembler/domain/types';
import type { CircuitDocument } from '@/features/circuit-designer/domain/types';
import {
  DigitalCircuitSimulator,
  type ExternalPinDriver,
} from '@/features/circuit-simulation/domain/simulator';
import type {
  SignalValue,
  SimulationSnapshot,
  WaveformPoint,
} from '@/features/circuit-simulation/domain/types';
import {
  Ppi8255,
  type PpiEvent,
  type PpiSnapshot,
} from '@/features/ppi8255/domain/ppi8255';

const MAX_TRACE = 200;
const MAX_BUS = 250;
const MAX_WAVEFORM = 80;
const MAX_LOG = 120;

export interface LogEntry {
  id: number;
  level: 'info' | 'warning' | 'error' | 'success';
  source: 'assembler' | 'cpu' | 'ppi' | 'circuit';
  message: string;
}

export interface CoordinatedState {
  cpu: CpuSnapshot;
  ppi: PpiSnapshot;
  circuit: SimulationSnapshot;
  assembled: AssembleResult | null;
  trace: ExecutionEvent[];
  busEvents: BusEvent[];
  waveform: WaveformPoint[];
  logs: LogEntry[];
}

/**
 * Single deterministic bridge connecting CPU ↔ 8255 PPI ↔ Digital Circuit Simulator.
 * No React or Zustand dependency; cleanly testable in Node/Vitest.
 */
export class SimulationCoordinator {
  readonly cpu: Cpu8086Engine;
  readonly ppi: Ppi8255;
  readonly simulator: DigitalCircuitSimulator;

  private circuitDoc: CircuitDocument;
  private assembled: AssembleResult | null = null;
  private trace: ExecutionEvent[] = [];
  private busEvents: BusEvent[] = [];
  private waveform: WaveformPoint[] = [];
  private logs: LogEntry[] = [];
  private logCounter = 1;
  private lastCircuitSnapshot: SimulationSnapshot;

  constructor(initialCircuit: CircuitDocument) {
    this.circuitDoc = initialCircuit;
    this.ppi = new Ppi8255(initialCircuit.ppiConfig);
    this.cpu = new Cpu8086Engine(this.ppi);
    this.simulator = new DigitalCircuitSimulator();

    this.ppi.subscribe((evt: PpiEvent) => {
      this.addLog(
        evt.type === 'warning' ? 'warning' : 'info',
        'ppi',
        evt.message
      );
    });

    this.lastCircuitSnapshot = this.evaluateCircuit();
  }

  private addLog(
    level: LogEntry['level'],
    source: LogEntry['source'],
    message: string
  ): void {
    this.logs.push({ id: this.logCounter++, level, source, message });
    if (this.logs.length > MAX_LOG) {
      this.logs.splice(0, this.logs.length - MAX_LOG);
    }
  }

  private createDriver(): ExternalPinDriver {
    return {
      getDrivenPinValue: (_componentId, pinId) =>
        this.ppi.getDrivenPinValue(pinId),
      onExternalInputSampled: (_componentId, pinId, value) =>
        this.ppi.setExternalPinInput(pinId, value),
    };
  }

  setCircuit(doc: CircuitDocument): SimulationSnapshot {
    this.circuitDoc = doc;
    this.ppi.setConfig(doc.ppiConfig);
    this.lastCircuitSnapshot = this.evaluateCircuit();
    return this.lastCircuitSnapshot;
  }

  evaluateCircuit(): SimulationSnapshot {
    const snap = this.simulator.evaluate(this.circuitDoc, this.createDriver());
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
          signals[`PA${i}`] = snap.pinValues[`${comp.id}:PA${i}`] ?? 'UNKNOWN';
        }
        for (let i = 0; i < 4; i++) {
          signals[`PB${i}`] = snap.pinValues[`${comp.id}:PB${i}`] ?? 'UNKNOWN';
        }
      }
    }

    this.waveform.push({ step: snap.step, signals });
    if (this.waveform.length > MAX_WAVEFORM) {
      this.waveform.splice(0, this.waveform.length - MAX_WAVEFORM);
    }
  }

  assembleAndLoad(source: string): AssembleResult {
    const res = assemble8086(source, 0);
    this.assembled = res;
    if (!res.success) {
      for (const diag of res.diagnostics) {
        this.addLog(
          diag.severity === 'error' ? 'error' : 'warning',
          'assembler',
          `Line ${diag.line}: ${diag.message}`
        );
      }
      return res;
    }

    this.cpu.reset(true);
    this.ppi.reset();
    this.trace = [];
    this.busEvents = [];
    this.waveform = [];
    this.cpu.loadProgram(res.bytes, 0x1000, res.origin);
    this.evaluateCircuit();
    this.addLog(
      'success',
      'assembler',
      `Assembled ${res.bytes.length} byte(s) at 1000:${res.origin.toString(16).toUpperCase().padStart(4, '0')}H${res.cacheHit ? ' (cached)' : ''}.`
    );
    return res;
  }

  stepCpu(): ExecutionEvent | null {
    // Sample live circuit inputs into PPI before executing CPU instruction
    this.evaluateCircuit();
    const evt = this.cpu.step();
    if (!evt) return null;

    this.trace.push(evt);
    if (this.trace.length > MAX_TRACE) {
      this.trace.splice(0, this.trace.length - MAX_TRACE);
    }

    this.busEvents.push(...evt.busEvents);
    if (this.busEvents.length > MAX_BUS) {
      this.busEvents.splice(0, this.busEvents.length - MAX_BUS);
    }

    // Propagate any PPI outputs driven by CPU OUT straight into the circuit
    this.evaluateCircuit();

    if (evt.fault) {
      this.addLog('error', 'cpu', `Fault at IP=${evt.ip.toString(16).toUpperCase()}H: ${evt.fault}`);
    } else if (evt.halted) {
      this.addLog('info', 'cpu', `CPU halted (HLT) at step ${evt.step}.`);
    }

    return evt;
  }

  runCpuBatch(maxSteps: number, breakpoints?: Set<number>): ExecutionEvent[] {
    const events: ExecutionEvent[] = [];
    for (let i = 0; i < maxSteps; i++) {
      const snap = this.cpu.getSnapshot();
      if (snap.halted || snap.fault) break;
      if (i > 0 && breakpoints?.has(snap.registers.IP)) {
        this.addLog(
          'info',
          'cpu',
          `Breakpoint hit at offset ${snap.registers.IP.toString(16).toUpperCase().padStart(4, '0')}H.`
        );
        break;
      }
      const evt = this.stepCpu();
      if (!evt) break;
      events.push(evt);
    }
    return events;
  }

  reset(source?: string): void {
    this.cpu.reset(true);
    this.ppi.reset();
    this.simulator.reset();
    this.trace = [];
    this.busEvents = [];
    this.waveform = [];
    this.logs = [];
    if (source !== undefined) {
      this.assembleAndLoad(source);
    } else {
      this.evaluateCircuit();
    }
  }

  getState(): CoordinatedState {
    return {
      cpu: this.cpu.getSnapshot(),
      ppi: this.ppi.getSnapshot(),
      circuit: this.lastCircuitSnapshot,
      assembled: this.assembled,
      trace: [...this.trace],
      busEvents: [...this.busEvents],
      waveform: [...this.waveform],
      logs: [...this.logs],
    };
  }
}
