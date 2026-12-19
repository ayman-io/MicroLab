export type ComponentType =
  | 'cpu-8086'
  | 'switch'
  | 'button'
  | 'input-switch-bank-8'
  | 'led'
  | 'led-array'
  | 'led-bank-8'
  | 'seven-seg'
  | 'io-decoder'
  | 'output-latch-8'
  | 'input-interface-8'
  | 'gate-and'
  | 'gate-or'
  | 'gate-not'
  | 'gate-nand'
  | 'gate-nor'
  | 'gate-xor'
  | 'gate-xnor'
  | 'vcc'
  | 'gnd'
  | 'ppi-8255';

export type PinDirection = 'input' | 'output' | 'bidirectional' | 'power' | 'bus';

export interface PinDef {
  id: string;
  label: string;
  direction: PinDirection;
  offsetX: number;
  offsetY: number;
  side: 'left' | 'right' | 'top' | 'bottom';
  pinNumber?: number;
  activeLow?: boolean;
  multiplexed?: boolean;
}

export interface Position {
  x: number;
  y: number;
}

export interface PpiPortConfig {
  portA: number;
  portB: number;
  portC: number;
  control: number;
}

export interface CpuComponentConfig {
  assemblySource: string;
  ioMap: PpiPortConfig;
  operatingMode?: 'minimum' | 'maximum';
  targetPpiId?: string;
  targetDecoderId?: string;
  codeSegment?: number;
  originOffset?: number;
}

export type ButtonPullMode = 'none' | 'pull-up' | 'pull-down';

export interface CircuitComponent {
  id: string;
  type: ComponentType;
  label: string;
  position: Position;
  rotation: 0 | 90 | 180 | 270;
  properties: {
    active?: boolean; // Switch toggle or push-button pressed
    color?: string; // LED tint label ('lime' | 'red' | 'yellow' | 'amber' | 'green')
    activeLow?: boolean; // Active-low polarity for LEDs / LED banks / 7-seg (common anode)
    pullMode?: ButtonPullMode; // Push button idle state configuration
    ioAddress?: number; // 16-bit I/O port address (0000H..FFFFH)
    ioAddressEnd?: number; // End of 16-bit I/O port range for address decoder
    switchStates?: boolean[]; // 8-bit switch bank states (bit 0..7)
    cpuConfig?: CpuComponentConfig; // Per-instance config for Intel8086Component
  };
}

export interface WireConnection {
  id: string;
  fromComponentId: string;
  fromPinId: string;
  toComponentId: string;
  toPinId: string;
}

export interface CircuitDocument {
  schemaVersion: 1;
  components: CircuitComponent[];
  wires: WireConnection[];
  ppiConfig: PpiPortConfig;
}

export type ComponentCategory =
  | 'Processors'
  | 'Input'
  | 'Output'
  | 'I/O Interfaces'
  | 'Digital Logic'
  | 'Power'
  | 'Legacy';

export interface ComponentDefinition {
  type: ComponentType;
  name: string;
  category: ComponentCategory;
  width: number;
  height: number;
  pins: PinDef[];
  description: string;
  /** When true, component stays loadable for saved legacy projects but is hidden from the library/search. */
  hiddenFromLibrary?: boolean;
}

export const GRID_SIZE = 20;

export function snapToGrid(value: number, grid = GRID_SIZE): number {
  return Math.round(value / grid) * grid;
}
