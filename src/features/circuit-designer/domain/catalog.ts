import {
  DIP40_HEIGHT,
  DIP40_WIDTH,
  getDip40CatalogPins,
} from '@/features/cpu8086/domain/dip40-pinout';
import type {
  CircuitComponent,
  ComponentDefinition,
  ComponentType,
  PinDef,
  Position,
} from './types';

function makePpiPins(): PinDef[] {
  const pins: PinDef[] = [
    // Dedicated host bus pin connecting an 8086 CPU instance to this 8255 PPI
    {
      id: 'BUS',
      label: 'BUS',
      direction: 'bus',
      offsetX: 80,
      offsetY: 0,
      side: 'top',
    },
  ];
  for (let i = 0; i < 8; i++) {
    pins.push({
      id: `PA${i}`,
      label: `PA${i}`,
      direction: 'bidirectional',
      offsetX: 160,
      offsetY: 28 + i * 22,
      side: 'right',
    });
  }
  for (let i = 0; i < 8; i++) {
    pins.push({
      id: `PB${i}`,
      label: `PB${i}`,
      direction: 'bidirectional',
      offsetX: 0,
      offsetY: 28 + i * 22,
      side: 'left',
    });
  }
  return pins;
}

function makeBitPins(
  prefix: string,
  count: number,
  direction: PinDef['direction'],
  side: 'left' | 'right',
  width: number,
  startY = 24,
  spacing = 22
): PinDef[] {
  const pins: PinDef[] = [];
  for (let i = 0; i < count; i++) {
    pins.push({
      id: `${prefix}${i}`,
      label: `${prefix}${i}`,
      direction,
      offsetX: side === 'right' ? width : 0,
      offsetY: startY + i * spacing,
      side,
    });
  }
  return pins;
}

function makeSevenSegPins(): PinDef[] {
  const labels = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
  return labels.map((seg, i) => ({
    id: seg,
    label: seg.toUpperCase(),
    direction: 'input',
    offsetX: 0,
    offsetY: 20 + i * 16,
    side: 'left',
  }));
}

