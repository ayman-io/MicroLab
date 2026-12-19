import type { CpuSnapshot, ExecutionEvent } from '@/features/cpu8086/domain/types';
import type { SimulationSnapshot } from '@/features/circuit-simulation/domain/types';

export const WORKER_PROTOCOL_VERSION = 1;

export type CpuWorkerRequest =
  | { version: 1; type: 'reset'; clearMemory: boolean }
  | { version: 1; type: 'load'; bytes: number[]; segment: number; offset: number }
  | { version: 1; type: 'step' }
  | { version: 1; type: 'run'; maxSteps: number; breakpoints: number[] };

export type CpuWorkerResponse =
  | { version: 1; type: 'snapshot'; snapshot: CpuSnapshot }
  | { version: 1; type: 'step-result'; event: ExecutionEvent | null; snapshot: CpuSnapshot }
  | { version: 1; type: 'error'; message: string };

export type CircuitWorkerResponse =
  | { version: 1; type: 'circuit-snapshot'; snapshot: SimulationSnapshot }
  | { version: 1; type: 'error'; message: string };
