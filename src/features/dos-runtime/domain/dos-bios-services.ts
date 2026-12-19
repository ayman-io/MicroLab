import { formatHex, type CpuRegisters, type InterruptHandler, type InterruptResult } from '@/features/cpu8086/domain/types';
import type { Cpu8086Engine } from '@/features/cpu8086/domain/cpu-engine';
import { toPhysicalAddress } from '@/features/cpu8086/domain/memory';
import { VirtualConsole } from './virtual-console';
import type {
  DosRuntimeSnapshot,
  PendingInputRequest,
  RuntimeStatus,
} from './types';

const MAX_PRINT_STRING_LEN = 4096;

/**
 * DOS (INT 21h) and BIOS (INT 10h) software interrupt service layer.
 * Executes purely in TypeScript as the virtual OS layer while ALL guest code runs on Cpu8086Engine.
 */
export class DosBiosRuntime implements InterruptHandler {
  readonly console = new VirtualConsole();
  private status: RuntimeStatus = 'idle';
  private exitCode: number | null = null;
  private errorMessage: string | null = null;
  private pendingInput: PendingInputRequest | null = null;
  private virtualDateIso: string | null = null;
  private listeners = new Set<(snap: DosRuntimeSnapshot) => void>();

  setVirtualDate(iso: string | null): void {
    this.virtualDateIso = iso;
    this.notify();
  }

