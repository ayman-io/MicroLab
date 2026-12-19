import {
  getIntel8086PinDirection,
  type CPUOperatingMode,
} from '@/features/cpu8086/domain/dip40-pinout';
import { COMPONENT_CATALOG } from './catalog';
import {
  snapToGrid,
  type CircuitComponent,
  type CircuitDocument,
  type ComponentType,
  type PinDirection,
  type WireConnection,
} from './types';

let idCounter = 1;
export function createStableId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export const DEFAULT_PPI_CONFIG = {
  portA: 0x00,
  portB: 0x02,
  portC: 0x04,
  control: 0x06,
};

export function createEmptyCircuit(): CircuitDocument {
  return {
    schemaVersion: 1,
    components: [],
    wires: [],
    ppiConfig: { ...DEFAULT_PPI_CONFIG },
  };
}

export const DEFAULT_CPU_PROGRAM = `; Intel 8086 Starter Program
; Generic 8-bit Output Latch mapped at port 0300H
ORG 0000H
MOV DX, 0300H
MOV AL, 01H      ; Drive D0 HIGH
OUT DX, AL
HLT
`;

export function addComponent(
  doc: CircuitDocument,
  type: ComponentType,
  x: number,
  y: number,
  label?: string,
  id?: string
): { doc: CircuitDocument; component: CircuitComponent } {
  const def = COMPONENT_CATALOG[type];
  const count = doc.components.filter((c) => c.type === type).length + 1;
  const labelMap: Partial<Record<ComponentType, string>> = {
    'cpu-8086': `CPU${count}`,
    'ppi-8255': `PPI${count}`,
    'io-decoder': `DEC${count}`,
    'output-latch-8': `LATCH${count}`,
    'input-interface-8': `IN${count}`,
    'input-switch-bank-8': `SWBANK${count}`,
    'led-array': `LEDS${count}`,
    'led-bank-8': `LEDBANK${count}`,
    'seven-seg': `DISP${count}`,
  };
  const properties: CircuitComponent['properties'] = (() => {
    switch (type) {
      case 'cpu-8086':
        return {
          cpuConfig: {
            assemblySource: DEFAULT_CPU_PROGRAM,
            ioMap: { ...doc.ppiConfig },
            operatingMode: 'minimum',
            codeSegment: 0x1000,
            originOffset: 0x0000,
          },
        };
      case 'led':
      case 'led-array':
      case 'led-bank-8':
        return { color: 'lime', activeLow: false };
      case 'switch':
        return { active: false };
      case 'button':
        return { active: false, pullMode: 'pull-down' };
      case 'input-switch-bank-8':
        return { switchStates: [false, false, false, false, false, false, false, false] };
      case 'seven-seg':
        return { activeLow: false };
      case 'io-decoder':
        return { ioAddress: 0x0300, ioAddressEnd: 0x0303 };
      case 'output-latch-8':
        return { ioAddress: 0x0300 };
      case 'input-interface-8':
        return { ioAddress: 0x0300 };
      default:
        return {};
    }
  })();

  const component: CircuitComponent = {
    id: id ?? createStableId(type),
    type,
    label: label ?? labelMap[type] ?? `${def.name.split(' ')[0]} ${count}`,
    position: { x: snapToGrid(x), y: snapToGrid(y) },
    rotation: 0,
    properties,
  };

  return {
    doc: {
      ...doc,
      components: [...doc.components, component],
    },
    component,
  };
}

export function removeComponent(
  doc: CircuitDocument,
  componentId: string
): CircuitDocument {
  return {
    ...doc,
    components: doc.components.filter((c) => c.id !== componentId),
    wires: doc.wires.filter(
      (w) => w.fromComponentId !== componentId && w.toComponentId !== componentId
    ),
  };
}

export function moveComponent(
  doc: CircuitDocument,
  componentId: string,
  x: number,
  y: number
): CircuitDocument {
  const sx = snapToGrid(x);
  const sy = snapToGrid(y);
  return {
    ...doc,
    components: doc.components.map((c) =>
      c.id === componentId ? { ...c, position: { x: sx, y: sy } } : c
    ),
  };
}

export function rotateComponent(
  doc: CircuitDocument,
  componentId: string
): CircuitDocument {
  return {
    ...doc,
    components: doc.components.map((c) =>
      c.id === componentId
        ? { ...c, rotation: (((c.rotation + 90) % 360) as 0 | 90 | 180 | 270) }
        : c
    ),
  };
}

export function updateComponent(
  doc: CircuitDocument,
  componentId: string,
  patch: Partial<Pick<CircuitComponent, 'label' | 'properties'>>
): CircuitDocument {
  return {
    ...doc,
    components: doc.components.map((c) =>
      c.id === componentId
        ? {
            ...c,
            ...(patch.label !== undefined ? { label: patch.label } : {}),
            ...(patch.properties !== undefined
              ? { properties: { ...c.properties, ...patch.properties } }
              : {}),
          }
        : c
    ),
  };
}

/**
 * Updates an Intel 8086 component's operating mode (Minimum / Maximum).
 * Preserves all physical wire connections because wires reference stable pin IDs (`P1`..`P40`).
 */
export function setCpuOperatingMode(
  doc: CircuitDocument,
  cpuComponentId: string,
  mode: CPUOperatingMode
): CircuitDocument {
  return {
    ...doc,
    components: doc.components.map((c) => {
      if (c.id !== cpuComponentId || c.type !== 'cpu-8086' || !c.properties.cpuConfig) {
        return c;
      }
      return {
        ...c,
        properties: {
          ...c.properties,
          cpuConfig: {
            ...c.properties.cpuConfig,
            operatingMode: mode,
          },
        },
      };
    }),
  };
}

