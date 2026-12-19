import type { PpiPortConfig } from '@/features/circuit-designer/domain/types';
import type { IoPortAdapter } from '@/features/cpu8086/domain/types';
import type { SignalValue } from '@/features/circuit-simulation/domain/types';

export interface PpiEvent {
  type: 'control' | 'port-write' | 'port-read' | 'bsr' | 'warning';
  port: number;
  value: number;
  message: string;
}

export interface PpiSnapshot {
  config: PpiPortConfig;
  controlWord: number;
  portAOut: number;
  portBOut: number;
  portCOut: number;
  portAIn: number;
  portBIn: number;
  portCIn: number;
  portADir: 'input' | 'output';
  portBDir: 'input' | 'output';
  portCUpperDir: 'input' | 'output';
  portCLowerDir: 'input' | 'output';
  modeA: number;
  modeB: number;
  diagnostics: string[];
}

export class Ppi8255 implements IoPortAdapter {
  private config: PpiPortConfig;
  private controlWord = 0x9b; // Power-on default: Mode 0, all ports input
  private portAOut = 0;
  private portBOut = 0;
  private portCOut = 0;
  private portAIn = 0;
  private portBIn = 0;
  private portCIn = 0;
  private diagnostics: string[] = [];
  private listeners = new Set<(evt: PpiEvent) => void>();

  constructor(config?: PpiPortConfig) {
    this.config = config
      ? { ...config }
      : { portA: 0x00, portB: 0x02, portC: 0x04, control: 0x06 };
  }

