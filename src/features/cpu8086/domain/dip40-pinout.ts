import type { PinDef, PinDirection } from '@/features/circuit-designer/domain/types';
import type { SignalValue } from '@/features/circuit-simulation/domain/types';

export type CPUOperatingMode = 'minimum' | 'maximum';

export type Intel8086PinCategory =
  | 'address-data'
  | 'address-status'
  | 'control'
  | 'interrupt'
  | 'clock-reset'
  | 'mode'
  | 'power';

export type Intel8086PinSupport =
  | 'modeled'
  | 'instruction-derived'
  | 'external-input'
  | 'power-rail'
  | 'unmodeled';

export interface Intel8086PinSpec {
  /** Physical DIP-40 pin number (1–40). */
  number: number;
  /** Stable connection identifier independent of operating mode (`P1`..`P40`). */
  pinId: string;
  /** Physical package side: pins 1–20 left, pins 40–21 right. */
  side: 'left' | 'right';
  /** Visual row index from top (0) to bottom (19). */
  row: number;
  category: Intel8086PinCategory;
  multiplexed: boolean;
  /** Minimum mode signal name (or fixed name when mode-independent). */
  minName: string;
  /** Maximum mode signal name (or fixed name when mode-independent). */
  maxName: string;
  minDirection: PinDirection;
  maxDirection: PinDirection;
  minActiveLow: boolean;
  maxActiveLow: boolean;
  minDescription: string;
  maxDescription: string;
  minSupport: Intel8086PinSupport;
  maxSupport: Intel8086PinSupport;
  supportNote?: string;
}

export interface ResolvedIntel8086Pin {
  number: number;
  pinId: string;
  side: 'left' | 'right';
  row: number;
  category: Intel8086PinCategory;
  multiplexed: boolean;
  name: string;
  alternateName?: string;
  direction: PinDirection;
  activeLow: boolean;
  description: string;
  support: Intel8086PinSupport;
  supportNote?: string;
  modeDependent: boolean;
}

export const DIP40_WIDTH = 200;
export const DIP40_HEIGHT = 460;
export const DIP40_TOP_OFFSET = 40;
export const DIP40_PIN_PITCH = 20;

export const INTEL_8086_CATEGORY_LABELS: Record<Intel8086PinCategory, string> = {
  'address-data': 'Address / Data Bus',
  'address-status': 'Address / Status Bus',
  control: 'Control & Bus Signals',
  interrupt: 'Interrupt Signals',
  'clock-reset': 'Clock & Reset',
  mode: 'Mode Selection',
  power: 'Power & Ground',
};

function makeAdPin(number: number, bit: number, side: 'left' | 'right', row: number): Intel8086PinSpec {
  const name = `AD${bit}`;
  return {
    number,
    pinId: `P${number}`,
    side,
    row,
    category: 'address-data',
    multiplexed: true,
    minName: name,
    maxName: name,
    minDirection: 'bidirectional',
    maxDirection: 'bidirectional',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: `Multiplexed address/data bus line ${bit} (A${bit} during T1, D${bit} during T2–T4).`,
    maxDescription: `Multiplexed address/data bus line ${bit} (A${bit} during T1, D${bit} during T2–T4).`,
    minSupport: 'instruction-derived',
    maxSupport: 'instruction-derived',
    supportNote: 'Shows last instruction-level bus data bit; cycle-accurate T1–T4 multiplexing is not simulated.',
  };
}

function makeHighAddrStatusPin(
  number: number,
  addrBit: number,
  statusBit: number,
  row: number
): Intel8086PinSpec {
  const name = `A${addrBit}/S${statusBit}`;
  return {
    number,
    pinId: `P${number}`,
    side: 'right',
    row,
    category: 'address-status',
    multiplexed: true,
    minName: name,
    maxName: name,
    minDirection: 'output',
    maxDirection: 'output',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: `Multiplexed high address bit A${addrBit} and status bit S${statusBit}.`,
    maxDescription: `Multiplexed high address bit A${addrBit} and status bit S${statusBit}.`,
    minSupport: 'instruction-derived',
    maxSupport: 'instruction-derived',
    supportNote: `Derived from bit ${addrBit} of last memory bus physical address (LOW for I/O cycles).`,
  };
}

/**
 * Single source of truth for the physical Intel 8086 40-pin DIP package.
 * Matches Intel 8086 Datasheet Order No. 231455-005 and MCS-86 Family User's Manual.
 */
