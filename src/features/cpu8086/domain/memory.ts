export const MEMORY_SIZE = 0x100000; // 1 MB (20-bit physical address space)
export const ADDRESS_MASK = 0xfffff;

/**
 * Computes the 20-bit real-mode physical address with documented 1 MB wrap.
 * physical = ((segment << 4) + offset) & 0xFFFFF
 */
export function toPhysicalAddress(segment: number, offset: number): number {
  return (((segment & 0xffff) << 4) + (offset & 0xffff)) & ADDRESS_MASK;
}

export class Memory1MB {
  private readonly bytes: Uint8Array;

  constructor() {
    this.bytes = new Uint8Array(MEMORY_SIZE);
  }

  clear(): void {
    this.bytes.fill(0);
  }

  readByte(physicalAddress: number): number {
    return this.bytes[physicalAddress & ADDRESS_MASK];
  }

  writeByte(physicalAddress: number, value: number): void {
    this.bytes[physicalAddress & ADDRESS_MASK] = value & 0xff;
  }

  readWord(physicalAddress: number): number {
    const low = this.readByte(physicalAddress);
    const high = this.readByte(physicalAddress + 1);
    return low | (high << 8);
  }

  writeWord(physicalAddress: number, value: number): void {
    this.writeByte(physicalAddress, value & 0xff);
    this.writeByte(physicalAddress + 1, (value >> 8) & 0xff);
  }

  loadBytes(segment: number, offset: number, data: Uint8Array | number[]): void {
    const base = toPhysicalAddress(segment, offset);
    for (let i = 0; i < data.length; i++) {
      this.writeByte(base + i, data[i]);
    }
  }

  slice(physicalAddress: number, length: number): Uint8Array {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      out[i] = this.readByte(physicalAddress + i);
    }
    return out;
  }
}