export const COMPONENT_CATALOG: Record<ComponentType, ComponentDefinition> = {
  'cpu-8086': {
    type: 'cpu-8086',
    name: 'Intel 8086 (DIP-40)',
    category: 'Processors',
    width: DIP40_WIDTH,
    height: DIP40_HEIGHT,
    description:
      'Complete physical 40-pin DIP Intel 8086 microprocessor with Minimum/Maximum mode pinout. Click body to program Assembly or inspect all 40 pins.',
    pins: getDip40CatalogPins(),
  },
  switch: {
    type: 'switch',
    name: 'Toggle Switch',
    category: 'Input',
    width: 80,
    height: 44,
    description: 'Latched binary input driving HIGH (1) or LOW (0).',
    pins: [
      { id: 'out', label: 'OUT', direction: 'output', offsetX: 80, offsetY: 22, side: 'right' },
    ],
  },
  button: {
    type: 'button',
    name: 'Push Button',
    category: 'Input',
    width: 80,
    height: 44,
    description: 'Momentary digital input with optional pull-up or pull-down mode.',
    pins: [
      { id: 'out', label: 'OUT', direction: 'output', offsetX: 80, offsetY: 22, side: 'right' },
    ],
  },
  'input-switch-bank-8': {
    type: 'input-switch-bank-8',
    name: '8-Bit Switch Bank',
    category: 'Input',
    width: 112,
    height: 204,
    description: 'Eight independently toggleable digital switches driving D0–D7.',
    pins: makeBitPins('D', 8, 'output', 'right', 112),
  },
  led: {
    type: 'led',
    name: 'LED Indicator',
    category: 'Output',
    width: 64,
    height: 40,
    description: 'Single LED indicator with configurable color and active-high/low polarity.',
    pins: [
      { id: 'in', label: 'IN', direction: 'input', offsetX: 0, offsetY: 20, side: 'left' },
    ],
  },
  'led-array': {
    type: 'led-array',
    name: 'LED Array (4-Bit)',
    category: 'Output',
    width: 88,
    height: 116,
    description: 'Four independently addressable LEDs driven by D0–D3.',
    pins: makeBitPins('D', 4, 'input', 'left', 88),
  },
  'led-bank-8': {
    type: 'led-bank-8',
    name: '8-Bit LED Bank',
    category: 'Output',
    width: 96,
    height: 204,
    description: 'Eight independently addressable LEDs driven by D0–D7 with polarity option.',
    pins: makeBitPins('D', 8, 'input', 'left', 96),
  },
  'seven-seg': {
    type: 'seven-seg',
    name: '7-Segment Display',
    category: 'Output',
    width: 96,
    height: 156,
    description: 'Seven-segment display with decimal point (A–G, DP). Supports common-cathode and common-anode.',
    pins: makeSevenSegPins(),
  },
  'io-decoder': {
    type: 'io-decoder',
    name: 'I/O Address Decoder',
    category: 'I/O Interfaces',
    width: 140,
    height: 116,
    description:
      'Decodes a 16-bit 8086 I/O port range (e.g. 0300H–0303H) into four chip-select lines (CS0–CS3) with address conflict detection.',
    pins: [
      { id: 'BUS', label: 'BUS', direction: 'bus', offsetX: 0, offsetY: 58, side: 'left' },
      { id: 'CS0', label: 'CS0', direction: 'output', offsetX: 140, offsetY: 22, side: 'right' },
      { id: 'CS1', label: 'CS1', direction: 'output', offsetX: 140, offsetY: 46, side: 'right' },
      { id: 'CS2', label: 'CS2', direction: 'output', offsetX: 140, offsetY: 70, side: 'right' },
      { id: 'CS3', label: 'CS3', direction: 'output', offsetX: 140, offsetY: 94, side: 'right' },
    ],
  },
  'output-latch-8': {
    type: 'output-latch-8',
    name: '8-Bit Output Latch',
    category: 'I/O Interfaces',
    width: 132,
    height: 204,
    description:
      'Captures and retains 8-bit CPU OUT writes at its configured 16-bit I/O port address and drives Q0–Q7.',
    pins: [
      { id: 'CS', label: 'CS', direction: 'input', offsetX: 0, offsetY: 102, side: 'left' },
      ...makeBitPins('Q', 8, 'output', 'right', 132),
    ],
  },
  'input-interface-8': {
    type: 'input-interface-8',
    name: '8-Bit Input Interface',
    category: 'I/O Interfaces',
    width: 132,
    height: 204,
    description:
      'Samples live digital signals on D0–D7 and returns the 8-bit value to the CPU on IN reads at its configured 16-bit port.',
    pins: [
      ...makeBitPins('D', 8, 'input', 'left', 132),
      { id: 'CS', label: 'CS', direction: 'input', offsetX: 132, offsetY: 102, side: 'right' },
    ],
  },
  'gate-and': {
    type: 'gate-and',
    name: 'AND Gate',
    category: 'Digital Logic',
    width: 88,
    height: 52,
    description: 'Outputs HIGH only when both A and B are HIGH.',
    pins: [
      { id: 'a', label: 'A', direction: 'input', offsetX: 0, offsetY: 16, side: 'left' },
      { id: 'b', label: 'B', direction: 'input', offsetX: 0, offsetY: 36, side: 'left' },
      { id: 'out', label: 'Y', direction: 'output', offsetX: 88, offsetY: 26, side: 'right' },
    ],
  },
  'gate-or': {
    type: 'gate-or',
    name: 'OR Gate',
    category: 'Digital Logic',
    width: 88,
    height: 52,
    description: 'Outputs HIGH when either A or B is HIGH.',
    pins: [
      { id: 'a', label: 'A', direction: 'input', offsetX: 0, offsetY: 16, side: 'left' },
      { id: 'b', label: 'B', direction: 'input', offsetX: 0, offsetY: 36, side: 'left' },
      { id: 'out', label: 'Y', direction: 'output', offsetX: 88, offsetY: 26, side: 'right' },
    ],
  },
  'gate-not': {
    type: 'gate-not',
    name: 'NOT Gate',
    category: 'Digital Logic',
    width: 80,
    height: 44,
    description: 'Inverts input logic state (HIGH ↔ LOW).',
    pins: [
      { id: 'a', label: 'A', direction: 'input', offsetX: 0, offsetY: 22, side: 'left' },
      { id: 'out', label: 'Y', direction: 'output', offsetX: 80, offsetY: 22, side: 'right' },
    ],
  },
  'gate-nand': {
    type: 'gate-nand',
    name: 'NAND Gate',
    category: 'Digital Logic',
    width: 88,
    height: 52,
    description: 'Inverted AND gate.',
    pins: [
      { id: 'a', label: 'A', direction: 'input', offsetX: 0, offsetY: 16, side: 'left' },
      { id: 'b', label: 'B', direction: 'input', offsetX: 0, offsetY: 36, side: 'left' },
      { id: 'out', label: 'Y', direction: 'output', offsetX: 88, offsetY: 26, side: 'right' },
    ],
  },
  'gate-nor': {
    type: 'gate-nor',
    name: 'NOR Gate',
    category: 'Digital Logic',
    width: 88,
    height: 52,
    description: 'Inverted OR gate.',
    pins: [
      { id: 'a', label: 'A', direction: 'input', offsetX: 0, offsetY: 16, side: 'left' },
      { id: 'b', label: 'B', direction: 'input', offsetX: 0, offsetY: 36, side: 'left' },
      { id: 'out', label: 'Y', direction: 'output', offsetX: 88, offsetY: 26, side: 'right' },
    ],
  },
  'gate-xor': {
    type: 'gate-xor',
    name: 'XOR Gate',
    category: 'Digital Logic',
    width: 88,
    height: 52,
    description: 'Outputs HIGH when inputs A and B differ.',
    pins: [
      { id: 'a', label: 'A', direction: 'input', offsetX: 0, offsetY: 16, side: 'left' },
      { id: 'b', label: 'B', direction: 'input', offsetX: 0, offsetY: 36, side: 'left' },
      { id: 'out', label: 'Y', direction: 'output', offsetX: 88, offsetY: 26, side: 'right' },
    ],
  },
  'gate-xnor': {
    type: 'gate-xnor',
    name: 'XNOR Gate',
    category: 'Digital Logic',
    width: 88,
    height: 52,
    description: 'Outputs HIGH when inputs A and B match.',
    pins: [
      { id: 'a', label: 'A', direction: 'input', offsetX: 0, offsetY: 16, side: 'left' },
      { id: 'b', label: 'B', direction: 'input', offsetX: 0, offsetY: 36, side: 'left' },
      { id: 'out', label: 'Y', direction: 'output', offsetX: 88, offsetY: 26, side: 'right' },
    ],
  },
  vcc: {
    type: 'vcc',
    name: 'VCC (+5V)',
    category: 'Power',
    width: 56,
    height: 40,
    description: 'Constant digital HIGH (1) source.',
    pins: [
      { id: 'out', label: '1', direction: 'output', offsetX: 56, offsetY: 20, side: 'right' },
    ],
  },
  gnd: {
    type: 'gnd',
    name: 'GND (0V)',
    category: 'Power',
    width: 56,
    height: 40,
    description: 'Constant digital LOW (0) reference.',
    pins: [
      { id: 'out', label: '0', direction: 'output', offsetX: 56, offsetY: 20, side: 'right' },
    ],
  },
  'ppi-8255': {
    type: 'ppi-8255',
    name: 'Intel 8255 PPI (Legacy)',
    category: 'Legacy',
    width: 160,
    height: 212,
    description:
      'Legacy Programmable Peripheral Interface retained only for opening previously saved projects.',
    pins: makePpiPins(),
    hiddenFromLibrary: true,
  },
};