  subscribe(listener: (evt: PpiEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(evt: PpiEvent): void {
    for (const listener of this.listeners) listener(evt);
  }

  setConfig(config: PpiPortConfig): void {
    this.config = { ...config };
  }

  reset(): void {
    this.controlWord = 0x9b;
    this.portAOut = 0;
    this.portBOut = 0;
    this.portCOut = 0;
    this.portAIn = 0;
    this.portBIn = 0;
    this.portCIn = 0;
    this.diagnostics = [];
  }

  getSnapshot(): PpiSnapshot {
    const modeA = (this.controlWord >> 5) & 0x03;
    const modeB = (this.controlWord >> 2) & 0x01;
    return {
      config: { ...this.config },
      controlWord: this.controlWord,
      portAOut: this.portAOut,
      portBOut: this.portBOut,
      portCOut: this.portCOut,
      portAIn: this.portAIn,
      portBIn: this.portBIn,
      portCIn: this.portCIn,
      portADir: (this.controlWord & 0x10) !== 0 ? 'input' : 'output',
      portBDir: (this.controlWord & 0x02) !== 0 ? 'input' : 'output',
      portCUpperDir: (this.controlWord & 0x08) !== 0 ? 'input' : 'output',
      portCLowerDir: (this.controlWord & 0x01) !== 0 ? 'input' : 'output',
      modeA,
      modeB,
      diagnostics: [...this.diagnostics],
    };
  }

  setExternalPinInput(pinId: string, signal: SignalValue): void {
    const bitVal = signal === 'HIGH' ? 1 : 0;
    const match = pinId.match(/^(PA|PB|PC)([0-7])$/);
    if (!match) return;
    const [, port, bitStr] = match;
    const bit = Number(bitStr);
    const mask = 1 << bit;
    if (port === 'PA') {
      this.portAIn = bitVal ? this.portAIn | mask : this.portAIn & ~mask;
    } else if (port === 'PB') {
      this.portBIn = bitVal ? this.portBIn | mask : this.portBIn & ~mask;
    } else {
      this.portCIn = bitVal ? this.portCIn | mask : this.portCIn & ~mask;
    }
  }

  getDrivenPinValue(pinId: string): SignalValue | null {
    const match = pinId.match(/^(PA|PB|PC)([0-7])$/);
    if (!match) return null;
    const [, port, bitStr] = match;
    const bit = Number(bitStr);
    const snap = this.getSnapshot();

    if (port === 'PA') {
      if (snap.portADir === 'output') {
        return (this.portAOut & (1 << bit)) !== 0 ? 'HIGH' : 'LOW';
      }
      return null;
    }
    if (port === 'PB') {
      if (snap.portBDir === 'output') {
        return (this.portBOut & (1 << bit)) !== 0 ? 'HIGH' : 'LOW';
      }
      return null;
    }
    // Port C split upper (7..4) and lower (3..0)
    const isOutput =
      bit >= 4 ? snap.portCUpperDir === 'output' : snap.portCLowerDir === 'output';
    if (isOutput) {
      return (this.portCOut & (1 << bit)) !== 0 ? 'HIGH' : 'LOW';
    }
    return null;
  }

  readPort(port: number, _width: 8 | 16): number {
    const p = port & 0xff;
    const snap = this.getSnapshot();

    if (p === this.config.portA) {
      const val = snap.portADir === 'input' ? this.portAIn : this.portAOut;
      this.emit({
        type: 'port-read',
        port: p,
        value: val,
        message: `Read Port A (${p.toString(16).toUpperCase().padStart(2, '0')}H) → ${val.toString(16).toUpperCase().padStart(2, '0')}H`,
      });
      return val;
    }

    if (p === this.config.portB) {
      const val = snap.portBDir === 'input' ? this.portBIn : this.portBOut;
      this.emit({
        type: 'port-read',
        port: p,
        value: val,
        message: `Read Port B (${p.toString(16).toUpperCase().padStart(2, '0')}H) → ${val.toString(16).toUpperCase().padStart(2, '0')}H`,
      });
      return val;
    }

    if (p === this.config.portC) {
      const upper =
        snap.portCUpperDir === 'input'
          ? this.portCIn & 0xf0
          : this.portCOut & 0xf0;
      const lower =
        snap.portCLowerDir === 'input'
          ? this.portCIn & 0x0f
          : this.portCOut & 0x0f;
      const val = upper | lower;
      this.emit({
        type: 'port-read',
        port: p,
        value: val,
        message: `Read Port C (${p.toString(16).toUpperCase().padStart(2, '0')}H) → ${val.toString(16).toUpperCase().padStart(2, '0')}H`,
      });
      return val;
    }

    const msg = `Read from unmapped I/O port ${p.toString(16).toUpperCase().padStart(2, '0')}H`;
    this.emit({ type: 'warning', port: p, value: 0xff, message: msg });
    return 0xff;
  }

  writePort(port: number, value: number, _width: 8 | 16): void {
    const p = port & 0xff;
    const v = value & 0xff;
    const snap = this.getSnapshot();

    if (p === this.config.control) {
      if ((v & 0x80) !== 0) {
        // Mode Set command
        this.controlWord = v;
        const modeA = (v >> 5) & 0x03;
        const modeB = (v >> 2) & 0x01;
        this.diagnostics = [];
        if (modeA !== 0 || modeB !== 0) {
          const msg = `8255 Modes 1 & 2 are not implemented (got Group A Mode ${modeA}, Group B Mode ${modeB}). Falling back to Mode 0 latch behavior.`;
          this.diagnostics.push(msg);
          this.emit({ type: 'warning', port: p, value: v, message: msg });
        }
        // Per 8255 spec, writing a mode control word clears output latches.
        this.portAOut = 0;
        this.portBOut = 0;
        this.portCOut = 0;
        this.emit({
          type: 'control',
          port: p,
          value: v,
          message: `8255 Control Word ${v.toString(16).toUpperCase().padStart(2, '0')}H (PA:${(v & 0x10) ? 'IN' : 'OUT'}, PB:${(v & 0x02) ? 'IN' : 'OUT'})`,
        });
      } else {
        // Bit Set/Reset (BSR) mode for Port C
        const bit = (v >> 1) & 0x07;
        const setBit = (v & 0x01) === 1;
        const mask = 1 << bit;
        this.portCOut = setBit ? this.portCOut | mask : this.portCOut & ~mask;
        this.emit({
          type: 'bsr',
          port: p,
          value: v,
          message: `8255 BSR: PC${bit} ← ${setBit ? '1' : '0'}`,
        });
      }
      return;
    }

    if (p === this.config.portA) {
      if (snap.portADir === 'output') {
        this.portAOut = v;
        this.emit({
          type: 'port-write',
          port: p,
          value: v,
          message: `Write Port A (${p.toString(16).toUpperCase().padStart(2, '0')}H) ← ${v.toString(16).toUpperCase().padStart(2, '0')}H`,
        });
      } else {
        this.emit({
          type: 'warning',
          port: p,
          value: v,
          message: `Ignored write to Port A: configured as INPUT`,
        });
      }
      return;
    }

    if (p === this.config.portB) {
      if (snap.portBDir === 'output') {
        this.portBOut = v;
        this.emit({
          type: 'port-write',
          port: p,
          value: v,
          message: `Write Port B (${p.toString(16).toUpperCase().padStart(2, '0')}H) ← ${v.toString(16).toUpperCase().padStart(2, '0')}H`,
        });
      } else {
        this.emit({
          type: 'warning',
          port: p,
          value: v,
          message: `Ignored write to Port B: configured as INPUT`,
        });
      }
      return;
    }

    if (p === this.config.portC) {
      if (snap.portCUpperDir === 'output') {
        this.portCOut = (this.portCOut & 0x0f) | (v & 0xf0);
      }
      if (snap.portCLowerDir === 'output') {
        this.portCOut = (this.portCOut & 0xf0) | (v & 0x0f);
      }
      this.emit({
        type: 'port-write',
        port: p,
        value: v,
        message: `Write Port C (${p.toString(16).toUpperCase().padStart(2, '0')}H) ← ${v.toString(16).toUpperCase().padStart(2, '0')}H`,
      });
      return;
    }

    this.emit({
      type: 'warning',
      port: p,
      value: v,
      message: `Write to unmapped I/O port ${p.toString(16).toUpperCase().padStart(2, '0')}H (${v.toString(16).toUpperCase().padStart(2, '0')}H)`,
    });
  }
}
