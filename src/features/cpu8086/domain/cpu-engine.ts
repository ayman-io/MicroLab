import {
  aluAdd,
  aluDec,
  aluInc,
  aluLogic,
  aluShift,
  aluSub,
  getFlag,
  setFlag,
} from './alu';
import { Memory1MB, toPhysicalAddress } from './memory';
import {
  extractFlags,
  FlagBit,
  formatHex,
  type BusEvent,
  type CpuRegisters,
  type CpuSnapshot,
  type ExecutionEvent,
  type InterruptHandler,
  type IoPortAdapter,
  type MemoryAccessEvent,
  type Reg16,
  type Reg8,
  type SegReg,
} from './types';

const REG16_ORDER: Reg16[] = ['AX', 'CX', 'DX', 'BX', 'SP', 'BP', 'SI', 'DI'];
const REG8_ORDER: Reg8[] = ['AL', 'CL', 'DL', 'BL', 'AH', 'CH', 'DH', 'BH'];
const SEG_ORDER: SegReg[] = ['ES', 'CS', 'SS', 'DS'];
const ALU_NAMES = ['ADD', 'OR', 'ADC', 'SBB', 'AND', 'SUB', 'XOR', 'CMP'] as const;

export const DEFAULT_CS = 0x1000;
export const DEFAULT_DS = 0x2000;
export const DEFAULT_SS = 0x3000;
export const DEFAULT_ES = 0x4000;
export const DEFAULT_SP = 0xfffe;

const DEFAULT_IO_ADAPTER: IoPortAdapter = {
  readPort: () => 0xff,
  writePort: () => {},
};

function signExtend8(value: number): number {
  const b = value & 0xff;
  return b >= 0x80 ? b - 0x100 : b;
}

function signExtend16(value: number): number {
  const w = value & 0xffff;
  return w >= 0x8000 ? w - 0x10000 : w;
}

function cloneRegisters(regs: CpuRegisters): CpuRegisters {
  return { ...regs };
}

interface EffectiveAddress {
  segmentReg: SegReg;
  offset: number;
  label: string;
}

export class Cpu8086Engine {
  readonly memory = new Memory1MB();
  private ioAdapter: IoPortAdapter;
  private interruptHandler: InterruptHandler | null = null;
  private registers: CpuRegisters;
  private halted = false;
  private waitingForInput = false;
  private fault: string | null = null;
  private stepCount = 0;
  private lastMemoryAccess: MemoryAccessEvent | null = null;
  private listeners = new Set<(event: ExecutionEvent) => void>();

  constructor(ioAdapter?: IoPortAdapter) {
    this.ioAdapter = ioAdapter ?? DEFAULT_IO_ADAPTER;
    this.registers = this.createInitialRegisters();
  }

  private createInitialRegisters(): CpuRegisters {
    return {
      AX: 0,
      BX: 0,
      CX: 0,
      DX: 0,
      SP: DEFAULT_SP,
      BP: 0,
      SI: 0,
      DI: 0,
      CS: DEFAULT_CS,
      DS: DEFAULT_DS,
      SS: DEFAULT_SS,
      ES: DEFAULT_ES,
      IP: 0,
      // Bit 1 is always 1 on 8086 FLAGS; IF initialized to 0 until STI.
      FLAGS: 0x0002,
    };
  }

  setIoAdapter(adapter: IoPortAdapter): void {
    this.ioAdapter = adapter;
  }

  setInterruptHandler(handler: InterruptHandler | null): void {
    this.interruptHandler = handler;
  }

  clearWaitingForInput(): void {
    this.waitingForInput = false;
  }

  isWaitingForInput(): boolean {
    return this.waitingForInput;
  }

