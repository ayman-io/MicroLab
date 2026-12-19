import type { AssembleResult } from '@/features/assembler/domain/types';
import type { PpiPortConfig } from '@/features/circuit-designer/domain/types';
import type {
  BusEvent,
  CpuSnapshot,
  ExecutionEvent,
} from '@/features/cpu8086/domain/types';
import type { CPUOperatingMode } from '@/features/cpu8086/domain/dip40-pinout';
import type { ElectricalDiagnostic } from '@/features/circuit-designer/domain/electrical-validator';
import type {
  SignalValue,
  SimulationSnapshot,
  WaveformPoint,
} from '@/features/circuit-simulation/domain/types';
import type { PpiSnapshot } from '@/features/ppi8255/domain/ppi8255';
import type { DosRuntimeSnapshot } from '@/features/dos-runtime/domain/types';
import type { RuntimeRequirements } from '@/features/dos-runtime/domain/runtime-detector';
import type {
  InputInterfaceSnapshot,
  IoDecoderSnapshot,
  IoPortConflict,
  OutputLatchSnapshot,
} from './generic-io';

export type CpuProgramStatus = 'empty' | 'assembled' | 'loaded' | 'error';

export type CpuExecutionStatus =
  | 'ready'
  | 'running'
  | 'paused'
  | 'waiting-for-input'
  | 'completed'
  | 'stopped'
  | 'halted'
  | 'fault';

export interface HardwareIoTraceEvent {
  id: number;
  cpuId: string;
  cpuLabel: string;
  step: number;
  operation: 'IN' | 'OUT';
  port: number;
  value: number;
  ppiId: string | null;
  ppiLabel: string | null;
  peripheralId?: string | null;
  peripheralLabel?: string | null;
  target: string;
  summary: string;
}

export interface HardwareLogEntry {
  id: number;
  level: 'info' | 'warning' | 'error' | 'success';
  source: 'assembler' | 'cpu' | 'ppi' | 'io' | 'circuit' | 'bus' | 'dos';
  componentId?: string;
  message: string;
}

export interface CpuInstanceSnapshot {
  id: string;
  label: string;
  source: string;
  ioMap: PpiPortConfig;
  operatingMode: CPUOperatingMode;
  configuredMode: CPUOperatingMode;
  modeSource: 'configured' | 'pin-33';
  connectedPpiIds: string[];
  programStatus: CpuProgramStatus;
  executionStatus: CpuExecutionStatus;
  assembled: AssembleResult | null;
  runtimeRequirements: RuntimeRequirements;
  cpu: CpuSnapshot;
  dos: DosRuntimeSnapshot;
  pinStates: Record<string, SignalValue>;
  lastBusEvent: BusEvent | null;
  trace: ExecutionEvent[];
  busEvents: BusEvent[];
}

export interface UnifiedHardwareSnapshot {
  cpus: Record<string, CpuInstanceSnapshot>;
  ppis: Record<string, PpiSnapshot>;
  outputLatches: Record<string, OutputLatchSnapshot>;
  inputInterfaces: Record<string, InputInterfaceSnapshot>;
  ioDecoders: Record<string, IoDecoderSnapshot>;
  ioConflicts: IoPortConflict[];
  lastIoEvent: HardwareIoTraceEvent | null;
  circuit: SimulationSnapshot;
  electricalDiagnostics: ElectricalDiagnostic[];
  ioEvents: HardwareIoTraceEvent[];
  waveform: WaveformPoint[];
  logs: HardwareLogEntry[];
}