export const INTEL_8086_DIP40_PINS: readonly Intel8086PinSpec[] = [
  // Left side: Pins 1–20 (top to bottom)
  {
    number: 1,
    pinId: 'P1',
    side: 'left',
    row: 0,
    category: 'power',
    multiplexed: false,
    minName: 'GND',
    maxName: 'GND',
    minDirection: 'power',
    maxDirection: 'power',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'Ground reference (0V). Connect both pin 1 and pin 20 to GND.',
    maxDescription: 'Ground reference (0V). Connect both pin 1 and pin 20 to GND.',
    minSupport: 'power-rail',
    maxSupport: 'power-rail',
    supportNote: 'Electrical connectivity checked; analog voltage levels are not simulated.',
  },
  makeAdPin(2, 14, 'left', 1),
  makeAdPin(3, 13, 'left', 2),
  makeAdPin(4, 12, 'left', 3),
  makeAdPin(5, 11, 'left', 4),
  makeAdPin(6, 10, 'left', 5),
  makeAdPin(7, 9, 'left', 6),
  makeAdPin(8, 8, 'left', 7),
  makeAdPin(9, 7, 'left', 8),
  makeAdPin(10, 6, 'left', 9),
  makeAdPin(11, 5, 'left', 10),
  makeAdPin(12, 4, 'left', 11),
  makeAdPin(13, 3, 'left', 12),
  makeAdPin(14, 2, 'left', 13),
  makeAdPin(15, 1, 'left', 14),
  makeAdPin(16, 0, 'left', 15),
  {
    number: 17,
    pinId: 'P17',
    side: 'left',
    row: 16,
    category: 'interrupt',
    multiplexed: false,
    minName: 'NMI',
    maxName: 'NMI',
    minDirection: 'input',
    maxDirection: 'input',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'Non-maskable interrupt request input (rising-edge triggered, type 2).',
    maxDescription: 'Non-maskable interrupt request input (rising-edge triggered, type 2).',
    minSupport: 'external-input',
    maxSupport: 'external-input',
    supportNote: 'External logic level is sampled; hardware INT/IRET vectoring is not yet implemented.',
  },
  {
    number: 18,
    pinId: 'P18',
    side: 'left',
    row: 17,
    category: 'interrupt',
    multiplexed: false,
    minName: 'INTR',
    maxName: 'INTR',
    minDirection: 'input',
    maxDirection: 'input',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'Maskable interrupt request input (active-HIGH, sampled when IF=1).',
    maxDescription: 'Maskable interrupt request input (active-HIGH, sampled when IF=1).',
    minSupport: 'external-input',
    maxSupport: 'external-input',
    supportNote: 'External logic level is sampled; hardware interrupt acknowledge sequence is not yet implemented.',
  },
  {
    number: 19,
    pinId: 'P19',
    side: 'left',
    row: 18,
    category: 'clock-reset',
    multiplexed: false,
    minName: 'CLK',
    maxName: 'CLK',
    minDirection: 'input',
    maxDirection: 'input',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'System clock input providing basic timing for CPU and bus controller.',
    maxDescription: 'System clock input providing basic timing for CPU and bus controller.',
    minSupport: 'external-input',
    maxSupport: 'external-input',
    supportNote: 'Input state is monitored; execution runs at instruction level via Run/Step.',
  },
  {
    number: 20,
    pinId: 'P20',
    side: 'left',
    row: 19,
    category: 'power',
    multiplexed: false,
    minName: 'GND',
    maxName: 'GND',
    minDirection: 'power',
    maxDirection: 'power',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'Ground reference (0V). Connect both pin 1 and pin 20 to GND.',
    maxDescription: 'Ground reference (0V). Connect both pin 1 and pin 20 to GND.',
    minSupport: 'power-rail',
    maxSupport: 'power-rail',
    supportNote: 'Electrical connectivity checked; analog voltage levels are not simulated.',
  },

  // Right side: Pins 40–21 (top to bottom)
  {
    number: 40,
    pinId: 'P40',
    side: 'right',
    row: 0,
    category: 'power',
    multiplexed: false,
    minName: 'VCC',
    maxName: 'VCC',
    minDirection: 'power',
    maxDirection: 'power',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'Power supply input (+5V nominal).',
    maxDescription: 'Power supply input (+5V nominal).',
    minSupport: 'power-rail',
    maxSupport: 'power-rail',
    supportNote: 'Electrical connectivity checked; analog voltage levels are not simulated.',
  },
  makeAdPin(39, 15, 'right', 1),
  makeHighAddrStatusPin(38, 16, 3, 2),
  makeHighAddrStatusPin(37, 17, 4, 3),
  makeHighAddrStatusPin(36, 18, 5, 4),
  makeHighAddrStatusPin(35, 19, 6, 5),
  {
    number: 34,
    pinId: 'P34',
    side: 'right',
    row: 6,
    category: 'address-status',
    multiplexed: true,
    minName: 'BHE#/S7',
    maxName: 'BHE#/S7',
    minDirection: 'output',
    maxDirection: 'output',
    minActiveLow: true,
    maxActiveLow: true,
    minDescription: 'Bus High Enable (active-LOW, enables D8–D15 high byte) multiplexed with status S7.',
    maxDescription: 'Bus High Enable (active-LOW, enables D8–D15 high byte) multiplexed with status S7.',
    minSupport: 'instruction-derived',
    maxSupport: 'instruction-derived',
    supportNote: 'Derived as LOW for 16-bit word or odd-address byte transfers; HIGH for even-byte transfers.',
  },
  {
    number: 33,
    pinId: 'P33',
    side: 'right',
    row: 7,
    category: 'mode',
    multiplexed: false,
    minName: 'MN/MX#',
    maxName: 'MN/MX#',
    minDirection: 'input',
    maxDirection: 'input',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'Operating mode select: HIGH selects Minimum Mode, LOW selects Maximum Mode.',
    maxDescription: 'Operating mode select: HIGH selects Minimum Mode, LOW selects Maximum Mode.',
    minSupport: 'modeled',
    maxSupport: 'modeled',
    supportNote: 'Wire to VCC (HIGH) for Minimum Mode or GND (LOW) for Maximum Mode, or toggle in Inspector.',
  },
  {
    number: 32,
    pinId: 'P32',
    side: 'right',
    row: 8,
    category: 'control',
    multiplexed: false,
    minName: 'RD#',
    maxName: 'RD#',
    minDirection: 'output',
    maxDirection: 'output',
    minActiveLow: true,
    maxActiveLow: true,
    minDescription: 'Read strobe output (active-LOW) during memory or I/O read transactions.',
    maxDescription: 'Read strobe output (active-LOW) during memory or I/O read transactions.',
    minSupport: 'instruction-derived',
    maxSupport: 'instruction-derived',
    supportNote: 'Reflects LOW if the most recent instruction bus event was MEMR/IOR, HIGH otherwise.',
  },
  {
    number: 31,
    pinId: 'P31',
    side: 'right',
    row: 9,
    category: 'control',
    multiplexed: false,
    minName: 'HOLD',
    maxName: 'RQ/GT0#',
    minDirection: 'input',
    maxDirection: 'bidirectional',
    minActiveLow: false,
    maxActiveLow: true,
    minDescription: 'Minimum Mode: Hold request input (active-HIGH) from external DMA controller.',
    maxDescription: 'Maximum Mode: Bidirectional bus request/grant line 0 (active-LOW, higher priority than RQ/GT1#).',
    minSupport: 'external-input',
    maxSupport: 'unmodeled',
    supportNote: 'DMA hold/grant arbitration FSM is not modeled at instruction level.',
  },
  {
    number: 30,
    pinId: 'P30',
    side: 'right',
    row: 10,
    category: 'control',
    multiplexed: false,
    minName: 'HLDA',
    maxName: 'RQ/GT1#',
    minDirection: 'output',
    maxDirection: 'bidirectional',
    minActiveLow: false,
    maxActiveLow: true,
    minDescription: 'Minimum Mode: Hold acknowledge output (active-HIGH).',
    maxDescription: 'Maximum Mode: Bidirectional bus request/grant line 1 (active-LOW).',
    minSupport: 'unmodeled',
    maxSupport: 'unmodeled',
    supportNote: 'DMA hold/grant handshake is not simulated.',
  },
  {
    number: 29,
    pinId: 'P29',
    side: 'right',
    row: 11,
    category: 'control',
    multiplexed: false,
    minName: 'WR#',
    maxName: 'LOCK#',
    minDirection: 'output',
    maxDirection: 'output',
    minActiveLow: true,
    maxActiveLow: true,
    minDescription: 'Minimum Mode: Write strobe output (active-LOW) during memory or I/O write transactions.',
    maxDescription: 'Maximum Mode: Bus lock output (active-LOW), prevents other bus masters from gaining control.',
    minSupport: 'instruction-derived',
    maxSupport: 'unmodeled',
    supportNote: 'WR# tracks last MEMW/IOW event. LOCK# prefix timing is not simulated.',
  },
  {
    number: 28,
    pinId: 'P28',
    side: 'right',
    row: 12,
    category: 'control',
    multiplexed: false,
    minName: 'M/IO',
    maxName: 'S2',
    minDirection: 'output',
    maxDirection: 'output',
    minActiveLow: false,
    maxActiveLow: true,
    minDescription: 'Minimum Mode: Memory/IO select (HIGH = memory access, LOW = I/O port access).',
    maxDescription: 'Maximum Mode: Bus cycle status bit S2 (active-LOW encoded with S1, S0 for 8288 controller).',
    minSupport: 'instruction-derived',
    maxSupport: 'instruction-derived',
    supportNote: 'Derived from most recent bus transaction type (memory vs I/O, read vs write).',
  },
  {
    number: 27,
    pinId: 'P27',
    side: 'right',
    row: 13,
    category: 'control',
    multiplexed: false,
    minName: 'DT/R',
    maxName: 'S1',
    minDirection: 'output',
    maxDirection: 'output',
    minActiveLow: false,
    maxActiveLow: true,
    minDescription: 'Minimum Mode: Data Transmit/Receive (HIGH = transmit/write, LOW = receive/read).',
    maxDescription: 'Maximum Mode: Bus cycle status bit S1 (active-LOW encoded with S2, S0 for 8288 controller).',
    minSupport: 'instruction-derived',
    maxSupport: 'instruction-derived',
    supportNote: 'Derived from most recent bus transaction direction (read vs write).',
  },
  {
    number: 26,
    pinId: 'P26',
    side: 'right',
    row: 14,
    category: 'control',
    multiplexed: false,
    minName: 'DEN#',
    maxName: 'S0',
    minDirection: 'output',
    maxDirection: 'output',
    minActiveLow: true,
    maxActiveLow: true,
    minDescription: 'Minimum Mode: Data Enable output (active-LOW) for external bus transceivers.',
    maxDescription: 'Maximum Mode: Bus cycle status bit S0 (active-LOW encoded with S2, S1 for 8288 controller).',
    minSupport: 'instruction-derived',
    maxSupport: 'instruction-derived',
    supportNote: 'Derived from most recent bus transaction snapshot.',
  },
  {
    number: 25,
    pinId: 'P25',
    side: 'right',
    row: 15,
    category: 'control',
    multiplexed: false,
    minName: 'ALE',
    maxName: 'QS0',
    minDirection: 'output',
    maxDirection: 'output',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'Minimum Mode: Address Latch Enable output (active-HIGH strobe during T1).',
    maxDescription: 'Maximum Mode: Instruction queue status bit 0.',
    minSupport: 'unmodeled',
    maxSupport: 'unmodeled',
    supportNote: 'T1 address-latch strobe and BIU prefetch queue are not simulated at instruction level.',
  },
  {
    number: 24,
    pinId: 'P24',
    side: 'right',
    row: 16,
    category: 'control',
    multiplexed: false,
    minName: 'INTA#',
    maxName: 'QS1',
    minDirection: 'output',
    maxDirection: 'output',
    minActiveLow: true,
    maxActiveLow: false,
    minDescription: 'Minimum Mode: Interrupt Acknowledge output (active-LOW).',
    maxDescription: 'Maximum Mode: Instruction queue status bit 1.',
    minSupport: 'unmodeled',
    maxSupport: 'unmodeled',
    supportNote: 'Interrupt acknowledge cycles and BIU prefetch queue are not simulated.',
  },
  {
    number: 23,
    pinId: 'P23',
    side: 'right',
    row: 17,
    category: 'control',
    multiplexed: false,
    minName: 'TEST',
    maxName: 'TEST',
    minDirection: 'input',
    maxDirection: 'input',
    minActiveLow: true,
    maxActiveLow: true,
    minDescription: 'Test input (active-LOW on hardware; polled by the WAIT instruction).',
    maxDescription: 'Test input (active-LOW on hardware; polled by the WAIT instruction).',
    minSupport: 'external-input',
    maxSupport: 'external-input',
    supportNote: 'External logic level is sampled; WAIT instruction synchronization is not implemented.',
  },
  {
    number: 22,
    pinId: 'P22',
    side: 'right',
    row: 18,
    category: 'control',
    multiplexed: false,
    minName: 'READY',
    maxName: 'READY',
    minDirection: 'input',
    maxDirection: 'input',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'Ready input from memory or I/O devices (LOW inserts wait states).',
    maxDescription: 'Ready input from memory or I/O devices (LOW inserts wait states).',
    minSupport: 'external-input',
    maxSupport: 'external-input',
    supportNote: 'External logic level is sampled; wait-state timing cycles are not modeled.',
  },
  {
    number: 21,
    pinId: 'P21',
    side: 'right',
    row: 19,
    category: 'clock-reset',
    multiplexed: false,
    minName: 'RESET',
    maxName: 'RESET',
    minDirection: 'input',
    maxDirection: 'input',
    minActiveLow: false,
    maxActiveLow: false,
    minDescription: 'System reset input (active-HIGH for at least 4 clock cycles).',
    maxDescription: 'System reset input (active-HIGH for at least 4 clock cycles).',
    minSupport: 'external-input',
    maxSupport: 'external-input',
    supportNote: 'External logic level is sampled; interactive Reset button resets CPU state immediately.',
  },
];

