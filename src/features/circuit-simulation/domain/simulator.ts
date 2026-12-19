import { COMPONENT_CATALOG } from '@/features/circuit-designer/domain/catalog';
import type { CircuitDocument } from '@/features/circuit-designer/domain/types';
import {
  boolToSignal,
  pinKey,
  type LedBankState,
  type LedState,
  type SevenSegState,
  type SignalValue,
  type SimulationSnapshot,
} from './types';

export interface ExternalPinDriver {
  /** Returns driven output value from external adapter (e.g. 8255 PPI output pin), or null if input/high-Z. */
  getDrivenPinValue(componentId: string, pinId: string): SignalValue | null;
  /** Called with sampled input values arriving from circuit wires onto bidirectional/external pins. */
  onExternalInputSampled?(componentId: string, pinId: string, value: SignalValue): void;
}

const MAX_PROPAGATION_ITERATIONS = 48;

function evaluateGate(
  type: CircuitDocument['components'][number]['type'],
  a: SignalValue,
  b: SignalValue
): SignalValue {
  if (type === 'gate-not') {
    if (a === 'HIGH') return 'LOW';
    if (a === 'LOW') return 'HIGH';
    return 'UNKNOWN';
  }

  // IEEE-like 3-value digital truth tables for 2-input gates
  if (type === 'gate-and' || type === 'gate-nand') {
    let out: SignalValue;
    if (a === 'LOW' || b === 'LOW') out = 'LOW';
    else if (a === 'HIGH' && b === 'HIGH') out = 'HIGH';
    else out = 'UNKNOWN';
    if (type === 'gate-nand') {
      return out === 'HIGH' ? 'LOW' : out === 'LOW' ? 'HIGH' : 'UNKNOWN';
    }
    return out;
  }

  if (type === 'gate-or' || type === 'gate-nor') {
    let out: SignalValue;
    if (a === 'HIGH' || b === 'HIGH') out = 'HIGH';
    else if (a === 'LOW' && b === 'LOW') out = 'LOW';
    else out = 'UNKNOWN';
    if (type === 'gate-nor') {
      return out === 'HIGH' ? 'LOW' : out === 'LOW' ? 'HIGH' : 'UNKNOWN';
    }
    return out;
  }

  if (type === 'gate-xor' || type === 'gate-xnor') {
    if ((a !== 'HIGH' && a !== 'LOW') || (b !== 'HIGH' && b !== 'LOW')) {
      return 'UNKNOWN';
    }
    const xor = (a === 'HIGH') !== (b === 'HIGH');
    const result = type === 'gate-xor' ? xor : !xor;
    return boolToSignal(result);
  }

  return 'UNKNOWN';
}

/**
 * Resolves multiple drivers connected to the same electrical net.
 * - No active drivers → UNKNOWN (floating)
 * - Only HIGH-Z drivers → HIGH-Z
 * - All active drivers agree → that value
 * - Disagreement (HIGH vs LOW) or UNKNOWN → UNKNOWN (conflict recorded)
 */
function resolveNetDrivers(drivers: SignalValue[]): {
  value: SignalValue;
  conflict: boolean;
} {
  if (drivers.length === 0) return { value: 'UNKNOWN', conflict: false };
  const active = drivers.filter((d) => d !== 'HIGH-Z');
  if (active.length === 0) return { value: 'HIGH-Z', conflict: false };
  if (active.includes('UNKNOWN')) return { value: 'UNKNOWN', conflict: false };
  const hasHigh = active.includes('HIGH');
  const hasLow = active.includes('LOW');
  if (hasHigh && hasLow) return { value: 'UNKNOWN', conflict: true };
  return { value: hasHigh ? 'HIGH' : 'LOW', conflict: false };
}

/**
 * Builds connected pin groups (nets) from wire connections using union-find.
 */
function buildNets(doc: CircuitDocument): Map<string, string[]> {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    if (!parent.has(k)) parent.set(k, k);
    let root = k;
    while (parent.get(root) !== root) {
      root = parent.get(root)!;
    }
    let curr = k;
    while (curr !== root) {
      const next = parent.get(curr)!;
      parent.set(curr, root);
      curr = next;
    }
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  for (const wire of doc.wires) {
    const fromComp = doc.components.find((c) => c.id === wire.fromComponentId);
    const toComp = doc.components.find((c) => c.id === wire.toComponentId);
    const fromPin = fromComp
      ? COMPONENT_CATALOG[fromComp.type].pins.find((p) => p.id === wire.fromPinId)
      : undefined;
    const toPin = toComp
      ? COMPONENT_CATALOG[toComp.type].pins.find((p) => p.id === wire.toPinId)
      : undefined;
    // Host I/O bus links (cpu-8086:IO_BUS <-> ppi-8255:BUS) are routed by HardwareIntegrationService, not binary net resolution.
    if (fromPin?.direction === 'bus' || toPin?.direction === 'bus') {
      continue;
    }
    union(
      pinKey(wire.fromComponentId, wire.fromPinId),
      pinKey(wire.toComponentId, wire.toPinId)
    );
  }

  const nets = new Map<string, string[]>();
  for (const key of parent.keys()) {
    const root = find(key);
    const list = nets.get(root) ?? [];
    list.push(key);
    nets.set(root, list);
  }
  return nets;
}

