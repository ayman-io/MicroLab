import type { CircuitDocument } from '@/features/circuit-designer/domain/types';

export interface OutputLatchSnapshot {
  id: string;
  label: string;
  port: number;
  value: number;
  lastWriteStep: number | null;
  lastCpuId: string | null;
}

export interface InputInterfaceSnapshot {
  id: string;
  label: string;
  port: number;
  value: number;
  lastReadStep: number | null;
  lastCpuId: string | null;
}

export interface IoDecoderSnapshot {
  id: string;
  label: string;
  baseAddress: number;
  endAddress: number;
  activeSlot: number | null;
  lastPort: number | null;
  lastAccessStep: number | null;
}

export interface IoPortConflict {
  port: number;
  componentIds: string[];
  message: string;
}

export type GenericIoTarget =
  | { kind: 'output-latch'; id: string; label: string; port: number }
  | { kind: 'input-interface'; id: string; label: string; port: number }
  | { kind: 'decoder'; id: string; label: string; baseAddress: number; endAddress: number };

export function normalizePort16(port: number): number {
  return port & 0xffff;
}

export function formatPortHex(port: number): string {
  return `${normalizePort16(port).toString(16).toUpperCase().padStart(4, '0')}H`;
}

/**
 * Detects duplicate/conflicting 16-bit I/O port assignments across generic peripherals.
 * Output latches and input interfaces may legitimately share the same port ONLY if one is
 * write-only (`output-latch-8`) and one is read-only (`input-interface-8`); two devices of
 * the same direction on the same port trigger a conflict.
 */
export function detectIoPortConflicts(doc: CircuitDocument): IoPortConflict[] {
  const conflicts: IoPortConflict[] = [];
  const writePorts = new Map<number, Array<{ id: string; label: string }>>();
  const readPorts = new Map<number, Array<{ id: string; label: string }>>();

  for (const comp of doc.components) {
    if (comp.type === 'output-latch-8') {
      const port = normalizePort16(comp.properties.ioAddress ?? 0x0300);
      const list = writePorts.get(port) ?? [];
      list.push({ id: comp.id, label: comp.label });
      writePorts.set(port, list);
    } else if (comp.type === 'input-interface-8') {
      const port = normalizePort16(comp.properties.ioAddress ?? 0x0300);
      const list = readPorts.get(port) ?? [];
      list.push({ id: comp.id, label: comp.label });
      readPorts.set(port, list);
    }
  }

  for (const [port, list] of writePorts.entries()) {
    if (list.length > 1) {
      conflicts.push({
        port,
        componentIds: list.map((x) => x.id),
        message: `Output I/O address conflict at ${formatPortHex(port)}: ${list.map((x) => x.label).join(', ')}.`,
      });
    }
  }

  for (const [port, list] of readPorts.entries()) {
    if (list.length > 1) {
      conflicts.push({
        port,
        componentIds: list.map((x) => x.id),
        message: `Input I/O address conflict at ${formatPortHex(port)}: ${list.map((x) => x.label).join(', ')}.`,
      });
    }
  }

  // Also check overlapping I/O address decoder ranges
  const decoders = doc.components.filter((c) => c.type === 'io-decoder');
  for (let i = 0; i < decoders.length; i++) {
    for (let j = i + 1; j < decoders.length; j++) {
      const a = decoders[i];
      const b = decoders[j];
      const aStart = normalizePort16(a.properties.ioAddress ?? 0x0300);
      const aEnd = normalizePort16(a.properties.ioAddressEnd ?? aStart + 3);
      const bStart = normalizePort16(b.properties.ioAddress ?? 0x0300);
      const bEnd = normalizePort16(b.properties.ioAddressEnd ?? bStart + 3);
      if (aStart <= bEnd && bStart <= aEnd) {
        const overlapPort = Math.max(aStart, bStart);
        conflicts.push({
          port: overlapPort,
          componentIds: [a.id, b.id],
          message: `I/O decoder range overlap between ${a.label} (${formatPortHex(aStart)}–${formatPortHex(aEnd)}) and ${b.label} (${formatPortHex(bStart)}–${formatPortHex(bEnd)}).`,
        });
      }
    }
  }

  return conflicts;
}

/**
 * Returns the chip-select slot index (0..3) if `port` falls inside the decoder's configured range.
 */
export function matchDecoderSlot(
  baseAddress: number,
  endAddress: number,
  port: number
): number | null {
  const p = normalizePort16(port);
  const start = normalizePort16(baseAddress);
  const end = Math.max(start, normalizePort16(endAddress));
  if (p < start || p > end) return null;
  const offset = p - start;
  return offset >= 0 && offset < 4 ? offset : 0;
}

/**
 * Checks whether a component (latch or input interface) is electrically linked to a decoder
 * output CS pin, or falls inside any decoder bound to the CPU.
 */
export function findDecoderForPort(
  doc: CircuitDocument,
  port: number,
  preferredDecoderId?: string | null
): { decoderId: string; label: string; slot: number } | null {
  const decoders = doc.components.filter((c) => c.type === 'io-decoder');
  if (preferredDecoderId) {
    const pref = decoders.find((d) => d.id === preferredDecoderId);
    if (pref) {
      const base = pref.properties.ioAddress ?? 0x0300;
      const end = pref.properties.ioAddressEnd ?? base + 3;
      const slot = matchDecoderSlot(base, end, port);
      if (slot !== null) return { decoderId: pref.id, label: pref.label, slot };
    }
  }

  for (const dec of decoders) {
    const base = dec.properties.ioAddress ?? 0x0300;
    const end = dec.properties.ioAddressEnd ?? base + 3;
    const slot = matchDecoderSlot(base, end, port);
    if (slot !== null) return { decoderId: dec.id, label: dec.label, slot };
  }
  return null;
}

/**
 * Computes which components are reachable from a peripheral via direct CS wire (used to keep
 * multi-CPU circuits isolated when each CPU explicitly binds to a decoder).
 */
export function isPeripheralWiredToDecoder(
  doc: CircuitDocument,
  decoderId: string,
  peripheralId: string
): boolean {
  return doc.wires.some(
    (w) =>
      (w.fromComponentId === decoderId &&
        w.fromPinId.startsWith('CS') &&
        w.toComponentId === peripheralId &&
        w.toPinId === 'CS') ||
      (w.toComponentId === decoderId &&
        w.toPinId.startsWith('CS') &&
        w.fromComponentId === peripheralId &&
        w.fromPinId === 'CS')
  );
}