  subscribe(listener: (event: ExecutionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  reset(clearMemory = true): void {
    if (clearMemory) {
      this.memory.clear();
    }
    this.registers = this.createInitialRegisters();
    this.halted = false;
    this.waitingForInput = false;
    this.fault = null;
    this.stepCount = 0;
    this.lastMemoryAccess = null;
  }

  loadProgram(
    bytes: Uint8Array | number[],
    segment = DEFAULT_CS,
    offset = 0
  ): void {
    this.memory.loadBytes(segment, offset, bytes);
    this.registers.CS = segment & 0xffff;
    this.registers.IP = offset & 0xffff;
    this.halted = false;
    this.waitingForInput = false;
    this.fault = null;
    this.stepCount = 0;
    this.lastMemoryAccess = null;
  }

  getSnapshot(): CpuSnapshot {
    return {
      registers: cloneRegisters(this.registers),
      flags: extractFlags(this.registers.FLAGS),
      halted: this.halted,
      waitingForInput: this.waitingForInput,
      fault: this.fault,
      stepCount: this.stepCount,
      physicalIp: toPhysicalAddress(this.registers.CS, this.registers.IP),
      lastMemoryAccess: this.lastMemoryAccess,
    };
  }

  getReg16(name: Reg16): number {
    return this.registers[name] & 0xffff;
  }

  setReg16(name: Reg16, value: number): void {
    this.registers[name] = value & 0xffff;
  }

  getReg8(name: Reg8): number {
    switch (name) {
      case 'AL': return this.registers.AX & 0xff;
      case 'AH': return (this.registers.AX >> 8) & 0xff;
      case 'BL': return this.registers.BX & 0xff;
      case 'BH': return (this.registers.BX >> 8) & 0xff;
      case 'CL': return this.registers.CX & 0xff;
      case 'CH': return (this.registers.CX >> 8) & 0xff;
      case 'DL': return this.registers.DX & 0xff;
      case 'DH': return (this.registers.DX >> 8) & 0xff;
    }
  }

  setReg8(name: Reg8, value: number): void {
    const v = value & 0xff;
    switch (name) {
      case 'AL': this.registers.AX = (this.registers.AX & 0xff00) | v; break;
      case 'AH': this.registers.AX = (this.registers.AX & 0x00ff) | (v << 8); break;
      case 'BL': this.registers.BX = (this.registers.BX & 0xff00) | v; break;
      case 'BH': this.registers.BX = (this.registers.BX & 0x00ff) | (v << 8); break;
      case 'CL': this.registers.CX = (this.registers.CX & 0xff00) | v; break;
      case 'CH': this.registers.CX = (this.registers.CX & 0x00ff) | (v << 8); break;
      case 'DL': this.registers.DX = (this.registers.DX & 0xff00) | v; break;
      case 'DH': this.registers.DX = (this.registers.DX & 0x00ff) | (v << 8); break;
    }
  }

  step(): ExecutionEvent | null {
    if (this.halted || this.fault || this.waitingForInput) {
      return null;
    }

    const startCs = this.registers.CS;
    const startIp = this.registers.IP;
    const startPhys = toPhysicalAddress(startCs, startIp);
    const registersBefore = cloneRegisters(this.registers);
    const fetched: number[] = [];
    const busEvents: BusEvent[] = [];
    const memoryEvents: MemoryAccessEvent[] = [];
    const nextStep = this.stepCount + 1;

    const fetchByte = (): number => {
      const phys = toPhysicalAddress(this.registers.CS, this.registers.IP);
      const b = this.memory.readByte(phys);
      fetched.push(b);
      busEvents.push({
        step: nextStep,
        operation: 'MEMR',
        address: phys,
        data: b,
        width: 8,
        segment: this.registers.CS,
        offset: this.registers.IP,
      });
      this.registers.IP = (this.registers.IP + 1) & 0xffff;
      return b;
    };

    const fetchWord = (): number => {
      const lo = fetchByte();
      const hi = fetchByte();
      return lo | (hi << 8);
    };

    const readMem = (
      seg: SegReg,
      offset: number,
      width: 8 | 16,
      isStack = false
    ): number => {
      const segVal = this.registers[seg];
      const phys = toPhysicalAddress(segVal, offset);
      const val =
        width === 8 ? this.memory.readByte(phys) : this.memory.readWord(phys);
      const memEvt: MemoryAccessEvent = {
        step: nextStep,
        type: 'read',
        address: phys,
        value: val,
        width,
        isStack,
      };
      memoryEvents.push(memEvt);
      this.lastMemoryAccess = memEvt;
      busEvents.push({
        step: nextStep,
        operation: 'MEMR',
        address: phys,
        data: val,
        width,
        segment: segVal,
        offset: offset & 0xffff,
      });
      return val;
    };

    const writeMem = (
      seg: SegReg,
      offset: number,
      value: number,
      width: 8 | 16,
      isStack = false
    ): void => {
      const segVal = this.registers[seg];
      const phys = toPhysicalAddress(segVal, offset);
      const masked = width === 8 ? value & 0xff : value & 0xffff;
      if (width === 8) {
        this.memory.writeByte(phys, masked);
      } else {
        this.memory.writeWord(phys, masked);
      }
      const memEvt: MemoryAccessEvent = {
        step: nextStep,
        type: 'write',
        address: phys,
        value: masked,
        width,
        isStack,
      };
      memoryEvents.push(memEvt);
      this.lastMemoryAccess = memEvt;
      busEvents.push({
        step: nextStep,
        operation: 'MEMW',
        address: phys,
        data: masked,
        width,
        segment: segVal,
        offset: offset & 0xffff,
      });
    };

    const push16 = (val: number): void => {
      this.registers.SP = (this.registers.SP - 2) & 0xffff;
      writeMem('SS', this.registers.SP, val, 16, true);
    };

    const pop16 = (): number => {
      const val = readMem('SS', this.registers.SP, 16, true);
      this.registers.SP = (this.registers.SP + 2) & 0xffff;
      return val;
    };

    const readIo = (port: number, width: 8 | 16): number => {
      const maskedPort = port & 0xffff;
      const val =
        this.ioAdapter.readPort(maskedPort, width) &
        (width === 8 ? 0xff : 0xffff);
      busEvents.push({
        step: nextStep,
        operation: 'IOR',
        address: maskedPort,
        data: val,
        width,
      });
      return val;
    };

    const writeIo = (port: number, val: number, width: 8 | 16): void => {
      const maskedPort = port & 0xffff;
      const maskedVal = val & (width === 8 ? 0xff : 0xffff);
      this.ioAdapter.writePort(maskedPort, maskedVal, width);
      busEvents.push({
        step: nextStep,
        operation: 'IOW',
        address: maskedPort,
        data: maskedVal,
        width,
      });
    };

    const decodeEa = (mod: number, rm: number): EffectiveAddress => {
      let base = 0;
      let seg: SegReg = 'DS';
      let label = '';

      if (mod === 0 && rm === 6) {
        const disp = fetchWord();
        return {
          segmentReg: segOverride ?? 'DS',
          offset: disp,
          label: `${segOverride ? `${segOverride}:` : ''}[${formatHex(disp, 4)}H]`,
        };
      }

      switch (rm) {
        case 0:
          base = (this.registers.BX + this.registers.SI) & 0xffff;
          label = 'BX+SI';
          break;
        case 1:
          base = (this.registers.BX + this.registers.DI) & 0xffff;
          label = 'BX+DI';
          break;
        case 2:
          base = (this.registers.BP + this.registers.SI) & 0xffff;
          seg = 'SS';
          label = 'BP+SI';
          break;
        case 3:
          base = (this.registers.BP + this.registers.DI) & 0xffff;
          seg = 'SS';
          label = 'BP+DI';
          break;
        case 4:
          base = this.registers.SI;
          label = 'SI';
          break;
        case 5:
          base = this.registers.DI;
          label = 'DI';
          break;
        case 6:
          base = this.registers.BP;
          seg = 'SS';
          label = 'BP';
          break;
        case 7:
          base = this.registers.BX;
          label = 'BX';
          break;
      }

      let disp = 0;
      if (mod === 1) {
        disp = signExtend8(fetchByte());
        label += disp >= 0 ? `+${formatHex(disp, 2)}H` : `-${formatHex(-disp, 2)}H`;
      } else if (mod === 2) {
        disp = fetchWord();
        label += `+${formatHex(disp, 4)}H`;
      }

      return {
        segmentReg: segOverride ?? seg,
        offset: (base + disp) & 0xffff,
        label: `${segOverride ? `${segOverride}:` : ''}[${label}]`,
      };
    };

    const readRm = (
      mod: number,
      rm: number,
      width: 8 | 16
    ): { value: number; ea: EffectiveAddress | null; label: string } => {
      if (mod === 3) {
        if (width === 8) {
          const r = REG8_ORDER[rm];
          return { value: this.getReg8(r), ea: null, label: r };
        }
        const r = REG16_ORDER[rm];
        return { value: this.getReg16(r), ea: null, label: r };
      }
      const ea = decodeEa(mod, rm);
      return {
        value: readMem(ea.segmentReg, ea.offset, width),
        ea,
        label: ea.label,
      };
    };

    const writeRm = (
      mod: number,
      rm: number,
      ea: EffectiveAddress | null,
      value: number,
      width: 8 | 16
    ): void => {
      if (mod === 3) {
        if (width === 8) this.setReg8(REG8_ORDER[rm], value);
        else this.setReg16(REG16_ORDER[rm], value);
      } else if (ea) {
        writeMem(ea.segmentReg, ea.offset, value, width);
      }
    };

    const runAluOp = (
      opIdx: number,
      dst: number,
      src: number,
      width: 8 | 16
    ): { writeBack: boolean; value: number } => {
      switch (opIdx) {
        case 0: {
          const r = aluAdd(dst, src, this.registers.FLAGS, width, false);
          this.registers.FLAGS = r.flags;
          return { writeBack: true, value: r.value };
        }
        case 1: {
          const r = aluLogic('OR', dst, src, this.registers.FLAGS, width);
          this.registers.FLAGS = r.flags;
          return { writeBack: true, value: r.value };
        }
        case 2: {
          const r = aluAdd(dst, src, this.registers.FLAGS, width, true);
          this.registers.FLAGS = r.flags;
          return { writeBack: true, value: r.value };
        }
        case 3: {
          const r = aluSub(dst, src, this.registers.FLAGS, width, true);
          this.registers.FLAGS = r.flags;
          return { writeBack: true, value: r.value };
        }
        case 4: {
          const r = aluLogic('AND', dst, src, this.registers.FLAGS, width);
          this.registers.FLAGS = r.flags;
          return { writeBack: true, value: r.value };
        }
        case 5: {
          const r = aluSub(dst, src, this.registers.FLAGS, width, false);
          this.registers.FLAGS = r.flags;
          return { writeBack: true, value: r.value };
        }
        case 6: {
          const r = aluLogic('XOR', dst, src, this.registers.FLAGS, width);
          this.registers.FLAGS = r.flags;
          return { writeBack: true, value: r.value };
        }
        case 7: {
          const r = aluSub(dst, src, this.registers.FLAGS, width, false);
          this.registers.FLAGS = r.flags;
          return { writeBack: false, value: dst };
        }
        default:
          return { writeBack: false, value: dst };
      }
    };

    const evalCond = (cc: number): boolean => {
      const f = extractFlags(this.registers.FLAGS);
      switch (cc) {
        case 0x0: return f.OF; // JO
        case 0x1: return !f.OF; // JNO
        case 0x2: return f.CF; // JB/JC
        case 0x3: return !f.CF; // JAE/JNC
        case 0x4: return f.ZF; // JE/JZ
        case 0x5: return !f.ZF; // JNE/JNZ
        case 0x6: return f.CF || f.ZF; // JBE
        case 0x7: return !f.CF && !f.ZF; // JA
        case 0x8: return f.SF; // JS
        case 0x9: return !f.SF; // JNS
        case 0xa: return f.PF; // JP
        case 0xb: return !f.PF; // JNP
        case 0xc: return f.SF !== f.OF; // JL
        case 0xd: return f.SF === f.OF; // JGE
        case 0xe: return f.ZF || f.SF !== f.OF; // JLE
        case 0xf: return !f.ZF && f.SF === f.OF; // JG
        default: return false;
      }
    };

    const JCC_NAMES = [
      'JO', 'JNO', 'JC', 'JNC', 'JZ', 'JNZ', 'JBE', 'JA',
      'JS', 'JNS', 'JP', 'JNP', 'JL', 'JGE', 'JLE', 'JG',
    ];

    let mnemonic = '';
    let segOverride: SegReg | null = null;
    let repPrefix: 'REP' | 'REPNE' | null = null;
    let opcode = fetchByte();

    // Decode up to 4 instruction prefixes (segment overrides and REP/REPNE)
    for (let p = 0; p < 4; p++) {
      if (opcode === 0x26) { segOverride = 'ES'; opcode = fetchByte(); }
      else if (opcode === 0x2e) { segOverride = 'CS'; opcode = fetchByte(); }
      else if (opcode === 0x36) { segOverride = 'SS'; opcode = fetchByte(); }
      else if (opcode === 0x3e) { segOverride = 'DS'; opcode = fetchByte(); }
      else if (opcode === 0xf3) { repPrefix = 'REP'; opcode = fetchByte(); }
      else if (opcode === 0xf2) { repPrefix = 'REPNE'; opcode = fetchByte(); }
      else break;
    }

    const stepStrDir = (width: 8 | 16): number => {
      const inc = width === 8 ? 1 : 2;
      return getFlag(this.registers.FLAGS, FlagBit.DF) ? -inc : inc;
    };

    try {
      if (opcode === 0x90) {
        mnemonic = 'NOP';
      } else if (opcode === 0xf4) {
        this.halted = true;
        mnemonic = 'HLT';
      } else if (opcode === 0xf8) {
        this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.CF, false);
        mnemonic = 'CLC';
      } else if (opcode === 0xf9) {
        this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.CF, true);
        mnemonic = 'STC';
      } else if (opcode === 0xf5) {
        this.registers.FLAGS = setFlag(
          this.registers.FLAGS,
          FlagBit.CF,
          !getFlag(this.registers.FLAGS, FlagBit.CF)
        );
        mnemonic = 'CMC';
      } else if (opcode === 0xfa) {
        this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.IF, false);
        mnemonic = 'CLI';
      } else if (opcode === 0xfb) {
        this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.IF, true);
        mnemonic = 'STI';
      } else if (opcode === 0xfc) {
        this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.DF, false);
        mnemonic = 'CLD';
      } else if (opcode === 0xfd) {
        this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.DF, true);
        mnemonic = 'STD';
      } else if (opcode >= 0xb0 && opcode <= 0xb7) {
        const reg = REG8_ORDER[opcode - 0xb0];
        const imm = fetchByte();
        this.setReg8(reg, imm);
        mnemonic = `MOV ${reg}, ${formatHex(imm, 2)}H`;
      } else if (opcode >= 0xb8 && opcode <= 0xbf) {
        const reg = REG16_ORDER[opcode - 0xb8];
        const imm = fetchWord();
        this.setReg16(reg, imm);
        mnemonic = `MOV ${reg}, ${formatHex(imm, 4)}H`;
      } else if (opcode === 0x88 || opcode === 0x89 || opcode === 0x8a || opcode === 0x8b) {
        const isWord = (opcode & 1) === 1;
        const toReg = (opcode & 2) === 2;
        const width: 8 | 16 = isWord ? 16 : 8;
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const reg = (modrm >> 3) & 7;
        const rm = modrm & 7;
        const regName = isWord ? REG16_ORDER[reg] : REG8_ORDER[reg];
        if (toReg) {
          const src = readRm(mod, rm, width);
          if (isWord) this.setReg16(REG16_ORDER[reg], src.value);
          else this.setReg8(REG8_ORDER[reg], src.value);
          mnemonic = `MOV ${regName}, ${src.label}`;
        } else {
          const dstEa = mod === 3 ? null : decodeEa(mod, rm);
          const dstLabel = mod === 3 ? (isWord ? REG16_ORDER[rm] : REG8_ORDER[rm]) : dstEa!.label;
          const val = isWord ? this.getReg16(REG16_ORDER[reg]) : this.getReg8(REG8_ORDER[reg]);
          writeRm(mod, rm, dstEa, val, width);
          mnemonic = `MOV ${dstLabel}, ${regName}`;
        }
      } else if (opcode === 0xc6 || opcode === 0xc7) {
        const isWord = opcode === 0xc7;
        const width: 8 | 16 = isWord ? 16 : 8;
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const reg = (modrm >> 3) & 7;
        const rm = modrm & 7;
        if (reg !== 0) {
          throw new Error(`Unsupported opcode extension ${formatHex(opcode, 2)} /${reg}`);
        }
        const ea = mod === 3 ? null : decodeEa(mod, rm);
        const label = mod === 3 ? (isWord ? REG16_ORDER[rm] : REG8_ORDER[rm]) : ea!.label;
        const imm = isWord ? fetchWord() : fetchByte();
        writeRm(mod, rm, ea, imm, width);
        mnemonic = `MOV ${label}, ${formatHex(imm, isWord ? 4 : 2)}H`;
      } else if (opcode === 0x8c) {
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const segIdx = (modrm >> 3) & 3;
        const rm = modrm & 7;
        const segName = SEG_ORDER[segIdx];
        const ea = mod === 3 ? null : decodeEa(mod, rm);
        const label = mod === 3 ? REG16_ORDER[rm] : ea!.label;
        writeRm(mod, rm, ea, this.getReg16(segName), 16);
        mnemonic = `MOV ${label}, ${segName}`;
      } else if (opcode === 0x8e) {
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const segIdx = (modrm >> 3) & 3;
        const rm = modrm & 7;
        const segName = SEG_ORDER[segIdx];
        if (segName === 'CS') {
          throw new Error('MOV CS, r/m16 is not supported on Intel 8086');
        }
        const src = readRm(mod, rm, 16);
        this.setReg16(segName, src.value);
        mnemonic = `MOV ${segName}, ${src.label}`;
      } else if (opcode === 0x8d) {
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const reg = (modrm >> 3) & 7;
        const rm = modrm & 7;
        if (mod === 3) {
          throw new Error('LEA requires a memory operand');
        }
        const ea = decodeEa(mod, rm);
        this.setReg16(REG16_ORDER[reg], ea.offset);
        mnemonic = `LEA ${REG16_ORDER[reg]}, ${ea.label}`;
      } else if (opcode >= 0x91 && opcode <= 0x97) {
        const reg = REG16_ORDER[opcode - 0x90];
        const tmp = this.registers.AX;
        this.registers.AX = this.getReg16(reg);
        this.setReg16(reg, tmp);
        mnemonic = `XCHG AX, ${reg}`;
      } else if (opcode === 0x86 || opcode === 0x87) {
        const isWord = opcode === 0x87;
        const width: 8 | 16 = isWord ? 16 : 8;
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const reg = (modrm >> 3) & 7;
        const rm = modrm & 7;
        const rmData = readRm(mod, rm, width);
        const regName = isWord ? REG16_ORDER[reg] : REG8_ORDER[reg];
        const regVal = isWord ? this.getReg16(REG16_ORDER[reg]) : this.getReg8(REG8_ORDER[reg]);
        writeRm(mod, rm, rmData.ea, regVal, width);
        if (isWord) this.setReg16(REG16_ORDER[reg], rmData.value);
        else this.setReg8(REG8_ORDER[reg], rmData.value);
        mnemonic = `XCHG ${rmData.label}, ${regName}`;
      } else if (opcode >= 0x50 && opcode <= 0x57) {
        const reg = REG16_ORDER[opcode - 0x50];
        push16(this.getReg16(reg));
        mnemonic = `PUSH ${reg}`;
      } else if (opcode >= 0x58 && opcode <= 0x5f) {
        const reg = REG16_ORDER[opcode - 0x58];
        this.setReg16(reg, pop16());
        mnemonic = `POP ${reg}`;
      } else if (opcode === 0x06 || opcode === 0x0e || opcode === 0x16 || opcode === 0x1e) {
        const seg = SEG_ORDER[(opcode >> 3) & 3];
        push16(this.getReg16(seg));
        mnemonic = `PUSH ${seg}`;
      } else if (opcode === 0x07 || opcode === 0x17 || opcode === 0x1f) {
        const seg = SEG_ORDER[(opcode >> 3) & 3];
        this.setReg16(seg, pop16());
        mnemonic = `POP ${seg}`;
      } else if (opcode >= 0x40 && opcode <= 0x47) {
        const reg = REG16_ORDER[opcode - 0x40];
        const res = aluInc(this.getReg16(reg), this.registers.FLAGS, 16);
        this.setReg16(reg, res.value);
        this.registers.FLAGS = res.flags;
        mnemonic = `INC ${reg}`;
      } else if (opcode >= 0x48 && opcode <= 0x4f) {
        const reg = REG16_ORDER[opcode - 0x48];
        const res = aluDec(this.getReg16(reg), this.registers.FLAGS, 16);
        this.setReg16(reg, res.value);
        this.registers.FLAGS = res.flags;
        mnemonic = `DEC ${reg}`;
      } else if ((opcode & 0xc7) <= 0x05 && opcode < 0x40) {
        const opIdx = (opcode >> 3) & 7;
        const sub = opcode & 7;
        const opName = ALU_NAMES[opIdx];
        if (sub === 4) {
          const imm = fetchByte();
          const res = runAluOp(opIdx, this.getReg8('AL'), imm, 8);
          if (res.writeBack) this.setReg8('AL', res.value);
          mnemonic = `${opName} AL, ${formatHex(imm, 2)}H`;
        } else if (sub === 5) {
          const imm = fetchWord();
          const res = runAluOp(opIdx, this.getReg16('AX'), imm, 16);
          if (res.writeBack) this.setReg16('AX', res.value);
          mnemonic = `${opName} AX, ${formatHex(imm, 4)}H`;
        } else {
          const isWord = (sub & 1) === 1;
          const toReg = (sub & 2) === 2;
          const width: 8 | 16 = isWord ? 16 : 8;
          const modrm = fetchByte();
          const mod = (modrm >> 6) & 3;
          const reg = (modrm >> 3) & 7;
          const rm = modrm & 7;
          const rmData = readRm(mod, rm, width);
          const regName = isWord ? REG16_ORDER[reg] : REG8_ORDER[reg];
          const regVal = isWord ? this.getReg16(REG16_ORDER[reg]) : this.getReg8(REG8_ORDER[reg]);
          if (toReg) {
            const res = runAluOp(opIdx, regVal, rmData.value, width);
            if (res.writeBack) {
              if (isWord) this.setReg16(REG16_ORDER[reg], res.value);
              else this.setReg8(REG8_ORDER[reg], res.value);
            }
            mnemonic = `${opName} ${regName}, ${rmData.label}`;
          } else {
            const res = runAluOp(opIdx, rmData.value, regVal, width);
            if (res.writeBack) writeRm(mod, rm, rmData.ea, res.value, width);
            mnemonic = `${opName} ${rmData.label}, ${regName}`;
          }
        }
      } else if (opcode === 0x80 || opcode === 0x81 || opcode === 0x83) {
        const isWord = opcode !== 0x80;
        const width: 8 | 16 = isWord ? 16 : 8;
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const opIdx = (modrm >> 3) & 7;
        const rm = modrm & 7;
        const rmData = readRm(mod, rm, width);
        const imm =
          opcode === 0x81
            ? fetchWord()
            : opcode === 0x83
              ? signExtend8(fetchByte()) & 0xffff
              : fetchByte();
        const res = runAluOp(opIdx, rmData.value, imm, width);
        if (res.writeBack) writeRm(mod, rm, rmData.ea, res.value, width);
        mnemonic = `${ALU_NAMES[opIdx]} ${rmData.label}, ${formatHex(imm, opcode === 0x81 ? 4 : 2)}H`;
      } else if (opcode === 0xa8 || opcode === 0xa9) {
        const isWord = opcode === 0xa9;
        const width: 8 | 16 = isWord ? 16 : 8;
        const imm = isWord ? fetchWord() : fetchByte();
        const dst = isWord ? this.getReg16('AX') : this.getReg8('AL');
        this.registers.FLAGS = aluLogic('AND', dst, imm, this.registers.FLAGS, width).flags;
        mnemonic = `TEST ${isWord ? 'AX' : 'AL'}, ${formatHex(imm, isWord ? 4 : 2)}H`;
      } else if (opcode === 0x84 || opcode === 0x85) {
        const isWord = opcode === 0x85;
        const width: 8 | 16 = isWord ? 16 : 8;
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const reg = (modrm >> 3) & 7;
        const rm = modrm & 7;
        const rmData = readRm(mod, rm, width);
        const regVal = isWord ? this.getReg16(REG16_ORDER[reg]) : this.getReg8(REG8_ORDER[reg]);
        this.registers.FLAGS = aluLogic('AND', rmData.value, regVal, this.registers.FLAGS, width).flags;
        mnemonic = `TEST ${rmData.label}, ${isWord ? REG16_ORDER[reg] : REG8_ORDER[reg]}`;
      } else if (opcode === 0xf6 || opcode === 0xf7) {
        const isWord = opcode === 0xf7;
        const width: 8 | 16 = isWord ? 16 : 8;
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const ext = (modrm >> 3) & 7;
        const rm = modrm & 7;
        const rmData = readRm(mod, rm, width);
        if (ext === 0) {
          const imm = isWord ? fetchWord() : fetchByte();
          this.registers.FLAGS = aluLogic('AND', rmData.value, imm, this.registers.FLAGS, width).flags;
          mnemonic = `TEST ${rmData.label}, ${formatHex(imm, isWord ? 4 : 2)}H`;
        } else if (ext === 2) {
          const val = isWord ? ~rmData.value & 0xffff : ~rmData.value & 0xff;
          writeRm(mod, rm, rmData.ea, val, width);
          mnemonic = `NOT ${rmData.label}`;
        } else if (ext === 3) {
          const res = aluSub(0, rmData.value, this.registers.FLAGS, width, false);
          this.registers.FLAGS = res.flags;
          writeRm(mod, rm, rmData.ea, res.value, width);
          mnemonic = `NEG ${rmData.label}`;
        } else if (ext === 4) {
          if (isWord) {
            const product = this.getReg16('AX') * rmData.value;
            this.setReg16('AX', product & 0xffff);
            this.setReg16('DX', (product >>> 16) & 0xffff);
            const overflow = this.getReg16('DX') !== 0;
            this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.CF, overflow);
            this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.OF, overflow);
          } else {
            const product = this.getReg8('AL') * rmData.value;
            this.setReg16('AX', product & 0xffff);
            const overflow = this.getReg8('AH') !== 0;
            this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.CF, overflow);
            this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.OF, overflow);
          }
          mnemonic = `MUL ${rmData.label}`;
        } else if (ext === 5) {
          if (isWord) {
            const a = signExtend16(this.getReg16('AX'));
            const b = signExtend16(rmData.value);
            const product = a * b;
            this.setReg16('AX', product & 0xffff);
            this.setReg16('DX', (product >>> 16) & 0xffff);
            const overflow = product < -32768 || product > 32767;
            this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.CF, overflow);
            this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.OF, overflow);
          } else {
            const a = signExtend8(this.getReg8('AL'));
            const b = signExtend8(rmData.value);
            const product = a * b;
            this.setReg16('AX', product & 0xffff);
            const overflow = product < -128 || product > 127;
            this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.CF, overflow);
            this.registers.FLAGS = setFlag(this.registers.FLAGS, FlagBit.OF, overflow);
          }
          mnemonic = `IMUL ${rmData.label}`;
        } else if (ext === 6) {
          if (rmData.value === 0) {
            throw new Error('Division by zero');
          }
          if (isWord) {
            const dividend = (this.getReg16('DX') * 0x10000) + this.getReg16('AX');
            const quotient = Math.floor(dividend / rmData.value);
            if (quotient > 0xffff) {
              throw new Error('Division overflow');
            }
            const remainder = dividend % rmData.value;
            this.setReg16('AX', quotient);
            this.setReg16('DX', remainder);
          } else {
            const dividend = this.getReg16('AX');
            const quotient = Math.floor(dividend / rmData.value);
            if (quotient > 0xff) {
              throw new Error('Division overflow');
            }
            const remainder = dividend % rmData.value;
            this.setReg8('AL', quotient);
            this.setReg8('AH', remainder);
          }
          mnemonic = `DIV ${rmData.label}`;
        } else if (ext === 7) {
          if (rmData.value === 0) {
            throw new Error('Division by zero');
          }
          if (isWord) {
            const raw = (this.getReg16('DX') * 0x10000) + this.getReg16('AX');
            const dividend = raw >= 0x80000000 ? raw - 0x100000000 : raw;
            const divisor = signExtend16(rmData.value);
            if (divisor === 0) throw new Error('Division by zero');
            const quotient = Math.trunc(dividend / divisor);
            if (quotient < -32768 || quotient > 32767) throw new Error('Division overflow');
            const remainder = dividend % divisor;
            this.setReg16('AX', quotient & 0xffff);
            this.setReg16('DX', remainder & 0xffff);
          } else {
            const dividend = signExtend16(this.getReg16('AX'));
            const divisor = signExtend8(rmData.value);
            if (divisor === 0) throw new Error('Division by zero');
            const quotient = Math.trunc(dividend / divisor);
            if (quotient < -128 || quotient > 127) throw new Error('Division overflow');
            const remainder = dividend % divisor;
            this.setReg8('AL', quotient & 0xff);
            this.setReg8('AH', remainder & 0xff);
          }
          mnemonic = `IDIV ${rmData.label}`;
        } else {
          throw new Error(`Unsupported opcode extension ${formatHex(opcode, 2)} /${ext}`);
        }
      } else if (opcode === 0xd0 || opcode === 0xd1 || opcode === 0xd2 || opcode === 0xd3) {
        const isWord = (opcode & 1) === 1;
        const useCl = (opcode & 2) === 2;
        const width: 8 | 16 = isWord ? 16 : 8;
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const ext = (modrm >> 3) & 7;
        const rm = modrm & 7;
        const rmData = readRm(mod, rm, width);
        const count = useCl ? this.getReg8('CL') : 1;
        const opMap: Record<number, 'ROL' | 'ROR' | 'SHL' | 'SHR' | 'SAR'> = {
          0: 'ROL',
          1: 'ROR',
          4: 'SHL',
          5: 'SHR',
          7: 'SAR',
        };
        const shiftOp = opMap[ext];
        if (!shiftOp) {
          throw new Error(`Unsupported shift/rotate opcode ${formatHex(opcode, 2)} /${ext}`);
        }
        const res = aluShift(shiftOp, rmData.value, count, this.registers.FLAGS, width);
        writeRm(mod, rm, rmData.ea, res.value, width);
        this.registers.FLAGS = res.flags;
        mnemonic = `${shiftOp} ${rmData.label}, ${useCl ? 'CL' : '1'}`;
      } else if (opcode === 0xfe || opcode === 0xff) {
        const isWord = opcode === 0xff;
        const width: 8 | 16 = isWord ? 16 : 8;
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const ext = (modrm >> 3) & 7;
        const rm = modrm & 7;
        const rmData = readRm(mod, rm, width);
        if (ext === 0) {
          const res = aluInc(rmData.value, this.registers.FLAGS, width);
          writeRm(mod, rm, rmData.ea, res.value, width);
          this.registers.FLAGS = res.flags;
          mnemonic = `INC ${rmData.label}`;
        } else if (ext === 1) {
          const res = aluDec(rmData.value, this.registers.FLAGS, width);
          writeRm(mod, rm, rmData.ea, res.value, width);
          this.registers.FLAGS = res.flags;
          mnemonic = `DEC ${rmData.label}`;
        } else if (isWord && ext === 2) {
          push16(this.registers.IP);
          this.registers.IP = rmData.value & 0xffff;
          mnemonic = `CALL ${rmData.label}`;
        } else if (isWord && ext === 4) {
          this.registers.IP = rmData.value & 0xffff;
          mnemonic = `JMP ${rmData.label}`;
        } else if (isWord && ext === 6) {
          push16(rmData.value & 0xffff);
          mnemonic = `PUSH ${rmData.label}`;
        } else {
          throw new Error(`Unsupported opcode extension ${formatHex(opcode, 2)} /${ext}`);
        }
      } else if (opcode === 0xeb) {
        const rel = signExtend8(fetchByte());
        this.registers.IP = (this.registers.IP + rel) & 0xffff;
        mnemonic = `JMP ${formatHex(this.registers.IP, 4)}H`;
      } else if (opcode === 0xe9) {
        const rel = signExtend16(fetchWord());
        this.registers.IP = (this.registers.IP + rel) & 0xffff;
        mnemonic = `JMP ${formatHex(this.registers.IP, 4)}H`;
      } else if (opcode >= 0x70 && opcode <= 0x7f) {
        const cc = opcode & 0x0f;
        const rel = signExtend8(fetchByte());
        const target = (this.registers.IP + rel) & 0xffff;
        if (evalCond(cc)) {
          this.registers.IP = target;
        }
        mnemonic = `${JCC_NAMES[cc]} ${formatHex(target, 4)}H`;
      } else if (opcode === 0xe2 || opcode === 0xe1 || opcode === 0xe0) {
        const rel = signExtend8(fetchByte());
        const target = (this.registers.IP + rel) & 0xffff;
        const cx = (this.registers.CX - 1) & 0xffff;
        this.registers.CX = cx;
        const zf = getFlag(this.registers.FLAGS, FlagBit.ZF);
        const take =
          opcode === 0xe2
            ? cx !== 0
            : opcode === 0xe1
              ? cx !== 0 && zf
              : cx !== 0 && !zf;
        if (take) {
          this.registers.IP = target;
        }
        const name = opcode === 0xe2 ? 'LOOP' : opcode === 0xe1 ? 'LOOPE' : 'LOOPNE';
        mnemonic = `${name} ${formatHex(target, 4)}H`;
      } else if (opcode === 0xe8) {
        const rel = signExtend16(fetchWord());
        push16(this.registers.IP);
        this.registers.IP = (this.registers.IP + rel) & 0xffff;
        mnemonic = `CALL ${formatHex(this.registers.IP, 4)}H`;
      } else if (opcode === 0xc3) {
        this.registers.IP = pop16();
        mnemonic = 'RET';
      } else if (opcode === 0xe4) {
        const port = fetchByte();
        const val = readIo(port, 8);
        this.setReg8('AL', val);
        mnemonic = `IN AL, ${formatHex(port, 2)}H`;
      } else if (opcode === 0xe5) {
        const port = fetchByte();
        const val = readIo(port, 16);
        this.setReg16('AX', val);
        mnemonic = `IN AX, ${formatHex(port, 2)}H`;
      } else if (opcode === 0xe6) {
        const port = fetchByte();
        writeIo(port, this.getReg8('AL'), 8);
        mnemonic = `OUT ${formatHex(port, 2)}H, AL`;
      } else if (opcode === 0xe7) {
        const port = fetchByte();
        writeIo(port, this.getReg16('AX'), 16);
        mnemonic = `OUT ${formatHex(port, 2)}H, AX`;
      } else if (opcode === 0xec) {
        const port = this.getReg16('DX');
        this.setReg8('AL', readIo(port, 8));
        mnemonic = 'IN AL, DX';
      } else if (opcode === 0xed) {
        const port = this.getReg16('DX');
        this.setReg16('AX', readIo(port, 16));
        mnemonic = 'IN AX, DX';
      } else if (opcode === 0xee) {
        const port = this.getReg16('DX');
        writeIo(port, this.getReg8('AL'), 8);
        mnemonic = 'OUT DX, AL';
      } else if (opcode === 0xef) {
        const port = this.getReg16('DX');
        writeIo(port, this.getReg16('AX'), 16);
        mnemonic = 'OUT DX, AX';
      } else if (opcode === 0x8f) {
        const modrm = fetchByte();
        const mod = (modrm >> 6) & 3;
        const ext = (modrm >> 3) & 7;
        const rm = modrm & 7;
        if (ext !== 0) {
          throw new Error(`Unsupported opcode extension 8F /${ext}`);
        }
        const ea = mod === 3 ? null : decodeEa(mod, rm);
        const val = pop16();
        writeRm(mod, rm, ea, val, 16);
        mnemonic = `POP ${mod === 3 ? REG16_ORDER[rm] : ea!.label}`;
      } else if (opcode === 0xa0 || opcode === 0xa1 || opcode === 0xa2 || opcode === 0xa3) {
        const isWord = (opcode & 1) === 1;
        const isStore = opcode >= 0xa2;
        const width: 8 | 16 = isWord ? 16 : 8;
        const disp = fetchWord();
        const seg = segOverride ?? 'DS';
        if (isStore) {
          const val = isWord ? this.getReg16('AX') : this.getReg8('AL');
          writeMem(seg, disp, val, width);
          mnemonic = `MOV [${formatHex(disp, 4)}H], ${isWord ? 'AX' : 'AL'}`;
        } else {
          const val = readMem(seg, disp, width);
          if (isWord) this.setReg16('AX', val);
          else this.setReg8('AL', val);
          mnemonic = `MOV ${isWord ? 'AX' : 'AL'}, [${formatHex(disp, 4)}H]`;
        }
      } else if (opcode === 0xc2) {
        const popBytes = fetchWord();
        this.registers.IP = pop16();
        this.registers.SP = (this.registers.SP + popBytes) & 0xffff;
        mnemonic = `RET ${formatHex(popBytes, 4)}H`;
      } else if (opcode === 0xe3) {
        const rel = signExtend8(fetchByte());
        const target = (this.registers.IP + rel) & 0xffff;
        if (this.registers.CX === 0) this.registers.IP = target;
        mnemonic = `JCXZ ${formatHex(target, 4)}H`;
      } else if (opcode === 0x98) {
        const al = signExtend8(this.getReg8('AL'));
        this.setReg16('AX', al & 0xffff);
        mnemonic = 'CBW';
      } else if (opcode === 0x99) {
        const sign = (this.getReg16('AX') & 0x8000) !== 0 ? 0xffff : 0x0000;
        this.setReg16('DX', sign);
        mnemonic = 'CWD';
      } else if (opcode === 0x9c) {
        push16(this.registers.FLAGS);
        mnemonic = 'PUSHF';
      } else if (opcode === 0x9d) {
        this.registers.FLAGS = (pop16() & 0x0fd5) | 0x0002;
        mnemonic = 'POPF';
      } else if (opcode === 0x9e) {
        const ah = this.getReg8('AH') & 0xd5;
        this.registers.FLAGS = (this.registers.FLAGS & 0xff00) | ah | 0x0002;
        mnemonic = 'SAHF';
      } else if (opcode === 0x9f) {
        this.setReg8('AH', this.registers.FLAGS & 0xff);
        mnemonic = 'LAHF';
      } else if (opcode === 0xa4 || opcode === 0xa5) {
        const width: 8 | 16 = opcode === 0xa5 ? 16 : 8;
        const delta = stepStrDir(width);
        const srcSeg = segOverride ?? 'DS';
        const doMove = () => {
          const v = readMem(srcSeg, this.registers.SI, width);
          writeMem('ES', this.registers.DI, v, width);
          this.registers.SI = (this.registers.SI + delta) & 0xffff;
          this.registers.DI = (this.registers.DI + delta) & 0xffff;
        };
        if (repPrefix) {
          let guard = 0;
          while (this.registers.CX !== 0 && guard < 65536) {
            doMove();
            this.registers.CX = (this.registers.CX - 1) & 0xffff;
            guard++;
          }
          mnemonic = `${repPrefix} MOVS${width === 16 ? 'W' : 'B'}`;
        } else {
          doMove();
          mnemonic = `MOVS${width === 16 ? 'W' : 'B'}`;
        }
      } else if (opcode === 0xa6 || opcode === 0xa7) {
        const width: 8 | 16 = opcode === 0xa7 ? 16 : 8;
        const delta = stepStrDir(width);
        const srcSeg = segOverride ?? 'DS';
        const doCmp = () => {
          const a = readMem(srcSeg, this.registers.SI, width);
          const b = readMem('ES', this.registers.DI, width);
          this.registers.FLAGS = aluSub(a, b, this.registers.FLAGS, width, false).flags;
          this.registers.SI = (this.registers.SI + delta) & 0xffff;
          this.registers.DI = (this.registers.DI + delta) & 0xffff;
        };
        if (repPrefix) {
          let guard = 0;
          while (this.registers.CX !== 0 && guard < 65536) {
            doCmp();
            this.registers.CX = (this.registers.CX - 1) & 0xffff;
            guard++;
            const zf = getFlag(this.registers.FLAGS, FlagBit.ZF);
            if (repPrefix === 'REP' && !zf) break;
            if (repPrefix === 'REPNE' && zf) break;
          }
          mnemonic = `${repPrefix === 'REP' ? 'REPE' : 'REPNE'} CMPS${width === 16 ? 'W' : 'B'}`;
        } else {
          doCmp();
          mnemonic = `CMPS${width === 16 ? 'W' : 'B'}`;
        }
      } else if (opcode === 0xaa || opcode === 0xab) {
        const width: 8 | 16 = opcode === 0xab ? 16 : 8;
        const delta = stepStrDir(width);
        const val = width === 16 ? this.getReg16('AX') : this.getReg8('AL');
        const doStore = () => {
          writeMem('ES', this.registers.DI, val, width);
          this.registers.DI = (this.registers.DI + delta) & 0xffff;
        };
        if (repPrefix) {
          let guard = 0;
          while (this.registers.CX !== 0 && guard < 65536) {
            doStore();
            this.registers.CX = (this.registers.CX - 1) & 0xffff;
            guard++;
          }
          mnemonic = `${repPrefix} STOS${width === 16 ? 'W' : 'B'}`;
        } else {
          doStore();
          mnemonic = `STOS${width === 16 ? 'W' : 'B'}`;
        }
      } else if (opcode === 0xac || opcode === 0xad) {
        const width: 8 | 16 = opcode === 0xad ? 16 : 8;
        const delta = stepStrDir(width);
        const srcSeg = segOverride ?? 'DS';
        const doLoad = () => {
          const v = readMem(srcSeg, this.registers.SI, width);
          if (width === 16) this.setReg16('AX', v);
          else this.setReg8('AL', v);
          this.registers.SI = (this.registers.SI + delta) & 0xffff;
        };
        if (repPrefix) {
          let guard = 0;
          while (this.registers.CX !== 0 && guard < 65536) {
            doLoad();
            this.registers.CX = (this.registers.CX - 1) & 0xffff;
            guard++;
          }
          mnemonic = `${repPrefix} LODS${width === 16 ? 'W' : 'B'}`;
        } else {
          doLoad();
          mnemonic = `LODS${width === 16 ? 'W' : 'B'}`;
        }
      } else if (opcode === 0xae || opcode === 0xaf) {
        const width: 8 | 16 = opcode === 0xaf ? 16 : 8;
        const delta = stepStrDir(width);
        const acc = width === 16 ? this.getReg16('AX') : this.getReg8('AL');
        const doScan = () => {
          const b = readMem('ES', this.registers.DI, width);
          this.registers.FLAGS = aluSub(acc, b, this.registers.FLAGS, width, false).flags;
          this.registers.DI = (this.registers.DI + delta) & 0xffff;
        };
        if (repPrefix) {
          let guard = 0;
          while (this.registers.CX !== 0 && guard < 65536) {
            doScan();
            this.registers.CX = (this.registers.CX - 1) & 0xffff;
            guard++;
            const zf = getFlag(this.registers.FLAGS, FlagBit.ZF);
            if (repPrefix === 'REP' && !zf) break;
            if (repPrefix === 'REPNE' && zf) break;
          }
          mnemonic = `${repPrefix === 'REP' ? 'REPE' : 'REPNE'} SCAS${width === 16 ? 'W' : 'B'}`;
        } else {
          doScan();
          mnemonic = `SCAS${width === 16 ? 'W' : 'B'}`;
        }
      } else if (opcode === 0xcd) {
        const vector = fetchByte();
        mnemonic = `INT ${formatHex(vector, 2)}H`;
        if (!this.interruptHandler) {
          throw new Error(`Software interrupt INT ${formatHex(vector, 2)}H has no active DOS/BIOS service handler`);
        }
        const res = this.interruptHandler.handleInterrupt(
          vector,
          this.registers,
          this.registers.FLAGS,
          (seg, off) => this.memory.readByte(toPhysicalAddress(seg, off)),
          (seg, off, val) => this.memory.writeByte(toPhysicalAddress(seg, off), val & 0xff)
        );
        if (res.status === 'yield-input') {
          this.waitingForInput = true;
        } else if (res.status === 'halt') {
          this.halted = true;
        } else if (res.status === 'error') {
          throw new Error(res.message);
        }
      } else if (opcode === 0xcf) {
        this.registers.IP = pop16();
        this.registers.CS = pop16();
        this.registers.FLAGS = (pop16() & 0x0fd5) | 0x0002;
        mnemonic = 'IRET';
      } else {
        throw new Error(`Unsupported opcode: ${formatHex(opcode, 2)}H`);
      }
    } catch (err) {
      this.fault = err instanceof Error ? err.message : 'CPU execution fault';
      mnemonic = mnemonic || `DB ${formatHex(opcode, 2)}H`;
    }

    this.stepCount = nextStep;
    const event: ExecutionEvent = {
      step: nextStep,
      cs: startCs,
      ip: startIp,
      physicalAddress: startPhys,
      bytes: fetched,
      mnemonic,
      halted: this.halted,
      waitingForInput: this.waitingForInput,
      fault: this.fault,
      busEvents,
      memoryEvents,
      registersBefore,
      registersAfter: cloneRegisters(this.registers),
    };

    for (const listener of this.listeners) {
      listener(event);
    }

    return event;
  }

  run(maxSteps = 5000, breakpoints?: Set<number>): ExecutionEvent[] {
    const events: ExecutionEvent[] = [];
    for (let i = 0; i < maxSteps; i++) {
      if (this.halted || this.fault || this.waitingForInput) break;
      if (i > 0 && breakpoints && breakpoints.has(this.registers.IP)) break;
      const evt = this.step();
      if (!evt) break;
      events.push(evt);
    }
    return events;
  }
}