export class DigitalCircuitSimulator {
  private stepCount = 0;

  reset(): void {
    this.stepCount = 0;
  }

  evaluate(
    doc: CircuitDocument,
    externalDriver?: ExternalPinDriver
  ): SimulationSnapshot {
    this.stepCount += 1;
    const pinValues: Record<string, SignalValue> = {};
    const compMap = new Map(doc.components.map((c) => [c.id, c]));

    // Initialize all pins to UNKNOWN / floating
    for (const comp of doc.components) {
      const def = COMPONENT_CATALOG[comp.type];
      for (const pin of def.pins) {
        pinValues[pinKey(comp.id, pin.id)] = 'UNKNOWN';
      }
    }

    const nets = buildNets(doc);
    let oscillationDetected = false;
    const conflictsSet = new Set<string>();

    const isExternalType = (type: CircuitDocument['components'][number]['type']) =>
      type === 'ppi-8255' ||
      type === 'cpu-8086' ||
      type === 'output-latch-8' ||
      type === 'input-interface-8' ||
      type === 'io-decoder';

    const isDriverPin = (compId: string, pinId: string): SignalValue | null => {
      const comp = compMap.get(compId);
      if (!comp) return null;
      const pinDef = COMPONENT_CATALOG[comp.type].pins.find(
        (p) => p.id === pinId
      );
      if (!pinDef) return null;

      if (isExternalType(comp.type)) {
        const ext = externalDriver?.getDrivenPinValue(comp.id, pinId) ?? null;
        return ext === 'HIGH-Z' ? null : ext;
      }

      if (pinDef.direction === 'output') {
        return pinValues[pinKey(compId, pinId)] ?? 'UNKNOWN';
      }
      return null;
    };

    const seedSources = () => {
      for (const comp of doc.components) {
        if (comp.type === 'vcc') {
          pinValues[pinKey(comp.id, 'out')] = 'HIGH';
        } else if (comp.type === 'gnd') {
          pinValues[pinKey(comp.id, 'out')] = 'LOW';
        } else if (comp.type === 'switch') {
          pinValues[pinKey(comp.id, 'out')] = boolToSignal(Boolean(comp.properties.active));
        } else if (comp.type === 'button') {
          const pressed = Boolean(comp.properties.active);
          const pullMode = comp.properties.pullMode ?? 'pull-down';
          // pull-up: idle HIGH, pressed LOW. pull-down/none: idle LOW, pressed HIGH.
          const isHigh = pullMode === 'pull-up' ? !pressed : pressed;
          pinValues[pinKey(comp.id, 'out')] = boolToSignal(isHigh);
        } else if (comp.type === 'input-switch-bank-8') {
          const states = comp.properties.switchStates ?? [];
          for (let i = 0; i < 8; i++) {
            pinValues[pinKey(comp.id, `D${i}`)] = boolToSignal(Boolean(states[i]));
          }
        } else if (isExternalType(comp.type) && externalDriver) {
          const def = COMPONENT_CATALOG[comp.type];
          for (const pin of def.pins) {
            const driven = externalDriver.getDrivenPinValue(comp.id, pin.id);
            if (driven !== null) {
              pinValues[pinKey(comp.id, pin.id)] = driven;
            }
          }
        }
      }
    };

    let converged = false;
    for (let iter = 0; iter < MAX_PROPAGATION_ITERATIONS; iter++) {
      conflictsSet.clear();
      let changed = false;
      seedSources();

      // 1. Resolve nets from active drivers
      for (const [netId, members] of nets.entries()) {
        const drivers: SignalValue[] = [];
        for (const member of members) {
          const [compId, pinId] = member.split(':');
          const d = isDriverPin(compId, pinId);
          if (d !== null) {
            drivers.push(d);
          }
        }
        const resolved = resolveNetDrivers(drivers);
        if (resolved.conflict) {
          conflictsSet.add(`Driver conflict on net ${netId}`);
        }
        for (const member of members) {
          const [compId, pinId] = member.split(':');
          const comp = compMap.get(compId);
          const isExternalDriven =
            Boolean(comp && isExternalType(comp.type)) &&
            externalDriver?.getDrivenPinValue(compId, pinId) !== null &&
            externalDriver?.getDrivenPinValue(compId, pinId) !== 'HIGH-Z';

          // Don't overwrite pure output pins unless a conflict happened
          const pinDef = comp
            ? COMPONENT_CATALOG[comp.type].pins.find((p) => p.id === pinId)
            : null;
          if (pinDef?.direction === 'output' && comp?.type !== 'cpu-8086' && !resolved.conflict) continue;
          if (isExternalDriven && !resolved.conflict) continue;

          if (pinValues[member] !== resolved.value) {
            pinValues[member] = resolved.value;
            changed = true;
          }
        }
      }

      // 2. Evaluate logic gates
      for (const comp of doc.components) {
        if (!comp.type.startsWith('gate-')) continue;
        const a = pinValues[pinKey(comp.id, 'a')] ?? 'UNKNOWN';
        const b = pinValues[pinKey(comp.id, 'b')] ?? 'UNKNOWN';
        const nextOut = evaluateGate(comp.type, a, b);
        const outKey = pinKey(comp.id, 'out');
        if (pinValues[outKey] !== nextOut) {
          pinValues[outKey] = nextOut;
          changed = true;
        }
      }

      if (!changed) {
        converged = true;
        break;
      }
    }

    if (!converged) {
      oscillationDetected = true;
    }

    // Notify external adapter (CPU / generic I/O / legacy 8255) of sampled input/power/bidirectional pins
    if (externalDriver?.onExternalInputSampled) {
      for (const comp of doc.components) {
        if (!isExternalType(comp.type)) continue;
        const def = COMPONENT_CATALOG[comp.type];
        for (const pin of def.pins) {
          const driven = externalDriver.getDrivenPinValue(comp.id, pin.id);
          if (driven === null || driven === 'HIGH-Z') {
            externalDriver.onExternalInputSampled(
              comp.id,
              pin.id,
              pinValues[pinKey(comp.id, pin.id)] ?? 'UNKNOWN'
            );
          }
        }
      }
    }

    // Compute wire display values
    const wireValues: Record<string, SignalValue> = {};
    for (const wire of doc.wires) {
      wireValues[wire.id] =
        pinValues[pinKey(wire.fromComponentId, wire.fromPinId)] ??
        pinValues[pinKey(wire.toComponentId, wire.toPinId)] ??
        'UNKNOWN';
    }

    // Compute single LED states (supports active-high and active-low)
    const leds: Record<string, LedState> = {};
    for (const comp of doc.components) {
      if (comp.type !== 'led') continue;
      const sig = pinValues[pinKey(comp.id, 'in')] ?? 'UNKNOWN';
      const activeLow = Boolean(comp.properties.activeLow);
      leds[comp.id] = {
        lit: activeLow ? sig === 'LOW' : sig === 'HIGH',
        signal: sig,
      };
    }

    // Compute multi-bit LED array / bank states
    const ledBanks: Record<string, LedBankState> = {};
    for (const comp of doc.components) {
      if (comp.type !== 'led-array' && comp.type !== 'led-bank-8') continue;
      const width = comp.type === 'led-array' ? 4 : 8;
      const activeLow = Boolean(comp.properties.activeLow);
      const bits: boolean[] = [];
      const signals: SignalValue[] = [];
      let value = 0;
      for (let i = 0; i < width; i++) {
        const sig = pinValues[pinKey(comp.id, `D${i}`)] ?? 'UNKNOWN';
        const lit = activeLow ? sig === 'LOW' : sig === 'HIGH';
        bits.push(lit);
        signals.push(sig);
        if (lit) value |= 1 << i;
      }
      ledBanks[comp.id] = { bits, signals, value };
    }

    // Compute 7-segment display states (with optional DP)
    const sevenSegs: Record<string, SevenSegState> = {};
    const segIds: Array<'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g'> = [
      'a', 'b', 'c', 'd', 'e', 'f', 'g',
    ];
    for (const comp of doc.components) {
      if (comp.type !== 'seven-seg') continue;
      const activeLow = Boolean(comp.properties.activeLow);
      const raw = {} as SevenSegState['raw'];
      const segments = {} as SevenSegState['segments'];
      for (const s of segIds) {
        const val = pinValues[pinKey(comp.id, s)] ?? 'UNKNOWN';
        raw[s] = val;
        segments[s] = activeLow ? val === 'LOW' : val === 'HIGH';
      }
      const dpVal = pinValues[pinKey(comp.id, 'dp')] ?? 'UNKNOWN';
      raw.dp = dpVal;
      segments.dp = activeLow ? dpVal === 'LOW' : dpVal === 'HIGH';
      sevenSegs[comp.id] = { segments, raw };
    }

    return {
      step: this.stepCount,
      pinValues,
      wireValues,
      leds,
      ledBanks,
      sevenSegs,
      conflicts: Array.from(conflictsSet),
      oscillationDetected,
    };
  }
}
