import { COMPONENT_CATALOG } from './catalog';
import type { CircuitDocument, PinDirection } from './types';
import {
  deriveOperatingMode,
  getIntel8086PinById,
  getIntel8086PinDirection,
} from '@/features/cpu8086/domain/dip40-pinout';
import type { SignalValue } from '@/features/circuit-simulation/domain/types';

export interface ElectricalDiagnostic {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  componentId?: string;
  pinId?: string;
  wireId?: string;
}

function getEffectiveDirection(
  doc: CircuitDocument,
  componentId: string,
  pinId: string
): PinDirection | null {
  const comp = doc.components.find((c) => c.id === componentId);
  if (!comp) return null;
  if (comp.type === 'cpu-8086') {
    const mode = comp.properties.cpuConfig?.operatingMode ?? 'minimum';
    return getIntel8086PinDirection(pinId, mode);
  }
  return COMPONENT_CATALOG[comp.type].pins.find((p) => p.id === pinId)?.direction ?? null;
}

/**
 * Pure electrical & structural validator for a CircuitDocument.
 * Distinguishes blocking errors from advisory warnings (such as floating power rails).
 * Never rejects valid bidirectional connections.
 */
export function validateCircuitElectrical(
  doc: CircuitDocument,
  pinValues?: Record<string, SignalValue>
): ElectricalDiagnostic[] {
  const diagnostics: ElectricalDiagnostic[] = [];
  const compMap = new Map<string, CircuitDocument['components'][number]>();

  // 1. Duplicate component IDs
  for (const comp of doc.components) {
    if (compMap.has(comp.id)) {
      diagnostics.push({
        severity: 'error',
        code: 'DUPLICATE_COMPONENT_ID',
        componentId: comp.id,
        message: `Duplicate component identifier "${comp.id}".`,
      });
    } else {
      compMap.set(comp.id, comp);
    }

    // Sanity check for duplicate pin IDs on catalog definition
    const def = COMPONENT_CATALOG[comp.type];
    const seenPins = new Set<string>();
    for (const pin of def.pins) {
      if (seenPins.has(pin.id)) {
        diagnostics.push({
          severity: 'error',
          code: 'DUPLICATE_PIN_ID',
          componentId: comp.id,
          pinId: pin.id,
          message: `Duplicate pin identifier "${pin.id}" on component ${comp.label}.`,
        });
      }
      seenPins.add(pin.id);
    }
  }

  // 2. Wire endpoint & direction validation
  const seenWires = new Set<string>();
  const adjacency = new Map<string, Set<string>>();
  const addEdge = (a: string, b: string) => {
    const la = adjacency.get(a) ?? new Set<string>();
    la.add(b);
    adjacency.set(a, la);
    const lb = adjacency.get(b) ?? new Set<string>();
    lb.add(a);
    adjacency.set(b, lb);
  };

  for (const wire of doc.wires) {
    if (seenWires.has(wire.id)) {
      diagnostics.push({
        severity: 'error',
        code: 'DUPLICATE_WIRE_ID',
        wireId: wire.id,
        message: `Duplicate wire identifier "${wire.id}".`,
      });
    }
    seenWires.add(wire.id);

    const fromComp = compMap.get(wire.fromComponentId);
    const toComp = compMap.get(wire.toComponentId);
    if (!fromComp || !toComp) {
      diagnostics.push({
        severity: 'error',
        code: 'INVALID_COMPONENT_REF',
        wireId: wire.id,
        message: `Wire "${wire.id}" references a missing component.`,
      });
      continue;
    }

    const fromDir = getEffectiveDirection(doc, fromComp.id, wire.fromPinId);
    const toDir = getEffectiveDirection(doc, toComp.id, wire.toPinId);
    if (!fromDir || !toDir) {
      diagnostics.push({
        severity: 'error',
        code: 'NONEXISTENT_PIN',
        wireId: wire.id,
        message: `Wire "${wire.id}" references a nonexistent physical pin.`,
      });
      continue;
    }

    if (fromComp.id === toComp.id && wire.fromPinId === wire.toPinId) {
      diagnostics.push({
        severity: 'error',
        code: 'SELF_CONNECTION',
        wireId: wire.id,
        componentId: fromComp.id,
        pinId: wire.fromPinId,
        message: `Pin ${wire.fromPinId} on ${fromComp.label} is wired to itself.`,
      });
      continue;
    }

    if (fromDir === 'bus' || toDir === 'bus') {
      if (fromDir !== 'bus' || toDir !== 'bus') {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_BUS_CONNECTION',
          wireId: wire.id,
          message: `Wire "${wire.id}" mixes a host BUS pin with a non-bus signal pin.`,
        });
      }
      continue;
    }

    if (fromDir === 'output' && toDir === 'output') {
      diagnostics.push({
        severity: 'error',
        code: 'OUTPUT_CONFLICT',
        wireId: wire.id,
        message: `Output-to-output conflict between ${fromComp.label}:${wire.fromPinId} and ${toComp.label}:${wire.toPinId}.`,
      });
    } else if (fromDir === 'input' && toDir === 'input') {
      diagnostics.push({
        severity: 'error',
        code: 'INPUT_TO_INPUT',
        wireId: wire.id,
        message: `Wire "${wire.id}" connects two input pins (${fromComp.label}:${wire.fromPinId} and ${toComp.label}:${wire.toPinId}) with no driver.`,
      });
    }

    addEdge(`${fromComp.id}:${wire.fromPinId}`, `${toComp.id}:${wire.toPinId}`);
  }

  // 3. Connected-component net checks (power conflicts & multi-driver outputs)
  const visited = new Set<string>();
  const getNetMembers = (start: string): string[] => {
    const out: string[] = [];
    const stack = [start];
    visited.add(start);
    while (stack.length > 0) {
      const curr = stack.pop()!;
      out.push(curr);
      const neighbors = adjacency.get(curr);
      if (!neighbors) continue;
      for (const n of neighbors) {
        if (!visited.has(n)) {
          visited.add(n);
          stack.push(n);
        }
      }
    }
    return out;
  };

  for (const node of adjacency.keys()) {
    if (visited.has(node)) continue;
    const members = getNetMembers(node);
    let hasVcc = false;
    let hasGnd = false;
    let pureOutputs = 0;
    for (const member of members) {
      const [compId, pinId] = member.split(':');
      const comp = compMap.get(compId);
      if (!comp) continue;
      if (comp.type === 'vcc') hasVcc = true;
      if (comp.type === 'gnd') hasGnd = true;
      const dir = getEffectiveDirection(doc, compId, pinId);
      if (dir === 'output') pureOutputs += 1;
    }

    if (hasVcc && hasGnd) {
      diagnostics.push({
        severity: 'error',
        code: 'POWER_SHORT',
        message: `Power short detected: VCC (+5V) and GND (0V) share the same net (${members.slice(0, 3).join(', ')}).`,
      });
    } else if (pureOutputs > 1) {
      diagnostics.push({
        severity: 'error',
        code: 'NET_OUTPUT_CONFLICT',
        message: `Multiple active output pins share the same net (${members.slice(0, 3).join(', ')}).`,
      });
    }
  }

  // Helper to check if a CPU pin is connected to a net containing VCC or GND
  const netHasType = (startKey: string, targetType: 'vcc' | 'gnd'): boolean => {
    if (!adjacency.has(startKey)) return false;
    const seen = new Set<string>([startKey]);
    const stack = [startKey];
    while (stack.length > 0) {
      const curr = stack.pop()!;
      const [compId] = curr.split(':');
      if (compMap.get(compId)?.type === targetType) return true;
      for (const n of adjacency.get(curr) ?? []) {
        if (!seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    return false;
  };

  // 4. Intel 8086 DIP-40 power & mode checks (warnings, non-blocking)
  for (const comp of doc.components) {
    if (comp.type !== 'cpu-8086') continue;
    const vccKey = `${comp.id}:P40`;
    const gnd1Key = `${comp.id}:P1`;
    const gnd20Key = `${comp.id}:P20`;
    const mnMxKey = `${comp.id}:P33`;

    if (!netHasType(vccKey, 'vcc')) {
      diagnostics.push({
        severity: 'warning',
        code: 'MISSING_VCC',
        componentId: comp.id,
        pinId: 'P40',
        message: `${comp.label}: Pin 40 (VCC) is not connected to a +5V supply.`,
      });
    }
    if (!netHasType(gnd1Key, 'gnd') || !netHasType(gnd20Key, 'gnd')) {
      const missing: string[] = [];
      if (!netHasType(gnd1Key, 'gnd')) missing.push('1');
      if (!netHasType(gnd20Key, 'gnd')) missing.push('20');
      diagnostics.push({
        severity: 'warning',
        code: 'MISSING_GND',
        componentId: comp.id,
        pinId: missing[0] === '1' ? 'P1' : 'P20',
        message: `${comp.label}: Ground pin${missing.length > 1 ? 's' : ''} ${missing.join(' & ')} (GND) not connected to GND.`,
      });
    }

    if (netHasType(vccKey, 'gnd')) {
      diagnostics.push({
        severity: 'error',
        code: 'CPU_VCC_SHORTED_GND',
        componentId: comp.id,
        pinId: 'P40',
        message: `${comp.label}: Pin 40 (VCC) is shorted to GND.`,
      });
    }
    if (netHasType(gnd1Key, 'vcc') || netHasType(gnd20Key, 'vcc')) {
      diagnostics.push({
        severity: 'error',
        code: 'CPU_GND_SHORTED_VCC',
        componentId: comp.id,
        pinId: netHasType(gnd1Key, 'vcc') ? 'P1' : 'P20',
        message: `${comp.label}: GND pin connected to VCC (+5V).`,
      });
    }

    const configuredMode = comp.properties.cpuConfig?.operatingMode ?? 'minimum';
    const extMnMx = pinValues?.[mnMxKey];
    if (extMnMx === 'HIGH' || extMnMx === 'LOW') {
      const effectiveMode = deriveOperatingMode(extMnMx, configuredMode);
      if (effectiveMode !== configuredMode) {
        const pinInfo = getIntel8086PinById('P33', effectiveMode);
        diagnostics.push({
          severity: 'warning',
          code: 'MODE_PIN_OVERRIDE',
          componentId: comp.id,
          pinId: 'P33',
          message: `${comp.label}: Pin 33 (${pinInfo?.name ?? 'MN/MX#'}) is driven ${extMnMx}, overriding configured mode to ${effectiveMode}.`,
        });
      }
    }
  }

  return diagnostics;
}