  subscribe(listener: (snap: DosRuntimeSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  setStatus(status: RuntimeStatus, errorMessage: string | null = null): void {
    this.status = status;
    if (errorMessage !== null) this.errorMessage = errorMessage;
    else if (status !== 'error') this.errorMessage = null;
    this.notify();
  }

  reset(): void {
    this.console.reset();
    this.status = 'idle';
    this.exitCode = null;
    this.errorMessage = null;
    this.pendingInput = null;
    this.notify();
  }

  getPendingInput(): PendingInputRequest | null {
    return this.pendingInput ? { ...this.pendingInput } : null;
  }

  hasOutput(): boolean {
    return this.console.getSnapshot().hasOutput;
  }

  getSnapshot(): DosRuntimeSnapshot {
    return {
      status: this.status,
      exitCode: this.exitCode,
      errorMessage: this.errorMessage,
      pendingInput: this.pendingInput ? { ...this.pendingInput } : null,
      console: this.console.getSnapshot(),
      virtualDate: this.virtualDateIso,
    };
  }

  private getClockDate(): Date {
    if (this.virtualDateIso) {
      const parsed = new Date(this.virtualDateIso);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
  }

  handleInterrupt(
    vector: number,
    regs: CpuRegisters,
    _flags: number,
    readMem: (seg: number, off: number) => number,
    writeMem: (seg: number, off: number, val: number) => void
  ): InterruptResult {
    const vec = vector & 0xff;
    const ah = (regs.AX >> 8) & 0xff;
    const al = regs.AX & 0xff;
    const dl = regs.DX & 0xff;

    // BIOS Video Services (INT 10h)
    if (vec === 0x10) {
      if (ah === 0x00) {
        if (al === 0x03 || al === 0x02 || al === 0x00) {
          this.console.setVideoMode(al);
          this.notify();
          return { status: 'handled' };
        }
        return {
          status: 'error',
          message: `Unsupported BIOS INT 10h video mode AL=${formatHex(al, 2)}H (supported: 03h 80x25 text mode)`,
        };
      }
      if (ah === 0x02) {
        // Set cursor position (DH = row, DL = col)
        const row = (regs.DX >> 8) & 0xff;
        const col = regs.DX & 0xff;
        this.console.setCursorPosition(row, col);
        this.notify();
        return { status: 'handled' };
      }
      if (ah === 0x03) {
        // Get cursor position
        const cur = this.console.getCursorPosition();
        regs.DX = ((cur.row & 0xff) << 8) | (cur.col & 0xff);
        regs.CX = 0x0607;
        return { status: 'handled' };
      }
      if (ah === 0x06) {
        // Scroll up / clear screen when AL = 0
        this.console.scrollUp(al);
        this.notify();
        return { status: 'handled' };
      }
      if (ah === 0x0e) {
        // Teletype output
        this.console.writeCharCode(al);
        this.notify();
        return { status: 'handled' };
      }
      return {
        status: 'error',
        message: `Unsupported BIOS interrupt function INT 10h AH=${formatHex(ah, 2)}H`,
      };
    }

    // DOS Services (INT 21h)
    if (vec === 0x21) {
      switch (ah) {
        case 0x01: {
          // Read character with echo
          this.pendingInput = {
            kind: 'char-echo',
            currentText: '',
          };
          this.status = 'waiting-for-input';
          this.notify();
          return { status: 'yield-input' };
        }

        case 0x02: {
          // Write single character from DL
          this.console.writeCharCode(dl);
          regs.AX = (regs.AX & 0xff00) | dl;
          this.notify();
          return { status: 'handled' };
        }

        case 0x06: {
          // Direct console I/O
          if (dl === 0xff) {
            this.pendingInput = {
              kind: 'char-no-echo',
              currentText: '',
            };
            this.status = 'waiting-for-input';
            this.notify();
            return { status: 'yield-input' };
          }
          this.console.writeCharCode(dl);
          regs.AX = (regs.AX & 0xff00) | dl;
          this.notify();
          return { status: 'handled' };
        }

        case 0x07:
        case 0x08: {
          // Read character without echo
          this.pendingInput = {
            kind: 'char-no-echo',
            currentText: '',
          };
          this.status = 'waiting-for-input';
          this.notify();
          return { status: 'yield-input' };
        }

        case 0x09: {
          // Display '$'-terminated string at DS:DX
          let off = regs.DX & 0xffff;
          let count = 0;
          while (count < MAX_PRINT_STRING_LEN) {
            const byte = readMem(regs.DS, off);
            if (byte === 0x24) break; // '$'
            this.console.writeCharCode(byte);
            off = (off + 1) & 0xffff;
            count++;
          }
          this.notify();
          return { status: 'handled' };
        }

        case 0x0a: {
          // Buffered keyboard input at DS:DX
          const bufOff = regs.DX & 0xffff;
          const maxLen = readMem(regs.DS, bufOff);
          const effectiveMax = maxLen === 0 ? 0 : Math.min(255, maxLen);
          // Reserve final slot for CR if maxLen > 0
          const maxChars = effectiveMax > 0 ? Math.max(0, effectiveMax - 1) : 0;
          writeMem(regs.DS, (bufOff + 1) & 0xffff, 0);
          this.pendingInput = {
            kind: 'buffered',
            bufferSegment: regs.DS,
            bufferOffset: bufOff,
            maxLength: maxChars,
            currentText: '',
          };
          this.status = 'waiting-for-input';
          this.notify();
          return { status: 'yield-input' };
        }

        case 0x2a: {
          // Get system date: CX=year, DH=month(1-12), DL=day(1-31), AL=dayOfWeek(0=Sun)
          const now = this.getClockDate();
          regs.CX = now.getFullYear() & 0xffff;
          regs.DX = (((now.getMonth() + 1) & 0xff) << 8) | (now.getDate() & 0xff);
          regs.AX = (regs.AX & 0xff00) | (now.getDay() & 0xff);
          return { status: 'handled' };
        }

        case 0x2c: {
          // Get system time: CH=hour, CL=min, DH=sec, DL=hundredths
          const now = this.getClockDate();
          const hundredths = Math.floor(now.getMilliseconds() / 10);
          regs.CX = ((now.getHours() & 0xff) << 8) | (now.getMinutes() & 0xff);
          regs.DX = ((now.getSeconds() & 0xff) << 8) | (hundredths & 0xff);
          return { status: 'handled' };
        }

        case 0x4c: {
          // Terminate process with exit code AL
          this.exitCode = al;
          this.pendingInput = null;
          this.status = 'completed';
          this.notify();
          return { status: 'halt' };
        }

        default:
          this.status = 'error';
          this.errorMessage = `Unsupported DOS function INT 21h AH=${formatHex(ah, 2)}H`;
          this.notify();
          return {
            status: 'error',
            message: this.errorMessage,
          };
      }
    }

    // Legacy terminate interrupt INT 20h
    if (vec === 0x20) {
      this.exitCode = 0;
      this.pendingInput = null;
      this.status = 'completed';
      this.notify();
      return { status: 'halt' };
    }

    return {
      status: 'error',
      message: `Unsupported software interrupt INT ${formatHex(vec, 2)}H`,
    };
  }

  /**
   * Feeds a single keyboard event into the active pending DOS input request.
   * Returns `true` when the input request is satisfied and the CPU can resume.
   */
  submitKey(key: string, engine: Cpu8086Engine): boolean {
    const req = this.pendingInput;
    if (!req) return false;

    const mapKeyToCode = (k: string): number | null => {
      if (k === 'Enter') return 0x0d;
      if (k === 'Backspace') return 0x08;
      if (k === 'Escape') return 0x1b;
      if (k === 'Tab') return 0x09;
      if (k.length === 1) {
        const c = k.charCodeAt(0);
        if (c >= 0x20 && c <= 0x7e) return c;
      }
      return null;
    };

    const code = mapKeyToCode(key);
    if (code === null) return false;

    if (req.kind === 'char-echo' || req.kind === 'char-no-echo') {
      engine.setReg8('AL', code);
      if (req.kind === 'char-echo') {
        if (code === 0x08) {
          this.console.erasePreviousChar();
        } else if (code === 0x0d) {
          this.console.writeCharCode(0x0d);
          this.console.writeCharCode(0x0a);
        } else if (code !== 0x1b) {
          this.console.writeCharCode(code);
        }
      }
      this.pendingInput = null;
      this.status = 'running';
      engine.clearWaitingForInput();
      this.notify();
      return true;
    }

    // Buffered keyboard input (INT 21h AH=0Ah)
    const maxLen = req.maxLength ?? 0;
    if (code === 0x08) {
      if (req.currentText.length > 0) {
        req.currentText = req.currentText.slice(0, -1);
        this.console.erasePreviousChar();
        this.notify();
      }
      return false;
    }

    if (code === 0x0d) {
      const seg = req.bufferSegment ?? engine.getReg16('DS');
      const off = req.bufferOffset ?? 0;
      const len = req.currentText.length;

      // DOS buffer layout: +0 capacity, +1 actual count, +2.. chars, +2+len CR (0Dh)
      engine.memory.writeByte(toPhysicalAddress(seg, (off + 1) & 0xffff), len & 0xff);
      for (let i = 0; i < len; i++) {
        engine.memory.writeByte(
          toPhysicalAddress(seg, (off + 2 + i) & 0xffff),
          req.currentText.charCodeAt(i) & 0xff
        );
      }
      engine.memory.writeByte(
        toPhysicalAddress(seg, (off + 2 + len) & 0xffff),
        0x0d
      );

      this.console.writeCharCode(0x0d);
      this.console.writeCharCode(0x0a);
      this.pendingInput = null;
      this.status = 'running';
      engine.clearWaitingForInput();
      this.notify();
      return true;
    }

    if (code >= 0x20 && code <= 0x7e && req.currentText.length < maxLen) {
      req.currentText += String.fromCharCode(code);
      this.console.writeCharCode(code);
      this.notify();
    }

    return false;
  }

  /**
   * Convenience helper (used by automated tests) to submit a string of characters/Enter.
   */
  submitText(text: string, engine: Cpu8086Engine): boolean {
    let resumed = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const key =
        ch === '\r' || ch === '\n'
          ? 'Enter'
          : ch === '\b'
            ? 'Backspace'
            : ch === '\x1b'
              ? 'Escape'
              : ch;
      if (this.submitKey(key, engine)) {
        resumed = true;
        break;
      }
    }
    return resumed;
  }
}