export const INTEL_8086_PIN_BY_ID: ReadonlyMap<string, Intel8086PinSpec> = new Map(
  INTEL_8086_DIP40_PINS.map((pin) => [pin.pinId, pin])
);

export const INTEL_8086_PIN_BY_NUMBER: ReadonlyMap<number, Intel8086PinSpec> = new Map(
  INTEL_8086_DIP40_PINS.map((pin) => [pin.number, pin])
);

export function resolveIntel8086Pin(
  spec: Intel8086PinSpec,
  mode: CPUOperatingMode
): ResolvedIntel8086Pin {
  const modeDependent = spec.minName !== spec.maxName;
  const isMin = mode === 'minimum';
  return {
    number: spec.number,
    pinId: spec.pinId,
    side: spec.side,
    row: spec.row,
    category: spec.category,
    multiplexed: spec.multiplexed,
    name: isMin ? spec.minName : spec.maxName,
    alternateName: modeDependent ? (isMin ? spec.maxName : spec.minName) : undefined,
    direction: isMin ? spec.minDirection : spec.maxDirection,
    activeLow: isMin ? spec.minActiveLow : spec.maxActiveLow,
    description: isMin ? spec.minDescription : spec.maxDescription,
    support: isMin ? spec.minSupport : spec.maxSupport,
    supportNote: spec.supportNote,
    modeDependent,
  };
}