export function duplicateComponent(
  doc: CircuitDocument,
  componentId: string
): { doc: CircuitDocument; component: CircuitComponent | null } {
  const source = doc.components.find((c) => c.id === componentId);
  if (!source) return { doc, component: null };
  const copy: CircuitComponent = {
    ...source,
    id: createStableId(source.type),
    label: `${source.label} Copy`,
    position: {
      x: snapToGrid(source.position.x + 40),
      y: snapToGrid(source.position.y + 40),
    },
    properties: {
      ...source.properties,
      ...(source.properties.cpuConfig
        ? {
            cpuConfig: {
              ...source.properties.cpuConfig,
              ioMap: { ...source.properties.cpuConfig.ioMap },
            },
          }
        : {}),
    },
  };
  return {
    doc: {
      ...doc,
      components: [...doc.components, copy],
    },
    component: copy,
  };
}

export interface WireValidationResult {
  valid: boolean;
  error?: string;
}

export function validateWire(
  doc: CircuitDocument,
  fromComponentId: string,
  fromPinId: string,
  toComponentId: string,
  toPinId: string
): WireValidationResult {
  if (fromComponentId === toComponentId && fromPinId === toPinId) {
    return { valid: false, error: 'Cannot connect a pin to itself.' };
  }

  const fromComp = doc.components.find((c) => c.id === fromComponentId);
  const toComp = doc.components.find((c) => c.id === toComponentId);
  if (!fromComp || !toComp) {
    return { valid: false, error: 'Wire endpoint component does not exist.' };
  }

  const resolveEffectiveDir = (comp: CircuitComponent, pinId: string): PinDirection | null => {
    if (comp.type === 'cpu-8086') {
      const mode = comp.properties.cpuConfig?.operatingMode ?? 'minimum';
      return getIntel8086PinDirection(pinId, mode);
    }
    return COMPONENT_CATALOG[comp.type].pins.find((p) => p.id === pinId)?.direction ?? null;
  };

  const fromDir = resolveEffectiveDir(fromComp, fromPinId);
  const toDir = resolveEffectiveDir(toComp, toPinId);
  if (!fromDir || !toDir) {
    return { valid: false, error: 'Wire endpoint pin does not exist.' };
  }

  const duplicate = doc.wires.some(
    (w) =>
      (w.fromComponentId === fromComponentId &&
        w.fromPinId === fromPinId &&
        w.toComponentId === toComponentId &&
        w.toPinId === toPinId) ||
      (w.fromComponentId === toComponentId &&
        w.fromPinId === toPinId &&
        w.toComponentId === fromComponentId &&
        w.toPinId === fromPinId)
  );
  if (duplicate) {
    return { valid: false, error: 'Pins are already connected.' };
  }

  // Host I/O bus pins (if present on legacy/peripheral chips) may only connect to other bus pins.
  if (fromDir === 'bus' || toDir === 'bus') {
    if (fromDir !== 'bus' || toDir !== 'bus') {
      return {
        valid: false,
        error: 'I/O BUS pins can only connect to other I/O BUS pins.',
      };
    }
    return { valid: true };
  }

  // Power pins (VCC/GND on DIP-40) may connect to power rails, outputs (vcc/gnd), or bidirectional lines.
  if (fromDir === 'power' || toDir === 'power') {
    return { valid: true };
  }

  // Valid bidirectional connections are never blocked.
  if (fromDir === 'bidirectional' || toDir === 'bidirectional') {
    return { valid: true };
  }

  if (fromDir === 'input' && toDir === 'input') {
    return { valid: false, error: 'Cannot connect two input pins together.' };
  }

  if (fromDir === 'output' && toDir === 'output') {
    return {
      valid: false,
      error: 'Direct output-to-output connection is not allowed.',
    };
  }

  return { valid: true };
}

export function addWire(
  doc: CircuitDocument,
  fromComponentId: string,
  fromPinId: string,
  toComponentId: string,
  toPinId: string,
  id?: string
): { doc: CircuitDocument; wire?: WireConnection; error?: string } {
  const check = validateWire(
    doc,
    fromComponentId,
    fromPinId,
    toComponentId,
    toPinId
  );
  if (!check.valid) {
    return { doc, error: check.error };
  }

  const wire: WireConnection = {
    id: id ?? createStableId('wire'),
    fromComponentId,
    fromPinId,
    toComponentId,
    toPinId,
  };

  return {
    doc: {
      ...doc,
      wires: [...doc.wires, wire],
    },
    wire,
  };
}

export function removeWire(
  doc: CircuitDocument,
  wireId: string
): CircuitDocument {
  return {
    ...doc,
    wires: doc.wires.filter((w) => w.id !== wireId),
  };
}

/**
 * Command-style immutable undo/redo history stack for circuit documents.
 */
export class HistoryStack<T> {
  private past: T[] = [];
  private future: T[] = [];
  private readonly limit: number;

  constructor(limit = 40) {
    this.limit = limit;
  }

  push(snapshot: T): void {
    this.past.push(snapshot);
    if (this.past.length > this.limit) {
      this.past.shift();
    }
    this.future = [];
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(current: T): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(current);
    return prev;
  }

  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    return next;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}
