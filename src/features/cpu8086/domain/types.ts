export type Reg16 =
  | 'AX'
  | 'BX'
  | 'CX'
  | 'DX'
  | 'SP'
  | 'BP'
  | 'SI'
  | 'DI'
  | 'CS'
  | 'DS'
  | 'SS'
  | 'ES'
  | 'IP'
  | 'FLAGS';

export type Reg8 = 'AL' | 'CL' | 'DL' | 'BL' | 'AH' | 'CH' | 'DH' | 'BH';

export type SegReg = 'ES' | 'CS' | 'SS' | 'DS';

export type RegisterName = Reg16 | Reg8;

export enum FlagBit {
  CF = 0,
  PF = 2,
  AF = 4,
  ZF = 6,
  SF = 7,
  TF = 8,
  IF = 9,
  DF = 10,
  OF = 11,
}

export interface FlagsView {
  CF: boolean;
  PF: boolean;
  AF: boolean;
  ZF: boolean;
  SF: boolean;
  TF: boolean;
  IF: boolean;
  DF: boolean;
  OF: boolean;
}

export interface CpuRegisters {
  AX: number;
  BX: number;
  CX: number;
  DX: number;
  SP: number;
  BP: number;
  SI: number;
  DI: number;
  CS: number;
  DS: number;
  SS: number;
  ES: number;
  IP: number;
  FLAGS: number;
}

export interface CpuSnapshot {
  registers: CpuRegisters;
  flags: FlagsView;
  halted: boolean;
  waitingForInput: boolean;
  fault: string | null;
  stepCount: number;
  physicalIp: number;
  lastMemoryAccess: MemoryAccessEvent | null;
}

export type BusOperation = 'MEMR' | 'MEMW' | 'IOR' | 'IOW';

export interface BusEvent {
  step: number;
  operation: BusOperation;
  address: number;
  data: number;
  width: 8 | 16;
  segment?: number;
  offset?: number;
}

export interface MemoryAccessEvent {
  step: number;
  type: 'read' | 'write';
  address: number;
  value: number;
  width: 8 | 16;
  isStack: boolean;
}

export interface ExecutionEvent {
  step: number;
  cs: number;
  ip: number;
  physicalAddress: number;
  bytes: number[];
  mnemonic: string;
  halted: boolean;
  waitingForInput?: boolean;
  fault: string | null;
  busEvents: BusEvent[];
  memoryEvents: MemoryAccessEvent[];
  registersBefore: CpuRegisters;
  registersAfter: CpuRegisters;
}

export interface IoPortAdapter {
  readPort(port: number, width: 8 | 16): number;
  writePort(port: number, value: number, width: 8 | 16): void;
}

export type InterruptResult =
  | { status: 'handled' }
  | { status: 'yield-input' }
  | { status: 'halt' }
  | { status: 'error'; message: string };

export interface InterruptHandler {
  handleInterrupt(vector: number, regs: CpuRegisters, flags: number, readMem: (seg: number, off: number) => number, writeMem: (seg: number, off: number, val: number) => void): InterruptResult;
}

export function extractFlags(flagsWord: number): FlagsView {
  return {
    CF: (flagsWord & (1 << FlagBit.CF)) !== 0,
    PF: (flagsWord & (1 << FlagBit.PF)) !== 0,
    AF: (flagsWord & (1 << FlagBit.AF)) !== 0,
    ZF: (flagsWord & (1 << FlagBit.ZF)) !== 0,
    SF: (flagsWord & (1 << FlagBit.SF)) !== 0,
    TF: (flagsWord & (1 << FlagBit.TF)) !== 0,
    IF: (flagsWord & (1 << FlagBit.IF)) !== 0,
    DF: (flagsWord & (1 << FlagBit.DF)) !== 0,
    OF: (flagsWord & (1 << FlagBit.OF)) !== 0,
  };
}

export function formatHex(value: number, digits = 4): string {
  return (value >>> 0).toString(16).toUpperCase().padStart(digits, '0');
}