export function resolveIntel8086Pins(mode: CPUOperatingMode): ResolvedIntel8086Pin[] {
  return INTEL_8086_DIP40_PINS.map((spec) => resolveIntel8086Pin(spec, mode));
}

export function getIntel8086PinById(
  pinId: string,
  mode: CPUOperatingMode
): ResolvedIntel8086Pin | undefined {
  const spec = INTEL_8086_PIN_BY_ID.get(pinId);
  return spec ? resolveIntel8086Pin(spec, mode) : undefined;
}

export function getIntel8086PinNumber(pinId: string): number | null {
  return INTEL_8086_PIN_BY_ID.get(pinId)?.number ?? null;
}

/**
 * Resolves effective operating mode from pin 33 (MN/MX#):
 * HIGH -> minimum, LOW -> maximum, floating/UNKNOWN -> configured fallback.
 */
export function deriveOperatingMode(
  mnMxSignal: SignalValue | undefined,
  configuredMode: CPUOperatingMode
): CPUOperatingMode {
  if (mnMxSignal === 'HIGH') return 'minimum';
  if (mnMxSignal === 'LOW') return 'maximum';
  return configuredMode;
}

/**
 * Converts the single-source-of-truth DIP-40 specs to catalog PinDefs.
 * Physical positions never change when switching Minimum/Maximum mode.
 */
export function getDip40CatalogPins(): PinDef[] {
  return INTEL_8086_DIP40_PINS.map((spec) => ({
    id: spec.pinId,
    label: spec.minName,
    direction: spec.minDirection,
    offsetX: spec.side === 'left' ? 0 : DIP40_WIDTH,
    offsetY: DIP40_TOP_OFFSET + spec.row * DIP40_PIN_PITCH,
    side: spec.side,
    pinNumber: spec.number,
    activeLow: spec.minActiveLow,
    multiplexed: spec.multiplexed,
  }));
}

/**
 * Returns the effective direction of a cpu-8086 pin given its operating mode.
 */
export function getIntel8086PinDirection(
  pinId: string,
  mode: CPUOperatingMode
): PinDirection | null {
  const spec = INTEL_8086_PIN_BY_ID.get(pinId);
  if (!spec) return null;
  return mode === 'minimum' ? spec.minDirection : spec.maxDirection;
}