export const LIBRARY_CATEGORIES: ComponentDefinition['category'][] = [
  'Processors',
  'Input',
  'Output',
  'I/O Interfaces',
  'Digital Logic',
  'Power',
];

export const PALETTE_CATEGORIES = LIBRARY_CATEGORIES;

export const LIBRARY_COMPONENTS: ComponentDefinition[] = Object.values(COMPONENT_CATALOG).filter(
  (def) => !def.hiddenFromLibrary
);

export function getPinAbsolutePosition(
  comp: CircuitComponent,
  pinId: string
): Position | null {
  const def = COMPONENT_CATALOG[comp.type];
  const pin = def.pins.find((p) => p.id === pinId);
  if (!pin) return null;

  const cx = def.width / 2;
  const cy = def.height / 2;
  const dx = pin.offsetX - cx;
  const dy = pin.offsetY - cy;

  let rx = dx;
  let ry = dy;
  switch (comp.rotation) {
    case 90:
      rx = -dy;
      ry = dx;
      break;
    case 180:
      rx = -dx;
      ry = -dy;
      break;
    case 270:
      rx = dy;
      ry = -dx;
      break;
    default:
      break;
  }

  return {
    x: comp.position.x + cx + rx,
    y: comp.position.y + cy + ry,
  };
}
