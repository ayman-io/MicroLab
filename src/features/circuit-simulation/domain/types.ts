export type SignalValue = 'LOW' | 'HIGH' | 'UNKNOWN' | 'HIGH-Z';

export interface PinKeyValue {
  componentId: string;
  pinId: string;
  value: SignalValue;
}

export interface LedState {
  lit: boolean;
  signal: SignalValue;
}

export interface LedBankState {
  bits: boolean[];
  signals: SignalValue[];
  value: number;
}

export interface SevenSegState {
  segments: Record<'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g', boolean> & { dp?: boolean };
  raw: Record<'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g', SignalValue> & { dp?: SignalValue };
}

export interface SimulationSnapshot {
  step: number;
  pinValues: Record<string, SignalValue>; // key = `${componentId}:${pinId}`
  wireValues: Record<string, SignalValue>; // key = wireId
  leds: Record<string, LedState>;
  ledBanks: Record<string, LedBankState>;
  sevenSegs: Record<string, SevenSegState>;
  conflicts: string[];
  oscillationDetected: boolean;
}

export interface WaveformPoint {
  step: number;
  signals: Record<string, SignalValue>;
}

export function pinKey(componentId: string, pinId: string): string {
  return `${componentId}:${pinId}`;
}

export function boolToSignal(value: boolean): SignalValue {
  return value ? 'HIGH' : 'LOW';
}

export function signalToBit(value: SignalValue): 0 | 1 | null {
  if (value === 'HIGH') return 1;
  if (value === 'LOW') return 0;
  return null;
}
